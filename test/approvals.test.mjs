// Nothing is made before the owner approves its idea, its script and its look.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "reel-studio-approve-"));
process.env.REEL_STUDIO_STORAGE = tmp;
const planner = await import("../lib/planner.mjs");
const pages = await import("../lib/pages.mjs");
const projects = await import("../lib/projects.mjs");
const guides = await import("../lib/guides.mjs");
const { ensureBuiltinStyles } = await import("../lib/styles.mjs");
const { createVersion } = await import("../lib/versions.mjs");
const { keepApprovedWords, ownerWords } = await import("../lib/approved-words.mjs");
ensureBuiltinStyles();
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const log = () => {};
const CFG = { mode: "gemini", geminiApiKey: "k", plannerAi: "gemini" };
const page = pages.createPage({ name: "Steps", weekMix: { "paper-cut": 7 }, autopilot: true });
let n = 0;
const ask = async ({ parts }) => ({ data: { posts: Array.from({ length: 7 }, (_, s) => [1, 2, 3].map((k) => ({ slot: s + 1, title: `T${++n}`, hooks: [`H${n}`, `Alt${n}`], idea: `A concrete idea ${n}` }))).flat() }, provider: "x", parts });
const { added } = await planner.planWeek({ pageId: page.id, config: CFG, ask });

const steps = (over = {}) => {
  const calls = [];
  return {
    calls,
    writeBrief: async () => { calls.push("brief"); return { brief: { beats: [{ say: "One line here.", onScreen: "x" }, { say: "Two lines here.", onScreen: "y" }] }, hook: "H" }; },
    writeScript: async () => { calls.push("script"); return { script: "x", provider: "gemini:x" }; },
    prepareFrames: async ({ projectId }) => { calls.push("frames"); projects.saveProjectMeta(projectId, { previewFrames: [{}], providerUsed: "gemini:x" }); },
    renderDraft: async ({ projectId }) => { calls.push("draft"); projects.saveProjectMeta(projectId, { draftUrl: "/d.mp4" }); },
    ...over,
  };
};
const run = (id, s) => planner.prepareItem({ id, config: CFG, log, steps: s });
const auto = () => planner.nextAutoStep({ items: planner.listPlan(), pages: [pages.getPage(page.id)], lastPlanTry: new Map() });

