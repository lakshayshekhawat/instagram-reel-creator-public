import { closeCutOffChanges, finishChange, startChange } from "./lib/changes.mjs";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import {
  PROJECTS_DIR,
  PUBLIC_DIR,
  STORAGE_ROOT,
  STYLES_DIR,
  VOICE_CLONES_DIR,
  ensureStorageDirs,
  loadConfig,
  safeJoin,
  sanitizeSlug,
  saveConfig,
} from "./lib/paths.mjs";
import {
  AVAILABLE_TTS_VOICES,
  checkTooling,
  createVoiceClone,
  deleteVoiceClone,
  generateVoicePreview,
  getAllAvailableVoices,
  isVoiceCloneReady,
  listVoiceClones,
  polishAudioFile,
  probeMedia,
} from "./lib/media.mjs";
import { spawn } from "node:child_process";
import { checkOllamaStatus, estimateDialogueDuration, parseScriptLinesForUi } from "./lib/local-ai.mjs";
import { listGeminiModels, pickBestFreeModel } from "./lib/gemini.mjs";
import { arrangeConfig, ARRANGERS, cleanChoice, engineOrder, firstChoice, plannerConfig, plannerOrder } from "./lib/ai-router.mjs";
import { claudeChoices, geminiModelChoices } from "./lib/ai-models.mjs";
import { CHECKS, checkFinished, currentReview, reviewPost } from "./lib/reviewer.mjs";
import { canFix, fixPost } from "./lib/autofix.mjs";
import { readLessons } from "./lib/lessons.mjs";
import { readResearch, readTopics } from "./lib/research.mjs";
import { getPerson, listPeople } from "./lib/people.mjs";
import { createRecordedVersion, createVersion, hasOutput, rememberAutoScript, versionRoot, versionsOf } from "./lib/versions.mjs";
import { PRESENTER, withoutSounds } from "./lib/collage.mjs";
import { checkRecording, prepareTake, readTake } from "./lib/takes.mjs";
import { CLAUDE_MODELS, claudeStatus, generateJsonWithClaude } from "./lib/claude-cli.mjs";
import { createJob, enqueueJob, getJob, hasActiveJob, hasAnyActiveJob } from "./lib/jobs.mjs";
import { PLAN_FORMATS, listPages, getPage, createPage, updatePage, deletePage, ensurePresetPages, fillNiches, setDailyBuilds, setPresenterWeek } from "./lib/pages.mjs";
import {
  HORIZON_DAYS,
  addDays,
  addOwnIdea,
  approveScript,
  cleanPlanPatch,
  deletePlanItem,
  effectiveStatus,
  ensureProject,
  exportFolder,
  getPlanItem,
  isPlanning,
  listPlan,
  localDate,
  lookChoices,
  lookFor,
  needsAiLabel,
  nextAutoStep,
  pickIdea,
  planWeek,
  reopenIdeas,
  rewriteScript,
  setLook,
  CAROUSEL_STYLE,
  writeBrief,
  prepareItem,
  buildPost,
  recoverInterrupted,
  redoOldPaperCuts,
  savePlanItem,
  oldVideoProject,
  useOldVideo,
  writeExportFolder,
  canChangeFormat,
  changeFormat,
} from "./lib/planner.mjs";
import { copyToExports, goBackTo, keepCurrent, listOldVideos } from "./lib/old-videos.mjs";
import { GOAL } from "./lib/goal.mjs";
import { openSignIn, readPage, sharePost } from "./lib/instagram.mjs";
import { matchPosts, readResults, refreshResults } from "./lib/page-results.mjs";
import { cancelSchedule, freezeFiles, isHeld, nextDue, recoverPosting, schedulePost, shareNow, suggestTime } from "./lib/schedule.mjs";
import { writeScript } from "./lib/script-writer.mjs";
import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
  registerUploadedMedia,
  removeProjectMedia,
  discardGeneratedOutput,
  saveProjectMeta,
} from "./lib/projects.mjs";
import {
  analyzeReferenceForStyle,
  deleteStyle,
  getAiVideoStyle,
  getPaperCutStyle,
  getStyle,
  listStyles,
  saveStyle,
} from "./lib/styles.mjs";
import { prepareAndPreviewFrames, renderConfirmedReel, scaledLog } from "./lib/composer.mjs";
import { cleanMutedVoices } from "./lib/voice-switches.mjs";
import { checkPixabay, readPixabayCheck, searchPexels } from "./lib/object-search.mjs";
import { checkRequest } from "./lib/security.mjs";
import { normalizeCaptionLook } from "./lib/caption-look.mjs";
import { formatPronunciationText, loadPronunciations, parsePronunciationText, savePronunciations } from "./lib/pronunciation.mjs";

const PORT = Number(process.env.PORT || 4173);
const HOST = "127.0.0.1";
const DRAFTS_DIR = path.join(STORAGE_ROOT, "_style_drafts");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

async function readJsonBody(req, limitBytes = 2_000_000) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limitBytes) throw new Error("Request body too large");
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? JSON.parse(raw) : {};
}

function serveFileWithRange(req, res, filePath, downloadName = null) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || "application/octet-stream";
  const headers = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store",
  };
  if (downloadName) {
    headers["Content-Disposition"] = `attachment; filename="${downloadName}"`;
  }

  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      res.end();
      return;
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(stat.size - 1, Number(match[2])) : stat.size - 1;
    if (start > end || start >= stat.size) {
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      res.end();
      return;
    }
    headers["Content-Range"] = `bytes ${start}-${end}/${stat.size}`;
    headers["Content-Length"] = end - start + 1;
    res.writeHead(206, headers);
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  headers["Content-Length"] = stat.size;
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
}

function maskConfig(cfg) {
  const k = cfg.geminiApiKey || "";
  return {
    hasGeminiKey: Boolean(k),
    geminiKeyMasked: k ? `${k.slice(0, 4)}...${k.slice(-4)}` : "",
    hasPexelsKey: Boolean(cfg.pexelsApiKey),
    hasPixabayKey: Boolean(cfg.pixabayApiKey),
    pixabayCheck: readPixabayCheck(),
    geminiModel: cfg.geminiModel,
    mode: cfg.mode,
    plannerAi: cfg.plannerAi,
    claudeBackup: cfg.claudeBackup === true,
    claudeModel: cfg.claudeModel,
    planner: firstChoice(plannerOrder(cfg), plannerConfig(cfg)),
    builder: firstChoice(engineOrder(cfg), cfg),
    arrangeBy: cfg.arrangeBy,
    arranger: ((c) => firstChoice(engineOrder(c), c))(arrangeConfig(cfg, { format: "paper-cut", paperTheme: "real-places" })),
    ollamaModel: cfg.ollamaModel,
    defaultLanguage: cfg.defaultLanguage,
    people: listPeople(),
  };
}

/* ---------- content planner jobs ---------- */

const PLAN_STEPS = { writeBrief, writeScript, prepareFrames: prepareAndPreviewFrames, renderDraft: renderConfirmedReel, review: reviewPost };
// After the check: one corrected copy, made by Gemini, next to the first draft.
PLAN_STEPS.fix = ({ projectId, config, log }) => fixPost({ projectId, config, log, steps: { revise: revisePost, review: checkFinished } });

/** ownerEdit: only the owner's own change may touch a script they approved; the automatic fix may not. */
/** Runs an owner's change request and writes down what came of it, also when it fails. */
async function withChangeLog({ projectId, changeId }, run) {
  try {
    const made = await run();
    if (changeId) finishChange(projectId, changeId, { status: "done", ...(made?.change || {}) });
    return made;
  } catch (err) {
    if (changeId) finishChange(projectId, changeId, { status: "failed", error: err.message });
    throw err;
  }
}

