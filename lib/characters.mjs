// Funny character pictures for a scene: the owner drops them into storage/characters, named after what they show ("Rachel excited.jpg").
// The app never fetches one itself: free photo sites don't have them, and choosing whose picture goes in a post is the owner's decision.
// Cut out once on this PC and kept; one that can't be cut out is shown as a small printed photo. The pictures are never changed otherwise.
import fs from "node:fs";
import path from "node:path";
import { ensureCutouts } from "./cutouts.mjs";
import { probeMedia, runProcess } from "./media.mjs";
import { sanitizeSlug, STORAGE_ROOT } from "./paths.mjs";

export const CHARACTERS_DIR = path.join(STORAGE_ROOT, "characters");
const PREFIX = /^character[\s:]+/i;
export const isCharacter = (name) => PREFIX.test(String(name || ""));
const plain = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 -]/g, " ").replace(/[\s_-]+/g, " ").trim().slice(0, 50);
/** "Character: Rachel Excited!" → "character rachel excited" */
export const characterName = (name) => { const n = plain(String(name || "").replace(PREFIX, "")); return n ? `character ${n}` : ""; };

export function listCharacters(dir = CHARACTERS_DIR) {
  try {
    return fs.readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).map((f) => ({ name: plain(path.parse(f).name.replace(/_/g, " ")), file: path.join(dir, f) })).filter((c) => c.name);
  } catch { return []; }
}

/** What whoever arranges the scenes may use. */
export function charactersText(dir = CHARACTERS_DIR) {
  const all = listCharacters(dir).slice(0, 60);
  return all.length
    ? `CHARACTER PICTURES the owner added, ready to use as cutouts: ${all.map((c) => `"character: ${c.name}"`).join(", ")}. Use one as an item { "kind": "object", "object": "character: <name exactly as listed>" } when it makes the line funnier or more relatable, above all when the words name that character or show, with the show's name on a label beside it. They are people, usually taller than wide: w 34 to 50, y 55 to 62, not on the host. At most two in a post, never in the first scene, and none when none fits. If the owner asks for a character that isn't listed, say in notDone which picture to put in the characters folder.`
    : "CHARACTER PICTURES: none have been added yet, so show a show or film by its name and a look-alike thing. If the owner asks for a character, say in notDone that they can put a picture of it in the characters folder.";
}

async function printed(input, output) {
  await runProcess("ffmpeg", ["-y", "-v", "error", "-i", input, "-frames:v", "1", "-vf", "scale=800:-2,pad=iw+48:ih+48:24:24:color=0xFFFDF8", output], { timeoutMs: 30_000 });
  const { width, height } = await probeMedia(output);
  return { width, height };
}

/** The cutout for one name, or null when there is no such picture: { file, width, height } */
export async function ensureCharacter(name, { dir = CHARACTERS_DIR, log = () => {}, cutouts = ensureCutouts, print = printed } = {}) {
  const wanted = characterName(name).replace(PREFIX, ""), found = listCharacters(dir).find((c) => c.name === wanted);
  if (!found) return null;
  const ready = path.join(dir, "ready"), id = `${sanitizeSlug(found.name, "character")}-${Math.round(fs.statSync(found.file).mtimeMs).toString(36)}`; // a replaced picture is cut again
  fs.mkdirSync(ready, { recursive: true });
  try {
    const cut = (await cutouts({ dir: ready }, [{ id, isImage: true, path: found.file }], { log })).get(id);
    if (cut) return { file: cut.file, width: cut.width, height: cut.height };
  } catch (err) { log(`${found.name} couldn't be cut out: ${String(err.message).slice(0, 120)}`); }
  const file = path.join(ready, `${id}-photo.png`);
  log(`${found.name} is shown as a small photo, because it couldn't be cut out cleanly.`);
  return { file, ...(await print(found.file, file)) };
}
