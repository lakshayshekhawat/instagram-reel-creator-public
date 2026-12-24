// Content planner: the next 7 days for each page, from idea to a draft ready to check.
// Posts go out at their time once the owner schedules them (lib/schedule.mjs).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { plannerConfig, plannerOrder, runWithAi } from "./ai-router.mjs";
import { generateJsonWithAi } from "./gemini.mjs";
import { BRIEF_OPTIONS, briefOptions, cleanBrief, guideRules, NO_CLAUDE_CHARACTER, THREE_ASKS } from "./guides.mjs";
import { recentShowsText } from "./recent-shows.mjs";
import { SCRIPT_REF } from "./screen-refs.mjs";
import { estimateDialogueDuration } from "./local-ai.mjs";
import { isCloneVoiceId } from "./media.mjs";
import { PLAN_FORMATS, getPage, listPages, runOnce } from "./pages.mjs";
import { EXPORT_ROOT, STORAGE_ROOT, safeJoin, sanitizeSlug } from "./paths.mjs";
import { checkSlideScript, planWords } from "./approved-words.mjs";
import { formatScript, spokenText } from "./script-format.mjs";
import { COLLAGE_THEMES, lookStory, PRESENTER } from "./collage.mjs";
import { createProject, getProject, listProjects, saveProjectMeta } from "./projects.mjs";
import { checkFinished } from "./reviewer.mjs";
import { lessonsText } from "./lessons.mjs";
import { resultsText, saveStrategy } from "./page-results.mjs";
import { weeklyPixabayCheck } from "./object-search.mjs";
import { cleanUrl, refreshResearch, researchText, saveTopics } from "./research.mjs";
import { listStyles } from "./styles.mjs";

export const HORIZON_DAYS = 7;
const PLAN_FILE = () => path.join(STORAGE_ROOT, "plan.json");
const CHARACTER_STYLE = "scrapbook-sticker-character";
export const CAROUSEL_STYLE = "paper-cut-slides"; // the look of the paper-cut reels
const MAX_VIDEO_SEC = 45;
// One video a week per page tries this length instead of 20-30 seconds, so the results can be compared.
export const LENGTH_TEST = "45-60s";
const isVideo = (format) => ["paper-cut", "presenter", "ai-video", "reel"].includes(format);
/** The Presenter style is a paper-cut project with its own look, so voice, drafts, versions and export are shared. */
const projectFormat = (format) => (format === PRESENTER ? "paper-cut" : format);
const RETRY_AI_MS = 60 * 60 * 1000;
export const MAX_AUTO_ATTEMPTS = 3;
export const MAX_AI_WAITS = 6;
/** Ideas offered for each day, for the owner to choose from. */
export const IDEAS_PER_DAY = 3;

/** 1h, 2h, 4h... up to a day, so an AI that is down or out of quota isn't asked over and over. */
export const retryDelay = (tries) => Math.min(24 * 60 * 60 * 1000, RETRY_AI_MS * 2 ** Math.max(0, tries - 1));

/* ---------- dates (the owner's local day, never UTC) ---------- */

export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return localDate(new Date(y, m - 1, d + n, 12));
}

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && addDays(String(s), 0) === String(s);

/* ---------- storage ---------- */

export function listPlan() {
  try {
    const data = JSON.parse(fs.readFileSync(PLAN_FILE(), "utf8"));
    return Array.isArray(data.items) ? data.items : [];
  } catch (err) {
    if (err.code === "ENOENT") return [];
    // Never treat a damaged file as an empty plan: the next save would wipe it.
    throw new Error("The content plan file can't be read. Your plan was left untouched.");
  }
}

function writePlan(items) {
  const file = PLAN_FILE();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ items }, null, 2), "utf8");
  fs.renameSync(`${file}.tmp`, file);
}

export function getPlanItem(id) {
  return listPlan().find((i) => i.id === id) || null;
}

export function savePlanItem(id, patch) {
  const items = listPlan();
  const idx = items.findIndex((i) => i.id === id);
  if (idx === -1) return null;
  items[idx] = { ...items[idx], ...patch, updatedAt: new Date().toISOString() };
  writePlan(items);
  return items[idx];
}

/** Removes the plan entry only; a project already made for it stays. */
export function deletePlanItem(id) {
  const items = listPlan();
  const next = items.filter((i) => i.id !== id);
  if (next.length === items.length) return false;
  writePlan(next);
  return true;
}

const str = (v, max) => String(v ?? "").trim().slice(0, max);

/** The parts of a post that belong to its idea. */
function ideaFields(input, format) {
  return {
    title: str(input.title, 80) || str(input.idea, 60) || "Untitled",
    hook: str(input.hook, 200),
    altHooks: (Array.isArray(input.altHooks) ? input.altHooks : []).map((h) => str(h, 200)).filter(Boolean).slice(0, 4),
    idea: str(input.idea, 1500),
    takeaway: str(input.takeaway, 300),
    why: str(input.why, 300),
    // What the web search found that led to this post, with its address. Empty when no search result was behind it.
    basedOn: cleanUrl(input.basedOn?.url) ? { found: str(input.basedOn.found, 300), url: cleanUrl(input.basedOn.url) } : null,
    shots: (format === "reel" && Array.isArray(input.shots) ? input.shots : []).map((s) => str(s, 160)).filter(Boolean).slice(0, 6),
  };
}

export function newPlanItem(input) {
  const now = new Date().toISOString();
  const format = PLAN_FORMATS.includes(input.format) ? input.format : "paper-cut";
  const options = (Array.isArray(input.options) ? input.options : []).map((o) => ideaFields(o, format));
  return {
    id: `pl-${crypto.randomUUID().slice(0, 8)}`,
    pageId: input.pageId,
    date: input.date,
    format,
    ...ideaFields(input, format),
    // Made in steps, each waiting for the owner: idea, then script and look, then the post. Older items don't have this.
    steps: true,
    options, // the ideas to choose from; empty when the idea is the owner's own
    picked: null,
    scriptOk: false,
    look: "", // the owner's choice of look; empty = the recommended one
    // How to edit it, beat by beat, written by the planner and followed by the builder. null = not written yet.
    brief: cleanBrief(input.brief),
    // Only Reel films real life; every other format is made from the character pack and paper scenes.
    needsFootage: format === "reel",
    test: isVideo(format) && input.test === LENGTH_TEST ? LENGTH_TEST : "",
    // choose_idea | planned | preparing | check_script | needs_clips | waiting_ai | ready | failed | posted
    status: options.length ? "choose_idea" : "planned",
    projectId: "",
    error: "",
    attempts: 0,
    source: str(input.source, 60) || "owner",
    createdAt: now,
    updatedAt: now,
  };
}

