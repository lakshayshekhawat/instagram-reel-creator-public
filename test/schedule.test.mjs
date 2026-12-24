import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "reel-schedule-"));
process.env.REEL_STUDIO_STORAGE = tmp;
const planner = await import("../lib/planner.mjs");
const pages = await import("../lib/pages.mjs");
const projects = await import("../lib/projects.mjs");
const schedule = await import("../lib/schedule.mjs");
const ig = await import("../lib/instagram.mjs");
const results = await import("../lib/page-results.mjs");
const { goalText } = await import("../lib/goal.mjs");
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const page = pages.createPage({ name: "Builds", handle: "buildpage", weekMix: { "paper-cut": 7 }, postTime: "19:30" });
const today = planner.localDate(), soon = () => new Date(Date.now() + 5 * 60_000);
const ok = (data) => ({ stdout: JSON.stringify({ status: "SUCCESS", response: JSON.stringify(data) }), stderr: "" });

function readyPost(format = "paper-cut") {
  const item = planner.addOwnIdea({ pageId: page.id, date: today, format, idea: "a finished post" });
  const proj = planner.ensureProject(item), renders = path.join(proj.dir, "renders");
  fs.mkdirSync(path.join(renders, "slides"), { recursive: true });
  for (const f of ["final.mp4", "cover.png", "slides/a.png", "slides/b.png"]) fs.writeFileSync(path.join(renders, f), f);
  const url = `/media/projects/${proj.id}/renders/`;
  projects.saveProjectMeta(proj.id, { postCaption: "First line of it\n\n#one", ...(format === "carousel" ? { outputSlides: [{ url: `${url}slides/a.png` }, { url: `${url}slides/b.png` }] } : { finalUrl: `${url}final.mp4`, coverUrl: `${url}cover.png`, audioMode: "tts" }) });
  return planner.savePlanItem(item.id, { status: "ready" });
}
function scheduled(format) {
  const { id } = readyPost(format);
  schedule.schedulePost(id, soon().toISOString(), { auto: true });
  planner.writeExportFolder(id);
  return schedule.freezeFiles(id);
}
const state = (id) => planner.getPlanItem(id).schedule?.state;

test("a scheduled post goes out once, exactly as it was when it was scheduled", async () => {
  const { id, projectId } = scheduled();
  assert.throws(() => planner.cleanPlanPatch({ date: today }, planner.getPlanItem(id)), /final/);
  projects.saveProjectMeta(projectId, { postCaption: "changed later" });
  let n = 0;
  const share = async ({ files, aiLabel, page: p }) => {
    n++;
    assert.equal(state(id), "posting", "written down before anything is pressed");
    assert.equal(p.handle, "buildpage"); assert.equal(aiLabel, true);
    assert.deepEqual(files.map((f) => f.name), ["video.mp4", "cover.png", "caption.txt"]);
    assert.match(fs.readFileSync(files[2].from, "utf8"), /^First line/);
    return { state: "posted", link: "https://www.instagram.com/p/ABCDEFG/" };
  };
  assert.equal(schedule.nextDue(), null, "not yet");
  assert.equal(schedule.nextDue({ now: Date.now() + 6 * 60_000 }).id, id);
  await schedule.shareNow(id, { share });
  await schedule.shareNow(id, { share });
  assert.equal(n, 1); assert.equal(planner.getPlanItem(id).status, "posted"); assert.equal(state(id), "posted");
  assert.throws(() => schedule.schedulePost(id, soon().toISOString(), { auto: true }), /already on Instagram/);
});

test("a final post is locked with its time, and never posted by the app", () => {
  const { id } = readyPost(), when = soon();
  schedule.schedulePost(id, when.toISOString()); planner.writeExportFolder(id); schedule.freezeFiles(id);
  assert.equal(state(id), "final"); assert.equal(planner.getPlanItem(id).schedule.at, when.toISOString());
  assert.equal(schedule.nextDue({ now: Date.now() + 6 * 60_000 }), null); schedule.nextDue({ now: Date.now() + 9 * 3_600_000 });
  assert.equal(state(id), "final", "its time passing changes nothing");
  assert.throws(() => planner.cleanPlanPatch({ useVersion: "x" }, planner.getPlanItem(id)), /final/);
  schedule.cancelSchedule(id); assert.equal(state(id), undefined);
});

