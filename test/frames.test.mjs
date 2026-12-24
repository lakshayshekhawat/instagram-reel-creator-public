import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.REEL_STUDIO_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), "frames-"));
const { cleanFrame, framed, FRAME_SHAPES, FULL_PAGE, PATTERN_IDS, walks } = await import("../lib/frames.mjs");
const { buildCollage, cleanCollageBeat, COLLAGE_THEMES } = await import("../lib/collage.mjs");
const { ACT_RULES, cleanAct, settleAct } = await import("../lib/act.mjs");
const { keepAtDinner, OBJECTS, PLACES, tidyArranged } = await import("../lib/real-art.mjs");
const { ensureObjects, isPerson, searchOpenverse } = await import("../lib/object-search.mjs");
const { liveliness, levelLine, loudnessOf, masterVoice, runProcess } = await import("../lib/media.mjs");
const { planChanges } = await import("../lib/changes.mjs");

const beat = (more = {}) => ({ startSec: 0, endSec: 4, speechStartSec: 0, speechEndSec: 3.4, spokenLine: "Explain the job at a family dinner.", highlightWord: "dinner", prop: "none", propText: [], pose: "point", face: "excited", backdrop: "dinner", stickers: [], object: "", wear: "", enter: "cut", act: cleanAct({ host: { size: "normal", side: "left" }, items: [] }), ...more });
const build = (beats) => buildCollage({ beats, themeId: "real-places", headSrc: (f) => `${f}.png`, stickerSrc: (s) => `${s}.png` });

test("every pattern and frame draws, and nothing in it is undefined", () => {
  for (const pattern of PATTERN_IDS) for (const shape of FRAME_SHAPES) {
    const made = build([beat({ frame: { pattern, shape } }), beat({ startSec: 4, endSec: 8, speechStartSec: 4, speechEndSec: 7, backdrop: "desk", frame: { pattern, shape } })]);
    assert.equal([...made.html.matchAll(/class="fr-page"/g)].length, 2);
    assert.doesNotMatch(made.html + made.css + made.timeline.join("\n"), /undefined|NaN/, pattern + shape);
  }
});

test("every scene of a new reel is framed, except a few that need the whole page", () => {
  const made = framed(Array.from({ length: 8 }, (_, i) => ({ backdrop: ["desk", "gym"][i % 2], frame: i > 2 ? "none" : undefined })), { seed: 5 });
  assert.ok(made.filter((b) => b.frame.shape === "none").length <= 8 * FULL_PAGE);
  assert.notEqual(made[0].frame.shape, "none");
  assert.equal(framed([{}, { ride: 1 }], { full: (b) => b.ride })[1].frame.shape, "none");
  const same = framed([{ backdrop: "dinner" }, { backdrop: "dinner", frame: { pattern: "red-dots", shape: "tv" } }]);
  assert.deepEqual(same[0].frame, same[1].frame);
  assert.equal(cleanFrame({ pattern: "x", shape: "y" }), null);
  assert.deepEqual(cleanCollageBeat({ frame: { pattern: "red-dots", shape: "arch" }, backdrop: "dinner" }, 1, 3, COLLAGE_THEMES["real-places"]).frame, { shape: "arch", pattern: "red-dots" });
  assert.match(planChanges({ beats: [{ frame: null }] }, { beats: [{ frame: { shape: "tv" } }] }).join(), /Scene 1: new drawing/);
});