export function addOwnIdea({ pageId, date, format, idea }) {
  if (!getPage(pageId)) throw new Error("Pick a page first.");
  if (!isDate(date) || date < localDate()) throw new Error("Pick today or a later day.");
  if (!str(idea, 1500)) throw new Error("Write the idea first.");
  if (!PLAN_FORMATS.includes(format)) throw new Error("Pick a format.");
  const item = newPlanItem({ pageId, date, format, idea });
  writePlan([...listPlan(), item]);
  return item;
}

export function cleanPlanPatch(body, item) {
  const patch = {};
  // Its files wait for their time as they are, so nothing about it may change meanwhile.
  if (["final", "scheduled", "posting", "check"].includes(item.schedule?.state) && ["date", "title", "hook", "idea", "useVersion", "buildWith"].some((k) => k in body)) throw new Error("This post is final. Press Change it first.");
  if ("date" in body) {
    if (!isDate(body.date)) throw new Error("That date isn't valid.");
    patch.date = body.date;
  }
  if ("posted" in body) {
    if (item.schedule?.state === "posting") throw new Error("It is being posted right now.");
    if (item.schedule) patch.schedule = body.posted ? { ...item.schedule, state: "posted", note: "" } : null; // never shared a second time
    patch.status = body.posted ? "posted" : "ready";
    patch.postedAt = body.posted ? new Date().toISOString() : "";
  }
  if (body.results && typeof body.results === "object") {
    patch.results = { ...(item.results || {}) };
    for (const k of ["views", "likes", "sends", "saves", "follows"]) {
      if (!(k in body.results)) continue;
      const raw = String(body.results[k] ?? "").trim();
      if (raw === "") delete patch.results[k];
      else if (/^\d{1,12}$/.test(raw)) patch.results[k] = Number(raw);
      else throw new Error("Results must be whole numbers.");
    }
  }
  const wording = ["title", "hook", "idea"].filter((k) => k in body);
  if (wording.length) {
    if (item.projectId || item.status === "preparing") throw new Error("This one is already being made. Change its script in the editor.");
    for (const k of wording) patch[k] = str(body[k], k === "idea" ? 1500 : 200);
    // A changed hook or idea makes the old edit brief wrong: a new one is written before the post is made.
    if (["hook", "idea"].some((k) => k in patch && patch[k] !== item[k])) patch.brief = null;
  }
  return patch;
}

/* ---------- which days get which format ---------- */

// The owner's choice, 24 Dec 2026: Wednesday and Saturday. Index 0 = Sunday.
const FIXED_DAYS = { [PRESENTER]: [3, 6] };

/** Spreads the week's posts across weekdays, alternating formats. Formats with fixed days take theirs first. */
export function weekdaySlots(weekMix = {}) {
  const slots = Array(7).fill(null);
  const left = PLAN_FORMATS.map((f) => {
    const days = (FIXED_DAYS[f] || []).slice(0, Number(weekMix[f]) || 0);
    for (const d of days) slots[d] = f;
    return [f, (Number(weekMix[f]) || 0) - days.length];
  }).filter(([, n]) => n > 0);
  const order = [];
  while (left.some(([, n]) => n > 0)) {
    for (const row of left) {
      if (row[1] > 0) {
        order.push(row[0]);
        row[1]--;
      }
    }
  }
  const free = [1, 2, 3, 4, 5, 6, 0].filter((d) => !slots[d]);
  const total = Math.min(free.length, order.length);
  for (let i = 0; i < total; i++) slots[free[Math.floor((i * free.length) / total)]] = order[i];
  return slots;
}

export function openSlots(page, { today = localDate(), items = listPlan() } = {}) {
  const slots = weekdaySlots(page.weekMix);
  const out = [];
  for (let i = 0; i < HORIZON_DAYS; i++) {
    const date = addDays(today, i);
    const [y, m, d] = date.split("-").map(Number);
    const format = slots[new Date(y, m - 1, d, 12).getDay()];
    if (format && !items.some((it) => it.pageId === page.id && it.date === date)) out.push({ date, format });
  }
  return out;
}

/* ---------- planning with AI ---------- */

const FORMAT_NOTES = {
  "paper-cut": "9:16 paper-cutout story with a voiceover, no filming needed, 20-30s. Usually told as a tiny third-person documentary ('This is Alex. He...'), so prefer ideas with a character, a flaw and a turn, using only the true facts",
  presenter: "9:16 talking video, 35-40s: the creator explains one useful thing straight to the camera while a card above shows it. Best for news plus what to do about it, a fix in 3 or 4 steps, or a prompt to copy. No filming needed",
  "ai-video": "9:16 animated skit between Alex and a deadpan Claude character at a desk, no filming needed, 20-30s",
  reel: "9:16 reel cut from real clips the creator films, with a voiceover, 20-30s. Give 3-5 easy shots of 3-6s each, no talking to camera",
  carousel: "4:5 swipe post, 4 slides, made to be saved, no filming needed",
  "photo-post": "single 4:5 post, no filming needed",
};

function historyText(items) {
  const past = items
    .filter((i) => i.status === "posted")
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 20)
    .map((i) => {
      const r = Object.entries(i.results || {}).map(([k, v]) => `${v} ${k}`).join(", ");
      return `- ${i.date} ${i.format}${i.test ? ` [test: ${i.test}]` : ""}: "${i.hook || i.title}" ${r ? `(${r})` : "(no results entered)"}`;
    });
  return past.join("\n") || "(none logged yet)";
}

const playbook = (name, title) => {
  const rules = guideRules(name);
  return rules ? `\n${title} (the owner's playbook, follow it):\n${rules}\n` : "";
};

/** Only the old AI video skits have Claude in the cast. */
const castRule = (list) => (list.some((x) => x.format !== "ai-video") ? `- ${list.some((x) => x.format === "ai-video") ? "In every format except ai-video: " : ""}${NO_CLAUDE_CHARACTER}\n` : "");

/** Shows the page's other posts used, planned ones included, newest first. */
const showsFor = (pageId, skipId = "") => recentShowsText({
  pageId,
  project: getProject(getPlanItem(skipId)?.projectId || "") || null,
  extra: listPlan().filter((i) => i.pageId === pageId && i.id !== skipId && (i.hook || i.brief)).sort((a, b) => b.date.localeCompare(a.date)).map((i) => [i.hook, i.idea, ...(i.brief?.beats || []).map((b) => `${b.say} ${b.onScreen}`)].join("\n")),
});

