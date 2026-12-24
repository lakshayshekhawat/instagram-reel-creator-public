import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "reel-studio-versions-"));
process.env.REEL_STUDIO_STORAGE = tmp;

const router = await import("../lib/ai-router.mjs");
const models = await import("../lib/ai-models.mjs");
const gemini = await import("../lib/gemini.mjs");
const planner = await import("../lib/planner.mjs");
const projects = await import("../lib/projects.mjs");
const versions = await import("../lib/versions.mjs");
const pages = await import("../lib/pages.mjs");
const { generateJsonWithClaude } = await import("../lib/claude-cli.mjs");

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const CFG = { mode: "auto", geminiApiKey: "k", geminiModel: "auto", claudeBackup: true, claudeModel: "sonnet", plannerAi: "claude" };
const signedIn = () => ({ installed: true, signedIn: true });
const log = () => {};

test("a picked AI builds alone, with exactly the picked model", async () => {
  const seen = [];
  const run = async (choice, base = CFG) => {
    seen.length = 0;
    await router.runWithAi(router.buildConfig(base, choice), async (ai) => { seen.push(ai); throw new Error("down"); }, { status: signedIn }).catch(() => {});
    return seen.map((a) => [a.kind, a.model, Boolean(a.exact)]);
  };
  assert.deepEqual(await run({ ai: "claude", model: "opus" }), [["claude", "opus", false]]);
  assert.deepEqual(await run({ ai: "gemini", model: "gemini-3.8-flash" }), [["gemini", "gemini-3.8-flash", true]]);
  assert.deepEqual(await run({ ai: "gemini", model: "auto" }), [["gemini", "auto", false]], "recommended may move to the next free model");
  assert.deepEqual(await run({ ai: "claude", model: "opus" }, { ...CFG, mode: "gemini" }), [["claude", "opus", false]], "a pick beats the general setting");
  assert.equal(router.buildConfig(CFG, null), CFG, "no pick: the general settings");
});

test("nonsense picks fall back to the recommended model or to nothing", () => {
  assert.equal(router.cleanChoice({ ai: "gpt", model: "x" }), null);
  assert.deepEqual(router.cleanChoice({ ai: "claude", model: "--dangerous" }), { ai: "claude", model: "sonnet" });
  assert.deepEqual(router.cleanChoice({ ai: "gemini", model: "../../x" }), { ai: "gemini", model: "auto" });
});

test("the planning model is separate from the building model", () => {
  const cfg = { ...CFG, claudeBackup: false, plannerAi: "claude", plannerModel: "opus" };
  assert.deepEqual(router.firstChoice(router.plannerOrder(cfg), router.plannerConfig(cfg)), { ai: "claude", model: "opus" });
  assert.deepEqual(router.firstChoice(router.engineOrder(cfg), cfg), { ai: "gemini", model: "auto" });
  assert.equal(router.firstChoice(router.engineOrder({ mode: "offline" }), { mode: "offline" }), null);
});

test("an exact Gemini model is never swapped for another when its limit is used up", async () => {
  const real = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return new Response(JSON.stringify({ error: { message: "nope" } }), { status: 400 });
  };
  try {
    await assert.rejects(gemini.generateJsonWithAi({ ai: { kind: "gemini", apiKey: "k", model: "gemini-3.8-flash", exact: true }, parts: [{ text: "x" }] }));
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(urls.length, 1);
  assert.match(urls[0], /gemini-3\.8-flash:generateContent/);
});

test("the Gemini menu shows writing models only, recommended first, paid ones last and marked", () => {
  const names = ["gemini-2.5-flash", "gemini-4-argon", "gemini-4-carbon", "gemini-helium", "gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.8-flash-tts", "gemini-3.1-flash-image", "gemini-3.1-flash-lite", "gemini-3.1-flash-lite-preview", "gemini-flash-latest", "gemma-4-31b-it", "lyria-4"];
  const rows = models.geminiChoices(names.map((name) => ({ name })), "gemini-helium");
  assert.deepEqual(rows.map((r) => r.id), ["auto", "gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.1-flash-lite", "gemini-4-carbon"]);
  assert.equal(rows[0].label, "Gemini Helium");
  assert.ok(rows[0].recommended && /paid/i.test(rows.at(-1).note));
  assert.equal(models.modelLabel("claude-haiku-5-5"), "Claude Haiku 5.5");
});

test("the real Claude model name is recorded", async () => {
  const out = await generateJsonWithClaude({ content: [], model: "opus", exe: "x", run: async () => ({ text: "{}", models: ["claude-haiku-5-5", "claude-opus-5-6"] }) });
  assert.equal(out.model, "claude-opus-5-6");
});

