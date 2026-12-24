// The final check: looks at the finished post the way a viewer would, before the owner does.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runWithAi } from "./ai-router.mjs";
import { generateJsonWithAi } from "./gemini.mjs";
import { briefOptions, guideRules } from "./guides.mjs";
import { addLessons, readLessons } from "./lessons.mjs";
import { probeMedia, runProcess } from "./media.mjs";
import { getPage } from "./pages.mjs";
import { getProject, saveProjectMeta } from "./projects.mjs";

/** What every post must do. The order is the order shown to the owner. */
export const CHECKS = {
  hook: "Hook: a stranger understands the topic in the first 2 seconds and has a reason to stay",
  personal: "Personal touch: the creator, their character or a truth the viewer recognises in themselves",
  value: "Value: one useful thing to learn, use or laugh at, delivered before the last 3 seconds",
  ask: "Call to action: a clear ask at the end to save, send or follow. Also asking to comment one word for one named thing is fine, together with save or share: the owner sends it. Fail it only if there is no ask, it is confusing, or the word differs between the post and its caption",
  text: "Spelling and text: every word on screen is spelled right, readable, not cut off or covered",
  match: "Picture and voice: what is shown fits the line being spoken, nothing appears before it is said (except the opening headline, which should show the topic from the first frame), no missing or broken parts",
  facts: "Truth: no made-up result, number or claim about the creator",
};

/** Which build a check belongs to: a rebuilt post needs a new one. Exporting is the same build, so the draft counts first. */
export const reviewKey = (p) => p.draftUrl || p.finalUrl || p.outputSlides?.[0]?.url || "";
export const currentReview = (p) => (p?.review && p.review.of === reviewKey(p) ? p.review : null);

const str = (v, max) => String(v ?? "").trim().slice(0, max);

/** Keeps only what the app shows. Returns null when the answer isn't a real review. */
export function cleanReview(raw) {
  if (!raw || typeof raw !== "object" || !raw.checks) return null;
  const checks = {};
  for (const key of Object.keys(CHECKS)) {
    if (typeof raw.checks[key]?.ok !== "boolean") return null;
    checks[key] = { ok: raw.checks[key].ok, note: str(raw.checks[key].note, 240) };
  }
  const score = Math.round(Number(raw.score));
  return {
    checks,
    score: score >= 1 && score <= 10 ? score : null,
    why: str(raw.why, 300),
    fixes: (Array.isArray(raw.fixes) ? raw.fixes : []).map((f) => str(f, 240)).filter(Boolean).slice(0, 5),
  };
}

/** Pictures of the post in order: slides as they are, or sheets of video frames. */
async function lookAt(project, dir) {
  if (["carousel", "photo-post"].includes(project.format)) {
    const files = [];
    for (const [i, s] of (project.outputSlides || []).entries()) {
      const src = path.join(project.dir, decodeURIComponent(String(s.url).split("?")[0]).replace(`/media/projects/${project.id}/`, ""));
      const out = path.join(dir, `slide-${i}.jpg`);
      await runProcess("ffmpeg", ["-y", "-v", "error", "-i", src, "-vf", "scale=720:-2", "-q:v", "4", out], { timeoutMs: 30_000 });
      files.push({ file: out, label: `Slide ${i + 1}` });
    }
    return files;
  }
  const url = project.finalUrl || project.draftUrl;
  const video = path.join(project.dir, "renders", path.basename(String(url).split("?")[0]));
  const { duration } = await probeMedia(video);
  // Full sheets only: an empty square on the last one was once taken for a black frame in the video.
  const count = 8 * Math.min(3, Math.max(1, Math.ceil(duration / 1.4 / 8)));
  const step = duration / count;
  // Eight frames to a sheet keeps the on-screen words big enough to read.
  await runProcess("ffmpeg", ["-y", "-v", "error", "-i", video, "-vf", `fps=1/${step.toFixed(4)}:start_time=0:round=down,scale=420:-2,tile=4x2:padding=8:color=white`, "-q:v", "4", path.join(dir, "sheet-%d.jpg")], { timeoutMs: 120_000 });
  const files = [];
  for (let n = 1; fs.existsSync(path.join(dir, `sheet-${n}.jpg`)); n++) {
    const times = Array.from({ length: 8 }, (_, i) => ((n - 1) * 8 + i + 0.5) * step).filter((t) => t < duration).map((t) => `${t.toFixed(1)}s`);
    files.push({ file: path.join(dir, `sheet-${n}.jpg`), label: `Video frames, left to right then down (a plain empty square only means there was no frame to show), at about: ${times.join(", ")}` });
  }
  return files;
}

