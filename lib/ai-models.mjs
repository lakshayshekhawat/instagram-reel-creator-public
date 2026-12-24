// Which models the owner can pick, for the "Plans by" and "Built by" menus.
import { ANTIGRAVITY, findAntigravityExe } from "./antigravity-cli.mjs";
import { claudeModelName } from "./claude-cli.mjs";
import { listGeminiModels, rankFreeModels } from "./gemini.mjs";

const CACHE_MS = 10 * 60 * 1000;
let cache = { key: "", at: 0, models: null };

// Not for writing plans and scripts (pictures, speech, live calls...), renamed twins, or closed to new keys.
const NOT_FOR_TEXT = /tts|image|banana|live|omni|robotics|computer-use|transcribe|embed|audio|customtools|-latest$/;
const RETIRED = /^gemini-(1|2)\.|argon|^gemini-4-helium$/;
const PAID = /carbon|neon|-pro/;

/** Names a model the way the owner would say it: gemini-3.8-flash → "Gemini 3.8 Flash", claude-opus-5-6 → "Claude Opus 5.6". */
export function modelLabel(id) {
  const name = String(id || "");
  if (name === ANTIGRAVITY) return "Gemini in Antigravity";
  const claude = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{6,})?$/.exec(name);
  if (claude) return `Claude ${claude[1][0].toUpperCase()}${claude[1].slice(1)} ${claude[2]}${claude[3] ? `.${claude[3]}` : ""}`;
  return name.split("-").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

export function geminiChoices(models, recommended) {
  const usable = models.map((m) => m.name).filter((n) => /^gemini-/.test(n) && !NOT_FOR_TEXT.test(n) && !RETIRED.test(n));
  // A preview goes once its finished version exists.
  const names = [...new Set(usable)].filter((n) => !(n.endsWith("-preview") && usable.includes(n.replace(/-preview$/, ""))));
  const version = (n) => (n === "gemini-helium" ? 99 : Number(/gemini-(\d+(?:\.\d+)?)/.exec(n)?.[1]) || 0);
  names.sort((a, b) => PAID.test(a) - PAID.test(b) || version(b) - version(a) || a.localeCompare(b));
  const rows = names.filter((n) => n !== recommended).map((id) => ({
    id,
    label: modelLabel(id),
    note: PAID.test(id) ? "Needs a paid Google key" : /lite/.test(id) ? "Lighter and faster" : "",
  }));
  // "auto" is the recommended model, moving to the next free one when its daily limit is used up.
  if (recommended) rows.unshift({ id: "auto", label: modelLabel(recommended), note: "If its free limit runs out, the next free model is used", recommended: true });
  return rows;
}

export function claudeChoices() {
  return [
    { id: "sonnet", label: modelLabel(claudeModelName("sonnet")), note: "Good writing, light on your plan", recommended: true },
    { id: "opus", label: modelLabel(claudeModelName("opus")), note: "Strongest ideas, uses more of your plan" },
    { id: "haiku", label: modelLabel(claudeModelName("haiku")), note: "Fastest, simplest writing" },
  ];
}

export async function geminiModelChoices(apiKey, { list = listGeminiModels, rank = rankFreeModels } = {}) {
  if (!apiKey) return [];
  if (cache.models && cache.key === apiKey && Date.now() - cache.at < CACHE_MS) return cache.models;
  const [models, ranked] = await Promise.all([list(apiKey), rank(apiKey)]);
  cache = { key: apiKey, at: Date.now(), models: [...geminiChoices(models, ranked[0]), ...(findAntigravityExe() ? [{ id: ANTIGRAVITY, label: modelLabel(ANTIGRAVITY), note: "The app on this PC, with its own limit. Used by itself when the free one runs out" }] : [])] };
  return cache.models;
}