async function revisePost({ projectId, config, feedback, log, ownerEdit = false }) {
  const slides = ["carousel", "photo-post"].includes(getProject(projectId)?.format);
  const prep = await prepareAndPreviewFrames({ projectId, config, feedback, ownerEdit, log: scaledLog(log, 0, slides ? 95 : 45), withVoice: !slides });
  if (slides) return prep;
  const rendered = await renderConfirmedReel({ projectId, quality: "draft", log, config, progressFrom: 45 });
  return { ...rendered, warning: prep?.warning || "", change: prep?.change || null };
}
const lastPlanTry = new Map();
const versionJobs = new Map(); // project id → its latest "make a version" job

/** itemId: only new ideas for that one day, instead of filling the empty days. */
function startPlanJob(page, itemId = "") {
  // Misses in a row, so an empty or failed plan is retried less and less often.
  lastPlanTry.set(page.id, { at: Date.now(), tries: (lastPlanTry.get(page.id)?.tries || 0) + 1 });
  const job = createJob("plan-week", page.id, `Plan the week for ${page.name}`);
  enqueueJob(job, async ({ log }) => {
    const { added, provider } = await planWeek({ pageId: page.id, itemId, config: loadConfig(), log, checkResults: ON_INSTAGRAM ? checkPageResults : null });
    if (added.length) lastPlanTry.set(page.id, { at: Date.now(), tries: 0 });
    return { added: added.length, provider };
  });
  return job;
}

function startPrepareJob(item) {
  // The project exists before the job starts, so the editor sees that it is busy.
  const proj = ensureProject(item);
  savePlanItem(item.id, { status: "preparing", error: "" });
  const job = createJob("prepare-post", proj.id, `Make "${item.title}"`);
  savePlanItem(item.id, { jobId: job.id });
  enqueueJob(job, async ({ log }) => {
    const done = await prepareItem({ id: item.id, config: loadConfig(), log, steps: PLAN_STEPS });
    return { itemId: item.id, status: done?.status || "" };
  });
  return job;
}

/** Makes a version of a post from start to finish. The post's other versions, and the plan, aren't changed. */
function startVersionJob(proj) {
  saveProjectMeta(proj.id, { versionError: "" });
  const job = createJob("make-version", proj.id, `Make a version of "${proj.title}"`);
  versionJobs.set(proj.id, job.id);
  enqueueJob(job, async ({ log }) => {
    try {
      const needsFootage = Boolean(getPlanItem(proj.planItemId)?.needsFootage);
      const made = await buildPost({ projectId: proj.id, needsFootage, config: loadConfig(), log, steps: PLAN_STEPS });
      if (made !== "ready") throw new Error(made === "needs_clips" ? "Add your clips first." : "The AI didn't answer. Try again, or pick another model.");
      return { projectId: proj.id };
    } catch (err) {
      if (getProject(proj.id)) saveProjectMeta(proj.id, { versionError: String(err.message).slice(0, 400) });
      throw err;
    }
  });
  return job;
}

/** The owner's own video of a hands-free post, cut to its script. It becomes one more version; the hands-free one stays. */
function startRecordingJob(proj) {
  saveProjectMeta(proj.id, { versionError: "" });
  const job = createJob("make-version", proj.id, `Use your recording for "${proj.title}"`);
  versionJobs.set(proj.id, job.id);
  enqueueJob(job, async ({ log }) => {
    try {
      const { plan } = JSON.parse(fs.readFileSync(path.join(proj.dir, "raw-plan.json"), "utf8"));
      const config = loadConfig();
      if (!readTake(proj.dir)) await prepareTake({ input: path.join(proj.dir, "media", proj.recorded), dir: proj.dir, lines: plan.beats.map((b) => withoutSounds(b.spokenLine || b.headline)), language: proj.language, log });
      // The approved scenes are drawn again around the recording; nothing is planned again, so no AI is asked.
      await prepareAndPreviewFrames({ projectId: proj.id, config, replayPlan: true, log: scaledLog(log, 30, 45) });
      await renderConfirmedReel({ projectId: proj.id, quality: "draft", config, log: scaledLog(log, 45, 95) });
      await checkFinished({ projectId: proj.id, config, log });
      return { projectId: proj.id };
    } catch (err) {
      if (getProject(proj.id)) saveProjectMeta(proj.id, { versionError: String(err.message).slice(0, 700) });
      throw err;
    }
  });
  return job;
}

/** Saves the uploaded video next to the projects first, so a broken file never leaves a half-made version behind. */
async function receiveRecording(req, used, filename) {
  const source = used?.recorded ? getProject(used.recordedFrom) : used;
  if (used?.recorded && !source) throw new Error("The hands-free version of this reel was deleted, so there are no scenes to put your video in.");
  if (source?.paperTheme !== PRESENTER || !(source.draftUrl || source.finalUrl)) throw new Error("Make the hands-free version first.");
  const dir = path.join(STORAGE_ROOT, "incoming");
  fs.mkdirSync(dir, { recursive: true });
  const ext = /\.(mp4|mov|m4v)$/i.exec(filename)?.[0].toLowerCase();
  if (!ext) throw new Error("Use a video file: MP4 or MOV.");
  const file = path.join(dir, `my-recording-${Date.now()}${ext}`);
  try {
    await pipeline(req, fs.createWriteStream(file));
    await checkRecording(file);
    return createRecordedVersion(source.id, file);
  } catch (err) {
    fs.rmSync(file, { force: true });
    throw err;
  }
}

function reviewView(p) {
  const r = currentReview(p);
  return r && { score: r.score, why: r.why, fixes: r.fixes, by: r.by, checks: Object.keys(CHECKS).map((k) => ({ name: CHECKS[k].split(":")[0], ...r.checks[k] })) };
}

function versionView(p) {
  const job = versionJobs.has(p.id) ? getJob(versionJobs.get(p.id)) : null;
  const active = job && ["queued", "running"].includes(job.status);
  const done = ["carousel", "photo-post"].includes(p.format) ? (p.outputSlides || []).length > 0 : Boolean(p.draftUrl || p.finalUrl);
  return {
    id: p.id,
    original: !p.versionOf,
    fixed: Boolean(p.fixedFrom),
    recorded: Boolean(p.recorded),
    review: reviewView(p),
    builtBy: p.providerUsed || "",
    buildWith: p.buildWith || null,
    done,
    draftUrl: p.draftUrl || "",
    finalUrl: p.finalUrl || "",
    slides: ["carousel", "photo-post"].includes(p.format) ? p.outputSlides || [] : [],
    error: active || done ? "" : p.versionError || (p.versionOf ? "This version wasn't finished." : ""),
    job: active ? { id: job.id, progress: job.progress, stage: job.stage } : null,
  };
}

// Only the owner's real app talks to Instagram. A trial copy with its own storage must never post or read there.
const ON_INSTAGRAM = !process.env.REEL_STUDIO_STORAGE && process.env.REEL_STUDIO_AUTOPILOT !== "0";

/** Reads a page's numbers before it is planned, and fills in the results of the posts the plan made. */
async function checkPageResults(page, log) {
  const { posts = [] } = await refreshResults({ page, read: readPage, log });
  const items = listPlan().filter((i) => i.pageId === page.id).map((i) => ({ ...i, caption: getProject(i.projectId)?.postCaption || "" }));
  for (const { item, post } of matchPosts(posts, items)) {
    const now = Object.fromEntries(["views", "likes"].filter((k) => post[k] > (item.results?.[k] || 0)).map((k) => [k, post[k]]));
    if (Object.keys(now).length) savePlanItem(item.id, { results: { ...item.results, ...now } });
  }
}

/** The finished files are made when the owner presses Schedule, so nothing has to be rendered when the time comes. */
function startScheduleJob(item) {
  const job = createJob("export-post", item.projectId, `Get "${item.title}" ready to post`);
  savePlanItem(item.id, { jobId: job.id });
  enqueueJob(job, async ({ log }) => {
    try {
      const proj = getProject(item.projectId);
      if (!["carousel", "photo-post"].includes(proj.format) && !proj.finalUrl) await renderConfirmedReel({ projectId: proj.id, quality: "high", config: loadConfig(), log });
      writeExportFolder(item.id);
      freezeFiles(item.id);
      return { itemId: item.id };
    } catch (err) {
      savePlanItem(item.id, { schedule: null });
      throw new Error(`It isn't final yet: the finished files couldn't be made. ${err.message}`);
    }
  });
  return job;
}

