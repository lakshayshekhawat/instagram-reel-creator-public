// One place that decides which AI answers: Gemini (API key) or Claude (the app signed in on this PC).
// Every plan, script and style call goes through runWithAi, so the owner's switches work everywhere.
// Planning (ideas, hooks, edit briefs) and building (scripts, storyboards, styles) have separate switches.
import { CLAUDE_MODELS, ClaudeError, claudeStatus } from "./claude-cli.mjs";

/**
 * Order to try, from the owner's settings:
 *  auto    Gemini first, Claude as backup (if the backup switch is on)
 *  claude  Claude first, Gemini as backup
 *  gemini  Gemini only
 *  offline no online AI at all
 */
export function engineOrder(config = {}) {
  const gemini = config.geminiApiKey ? ["gemini"] : [];
  if (config.mode === "offline") return [];
  if (config.strictAi && config.mode === "claude") return ["claude"];
  if (config.mode === "gemini") return gemini;
  if (config.mode === "claude") return ["claude", ...gemini];
  return [...gemini, ...(config.claudeBackup === true ? ["claude"] : [])];
}

/** An AI and model the owner picked, or null when it isn't a real choice. "auto" / "sonnet" are the recommended models. */
export function cleanChoice(raw) {
  if (raw?.ai === "claude") return { ai: "claude", model: CLAUDE_MODELS.includes(raw.model) ? raw.model : "sonnet" };
  if (raw?.ai === "gemini") return { ai: "gemini", model: /^gemini-[a-z0-9.-]{1,60}$/.test(raw.model || "") ? raw.model : "auto" };
  return null;
}

/** Settings with one AI and model fixed: no other AI, and no other model unless "auto" was picked. */
function withChoice(config, { ai, model }) {
  return ai === "claude" ? { ...config, claudeModel: model } : { ...config, geminiModel: model, exactModel: model !== "auto" };
}

/** Settings for building one post. Without a pick for this post, the owner's general settings apply. */
export function buildConfig(config, choice) {
  const c = cleanChoice(choice);
  return c ? { ...withChoice(config, c), mode: c.ai, strictAi: true } : config;
}

/**
 * Who arranges a new paper-cut in the Real places look: Claude, with its own model setting, one request a reel, for the owner's reels and for friends. The switch on the Paper-Cut page moves them all to Gemini.
 * No silent swap: if Claude can't answer, the post waits. A model picked for that one post wins, and so does the automatic fix, which picks Gemini.
 */
export const ARRANGERS = ["opus", "sonnet", "gemini", "same"];
export function arrangeConfig(config, project = {}) {
  const own = project.format === "paper-cut" && project.paperTheme === "real-places" && config.arrangeBy !== "same" && config.mode !== "offline";
  // Claude only arranges when the owner has switched it on (24 Dec 2026): anything else is Gemini, then Antigravity.
  if (own && !cleanChoice(project.buildWith) && !["opus", "sonnet"].includes(config.arrangeBy)) return buildConfig(config, { ai: "gemini", model: config.geminiModel });
  return own && !cleanChoice(project.buildWith) ? { ...config, mode: "claude", strictAi: true, claudeModel: config.arrangeBy } : buildConfig(config, project.buildWith);
}

/** Settings for planning, with the model picked on the Plan page. */
export function plannerConfig(config) {
  return config.plannerModel ? withChoice(config, cleanChoice({ ai: config.plannerAi, model: config.plannerModel })) : config;
}

/** The AI and model that would answer first, for showing on screen. null = no online AI. */
export function firstChoice(order, config) {
  if (!order.length) return null;
  return { ai: order[0], model: (order[0] === "claude" ? config.claudeModel : config.geminiModel) || (order[0] === "claude" ? "sonnet" : "auto") };
}

/** Who plans. No silent swap: if the chosen planner can't answer, planning waits and says why. */
export function plannerOrder(config = {}) {
  if (config.mode === "offline") return [];
  if (config.plannerAi === "claude") return ["claude"];
  if (config.plannerAi === "gemini") return config.geminiApiKey ? ["gemini"] : [];
  return engineOrder(config);
}

export function aiFor(engine, config) {
  return engine === "claude"
    ? { kind: "claude", model: config.claudeModel || "sonnet" }
    : { kind: "gemini", apiKey: config.geminiApiKey, model: config.geminiModel, exact: Boolean(config.exactModel) };
}

export const ENGINE_LABEL = { gemini: "Gemini", claude: "Claude" };

export function describeAiError(engine, err) {
  if (engine === "claude") return err instanceof ClaudeError ? err.message : `Claude failed: ${String(err?.message || err).slice(0, 160)}`;
  const msg = String(err?.message || err || "");
  if (/limit: 0\b/i.test(msg)) return "This Gemini model isn't in Google's free plan. Pick another model.";
  if (/quota|exceeded|rate.?limit|429|resource.?exhausted/i.test(msg)) {
    if (/per.?minute|PerMinute/i.test(msg)) return "Gemini's per-minute limit was hit; wait a minute and try again.";
    if (/per.?day|PerDay/i.test(msg)) return "Gemini's free daily limit is used up (it resets daily).";
    return "Gemini's free usage limit is reached (see aistudio.google.com/rate-limit).";
  }
  return `Gemini failed: ${msg.slice(0, 160)}`;
}

/** Tries each engine in order. Throws one readable error (with .reasons) when none of them answered. */
export async function runWithAi(config, task, { log = () => {}, status = claudeStatus, order = engineOrder(config) } = {}) {
  const reasons = [];
  for (const [i, engine] of order.entries()) {
    try {
      if (engine === "claude") {
        const s = status();
        if (!s.installed) throw new ClaudeError("missing", "Claude isn't installed on this PC.");
        if (!s.signedIn) throw new ClaudeError("signed-out", "Claude is signed out on this PC. Open a terminal, type claude, and sign in again.");
      }
      return await task(aiFor(engine, config));
    } catch (err) {
      const why = describeAiError(engine, err);
      reasons.push(why);
      const next = order[i + 1];
      log(next ? `${why} Trying ${ENGINE_LABEL[next]} instead...` : why);
    }
  }
  const error = new Error(reasons.join(" ") || (config.mode === "offline" ? "The app is set to offline mode." : "No AI is set up: add a Gemini key or turn on Claude."));
  error.reasons = reasons;
  throw error;
}
