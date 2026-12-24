// The owner's own recording: the best take of each line is used, and nothing else.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cutList, findTake, joinLetters, matchTakes } from "../lib/takes.mjs";

/** Words a third of a second apart; a number is a pause in seconds. */
function speak(...parts) {
  let t = 0.5;
  return parts.flatMap((p) => {
    if (typeof p === "number") { t += p; return []; }
    return p.split(" ").map((text) => { const w = { text, start: t, end: t + 0.25 }; t += 0.33; return w; });
  });
}
const said = (words, k) => words.slice(k.from, k.to).map((w) => w.text).join(" ");
const LINES = ["Ask AI to move one button.", "It redesigns your whole app!", "Save this for your next build."];

test("a slip and a repeated line are left out, and the last good take is used", () => {
  const w = speak("ask AI to um", 1, "Ask AI to move one button.", 1, "Ask AI to move 1 button.", 2, "It redesigns your", 1, "It redesigns your whole app.", 1, "Save this for your next build.");
  const { takes, missing } = matchTakes(LINES, w);
  assert.deepEqual(missing, []);
  assert.equal(said(w, takes[0]), "Ask AI to move 1 button.");
  assert.equal(said(w, takes[1]), "It redesigns your whole app.");
});

test("two whole takes work, and a worse second one doesn't win", () => {
  const w = speak(...LINES, 3, "Ask AI to move one button.", "It redesigns the thing app", "Save this for your next build.");
  const { takes } = matchTakes(LINES, w);
  assert.ok(takes[0].from > 10, "equal takes: the later one");
  assert.equal(said(w, takes[1]), "It redesigns your whole app!");
});

test("AI heard as two letters, or a first word heard wrong, isn't cut off", () => {
  const w = joinLetters(speak("A. I says done.", 1, "Asked AI to move one button."), ["AI says done.", LINES[0]]);
  const { takes } = matchTakes(["AI says done.", LINES[0]], w);
  assert.equal(said(w, takes[0]), "ai says done.");
  assert.equal(said(w, takes[1]), "Asked AI to move one button.");
  const slip = speak("um", 1, "ask you", 1, LINES[0]);
  assert.equal(said(slip, matchTakes([LINES[0]], slip).takes[0]), LINES[0]);
});

test("a line that was never said is named, not made up", () => {
  const { missing } = matchTakes(LINES, speak(LINES[0], LINES[2]));
  assert.deepEqual(missing, [LINES[1]]);
  assert.equal(findTake("anything at all", []), null);
});

test("long pauses inside a line are cut, and every time still points at its word", () => {
  const w = speak("Ask AI to", 2, "move one button.", 4, LINES[1]);
  const lines = LINES.slice(0, 2), { takes } = matchTakes(lines, w), cut = cutList(lines, w, takes);
  assert.equal(cut.pieces.length, 3);
  assert.ok(cut.totalSec < 5, String(cut.totalSec));
  assert.equal(cut.beats[0].endSec, cut.beats[1].startSec, "no hole between lines");
  assert.equal(cut.beats[0].words.length, 6);
  for (const b of cut.beats) b.words.forEach((t, i) => assert.ok(t >= (i ? b.words[i - 1] : b.startSec) && t < b.endSec));
  // "move" is the first word of the second piece: its new time must match where that piece starts.
  const first = (cut.pieces[0].to - cut.pieces[0].from) / 30;
  assert.ok(Math.abs(cut.beats[0].words[3] - (first + w[3].start - cut.pieces[1].from / 30)) < 0.002);
});
