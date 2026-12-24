// Instagram pages ("brand kits"). One app serves every page; each project belongs to at most one page.
// Nothing here talks to Instagram; lib/instagram.mjs does.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PAGE_PRESETS } from "./page-presets.mjs";
import { STORAGE_ROOT } from "./paths.mjs";

const PAGES_FILE = () => path.join(STORAGE_ROOT, "pages.json");
const HEX = /^#[0-9a-f]{6}$/i;
const LANGS = new Set(["english", "hinglish"]);

export const PLAN_FORMATS = ["paper-cut", "presenter", "ai-video", "reel", "carousel", "photo-post"];
const MAX_POSTS_PER_WEEK = 7;

function readFile() {
  try {
    const data = JSON.parse(fs.readFileSync(PAGES_FILE(), "utf8"));
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

function readAll() {
  const { pages } = readFile();
  return Array.isArray(pages) ? pages : [];
}

/** { "paper-cut": 2, ... }: whole posts per week for each format, at most one a day in total. */
export function cleanWeekMix(input) {
  const out = {};
  let total = 0;
  for (const f of PLAN_FORMATS) {
    const n = Math.min(MAX_POSTS_PER_WEEK - total, Math.max(0, Math.floor(Number(input?.[f]) || 0)));
    if (n > 0) out[f] = n;
    total += n;
  }
  return out;
}

function writeAll(pages, extra = {}) {
  const file = PAGES_FILE();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ ...readFile(), ...extra, pages }, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

export function cleanPageInput(input = {}, existing = {}) {
  const str = (v, max) => String(v ?? "").trim().slice(0, max);
  const name = "name" in input ? str(input.name, 40) : existing.name;
  if (!name) throw new Error("Give the page a name.");
  let handle = "handle" in input ? str(input.handle, 31).replace(/^@+/, "") : existing.handle || "";
  if (handle && !/^[a-z0-9._]{1,30}$/i.test(handle)) throw new Error("Instagram handles use only letters, numbers, dots and underscores.");
  const accent = "accent" in input ? str(input.accent, 7) : existing.accent || "";
  if (accent && !HEX.test(accent)) throw new Error("Accent colour must look like #FFD400.");
  const language = "language" in input ? str(input.language, 12) : existing.language || "english";
  return {
    name,
    handle,
    accent: accent ? accent.toUpperCase() : "",
    defaultStyleId: "defaultStyleId" in input ? str(input.defaultStyleId, 80) : existing.defaultStyleId || "",
    language: LANGS.has(language) ? language : "english",
    captionFooter: "captionFooter" in input ? str(input.captionFooter, 1500) : existing.captionFooter || "",
    // Content planner
    niche: "niche" in input ? str(input.niche, 600) : existing.niche || "",
    audience: "audience" in input ? str(input.audience, 600) : existing.audience || "",
    pillars: "pillars" in input ? str(input.pillars, 2000) : existing.pillars || "",
    facts: "facts" in input ? str(input.facts, 4000) : existing.facts || "",
    learned: "learned" in input ? str(input.learned, 3000) : existing.learned || "",
    postTime: "postTime" in input && /^([01]\d|2[0-3]):[0-5]\d$/.test(String(input.postTime)) ? String(input.postTime) : existing.postTime || "19:30",
    weekMix: "weekMix" in input ? cleanWeekMix(input.weekMix) : existing.weekMix || {},
    autopilot: "autopilot" in input ? input.autopilot === true : existing.autopilot === true,
  };
}

/** The owner's niches (23 Dec 2026) for pages made before pages had one. Runs once, and never replaces their own words. */
export function fillNiches(presets = PAGE_PRESETS) {
  if (readFile().nichesSeeded) return;
  const pages = readAll().map((p) => {
    const niche = presets.find((x) => x.handle === String(p.handle || p.name).toLowerCase())?.niche;
    return niche && !p.niche ? { ...p, niche } : p;
  });
  writeAll(pages, { nichesSeeded: true });
}

/** The owner's decision of 23 Dec 2026: Build Page posts every day. Runs once, and only if its week was still the old one. */
export function setDailyBuilds(presets = PAGE_PRESETS) {
  if (readFile().dailyBuildsSet) return;
  const daily = presets.find((x) => x.handle === "buildpage")?.weekMix;
  const old = JSON.stringify(cleanWeekMix({ "paper-cut": 2, carousel: 1 }));
  const pages = readAll().map((p) => (daily && String(p.handle || p.name).toLowerCase() === "buildpage" && JSON.stringify(cleanWeekMix(p.weekMix)) === old ? { ...p, weekMix: { ...daily } } : p));
  writeAll(pages, { dailyBuildsSet: true });
}

/** Runs a one-time change to what is stored, and remembers that it ran. */
export function runOnce(flag, change) {
  if (readFile()[flag]) return false;
  change();
  writeAll(readAll(), { [flag]: true });
  return true;
}

/** The owner's decision of 24 Dec 2026: two of Build Page' seven posts are in the Presenter style. Only if its week is still the one before. */
export const setPresenterWeek = (presets = PAGE_PRESETS) => runOnce("presenterWeekSet", () => {
  const week = presets.find((x) => x.handle === "buildpage")?.weekMix;
  const old = JSON.stringify(cleanWeekMix({ "paper-cut": 4, carousel: 3 }));
  writeAll(readAll().map((p) => (week && String(p.handle || p.name).toLowerCase() === "buildpage" && JSON.stringify(cleanWeekMix(p.weekMix)) === old ? { ...p, weekMix: { ...week } } : p)));
});

/** First run with the planner: add the owner's two pages, or fill the gaps of the ones already there. */
export function ensurePresetPages(presets = PAGE_PRESETS) {
  if (readFile().presetsSeeded) return false;
  const pages = readAll();
  for (const preset of presets) {
    const values = { ...cleanPageInput(preset), autopilot: false };
    const found = pages.find((p) => String(p.handle || p.name).toLowerCase() === preset.handle);
    if (!found) {
      pages.push({ id: `pg-${crypto.randomUUID().slice(0, 8)}`, ...values, createdAt: new Date().toISOString() });
      continue;
    }
    for (const [k, v] of Object.entries(values)) {
      if (found[k] === undefined || found[k] === "") found[k] = v;
    }
  }
  writeAll(pages, { presetsSeeded: true });
  return true;
}

export function listPages() {
  return readAll().sort((a, b) => a.name.localeCompare(b.name));
}

export function getPage(id) {
  if (!id) return null;
  return readAll().find((p) => p.id === id) || null;
}

export function createPage(input) {
  const pages = readAll();
  const clean = cleanPageInput(input);
  if (pages.some((p) => p.name.toLowerCase() === clean.name.toLowerCase())) {
    throw new Error(`A page called "${clean.name}" already exists.`);
  }
  const page = { id: `pg-${crypto.randomUUID().slice(0, 8)}`, ...clean, createdAt: new Date().toISOString() };
  pages.push(page);
  writeAll(pages);
  return page;
}

export function updatePage(id, input) {
  const pages = readAll();
  const idx = pages.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  const clean = cleanPageInput(input, pages[idx]);
  if (pages.some((p, i) => i !== idx && p.name.toLowerCase() === clean.name.toLowerCase())) {
    throw new Error(`A page called "${clean.name}" already exists.`);
  }
  pages[idx] = { ...pages[idx], ...clean, updatedAt: new Date().toISOString() };
  writeAll(pages);
  return pages[idx];
}

// Deleting a page never deletes projects: the caller unassigns them.
export function deletePage(id) {
  const pages = readAll();
  const next = pages.filter((p) => p.id !== id);
  if (next.length === pages.length) return false;
  writeAll(next);
  return true;
}

// A page's accent replaces the style's accent at render time. Other style choices stay.
export function applyPageBrand(style, page) {
  if (!style || !page?.accent) return style;
  return { ...style, palette: { ...(style.palette || {}), accent: page.accent } };
}
