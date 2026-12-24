// The Presenter style as a kind of post: its days, its look, the owner's recorded version, and the one-time redo of older paper-cuts.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.REEL_STUDIO_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), "rs-presenter-"));
const pages = await import("../lib/pages.mjs");
const planner = await import("../lib/planner.mjs");
const { createProject, getProject, saveProjectMeta } = await import("../lib/projects.mjs");
const { createRecordedVersion, createVersion, versionsOf } = await import("../lib/versions.mjs");
const { listProjects } = await import("../lib/projects.mjs");
const { canFix } = await import("../lib/autofix.mjs");
const { BRIEF_OPTIONS, activeBrief } = await import("../lib/guides.mjs");
const { buildPresenter, cleanPresenterBeat, mouthFrames, PRESENTER_BACKDROPS, PRESENTER_PROPS, presenterDirections } = await import("../lib/presenter.mjs");
const { MINI_POSES } = await import("../lib/mini-me.mjs");

const TODAY = "2026-12-24"; // a Thursday
const beat = (more = {}) => ({ startSec: 0, endSec: 3, durationSec: 3, speechStartSec: 0, speechEndSec: 2.8, spokenLine: "Ask AI to move one button.", highlightWord: "one button", prop: "chat", propText: ["move it", "done!"], pose: "point", face: "excited", backdrop: "light", ...more });
const brief = { beats: [{ sec: 3, say: "Ask AI to move one button.", onScreen: "one button", visual: "chat + point + light" }] };

test("Wednesday and Saturday are kept for this style, and the rest of the week alternates", () => {
  const slots = planner.weekdaySlots({ "paper-cut": 3, presenter: 2, carousel: 2 });
  assert.equal(slots[3], "presenter");
  assert.equal(slots[6], "presenter");
  assert.deepEqual(slots.toSorted(), ["carousel", "carousel", "paper-cut", "paper-cut", "paper-cut", "presenter", "presenter"]);
});

test("the change of 24 Dec 2026 runs once and leaves finished, posted and other pages' work alone", () => {
  const fb = pages.createPage({ name: "FB", handle: "buildpage", weekMix: { "paper-cut": 4, carousel: 3 } });
  const other = pages.createPage({ name: "FT", handle: "trypage", weekMix: { "paper-cut": 4, carousel: 3 } });
  pages.setPresenterWeek();
  assert.deepEqual(pages.getPage(fb.id).weekMix, { "paper-cut": 3, presenter: 2, carousel: 2 });
  assert.equal(pages.getPage(other.id).weekMix.presenter, undefined);

  const file = path.join(process.env.REEL_STUDIO_STORAGE, "plan.json");
  const made = (over) => {
    const p = createProject({ title: "Old", format: "paper-cut" });
    const { steps, ...item } = planner.newPlanItem({ pageId: fb.id, date: TODAY, format: "paper-cut", title: "Old", hook: "The old hook", idea: "The old idea, told again" });
    saveProjectMeta(p.id, { draftUrl: "/x.mp4", planItemId: item.id, pageId: over?.pageId || fb.id });
    return { ...item, projectId: p.id, status: "ready", ...over };
  };
  const waiting = (date, format) => planner.newPlanItem({ pageId: fb.id, date, format, options: [{ title: "a", hook: "h", idea: "an idea to pick" }] });
  const items = [made(), made({ date: "2026-12-23" }), made({ date: "2026-12-25", status: "posted" }), made({ date: "2026-12-28", exportedAt: "x" }), made({ pageId: other.id }), waiting("2026-12-26", "carousel"), waiting("2026-12-27", "carousel")];
  fs.writeFileSync(file, JSON.stringify({ items }));
  planner.redoOldPaperCuts(TODAY);
  const after = planner.listPlan();
  assert.equal(after[0].status, "choose_idea");
  assert.equal(after[0].options[0].hook, "The old hook");
  assert.equal(after[0].oldProjectId, items[0].projectId);
  for (const n of [1, 2, 3, 4, 6]) assert.deepEqual(after[n], items[n]);
  assert.equal(after[5].format, "presenter");
  planner.redoOldPaperCuts(TODAY);
  assert.deepEqual(planner.listPlan(), after, "a restart changes nothing more");
  assert.equal(planner.nextAutoStep({ now: new Date(2026, 11, 24, 12), pages: [{ ...pages.getPage(fb.id), autopilot: true }] }).type, "plan");
});

test("redone days get new ideas, and the old video can be put back", async () => {
  const fb = pages.listPages().find((p) => p.handle === "buildpage");
  const [redo] = planner.listPlan();
  const ask = async ({ parts }) => {
    if (!parts[0].text.includes("SLOTS TO FILL")) return { provider: "claude", data: {} };
    const n = parts[0].text.match(/^\d+\. 2026/gm).length;
    return { provider: "claude", data: { posts: Array.from({ length: n * 3 }, (_, i) => ({ slot: 1 + Math.floor(i / 3), title: `t${i}`, hooks: ["new hook"], idea: `a new idea number ${i}` })) } };
  };
  await planner.planWeek({ pageId: fb.id, today: TODAY, ask, config: { plannerAi: "gemini", geminiApiKey: "x", mode: "gemini" } });
  const now = planner.getPlanItem(redo.id);
  assert.deepEqual(now.options.map((o) => o.hook), ["The old hook", "new hook", "new hook"]);
  const sat = planner.listPlan().find((i) => i.date === "2026-12-26");
  assert.equal(sat.options.length, 3);
  assert.equal(sat.options[0].hook, "new hook");
  assert.ok(!planner.listPlan().some((i) => i.needsIdeas && i.pageId === fb.id));
  // The worst case: another idea was picked, and then the AI was out of its daily limit.
  const picked = planner.pickIdea(redo.id, { option: 1 });
  assert.equal(picked.hook, "new hook");
  planner.savePlanItem(redo.id, { status: "waiting_ai", projectId: planner.ensureProject(picked).id });
  const back = planner.useOldVideo(redo.id);
  assert.deepEqual([back.projectId, back.title, back.hook, back.idea], [redo.oldProjectId, "Old", "The old hook", "The old idea, told again"]);
  assert.equal(planner.effectiveStatus(planner.getPlanItem(redo.id), getProject(redo.oldProjectId)), "ready");
});