export function buildPlanPrompt({ page, slots, items, today, shows = "" }) {
  const ideas = (i) => (i.options?.length ? [...i.options, ...(i.seen || [])] : [i]);
  const recent = items.filter((i) => i.pageId === page.id && i.status !== "posted").flatMap(ideas).map((i) => `- ${i.title}: ${i.hook}`).join("\n");
  return `You plan Instagram content for @${page.handle || page.name}.
${resultsText(page.id, today)}

Today is ${today}. First search the web for what is going viral in this niche this week: search several parts of it, not one. Then build ideas on what you found, and use evergreen problems for the rest. Never claim something is trending unless your search showed it.
Also search which American shows and films, and which English pop songs, people are talking about now. Where a specific, famous moment that most fans remember at once makes the niche's point better, work it into an idea, and name the show and the moment so the script can use it. Leave it out when nothing that well known fits: never only a character's name. Never a Hindi or other Indian-language one. Never the same show twice in this plan.${shows ? `\n${shows}` : ""}

NICHE (the owner's words): ${page.niche || "(see the topics below)"}
First split the niche into its parts. The ideas in one slot must each come from a different part, so the owner always has a real choice, and every part must appear across the week. A part the facts below say little about still gets ideas: use what people in it are talking about now, told for the viewer.
AUDIENCE: ${page.audience || "(not given)"}
CONTENT PILLARS:
${page.pillars || "(not given)"}
TRUE FACTS ABOUT THE CREATOR (the only personal facts you may use):
${page.facts || "(none given)"}
WHAT HAS BEEN LEARNED SO FAR:
${page.learned || "(nothing yet)"}
PAST POSTS AND RESULTS:
${historyText(items.filter((i) => i.pageId === page.id))}
ALREADY PLANNED OR ALREADY OFFERED (don't repeat these):
${recent || "(none)"}
${playbook("virality", "WHAT MAKES A POST SPREAD")}${researchText()}
Instagram ranks reels mostly on watch time, sends to friends, and likes per reach. So for every post:
- The hook says what it's about in the first second, in 4 to 12 plain words. No "you won't believe", no vague teasers.
- Give one clear reason someone would send it to a friend or save it.
- One idea, one takeaway. Never a topic that was already posted or planned.
- Every post will end by asking to comment one word for one small thing the owner sends (a prompt, a checklist, the steps), and to save and share. Pick ideas where such a thing fits on one page.
- Language: ${page.language === "hinglish" ? "Hinglish in Roman script" : "plain English"}.
- Never invent the creator's experiences, results, numbers, dates or quotes. If the facts don't cover it, make it about the viewer's problem, a skit, or a how-to.
${castRule(slots)}
SLOTS TO FILL. The owner picks one idea per slot, so give exactly ${IDEAS_PER_DAY} ideas for each, strongest first. The ideas in one slot must differ in topic, not only in wording:
${slots.map((s, i) => `${i + 1}. ${s.date}: ${s.format} (${s.test ? `${FORMAT_NOTES[s.format].replace("20-30s", s.test)}. A length test: pick an idea with enough in it to fill the time` : FORMAT_NOTES[s.format]})`).join("\n")}

Return ONLY valid JSON:
{ "strategy": { "learned": ["1 to 3 plain sentences for the owner: what this page's own numbers show, with the numbers"], "changes": ["1 to 4 plain sentences: what you do differently in these posts because of it"] },
  "topics": [ { "topic": "what is being talked about in this niche this week, up to 6 of them", "why": "one sentence: what your search showed", "url": "the address your search returned" } ],
  "posts": [ {
  "slot": 1,
  "title": "3-6 word working title",
  "hooks": ["three different hooks, strongest first"],
  "idea": "2-3 short sentences, 60 words at most, quick to read and compare: what happens or is explained, concrete enough to write the script from",
  "takeaway": "the one thing the viewer can use",
  "why": "one sentence: who would send or save this, and why",
  "basedOn": { "found": "one sentence: what your search showed that makes this worth posting now", "url": "the address your search returned; leave both empty if no result was behind this idea" },
  "shots": ["only for reel: simple shots to film, else empty"]
} ] }`;
}

