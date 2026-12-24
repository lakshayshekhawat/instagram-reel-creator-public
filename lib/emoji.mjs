// Sticker pictures: iPhone emojis, on the owner's order (24 Dec 2026: "always use iphone emojis"). The artwork is Apple's and has no free licence; the owner was told.
// Google's Noto pictures are only used for the rides (lib/ride-art). Each sticker one is downloaded once, then kept on this PC. Only the emoji's own code is sent.
import fs from "node:fs";
import path from "node:path";
import { STORAGE_ROOT } from "./paths.mjs";

const BASE = "https://raw.githubusercontent.com/iamcal/emoji-data/master/img-apple-160";
export const EMOJI_DIR = path.join(STORAGE_ROOT, "emoji-iphone");
/** CC BY 4.0 asks for this wherever the ride pictures are used. */
export const EMOJI_CREDIT = "3D art: Noto Emoji by Google (CC BY 4.0), edited";

const codes = (s) => [...String(s)].map((c) => c.codePointAt(0).toString(16).padStart(4, "0"));
/** The file name. The set writes some emoji with the "picture" mark (fe0f) and some without, so both are tried. */
export const emojiCode = (s) => codes(s).filter((c) => c !== "fe0f").join("-");
const names = (s) => [...new Set([codes(s).join("-"), emojiCode(s), `${emojiCode(s)}-fe0f`])];
const isPng = (buf) => buf.length > 500 && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

async function download(code, fetchFn) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 400 * 3 ** (attempt - 1)));
    try {
      const res = await fetchFn(`${BASE}/${code}.png`, { signal: AbortSignal.timeout(8000) });
      if (res.status === 404) return null; // not in the set: asking again won't help
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (isPng(buf)) return buf;
    } catch { /* offline or slow: try again */ }
  }
  return null;
}

/** Emoji -> picture file. One that can't be had is left out of the map. */
export async function ensureEmoji(list, { dir = EMOJI_DIR, fetchFn = fetch } = {}) {
  const out = new Map();
  fs.mkdirSync(dir, { recursive: true });
  const todo = [...new Set(list)];
  const next = async () => {
    for (let s = todo.shift(); s; s = todo.shift()) {
      const code = emojiCode(s), file = path.join(dir, `${code}.png`);
      if (!fs.existsSync(file)) {
        let buf = null;
        for (const name of names(s)) if ((buf = await download(name, fetchFn))) break;
        if (!buf) continue;
        fs.writeFileSync(`${file}.part`, buf);
        fs.renameSync(`${file}.part`, file);
      }
      out.set(s, file);
    }
  };
  await Promise.all(Array.from({ length: 4 }, next));
  return out;
}

/** Puts the credit in a caption the app wrote, above the hashtags. The owner's own words are never changed: null. */
export function creditedCaption(project, credit = EMOJI_CREDIT) {
  const text = String(project?.postCaption || "");
  if (text.includes(credit) || !text.trim() || text !== project?.lastAutoCaption) return null;
  const at = text.search(/\n\n#/);
  return at < 0 ? `${text.trimEnd()}\n\n${credit}` : `${text.slice(0, at)}\n\n${credit}${text.slice(at)}`;
}