test("anything unclear waits for the owner, and a missed time is never posted late", async () => {
  const a = scheduled("carousel");
  assert.deepEqual(a.schedule.files, ["slide-1.png", "slide-2.png", "caption.txt"]); assert.equal(a.schedule.aiLabel, false);
  await schedule.shareNow(a.id, { share: async () => { throw new Error("took too long"); } });
  assert.equal(state(a.id), "check"); assert.equal(schedule.nextDue({ now: Date.now() + 6 * 60_000 }), null);
  assert.throws(() => schedule.schedulePost(a.id, soon().toISOString(), { auto: true }), /may be on Instagram/);
  planner.savePlanItem(a.id, planner.cleanPlanPatch({ posted: true }, planner.getPlanItem(a.id)));
  assert.equal(state(a.id), "posted");

  const b = scheduled();
  assert.equal(schedule.nextDue({ now: Date.now() + 3_600_000 }), null); assert.equal(state(b.id), "missed");
  schedule.schedulePost(b.id, soon().toISOString(), { auto: true });
  await schedule.shareNow(b.id, { share: async () => assert.fail("its files weren't made yet") });
  assert.equal(state(b.id), "missed");

  const c = scheduled();
  planner.savePlanItem(c.id, { schedule: { ...c.schedule, state: "posting" } });
  schedule.recoverPosting(); assert.equal(state(c.id), "check");
  schedule.cancelSchedule(c.id); assert.equal(state(c.id), undefined);
  assert.throws(() => schedule.schedulePost(c.id, new Date(Date.now() - 1000).toISOString()), /passed/);
});

test("the best time is the page's own, then the next free one", () => {
  const item = { id: "x", pageId: page.id, date: "2026-12-25" }, items = [];
  assert.equal(schedule.suggestTime(item, { now: new Date("2026-12-25T09:00:00"), items }), new Date("2026-12-25T19:30:00").toISOString());
  assert.equal(schedule.suggestTime({ ...item, date: "2026-12-24" }, { now: new Date("2026-12-24T23:30:00"), items }), new Date("2026-12-25T13:00:00").toISOString());
  items.push({ id: "y", pageId: page.id, schedule: { state: "scheduled", at: new Date("2026-12-25T19:30:00").toISOString() } });
  assert.equal(schedule.suggestTime(item, { now: new Date("2026-12-25T09:00:00"), items }), new Date("2026-12-25T13:00:00").toISOString());
});

const files = [["video.mp4", "v"], ["cover.png", "c"], ["caption.txt", "t"]].map(([name, body]) => { const from = path.join(tmp, name); fs.writeFileSync(from, body); return { from, name }; });
/** answers: what Antigravity replies, one per request. */
const browser = (answers) => {
  const asked = [];
  return { asked, opts: { exe: "agy", ready: async () => {}, clear: async () => {}, waitMs: 0, run: async (o) => { asked.push({ ...o, had: fs.readdirSync(o.cwd) }); const a = answers.shift(); if (a instanceof Error) throw a; return ok(a); } } };
};
const links = (...codes) => ({ signedIn: true, links: codes.map((c) => `https://www.instagram.com/buildpage/reel/${c}/`) });

test("sharing is believed only when a new post shows on the page", async () => {
  const good = browser([links("OLDPOST"), { stage: "shared", pressedShare: true }, links("NEWPOST", "OLDPOST")]);
  assert.deepEqual(await ig.sharePost({ page, files, aiLabel: true }, good.opts), { state: "posted", link: "https://www.instagram.com/p/NEWPOST/" });
  assert.ok(good.asked[1].had.includes("video.mp4")); assert.match(good.asked[1].prompt, /Turn ON "Add AI label"/); assert.match(good.asked[1].prompt, /exactly buildpage/);
  assert.equal(fs.existsSync(good.asked[1].cwd), false);

  const claims = browser([links("OLDPOST"), { stage: "shared", pressedShare: true }, links("OLDPOST"), links("OLDPOST")]);
  assert.equal((await ig.sharePost({ page, files }, claims.opts)).state, "unsure");
  const died = browser([links("OLDPOST"), new Error("timeout"), links("NEWPOST", "OLDPOST")]);
  assert.equal((await ig.sharePost({ page, files }, died.opts)).state, "posted", "it went out although the answer was lost");
  const wrong = browser([links("OLDPOST"), { stage: "wrong_account", pressedShare: false }, links("OLDPOST")]);
  assert.equal((await ig.sharePost({ page, files }, wrong.opts)).state, "stopped");
  const out = browser([{ signedIn: false }]);
  const signedOut = await ig.sharePost({ page, files }, out.opts);
  assert.equal(signedOut.kind, "ig-signed-out"); assert.equal(out.asked.length, 1, "nothing is shared when the page can't be read");
  const rehearsal = browser([links(), { stage: "ready", pressedShare: false }]);
  assert.equal((await ig.sharePost({ page, files, rehearsal: true }, rehearsal.opts)).state, "ready"); assert.match(rehearsal.asked[1].prompt, /Do NOT press Share/);
});

