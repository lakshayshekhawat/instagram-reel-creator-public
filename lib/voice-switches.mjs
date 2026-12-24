import fs from "node:fs";
import path from "node:path";
import { runProcess } from "./media.mjs";

// The owner can switch each AI voice off before exporting, to speak those lines in their phone's editor.
// It happens at render time on a copy of the voice track, so timing, captions, sound effects and music never move.
export const SWITCH_VOICES = ["alex", "claude", "announcement"];

export const cleanMutedVoices = (list) => SWITCH_VOICES.filter((v) => Array.isArray(list) && list.includes(v));

/** Only AI voices can be switched off: a voiceover or talking clip is the owner's own sound. */
export function hasAiVoice(proj) {
  const mode = proj?.audioMode || "auto";
  if (mode === "tts" || mode === "hybrid") return true;
  return mode === "auto" && proj?.format === "ai-video" && !(proj.media || []).some((m) => m.role === "voiceover");
}

/** Which voice says a line. Videos with one narrator keep everything under "alex". */
function voiceOf(proj, beat, i) {
  if (proj.format !== "ai-video") return "alex";
  const who = proj.lineVoices?.[i]?.speaker || beat.speaker;
  return who === "narrator" ? "announcement" : SWITCH_VOICES.includes(who) ? who : "alex";
}

/** A line the owner recorded themselves in the app is never silenced. */
function isRecorded(proj, i) {
  if (proj.audioMode !== "hybrid" || !(proj.media || []).some((m) => m.role === "line_vo" && Number(m.lineIndex) === i)) return false;
  const mode = proj.lineVoices?.[i]?.mode;
  return mode ? mode === "record" : true;
}

/** The stretches of the voice track to silence, in seconds. Each runs until the next line starts, so no word end is left over. */
export function mutedSpans(proj, plan) {
  const muted = cleanMutedVoices(proj.mutedVoices);
  if (!muted.length || !hasAiVoice(proj)) return [];
  const beats = plan?.beats || [];
  if (!beats.length) return muted.includes("alex") ? [[0, Infinity]] : [];
  const spans = [];
  beats.forEach((b, i) => {
    if (!muted.includes(voiceOf(proj, b, i)) || isRecorded(proj, i)) return;
    const from = i === 0 ? 0 : Number(b.startSec);
    const to = i + 1 < beats.length ? Number(beats[i + 1].startSec) : Infinity;
    const last = spans.at(-1);
    if (last && last[1] === from) last[1] = to;
    else spans.push([from, to]);
  });
  return spans;
}

/** Points the built page at the full voice track, or at a copy with the switched-off voices silent. */
export async function applyVoiceSwitches({ proj, plan, buildDir }) {
  const page = path.join(buildDir, "index.html");
  const html = fs.readFileSync(page, "utf8");
  const spans = mutedSpans(proj, plan);
  const full = path.join(buildDir, "assets", "voice.wav");
  const use = spans.length && fs.existsSync(full) ? "voice-mix.wav" : "voice.wav";
  if (use === "voice-mix.wav") {
    const when = spans.map(([a, b]) => (b === Infinity ? `gte(t,${a})` : `gte(t,${a})*lt(t,${b})`)).join("+");
    // One-millisecond blocks, so the silence starts and ends exactly on the line.
    await runProcess("ffmpeg", ["-y", "-v", "error", "-i", full, "-af", `asetnsamples=n=48,volume=0:enable='${when}'`, "-c:a", "pcm_s16le", path.join(buildDir, "assets", use)], { timeoutMs: 60_000 });
  }
  const next = html.replace(/src="assets\/voice(-mix)?\.wav"/g, `src="assets/${use}"`);
  if (next !== html) fs.writeFileSync(page, next, "utf8");
  return spans;
}
