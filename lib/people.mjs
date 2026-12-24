// People whose bobblehead is kept for good, so it is the same in every reel whatever photos or script it has. Private: storage/people/<id>/.
import fs from "node:fs";
import path from "node:path";
import { sanitizeSlug, STORAGE_ROOT } from "./paths.mjs";

export const PEOPLE_DIR = path.join(STORAGE_ROOT, "people");

/** person.json: { name, width, height, skin } beside head.png. Null when either is missing. */
export function getPerson(id) {
  const slug = id ? sanitizeSlug(String(id), "") : "";
  if (!slug || slug !== id) return null;
  try {
    const headFile = path.join(PEOPLE_DIR, slug, "head.png"), info = JSON.parse(fs.readFileSync(path.join(PEOPLE_DIR, slug, "person.json"), "utf8"));
    return fs.existsSync(headFile) && info.width > 0 && info.height > 0 ? { id: slug, name: String(info.name || slug), headFile, head: { width: info.width, height: info.height, skin: info.skin } } : null;
  } catch { return null; }
}

export function listPeople() {
  if (!fs.existsSync(PEOPLE_DIR)) return [];
  return fs.readdirSync(PEOPLE_DIR).map(getPerson).filter(Boolean).map(({ id, name }) => ({ id, name }));
}
