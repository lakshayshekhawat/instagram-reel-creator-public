import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "reel-studio-plan-"));
process.env.REEL_STUDIO_STORAGE = tmp;

const planner = await import("../lib/planner.mjs");
const pages = await import("../lib/pages.mjs");
const projects = await import("../lib/projects.mjs");
const router = await import("../lib/ai-router.mjs");
const claude = await import("../lib/claude-cli.mjs");

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const CFG = { mode: "auto", geminiApiKey: "k", claudeBackup: true, claudeModel: "sonnet" };
const signedIn = () => ({ installed: true, signedIn: true });

test("AI order follows the owner's switch", () => {
  assert.deepEqual(router.engineOrder(CFG), ["gemini", "claude"]);
  assert.deepEqual(router.engineOrder({ ...CFG, claudeBackup: false }), ["gemini"]);
  assert.deepEqual(router.engineOrder({ ...CFG, mode: "claude" }), ["claude", "gemini"]);
  assert.deepEqual(router.engineOrder({ ...CFG, mode: "gemini" }), ["gemini"], "Gemini only never calls Claude");
  assert.deepEqual(router.engineOrder({ ...CFG, mode: "offline" }), []);
  assert.deepEqual(router.engineOrder({ ...CFG, geminiApiKey: "" }), ["claude"]);
});

test("when Gemini fails, Claude answers; when both fail, both reasons are given", async () => {
  const used = [];
  const out = await router.runWithAi(CFG, async (ai) => {
    used.push(ai.kind);
    if (ai.kind === "gemini") throw new Error("429 quota exceeded");
    return "ok";
  }, { status: signedIn });
  assert.equal(out, "ok");
  assert.deepEqual(used, ["gemini", "claude"]);
  await assert.rejects(
    router.runWithAi(CFG, async () => { throw new Error("429 quota"); }, { status: () => ({ installed: true, signedIn: false }) }),
    /Gemini.*limit.*signed out/s,
  );
});

test("Claude runs without API keys or another session's settings", () => {
  const env = claude.cleanClaudeEnv({ PATH: "p", ANTHROPIC_API_KEY: "x", ANTHROPIC_AUTH_TOKEN: "x", CLAUDECODE: "1", CLAUDE_CODE_SESSION_ID: "s", USERPROFILE: "u" });
  assert.deepEqual(Object.keys(env).sort(), ["PATH", "USERPROFILE"]);
});

test("Claude's failures become clear messages, and a bad answer is retried once", async () => {
  const line = (o) => JSON.stringify({ type: "result", ...o });
  assert.throws(() => claude.readClaudeOutput(line({ is_error: true, result: "Not logged in · Please run /login" })), (e) => e.kind === "signed-out");
  assert.throws(() => claude.readClaudeOutput(line({ is_error: true, result: "You've hit your usage limit" })), (e) => e.kind === "limit");
  assert.throws(() => claude.readClaudeOutput("", "boom"), (e) => e.kind === "failed");
  assert.equal(claude.readClaudeOutput(line({ subtype: "success", result: "{}" })).text, "{}");
  let calls = 0;
  const run = async () => ({ text: ++calls === 1 ? "sorry" : '```json\n{"a":1}\n```' });
  const res = await claude.generateJsonWithClaude({ content: [], exe: "x", run, retryWaitMs: 0 });
  assert.deepEqual(res.data, { a: 1 });
  assert.equal(calls, 2);
});

test("preset pages are added once and never overwrite what the owner wrote", () => {
  const mine = pages.createPage({ name: "trypage", handle: "trypage", accent: "#123456", audience: "my words" });
  assert.equal(pages.ensurePresetPages(), true);
  const list = pages.listPages();
  assert.equal(list.length, 2);
  const tries = pages.getPage(mine.id);
  assert.equal(tries.name, "trypage");
  assert.equal(tries.accent, "#123456");
  assert.equal(tries.audience, "my words");
  assert.ok(tries.facts.length > 0);
  const builds = list.find((p) => p.handle === "buildpage");
  pages.deletePage(builds.id);
  assert.equal(pages.ensurePresetPages(), false, "a deleted page stays deleted");
  assert.equal(pages.listPages().length, 1);
});