/** Writes the edit brief the builder follows, for an idea the owner already approved. themeId: the paper look, which may tell its story its own way. */
export function buildBriefPrompt({ page, posts, themeId = "", shows = "" }) {
  const formats = [...new Set(posts.map((p) => p.format))].filter((f) => BRIEF_OPTIONS[f]);
  const needShots = posts.some((p) => p.format === "reel" && !p.shots?.length);
  return `You are a tough Instagram editor directing a post for @${page.handle || page.name} before anything is made. Another AI builds it from your brief and makes no creative choices of its own.
TRUE FACTS ABOUT THE CREATOR:
${page.facts || "(none given)"}

PLAN:
${JSON.stringify(posts, null, 1)}
${playbook("virality", "WHAT MAKES A POST SPREAD")}${playbook("editing", "EDITING RULES")}${researchText()}
${lessonsText()}
${lookStory(themeId) ? `THE LOOK: ${COLLAGE_THEMES[themeId]?.label || "a talking presenter with a card above"}. ${lookStory(themeId)}\n` : ""}The owner has settled the idea, and the hook if there is one. Return both exactly as they are; only write a hook if it is empty.
${posts.some((p) => p.ideaWrittenFor) ? "The owner changed the format after the idea was written (see ideaWrittenFor). Keep its topic, facts and useful part, but tell it the way the new format does: ignore its slide numbers, shots and stage directions.\n" : ""}
Write the edit brief for that hook and idea.
- Beat 1 says the hook, word for word, and shows it on screen.
- say = the exact spoken line (6 to 14 words). onScreen = 1 to 6 words, never the whole spoken line. sec = how long the beat lasts. visual = 20 words at most: the options below plus what to emphasise. The builder animates each beat as a whole, so don't time single words.
- Video formats: 20 to 30 seconds in total, about 2.3 spoken words a second.${formats.includes(PRESENTER) ? " The presenter format is longer: 35 to 40 seconds, 95 to 115 spoken words in total." : ""} Only a post marked "test": "${LENGTH_TEST}" runs 45 to 60 seconds, with 14 to 18 beats and a small new question or turn every 10 seconds; this overrides any other length or beat count.
${formats.includes("paper-cut") ? `- paper-cut only: who = who says the line: narrator or alex, nobody else. scene = one plain sentence for the owner, who isn't technical: what we see happen, who is in it and what moves. No prop, pose or backdrop names in it. If the look has a narrator, give alex 2 to 4 short lines of his own.\n` : ""}- Every number, name or claim about the creator must be in the facts above.
${castRule(posts)}- Language: ${page.language === "hinglish" ? "Hinglish in Roman script" : "plain English"}.
- ${SCRIPT_REF} It goes in a beat's say, and its name in that beat's onScreen or visual.${shows ? ` ${shows}` : ""}
- ${THREE_ASKS}
- The last beats say these asks out loud, or on a carousel the last slide shows them: headline "Comment WORD", supporting line with what they get, save and share. On a photo post they go only in closing. closing = the same asks as one line. send = one plain sentence for the owner: the word, and exactly what to have ready for people who comment it.
- Use ONLY what the builder can draw or play:
${formats.map((f) => `  ${f}: ${briefOptions(f, themeId)}`).join("\n")}

Return ONLY valid JSON: { "posts": [ { "slot": 1, "hook": "final hook", "idea": "final idea", "why": "who sends or saves it, and why"${needShots ? ', "shots": ["3 to 5 easy shots of 3-6s each for the creator to film, no talking to camera"]' : ""}, "brief": { "beats": [ { "sec": 2.5, "say": "", "onScreen": "", "visual": "", "sound": ""${formats.includes("paper-cut") ? ', "who": "", "scene": ""' : ""} } ], "cover": "3-5 word cover text", "closing": "", "send": "", "notes": "one or two sentences on pace and tone" } } ] }`;
}

/** Days that already have a post but are still waiting for new ideas, after a change of plan. */
const wantIdeas = (pageId, today, items = listPlan()) => items.filter((i) => i.pageId === pageId && i.needsIdeas && i.status === "choose_idea" && i.date >= today);

const planning = new Set();
export const isPlanning = (pageId) => planning.has(pageId);

/**
 * Offers ideas for the empty days of the next week for one page. Never touches a day that already has a post.
 * With itemId: new ideas for that one day, whose ideas the owner didn't like.
 */
export async function planWeek({ pageId, itemId = "", config, log = () => {}, ask = generateJsonWithAi, today = localDate(), checkResults = null }) {
  const page = getPage(pageId);
  if (!page) throw new Error("Page not found");
  if (planning.has(pageId)) throw new Error("This page is already being planned.");
  const again = itemId ? getPlanItem(itemId) : null;
  if (itemId && again?.status !== "choose_idea") throw new Error("This post already has its idea.");
  const slots = again
    ? [{ date: again.date, format: again.format, test: again.test }]
    : [...openSlots(page, { today }), ...wantIdeas(pageId, today).map((i) => ({ date: i.date, format: i.format, test: i.test, itemId: i.id }))].sort((a, b) => a.date.localeCompare(b.date));
  if (!again && !Object.keys(page.weekMix || {}).length) throw new Error(`Set how many posts a week ${page.name} should get (Pages, then ${page.name}).`);
  if (!slots.length) return { added: [], provider: "" };
  const order = plannerOrder(config);
  if (!order.length) throw new Error("Planning needs an online AI. Add a Gemini key or turn on Claude in AI settings.");
  const testedLately = listPlan().some((i) => i.pageId === pageId && i.test && i.date > addDays(today, -HORIZON_DAYS));
  const testSlot = again || testedLately ? null : slots.find((s) => isVideo(s.format) && s.format !== PRESENTER && !s.itemId);
  if (testSlot) testSlot.test = LENGTH_TEST;
  planning.add(pageId);
  try {
    if (checkResults && !again) await checkResults(page, log); // how the last posts did, before any idea
    await refreshResearch({ today, log, search: (text) => runWithAi(plannerConfig(config), (ai) => ask({ ai, parts: [{ text }], temperature: 0.2, useWebSearch: true }), { log, order }) });
    await weeklyPixabayCheck(config, { log });
    log(`Checking what's popular in this niche and finding ideas for ${slots.length} post${slots.length === 1 ? "" : "s"}...`, 15, "Finding ideas");
    config = plannerConfig(config);
    const first = await runWithAi(
      config,
      async (ai) => {
        const res = await ask({ ai, parts: [{ text: buildPlanPrompt({ page, slots, items: listPlan(), today, shows: showsFor(pageId, itemId) }) }], temperature: 0.8, useWebSearch: true });
        const usable = (Array.isArray(res.data?.posts) ? res.data.posts : []).filter((p) => slots[Number(p?.slot) - 1] && str(p.idea, 10));
        if (!usable.length) throw new Error("the plan came back empty");
        return { posts: usable, topics: res.data.topics, strategy: res.data.strategy, provider: res.provider };
      },
      { log, order },
    );
    saveTopics(pageId, first.topics);
    if (!again) saveStrategy(pageId, first.strategy);
    const optionsFor = (n) => first.posts.filter((p) => Number(p.slot) === n).slice(0, IDEAS_PER_DAY).map((p) => {
      const hooks = Array.isArray(p.hooks) ? p.hooks : [];
      return { ...p, hook: hooks[0], altHooks: hooks.slice(1) };
    });
    if (again) {
      const now = getPlanItem(itemId);
      if (now?.status !== "choose_idea") return { added: [], provider: first.provider };
      const options = optionsFor(1).map((o) => ideaFields(o, now.format));
      return { added: [savePlanItem(itemId, { options, needsIdeas: "", seen: [...(now.seen || []), ...now.options].slice(-12), title: options[0].title })], provider: first.provider };
    }
    // Re-read: the owner may have added or moved posts while the AI was thinking.
    const items = listPlan();
    const added = [];
    for (const [n, slot] of slots.entries()) {
      const options = optionsFor(n + 1);
      if (slot.itemId) {
        const i = items.find((x) => x.id === slot.itemId);
        if (options.length && i?.needsIdeas && i.status === "choose_idea") {
          const fresh = options.map((o) => ideaFields(o, i.format));
          Object.assign(i, i.needsIdeas === "add" ? { options: [...i.options, ...fresh].slice(0, IDEAS_PER_DAY) } : { options: fresh, seen: [...(i.seen || []), ...i.options].slice(-12), title: fresh[0].title }, { needsIdeas: "" });
          added.push(i);
        }
        continue;
      }
      if (!options.length || items.some((i) => i.pageId === pageId && i.date === slot.date)) continue;
      added.push(newPlanItem({ pageId, date: slot.date, format: slot.format, test: slot.test, title: options[0].title, options, source: first.provider }));
    }
    writePlan([...items, ...added.filter((a) => !items.includes(a))]);
    return { added, provider: first.provider };
  } finally {
    planning.delete(pageId);
  }
}

