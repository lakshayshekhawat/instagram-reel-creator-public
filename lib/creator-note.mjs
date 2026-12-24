// The owner's note (NOTE-FOR-CREATOR.md): each weekly research adds a few reel style ideas. It only ever adds; the owner's words are never changed.
import fs from "node:fs";
import path from "node:path";
import { STORAGE_ROOT, STUDIO_ROOT } from "./paths.mjs";

const MARK = "<!-- new ideas go under this line -->";
// A test or a copy with its own storage must never write in the real note.
export const notePath = () => path.join(process.env.REEL_STUDIO_STORAGE ? STORAGE_ROOT : STUDIO_ROOT, "NOTE-FOR-CREATOR.md");
const plain = (s) => String(s).replace(/[<>[\]`|]/g, "").trim();
const same = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Adds this week's ideas, newest week first, and leaves out any the note already has. Returns how many were added. */
export function addIdeas(ideas, day) {
  const file = notePath(), note = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "# Note for Alex\n\n## New ideas, week by week\n";
  const had = same(note), fresh = ideas.filter((i) => plain(i.idea) && !had.includes(same(plain(i.idea))));
  if (!fresh.length) return 0;
  const week = `### Week of ${day}\n\n${fresh.map((i) => `- [ ] ${plain(i.idea)}${i.why ? ` Why: ${plain(i.why)}` : ""} (<${i.url}>)`).join("\n")}\n`;
  // If the owner removed the marker, the ideas go at the end.
  const next = note.includes(MARK) ? note.replace(MARK, () => `${MARK}\n\n${week}`) : `${note.trimEnd()}\n\n${week}`;
  fs.writeFileSync(`${file}.tmp`, next, "utf8");
  fs.renameSync(`${file}.tmp`, file);
  return fresh.length;
}
