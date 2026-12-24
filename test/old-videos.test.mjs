import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
process.env.REEL_STUDIO_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), "old-videos-"));
const { createProject, getProject, saveProjectMeta, discardGeneratedOutput } = await import("../lib/projects.mjs");
const { copyToExports, goBackTo, keepCurrent, listOldVideos } = await import("../lib/old-videos.mjs");
const { recentShowsText, showsIn, varyShows } = await import("../lib/recent-shows.mjs");

const put = (p, file, text) => { const f = path.join(p.dir, file); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const read = (p, file) => fs.readFileSync(path.join(p.dir, file), "utf8");
function finish(id, n, extra = {}) {
  const p = getProject(id), stamp = 1798116208370 + n;
  for (const f of fs.readdirSync(path.join(p.dir, "renders"))) if (/^draft-/.test(f)) fs.rmSync(path.join(p.dir, "renders", f));
  put(p, `renders/draft-${stamp}.mp4`, `video ${n}`); put(p, "renders/cover.png", `cover ${n}`); put(p, "renders/frames/a.png", `frame ${n}`);
  put(p, "build/index.html", `scenes ${n}`); put(p, "plan.json", JSON.stringify({ n }));
  return saveProjectMeta(id, { status: "draft_ready", draftUrl: `/media/projects/${id}/renders/draft-${stamp}.mp4?t=${stamp}`, finalUrl: null, storyPrompt: `script ${n}`, ...extra });
}

test("a replaced video is kept once, and going back brings its scenes and script while keeping the other", async () => {
  const { id } = createProject({ title: "Riya Intro", format: "paper-cut" });
  assert.equal(await keepCurrent(id), null, "nothing finished yet");
  finish(id, 1, { bobblehead: true });
  assert.ok(await keepCurrent(id)); assert.equal(await keepCurrent(id), null, "not twice");
  assert.deepEqual(listOldVideos(getProject(id)), [], "the one on screen isn't listed");
  finish(id, 2, { newSetting: "x", changes: [{ id: "c" }] });
  const [old] = listOldVideos(getProject(id));
  assert.deepEqual([old.kind, old.whole, old.madeAt], ["draft", true, new Date(1798116208371).toISOString()]);
  await goBackTo(id, old.id);
  const p = getProject(id);
  assert.deepEqual([p.storyPrompt, p.plan.n, read(p, "build/index.html"), read(p, "renders/frames/a.png"), p.newSetting, p.changes.length], ["script 1", 1, "scenes 1", "frame 1", undefined, 1]);
  assert.equal(read(p, `renders/draft-1798116208371.mp4`), "video 1");
  const list = listOldVideos(p);
  assert.equal(list.length, 1); assert.equal(read(p, `history/${list[0].id}/build/index.html`), "scenes 2", "the replaced one is safe");
});

test("a video whose scenes are already newer is kept as a video only, and discarding keeps it in the list", async () => {
  const { id } = createProject({ title: "Two", format: "paper-cut" });
  finish(id, 5, { status: "frames_ready" });
  await keepCurrent(id); discardGeneratedOutput(id);
  const [old] = listOldVideos(getProject(id));
  assert.equal(old.whole, false);
  await assert.rejects(goBackTo(id, old.id), /Only the video itself/);
  await assert.rejects(goBackTo(id, "../x"), /isn't there/);
});

test("older slides can be brought back", async () => {
  const { id } = createProject({ title: "Slides", format: "carousel" });
  const draw = (n) => { const p = getProject(id); put(p, "renders/slides/s1.png", `slide ${n}`); put(p, "plan.json", "{}"); saveProjectMeta(id, { status: "frames_ready", outputSlides: [{ url: `/media/projects/${id}/renders/slides/s1.png?t=${1798116208370 + n}` }] }); };
  draw(1); await keepCurrent(id); draw(2);
  const [old] = listOldVideos(getProject(id));
  assert.equal(old.kind, "slides"); assert.match(old.url, /history\/\d+\/renders\/slides\/s1\.png$/);
  await goBackTo(id, old.id);
  assert.equal(read(getProject(id), "renders/slides/s1.png"), "slide 1"); assert.equal(listOldVideos(getProject(id)).length, 1);
});

test("an export gets a clear name in the final export folder", () => {
  const { id } = createProject({ title: "Riya Intro", format: "paper-cut" });
  assert.equal(copyToExports(id), "");
  put(getProject(id), "renders/final-1.mp4", "hd"); saveProjectMeta(id, { finalUrl: `/media/projects/${id}/renders/final-1.mp4?t=1` });
  const file = copyToExports(id);
  assert.match(file.replace(/\\/g, "/"), /no-page\/riya-intro\/riya-intro \d{4}-\d\d-\d\d \d\d-\d\d-\d\d\.mp4$/); assert.equal(fs.readFileSync(file, "utf8"), "hd");
});

test("the next post is told which shows the last ones used", () => {
  assert.deepEqual(showsIn("Like Dwight in The Office, tolerate zero nonsense."), ["The Office"]);
  assert.deepEqual(showsIn("Like Rachel in Friends: day job first."), ["Friends"]);
  assert.deepEqual(showsIn("Share it with friends at the office."), []);
  assert.equal(varyShows(["no show here"]), "");
  const said = varyShows(["Like Michael Scott in The Office, yelling."]);
  assert.match(said, /ALREADY USED: The Office\./); assert.doesNotMatch(said.split("Not used lately")[1], /The Office/);
  const mine = createProject({ title: "Mine", format: "paper-cut" }), other = createProject({ title: "Other", format: "paper-cut" });
  saveProjectMeta(mine.id, { pageId: "pg", storyPrompt: "Bazinga!" }); saveProjectMeta(other.id, { pageId: "pg", storyPrompt: "Like Sheldon." });
  assert.match(recentShowsText({ pageId: "pg", project: getProject(mine.id) }), /ALREADY USED: The Big Bang Theory/);
  saveProjectMeta(other.id, { storyPrompt: "nothing" });
  assert.equal(recentShowsText({ pageId: "pg", project: getProject(mine.id) }), "", "its own show doesn't count");
});