/** Writes the edit brief for one post that has none: the owner's own idea, or one whose wording changed. */
export async function writeBrief({ item, config, log = () => {}, ask = generateJsonWithAi }) {
  const page = getPage(item.pageId);
  const order = plannerOrder(config);
  config = plannerConfig(config);
  if (!page || !order.length) throw new Error("Planning needs an online AI. Add a Gemini key or turn on Claude in AI settings.");
  const posts = [{ slot: 1, format: item.format, title: item.title, hook: item.hook, idea: item.idea, takeaway: item.takeaway, shots: item.format === "reel" ? item.shots : [], test: item.test || "", ...(item.plannedFormat && item.plannedFormat !== item.format ? { ideaWrittenFor: item.plannedFormat } : {}) }];
  return runWithAi(config, async (ai) => {
    const res = await ask({ ai, parts: [{ text: buildBriefPrompt({ page, posts, shows: showsFor(item.pageId, item.id), themeId: item.format === PRESENTER ? PRESENTER : item.format === "paper-cut" ? lookFor(item)?.id : "" }) }], temperature: 0.3 });
    const out = res.data?.posts?.[0];
    const brief = cleanBrief(out?.brief);
    if (!brief) throw new Error("the edit brief came back empty");
    if (item.format !== "ai-video") for (const b of brief.beats) if (b.who === "claude") b.who = "narrator";
    const shots = item.format === "reel" && !item.shots?.length ? ideaFields(out, "reel").shots : [];
    return { brief, hook: item.hook || str(out.hook, 200), ...(shots.length ? { shots } : {}) };
  }, { log, order });
}

/* ---------- making a post ---------- */

export function hasFootage(project) {
  return (project?.media || []).some((m) => m.role !== "music" && m.role !== "voiceover" && m.role !== "line_vo" && (m.isImage || m.hasVideo));
}

const isLocalOnly = (provider) => /^local/i.test(String(provider || "local"));

/** The status to act on: what's really on disk wins over what was last written down. */
export function effectiveStatus(item, project) {
  if (["posted", "preparing"].includes(item.status)) return item.status;
  const isImage = ["carousel", "photo-post"].includes(item.format);
  const done = project && (isImage ? (project.outputSlides || []).length > 0 : Boolean(project.draftUrl || project.finalUrl));
  if (done && item.status !== "failed" && item.status !== "waiting_ai") return "ready";
  if (item.status === "ready") return "planned"; // its draft was discarded or its project deleted
  if (item.status === "needs_clips" && hasFootage(project)) return "planned";
  return item.status;
}

export function projectBrief(item) {
  return [item.hook && `Hook (open with this): ${item.hook}`, item.idea, item.takeaway && `Takeaway: ${item.takeaway}`].filter(Boolean).join("\n");
}

/** The idea and the edit brief as the project keeps them. The brief only counts while that idea and format stand. */
function briefFields(item) {
  const storyIdea = projectBrief(item);
  return { storyIdea, editBrief: item.brief ? { ...item.brief, forIdea: storyIdea, format: projectFormat(item.format) } : null };
}

/* ---------- looks ---------- */

export const DEFAULT_PAPER_LOOK = "real-places"; // approved by the owner for both pages, 24 Dec 2026
const DEFAULT_REEL_LOOK = "paper-grid-action";

/** The looks the owner can choose from, per format. Slides and AI videos have only one, so they aren't listed. */
export function lookChoices() {
  return {
    "paper-cut": Object.entries(COLLAGE_THEMES).filter(([, t]) => !t.trial).map(([id, t]) => ({ id, label: t.label })),
    reel: listStyles().filter((s) => s.category === "standard" && s.mediaMode !== "character").map((s) => ({ id: s.id, label: s.name })),
  };
}

/** The look a post gets: the owner's choice, or the recommended one. null when its format has only one. */
export function lookFor(item, choices = lookChoices()) {
  const list = choices[item.format];
  if (!list) return null;
  const page = getPage(item.pageId);
  const recommended = item.format === "paper-cut" ? DEFAULT_PAPER_LOOK : list.some((l) => l.id === page?.defaultStyleId) ? page.defaultStyleId : DEFAULT_REEL_LOOK;
  const look = list.find((l) => l.id === item.look) || list.find((l) => l.id === recommended);
  return look ? { ...look, recommended: look.id === recommended } : null;
}

const lookPatch = (item) => {
  if (item.format === PRESENTER) return { paperTheme: PRESENTER };
  const look = lookFor(item);
  return look ? (item.format === "paper-cut" ? { paperTheme: look.id } : { styleId: look.id }) : {};
};

/* ---------- the owner's approvals ---------- */

/** The item with its project, when it is really waiting at this step. */
function atStep(id, status) {
  const item = getPlanItem(id);
  if (!item) throw new Error("This post is no longer in the plan.");
  const project = item.projectId ? getProject(item.projectId) : null;
  if (effectiveStatus(item, project) !== status) throw new Error(status === "choose_idea" ? "This post already has its idea." : "This script isn't waiting for you any more.");
  return { item, project };
}

/** Clears what was written for the last idea or look, so it is written again. */
function startOver(project, item) {
  if (!project) return;
  const footer = getPage(item.pageId)?.captionFooter;
  saveProjectMeta(project.id, { title: item.title, ...briefFields(item), ...lookPatch(item), storyPrompt: "", lastAutoScript: "", scriptLocked: false, postCaption: footer ? `\n\n${footer}` : "", lastAutoCaption: "", lastAutoCaptionSource: "" });
}

/** Step 1: the owner picks one of the day's ideas, and which of its opening lines to use, or writes their own. The script comes next. */
export function pickIdea(id, { option, hook = "", own = "" }) {
  const { item, project } = atStep(id, "choose_idea");
  const idea = str(own, 1500) ? ideaFields({ idea: own }, item.format) : item.options[Number(option)];
  if (!idea) throw new Error("Pick one of the ideas.");
  const hooks = [idea.hook, ...idea.altHooks];
  const opening = hooks.includes(hook) ? hook : idea.hook;
  const next = savePlanItem(id, { ...idea, hook: opening, altHooks: hooks.filter((h) => h && h !== opening), picked: str(own, 1500) ? "own" : Number(option), needsIdeas: "", brief: null, scriptOk: false, status: "planned", error: "", attempts: 0 });
  startOver(project, next);
  return next;
}

