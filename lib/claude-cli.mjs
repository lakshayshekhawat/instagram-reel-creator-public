// Runs the Claude Code app installed on this PC in the background (no API key: it uses the owner's Claude sign-in).
// Claude only answers text here: it gets no tools, except web search when a script needs current trends.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const CLAUDE_MODELS = ["sonnet", "opus", "haiku"];
const TIMEOUT_MS = 240_000;
const SEARCH_TIMEOUT_MS = 360_000;
const OPUS_TIMEOUT_MS = 480_000; // it thinks longer, and arranges a whole reel in one answer
const RETRY_WAIT_MS = 4000;
// After a usage-limit answer, don't keep asking for a while.
const LIMIT_COOLDOWN_MS = 15 * 60 * 1000;
let limitedUntil = 0;

/** Plain errors with a kind the app can act on: missing | signed-out | limit | timeout | busy | bad-answer | failed */
export class ClaudeError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

export function findClaudeExe(env = process.env) {
  const names = process.platform === "win32" ? ["claude.exe"] : ["claude"];
  const dirs = [path.join(os.homedir(), ".local", "bin"), ...String(env.PATH || env.Path || "").split(path.delimiter)];
  for (const dir of dirs) {
    if (!dir) continue;
    for (const name of names) {
      const full = path.join(dir, name);
      try {
        if (fs.statSync(full).isFile()) return full;
      } catch {
        // keep looking
      }
    }
  }
  return "";
}

/** Drops API keys (so the owner's plan is used, never a paid key) and anything inherited from another Claude session. */
export function cleanClaudeEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    if (/^(ANTHROPIC_|CLAUDE_CODE_|CLAUDECODE$|CLAUDE_AGENT|CLAUDE_EFFORT)/i.test(k)) continue;
    out[k] = v;
  }
  return out;
}

export function classifyClaudeFailure(text) {
  const t = String(text || "");
  if (/not logged in|please run \/login|invalid api key|authentication|oauth|sign(ed)? ?in|401/i.test(t)) {
    return new ClaudeError("signed-out", "Claude is signed out on this PC. Open a terminal, type claude, and sign in again.");
  }
  if (/usage limit|limit reached|hit your .*limit|rate.?limit|429|quota/i.test(t)) {
    return new ClaudeError("limit", "Your Claude plan's usage limit is reached. It resets on its own.");
  }
  if (/overloaded|529|503|500|connection|network|ECONN|ENOTFOUND/i.test(t)) {
    return new ClaudeError("busy", "Claude is busy or unreachable right now.");
  }
  return new ClaudeError("failed", `Claude could not answer: ${t.replace(/\s+/g, " ").slice(0, 200) || "no details"}`);
}