let sharing = false;
/** Shares the post whose time has come. Not in the render queue: a long render must not make it late. */
async function scheduleTick() {
  if (sharing) return;
  sharing = true;
  try {
    const due = nextDue();
    if (due) await shareNow(due.id, { share: sharePost });
  } catch (err) {
    console.error("Posting:", err.message);
  } finally {
    sharing = false;
  }
}

function startExportJob(item) {
  const job = createJob("export-post", item.projectId, `Export "${item.title}"`);
  savePlanItem(item.id, { jobId: job.id });
  enqueueJob(job, async ({ log }) => {
    const proj = getProject(item.projectId);
    if (!proj) throw new Error("Project not found");
    const isImage = ["carousel", "photo-post"].includes(proj.format);
    if (!isImage && !proj.finalUrl) await renderConfirmedReel({ projectId: proj.id, quality: "high", config: loadConfig(), log });
    writeExportFolder(item.id);
    return { itemId: item.id };
  });
  return job;
}

function planView(item, all = null) {
  const proj = item.projectId ? getProject(item.projectId) : null;
  const versions = proj ? versionsOf(proj, all || listProjects()) : [];
  const job = item.jobId ? getJob(item.jobId) : null;
  const active = job && ["queued", "running"].includes(job.status);
  return {
    ...item,
    status: effectiveStatus(item, proj),
    projectId: proj?.id || "",
    job: active ? { id: job.id, type: job.type, status: job.status, progress: job.progress, stage: job.stage } : null,
    exportError: job?.type === "export-post" && job.status === "error" ? job.error : "",
    clipCount: (proj?.media || []).filter((m) => m.isImage || m.hasVideo).length,
    draftUrl: proj?.draftUrl || "",
    finalUrl: proj?.finalUrl || "",
    coverUrl: proj?.coverUrl || "",
    slides: ["carousel", "photo-post"].includes(item.format) ? proj?.outputSlides || [] : [],
    caption: proj?.postCaption || "",
    script: proj?.storyPrompt || "",
    // What built it, once it's built; and the AI picked for this post, if any.
    builtBy: hasOutput(proj) ? proj.providerUsed || "" : "",
    buildWith: (proj ? proj.buildWith : item.buildWith) || null,
    versions: versions.map(versionView),
    review: reviewView(proj),
    canFix: item.status !== "posted" && canFix(proj, all || listProjects()),
    aiLabel: needsAiLabel(proj),
    lookNow: lookFor(item),
    canRestyle: !active && canChangeFormat(item, proj),
    hasOldVideo: Boolean(oldVideoProject(item)),
    exported: Boolean(item.exportedAt) && fs.existsSync(exportFolder(item)),
    suggestedAt: proj && item.status !== "posted" ? suggestTime(item) : "",
  };
}

// Autopilot: one job at a time and only when nothing else is running, so the owner's own renders never wait behind a batch.
function autopilotTick() {
  try {
    if (hasAnyActiveJob()) return;
    const step = nextAutoStep({ lastPlanTry });
    if (step?.type === "plan") startPlanJob(getPage(step.pageId));
    if (step?.type === "prepare") startPrepareJob(getPlanItem(step.id));
  } catch (err) {
    console.error("Autopilot:", err.message);
  }
}