/** Posts whose style can still change: nothing has been made for them yet. */
const FORMAT_OPEN = ["choose_idea", "check_script", "planned", "waiting_ai", "failed", "needs_clips"];
export const canChangeFormat = (item, project) => FORMAT_OPEN.includes(effectiveStatus(item, project)) && !(project?.draftUrl || project?.finalUrl || project?.outputSlides?.length);

/** The owner's choice of style for one post; the planned one stays marked as recommended. A script written for the old style is written again. */
export function changeFormat(id, format) {
  const item = getPlanItem(id);
  if (!item) throw new Error("This post is no longer in the plan.");
  if (!PLAN_FORMATS.includes(format)) throw new Error("Pick one of the styles.");
  if (!canChangeFormat(item, item.projectId ? getProject(item.projectId) : null)) throw new Error("This post is already made, so its style can't change.");
  if (format === item.format) return item;
  const plannedFormat = item.plannedFormat || item.format, plannedTest = item.plannedTest ?? (item.test || "");
  return savePlanItem(id, {
    format, plannedFormat, plannedTest,
    test: isVideo(format) && format !== PRESENTER ? plannedTest : "",
    needsFootage: format === "reel",
    // The old project was made for the old style. It stays in the editor, with any clips in it.
    projectId: "", jobId: "", brief: null, scriptOk: false, look: "", error: "", attempts: 0,
    status: item.status === "choose_idea" ? "choose_idea" : "planned",
    // Posts from before the approval steps get them now.
    ...(item.steps ? {} : { steps: true, options: [], picked: null, shots: [] }),
  });
}

/** Back to step 1. The script written for the old idea is dropped when a new one is picked. */
export function reopenIdeas(id) {
  const { item } = atStep(id, "check_script");
  if (!item.options?.length) throw new Error("This idea is your own. Remove it and add another one.");
  return savePlanItem(id, { status: "choose_idea", picked: null, scriptOk: false });
}

/** Writes the script again, from a new edit brief. */
export function rewriteScript(id) {
  const { project } = atStep(id, "check_script");
  const next = savePlanItem(id, { brief: null, scriptOk: false, status: "planned", error: "", attempts: 0 });
  startOver(project, next);
  return next;
}

/** Another look. rewrite: true when that look tells its story differently, so the script has to be written again. */
export function setLook(id, look) {
  const { item, project } = atStep(id, "check_script");
  if (!lookChoices()[item.format]?.some((l) => l.id === look)) throw new Error("Pick one of the looks.");
  const before = lookFor(item)?.id;
  const next = savePlanItem(id, { look });
  if (item.format === "paper-cut" && lookStory(before) !== lookStory(look)) return { item: rewriteScript(id), rewrite: true };
  if (project) saveProjectMeta(project.id, lookPatch(next));
  return { item: next, rewrite: false };
}

/** Step 2: the owner approves the script, as they left it on screen, and the look. Only now can the post be made. */
export function approveScript(id, { script } = {}) {
  const { project } = atStep(id, "check_script");
  const words = str(script ?? project?.storyPrompt, 8000).replace(/\r/g, "");
  if (!project || !words || (project.format === "paper-cut" && !spokenText(words))) throw new Error("The script is empty.");
  const slides = ["carousel", "photo-post"].includes(project.format) ? { slideCount: checkSlideScript(words, project.format) } : {};
  saveProjectMeta(project.id, { storyPrompt: words, scriptLocked: true, ...slides, ...fitLength(project, words) });
  return savePlanItem(id, { scriptOk: true, status: "planned", error: "", attempts: 0 });
}

/** Creates the project for a plan item, once. Asking again returns the same project. */
export function ensureProject(item) {
  const existing = item.projectId ? getProject(item.projectId) : null;
  if (existing) return existing;
  const page = getPage(item.pageId);
  const isImage = item.format === "carousel" || item.format === "photo-post";
  const proj = createProject({
    title: item.title,
    format: projectFormat(item.format),
    styleId: item.format === "carousel" ? CAROUSEL_STYLE : isImage ? CHARACTER_STYLE : page?.defaultStyleId && page.defaultStyleId !== CHARACTER_STYLE ? page.defaultStyleId : "paper-grid-action",
    characterOverlay: projectFormat(item.format) === "paper-cut" ? "alex" : item.format === "ai-video" ? "both" : "auto",
  });
  const patch = {
    pageId: item.pageId,
    language: page?.language || "english",
    ...briefFields(item),
    postCaption: page?.captionFooter ? `\n\n${page.captionFooter}` : "",
    planItemId: item.id,
    ...(item.test ? { lengthTest: item.test, targetDurationSec: 52 } : {}),
    ...(item.buildWith ? { buildWith: item.buildWith } : {}),
  };
  if (item.format === "reel") patch.audioMode = "tts";
  Object.assign(patch, lookPatch(item));
  if (proj.paperColors && page?.accent) patch.paperColors = { ...proj.paperColors, accent: page.accent };
  saveProjectMeta(proj.id, patch);
  savePlanItem(item.id, { projectId: proj.id });
  return getProject(proj.id);
}

/** Does Instagram want its AI label on this one? Its rule covers realistic AI voices, not cartoons. */
export function needsAiLabel(project) {
  return Boolean(project && !["carousel", "photo-post"].includes(project.format) && ["tts", "hybrid"].includes(project.audioMode));
}

/**
 * Idea → script → frames → voice → draft. Safe to run again: finished steps are kept.
 * Stops without rendering when only the basic built-in planner answered, or when clips are missing.
 */