export function parseJsonText(text) {
  const cleaned = String(text || "").replace(/^\s*```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        // fall through
      }
    }
    throw new ClaudeError("bad-answer", "Claude did not return the expected format.");
  }
}

/** Reads the CLI's stream-json output and returns the final answer text, or throws a ClaudeError. */
export function readClaudeOutput(stdout, stderr = "") {
  let result = null;
  for (const line of String(stdout || "").split(/\r?\n/)) {
    if (!line.trim().startsWith("{")) continue;
    try {
      const msg = JSON.parse(line);
      if (msg.type === "result") result = msg;
    } catch {
      // partial line
    }
  }
  if (!result) throw classifyClaudeFailure(stderr || stdout);
  if (result.is_error || (result.subtype && result.subtype !== "success")) {
    throw classifyClaudeFailure(`${result.result || ""} ${(result.errors || []).join(" ")} ${stderr}`);
  }
  if (!String(result.result || "").trim()) throw new ClaudeError("bad-answer", "Claude returned an empty answer.");
  return { text: result.result, models: Object.keys(result.modelUsage || {}) };
}

function runOnce({ exe, content, model, webSearch, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "reel-claude-"));
    const args = [
      "-p",
      "--model", model,
      "--safe-mode",
      "--strict-mcp-config",
      "--no-session-persistence",
      "--input-format", "stream-json",
      "--output-format", "stream-json",
      "--verbose",
      "--tools", webSearch ? "WebSearch" : "",
      ...(webSearch ? ["--allowedTools", "WebSearch"] : []),
    ];
    const child = spawn(exe, args, { cwd, env: cleanClaudeEnv(), shell: false, windowsHide: true });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { fs.rmSync(cwd, { recursive: true, force: true }); } catch {}
      fn(value);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(reject, new ClaudeError("timeout", `Claude took longer than ${Math.round(timeoutMs / 1000)} seconds.`));
    }, timeoutMs);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (c) => { stdout += c; });
    child.stderr.on("data", (c) => { stderr += c; });
    child.on("error", (err) => finish(reject, new ClaudeError("failed", `Claude could not start: ${err.message}`)));
    child.on("close", () => {
      try {
        finish(resolve, readClaudeOutput(stdout, stderr));
      } catch (err) {
        finish(reject, err);
      }
    });
    child.stdin.on("error", () => {}); // the close handler reports the real problem
    child.stdin.end(`${JSON.stringify({ type: "user", message: { role: "user", content } })}\n`, "utf8");
  });
}

// The real model behind each short name, as Claude last reported it ("sonnet" always means the newest Sonnet).
const realNames = { sonnet: "claude-sonnet-5-6", opus: "claude-opus-5-6", haiku: "claude-haiku-5-5" };
export const claudeModelName = (alias) => realNames[alias] || alias;

/** content: Claude message blocks ({type:"text"} / {type:"image"}). Returns { model, data }. */
export async function generateJsonWithClaude({ content, model = "sonnet", webSearch = false, exe = findClaudeExe(), run = runOnce, retryWaitMs = RETRY_WAIT_MS }) {
  if (!exe) throw new ClaudeError("missing", "Claude isn't installed on this PC.");
  if (Date.now() < limitedUntil) throw new ClaudeError("limit", "Your Claude plan's usage limit was reached a few minutes ago.");
  const picked = CLAUDE_MODELS.includes(model) ? model : "sonnet";
  const blocks = [...content, { type: "text", text: "Reply with the JSON object only: no introduction, no code fence, no comments." }];
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const out = await run({ exe, content: blocks, model: picked, webSearch, timeoutMs: picked === "opus" ? OPUS_TIMEOUT_MS : webSearch ? SEARCH_TIMEOUT_MS : TIMEOUT_MS });
      const data = parseJsonText(out.text);
      const real = (out.models || []).find((m) => m.includes(picked));
      if (real) realNames[picked] = real;
      return { model: real || picked, data };
    } catch (err) {
      lastErr = err;
      if (err.kind === "limit") limitedUntil = Date.now() + LIMIT_COOLDOWN_MS;
      if (!["busy", "bad-answer"].includes(err.kind)) throw err;
      if (attempt === 0) await new Promise((r) => setTimeout(r, retryWaitMs));
    }
  }
  throw lastErr;
}

let statusCache = { at: 0, value: null };
/** Installed and signed in? Asks the CLI (no usage spent); cached for a minute. Never returns the account's email. */
export function claudeStatus({ fresh = false } = {}) {
  if (!fresh && statusCache.value && Date.now() - statusCache.at < 60_000) return statusCache.value;
  const exe = findClaudeExe();
  let value = { installed: Boolean(exe), signedIn: false, expiresAt: "" };
  if (exe) {
    const res = spawnSync(exe, ["auth", "status"], { env: cleanClaudeEnv(), encoding: "utf8", timeout: 15_000, windowsHide: true });
    try {
      const info = JSON.parse(res.stdout);
      value = { installed: true, signedIn: info.loggedIn === true && info.authMethod === "claude.ai", expiresAt: String(info.loginExpiresAt || "") };
    } catch {
      // unknown output: treat as signed out
    }
  }
  statusCache = { at: Date.now(), value };
  return value;
}
