// Reels about someone in the owner's photos: every photo is used, the person becomes a cutout, and change requests say what they did.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";

process.env.REEL_STUDIO_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), "photo-cast-"));
const { photosShown, typedScript, useEveryPhoto } = await import("../lib/photo-plan.mjs");
const { closeCutOffChanges, finishChange, planChanges, readRevision, startChange } = await import("../lib/changes.mjs");
const { buildCollage, collageDirections, lookStory, shotTimes } = await import("../lib/collage.mjs");
const { ensureCutouts } = await import("../lib/cutouts.mjs");
const { pickHead } = await import("../lib/bobble.mjs");
const planner = await import("../lib/planner.mjs");
const { createProject, getProject, saveProjectMeta } = await import("../lib/projects.mjs");
const { createVersion } = await import("../lib/versions.mjs");

const photos = (n) => Array.from({ length: n }, (_, i) => ({ id: `m-${i}`, isImage: true, path: `p${i}.jpg` }));
const line = "She works a nine to five but she really wanted to become a stylist.";

test("every photo gets a place, and the AI's own choices stay", () => {
  const plan = { beats: [2, 2, 5.8, 6, 5.4, 4.3, 5.8].map((durationSec, i) => ({ durationSec, spokenLine: "Hi.", mediaIds: i === 2 ? ["m-9", "made-up"] : i > 3 ? ["m-0"] : [] })) };
  const out = useEveryPhoto(plan, photos(10));
  assert.deepEqual(out.left, []);
  assert.equal(photosShown(out.plan, photos(10)), 10);
  assert.ok(out.plan.beats[2].mediaIds.includes("m-9"));
  assert.ok(out.plan.beats.every((b) => b.mediaIds.length > 0 && !b.mediaIds.includes("made-up")));
  assert.equal(out.plan.beats.flatMap((b) => b.mediaIds).length, 10, "no repeats while a photo is waiting");
});

test("with fewer photos than scenes, the person is still in every scene", () => {
  const { plan } = useEveryPhoto({ beats: [1, 2, 3, 4, 5].map(() => ({ durationSec: 2, spokenLine: "Hi." })) }, photos(2), { fill: true });
  assert.ok(plan.beats.every((b) => b.mediaIds.length === 1));
  plan.beats.slice(1).forEach((b, i) => assert.notEqual(b.mediaIds[0], plan.beats[i].mediaIds[0]));
});

test("two-voice scripts keep their own lines, and speaker labels are never read out", () => {
  const text = `Me: ${line}\nNarrator: ${line}\nMe: ${line}`;
  assert.equal(typedScript({ storyPrompt: text, audioMode: "hybrid", targetDurationSec: 25 }), null);
  assert.deepEqual(typedScript({ storyPrompt: text, audioMode: "tts", targetDurationSec: 25 }), [line, line, line]);
});

test("photos that can't fit are counted, not hidden", () => {
  assert.equal(useEveryPhoto({ beats: [{ durationSec: 2, spokenLine: "Hi." }] }, photos(5)).left.length, 3);
});

test("a typed voiceover keeps its words; an idea or an AI script is not one", () => {
  const story = `Hi, this is Riya. She paints. ${line} Now all she does is sit on a laptop and work all day — so she shows her creativity in her office outfits.`;
  const lines = typedScript({ storyPrompt: story, targetDurationSec: 25 });
  assert.equal(lines[0], "Hi, this is Riya.");
  assert.equal(lines.at(-1), "so she shows her creativity in her office outfits.");
  assert.equal(lines.join(" "), story.replace(" — ", " "));
  assert.equal(typedScript({ storyPrompt: "a reel about my friend Riya", targetDurationSec: 25 }), null);
  assert.equal(typedScript({ storyPrompt: story, lastAutoScript: story, targetDurationSec: 25 }), null);
  assert.ok(typedScript({ storyPrompt: story, lastAutoScript: "Something else.", planItemId: "pl-1", targetDurationSec: 25 }));
});

