// Claude reads pictures, not video files: clips are turned into a few small stills in time order.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runProcess } from "./media.mjs";

export function stillTimes(durationSec, count) {
  const d = Math.max(0, Number(durationSec) || 0);
  if (d < 0.6) return [0];
  const n = Math.max(1, Math.min(count, Math.ceil(d / 0.5)));
  return Array.from({ length: n }, (_, i) => Number((((i + 0.5) * d) / n).toFixed(2)));
}

export async function claudeImageBlocks(filePath, { isImage, durationSec = 0, count = 6 }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reel-stills-"));
  try {
    const blocks = [];
    for (const t of isImage ? [null] : stillTimes(durationSec, count)) {
      const out = path.join(dir, `s-${blocks.length}.jpg`);
      const seek = t === null ? [] : ["-ss", String(t)];
      await runProcess("ffmpeg", ["-y", "-v", "error", ...seek, "-i", filePath, "-frames:v", "1", "-vf", "scale='min(640,iw)':-2", "-q:v", "5", out], { timeoutMs: 60_000 });
      if (!fs.existsSync(out)) continue;
      if (t !== null) blocks.push({ type: "text", text: `still at ${t}s:` });
      blocks.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: fs.readFileSync(out).toString("base64") } });
    }
    return blocks;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}
