// The owner's own recording of an approved script: any number of takes, in any order, in one video.
// Finds the best take of every line, cuts the pauses and slips, and joins the rest into one video and one voice track.
import fs from "node:fs";
import path from "node:path";
import { probeMedia, runProcess, transcribeAudioLocal } from "./media.mjs";

const FPS = 30;
const LEAD = 0.1, TAIL = 0.16; // seconds kept before the first and after the last word of a line
const LONG_PAUSE = 0.55; // a longer silence inside a line is cut
const ENOUGH = 0.62; // less alike than this isn't the line
const NEAR = 0.07; // takes this close count as equal, and the later one is used: people repeat a line until it's right

const NUMBERS = { zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10" };
const token = (w) => { const t = String(w).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""); return NUMBERS[t] || t; };
const tokensOf = (text) => String(text).replace(/\[[^\]]*\]/g, " ").split(/\s+/).map(token).filter(Boolean);

/** How many words of a and b are the same, in the same order; and which word of b each word of a is. */
function common(a, b) {
  const L = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const pairs = new Array(a.length).fill(-1);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) pairs[i++] = j++;
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  return { same: L[0][0], pairs };
}

/** The best stretch of the recording for one line, or null. words: [{ text, start, end }] */
export function findTake(line, words) {
  const want = tokensOf(line), heard = words.map((w) => token(w.text));
  if (!want.length) return null;
  let best = null;
  const shortest = Math.max(1, Math.floor(want.length * 0.6)), longest = Math.ceil(want.length * 1.35) + 1;
  for (let from = 0; from < words.length; from++) {
    // A take starts and ends on a word of the line, so a slip before it is left out.
    if (!want.slice(0, 3).includes(heard[from])) continue;
    for (let n = shortest; n <= longest && from + n <= words.length; n++) {
      if (!want.slice(-3).includes(heard[from + n - 1])) continue;
      const part = heard.slice(from, from + n), { same } = common(want, part);
      const score = (2 * same) / (want.length + n);
      if (score < ENOUGH) continue;
      if (!best || score > best.score + NEAR || (score >= best.score - NEAR && from >= best.to) || (from < best.to && score > best.score)) best = { from, to: from + n, score };
    }
  }
  return best;
}

/** When each word of a line is said. said: the words that were heard for it, [{ text, start, end }]. The words on screen stay the script's own. */
export function wordTimes(line, said) {
  const shown = String(line).split(/\s+/).filter(Boolean);
  if (!said.length) return [];
  const { pairs } = common(shown.map(token), said.map((w) => token(w.text)));
  const times = pairs.map((p) => (p < 0 ? null : said[p].start));
  times.forEach((t, w) => {
    if (t !== null) return;
    const next = times.findIndex((x, n) => n > w && x !== null), prev = w ? times[w - 1] : said[0].start;
    times[w] = next < 0 ? Math.min(said.at(-1).end, prev + 0.2) : prev + (times[next] - prev) / (next - w + 1);
  });
  return times.map((t) => Number(t.toFixed(3)));
}

/** "A." and "I" are one word when the script says "AI": letters said one by one are heard as separate words. */
export function joinLetters(words, lines) {
  const known = new Set(lines.flatMap(tokensOf)), out = [];
  for (let i = 0; i < words.length; i++) {
    let n = 1;
    for (let size = 5; size > 1; size--) {
      const run = words.slice(i, i + size).map((w) => token(w.text));
      if (run.length === size && run.every((t) => /^\p{L}$/u.test(t)) && known.has(run.join(""))) { n = size; break; }
    }
    out.push(n > 1 ? { ...words[i], text: words.slice(i, i + n).map((w) => token(w.text)).join(""), end: words[i + n - 1].end } : words[i]);
    i += n - 1;
  }
  return out;
}

