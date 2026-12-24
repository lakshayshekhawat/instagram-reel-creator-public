// What the owner asked for under "Want changes?", and what came of each request. Kept on the project, so it survives a restart.
import crypto from "node:crypto";
import { getProject, listProjects, saveProjectMeta } from "./projects.mjs";

const KEEP = 40;
const list = (x, max = 8) => (Array.isArray(x) ? x : x ? [x] : []).map((s) => String(s || "").trim().slice(0, 400)).filter(Boolean).slice(0, max);

export function startChange(projectId, { request, target }) {
  const entry = { id: crypto.randomUUID().slice(0, 8), request: String(request).slice(0, 4000), target, status: "working", at: new Date().toISOString() };
  saveProjectMeta(projectId, { changes: [...(getProject(projectId).changes || []), entry].slice(-KEEP) });
  return entry.id;
}

export function finishChange(projectId, id, patch) {
  const project = getProject(projectId);
  if (!project?.changes?.some((c) => c.id === id)) return;
  saveProjectMeta(projectId, { changes: project.changes.map((c) => (c.id === id ? { ...c, ...patch, doneAt: new Date().toISOString() } : c)) });
}

/** The queue is only in memory: anything still "working" when the app starts was cut off. */
export function closeCutOffChanges() {
  for (const p of listProjects()) {
    if (p.changes?.some((c) => c.status === "working")) saveProjectMeta(p.id, { changes: p.changes.map((c) => (c.status === "working" ? { ...c, status: "failed", error: "Reel Studio was closed before this finished. Send it again." } : c)) });
  }
}

const NOTES = ["reply", "done", "notDone", "noteToUser", "cast"];

/** Splits the AI's answer into the new plan and what it says about it. Its remarks must never count as a change to the plan. */
export function readRevision(data) {
  const wrapped = data?.plan && typeof data.plan === "object" && !Array.isArray(data.plan);
  const plan = { ...(wrapped ? data.plan : data) };
  const say = wrapped ? { ...plan, ...data } : plan;
  const note = { done: list(say.done), notDone: list([...list(say.notDone), ...list(say.noteToUser), ...list(say.reply)]), cast: String(say.cast || "") };
  for (const k of NOTES) delete plan[k];
  return { plan, note };
}

const str = (x) => JSON.stringify(x ?? null);
/** What is different between two plans, in plain words, found by comparing them rather than by asking the AI. */
export function planChanges(before, after) {
  const key = ["beats", "slides", "shots", "scenes"].find((k) => Array.isArray(after?.[k]));
  if (!key) return str(before) === str(after) ? [] : ["The plan changed."];
  const a = before?.[key] || [], b = after[key], unit = key === "slides" ? "Slide" : "Scene", out = [];
  if (a.length !== b.length) out.push(`${a.length} ${unit.toLowerCase()}s became ${b.length}.`);
  const parts = [
    ["words", ["spokenLine", "speaker", "caption", "headline", "body", "subline"]],
    ["photos", ["mediaIds", "mediaId", "framedIds"]],
    ["drawing", ["prop", "propText", "stickers", "scene", "heroSticker", "props", "backdrop", "pose", "face", "textStyle", "object", "wear", "enter", "act", "frame"]],
    ["timing", ["durationSec", "pauseAfterSec", "startSec"]],
  ];
  if (a.length === b.length) b.forEach((x, i) => {
    const hit = parts.filter(([, keys]) => keys.some((k) => str(a[i]?.[k]) !== str(x?.[k]))).map(([name]) => name);
    if (hit.length) out.push(`${unit} ${i + 1}: new ${hit.join(", ")}.`);
  });
  if ((before?.bobblehead !== false) !== (after.bobblehead !== false)) out.push(after.bobblehead === false ? "The bobblehead is gone." : "The bobblehead is back.");
  for (const [k, name] of [["sfxCues", "Sound effects changed."], ["coverHint", "The cover changed."], ["postCaption", "The post caption changed."]]) if (str(before?.[k]) !== str(after?.[k])) out.push(name);
  return out.slice(0, 20);
}