test("dates use the local day, and slots spread the week's posts", () => {
  assert.equal(planner.localDate(new Date(2026, 11, 24, 0, 30)), "2026-12-24", "half past midnight is already the new day");
  assert.equal(planner.addDays("2026-12-31", 1), "2027-01-01");
  const slots = planner.weekdaySlots({ "paper-cut": 2, "ai-video": 2, carousel: 1 });
  assert.equal(slots.filter(Boolean).length, 5);
  assert.equal(slots.filter((s) => s === "paper-cut").length, 2);
  assert.equal(pages.cleanWeekMix({ reel: 5, carousel: 9, bogus: 3 }).carousel, 2, "never more than one post a day");
});

const makePage = (name, extra = {}) => pages.createPage({ name, weekMix: { "paper-cut": 2, reel: 1 }, facts: "Runs.", autopilot: true, ...extra });

test("planning fills only empty days and never doubles up", async () => {
  const page = makePage("PlanMe");
  const today = planner.localDate();
  let calls = 0;
  const ask = async () => {
    calls++;
    return { data: { topics: [{ topic: "Run-walk", why: "Seen", url: "https://example.com/a" }, { topic: "No source" }], posts: [1, 2, 3].flatMap((slot) => ["x", "y", "z", "one too many"].map((n) => ({ slot, title: `${n}${slot}`, hooks: ["a", "b"], idea: "A concrete idea here", shots: ["x"] }))) }, provider: "claude:sonnet" };
  };
  const config = { ...CFG, claudeBackup: false };
  const { added } = await planner.planWeek({ pageId: page.id, config, ask, today });
  assert.equal(added.length, 3);
  assert.ok(added.every((i) => i.options.length === planner.IDEAS_PER_DAY && i.status === "choose_idea"), "several ideas a day, none chosen for the owner");
  assert.equal(calls, 2, "research and ideas only: no edit brief is paid for before an idea is picked");
  assert.deepEqual((await import("../lib/research.mjs")).readTopics()[page.id].topics.map((t) => t.topic), ["Run-walk"], "a topic without a source isn't kept");
  assert.equal(added.filter((i) => i.needsFootage).length, 1);
  assert.equal((await planner.planWeek({ pageId: page.id, config, ask, today })).added.length, 0);
  await assert.rejects(planner.planWeek({ pageId: makePage("NoAi").id, config: { mode: "offline" }, ask }), /online AI/);
});

const fakeSteps = (over = {}) => {
  const calls = [];
  return {
    calls,
    writeScript: async () => { calls.push("script"); return { script: "One line.\nTwo lines.", provider: "gemini:x" }; },
    prepareFrames: async ({ projectId }) => { calls.push("frames"); projects.saveProjectMeta(projectId, { previewFrames: [{}], providerUsed: "claude:sonnet" }); },
    renderDraft: async ({ projectId }) => { calls.push("draft"); projects.saveProjectMeta(projectId, { draftUrl: "/d.mp4" }); },
    ...over,
  };
};
const log = () => {};
/** Every yes the owner has to give, given. */
const makeAll = async (id, steps) => {
  const first = await planner.prepareItem({ id, config: CFG, log, steps });
  if (first.status !== "check_script") return first;
  planner.approveScript(id);
  return planner.prepareItem({ id, config: CFG, log, steps });
};
const add = (page, format) => planner.addOwnIdea({ pageId: page.id, date: planner.localDate(), format, idea: "An idea" });

test("a post is made end to end once; running it again does nothing", async () => {
  const item = add(makePage("Maker"), "paper-cut");
  const steps = fakeSteps();
  const done = await makeAll(item.id, steps);
  assert.equal(done.status, "ready");
  assert.deepEqual(steps.calls, ["script", "frames", "draft"]);
  await planner.prepareItem({ id: item.id, config: CFG, log, steps });
  assert.equal(steps.calls.length, 3);
  const proj = projects.getProject(done.projectId);
  assert.equal(planner.effectiveStatus(done, { ...proj, draftUrl: null }), "planned", "a discarded draft isn't shown as ready");
});

test("the basic built-in writer never gets rendered", async () => {
  const page = makePage("NoFallback");
  const a = add(page, "paper-cut");
  const s1 = fakeSteps({ writeScript: async () => ({ script: "x", provider: "local-rules" }) });
  assert.equal((await planner.prepareItem({ id: a.id, config: CFG, log, steps: s1 })).status, "waiting_ai");
  assert.deepEqual(s1.calls, []);
  const s2 = fakeSteps({ prepareFrames: async ({ projectId }) => projects.saveProjectMeta(projectId, { previewFrames: [{}], providerUsed: "local-rules" }) });
  assert.equal((await makeAll(a.id, s2)).status, "waiting_ai");
  assert.ok(!s2.calls.includes("draft"));
});