export async function prepareItem({ id, config, log, steps }) {
  let item = getPlanItem(id);
  if (!item) throw new Error("This post is no longer in the plan.");
  if (["ready", "posted"].includes(effectiveStatus(item, item.projectId ? getProject(item.projectId) : null))) return item;
  savePlanItem(id, { status: "preparing", error: "", attempts: (item.attempts || 0) + 1, lastTriedAt: new Date().toISOString() });
  try {
    if (item.steps && item.options.length && item.picked === null) return savePlanItem(id, { status: "choose_idea", attempts: 0 });
    let proj = ensureProject(item);
    const pid = proj.id;
    const waitForAi = (error = "No online AI answered, so this wasn't made with the basic backup writer. It tries again on its own later, or press Try again.") =>
      savePlanItem(id, { status: "waiting_ai", error });

    // Nothing is built without the planner's brief. A post whose script exists already is past this point.
    if (!item.brief && !proj.storyPrompt?.trim() && steps.writeBrief) {
      log("Writing the edit brief...", 2, "Writing the edit brief");
      const before = projectBrief(item);
      try {
        item = savePlanItem(id, await steps.writeBrief({ item, config, log: (m) => log(m) }));
      } catch (err) {
        return waitForAi(`The edit brief couldn't be written. ${err.message} It tries again on its own later, or press Try again.`);
      }
      // Keep whatever the owner typed into the idea box in the editor.
      if (String(proj.storyIdea || "").trim() === before.trim()) proj = saveProjectMeta(pid, briefFields(item));
    }

    // The owner reads the script and the look before anything is made. A script written just now is never approved yet.
    if (item.steps) {
      if (!getProject(pid).storyPrompt?.trim()) {
        const ready = scriptFromBrief(item.brief, item.format);
        if (ready) saveProjectMeta(pid, { storyPrompt: ready, lastAutoScript: ready, ...fitLength(getProject(pid), ready) });
        else if (!(await writePostScript({ projectId: pid, config, log, steps }))) return waitForAi();
        saveProjectMeta(pid, { scriptLocked: false });
        item = savePlanItem(id, { scriptOk: false });
      }
      if (!item.scriptOk) return savePlanItem(id, { status: "check_script", error: "", attempts: 0 });
    }

    const made = await buildPost({ projectId: pid, needsFootage: item.needsFootage, config, log, steps });
    if (made === "waiting_ai") return waitForAi();
    if (made === "needs_clips") return savePlanItem(id, { status: "needs_clips", attempts: 0 });
    // The corrected copy takes over only when it scores better. Both stay on the Plan page to compare.
    const fixed = steps.fix ? await steps.fix({ projectId: pid, config, log }) : null;
    // It may never swap an approved script for other words.
    const takesOver = fixed?.better && (!getProject(pid).scriptLocked || planWords(getProject(fixed.projectId).plan) === planWords(getProject(pid).plan));
    return savePlanItem(id, { status: "ready", error: "", attempts: 0, ...(takesOver ? { projectId: fixed.projectId } : {}) });
  } catch (err) {
    // Every AI said no (a used-up limit, a busy model): wait and try again, instead of giving up.
    if (err?.reasons) {
      savePlanItem(id, { status: "waiting_ai", error: String(err.message).slice(0, 400) });
      return getPlanItem(id);
    }
    savePlanItem(id, { status: "failed", error: String(err?.message || err).slice(0, 400) });
    throw err;
  }
}

/** How long the video runs, from the words in its script. Slides have no length. */
function fitLength(proj, script) {
  if (["carousel", "photo-post"].includes(proj.format)) return {};
  const est = estimateDialogueDuration({ storyPrompt: script, format: proj.format, castMode: proj.characterOverlay, audioMode: proj.audioMode === "auto" ? "tts" : proj.audioMode, targetDurationSec: proj.targetDurationSec });
  return { targetDurationSec: Math.min(proj.lengthTest ? 60 : MAX_VIDEO_SEC, Math.max(15, est.suggestedDurationSec)) };
}

/** The planner's brief already holds every line, so the owner can read the script without waiting for the builder AI. */
export function scriptFromBrief(brief, format) {
  const beats = brief?.beats || [];
  if (format === "photo-post") return beats.slice(0, 1).map((b) => `${b.onScreen} | ${b.say}`).join("");
  if (format === "carousel") return beats.map((b, i) => `Slide ${i + 1}: ${b.onScreen} | ${b.say}`).join("\n");
  if (format === "paper-cut") return formatScript(beats.map((b) => ({ speaker: b.who, say: b.say, scene: beats.some((x) => x.who && x.who !== "alex") ? b.scene : "" })));
  return beats.map((b) => b.say).filter(Boolean).join("\n");
}

/** Writes the script into the project. false: only the basic built-in writer answered, which is never used. */
async function writePostScript({ projectId: pid, config, log, steps }) {
  const proj = getProject(pid);
  log("Writing the script...", 5, "Writing the script");
  const params = {
    idea: proj.storyIdea,
    format: proj.format,
    audioMode: proj.audioMode === "auto" ? "tts" : proj.audioMode,
    castMode: proj.format === "ai-video" ? proj.characterOverlay : "both",
    language: proj.language,
    targetDurationSec: proj.targetDurationSec,
    slideCount: proj.slideCount,
  };
  const result = await steps.writeScript({ config, params, projectId: pid, log: (m) => log(m) });
  if (isLocalOnly(result.provider) || !result.script) return false;
  saveProjectMeta(pid, { storyPrompt: result.script, ...fitLength(proj, result.script) });
  return true;
}

/** Script → frames → voice → draft for one project; finished steps are kept. Returns ready | waiting_ai | needs_clips. */
export async function buildPost({ projectId: pid, needsFootage = false, config, log, steps }) {
  const proj = getProject(pid);
  if (!proj) throw new Error("Project not found");
  if (!proj.storyPrompt?.trim() && !(await writePostScript({ projectId: pid, config, log, steps }))) return "waiting_ai";

  if (needsFootage && !hasFootage(getProject(pid))) return "needs_clips";

  const isImage = ["carousel", "photo-post"].includes(proj.format);
  const scaled = (from, to) => (m, pct, stage) => log(m, typeof pct === "number" ? from + Math.round((pct * (to - from)) / 100) : undefined, stage);
  let current = getProject(pid);
  if (!(current.previewFrames || []).length || isLocalOnly(current.providerUsed)) {
    await steps.prepareFrames({ projectId: pid, config, log: scaled(15, isImage ? 98 : 45) });
    current = getProject(pid);
    if (isLocalOnly(current.providerUsed)) return "waiting_ai";
  }
  if (!isImage && !current.draftUrl) await steps.renderDraft({ projectId: pid, quality: "draft", config, log: scaled(45, 95) });
  if (steps.review) await checkFinished({ projectId: pid, config, log, review: steps.review });
  return "ready";
}

/* ---------- the owner's changes of 24 Dec 2026 ---------- */