test("the person is drawn from the photos, one picture after another, and never as the owner", () => {
  const b = { startSec: 0, endSec: 4, speechStartSec: 0.1, speechEndSec: 3.8, spokenLine: "Fit checks, fashion, skincare, and updating her life.", prop: "note", propText: ["x"] };
  const cut = (n) => ({ src: `c${n}.png`, width: 400, height: 1000, cutBottom: n === 1 });
  const { html, timeline } = buildCollage({ beats: [{ ...b, shots: [cut(1), cut(2), { html: '<img src="f.jpg" alt="" />' }] }], themeId: "field-notes" });
  assert.equal(html.match(/class="shot /g).length, 3);
  assert.match(html, /shot framed/);
  assert.doesNotMatch(html, /mini-me|class="prw"|undefined|NaN/);
  assert.doesNotMatch(timeline.join("\n"), /undefined|NaN|Infinity/);
  const t = shotTimes(b, 3);
  assert.equal(t[0].start, 0);
  assert.equal(t[2].end, 4);
  assert.ok(t.every((s) => s.end - s.start > 0.7));
  assert.match(buildCollage({ beats: [{ ...b, shots: [cut(1)] }], themeId: "field-notes" }).html, /class="prw"/, "one person leaves room for a prop");
});

test("the bobblehead stands beside the cutouts, keeps moving to the end, and can be switched off", () => {
  const b = { startSec: 0, endSec: 4, spokenLine: "Hi, this is Riya.", shots: [{ src: "c.png", width: 400, height: 1000 }] };
  const beats = [b, { ...b, startSec: 4, endSec: 9, prop: "note", propText: ["x"] }];
  const bobble = { src: "head.png", width: 500, height: 600, skin: "#8f6c5a" };
  const { html, css, timeline } = buildCollage({ beats, themeId: "field-notes", bobble });
  assert.equal(html.match(/id="bobble"/g).length, 1);
  assert.match(html, /cast beside/);
  assert.match(html, /class="cs right/, "the prop goes above it, never on it");
  assert.match(css, /#bobble/);
  assert.match(timeline[0], /style\.zoom/, "a tall prop is made to fit above it, before anything moves");
  const moves = timeline.filter((l) => l.includes("#bobble-head"));
  const last = Number(moves.at(-1).match(/, ([\d.]+)\);/)[1]);
  assert.ok(last > 8.3 && last < 9);
  assert.doesNotMatch(html + timeline.join("\n"), /undefined|NaN|Infinity|repeat: -1/);
  assert.doesNotMatch(buildCollage({ beats, themeId: "field-notes" }).html, /bobble/);
  assert.deepEqual(planChanges({ beats: [] }, { beats: [], bobblehead: false }), ["The bobblehead is gone."]);
});

test("the bobblehead's head comes from the clearest face, or there is none", () => {
  const c = (score) => [`p${score}`, { headFile: "h.png", head: { score } }];
  assert.equal(pickHead(new Map([c(0.4), c(0.9), ["m", { headFile: "", head: null }]])).head.score, 0.9);
  assert.equal(pickHead(new Map([["m", { headFile: "", head: null }]])), null);
});

test("a cutout with part of the head cut off is noticed", () => {
  // Drawn shapes, not a real person: a round head, then the same head with its top sliced away.
  const py = `
import sys; sys.path.insert(0, "python")
import numpy as np
from person_cutout import HEAD_GONE, head_missing
yy, xx = np.mgrid[0:300, 0:300]
head = (((xx - 150) / 45) ** 2 + ((yy - 140) / 65) ** 2 < 1).astype(np.float32)
cut = head.copy(); cut[yy < 95 + (150 - xx) * 0.4] = 0
face = (115, 110, 70, 90)
print(head_missing(head, head, face) <= HEAD_GONE, head_missing(cut, head, face) > HEAD_GONE)`;
  const run = spawnSync("python", ["-c", py], { encoding: "utf8" });
  assert.equal(run.stdout.trim(), "True True", run.stderr);
});

test("a pillar behind the head is trimmed, and a raised hand stays", () => {
  const py = `
import sys; sys.path.insert(0, "python")
import numpy as np
from person_cutout import trim_spike
yy, xx = np.mgrid[0:300, 0:300]
alpha = (((xx - 150) / 45) ** 2 + ((yy - 190) / 65) ** 2 < 1).astype(np.float32)
alpha[20:140, 145:165] = 1
face = (115, 150, 70, 90)
grey = np.full((300, 300, 3), 90, np.uint8); skin = np.full((300, 300, 3), (190, 135, 105), np.uint8)
print(trim_spike(alpha, grey, face)[:100].sum() == 0, trim_spike(alpha, grey, face)[190, 150] == 1, trim_spike(alpha, skin, face)[:100].sum() > 0)`;
  const run = spawnSync("python", ["-c", py], { encoding: "utf8" });
  assert.equal(run.stdout.trim(), "True True True", run.stderr);
});

test("a post doesn't offer its old video once that project became another reel", () => {
  const old = createProject({ title: "Old", format: "paper-cut" });
  const item = { id: "pl-9", pageId: "pg-1", oldProjectId: old.id };
  saveProjectMeta(old.id, { planItemId: "pl-9", pageId: "pg-1" });
  assert.equal(planner.oldVideoProject(item)?.id, old.id);
  saveProjectMeta(old.id, { pageId: "" });
  assert.equal(planner.oldVideoProject(item), null);
  saveProjectMeta(old.id, { planItemId: "", pageId: "pg-1" });
  assert.equal(planner.oldVideoProject(item), null);
});

test("several framed photos in one scene are all drawn", () => {
  const b = { startSec: 0, endSec: 4, spokenLine: "Look at these.", photo: '<img src="1.jpg" alt="" />', photos: ['<img src="1.jpg" alt="" />', '<img src="2.jpg" alt="" />'] };
  assert.match(buildCollage({ beats: [b], themeId: "field-notes" }).html, /1\.jpg[\s\S]*2\.jpg/);
});

test("the story is told about the person in the photos, not the owner", () => {
  for (const text of [collageDirections("photos", "field-notes"), lookStory("field-notes", "photos")]) assert.doesNotMatch(text, /Alex/);
  assert.match(collageDirections("photos", "field-notes"), /EVERY beat/);
  assert.match(lookStory("field-notes"), /Alex/);
});

test("cutouts are made once, and a bad one is left out", async () => {
  const proj = getProject(createProject({ title: "Cut", format: "paper-cut" }).id);
  let runs = 0;
  const cut = async (jobs) => { runs++; return Object.fromEntries(jobs.map((j) => { if (j.id !== "m-1") fs.writeFileSync(j.output, "x"); return [j.id, j.id === "m-1" ? { ok: false, why: "too dark" } : { ok: true, width: 1, height: 2 }]; })); };
  assert.deepEqual([...(await ensureCutouts(proj, photos(3), { cut })).keys()], ["m-0", "m-2"]);
  await ensureCutouts(proj, photos(3), { cut });
  assert.equal(runs, 1);
});

test("the AI's remarks are shown to the owner and never count as a change", () => {
  const plan = { title: "T", beats: [{ spokenLine: "Hi.", mediaIds: ["a"] }] };
  const old = readRevision({ ...plan, noteToUser: "I couldn't make a bobblehead." });
  assert.deepEqual(old.plan, plan);
  assert.deepEqual(old.note.notDone, ["I couldn't make a bobblehead."]);
  const now = readRevision({ plan: { ...plan, beats: [{ spokenLine: "Hi.", mediaIds: ["b"] }] }, done: ["Swapped the photo."], notDone: [] });
  assert.deepEqual(now.note.done, ["Swapped the photo."]);
  assert.deepEqual(planChanges(plan, now.plan), ["Scene 1: new photos."]);
  assert.deepEqual(planChanges(plan, plan), []);
});

test("requests are kept with their result, also after a restart, and don't follow into a new version", () => {
  const { id } = createProject({ title: "Log", format: "paper-cut" });
  saveProjectMeta(id, { storyPrompt: "Hi." });
  const a = startChange(id, { request: "Remove the gym photo", target: "frames" });
  finishChange(id, a, { status: "done", done: ["Removed it."] });
  startChange(id, { request: "Add a dog", target: "video" });
  closeCutOffChanges();
  const [first, second] = getProject(id).changes;
  assert.deepEqual([first.status, first.done], ["done", ["Removed it."]]);
  assert.equal(second.status, "failed");
  assert.equal(createVersion(id, { ai: "gemini", model: "auto" }).changes, undefined);
});