test("no idea picked: nothing is written, not by autopilot and not when asked directly", async () => {
  const s = steps();
  assert.equal(auto(), null);
  assert.equal((await run(added[0].id, s)).status, "choose_idea");
  assert.deepEqual(s.calls, []);
  assert.throws(() => planner.approveScript(added[0].id, { script: "x" }), /isn't waiting/);
});

test("idea picked: the script is written, then everything waits for the owner's yes", async () => {
  const id = added[0].id;
  const picked = planner.pickIdea(id, { option: 1, hook: added[0].options[1].altHooks[0] });
  assert.equal(picked.title, added[0].options[1].title);
  assert.equal(picked.hook, added[0].options[1].altHooks[0], "with the opening line the owner chose");
  const s = steps();
  assert.equal((await run(id, s)).status, "check_script");
  assert.deepEqual(s.calls, ["brief"], "the brief holds the lines, so the builder AI isn't needed yet");
  assert.equal(projects.getProject(planner.getPlanItem(id).projectId).storyPrompt, "One line here.\nTwo lines here.");
  assert.equal(auto(), null, "autopilot leaves it alone");
  assert.equal((await run(id, s)).status, "check_script", "asking again doesn't skip the approval");
  planner.savePlanItem(id, { status: "preparing" });
  planner.recoverInterrupted();
  assert.equal((await run(id, s)).status, "check_script", "nor does a restart");
  assert.deepEqual(s.calls, ["brief"]);
  assert.equal(planner.scriptFromBrief({ beats: [{ onScreen: "Head", say: "Line" }] }, "carousel"), "Slide 1: Head | Line");
});

test("the words the owner approved are the ones that get made", async () => {
  const id = added[0].id;
  planner.approveScript(id, { script: "My own first line.\nMy own second line." });
  const s = steps();
  const done = await run(id, s);
  assert.equal(done.status, "ready");
  assert.deepEqual(s.calls, ["frames", "draft"], "the script isn't written again");
  const proj = projects.getProject(done.projectId);
  assert.equal(proj.storyPrompt, "My own first line.\nMy own second line.");
  assert.match(guides.buildDirection(proj), /words are final/);
  assert.equal(createVersion(proj.id, { ai: "gemini" }).storyPrompt, proj.storyPrompt, "another version keeps them too");
  assert.throws(() => planner.pickIdea(id, { option: 0 }), /already has its idea/);
});

test("an AI that is down while writing the script comes back to the approval, not past it", async () => {
  const id = added[1].id;
  planner.pickIdea(id, { option: 0 });
  assert.equal((await run(id, steps({ writeBrief: async () => { throw new Error("signed out"); } }))).status, "waiting_ai");
  const s = steps();
  assert.equal((await run(id, s)).status, "check_script");
  assert.ok(!s.calls.includes("draft"));
});

test("Real places is recommended; a look that tells stories differently gets a new script to approve", async () => {
  const id = added[1].id;
  const item = planner.getPlanItem(id);
  assert.deepEqual(planner.lookFor(item), { id: "real-places", label: "Real places", recommended: true });
  assert.equal(projects.getProject(item.projectId).paperTheme, "real-places");
  assert.throws(() => planner.setLook(id, "nope"), /Pick one/);
  assert.equal(planner.setLook(id, "night-desk").rewrite, true);
  assert.equal(projects.getProject(item.projectId).paperTheme, "night-desk");
  assert.equal(projects.getProject(item.projectId).storyPrompt, "");
  assert.equal((await run(id, steps())).status, "check_script");
  assert.equal(planner.setLook(id, "candy-stripe").rewrite, false, "these two suit any script");
  assert.notEqual(projects.getProject(item.projectId).storyPrompt, "");
  const reel = planner.addOwnIdea({ pageId: page.id, date: planner.localDate(), format: "reel", idea: "x" });
  assert.equal(planner.lookFor(reel).id, "paper-grid-action");
  assert.equal(planner.lookFor({ ...reel, format: "carousel" }), null);
});

test("picking another idea drops the old script, and other ideas never repeat the ones shown", async () => {
  const id = added[1].id;
  const before = planner.getPlanItem(id);
  planner.reopenIdeas(id);
  let prompt = "";
  await planner.planWeek({ pageId: page.id, itemId: id, config: CFG, ask: async (o) => { prompt = o.parts[0].text; return ask(o); } });
  assert.ok(prompt.includes(before.options[2].title));
  const fresh = planner.getPlanItem(id);
  assert.equal(fresh.options.length, 3);
  assert.notEqual(fresh.options[0].title, before.options[0].title);
  planner.pickIdea(id, { option: 0 });
  const proj = projects.getProject(fresh.projectId);
  assert.equal(proj.storyPrompt, "");
  assert.ok(proj.storyIdea.includes(fresh.options[0].idea));
});

test("posts planned before this existed carry on as they were", async () => {
  const old = planner.addOwnIdea({ pageId: page.id, date: planner.localDate(), format: "paper-cut", idea: "Old" });
  planner.savePlanItem(old.id, { steps: undefined, options: undefined, picked: undefined, scriptOk: undefined });
  assert.equal((await run(old.id, steps())).status, "ready");
});

test("the builder can't change approved words", () => {
  const lock = (format, storyPrompt) => ({ format, storyPrompt, scriptLocked: true });
  const beats = [{ spokenLine: "This is Alex!", prop: "none", durationSec: 2 }, { spokenLine: "He owns ninety plants, wow.", prop: "stat", highlightWord: "ninety", durationSec: 3 }];
  const out = keepApprovedWords(lock("paper-cut", "This is Alex.\nHe has six agents."), { beats });
  assert.deepEqual(out.beats.map((b) => [b.spokenLine, b.prop]), [["This is Alex.", "none"], ["He has six agents.", "stat"]]);
  assert.equal(out.beats[1].highlightWord, "", "a highlight that is no longer spoken goes");
  const merged = keepApprovedWords(lock("paper-cut", "This is Alex.\nHe has a plan.\nHe owns plants."), { beats });
  assert.deepEqual(merged.beats.map((b) => b.spokenLine), ["This is Alex.", "He has a plan.", "He owns plants."]);
  assert.equal(keepApprovedWords(lock("reel", "A.\nB."), { narrationScript: "C" }).narrationScript, "A. B.");
  const slides = keepApprovedWords(lock("carousel", "Slide 1 (Hook): Stop this | It costs you\nSlide 2: Do that | It helps"), { slides: [{ headline: "x", body: "y", characterPose: "p" }, { headline: "z" }] }).slides;
  assert.deepEqual(slides[0], { headline: "Stop this", body: "It costs you", characterPose: "p", highlightWord: "" });
  assert.equal(slides[1].headline, "Do that");
  assert.equal(slides[1].body, "It helps");
  const more = keepApprovedWords(lock("carousel", "Slide 1: A one | a\nSlide 2: B two | b\nSlide 3: C three"), { slides: [{ headline: "x", highlightWord: "one" }, { headline: "AI words", body: "AI", highlightWord: "AI", characterPose: "p" }] }).slides;
  assert.deepEqual(more.map((s) => [s.headline, s.body, s.highlightWord]), [["A one", "a", "one"], ["B two", "b", ""], ["C three", "", ""]], "an added slide is made, and no AI wording is left");
  assert.equal(keepApprovedWords(lock("carousel", "Slide 1: A | a"), { slides: [{ headline: "x" }, { headline: "y" }] }).slides.length, 1, "a removed slide stays removed");
  const free = { beats };
  assert.equal(keepApprovedWords({ format: "paper-cut", storyPrompt: "Z" }, free), free, "posts without an approved script aren't touched");
});

test("a carousel script is checked, and its number of slides follows the owner's edit", async () => {
  const item = planner.addOwnIdea({ pageId: page.id, date: planner.localDate(), format: "carousel", idea: "x" });
  const { projectId } = await run(item.id, steps());
  assert.throws(() => planner.approveScript(item.id, { script: "Slide 1: A | b\nSlide 2: no line" }), /Line 2 needs/);
  assert.throws(() => planner.approveScript(item.id, { script: "Slide 1: A | b" }), /2 to 7/);
  planner.approveScript(item.id, { script: "Slide 1: A | b\nSlide 2: C | d\nSlide 3: E | f" });
  assert.equal(projects.getProject(projectId).slideCount, 3);
});

test("the owner's own change becomes the approved wording; the automatic fix can't reword", () => {
  const approved = { format: "paper-cut", storyPrompt: "Old line here.\nSecond line here.", scriptLocked: true };
  const changed = { beats: [{ spokenLine: "New line here." }, { spokenLine: "Second line here." }] };
  assert.equal(keepApprovedWords(approved, changed).beats[0].spokenLine, "Old line here.", "a fix is put back");
  const after = { ...approved, ...ownerWords({ ...approved, plan: changed }) };
  assert.equal(after.storyPrompt, "New line here.\nSecond line here.");
  assert.equal(after.scriptLocked, true);
  assert.equal(keepApprovedWords(after, { beats: [{ spokenLine: "x" }, { spokenLine: "y" }] }).beats[0].spokenLine, "New line here.", "a later rebuild keeps the owner's change");
  const slides = ownerWords({ format: "carousel", scriptLocked: true, plan: { slides: [{ headline: "H", body: "b" }, { headline: "I", body: "c" }] } });
  assert.deepEqual(slides, { storyPrompt: "Slide 1: H | b\nSlide 2: I | c", slideCount: 2 });
  assert.equal(ownerWords({ format: "reel", plan: { narrationScript: "One. Two!" } }).storyPrompt, "One.\nTwo!");
});

test("the owner can use their own idea on a day that already has ideas", async () => {
  const { options } = planner.newPlanItem({ format: "paper-cut", options: [{ hook: "A", idea: "An offered idea" }] });
  const item = planner.addOwnIdea({ pageId: page.id, date: planner.localDate(), format: "paper-cut", idea: "x" });
  planner.savePlanItem(item.id, { status: "choose_idea", options });
  assert.throws(() => planner.pickIdea(item.id, { own: "  " }), /Pick one/);
  const picked = planner.pickIdea(item.id, { own: "How I prepare for a PM interview" });
  assert.equal(picked.idea, "How I prepare for a PM interview");
  assert.equal(picked.hook, "");
  const s = steps();
  assert.equal((await run(item.id, s)).status, "check_script");
  assert.deepEqual(s.calls, ["brief"], "nothing is made yet");
  assert.equal(planner.reopenIdeas(item.id).options.length, 1, "the offered ideas are still there");
});

test("Build Page goes daily once, and only from its old week", () => {
  const old = pages.createPage({ name: "FB", handle: "buildpage", weekMix: { "paper-cut": 2, carousel: 1 } });
  const other = pages.createPage({ name: "Other", handle: "other", weekMix: { "paper-cut": 2, carousel: 1 } });
  pages.setDailyBuilds();
  assert.equal(planner.weekdaySlots(pages.getPage(old.id).weekMix).filter(Boolean).length, 7);
  assert.equal(planner.weekdaySlots(pages.getPage(other.id).weekMix).filter(Boolean).length, 3);
  pages.updatePage(old.id, { weekMix: { "paper-cut": 2, carousel: 1 } });
  pages.setDailyBuilds();
  assert.equal(planner.weekdaySlots(pages.getPage(old.id).weekMix).filter(Boolean).length, 3, "the owner's later change stays");
  pages.deletePage(old.id); pages.deletePage(other.id);
});

test("each page gets the owner's niche once, and their own words are never replaced", () => {
  const mine = pages.createPage({ name: "Try Page", handle: "trypage" });
  const own = pages.createPage({ name: "Build Page", handle: "buildpage", niche: "mine" });
  pages.fillNiches();
  assert.match(pages.getPage(mine.id).niche, /macros/);
  assert.equal(pages.getPage(own.id).niche, "mine");
  pages.updatePage(mine.id, { niche: "" });
  pages.fillNiches();
  assert.equal(pages.getPage(mine.id).niche, "");
});

test("the owner can change a post's style until it is made; the planned one stays the recommendation", async () => {
  const id = added[4].id, before = planner.getPlanItem(id);
  let it = planner.changeFormat(id, "carousel");
  assert.deepEqual([it.status, it.format, it.plannedFormat], ["choose_idea", "carousel", "paper-cut"]);
  assert.deepEqual(it.options, before.options, "same ideas, no AI asked");
  planner.pickIdea(id, { option: 0 });
  const s = steps();
  it = await run(id, s);
  assert.equal(it.status, "check_script");
  assert.equal(projects.getProject(it.projectId).format, "carousel");
  const old = it.projectId;
  it = planner.changeFormat(id, "presenter");
  assert.deepEqual([it.status, it.projectId, it.brief, it.test], ["planned", "", null, ""]);
  it = await run(id, s);
  assert.equal(it.status, "check_script", "the new script waits for a yes too");
  assert.notEqual(it.projectId, old);
  assert.equal(projects.getProject(it.projectId).paperTheme, "presenter");
  assert.ok(projects.getProject(old), "the old project is kept");
  assert.equal(planner.changeFormat(id, "paper-cut").test, before.test, "a length test comes back with its style");
  assert.throws(() => planner.changeFormat(id, "x"), /Pick one/);
  assert.throws(() => planner.changeFormat(added[0].id, "carousel"), /already made/);
});

test("an older filmed reel changed to a carousel goes through the approvals", async () => {
  const [src] = planner.listPlan();
  const item = planner.addOwnIdea({ pageId: src.pageId, date: planner.localDate(), format: "reel", idea: "An older reel idea" });
  planner.savePlanItem(item.id, { steps: undefined, options: undefined, picked: undefined, status: "needs_clips" });
  planner.changeFormat(item.id, "carousel");
  const s = steps();
  const it = await run(item.id, s);
  assert.deepEqual([it.status, it.needsFootage], ["check_script", false]);
  assert.deepEqual(s.calls, ["brief"]);
});

test("a changed style tells the planner, and a reel without shots gets some", () => {
  const text = (post) => planner.buildBriefPrompt({ page: { name: "x" }, posts: [post] });
  assert.match(text({ format: "paper-cut", ideaWrittenFor: "carousel" }), /ignore its slide numbers/);
  assert.doesNotMatch(text({ format: "carousel" }), /ignore its slide numbers|easy shots/);
  assert.match(text({ format: "reel", shots: [] }), /easy shots/);
});

test("bringing back the old video brings back its style", () => {
  const item = planner.addOwnIdea({ pageId: page.id, date: planner.localDate(), format: "paper-cut", idea: "Has an old video" });
  const old = projects.createProject({ title: "Old", format: "paper-cut" });
  projects.saveProjectMeta(old.id, { planItemId: item.id, pageId: page.id, draftUrl: "/d.mp4" });
  planner.savePlanItem(item.id, { oldProjectId: old.id, oldIdea: { title: "Old" } });
  planner.changeFormat(item.id, "carousel");
  const back = planner.useOldVideo(item.id);
  assert.deepEqual([back.format, back.status], ["paper-cut", "ready"]);
});