/**
 * Runs once. Build Page: paper-cuts made before the approval steps go back to "pick an idea", with their own idea first
 * and the finished video kept as a fallback; Wednesday and Saturday posts still waiting for a pick become the Presenter style.
 */
export const redoOldPaperCuts = (today = localDate()) => runOnce("oldPaperCutsRedone", () => {
  const page = listPages().find((p) => String(p.handle || p.name).toLowerCase() === "buildpage");
  if (!page) return;
  const slots = weekdaySlots(page.weekMix);
  const items = listPlan();
  for (const i of items) {
    if (i.pageId !== page.id || i.date < today) continue;
    const [y, m, d] = i.date.split("-").map(Number);
    if (i.format === "paper-cut" && !i.steps && !i.exportedAt && effectiveStatus(i, i.projectId ? getProject(i.projectId) : null) === "ready") {
      Object.assign(i, { steps: true, options: [ideaFields(i, i.format)], needsIdeas: "add", picked: null, brief: null, scriptOk: false, look: "", status: "choose_idea", error: "", attempts: 0, oldProjectId: i.projectId, oldIdea: { ...ideaFields(i, i.format), brief: i.brief || null }, projectId: "", jobId: "" });
    } else if (i.status === "choose_idea" && slots[new Date(y, m - 1, d, 12).getDay()] === PRESENTER && i.format !== PRESENTER) {
      Object.assign(i, { format: PRESENTER, test: "", needsFootage: false, needsIdeas: "replace" });
    }
  }
  writePlan(items);
});

/** The video a post had before it was redone, or null once its project was turned into something else (another page, or no post at all). */
export function oldVideoProject(item) {
  const old = item?.oldProjectId ? getProject(item.oldProjectId) : null;
  return old && old.planItemId === item.id && (old.pageId || "") === (item.pageId || "") ? old : null;
}

/** Puts back the video a post had before it was redone. Anything made since stays in the editor. */
export function useOldVideo(id) {
  const item = getPlanItem(id);
  const old = oldVideoProject(item);
  if (!old || !(old.draftUrl || old.finalUrl)) throw new Error("The old video isn't there any more.");
  if (item.status === "posted") throw new Error("This post is already on Instagram.");
  // Its own title, hook and brief come back too: the export folder and the results are kept under them.
  const format = item.plannedFormat || item.format;
  return savePlanItem(id, { ...item.oldIdea, format, needsFootage: format === "reel", test: item.plannedTest ?? (item.test || ""), projectId: old.id, oldProjectId: "", oldIdea: null, needsIdeas: "", status: "ready", error: "", exportedAt: "" });
}

/* ---------- autopilot ---------- */

/** After a restart nothing is running any more: anything left mid-way goes back in line. */
export function recoverInterrupted() {
  const items = listPlan();
  let n = 0;
  for (const i of items) {
    if (i.status !== "preparing") continue;
    i.status = "planned";
    n++;
  }
  if (n) writePlan(items);
  return n;
}

/** The next thing to do on its own, or null: plan a page whose week is running low, else make the nearest post. */
export function nextAutoStep({ now = new Date(), items = listPlan(), pages = listPages(), lastPlanTry = new Map() } = {}) {
  const today = localDate(now);
  const auto = pages.filter((p) => p.autopilot && Object.keys(p.weekMix || {}).length);
  for (const page of auto) {
    const missing = openSlots(page, { today, items }).length;
    const perWeek = weekdaySlots(page.weekMix).filter(Boolean).length;
    if ((missing >= Math.ceil(perWeek / 2) || wantIdeas(page.id, today, items).length) && now - (lastPlanTry.get(page.id)?.at || 0) > retryDelay(lastPlanTry.get(page.id)?.tries || 1)) return { type: "plan", pageId: page.id };
  }
  const ids = new Set(auto.map((p) => p.id));
  const due = items
    .filter((i) => ids.has(i.pageId) && i.date >= today && i.date < addDays(today, HORIZON_DAYS))
    .filter((i) => i.status === "planned" || i.status === "waiting_ai")
    .filter((i) => (i.attempts || 0) < (i.status === "waiting_ai" ? MAX_AI_WAITS : MAX_AUTO_ATTEMPTS))
    .filter((i) => i.status !== "waiting_ai" || now - new Date(i.lastTriedAt || 0) > retryDelay(i.attempts || 1))
    .sort((a, b) => a.date.localeCompare(b.date));
  return due.length ? { type: "prepare", id: due[0].id } : null;
}

/* ---------- export folder ---------- */

function renderFile(proj, url) {
  const m = /^\/media\/projects\/[^/]+\/renders\/(.+?)(?:\?|$)/.exec(String(url || ""));
  return m ? safeJoin(proj.dir, "renders", ...m[1].split("/").map(decodeURIComponent)) : "";
}

export function exportFolder(item) {
  const page = getPage(item.pageId);
  return safeJoin(EXPORT_ROOT, sanitizeSlug(page?.handle || page?.name, "no-page"), `${item.date} ${sanitizeSlug(item.title, "post")}`);
}

/** Copies the finished files and the caption into one folder per post, ready to upload. */
export function writeExportFolder(id) {
  const item = getPlanItem(id);
  const proj = item?.projectId ? getProject(item.projectId) : null;
  if (!proj) throw new Error("Project not found");
  const isImage = ["carousel", "photo-post"].includes(proj.format);
  const files = isImage
    ? (proj.outputSlides || []).map((s, i) => [renderFile(proj, s.url), `slide-${i + 1}.png`])
    : [[renderFile(proj, proj.finalUrl), "video.mp4"], [renderFile(proj, proj.coverUrl), "cover.png"]];
  if (!files.length || !files[0][0] || !fs.existsSync(files[0][0])) throw new Error("The finished file is missing. Render it again.");
  const dir = exportFolder(item);
  fs.mkdirSync(dir, { recursive: true });
  for (const [from, name] of files) if (from && fs.existsSync(from)) fs.copyFileSync(from, path.join(dir, name));
  fs.writeFileSync(path.join(dir, "caption.txt"), `${String(proj.postCaption || "").trim()}\n`, "utf8");
  if (needsAiLabel(proj)) {
    const voice = isCloneVoiceId(proj.voiceId || proj.voiceAlex) ? "an AI copy of your voice" : "an AI voice";
    fs.writeFileSync(path.join(dir, "before-posting.txt"), `Turn on Instagram's AI label when you post this: it uses ${voice}.\n`, "utf8");
  }
  savePlanItem(id, { exportedAt: new Date().toISOString() });
  return dir;
}