test("a family dinner looks like one: it stays in the opening, and he sits behind the table", () => {
  const kept = tidyArranged([{ backdrop: "dinner", spokenLine: "At a family dinner.", act: { host: { size: "normal", side: "center" }, items: [] } }, { backdrop: "desk", spokenLine: "Then work." }], { recent: { backdrops: ["dinner"], objects: [], emojis: [] } });
  assert.equal((kept.beats || kept)[0].backdrop, "dinner");
  assert.match("at a family dinner", PLACES.dinner.words);
  const made = build([beat()]);
  assert.match(made.html, /fr-front/);
  assert.match(made.html, /id="hw-0" style="clip-path/); // no legs under the picture
});

test("Aunty is a real cutout beside him, with her face free, at the table", () => {
  const act = { ...cleanAct({ host: { size: "normal", side: "left" }, items: [{ kind: "bubble", text: ["Fix my Wi-Fi!"], x: 70, y: 55 }, { kind: "object", object: "aunty", x: 30, y: 60 }] }) };
  const { host, pieces } = settleAct({ ...act, host: { ...act.host, front: PLACES.dinner.front, foot: 1744 } });
  const box = ({ item, m }) => ({ x: (item.x / 100) * 1080 - m.w / 2, y: (item.y / 100) * 1920 - m.h / 2, w: m.w, h: m.h });
  const her = box(pieces.find((p) => p.item.object === "aunty")), says = box(pieces.find((p) => p.item.kind === "bubble"));
  assert.ok(her.x > host.head.x + host.head.w, "beside him");
  assert.ok(says.y + says.h <= her.y + her.h * 0.1 || says.x + says.w <= her.x + her.w * 0.25, "off her face");
  const [, b] = keepAtDinner([{ backdrop: "dinner" }, { backdrop: "kitchen", spokenLine: "Aunty gets it.", act: { items: [{ kind: "poster", text: ["x"] }] } }]);
  assert.equal(b.backdrop, "dinner"); assert.deepEqual(b.act.items.map((x) => x.object), ["aunty"]);
  assert.ok(OBJECTS.aunty.person); assert.match(ACT_RULES, /FRAME OVER FRAME/);
});

test("he walks across the frame", () => {
  const long = { spokenLine: "one two three four five six", act: { host: { size: "small", side: "left" }, items: [] } };
  assert.equal(walks([long, long, long, long, long]).filter((b) => b.act.host.then).length, 2);
  const made = build([beat(), beat({ startSec: 4, endSec: 8, speechStartSec: 4, speechEndSec: 7, act: cleanAct({ host: { size: "small", side: "left", then: { on: "job", side: "right" } }, items: [] }) })]);
  assert.match(made.timeline.join("\n"), /#hw-1", \{ x: \d+/);
});

test("photos through Openverse: only free ones, credited where asked, and never of people", async () => {
  const hit = (license, url = "https://live.staticflickr.com/1/a.jpg") => ({ license, url, width: 1024, height: 800, title: "t", creator: "Ann", license_version: "2.0", foreign_landing_url: "https://flickr.com/a" });
  const got = await searchOpenverse("trophy", { fetchFn: async () => new Response(JSON.stringify({ results: [hit("by"), hit("cc0"), hit("by-nc"), hit("by", "https://evil.example/x.jpg")] })) });
  assert.equal(got.length, 2); assert.match(got[0].credit, /Ann, CC BY 2\.0/); assert.equal(got[1].credit, undefined);
  assert.ok(isPerson("uncle") && isPerson("angry boss") && !isPerson("family photo") && !isPerson("trophy"));
  const missing = [], asked = [], beats = [{ object: "angry boss" }];
  await ensureObjects(beats, { missing, config: {}, buildDir: path.join(process.env.REEL_STUDIO_STORAGE, "b"), dir: path.join(process.env.REEL_STUDIO_STORAGE, "o"), log: () => {}, fetchFn: async (u) => { asked.push(String(u)); return new Response("{}"); } });
  assert.deepEqual(missing, ["angry boss"]); assert.equal(asked.length, 0); assert.equal(beats[0].object, "");
});

test("the voice is never sped up, and ends at the loudness of other reels without changing its length", async () => {
  for (const e of ["low", "normal", "high"]) assert.ok(liveliness(e).speed <= 1);
  const f = path.join(process.env.REEL_STUDIO_STORAGE, "v.wav");
  await runProcess("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "anoisesrc=d=3:c=pink:a=0.05:r=48000", f]);
  const size = fs.statSync(f).size;
  await levelLine(f); await masterVoice(f);
  assert.ok(Math.abs((await loudnessOf(f)) + 14) < 1, String(await loudnessOf(f)));
  assert.ok(Math.abs(fs.statSync(f).size - size) < 400);
});

test("a picture he sits in never slides in, or he would float without his table", () => {
  const made = build([beat({ backdrop: "desk", frame: { pattern: "red-dots", shape: "tv" } }), beat({ startSec: 4, endSec: 8, speechStartSec: 4, speechEndSec: 7 })]);
  assert.doesNotMatch(made.timeline.join("\n"), /"#fr-1/);
});

test("a change request keeps the frames it was given, and only fills in what is missing", () => {
  const tv = { shape: "tv", pattern: "red-dots" }, none = { shape: "none", pattern: "" }, dots = { shape: "arch", pattern: "lilac-grid" };
  const made = framed([{ backdrop: "desk", frame: dots }, { backdrop: "desk", frame: tv }, { backdrop: "gym", frame: none }, { backdrop: "hill", frame: none }, { backdrop: "desk" }], { change: true });
  assert.deepEqual(made.slice(0, 4).map((b) => b.frame), [dots, tv, none, none]);
  assert.ok(cleanFrame(made[4].frame));
});

test("what Aunty says stands over her, and Wi-Fi is never split", () => {
  const act = cleanAct({ host: { size: "normal", side: "left" }, items: [{ kind: "object", object: "aunty", x: 40, y: 60 }, { kind: "bubble", text: ["Fix my Wi-Fi!"], x: 75, y: 42, w: 38 }, { kind: "bubble", text: ["Knee hurts!"], x: 30, y: 64, w: 35 }] });
  const { pieces } = settleAct({ ...act, host: { ...act.host, front: PLACES.dinner.front, foot: 1744 } }), says = pieces.filter((p) => p.item.kind === "bubble");
  assert.equal(says.length, 2);
  assert.ok(says.every((p) => p.item.x > 55), JSON.stringify(says.map((p) => [p.item.x, p.item.y])));
  assert.match(build([beat(), beat({ startSec: 4, endSec: 8, speechStartSec: 4, speechEndSec: 7, act })]).html, /Wi\u2011Fi/);
});

test("while he crosses the frame, no other piece moves onto his face", () => {
  const act = cleanAct({ host: { size: "normal", side: "left", then: { on: "job", side: "center" } }, items: [{ kind: "label", text: ["ONE SMALL BUILD"], x: 48, y: 56, w: 36, on: "Explain", then: { on: "job", x: 74, y: 54 } }] });
  const made = build([beat(), beat({ startSec: 4, endSec: 8, speechStartSec: 4, speechEndSec: 7, act })]);
  assert.match(made.timeline.join("\n"), /#hw-1", \{ x: \d+/);
  assert.doesNotMatch(made.timeline.join("\n"), /tl\.to\("#ac-1-0"/);
});