test("a filmed reel waits for clips, then carries on", async () => {
  const item = add(makePage("Filmer"), "reel");
  const steps = fakeSteps();
  const waiting = await makeAll(item.id, steps);
  assert.equal(waiting.status, "needs_clips");
  assert.deepEqual(steps.calls, ["script"]);
  projects.saveProjectMeta(waiting.projectId, { media: [{ id: "m", role: "clip", hasVideo: true }] });
  assert.equal(planner.effectiveStatus(waiting, projects.getProject(waiting.projectId)), "planned");
  assert.equal((await planner.prepareItem({ id: item.id, config: CFG, log, steps })).status, "ready");
});

test("a failure is kept with its reason, and a restart puts interrupted posts back in line", async () => {
  const item = add(makePage("Breaker"), "paper-cut");
  await assert.rejects(makeAll(item.id, fakeSteps({ renderDraft: async () => { throw new Error("disk full"); } })));
  assert.equal(planner.getPlanItem(item.id).status, "failed");
  assert.match(planner.getPlanItem(item.id).error, /disk full/);
  planner.savePlanItem(item.id, { status: "preparing" });
  assert.equal(planner.recoverInterrupted(), 1);
  assert.equal(planner.getPlanItem(item.id).status, "planned");
});

test("autopilot: nearest post first, only for pages that have it on", () => {
  const today = planner.localDate();
  const mix = { "paper-cut": 1 };
  const on = { id: "on", autopilot: true, weekMix: mix };
  const off = { id: "off", autopilot: false, weekMix: mix };
  const it = (id, pageId, n, extra = {}) => ({ id, pageId, date: planner.addDays(today, n), status: "planned", ...extra });
  const lastPlanTry = new Map([["on", { at: Date.now(), tries: 1 }]]);
  const pick = (items, pgs = [on, off]) => planner.nextAutoStep({ items, pages: pgs, lastPlanTry });
  assert.deepEqual(pick([it("late", "on", 5), it("soon", "on", 1), it("other", "off", 0)]), { type: "prepare", id: "soon" });
  assert.equal(pick([it("x", "off", 0)]), null);
  assert.equal(pick([it("x", "on", -1), it("y", "on", 1, { status: "failed" }), it("z", "on", 1, { attempts: 3 })]), null);
  assert.equal(pick([it("w", "on", 1, { status: "waiting_ai", lastTriedAt: new Date().toISOString() })]), null, "waits an hour before asking the AI again");
  const hoursAgo = (h) => Date.now() - h * 3600_000 - 1000;
  const waited = (h, attempts) => pick([it("w", "on", 1, { status: "waiting_ai", attempts, lastTriedAt: new Date(hoursAgo(h)).toISOString() })]);
  assert.ok(waited(1, 1));
  assert.equal(waited(3, 3), null, "waits longer after each miss");
  assert.ok(waited(4, 3));
  assert.equal(waited(99, planner.MAX_AI_WAITS), null, "stops after enough misses");
  const replan = (h, tries) => planner.nextAutoStep({ items: [], pages: [on], lastPlanTry: new Map([["on", { at: hoursAgo(h), tries }]]) });
  assert.equal(replan(3, 3), null);
  assert.equal(replan(4, 3).type, "plan");
  assert.deepEqual(planner.nextAutoStep({ items: [], pages: [on] }), { type: "plan", pageId: "on" });
});

test("results must be numbers, and a post being made can't be reworded", () => {
  const item = { status: "planned", results: { views: 5 } };
  assert.deepEqual(planner.cleanPlanPatch({ results: { views: "1200", likes: "" } }, item).results, { views: 1200 });
  assert.throws(() => planner.cleanPlanPatch({ results: { views: "1.2k" } }, item), /whole numbers/);
  assert.throws(() => planner.cleanPlanPatch({ date: "2026-02-31" }, item), /date/);
  assert.throws(() => planner.cleanPlanPatch({ idea: "x" }, { ...item, projectId: "p" }), /already being made/);
});