/** Which part of the recording is used for each line. missing: lines that were never said clearly enough. */
export function matchTakes(lines, words) {
  const takes = lines.map((line) => findTake(line, words));
  // A first or last word that was heard wrong still belongs to the line when it was said without a pause.
  const used = new Set(takes.flatMap((t) => (t ? Array.from({ length: t.to - t.from }, (_, n) => t.from + n) : [])));
  takes.forEach((t, i) => {
    if (!t) return;
    const want = tokensOf(lines[i]), { pairs } = common(want, words.slice(t.from, t.to).map((w) => token(w.text)));
    const early = pairs.findIndex((p) => p >= 0), late = want.length - 1 - pairs.findLastIndex((p) => p >= 0);
    for (let n = 0; n < early && t.from > 0 && !used.has(t.from - 1) && words[t.from].start - words[t.from - 1].end < 0.3; n++) used.add(--t.from);
    for (let n = 0; n < late && t.to < words.length && !used.has(t.to) && words[t.to].start - words[t.to - 1].end < 0.3; n++) used.add(t.to++);
  });
  return { takes, missing: lines.filter((_, i) => !takes[i]) };
}

/** The pieces to cut out of the recording, on whole frames, and the times of every line and word in the new video. */
export function cutList(lines, words, takes, { until = Infinity } = {}) {
  const frame = (t) => Math.round(t * FPS);
  const pieces = [], beats = [];
  let at = 0; // frames of the new video so far
  lines.forEach((line, i) => {
    const { from, to } = takes[i], said = words.slice(from, to), start = at;
    const newTimes = [];
    let k = 0;
    while (k < said.length) {
      let end = k;
      while (end + 1 < said.length && said[end + 1].start - said[end].end <= LONG_PAUSE) end++;
      // Never reach into a neighbouring word that isn't part of this line.
      const before = words[from + k - 1]?.end ?? 0, after = words[from + end + 1]?.start ?? Infinity;
      const a = frame(Math.max(0, Math.min(said[k].start, Math.max(before, said[k].start - LEAD))));
      const b = Math.max(a + 2, frame(Math.max(said[end].end, Math.min(after, until, said[end].end + (end < said.length - 1 ? TAIL : i < lines.length - 1 ? TAIL + 0.06 : 0.5)))));
      for (let w = k; w <= end; w++) newTimes.push({ text: said[w].text, start: at / FPS + said[w].start - a / FPS, end: at / FPS + said[w].end - a / FPS });
      pieces.push({ from: a, to: b });
      at += b - a;
      k = end + 1;
    }
    const n3 = (n) => Number(n.toFixed(3));
    beats.push({ startSec: n3(start / FPS), endSec: n3(at / FPS), speechStartSec: n3(newTimes[0].start), speechEndSec: n3(newTimes.at(-1).end), words: wordTimes(line, newTimes) });
  });
  return { pieces, beats, totalSec: Number((at / FPS).toFixed(3)) };
}

async function colourTransfer(file) {
  const { stdout } = await runProcess("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer", "-of", "csv=p=0", file], { timeoutMs: 30_000 });
  return stdout.trim().replace(/,/g, "");
}

