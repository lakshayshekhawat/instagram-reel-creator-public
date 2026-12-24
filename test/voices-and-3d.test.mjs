import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const storage = fs.mkdtempSync(path.join(os.tmpdir(), "reel-voices-"));
process.env.REEL_STUDIO_STORAGE = storage;
const { VOICE_CLONES_DIR } = await import("../lib/paths.mjs");
const { CLONE_OUTPUT_FILTER, listVoiceClones } = await import("../lib/media.mjs");
const { createProject } = await import("../lib/projects.mjs");
const { stickerTime } = await import("../lib/studio3d/build.mjs");
test.after(() => fs.rmSync(storage, { recursive: true, force: true }));

function addClone(slug, createdAt, extra = {}) {
  const dir = path.join(VOICE_CLONES_DIR, slug);
  fs.mkdirSync(dir, { recursive: true });
  const refPath = path.join(dir, "reference.wav");
  fs.writeFileSync(refPath, "x");
  fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ slug, name: slug, refPath, createdAt, ...extra }));
}

test("a newly added voice never becomes the voice of new reels", () => {
  addClone("mine", "2026-01-01T00:00:00Z");
  addClone("someone-else", "2026-03-01T00:00:00Z");
  assert.equal(listVoiceClones()[0].slug, "mine");
  addClone("chosen", "2026-02-01T00:00:00Z", { isDefault: true });
  assert.equal(listVoiceClones()[0].slug, "chosen");
  assert.equal(createProject({ title: "a", format: "reel" }).voiceId, "clone:chosen");
  assert.equal(createProject({ title: "b", format: "ai-video" }).voiceAlex, "clone:chosen");
});

test("the cloned voice is made 48 kHz before it is brightened, and levelled last", () => {
  const steps = CLONE_OUTPUT_FILTER.split(",").map((s) => s.split("=")[0]);
  assert.equal(CLONE_OUTPUT_FILTER.split(",")[0], "aresample=48000");
  assert.ok(steps.includes("aexciter"));
  assert.equal(steps.at(-1), "loudnorm");
});

test("a 3D headline appears with its word, not before it", () => {
  const b = { say: "I looked. With great confidence.", speechStart: 10, speechEnd: 12, stickerWord: 3 };
  assert.equal(stickerTime({ ...b, words: [10, 10.2, 11, 11.3, 11.6] }), 11.3);
  assert.equal(stickerTime(b), 11.2);
  assert.equal(stickerTime({ ...b, stickerWord: undefined }), 10.05);
});