test("export folder holds the video, cover, caption and the AI-label reminder", async () => {
  const item = add(makePage("Exporter", { handle: "exp.orter" }), "paper-cut");
  const { projectId } = await makeAll(item.id, fakeSteps());
  const dir = path.join(projects.getProject(projectId).dir, "renders");
  fs.writeFileSync(path.join(dir, "final-1.mp4"), "v");
  fs.writeFileSync(path.join(dir, "cover.png"), "c");
  const base = `/media/projects/${projectId}/renders`;
  projects.saveProjectMeta(projectId, { finalUrl: `${base}/final-1.mp4?t=1`, coverUrl: `${base}/cover.png?t=1`, postCaption: "Hello" });
  const out = planner.writeExportFolder(item.id);
  assert.deepEqual(fs.readdirSync(out).sort(), ["before-posting.txt", "caption.txt", "cover.png", "video.mp4"]);
  assert.equal(fs.readFileSync(path.join(out, "caption.txt"), "utf8"), "Hello\n");
});

test("a project with a long title can be opened again", () => {
  const made = projects.createProject({ title: "Stop letting Claude rewrite your entire code file every time", format: "carousel" });
  assert.ok(projects.getProject(made.id), "found by its own id");
});

test("a planned post asks for a comment word, a save and a share, and says what to have ready", async () => {
  let asked = null;
  const steps = fakeSteps({ writeScript: async ({ params }) => { asked = params; return { script: "", provider: "local-rules" }; } });
  await planner.prepareItem({ id: add(makePage("Cta"), "paper-cut").id, config: CFG, log, steps });
  assert.ok(asked);
  const { cleanBrief } = await import("../lib/guides.mjs");
  const prompt = planner.buildBriefPrompt({ page: { name: "x" }, posts: [{ format: "carousel" }] });
  assert.match(prompt, /POP REFERENCE: if one passes/); assert.match(prompt, /comment ONE simple word/); assert.match(prompt, /send = one plain sentence/); assert.doesNotMatch(prompt, /Never ask for a comment/);
  assert.equal(cleanBrief({ beats: [{ say: "a" }], send: "PROOF: the prompt" }).send, "PROOF: the prompt");
});

/* ---------- planner / builder split, guides and edit briefs ---------- */

const guides = await import("../lib/guides.mjs");
const paths = await import("../lib/paths.mjs");
const gemini = await import("../lib/gemini.mjs");
const BRIEF = { beats: [{ sec: 2.5, say: "This is the hook line", onScreen: "THE HOOK", visual: "clipboard-note + agents", sound: "pop-long.wav" }], cover: "COVER WORDS", closing: "Save this." };

test("planning and building have separate AIs, and neither swaps silently", async () => {
  const cfg = { ...CFG, claudeBackup: false, plannerAi: "claude" };
  assert.deepEqual(router.plannerOrder(cfg), ["claude"]);
  assert.deepEqual(router.engineOrder(cfg), ["gemini"], "building never reaches Claude");
  assert.deepEqual(router.plannerOrder({ ...cfg, plannerAi: "gemini" }), ["gemini"]);
  assert.deepEqual(router.plannerOrder({ ...cfg, mode: "gemini" }), ["claude"]);
  assert.deepEqual(router.plannerOrder({ ...cfg, mode: "offline" }), []);
  const used = [];
  await assert.rejects(router.runWithAi(cfg, async (ai) => { used.push(ai.kind); throw new Error("429 quota"); }, { status: signedIn }), /Gemini/);
  assert.deepEqual(used, ["gemini"]);
});

test("old settings stop using Claude for building; turning the backup on again sticks", () => {
  fs.writeFileSync(paths.CONFIG_PATH, JSON.stringify({ mode: "auto", claudeBackup: true }));
  assert.equal(paths.loadConfig().claudeBackup, false);
  assert.equal(paths.loadConfig().plannerAi, "claude");
  paths.saveConfig({ claudeBackup: true });
  assert.equal(paths.loadConfig().claudeBackup, true);
  fs.rmSync(paths.CONFIG_PATH);
});

test("both guides load, stay short, and a missing one is harmless", () => {
  for (const name of ["virality", "editing"]) {
    const rules = guides.guideRules(name);
    assert.ok(rules.length > 500 && rules.length < 7000, name);
    assert.ok(!rules.includes("<!--"));
  }
  assert.equal(guides.guideRules("nope"), "");
});

