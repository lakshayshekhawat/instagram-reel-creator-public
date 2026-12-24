import test from "node:test";
import assert from "node:assert/strict";
import { cleanMutedVoices, hasAiVoice, mutedSpans } from "../lib/voice-switches.mjs";

const plan = { beats: [
  { speaker: "narrator", startSec: 0 }, { speaker: "alex", startSec: 2 }, { speaker: "alex", startSec: 4 }, { speaker: "claude", startSec: 6 }, { speaker: "alex", startSec: 8 },
] };
const video = (extra) => ({ format: "ai-video", audioMode: "tts", media: [], ...extra });

test("each voice is silenced only while it speaks, up to the next line", () => {
  assert.deepEqual(mutedSpans(video({ mutedVoices: ["alex"] }), plan), [[2, 6], [8, Infinity]]);
  assert.deepEqual(mutedSpans(video({ mutedVoices: ["announcement"] }), plan), [[0, 2]]);
  assert.deepEqual(mutedSpans(video({ mutedVoices: ["alex", "claude", "announcement"] }), plan), [[0, Infinity]]);
  assert.deepEqual(mutedSpans(video({}), plan), []);
});

test("a line given to another speaker follows that speaker", () => {
  assert.deepEqual(mutedSpans(video({ mutedVoices: ["claude"], lineVoices: { 1: { speaker: "claude" } } }), plan), [[2, 4], [6, 8]]);
});

test("videos with one narrator have a single switch", () => {
  const one = { beats: [{ startSec: 0 }, { startSec: 3 }] };
  assert.deepEqual(mutedSpans({ format: "paper-cut", audioMode: "tts", mutedVoices: ["alex"] }, one), [[0, Infinity]]);
  assert.deepEqual(mutedSpans({ format: "reel", audioMode: "tts", mutedVoices: ["alex"] }, { shots: [] }), [[0, Infinity]]);
});

test("the owner's own recordings are never silenced", () => {
  assert.deepEqual(mutedSpans(video({ audioMode: "voiceover", mutedVoices: ["alex"] }), plan), []);
  assert.equal(hasAiVoice({ format: "reel", audioMode: "talking" }), false);
  const media = [{ role: "line_vo", lineIndex: 1 }];
  assert.deepEqual(mutedSpans(video({ audioMode: "hybrid", media, mutedVoices: ["alex"] }), plan), [[4, 6], [8, Infinity]]);
});

test("unknown voices are dropped", () => assert.deepEqual(cleanMutedVoices(["claude", "x", 3]), ["claude"]));