/** Phone videos can have an uneven frame rate, a rotation flag or HDR colour: one plain 30 fps copy avoids all three. */
async function plainCopy(input, output, log) {
  const hdr = /arib-std-b67|smpte2084/.test(await colourTransfer(input).catch(() => ""));
  const size = "scale='if(gt(iw,ih),-2,min(1080,trunc(iw/2)*2))':'if(gt(iw,ih),min(1080,trunc(ih/2)*2),-2)'";
  const run = (vf) => runProcess("ffmpeg", ["-y", "-v", "error", "-i", input, "-map", "0:v:0", "-map", "0:a:0", "-vf", vf, "-af", "aresample=async=1:first_pts=0", "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-g", "30", "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "1", output], { timeoutMs: 900_000 });
  const plain = `fps=${FPS},${size},format=yuv420p`;
  if (!hdr) return run(plain);
  try {
    await run(`zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=mobius:param=0.7:desat=0,zscale=t=bt709:m=bt709:r=tv,${plain}`);
  } catch {
    log("Your phone's HDR colours couldn't be converted, so they may look a little pale.");
    await run(plain);
  }
}

/** Is this a video with picture and sound? Says what's wrong in words the owner can act on. */
export async function checkRecording(file) {
  const info = await probeMedia(file).catch(() => null);
  if (!info?.hasVideo || !info.duration) throw new Error("This isn't a video I can read. Use an MP4 or MOV file.");
  if (!info.hasAudio) throw new Error("This video has no sound. Use one that was filmed with the microphone on.");
  return info;
}

/** Turns the recording into take/me.mp4, take/voice.wav and take/take.json inside the project. */
export async function prepareTake({ input, dir, lines, language, log = () => {} }) {
  const out = path.join(dir, "take");
  fs.rmSync(out, { recursive: true, force: true }); // what was heard in an earlier recording must not be used again
  fs.mkdirSync(out, { recursive: true });
  const info = await checkRecording(input);
  log("Reading your video...", 4, "Reading your video");
  const plain = path.join(out, "plain.mp4");
  await plainCopy(input, plain, log);
  log("Listening to your takes...", 14, "Listening to your takes");
  const heard = await transcribeAudioLocal(plain, language, Math.max(300_000, info.duration * 4000)); // several takes in one file can be long
  const words = joinLetters(heard.words || [], lines);
  const { takes, missing } = matchTakes(lines, words);
  if (missing.length) throw new Error(`I couldn't hear ${missing.length === 1 ? "this line" : "these lines"} in your video: ${missing.map((l) => `"${l}"`).join(", ")}. Upload a video where every line is said at least once.`);
  const cut = cutList(lines, words, takes, { until: info.duration });
  log("Cutting the pauses and keeping the best take of each line...", 22, "Cutting your video");
  const s = (f) => (f / FPS).toFixed(5);
  const parts = cut.pieces.map((p, i) => {
    const len = (p.to - p.from) / FPS;
    return `[0:v]trim=start_frame=${p.from}:end_frame=${p.to},setpts=PTS-STARTPTS[v${i}];[0:a]atrim=${s(p.from)}:${s(p.to)},asetpts=PTS-STARTPTS,apad=whole_dur=${len.toFixed(5)},afade=t=in:d=0.012,afade=t=out:st=${Math.max(0, len - 0.02).toFixed(5)}:d=0.02[a${i}]`;
  });
  const graph = `${parts.join(";\n")};\n${cut.pieces.map((_, i) => `[v${i}][a${i}]`).join("")}concat=n=${cut.pieces.length}:v=1:a=1[v][a0x];[a0x]highpass=f=80,acompressor=threshold=-20dB:ratio=2.5:attack=6:release=120,loudnorm=I=-16:TP=-1.5:LRA=9,aresample=48000[a]`;
  const graphFile = path.join(out, "cut.txt");
  fs.writeFileSync(graphFile, graph, "utf8");
  await runProcess("ffmpeg", ["-y", "-v", "error", "-i", plain, "-/filter_complex", graphFile, "-map", "[v]", "-r", String(FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-g", "15", "-pix_fmt", "yuv420p", path.join(out, "me.mp4"), "-map", "[a]", "-ac", "2", "-c:a", "pcm_s16le", path.join(out, "voice.wav")], { timeoutMs: 900_000 });
  fs.rmSync(plain, { force: true });
  fs.rmSync(graphFile, { force: true });
  fs.rmSync(path.join(out, "plain_16k.wav"), { force: true });
  const take = { beats: cut.beats, totalSec: cut.totalSec, recordedSec: Number(info.duration.toFixed(1)), heard: heard.text };
  fs.writeFileSync(path.join(out, "take.json"), JSON.stringify(take, null, 2), "utf8");
  return take;
}

export function readTake(dir) {
  try {
    const take = JSON.parse(fs.readFileSync(path.join(dir, "take", "take.json"), "utf8"));
    return ["me.mp4", "voice.wav"].every((f) => fs.existsSync(path.join(dir, "take", f))) ? take : null;
  } catch {
    return null;
  }
}