test("the planner's brief is saved with the plan and reaches the project", async () => {
  const page = makePage("Briefed", { weekMix: { "paper-cut": 1 } });
  const asked = [];
  const ask = async ({ ai, parts }) => {
    asked.push([ai.kind, parts[0].text]);
    return /tough Instagram editor/.test(parts[0].text)
      ? { data: { posts: [{ slot: 1, brief: BRIEF }] }, provider: "x" }
      : { data: { posts: [{ slot: 1, title: "T", hooks: ["a"], idea: "A concrete idea here" }] }, provider: "x" };
  };
  const config = { mode: "gemini", geminiApiKey: "k", plannerAi: "gemini" };
  const { added } = await planner.planWeek({ pageId: page.id, config, ask });
  const picked = planner.pickIdea(added[0].id, { option: 0 });
  added[0] = planner.savePlanItem(picked.id, await planner.writeBrief({ item: picked, config, ask }));
  assert.equal(added[0].brief.beats[0].onScreen, "THE HOOK");
  assert.match(asked[1][1], /Real places.*third person/s, "the brief is written for the recommended look");
  assert.ok(asked[0][1].includes(guides.guideRules("virality")));
  assert.ok(asked[1][1].includes(guides.guideRules("editing")));
  assert.ok(asked[1][1].includes("Paper collage") && !asked[1][1].includes("over-laptop"), "only the options for the formats in this plan");
  const proj = planner.ensureProject(added[0]);
  assert.match(guides.buildDirection(proj), /THE HOOK/);
  assert.doesNotMatch(guides.buildDirection({ ...proj, storyIdea: "something else" }), /THE HOOK/, "a changed idea drops the brief");
  assert.doesNotMatch(guides.buildDirection({ ...proj, format: "reel" }), /THE HOOK/, "a changed format drops the brief");
});

test("a post without a brief gets one before anything is built, and waits if the planner can't answer", async () => {
  const page = makePage("NeedsBrief");
  const a = add(page, "paper-cut");
  const steps = fakeSteps({ writeBrief: async () => ({ brief: BRIEF, hook: "New hook" }) });
  const done = await makeAll(a.id, steps);
  assert.equal(done.status, "ready");
  assert.match(guides.buildDirection(projects.getProject(done.projectId)), /THE HOOK/);
  assert.match(projects.getProject(done.projectId).storyIdea, /New hook/);
  const b = add(page, "paper-cut");
  const down = fakeSteps({ writeBrief: async () => { throw new Error("Claude is signed out."); } });
  const waiting = await planner.prepareItem({ id: b.id, config: CFG, log, steps: down });
  assert.equal(waiting.status, "waiting_ai");
  assert.match(waiting.error, /signed out/);
  assert.deepEqual(down.calls, []);
});

test("rewording the hook or idea throws the old brief away; saving it unchanged keeps it", () => {
  const item = { ...planner.newPlanItem({ pageId: "x", date: "2026-12-24", format: "paper-cut", hook: "h", idea: "i", brief: BRIEF }) };
  assert.equal(planner.cleanPlanPatch({ hook: "new", idea: "i" }, item).brief, null);
  assert.ok(!("brief" in planner.cleanPlanPatch({ hook: "h", idea: "i" }, item)));
});

