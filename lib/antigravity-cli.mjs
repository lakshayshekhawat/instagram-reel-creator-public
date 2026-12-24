// Gemini through the Antigravity app installed on this PC (agy.exe, the owner's own Google sign-in), for when the free API limit is used up.
// It gets the task and its pictures as files in an empty folder, and only answers. It may read there, but change nothing and run nothing.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** The pick that always uses it: { ai: "gemini", model: ANTIGRAVITY }. */
export const ANTIGRAVITY = "gemini-antigravity";
const TIMEOUT_MS = 420_000;
const LIMIT_REST_MS = 15 * 60 * 1000; // after a used-up plan, don't keep asking
let limitedUntil = 0;

export class AntigravityError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

export function findAntigravityExe(env = process.env) {
  if (env.REEL_STUDIO_ANTIGRAVITY === "0") return "";
  const name = process.platform === "win32" ? "agy.exe" : "agy";
  const dirs = [path.join(env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "agy", "bin"), ...String(env.PATH || env.Path || "").split(path.delimiter)];
  return dirs.filter(Boolean).map((d) => path.join(d, name)).find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || "";
}

/** Its own sign-in is used, never an API key from this PC. */
const cleanEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => !/^(GEMINI_|GOOGLE_API|GOOGLE_GENAI)/i.test(k)));