export function buildReviewPrompt(project, page) {
  const beats = (project.plan?.beats || []).filter((b) => b.spokenLine && !b.silent);
  const spoken = beats.length ? beats.map((b) => `${Number(b.speechStartSec ?? b.startSec).toFixed(1)}s to ${Number(b.speechEndSec ?? b.endSec).toFixed(1)}s, ${b.speaker || "narrator"}: ${b.spokenLine}`).join("\n") : project.storyPrompt || "";
  return `You are the last person to check an Instagram ${project.format} for @${page?.handle || page?.name || "the page"} before its owner sees it. The pictures below are the finished post. Judge what is really there, not what was intended. Be strict: a problem you miss gets published.

TRUE FACTS ABOUT THE CREATOR (jokes and skits between the characters are fine; claims are not):
${page?.facts || "(none given)"}
WORDS SPOKEN OR WRITTEN IN THE POST:
${spoken}
POST CAPTION:
${project.postCaption || "(none)"}
THE OWNER'S RULES:
${guideRules("virality")}

Check each of these:
${Object.entries(CHECKS).map(([k, v]) => `- ${k}: ${v}`).join("\n")}

The frames are samples, so text caught half-way through an animation is not a fault. For each failed check, also write a lesson for future posts: a general rule, not about this post's topic. If one of these known lessons already covers it, give its number in "same" instead of a new rule:
${readLessons().slice(0, 20).map((l) => `${l.id}. [${l.check}] ${l.rule}`).join("\n") || "(none yet)"}
Fixes must be possible with what can be drawn in this format: ${briefOptions(project.format, project.paperTheme) || "text and the clips given"}

Never promise that a post will go viral: score how likely a stranger is to stop, stay and send it, compared with good posts in this niche (5 is average).

Return ONLY valid JSON:
{ "checks": { ${Object.keys(CHECKS).map((k) => `"${k}": { "ok": true, "note": "one short plain sentence, with the time or slide if something is wrong" }`).join(", ")} },
  "score": 6, "why": "one sentence on the score", "fixes": ["the most useful changes first, at most 5, each one concrete; empty if none"],
  "lessons": [{ "check": "one of the check names above that failed", "same": 0, "rule": "one plain sentence; empty when same is used" }] }`;
}

/** The check as the last step of making a post. It advises: if it can't run, the finished post still stands. */
export async function checkFinished({ projectId, config, log, review = reviewPost }) {
  try {
    log("Checking the finished post...", 97, "Final check");
    await review({ projectId, config, log: (m) => log(m) });
  } catch (err) {
    log(`The final check didn't run: ${err.message}`);
  }
}

/** Checks one finished post, and saves the result on its project and the mistakes in the lessons. Gemini only: the owner keeps Claude for planning. */
export async function reviewPost({ projectId, config, log = () => {}, ask = generateJsonWithAi, look = lookAt }) {
  const project = getProject(projectId);
  if (!project) throw new Error("Project not found");
  if (config.mode === "offline" || !config.geminiApiKey) throw new Error("The final check needs Gemini. Add a Gemini key in AI settings.");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reel-review-"));
  try {
    const pictures = await look(project, dir);
    if (!pictures.length) throw new Error("There is nothing finished to check yet.");
    const prompt = buildReviewPrompt(project, getPage(project.pageId));
    log("Checking the finished post...");
    const { review, lessons, provider } = await runWithAi(config, async (ai) => {
      const parts = [{ text: prompt }];
      for (const p of pictures) {
        const data = fs.readFileSync(p.file).toString("base64");
        parts.push({ text: p.label }, ai.kind === "claude" ? { type: "image", source: { type: "base64", media_type: "image/jpeg", data } } : { inline_data: { mime_type: "image/jpeg", data } });
      }
      const res = await ask({ ai, parts, temperature: 0.2 });
      const clean = cleanReview(res.data);
      if (!clean) throw new Error("The AI's check was incomplete.");
      return { review: clean, lessons: res.data.lessons, provider: res.provider };
    }, { log, order: ["gemini"] });
    const saved = { ...review, of: reviewKey(project), by: provider, at: new Date().toISOString() };
    if (getProject(projectId)) saveProjectMeta(projectId, { review: saved });
    const failedChecks = Object.keys(CHECKS).filter((k) => !review.checks[k].ok);
    if (failedChecks.length) addLessons({ found: lessons, checks: failedChecks, format: project.format, postId: project.versionOf || project.id, title: project.title });
    return saved;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