async function handlePlanApi(req, res, pathname, method) {
  if (method === "GET" && pathname === "/api/plan") {
    const today = localDate();
    const all = listProjects();
    return sendJson(res, 200, {
      today,
      days: Array.from({ length: HORIZON_DAYS }, (_, i) => addDays(today, i)),
      research: readResearch(),
      topics: readTopics(),
      goal: GOAL,
      results: readResults(),
      looks: lookChoices(),
      formats: PLAN_FORMATS,
      lessons: readLessons().map((l) => ({ rule: l.rule, times: l.posts.length })),
      items: listPlan().sort((a, b) => a.date.localeCompare(b.date)).map((i) => planView(i, all)),
      planning: listPages().filter((p) => isPlanning(p.id) || hasActiveJob(p.id)).map((p) => p.id),
    });
  }
  if (method === "POST" && pathname === "/api/plan/instagram-sign-in") {
    if (sharing) return sendJson(res, 409, { error: "A post is being shared right now. Try again in a few minutes." });
    try {
      await openSignIn();
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }
  if (method === "POST" && pathname === "/api/plan/generate") {
    const body = await readJsonBody(req);
    const page = getPage(String(body.pageId || ""));
    if (!page) return sendJson(res, 404, { error: "Page not found" });
    if (hasActiveJob(page.id)) return sendJson(res, 409, { error: "This page is already being planned." });
    return sendJson(res, 202, { jobId: startPlanJob(page).id });
  }
  if (method === "POST" && pathname === "/api/plan/items") {
    try {
      return sendJson(res, 201, { item: planView(addOwnIdea(await readJsonBody(req))) });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }
  const m = /^\/api\/plan\/items\/([^/]+)(?:\/(prepare|project|export|open-folder|pick|other-ideas|new-ideas|rewrite|look|approve|format|recording|old-video|schedule|unschedule))?$/.exec(pathname);
  const item = m ? getPlanItem(m[1]) : null;
  if (!item) return sendJson(res, 404, { error: "This post is no longer in the plan." });
  const action = m[2] || "";
  const busy = item.status === "preparing" || (item.projectId && hasActiveJob(item.projectId));
  if (!action && method === "PUT") {
    try {
      const body = await readJsonBody(req);
      const patch = cleanPlanPatch(body, item);
      const proj = item.projectId ? getProject(item.projectId) : null;
      if (body.buildWith) {
        const buildWith = cleanChoice(body.buildWith);
        if (!buildWith) throw new Error("Pick an AI and a model.");
        if (busy) throw new Error("This post is being made right now. Pick another AI when it's finished.");
        if (hasOutput(proj)) throw new Error("This post is already made. Make a new version instead.");
        if (proj) saveProjectMeta(proj.id, { buildWith });
        patch.buildWith = buildWith;
      }
      if (body.useVersion) {
        const next = getProject(String(body.useVersion));
        if (!proj || !next || versionRoot(next) !== versionRoot(proj)) throw new Error("That version isn't part of this post.");
        if (item.status === "posted") throw new Error("This post is already on Instagram.");
        if (busy) throw new Error("This post is being made right now. Try again when it's finished.");
        if (!versionView(next).done) throw new Error("That version isn't finished yet.");
        // The export folder still holds the other version, so this one has to be exported again.
        Object.assign(patch, { projectId: next.id, status: "ready", error: "", exportedAt: "" });
      }
      return sendJson(res, 200, { item: planView(savePlanItem(item.id, patch)) });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }
  if (!action && method === "DELETE") {
    if (busy) return sendJson(res, 409, { error: "This post is being made right now. Remove it when it's finished." });
    if (isHeld(item)) return sendJson(res, 409, { error: "This post is final. Press Change it first." });
    deletePlanItem(item.id);
    return sendJson(res, 200, { ok: true });
  }
  if (action === "recording" && method === "PUT") {
    if (busy) return req.resume(), sendJson(res, 409, { error: "This post is being made right now. Try again when it's finished." });
    try {
      if (item.format !== "presenter" || !["ready", "posted"].includes(planView(item).status)) throw new Error("Make the hands-free version first.");
      const made = await receiveRecording(req, getProject(item.projectId), new URL(req.url, "http://localhost").searchParams.get("filename") || "");
      return sendJson(res, 202, { projectId: made.id, jobId: startRecordingJob(getProject(made.id)).id });
    } catch (err) {
      req.resume();
      return sendJson(res, 400, { error: err.message });
    }
  }
  if (method !== "POST") return sendJson(res, 404, { error: "API route not found" });
  if (action === "schedule" || action === "unschedule") {
    if (busy) return sendJson(res, 409, { error: "This post is being worked on. Try again when it's finished." });
    try {
      if (action === "unschedule") return sendJson(res, 200, { item: planView(cancelSchedule(item.id)) });
      if (planView(item).status !== "ready") throw new Error("This post isn't ready yet.");
      const body = await readJsonBody(req);
      const next = schedulePost(item.id, String(body.at || ""), { auto: body.auto === true });
      return sendJson(res, 202, { jobId: startScheduleJob(next).id });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }
  if (isHeld(item) && !["open-folder"].includes(action)) return sendJson(res, 409, { error: "This post is final. Press Change it first." });
  if (action === "old-video") {
    if (busy) return sendJson(res, 409, { error: "This post is being worked on. Try again when it's finished." });
    try {
      return sendJson(res, 200, { item: planView(useOldVideo(item.id)) });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }
  if (action === "format") {
    if (busy || hasActiveJob(item.pageId)) return sendJson(res, 409, { error: "This post is being worked on. Try again when it's finished." });
    try {
      const body = await readJsonBody(req);
      const next = changeFormat(item.id, String(body.format || ""));
      const write = next.format !== item.format && next.status !== "choose_idea";
      return sendJson(res, 200, { rewrite: write, ...(write ? { jobId: startPrepareJob(next).id } : {}) });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }
  // The owner's approvals: idea, then script and look. Each yes starts the next step right away.
  if (["pick", "other-ideas", "new-ideas", "rewrite", "look", "approve"].includes(action)) {
    if (busy) return sendJson(res, 409, { error: "This post is being worked on. Try again when it's finished." });
    try {
      const body = await readJsonBody(req);
      if (action === "new-ideas") {
        if (item.status !== "choose_idea") throw new Error("This post already has its idea.");
        if (hasActiveJob(item.pageId)) return sendJson(res, 409, { error: "This page is already being planned." });
        return sendJson(res, 202, { jobId: startPlanJob(getPage(item.pageId), item.id).id });
      }
      if (action === "other-ideas") return sendJson(res, 200, { item: planView(reopenIdeas(item.id)) });
      if (action === "look") {
        const { item: next, rewrite } = setLook(item.id, String(body.look || ""));
        return sendJson(res, 200, { rewrite, ...(rewrite ? { jobId: startPrepareJob(next).id } : {}) });
      }
      const next = action === "pick" ? pickIdea(item.id, { option: body.option, hook: String(body.hook || ""), own: String(body.own || "") }) : action === "rewrite" ? rewriteScript(item.id) : approveScript(item.id, { script: typeof body.script === "string" ? body.script : undefined });
      return sendJson(res, 202, { jobId: startPrepareJob(next).id });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }
  if (planView(item).status === "choose_idea" && ["prepare", "project"].includes(action)) return sendJson(res, 409, { error: "Pick an idea for this day first." });
  if (action === "project") return sendJson(res, 200, { projectId: ensureProject(item).id });
  if (action === "open-folder") {
    const dir = exportFolder(item);
    if (!fs.existsSync(dir)) return sendJson(res, 404, { error: "Export this post first." });
    if (process.platform === "win32") spawn("explorer.exe", [dir], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
    return sendJson(res, 200, { ok: true, folder: dir });
  }
  if (busy) return sendJson(res, 409, { error: "This post is already being made." });
  if (action === "prepare" && planView(item).status === "check_script") return sendJson(res, 409, { error: "Approve the script first." });
  if (action === "prepare") return sendJson(res, 202, { jobId: startPrepareJob(savePlanItem(item.id, { attempts: 0 })).id });
  if (action === "export") {
    if (planView(item).status !== "ready" && item.status !== "posted") return sendJson(res, 409, { error: "This post isn't ready yet." });
    return sendJson(res, 202, { jobId: startExportJob(item).id });
  }
  return sendJson(res, 404, { error: "API route not found" });
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method || "GET";

  if (pathname === "/api/plan" || pathname.startsWith("/api/plan/")) return handlePlanApi(req, res, pathname, method);

  // Health & tooling status
  if (method === "GET" && pathname === "/api/health") {
    const cfg = loadConfig();
    const tools = checkTooling();
    const ollama = await checkOllamaStatus(cfg.ollamaModel);
    return sendJson(res, 200, {
      ok: true,
      studioVersion: "2.3",
      tools,
      ollama,
      claude: claudeStatus(),
      config: maskConfig(cfg),
    });
  }

  // Voice pronunciation list ("word = say it like this"), used for every AI voice
  if (method === "GET" && pathname === "/api/pronunciations") {
    return sendJson(res, 200, { text: formatPronunciationText(loadPronunciations()) });
  }
  if (method === "PUT" && pathname === "/api/pronunciations") {
    const body = await readJsonBody(req);
    const before = formatPronunciationText(loadPronunciations());
    const entries = savePronunciations(parsePronunciationText(body.text));
    const after = formatPronunciationText(entries);
    // The list changes how voices sound: drafts made with AI voice must remake it on the next render.
    let marked = 0;
    if (before !== after) {
      for (const p of listProjects()) {
        const full = getProject(p.id);
        if (!full || !["tts", "hybrid"].includes(full.audioMode)) continue;
        if (!fs.existsSync(path.join(full.dir, "build", "index.html")) || full.voicePending) continue;
        saveProjectMeta(full.id, { voicePending: true });
        marked++;
      }
    }
    return sendJson(res, 200, { text: after, count: entries.length, projectsToRevoice: marked });
  }

  // Config
  if (method === "GET" && pathname === "/api/config") {
    return sendJson(res, 200, maskConfig(loadConfig()));
  }

  if (method === "POST" && pathname === "/api/config") {
    const body = await readJsonBody(req);
    const patch = {};
    if (typeof body.geminiApiKey === "string") {
      const trimmed = body.geminiApiKey.trim();
      if (trimmed !== "__KEEP__") patch.geminiApiKey = trimmed;
    }
    if (typeof body.pexelsApiKey === "string" && body.pexelsApiKey.trim() !== "__KEEP__") patch.pexelsApiKey = body.pexelsApiKey.trim().slice(0, 200);
    if (typeof body.pixabayApiKey === "string" && body.pixabayApiKey.trim() !== "__KEEP__") patch.pixabayApiKey = body.pixabayApiKey.trim().slice(0, 200);
    if (typeof body.geminiModel === "string") patch.geminiModel = body.geminiModel.trim() || "auto";
    if (["auto", "claude", "gemini", "offline"].includes(body.mode)) patch.mode = body.mode;
    if (["claude", "gemini"].includes(body.plannerAi)) {
      patch.plannerAi = body.plannerAi;
      patch.plannerModel = body.plannerModel ? cleanChoice({ ai: body.plannerAi, model: String(body.plannerModel) }).model : "";
    }
    if (typeof body.claudeBackup === "boolean") patch.claudeBackup = body.claudeBackup;
    if (ARRANGERS.includes(body.arrangeBy)) patch.arrangeBy = body.arrangeBy;
    if (CLAUDE_MODELS.includes(body.claudeModel)) patch.claudeModel = body.claudeModel;
    if (typeof body.ollamaModel === "string") patch.ollamaModel = body.ollamaModel.trim() || "llama3.2:3b";
    if (["english", "hinglish"].includes(body.defaultLanguage)) patch.defaultLanguage = body.defaultLanguage;
    const saved = saveConfig(patch);
    return sendJson(res, 200, maskConfig(saved));
  }

  // The models the owner can pick from
  if (method === "GET" && pathname === "/api/ai-models") {
    const cfg = loadConfig();
    const claude = claudeStatus();
    let gemini = [];
    let geminiError = cfg.geminiApiKey ? "" : "Add a Gemini key in settings first.";
    try {
      gemini = await geminiModelChoices(cfg.geminiApiKey);
    } catch (err) {
      geminiError = "Couldn't get Google's list of models. Check your internet and try again.";
    }
    return sendJson(res, 200, {
      gemini: { models: gemini, error: geminiError },
      claude: { models: claudeChoices(), error: !claude.installed ? "Claude isn't installed on this PC." : claude.signedIn ? "" : "Claude is signed out. Open a terminal, type claude, and sign in again." },
    });
  }

  if (method === "POST" && pathname === "/api/config/test-pexels") {
    const typed = String((await readJsonBody(req)).pexelsApiKey || "").trim();
    const key = typed || loadConfig().pexelsApiKey;
    if (!key) return sendJson(res, 400, { ok: false, error: "Please paste a Pexels key first." });
    try {
      return sendJson(res, 200, { ok: true, found: (await searchPexels("telephone", key)).length });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: `${err.message}.` });
    }
  }

  if (method === "POST" && pathname === "/api/config/test-pixabay") {
    const typed = String((await readJsonBody(req)).pixabayApiKey || "").trim();
    const key = typed || loadConfig().pixabayApiKey;
    if (!key) return sendJson(res, 400, { ok: false, error: "Please paste a Pixabay key first." });
    try {
      return sendJson(res, 200, { ok: true, check: await checkPixabay(key) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: `${err.message}.` });
    }
  }

  if (method === "POST" && pathname === "/api/config/test-gemini") {
    const body = await readJsonBody(req);
    const cfg = loadConfig();
    const key =
      typeof body.geminiApiKey === "string" && body.geminiApiKey.trim() && body.geminiApiKey.trim() !== "__KEEP__"
        ? body.geminiApiKey.trim()
        : cfg.geminiApiKey;
    if (!key) return sendJson(res, 400, { ok: false, error: "Please paste a Gemini API key first." });
    const models = await listGeminiModels(key);
    const picked = await pickBestFreeModel(key, body.geminiModel || cfg.geminiModel);
    return sendJson(res, 200, {
      ok: true,
      pickedModel: picked,
      models: models.slice(0, 20),
    });
  }

  if (method === "POST" && pathname === "/api/config/test-claude") {
    const body = await readJsonBody(req);
    const status = claudeStatus({ fresh: true });
    if (!status.installed) return sendJson(res, 400, { ok: false, error: "Claude isn't installed on this PC." });
    if (!status.signedIn) return sendJson(res, 400, { ok: false, error: "Claude is signed out. Open a terminal, type claude, and sign in again." });
    try {
      const out = await generateJsonWithClaude({ model: body.claudeModel, content: [{ type: "text", text: 'Return {"ok":true}' }] });
      return sendJson(res, 200, { ok: out.data?.ok === true, model: out.model, expiresAt: status.expiresAt });
    } catch (err) {
      return sendJson(res, 502, { ok: false, error: err.message });
    }
  }

  // Jobs
  const jobMatch = /^\/api\/jobs\/([^/]+)$/.exec(pathname);
  if (method === "GET" && jobMatch) {
    const job = getJob(jobMatch[1]);
    if (!job) return sendJson(res, 404, { error: "Job not found" });
    return sendJson(res, 200, job);
  }

  // Estimate natural voice duration before rendering preview frames
  const projEstMatch = /^\/api\/projects\/([^/]+)\/estimate-duration$/.exec(pathname);
  if (method === "POST" && projEstMatch) {
    const proj = getProject(projEstMatch[1]);
    if (!proj) return sendJson(res, 404, { error: "Project not found" });
    const body = await readJsonBody(req);
    const est = estimateDialogueDuration({
      storyPrompt: body.storyPrompt ?? proj.storyPrompt ?? "",
      format: body.format || proj.format || "reel",
      castMode: body.castMode || proj.characterOverlay || "both",
      audioMode: body.audioMode || proj.audioMode || "tts",
      projMedia: proj.media || [],
      lineVoices: body.lineVoices || proj.lineVoices || {},
      targetDurationSec: body.targetDurationSec ?? proj.targetDurationSec ?? 25,
    });
    return sendJson(res, 200, est);
  }

  // Generate structured script from raw idea (tailored to active tab + audio mode)
  if (method === "POST" && pathname === "/api/scripts/generate") {
    const body = await readJsonBody(req);
    const idea = String(body.idea || "").trim();
    if (!idea) return sendJson(res, 400, { error: "Please enter a script idea first." });
    const cfg = loadConfig();
    const params = {
      idea,
      format: body.format || "reel",
      audioMode: body.audioMode || "tts",
      castMode: body.castMode || "both",
      language: body.language || "english",
      targetDurationSec: Number(body.targetDurationSec) || 25,
      slideCount: Number(body.slideCount) || 4,
    };
    let result;
    try {
      result = await writeScript({ config: cfg, params, projectId: body.projectId ? String(body.projectId) : "" });
    } catch (err) {
      return sendJson(res, 502, { error: err.message });
    }
    return sendJson(res, 200, result);
  }

  // Parse script into lines for Hybrid Voice Studio
  if (method === "POST" && pathname === "/api/scripts/parse") {
    const body = await readJsonBody(req);
    const lines = parseScriptLinesForUi({
      storyPrompt: body.storyPrompt || "",
      format: body.format || "ai-video",
      castMode: body.castMode || "both",
    });
    return sendJson(res, 200, { lines });
  }

  // Voices (Kokoro TTS + Local Cloned Voices list, preview, and cloning)
  if (method === "GET" && pathname === "/api/voices") {
    return sendJson(res, 200, {
      voices: getAllAvailableVoices(),
      clones: listVoiceClones(),
      cloneAvailable: isVoiceCloneReady(),
    });
  }
  if (method === "POST" && pathname === "/api/voices/clone") {
    if (!isVoiceCloneReady()) {
      return sendJson(res, 503, { error: "Local voice cloning environment is not installed." });
    }
    const cloneName = String(url.searchParams.get("name") || "My Cloned Voice").trim();
    const rawName = path.basename(url.searchParams.get("filename") || `ref-${Date.now()}.wav`);
    const tmpDir = path.join(VOICE_CLONES_DIR, "_tmp");
    fs.mkdirSync(tmpDir, { recursive: true });
    const tmpUpload = path.join(tmpDir, `${Date.now()}-${rawName.replace(/[^a-zA-Z0-9._-]+/g, "_")}`);
    await pipeline(req, fs.createWriteStream(tmpUpload));

    const job = createJob("clone-voice", "voices", `Clone voice "${cloneName}"`);
    enqueueJob(job, async ({ log }) => {
      try {
        const profile = await createVoiceClone({ name: cloneName, inputAudioPath: tmpUpload, log });
        return { clone: profile };
      } finally {
        try { if (fs.existsSync(tmpUpload)) fs.unlinkSync(tmpUpload); } catch {}
      }
    });
    return sendJson(res, 202, { jobId: job.id });
  }
  const voiceCloneDelMatch = /^\/api\/voices\/clone\/([^/]+)$/.exec(pathname);
  if (method === "DELETE" && voiceCloneDelMatch) {
    deleteVoiceClone(voiceCloneDelMatch[1]);
    return sendJson(res, 200, { ok: true });
  }
  if (method === "GET" && pathname === "/api/voices/preview") {
    const voiceId = url.searchParams.get("voice") || "am_michael";
    const cacheDir = path.join(STORAGE_ROOT, "_voice_previews");
    const wavPath = await generateVoicePreview(voiceId, cacheDir);
    const buf = fs.readFileSync(wavPath);
    res.writeHead(200, {
      "Content-Type": "audio/wav",
      "Content-Length": buf.length,
      "Cache-Control": "public, max-age=86400",
    });
    res.end(buf);
    return;
  }

  // Styles (regular saved styles only; AI Video & Paper-Cut styles kept separate)
  if (method === "GET" && pathname === "/api/styles") {
    return sendJson(res, 200, {
      styles: listStyles(),
      aiVideoStyle: getAiVideoStyle(),
      paperCutStyle: getPaperCutStyle(),
    });
  }

  if (method === "POST" && pathname === "/api/styles/draft") {
    fs.mkdirSync(DRAFTS_DIR, { recursive: true });
    const draftId = crypto.randomUUID().slice(0, 10);
    const dir = safeJoin(DRAFTS_DIR, draftId);
    fs.mkdirSync(path.join(dir, "refs"), { recursive: true });
    fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
    return sendJson(res, 201, { draftId });
  }

  const styleUploadMatch = /^\/api\/styles\/draft\/([^/]+)\/upload$/.exec(pathname);
  if (method === "PUT" && styleUploadMatch) {
    const draftId = sanitizeSlug(styleUploadMatch[1], "");
    const dir = safeJoin(DRAFTS_DIR, draftId);
    if (!fs.existsSync(dir)) return sendJson(res, 404, { error: "Style draft not found" });
    const kind = url.searchParams.get("kind") === "material" ? "assets" : "refs";
    const rawName = path.basename(url.searchParams.get("filename") || `file-${Date.now()}.mp4`);
    const safeName = `${Date.now()}-${rawName.replace(/[^a-zA-Z0-9._-]+/g, "_")}`;
    const dest = safeJoin(dir, kind, safeName);
    await pipeline(req, fs.createWriteStream(dest));
    return sendJson(res, 200, { ok: true, filename: rawName, savedName: safeName, kind });
  }

  const styleAnalyzeMatch = /^\/api\/styles\/draft\/([^/]+)\/analyze$/.exec(pathname);
  if (method === "POST" && styleAnalyzeMatch) {
    const draftId = sanitizeSlug(styleAnalyzeMatch[1], "");
    const dir = safeJoin(DRAFTS_DIR, draftId);
    if (!fs.existsSync(dir)) return sendJson(res, 404, { error: "Style draft not found" });
    const body = await readJsonBody(req);
    const styleName = String(body.name || "Custom Style").trim();
    const notes = String(body.notes || "").trim();
    const cfg = loadConfig();

    const job = createJob("analyze-style", draftId, `Analyze style "${styleName}"`);
    enqueueJob(job, async ({ log }) => {
      const result = await analyzeReferenceForStyle({
        stagingDir: dir,
        styleName,
        notes,
        config: cfg,
        log,
      });
      return {
        draftId,
        provider: result.provider,
        style: result.style,
        measurements: result.refAnalyses.map((r) => ({
          filename: r.filename,
          duration: r.metrics.duration,
          cutCount: r.metrics.cutCount,
          avgShotSec: r.metrics.avgShotSec,
          palette: r.metrics.palette,
        })),
      };
    });
    return sendJson(res, 202, { jobId: job.id });
  }

  if (method === "POST" && pathname === "/api/styles") {
    const body = await readJsonBody(req);
    const draftId = body.draftId ? sanitizeSlug(body.draftId, "") : "";
    const draftDir = draftId ? safeJoin(DRAFTS_DIR, draftId) : null;
    const saved = saveStyle(body.style || body, { draftDir });
    if (draftDir && fs.existsSync(draftDir)) {
      fs.rmSync(draftDir, { recursive: true, force: true });
    }
    return sendJson(res, 201, { style: saved });
  }

  const styleDeleteMatch = /^\/api\/styles\/([^/]+)$/.exec(pathname);
  if (method === "DELETE" && styleDeleteMatch) {
    deleteStyle(styleDeleteMatch[1]);
    return sendJson(res, 200, { ok: true });
  }

  // Projects
  if (method === "GET" && pathname === "/api/pages") {
    return sendJson(res, 200, { pages: listPages() });
  }
  if (method === "POST" && pathname === "/api/pages") {
    const body = await readJsonBody(req);
    try {
      return sendJson(res, 201, { page: createPage(body) });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }
  const pageMatch = /^\/api\/pages\/([^/]+)$/.exec(pathname);
  if (pageMatch && (method === "PUT" || method === "DELETE")) {
    const id = pageMatch[1];
    if (method === "PUT") {
      const body = await readJsonBody(req);
      try {
        const page = updatePage(id, body);
        if (!page) return sendJson(res, 404, { error: "Page not found" });
        return sendJson(res, 200, { page });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    }
    if (!deletePage(id)) return sendJson(res, 404, { error: "Page not found" });
    // Projects of a deleted page stay; they just no longer belong to a page.
    let unassigned = 0;
    for (const p of listProjects()) {
      if (p.pageId === id) {
        saveProjectMeta(p.id, { pageId: "" });
        unassigned++;
      }
    }
    return sendJson(res, 200, { ok: true, unassigned });
  }

  if (method === "GET" && pathname === "/api/projects") {
    return sendJson(res, 200, { projects: listProjects().map((p) => ({ ...p, oldVideos: listOldVideos(p) })) });
  }

  const goBackMatch = /^\/api\/projects\/([^/]+)\/old-videos\/(\d+)\/use$/.exec(pathname);
  if (method === "POST" && goBackMatch) {
    const pid = goBackMatch[1];
    if (!getProject(pid)) return sendJson(res, 404, { error: "Project not found" });
    if (hasActiveJob(pid)) return sendJson(res, 409, { error: "This project is still building. Wait for it to finish first." });
    try {
      await goBackTo(pid, goBackMatch[2]);
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
    return sendJson(res, 200, { ok: true });
  }

  if (method === "POST" && pathname === "/api/projects") {
    const body = await readJsonBody(req);
    const page = body.pageId ? getPage(String(body.pageId)) : null;
    const format = body.format || "reel";
    const usesPickedStyle = ["reel", "carousel", "photo-post"].includes(format);
    const proj = createProject({
      title: body.title || "Untitled Reel",
      styleId: format === "carousel" ? CAROUSEL_STYLE : (usesPickedStyle && page?.defaultStyleId) || body.styleId || "paper-grid-action",
      format,
      characterOverlay: body.characterOverlay || "auto",
    });
    if (proj.format === "paper-cut" && body.paperTheme === PRESENTER) Object.assign(proj, saveProjectMeta(proj.id, { paperTheme: PRESENTER }));
    if (!page) return sendJson(res, 201, { project: proj });
    // Copy the page's defaults once, at creation; the user can still change them per project.
    const patch = {
      pageId: page.id,
      language: page.language || proj.language,
      postCaption: page.captionFooter ? `\n\n${page.captionFooter}` : "",
    };
    if (proj.paperColors && page.accent) patch.paperColors = { ...proj.paperColors, accent: page.accent };
    const saved = saveProjectMeta(proj.id, patch);
    const { dir: _dir, ...rest } = saved;
    return sendJson(res, 201, { project: rest });
  }

  const projMatch = /^\/api\/projects\/([^/]+)$/.exec(pathname);
  if (projMatch) {
    const pid = projMatch[1];
    if (method === "GET") {
      const p = getProject(pid);
      if (!p) return sendJson(res, 404, { error: "Project not found" });
      const { dir: _dir, ...rest } = p;
      return sendJson(res, 200, { project: rest });
    }
    if (method === "PUT") {
      const body = await readJsonBody(req);
      const allowed = {};
      for (const k of [
        "title",
        "pageId",
        "postCaption",
        "format",
        "styleId",
        "characterOverlay",
        "audioMode",
        "voiceId",
        "voiceAlex",
        "voiceClaude",
        "voiceAnnouncement",
        "lineVoices",
        "paperTheme",
        "paperLayout",
        "paperColors",
        "language",
        "targetDurationSec",
        "slideCount",
        "storyIdea",
        "storyPrompt",
        "dayNumber",
        "statLabel",
        "media",
      ]) {
        if (k in body) allowed[k] = body[k];
      }
      if (body.buildWith) {
        const buildWith = cleanChoice(body.buildWith);
        if (!buildWith) return sendJson(res, 400, { error: "Pick an AI and a model." });
        allowed.buildWith = buildWith;
      }
      // Not a voice setting: the voice is already made, and is only left out when rendering.
      if ("mutedVoices" in body) allowed.mutedVoices = cleanMutedVoices(body.mutedVoices);
      if ("person" in body) allowed.person = getPerson(body.person)?.id || "";
      if (typeof body.bobblehead === "boolean") allowed.bobblehead = body.bobblehead;
      if ("captionsOff" in body) allowed.captionsOff = body.captionsOff === true;
      if ("captionLook" in body) allowed.captionLook = normalizeCaptionLook(body.captionLook);
      // A voice setting changed after the voice was made: the next draft render must remake the voice.
      const before = getProject(pid);
      const voiceKeys = ["audioMode", "voiceId", "voiceAlex", "voiceClaude", "voiceAnnouncement", "lineVoices", "language"];
      const voiceChanged = before && voiceKeys.some((k) => k in allowed && JSON.stringify(allowed[k] ?? null) !== JSON.stringify(before[k] ?? null));
      const nextAudio = allowed.audioMode ?? before?.audioMode;
      if (voiceChanged && (nextAudio === "tts" || nextAudio === "hybrid") && fs.existsSync(path.join(before.dir, "build", "index.html"))) {
        allowed.voicePending = true;
      }
      // Another bobblehead, or none: the next draft draws the scenes again from the same storyboard.
      if (before && ["person", "bobblehead"].some((k) => k in allowed && (allowed[k] ?? "") !== (before[k] ?? (k === "bobblehead" ? true : ""))) && fs.existsSync(path.join(before.dir, "build", "index.html"))) allowed.voicePending = true;
      Object.assign(allowed, rememberAutoScript(before, allowed.storyPrompt));
      const updated = saveProjectMeta(pid, allowed);
      const { dir: _dir, ...rest } = updated;
      return sendJson(res, 200, { project: rest });
    }
    if (method === "DELETE") {
      deleteProject(pid);
      return sendJson(res, 200, { ok: true });
    }
  }

  const projUploadMatch = /^\/api\/projects\/([^/]+)\/upload$/.exec(pathname);
  if (method === "PUT" && projUploadMatch) {
    const proj = getProject(projUploadMatch[1]);
    if (!proj) return sendJson(res, 404, { error: "Project not found" });
    const role = url.searchParams.get("role") || "auto";
    const replaceSameRole = url.searchParams.get("replace") === "1";
    const lineIndex = url.searchParams.get("lineIndex");
    const rawName = path.basename(url.searchParams.get("filename") || `clip-${Date.now()}.mp4`);
    const safeName = `${Date.now()}-${rawName.replace(/[^a-zA-Z0-9._-]+/g, "_")}`;
    const dest = safeJoin(proj.dir, "media", safeName);
    await pipeline(req, fs.createWriteStream(dest));
    const item = await registerUploadedMedia(proj.id, rawName, dest, role, { replaceSameRole, lineIndex });
    return sendJson(res, 200, { item });
  }

  // The owner's own video for a finished Presenter reel, from its own tab (the plan has the same button).
  const projRecordingMatch = /^\/api\/projects\/([^/]+)\/recording$/.exec(pathname);
  if (method === "PUT" && projRecordingMatch) {
    const proj = getProject(projRecordingMatch[1]);
    if (!proj) return req.resume(), sendJson(res, 404, { error: "Project not found" });
    if (hasActiveJob(proj.id)) return req.resume(), sendJson(res, 409, { error: "This reel is being made right now. Try again when it's finished." });
    try {
      const made = await receiveRecording(req, proj, url.searchParams.get("filename") || "");
      return sendJson(res, 202, { projectId: made.id, jobId: startRecordingJob(getProject(made.id)).id });
    } catch (err) {
      req.resume();
      return sendJson(res, 400, { error: err.message });
    }
  }

  const projPolishMatch = /^\/api\/projects\/([^/]+)\/media\/([^/]+)\/polish$/.exec(pathname);
  if (method === "POST" && projPolishMatch) {
    const pid = projPolishMatch[1];
    const mid = projPolishMatch[2];
    const proj = getProject(pid);
    if (!proj) return sendJson(res, 404, { error: "Project not found" });
    const target = (proj.media || []).find((m) => m.id === mid);
    if (!target) return sendJson(res, 404, { error: "Media item not found" });
    const body = await readJsonBody(req);

    // Back up original unedited file once so repeated tweaks stay clean
    let rawPath = target.rawPath;
    if (!rawPath || !fs.existsSync(rawPath)) {
      const ext = path.extname(target.path) || ".wav";
      rawPath = path.join(proj.dir, "media", `_orig_${target.id}${ext}`);
      fs.copyFileSync(target.path, rawPath);
    }

    let nextPath = target.path;
    let nextDuration = target.duration;
    let nextEdits = null;

    if (body.resetOriginal) {
      fs.copyFileSync(rawPath, nextPath);
      const info = await probeMedia(nextPath);
      nextDuration = info.duration;
    } else {
      const wavOut = target.path.toLowerCase().endsWith(".wav")
        ? target.path
        : target.path.replace(/\.[^.]+$/, "") + ".wav";
      const opts = {
        speed: Number(body.speed) || 1.0,
        studioPunch: body.studioPunch !== false,
        trimStartSec: Number(body.trimStartSec) || 0,
        trimEndSec: Number(body.trimEndSec) || 0,
        trimMidSilences: body.trimMidSilences !== false,
      };
      const resPolish = await polishAudioFile(rawPath, wavOut, opts);
      if (wavOut !== target.path && fs.existsSync(target.path)) {
        try { fs.unlinkSync(target.path); } catch {}
      }
      nextPath = resPolish.path;
      nextDuration = resPolish.duration;
      nextEdits = opts;
    }

    const baseFile = path.basename(nextPath);
    const updatedItem = {
      ...target,
      path: nextPath,
      rawPath,
      filename: target.filename.replace(/\.[^.]+$/, "") + path.extname(nextPath),
      url: `/media/projects/${proj.id}/media/${encodeURIComponent(baseFile)}?t=${Date.now()}`,
      duration: nextDuration,
      audioEdits: nextEdits,
    };
    const nextMedia = (proj.media || []).map((m) => (m.id === mid ? updatedItem : m));
    const saved = saveProjectMeta(proj.id, { media: nextMedia });
    const { dir: _dir, ...rest } = saved;
    return sendJson(res, 200, { item: updatedItem, project: rest });
  }

  const projMediaDelMatch = /^\/api\/projects\/([^/]+)\/media\/([^/]+)$/.exec(pathname);
  if (method === "DELETE" && projMediaDelMatch) {
    const updated = removeProjectMedia(projMediaDelMatch[1], projMediaDelMatch[2]);
    const { dir: _dir, ...rest } = updated;
    return sendJson(res, 200, { project: rest });
  }

  // Another version of the same post by a picked AI and model ("version"), or another try at one that failed ("build")
  const projVersionMatch = /^\/api\/projects\/([^/]+)\/(version|build)$/.exec(pathname);
  if (method === "POST" && projVersionMatch) {
    const src = getProject(projVersionMatch[1]);
    if (!src) return sendJson(res, 404, { error: "Project not found" });
    if (projVersionMatch[2] === "build") {
      if (!src.versionOf) return sendJson(res, 409, { error: "Only a version can be tried again here." });
      if (hasActiveJob(src.id)) return sendJson(res, 409, { error: "This version is already being made." });
      return sendJson(res, 202, { projectId: src.id, jobId: (src.recorded ? startRecordingJob : startVersionJob)(src).id });
    }
    try {
      const made = createVersion(src.id, await readJsonBody(req));
      return sendJson(res, 202, { projectId: made.id, jobId: startVersionJob(made).id });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // The final check on demand: for posts made before it existed, or changed since.
  const projReviewMatch = /^\/api\/projects\/([^/]+)\/review$/.exec(pathname);
  if (method === "POST" && projReviewMatch) {
    const proj = getProject(projReviewMatch[1]);
    if (!proj) return sendJson(res, 404, { error: "Project not found" });
    if (!hasOutput(proj)) return sendJson(res, 409, { error: "Make the post first, then check it." });
    if (hasActiveJob(proj.id)) return sendJson(res, 409, { error: "This post is busy. Try again when it's finished." });
    const job = createJob("review", proj.id, `Check "${proj.title}"`);
    enqueueJob(job, async ({ log }) => ({ review: await reviewPost({ projectId: proj.id, config: loadConfig(), log }) }));
    return sendJson(res, 202, { jobId: job.id });
  }

  // A corrected copy on demand. The post the plan uses doesn't change until the owner picks the copy.
  const projFixMatch = /^\/api\/projects\/([^/]+)\/fix$/.exec(pathname);
  if (method === "POST" && projFixMatch) {
    const proj = getProject(projFixMatch[1]);
    if (!proj) return sendJson(res, 404, { error: "Project not found" });
    if (hasActiveJob(proj.id)) return sendJson(res, 409, { error: "This post is busy. Try again when it's finished." });
    if (!canFix(proj, listProjects())) return sendJson(res, 409, { error: "There is nothing to fix here. Run the final check first, or use Want changes? in the editor." });
    const job = createJob("fix-post", proj.id, `Fix "${proj.title}"`);
    const item = listPlan().find((i) => i.projectId === proj.id);
    if (item) savePlanItem(item.id, { jobId: job.id }); // shows its progress on the Plan page
    enqueueJob(job, async ({ log }) => {
      const made = await PLAN_STEPS.fix({ projectId: proj.id, config: loadConfig(), log });
      if (!made) throw new Error("The fix couldn't be made. The post is unchanged. Try again later.");
      return made;
    });
    return sendJson(res, 202, { jobId: job.id });
  }

  const projDiscardMatch = /^\/api\/projects\/([^/]+)\/discard$/.exec(pathname);
  if (method === "POST" && projDiscardMatch) {
    const pid = projDiscardMatch[1];
    if (!getProject(pid)) return sendJson(res, 404, { error: "Project not found" });
    if (hasActiveJob(pid)) {
      return sendJson(res, 409, { error: "This project is still building. Wait for it to finish, then discard." });
    }
    if (getProject(pid).recorded) return sendJson(res, 409, { error: "This is your own recording. Delete this version instead, or upload another video." });
    await keepCurrent(pid); // still under Older videos afterwards
    const { project, failed } = discardGeneratedOutput(pid);
    const { dir: _dir, ...rest } = project;
    return sendJson(res, 200, { project: rest, failed });
  }

  const projGenMatch = /^\/api\/projects\/([^/]+)\/(preview-frames|revise|revise-draft|render|export)$/.exec(pathname);
  if (method === "POST" && projGenMatch) {
    const pid = projGenMatch[1];
    const action = projGenMatch[2];
    const proj = getProject(pid);
    if (!proj) return sendJson(res, 404, { error: "Project not found" });
    // New scenes would no longer match what the owner said on camera.
    if (proj.recorded && action.startsWith("revise")) return sendJson(res, 409, { error: "This is your own recording. Change the hands-free version, then upload your video again." });
    const body = await readJsonBody(req);
    const cfg = loadConfig();

    const request = action.startsWith("revise") ? String(body.feedback || "").trim() : "";
    const changeId = request ? startChange(pid, { request, target: action === "revise" ? "frames" : "video" }) : "";
    const job = createJob(action, pid, `${action} ${proj.title}`);
    enqueueJob(job, async ({ log }) => {
      if (action === "preview-frames" || action === "revise") {
        const feedback = action === "revise" ? String(body.feedback || "").trim() : "";
        const made = await withChangeLog({ projectId: pid, changeId }, () => prepareAndPreviewFrames({
          projectId: pid,
          config: cfg,
          feedback,
          replayPlan: Boolean(proj.recorded),
          ownerEdit: Boolean(feedback),
          log,
        }));
        // Slides are finished at this point; a video isn't until its draft is rendered.
        if (["carousel", "photo-post"].includes(proj.format)) await checkFinished({ projectId: pid, config: cfg, log });
        return made;
      }
      if (action === "revise-draft") {
        const feedback = String(body.feedback || "").trim();
        // A draft change re-plans and makes the voice in one build, then renders.
        if (!feedback && getProject(pid)?.plan) {
          // Nothing new was asked: make the video from the frames as they are. Planning again would undo earlier changes.
          return renderConfirmedReel({ projectId: pid, quality: "draft", log, config: cfg });
        }
        const revised = await withChangeLog({ projectId: pid, changeId }, () => revisePost({ projectId: pid, config: cfg, feedback, log, ownerEdit: true }));
        await checkFinished({ projectId: pid, config: cfg, log });
        return revised;
      }
      const quality = action === "export" || body.quality === "high" ? "high" : "draft";
      const rendered = await renderConfirmedReel({
        projectId: pid,
        quality,
        log,
        config: cfg,
      });
      if (action === "export") {
        try {
          const file = copyToExports(pid);
          if (file) log(`Saved in the final export folder: ${path.basename(file)}`);
        } catch (err) {
          log(`The video is ready, but it couldn't be copied to the final export folder. ${err.message}`);
        }
      }
      if (quality === "draft" && !["carousel", "photo-post"].includes(proj.format) && !currentReview(getProject(pid))) await checkFinished({ projectId: pid, config: cfg, log });
      return rendered;
    });
    return sendJson(res, 202, { jobId: job.id, ...(changeId ? { changes: getProject(pid).changes } : {}) });
  }

  return sendJson(res, 404, { error: "API route not found" });
}

function handleStaticOrMedia(req, res, url) {
  const pathname = decodeURIComponent(url.pathname);

  if (pathname.startsWith("/media/projects/")) {
    const parts = pathname.replace(/^\/media\/projects\//, "").split("/").filter(Boolean);
    if (parts.length < 3) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const [pid, folder, ...rest] = parts;
    if (!["media", "thumbs", "renders"].includes(folder) && !(folder === "history" && /^\d+$/.test(rest[0]) && rest[1] === "renders")) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    const filePath = safeJoin(PROJECTS_DIR, sanitizeSlug(pid), folder, ...rest);
    const dl = url.searchParams.get("download") === "1" ? path.basename(filePath) : null;
    serveFileWithRange(req, res, filePath, dl);
    return;
  }

  if (pathname.startsWith("/media/voice-clones/")) {
    const parts = pathname.replace(/^\/media\/voice-clones\//, "").split("/").filter(Boolean);
    if (parts.length < 2) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const [slug, ...rest] = parts;
    const filePath = safeJoin(VOICE_CLONES_DIR, sanitizeSlug(slug), ...rest);
    serveFileWithRange(req, res, filePath);
    return;
  }

  if (pathname.startsWith("/media/styles/")) {
    const parts = pathname.replace(/^\/media\/styles\//, "").split("/").filter(Boolean);
    if (parts.length < 2) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    const [sid, ...rest] = parts;
    const filePath = safeJoin(STYLES_DIR, sanitizeSlug(sid), ...rest);
    serveFileWithRange(req, res, filePath);
    return;
  }

  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const filePath = safeJoin(PUBLIC_DIR, rel);
  serveFileWithRange(req, res, filePath);
}

ensureStorageDirs();
listStyles();
ensurePresetPages();
fillNiches();
setDailyBuilds();
setPresenterWeek();
redoOldPaperCuts();
recoverInterrupted();
recoverPosting();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);
    const guard = checkRequest({ method: req.method, pathname: url.pathname, headers: req.headers }, PORT);
    if (!guard.ok) {
      req.resume();
      return sendJson(res, 403, { error: guard.reason });
    }
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
    } else {
      handleStaticOrMedia(req, res, url);
    }
  } catch (err) {
    const status = err?.message?.includes("outside") ? 403 : 500;
    if (!res.headersSent) {
      sendJson(res, status, { error: err?.message || "Internal server error" });
    }
  }
});

closeCutOffChanges();
server.listen(PORT, HOST, () => {
  console.log(`Reel Studio running at http://${HOST}:${PORT}`);
  if (process.env.REEL_STUDIO_AUTOPILOT !== "0") {
    setTimeout(autopilotTick, 20_000);
    setInterval(autopilotTick, 60_000);
  }
  if (ON_INSTAGRAM) {
    setTimeout(scheduleTick, 10_000);
    setInterval(scheduleTick, 30_000);
  }
});