test("its project keeps the brief and the look", () => {
  const item = planner.addOwnIdea({ pageId: pages.listPages()[0].id, date: "2099-01-07", format: "presenter", idea: "Move one button" });
  planner.savePlanItem(item.id, { brief });
  const proj = planner.ensureProject(planner.getPlanItem(item.id));
  assert.equal(proj.format, "paper-cut");
  assert.equal(proj.paperTheme, "presenter");
  assert.ok(activeBrief(proj), "a brief saved under another format would be ignored");
  assert.ok(!planner.lookChoices()["paper-cut"].some((l) => l.id === "presenter"));
});

test("your recording becomes a second version, and nothing may rewrite or replace it", () => {
  const src = createProject({ title: "Talk", format: "paper-cut" });
  const { dir } = getProject(src.id);
  saveProjectMeta(src.id, { paperTheme: "presenter", audioMode: "tts", draftUrl: "/a.mp4", storyPrompt: "One.", scriptLocked: true });
  fs.writeFileSync(path.join(dir, "raw-plan.json"), "{}");
  const file = path.join(process.env.REEL_STUDIO_STORAGE, "me.mp4");
  fs.writeFileSync(file, "x");
  const before = JSON.stringify(getProject(src.id));
  const mine = createRecordedVersion(src.id, file);
  assert.equal(JSON.stringify(getProject(src.id)), before);
  assert.ok(fs.existsSync(path.join(mine.dir, "media", mine.recorded)));
  assert.equal(versionsOf(getProject(src.id), listProjects()).length, 2);
  assert.equal(planner.needsAiLabel(mine), false);
  assert.equal(planner.needsAiLabel(getProject(src.id)), true);
  assert.equal(canFix({ ...mine, plan: {} }, []), false);
  assert.throws(() => createVersion(mine.id, { ai: "gemini", model: "auto" }), /hands-free/);
});

test("every card, pose and background draws, and text can't break the page", () => {
  for (const headSrc of [null, (f) => f]) for (const live of ["", "me.mp4"]) {
    const beats = PRESENTER_PROPS.map((prop, i) => beat({ prop, propText: ["<i>one</i>", "two", "three"], pose: MINI_POSES[i % MINI_POSES.length], backdrop: PRESENTER_BACKDROPS[i % 3], startSec: i * 3, endSec: i * 3 + 3, photo: prop === "photo" ? '<img src="x.jpg" alt="" />' : "" }));
    const { html, timeline } = buildPresenter({ beats, headSrc, live, mouth: Array(1200).fill(true) });
    assert.doesNotMatch(html, /<i>one<\/i>|undefined|NaN/);
    assert.doesNotMatch(timeline.join("\n"), /undefined|NaN|Infinity/);
    assert.equal((html.match(/<video/g) || []).length, live ? 1 : 0);
    if (live) assert.doesNotMatch(html, /mini-me/, "the real owner replaces the cutout");
  }
});

test("a face without a talking photo keeps its head", () => {
  const { html, timeline } = buildPresenter({ beats: [beat({ face: "eyeroll", endSec: 2 })], headSrc: (f) => f, mouth: Array.from({ length: 60 }, (_, i) => i % 4 < 2) });
  assert.doesNotMatch(html, /mm-open/);
  assert.doesNotMatch(timeline.join(), /mm-shut/, "hiding the shut mouth would hide the whole head");
});

test("the opening card shows its first words from the first frame", () => {
  const { html, timeline } = buildPresenter({ beats: [beat()] });
  assert.match(html, /class="still me">move it/);
  assert.equal(html.match(/class="step/g).length, 1);
  assert.ok(timeline.some((l) => l.includes(".step")));
});

test("a card without words is left out instead of drawn empty", () => {
  assert.equal(cleanPresenterBeat(beat({ propText: [] }), 0, 2).prop, "none");
  assert.equal(cleanPresenterBeat(beat({ prop: "versus", propText: ["only one"] }), 0, 2).prop, "none");
  assert.equal(cleanPresenterBeat(beat({ prop: "photo" }), 0, 2).prop, "none");
});

test("the planner and the builder are only offered cards that can be drawn", () => {
  for (const p of PRESENTER_PROPS) assert.ok(presenterDirections(true).includes(p), p);
  for (const p of PRESENTER_PROPS.filter((x) => x !== "photo")) assert.ok(BRIEF_OPTIONS.presenter.includes(p), p);
});

test("the mouth opens on sound, and closes on silence", () => {
  const rate = 3000, samples = Float32Array.from({ length: rate * 2 }, (_, i) => (i < rate ? Math.sin(i) * (0.5 + 0.5 * Math.sin(i / 90)) : 0));
  const m = mouthFrames(samples, rate);
  assert.ok(m.slice(0, 30).some(Boolean));
  assert.ok(!m.slice(32).some(Boolean));
});
