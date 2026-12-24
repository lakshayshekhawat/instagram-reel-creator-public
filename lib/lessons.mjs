// Mistakes the final check found, kept as short rules so the next brief, script and storyboard avoid them.
import fs from "node:fs";
import path from "node:path";
import { STORAGE_ROOT } from "./paths.mjs";

const FILE = () => path.join(STORAGE_ROOT, "lessons.json");
const MAX_KEPT = 40;
const MAX_SENT = 12;
const str = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function readLessons() {
  try {
    const list = JSON.parse(fs.readFileSync(FILE(), "utf8")).lessons;
    return Array.isArray(list) ? list : [];
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw new Error("The lessons file can't be read, so it was left untouched.");
  }
}

/** Adds what one check found. The same mistake again raises its count instead of adding a second rule. */
export function addLessons({ found, checks, format, postId, title, now = new Date().toISOString() }) {
  const list = readLessons();
  for (const f of (Array.isArray(found) ? found : []).slice(0, 5)) {
    if (!checks.includes(f?.check)) continue;
    const rule = str(f.rule, 200);
    const known = list.find((l) => l.id === Number(f.same)) || list.find((l) => l.rule.toLowerCase() === rule.toLowerCase());
    if (known) {
      if (!known.posts.includes(postId)) known.posts.push(postId);
      if (!known.formats.includes(format)) known.formats.push(format);
      known.lastAt = now;
    } else if (rule) {
      list.push({ id: Math.max(0, ...list.map((l) => l.id)) + 1, check: f.check, rule, formats: [format], posts: [postId], example: str(title, 80), firstAt: now, lastAt: now });
    }
  }
  list.sort((a, b) => b.posts.length - a.posts.length || b.lastAt.localeCompare(a.lastAt));
  fs.mkdirSync(STORAGE_ROOT, { recursive: true });
  fs.writeFileSync(`${FILE()}.tmp`, JSON.stringify({ lessons: list.slice(0, MAX_KEPT) }, null, 2), "utf8");
  fs.renameSync(`${FILE()}.tmp`, FILE());
}

/** The most repeated lessons, as prompt text. Without a format, all formats count. */
export function lessonsText(format = "") {
  let list = [];
  try {
    list = readLessons();
  } catch {
    return "";
  }
  const rules = list.filter((l) => !format || l.formats.includes(format)).slice(0, MAX_SENT);
  return rules.length ? `MISTAKES FOUND IN EARLIER POSTS. Don't repeat them:\n${rules.map((l) => `- ${l.rule}${l.posts.length > 1 ? ` (seen in ${l.posts.length} posts)` : ""}`).join("\n")}` : "";
}