let pageNo = 0;
const makeSource = () => {
  const page = pages.createPage({ name: `V${++pageNo}`, handle: `v${pageNo}`, accent: "#112233", captionFooter: "Follow" });
  const p = projects.createProject({ title: "Post", format: "paper-cut" });
  const dir = projects.getProject(p.id).dir;
  fs.writeFileSync(path.join(dir, "media", "a.jpg"), "photo");
  fs.writeFileSync(path.join(dir, "thumbs", "m1.jpg"), "thumb");
  fs.writeFileSync(path.join(dir, "raw-plan.json"), "{}");
  projects.saveProjectMeta(p.id, {
    pageId: page.id, storyIdea: "An idea", storyPrompt: "Old script\n", lastAutoScript: "Old script", editBrief: { beats: [1] }, voiceId: "clone-x",
    postCaption: "Auto", lastAutoCaption: "Auto", providerUsed: "gemini:x", previewFrames: [{}], draftUrl: "/d.mp4",
    media: [{ id: "m1", role: "photo", isImage: true, path: path.join(dir, "media", "a.jpg"), url: `/media/projects/${p.id}/media/a.jpg`, thumbUrl: `/media/projects/${p.id}/thumbs/m1.jpg` }],
  });
  return projects.getProject(p.id);
};

test("a new version copies the idea, brief, voice and clips, starts unbuilt, and leaves the original alone", () => {
  const src = makeSource();
  const before = fs.readFileSync(path.join(src.dir, "meta.json"), "utf8");
  const v = projects.getProject(versions.createVersion(src.id, { ai: "claude", model: "opus" }).id);
  assert.equal(fs.readFileSync(path.join(src.dir, "meta.json"), "utf8"), before);
  assert.deepEqual([v.storyIdea, v.voiceId, v.versionOf, v.storyPrompt], ["An idea", "clone-x", src.id, ""]);
  assert.deepEqual(v.editBrief, src.editBrief);
  assert.deepEqual(v.buildWith, { ai: "claude", model: "opus" });
  assert.equal(versions.hasOutput(v), false);
  assert.equal(v.postCaption.trim(), "Follow");
  assert.ok(v.media[0].path.startsWith(v.dir) && fs.existsSync(v.media[0].path));
  assert.ok(v.media[0].url.includes(v.id) && v.media[0].thumbUrl.includes(v.id));
  const third = versions.createVersion(v.id, { ai: "gemini", model: "auto" });
  assert.deepEqual(versions.versionsOf(src, projects.listProjects()).map((p) => p.id), [src.id, v.id, third.id]);
});

test("a script edited before the app recorded AI scripts, or typed by hand, is never thrown away", () => {
  const src = makeSource();
  projects.saveProjectMeta(src.id, { lastAutoScript: "", planItemId: "pl-1" });
  const old = projects.getProject(src.id);
  assert.equal(versions.createVersion(src.id, { ai: "gemini", model: "auto" }).storyPrompt, "", "an untouched planned script is rewritten");
  assert.deepEqual(versions.rememberAutoScript(old, "Old script"), {});
  projects.saveProjectMeta(src.id, { storyPrompt: "Edited", ...versions.rememberAutoScript(old, "Edited") });
  assert.equal(versions.createVersion(src.id, { ai: "gemini", model: "auto" }).storyPrompt, "Edited");
  projects.saveProjectMeta(src.id, { lastAutoScript: "", planItemId: "", storyPrompt: "Typed" });
  assert.equal(versions.createVersion(src.id, { ai: "gemini", model: "auto" }).storyPrompt, "Typed");
});

test("a script or caption the owner changed is kept in the new version", () => {
  const src = makeSource();
  projects.saveProjectMeta(src.id, { storyPrompt: "My own words", postCaption: "My caption" });
  const v = versions.createVersion(src.id, { ai: "gemini", model: "auto" });
  assert.equal(v.storyPrompt, "My own words");
  assert.equal(v.postCaption, "My caption");
});

test("a used-up AI makes the post wait, and a pick made on an idea reaches its project", async () => {
  const page = pages.createPage({ name: "W", handle: "w", accent: "#112233" });
  const idea = planner.addOwnIdea({ pageId: page.id, date: planner.localDate(), format: "carousel", idea: "x" });
  planner.savePlanItem(idea.id, { buildWith: { ai: "claude", model: "opus" } });
  const steps = { writeScript: async () => { throw Object.assign(new Error("Claude is busy"), { reasons: ["Claude is busy"] }); } };
  const done = await planner.prepareItem({ id: idea.id, config: CFG, log, steps });
  assert.equal(done.status, "waiting_ai");
  assert.match(done.error, /busy/);
  assert.deepEqual(projects.getProject(done.projectId).buildWith, { ai: "claude", model: "opus" });
});
