// Mixes the small effects of a "Real places" reel into one track. Each file is already at its own quiet level.
import path from "node:path";
import { runProcess } from "./media.mjs";
import { REAL_ART_DIR } from "./real-art.mjs";

export async function mixSounds(sounds, totalSec, out) {
  const names = [...new Set(sounds.map((s) => s.name))];
  const parts = [], labels = [];
  names.forEach((name, n) => {
    const hits = sounds.filter((s) => s.name === name), split = hits.map((_, k) => `[s${n}_${k}]`);
    parts.push(`[${n + 1}:a]aresample=48000,aformat=channel_layouts=mono,asplit=${hits.length}${split.join("")}`);
    hits.forEach((h, k) => { parts.push(`${split[k]}adelay=${Math.round(h.at * 1000)}[d${n}_${k}]`); labels.push(`[d${n}_${k}]`); });
  });
  parts.push(`[0:a]${labels.join("")}amix=inputs=${labels.length + 1}:normalize=0:duration=first,alimiter=limit=0.8[out]`);
  await runProcess("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-t", String(totalSec), "-i", "anullsrc=r=48000:cl=mono",
    ...names.flatMap((n) => ["-i", path.join(REAL_ART_DIR, "sounds", `${n}.mp3`)]), "-filter_complex", parts.join(";"), "-map", "[out]", "-t", String(totalSec), out], { timeoutMs: 120_000 });
}