test("its browser stays on Instagram, never runs scripts, and can't press anything while reading", () => {
  for (const t of [...ig.READ_TOOLS, ...ig.SHARE_TOOLS]) assert.match(t, /^execute_url\((www\.)?instagram\.com\)$|^mcp\(reelstudio-instagram\/browser_[a-z_]+\)$/);
  assert.ok(!ig.SHARE_TOOLS.some((t) => /evaluate|run_code|network|tabs/.test(t)));
  assert.ok(!ig.READ_TOOLS.some((t) => /click|type|press|upload/.test(t)));
});

test("a page's numbers are read, kept, and given to the planner with the goal", async () => {
  const read = browser([{ signedIn: true, followers: "1,234", posts: [{ link: "https://www.instagram.com/buildpage/reel/NEWPOST/", date: "2026-12-25", caption: "First line of it", views: "12.3K", likes: 40, comments: null }, { link: "https://evil.example/p/NEWPOST/", views: 9 }] }]);
  const got = await ig.readPage(page, read.opts);
  assert.equal(got.followers, 1234); assert.equal(got.posts.length, 1); assert.equal(got.posts[0].views, 12300); assert.equal(got.posts[0].comments, null);
  await results.refreshResults({ page, read: async () => got });
  await results.refreshResults({ page, read: async () => assert.fail("read twice in one day") });
  results.saveStrategy(page.id, { learned: ["Reels beat slides"], changes: ["Shorter hooks"] });
  const text = planner.buildPlanPrompt({ page, slots: [{ date: today, format: "paper-cut" }], items: [], today: "2026-12-25" });
  assert.match(text, /1,000 followers by 2027-06-30 \(187 days left\)/); assert.match(text, /THE LAST POST\] "First line of it": 12300 views, 40 likes/); assert.match(text, /Shorter hooks/);
  const items = [{ id: "a", status: "posted", caption: "First line of it\nmore" }, { id: "b", status: "ready", caption: "First line of it" }];
  assert.deepEqual(results.matchPosts(got.posts, items).map((m) => m.item.id), ["a"]);
  await results.refreshResults({ page, now: Date.now() + 86_400_000, read: async () => { throw new Error("signed out"); } });
  assert.equal(results.readResults()[page.id].followers, 1234, "a failed read keeps the last numbers"); assert.equal(results.readResults()[page.id].error, "signed out");
  assert.match(goalText({ today: "2027-07-01" }), /100,000 followers as soon as possible/);
});

test("planning checks the results first, and still plans when that fails", async () => {
  let checked = 0;
  const ask = async ({ parts }) => ({ provider: "claude:test", data: /weekly|findings/.test(parts[0].text) && !/SLOTS TO FILL/.test(parts[0].text) ? { findings: [] } : { strategy: { learned: ["x"], changes: ["Open with the number"] }, topics: [], posts: [{ slot: 1, hooks: ["a", "b"], idea: "an idea that is long enough" }] } });
  await planner.planWeek({ pageId: page.id, config: { mode: "auto", geminiApiKey: "k", plannerAi: "gemini" }, ask, today: "2027-03-01", checkResults: async (p) => { checked++; assert.equal(p.id, page.id); } });
  assert.equal(checked, 1); assert.deepEqual(results.readResults()[page.id].strategy.changes, ["Open with the number"]);
});