test("every builder prompt carries the brief, and a briefed script skips the web search", async () => {
  const seen = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (opts?.body) seen.push(String(opts.body));
    return new Response(JSON.stringify({ models: [{ name: "models/gemini-3-flash", supportedGenerationMethods: ["generateContent"] }], candidates: [{ content: { parts: [{ text: '{"script":"x","beats":[],"slides":[]}' }] } }] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const ai = { kind: "gemini", apiKey: "k", model: "gemini-test" };
    const style = { name: "s", description: "", pacing: {}, cards: {}, mediaMode: "character" };
    const direction = "DIRECTION-MARK";
    await gemini.planReelWithAi({ ai, mediaItems: [], style, audioMode: "tts", targetDurationSec: 20, direction });
    await gemini.planSlidesWithAi({ ai, mediaItems: [], style, format: "carousel", slideCount: 4, direction });
    await gemini.planAiVideoWithAi({ ai, direction });
    await gemini.planPaperCutWithAi({ ai, direction });
    await gemini.revisePlanWithAi({ ai, currentPlan: {}, feedback: "f", style, language: "english", direction });
    assert.equal(seen.filter((b) => b.includes("DIRECTION-MARK")).length, 5);
    seen.length = 0;
    await gemini.generateStructuredScriptWithAi({ ai, idea: "i", format: "paper-cut", brief: "BRIEF-MARK" });
    const body = seen.at(-1);
    assert.ok(body.includes("BRIEF-MARK") && !body.includes("MANDATORY 4-PART") && !/google_?search/i.test(body));
    assert.doesNotMatch(body, /NEVER ask for a comment/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("a briefed post plays only its planned sounds, at most six, moved to where the voice puts each beat", () => {
  const planned = [{ startSec: 0, durationSec: 2 }, { startSec: 2, durationSec: 2 }];
  const voiced = [{ startSec: 0, durationSec: 3 }, { startSec: 3, durationSec: 4 }];
  assert.deepEqual(guides.briefedCues([{ timeSec: 0, sound: "a" }, { timeSec: 3, sound: "b" }], planned, voiced).map((c) => c.timeSec), [0, 5]);
  assert.equal(guides.briefedCues(Array.from({ length: 14 }, (_, i) => ({ timeSec: i / 4, sound: "a" })), planned, voiced).length, 6);
  assert.equal(guides.briefedCues([{ timeSec: 1.8, sound: "a" }], planned, voiced)[0].timeSec, 3, "just before a beat means on that beat");
  assert.deepEqual(guides.briefedCues(undefined, planned, voiced), []);
});

test("writeBrief asks the planning AI only, keeps the owner's hook and refuses an empty brief", async () => {
  const page = makePage("RealBrief");
  const item = { ...add(page, "carousel"), hook: "My hook" };
  const config = { ...CFG, geminiApiKey: "k", plannerAi: "gemini", claudeBackup: true };
  const asked = [];
  const answer = (post) => async ({ ai, parts }) => { asked.push([ai.kind, parts[0].text]); return { data: { posts: [post] }, provider: "x" }; };
  const out = await planner.writeBrief({ item, config, ask: answer({ slot: 1, hook: "Other hook", brief: BRIEF }) });
  assert.equal(out.hook, "My hook");
  assert.equal(out.brief.beats[0].onScreen, "THE HOOK");
  assert.equal(asked[0][0], "gemini");
  assert.match(asked[0][1], /My hook/);
  asked.length = 0;
  await assert.rejects(planner.writeBrief({ item, config, ask: answer({ slot: 1, brief: { beats: [] } }) }), /empty/);
  assert.deepEqual(asked.map((a) => a[0]), ["gemini"], "no swap to Claude");
});

test("the backup caption from a failed try is replaced once an AI answers", async () => {
  const { nextCaptionFields } = await import("../lib/post-caption.mjs");
  const backup = nextCaptionFields({ project: { postCaption: "" }, idea: "Hook (open with this): Hi there" });
  const next = nextCaptionFields({ project: backup, ai: { postCaption: "A real caption", hashtags: ["#ai"] }, idea: "Hook (open with this): Hi there", script: "s" });
  assert.match(next.postCaption, /^A real caption/);
});

test("Claude is a character only in AI videos, never in the other plans, briefs or scripts", async () => {
  const page = { name: "x" };
  const plan = (format) => planner.buildPlanPrompt({ page, slots: [{ date: "2026-12-30", format }], items: [], today: "2026-12-24" });
  const brief = (format) => planner.buildBriefPrompt({ page, posts: [{ format }] });
  for (const f of ["paper-cut", "presenter", "carousel", "photo-post", "reel"]) for (const text of [plan(f), brief(f)]) assert.ok(text.includes(guides.NO_CLAUDE_CHARACTER), f);
  for (const text of [plan("ai-video"), brief("ai-video")]) assert.ok(!text.includes(guides.NO_CLAUDE_CHARACTER));
  assert.match(guides.NO_CLAUDE_CHARACTER, /a filmed reel uses his real clips/);
  assert.doesNotMatch(brief("paper-cut"), /alex or claude/);
  const { PAGE_PRESETS } = await import("../lib/page-presets.mjs");
  assert.doesNotMatch(PAGE_PRESETS.map((p) => p.pillars + p.facts).join(" "), /Claude vs|low-poly|Claude character/i);

  const [p] = pages.listPages();
  const item = planner.newPlanItem({ pageId: p.id, date: planner.localDate(), format: "paper-cut", idea: "An idea long enough" });
  const out = await planner.writeBrief({ item, config: { plannerAi: "claude" }, ask: async () => ({ data: { posts: [{ slot: 1, hook: "H", brief: { beats: [{ say: "A dry remark.", who: "claude" }, { say: "Mine.", who: "alex" }] } }] }, provider: "gemini" }) });
  assert.deepEqual(out.brief.beats.map((b) => b.who), ["narrator", "alex"]);
});
