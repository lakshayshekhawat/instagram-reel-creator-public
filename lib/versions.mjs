// A second version of a post, made by another AI or model. The original is never touched.
import fs from "node:fs";
import path from "node:path";
import { cleanChoice } from "./ai-router.mjs";
import { getPage } from "./pages.mjs";
import { createProject, getProject, saveProjectMeta } from "./projects.mjs";

export const hasOutput = (p) => Boolean(p && ((p.previewFrames || []).length || (p.outputSlides || []).length || p.draftUrl || p.finalUrl));

export const versionRoot = (p) => p.versionOf || p.id;

/** Older posts don't record what the AI wrote: before the owner's first script edit, remember the script as it was. */
export function rememberAutoScript(before, storyPrompt) {
  const changed = typeof storyPrompt === "string" && storyPrompt.trim() !== String(before?.storyPrompt || "").trim();
  return changed && before?.planItemId && !before.lastAutoScript && before.storyPrompt?.trim() ? { lastAutoScript: before.storyPrompt } : {};
}

/** Every version of the same post, the original first. */
export function versionsOf(project, all) {
  const root = versionRoot(project);
  const group = all.filter((p) => p.id === root || p.versionOf === root);
  return group.length > 1 ? group.sort((a, b) => (b.id === root) - (a.id === root) || a.createdAt.localeCompare(b.createdAt)) : [];
}

// Belongs to one build, so a new version starts without it.
const FRESH = ["id", "dir", "plan", "createdAt", "updatedAt", "status", "previewFrames", "outputSlides", "draftUrl", "finalUrl", "coverUrl", "providerUsed", "voicePending", "versionError", "lastAutoScript", "media", "review", "fixedFrom", "renderedMuted", "recorded", "recordedFrom", "changes", "buildNote", "photosUsed"];

function copyMedia(src, dest) {
  const swap = (url) => (typeof url === "string" ? url.replace(`/media/projects/${src.id}/`, `/media/projects/${dest.id}/`) : url);
  const copy = (file, folder) => {
    if (!file || !fs.existsSync(file)) return file;
    const to = path.join(dest.dir, folder, path.basename(file));
    fs.copyFileSync(file, to);
    return to;
  };
  return (src.media || []).map((m) => {
    if (m.thumbUrl) copy(path.join(src.dir, "thumbs", path.basename(m.thumbUrl)), "thumbs");
    return { ...m, path: copy(m.path, "media"), ...(m.rawPath ? { rawPath: copy(m.rawPath, "media") } : {}), url: swap(m.url), thumbUrl: swap(m.thumbUrl) };
  });
}

/** A copy that keeps the script and storyboard, for correcting them. Gemini makes the fixes: Claude is only for planning. */
export function createFixCopy(projectId) {
  const src = getProject(projectId);
  if (!src) throw new Error("Project not found");
  const made = createProject({ title: src.title, format: src.format, styleId: src.styleId, characterOverlay: src.characterOverlay });
  const dest = getProject(made.id);
  const patch = Object.fromEntries(Object.entries(src).filter(([k]) => !FRESH.includes(k) || k === "lastAutoScript"));
  for (const f of ["plan.json", "raw-plan.json"]) {
    if (fs.existsSync(path.join(src.dir, f))) fs.copyFileSync(path.join(src.dir, f), path.join(dest.dir, f));
  }
  return saveProjectMeta(dest.id, { ...patch, media: copyMedia(src, dest), versionOf: versionRoot(src), fixedFrom: src.id, buildWith: { ai: "gemini", model: "auto" } });
}

/** The owner's own recording of a hands-free post: same words and scenes, their video and voice. The hands-free one stays. */
export function createRecordedVersion(projectId, file) {
  const src = getProject(projectId);
  if (!fs.existsSync(path.join(src?.dir || "", "raw-plan.json"))) throw new Error("Make the hands-free version first.");
  const made = createProject({ title: src.title, format: src.format, styleId: src.styleId, characterOverlay: src.characterOverlay });
  const dest = getProject(made.id);
  const patch = Object.fromEntries(Object.entries(src).filter(([k]) => !FRESH.includes(k)));
  for (const f of ["plan.json", "raw-plan.json"]) if (fs.existsSync(path.join(src.dir, f))) fs.copyFileSync(path.join(src.dir, f), path.join(dest.dir, f));
  const to = path.join(dest.dir, "media", path.basename(file));
  fs.renameSync(file, to);
  return saveProjectMeta(dest.id, { ...patch, media: copyMedia(src, dest), versionOf: versionRoot(src), recorded: path.basename(to), recordedFrom: src.id, audioMode: "voiceover", mutedVoices: [], providerUsed: src.providerUsed });
}

/**
 * Copies the idea, edit brief, settings and clips into a new project that the chosen AI will build.
 * The new AI writes its own script, unless the owner wrote or changed the script, or recorded their voice for it.
 */
export function createVersion(projectId, choice) {
  const src = getProject(projectId);
  if (!src) throw new Error("Project not found");
  const buildWith = cleanChoice(choice);
  if (!buildWith) throw new Error("Pick an AI and a model first.");
  if (src.recorded) throw new Error("This version is your own recording. Make the new one from the hands-free version.");
  if (!src.storyIdea?.trim() && !src.storyPrompt?.trim()) throw new Error("Write an idea or a script first.");
  const made = createProject({ title: src.title, format: src.format, styleId: src.styleId, characterOverlay: src.characterOverlay });
  const dest = getProject(made.id);
  const patch = Object.fromEntries(Object.entries(src).filter(([k]) => !FRESH.includes(k)));
  const recorded = (src.media || []).some((m) => m.role === "voiceover" || m.role === "line_vo");
  const words = (s) => String(s || "").replace(/\s+/g, " ").trim();
  // Without a record of what the AI wrote, only a planned post's script is surely the AI's: anything else may be typed by hand.
  const ownScript = src.lastAutoScript ? words(src.storyPrompt) !== words(src.lastAutoScript) : !src.planItemId;
  if (src.storyIdea?.trim() && !recorded && !ownScript && !src.scriptLocked) patch.storyPrompt = ""; // approved words stay
  // The caption is rewritten with the new script, unless the owner wrote it.
  if (src.lastAutoCaption && src.postCaption === src.lastAutoCaption) {
    const footer = getPage(src.pageId)?.captionFooter;
    patch.postCaption = footer ? `\n\n${footer}` : "";
    patch.lastAutoCaption = "";
    patch.lastAutoCaptionSource = "";
  }
  return saveProjectMeta(dest.id, { ...patch, media: copyMedia(src, dest), versionOf: versionRoot(src), buildWith });
}
