import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.REEL_STUDIO_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), "bobble-"));
const { buildCollage, shotTimes } = await import("../lib/collage.mjs");
const { bobbleSpots, homeBox } = await import("../lib/bobble.mjs");
const { castBox, cleanAct } = await import("../lib/act.mjs");
const { getPerson, listPeople, PEOPLE_DIR } = await import("../lib/people.mjs");

const hit = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) / Math.min(a.w * a.h, b.w * b.h);
const scene = (i, more = {}) => ({ start: i * 4, end: i * 4 + 4, phrases: [i * 4 + 0.1, i * 4 + 1.3, i * 4 + 2.6], home: "left", busy: [], ...more });

test("the bobblehead moves with the words, never onto something else, and opens calmly", () => {
  const words = { x: 40, y: 275, w: 1000, h: 370 }, person = { x: 500, y: 900, w: 500, h: 1020 };
  const stops = bobbleSpots([scene(0), ...[1, 2, 3, 4].map((i) => scene(i, { busy: i % 2 ? [words, person] : [words] }))]);
  assert.ok(new Set(stops.map((s) => s.spot.name)).size >= 5, "many places");
  assert.ok(stops.filter((s) => s.at < 4).every((s) => s.spot.name === "home-left"), "the opening stays calm");
  stops.slice(1).forEach((s, k) => { if (s.at % 4 > 0.05) assert.ok(s.at - stops[k].at >= 0.95, "it can be seen"); });
  for (const s of stops.filter((x) => x.at >= 4 && x.spot.name !== "home-left")) {
    assert.ok(hit(s.spot.box, words) < 0.04, s.spot.name);
    if (Math.floor(s.at / 4) % 2) assert.ok(hit(s.spot.box, person) < 0.04, s.spot.name);
  }
  assert.ok(bobbleSpots([scene(0), scene(1, { free: false })]).every((s) => s.spot.name === "home-left"));
});

test("its corner changes sides with the person, and the timeline is clean", () => {
  const shots = [{ src: "a.png", width: 500, height: 900 }];
  for (const size of ["big", "normal", "small"]) { const b = castBox({ size, side: "left" }, shots, "right"); assert.ok(hit(b.body, homeBox("right")) < 0.01, size); }
  const act = (side) => cleanAct({ host: { size: "normal", side }, items: [{ kind: "label", text: ["Stylist"], x: 80, y: 80, on: "sends", then: { on: "app", x: 30 } }] });
  const beats = ["center", "left", "right"].map((side, i) => ({ startSec: i * 4, endSec: i * 4 + 4, speechStartSec: i * 4, speechEndSec: i * 4 + 3.4, spokenLine: "He checks the numbers, then he sends the app.", prop: "none", propText: [], backdrop: "desk", stickers: [], shots, act: act(side) }));
  const { timeline, html } = buildCollage({ beats, themeId: "real-places", bobble: { src: "h.png", width: 200, height: 260, skin: "#b98468" } });
  const t = timeline.join("\n");
  assert.doesNotMatch(t + html, /undefined|NaN|Infinity/);
  assert.ok([...t.matchAll(/fromTo\("#bobble"/g)].length >= 4);
  assert.doesNotMatch(buildCollage({ beats, themeId: "real-places" }).timeline.join("\n"), /#bobble/);
});

test("a saved bobblehead is found by its name only", () => {
  assert.deepEqual(listPeople(), []);
  fs.mkdirSync(path.join(PEOPLE_DIR, "riya"), { recursive: true });
  fs.writeFileSync(path.join(PEOPLE_DIR, "riya", "person.json"), JSON.stringify({ name: "Riya", width: 500, height: 600, skin: "#8f6c5a" }));
  assert.equal(getPerson("riya"), null, "no picture yet");
  fs.writeFileSync(path.join(PEOPLE_DIR, "riya", "head.png"), "x");
  assert.deepEqual(listPeople(), [{ id: "riya", name: "Riya" }]);
  assert.equal(getPerson("riya").head.width, 500);
  for (const bad of ["../riya", "", null, "nobody"]) assert.equal(getPerson(bad), null);
});

test("a clip that comes second in a scene starts when it is shown", () => {
  const t = shotTimes({ startSec: 2, endSec: 6, spokenLine: "One thing, and another thing." }, 2);
  assert.ok(t[1].start > 2 && t[1].end === 6);
  // The renderer refuses a clip without a name of its own.
  const src = fs.readFileSync(new URL("../lib/composer.mjs", import.meta.url), "utf8");
  assert.match(src, /const picture = [^\n]*<video id="clip-/);
});