/** Writes the request down as files. Long requests don't fit on a command line. */
export function writeTask(dir, parts, { webSearch = false } = {}) {
  let n = 0;
  const lines = parts.map((p) => {
    if (p.text !== undefined) return p.text;
    const img = p.inline_data;
    if (!img || !/^image\//.test(img.mime_type || "")) throw new AntigravityError("unsupported", "Antigravity can't open an uploaded clip.");
    const file = `picture-${++n}.${/png/.test(img.mime_type) ? "png" : /webp/.test(img.mime_type) ? "webp" : "jpg"}`;
    fs.writeFileSync(path.join(dir, file), Buffer.from(img.data, "base64"));
    return `[Picture: open the file ${file} in this folder and look at it]`;
  });
  lines.push(webSearch ? "You may search the web a few times for current facts." : "Do not search the web.", "Reply with the JSON object only: no introduction, no code fence, no comments.");
  fs.writeFileSync(path.join(dir, "request.md"), lines.join("\n\n"), "utf8");
  return n;
}

const ask = (pictures) => `Your whole task is in request.md in the current folder. Read all of it, to its last line${pictures ? `, look at every one of the ${pictures} picture files it names` : ""}, then do exactly what it says. Reply only with the JSON it asks for. Do not create or change files, and do not run commands.`;

export function readAntigravity(stdout, stderr = "") {
  let out = null;
  for (const line of String(stdout || "").split(/\r?\n/)) if (line.trim().startsWith("{")) try { const j = JSON.parse(line); if (j.status) out = j; } catch { /* not the answer */ }
  if (!out || out.status !== "SUCCESS") {
    const why = String(out?.error || stderr || stdout || "").replace(/[^\s@]+@[^\s@]+/g, "").replace(/\s+/g, " ").slice(0, 200);
    if (/quota|limit|exhausted|429/i.test(why)) throw new AntigravityError("limit", "Antigravity's Gemini limit is used up too. It resets on its own (run \"agy usage\" to see when).");
    if (/sign|log ?in|auth|credential/i.test(why)) throw new AntigravityError("signed-out", "Antigravity is signed out on this PC. Open a terminal and run: agy login");
    throw new AntigravityError("failed", `Antigravity could not answer: ${why || "no details"}`);
  }
  const text = String(out.response || "").replace(/^\s*```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim(), from = text.indexOf("{"), to = text.lastIndexOf("}");
  try { return JSON.parse(text.slice(from, to + 1)); } catch { throw new AntigravityError("bad-answer", "Antigravity did not return the expected format."); }
}

// What its browser may do, for one request only: open pages of this one photo site and read them. No clicking, typing, downloads or commands.
const PHOTO_SITE = "pexels.com";
const BROWSER_ONLY = ["execute_url(pexels.com)", "execute_url(www.pexels.com)", ...["migrated-settings_playwright", "playwright"].flatMap((s) => ["navigate", "snapshot", "wait_for", "close"].map((t) => `mcp(${s}/browser_${t})`))];

/** Up to eight stock photos of something, found by Antigravity's browser. They are free to use, people too. */
export async function photosInBrowser(name, { exe = findAntigravityExe(), run = runAntigravity, timeoutMs = 150_000 } = {}) {
  if (!exe) throw new AntigravityError("missing", "Antigravity isn't installed on this PC.");
  const clean = String(name).toLowerCase().replace(/[^a-z0-9 -]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!clean) return [];
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "reel-agy-"));
  try {
    const { stdout, stderr } = await run({ exe, cwd, timeoutMs, allow: BROWSER_ONLY, prompt: `Use the playwright browser tools browser_navigate and browser_snapshot to open https://www.${PHOTO_SITE}/search/${encodeURIComponent(clean)}/ and read the photo results. Reply only with JSON: {"photos": [{"page": "https://www.${PHOTO_SITE}/photo/...", "alt": "..."}]}, the first 8 photos you really saw on the page. Then close the browser. Do not sign in, download or change anything. If the page is blocked, reply {"photos": []}.` });
    const seen = new Set();
    return (readAntigravity(stdout, stderr).photos || []).flatMap((p) => {
      const id = /^https:\/\/www\.pexels\.com\/photo\/(?:[^/?#]*-)?(\d{3,12})\/?$/.exec(String(p?.page || ""))?.[1];
      if (!id || seen.has(id)) return [];
      seen.add(id);
      return [{ title: String(p.alt || name).slice(0, 160), page: `https://www.pexels.com/photo/${id}/`, url: `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1400`, licence: "Pexels", quick: true }];
    }).slice(0, 8);
  } finally { try { fs.rmSync(cwd, { recursive: true, force: true }); } catch { /* cleared later */ } }
}

export function runAntigravity({ exe, cwd, prompt, timeoutMs, allow = [] }) {
  return new Promise((resolve, reject) => {
    const args = ["--output-format", "json", "--sandbox", "--disable-slash-commands", "--settings", JSON.stringify({ allowNonWorkspaceAccess: false, ...(allow.length ? { permissions: { allow } } : {}) }), `--print=${prompt}`];
    const child = spawn(exe, args, { cwd, env: cleanEnv(), shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "", late = false;
    const timer = setTimeout(() => { late = true; child.kill("SIGKILL"); }, timeoutMs);
    child.stdout.setEncoding("utf8").on("data", (c) => { stdout += c; });
    child.stderr.setEncoding("utf8").on("data", (c) => { stderr += c; });
    child.on("error", (err) => { clearTimeout(timer); reject(new AntigravityError("failed", `Antigravity could not start: ${err.message}`)); });
    child.on("close", () => { clearTimeout(timer); if (late) reject(new AntigravityError("timeout", `Antigravity took longer than ${Math.round(timeoutMs / 1000)} seconds.`)); else resolve({ stdout, stderr }); });
  });
}

/** parts: as sent to Gemini ({text} / {inline_data}). Returns { model, data }. Two tries, the second only for an answer that isn't JSON. */
export async function generateJsonWithAntigravity({ parts, webSearch = false, exe = findAntigravityExe(), run = runAntigravity, timeoutMs = TIMEOUT_MS }) {
  if (!exe) throw new AntigravityError("missing", "Antigravity isn't installed on this PC.");
  if (Date.now() < limitedUntil) throw new AntigravityError("limit", "Antigravity's Gemini limit was reached a few minutes ago.");
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "reel-agy-"));
  try {
    const prompt = ask(writeTask(cwd, parts, { webSearch }));
    for (let attempt = 0; ; attempt++) {
      try {
        const { stdout, stderr } = await run({ exe, cwd, prompt, timeoutMs });
        return { model: ANTIGRAVITY, data: readAntigravity(stdout, stderr) };
      } catch (err) {
        if (err.kind === "limit") limitedUntil = Date.now() + LIMIT_REST_MS;
        if (err.kind !== "bad-answer" || attempt) throw err;
      }
    }
  } finally { try { fs.rmSync(cwd, { recursive: true, force: true }); } catch { /* still open: Windows clears it later */ } }
}
