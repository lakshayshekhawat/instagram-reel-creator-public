import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const storage = fs.mkdtempSync(path.join(os.tmpdir(), "reel-fix-"));
process.env.REEL_STUDIO_STORAGE = storage;
test.after(() => fs.rmSync(storage, { recursive: true, force: true }));

const { addLessons, lessonsText, readLessons } = await import("../lib/lessons.mjs");
const { canFix, fixPost, isBetter, needsFix } = await import("../lib/autofix.mjs");
const { CHECKS, reviewKey, reviewPost } = await import("../lib/reviewer.mjs");
const { buildDirection } = await import("../lib/guides.mjs");
const { createProject, getProject, listProjects, saveProjectMeta } = await import("../lib/projects.mjs");

const review = (score, bad = []) => ({ score, fixes: ["Shorten line 2"], checks: Object.fromEntries(Object.keys(CHECKS).map((k) => [k, { ok: !bad.includes(k), note: `${k} note` }])) });
const save = (id, score, bad) => {
  saveProjectMeta(id, { draftUrl: `/media/projects/${id}/renders/d.mp4` });
  saveProjectMeta(id, { review: { ...review(score, bad), of: reviewKey(getProject(id)) } });
};
const madePost = (score, bad) => {
  const p = createProject({ title: "Post", format: "paper-cut" });
  const { dir } = getProject(p.id);
  for (const f of ["plan.json"]) fs.writeFileSync(path.join(dir, f), JSON.stringify({ beats: [{ spokenLine: "Hi" }] }));
  save(p.id, score, bad);
  return p.id;
};

test("a mistake is kept once, counted per post, and reaches the next build of that format", () => {
  const add = (postId, found) => addLessons({ found, checks: ["match"], format: "paper-cut", postId, title: "T" });
  add("a", [{ check: "match", rule: "Never use a sticker unrelated to the line." }, { check: "hook", rule: "This check passed, so it isn't a lesson." }]);
  add("a", [{ check: "match", same: 1, rule: "" }]);
  add("b", [{ check: "match", same: 1, rule: "" }]);
  assert.equal(readLessons().length, 1);
  assert.deepEqual(readLessons()[0].posts, ["a", "b"]);
  assert.match(buildDirection({ format: "paper-cut" }), /Never use a sticker unrelated/);
  assert.equal(lessonsText("carousel"), "");
});

test("a weak post is fixed in a copy, and the first draft is untouched", async () => {
  const id = madePost(4, ["match"]);
  const before = fs.readFileSync(path.join(getProject(id).dir, "meta.json"), "utf8");
  let asked = "";
  const steps = { revise: async ({ projectId, feedback }) => { asked = feedback; assert.notEqual(projectId, id); }, review: async ({ projectId }) => save(projectId, 8, []) };
  const made = await fixPost({ projectId: id, config: {}, steps });
  assert.equal(made.better, true);
  assert.match(asked, /match note/);
  assert.equal(fs.readFileSync(path.join(getProject(id).dir, "meta.json"), "utf8"), before);
  assert.deepEqual(getProject(made.projectId).buildWith, { ai: "gemini", model: "auto" });
  assert.equal(await fixPost({ projectId: id, config: {}, steps }), null, "only one round");
  assert.equal(await fixPost({ projectId: made.projectId, config: {}, steps }), null, "a fix is never fixed again");
});

test("a failed fix leaves no half-made copy", async () => {
  const id = madePost(4, ["match"]);
  const count = listProjects().length;
  assert.equal(await fixPost({ projectId: id, config: {}, steps: { revise: async () => { throw new Error("limit"); } } }), null);
  assert.equal(listProjects().length, count);
});

test("8 with every check passed is good enough; a 3D reel can't be fixed this way", () => {
  assert.equal(needsFix(review(8)), false);
  assert.equal(needsFix(review(7)), true);
  assert.equal(isBetter(review(5), review(6)), false);
  assert.equal(isBetter(review(6, ["text"]), review(6, ["text", "match"])), true);
  const id = madePost(4, ["match"]);
  fs.mkdirSync(path.join(getProject(id).dir, "studio3d"));
  assert.equal(canFix(getProject(id), listProjects()), false);
});

test("the final check never uses Claude", async () => {
  const id = madePost(4, []);
  await assert.rejects(reviewPost({ projectId: id, config: { mode: "auto", plannerAi: "claude", claudeBackup: true }, look: async () => [] }), /needs Gemini/);
});

test("a corrected caption keeps the hashtags", async () => {
  const { nextCaptionFields } = await import("../lib/post-caption.mjs");
  const old = "Old text\n\n#AIcoding #BuildInPublic";
  const next = nextCaptionFields({ project: { postCaption: old, lastAutoCaption: old }, ai: { postCaption: "New text" }, idea: "x", script: "y" });
  assert.match(next.postCaption, /New text[\s\S]*#AIcoding #BuildInPublic/);
});

test("on-screen text is never cut in the middle of a word", async () => {
  const { clipWords } = await import("../lib/composer.mjs");
  assert.equal(clipWords("Before you build, list everything you are assuming", 48), "Before you build, list everything you are");
  assert.equal(clipWords("Before you build, list everything you are assuming", 64), "Before you build, list everything you are assuming");
});
