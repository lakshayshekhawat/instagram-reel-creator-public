// Final posts. The owner makes a draft final, the app says when to post it, and they post it themselves (state "final", owner, 24 Dec 2026).
// Or, only when they tick it, the app posts it: instagram.com can't hold a post for later, so the app keeps it and shares it at its time .
// A post goes out once or not at all: anything unclear waits for the owner, and nothing is ever posted late by itself.
import fs from "node:fs";
import path from "node:path";
import { getPage } from "./pages.mjs";
import { exportFolder, getPlanItem, listPlan, localDate, needsAiLabel, savePlanItem } from "./planner.mjs";
import { getProject } from "./projects.mjs";

/** Later than this and the time is gone: the PC was off or asleep. */
export const LATE_MS = 15 * 60_000;
const MIN_AHEAD_MS = 60_000;
const MAX_AHEAD_MS = 75 * 86_400_000;
const HOLDS = ["final", "scheduled", "posting", "check"];
const SECOND_SLOT = "13:00"; // when the page's best time is gone or taken

/** Is this post waiting for its time, going out, or possibly out already? Then nothing about it may change. */
export const isHeld = (item) => HOLDS.includes(item?.schedule?.state);

const at = (date, time) => new Date(`${date}T${time}:00`);

/** The best free time for a post: the page's best time on its day, or the next one that is still to come. */
export function suggestTime(item, { now = new Date(), items = listPlan() } = {}) {
  const best = getPage(item.pageId)?.postTime || "19:30";
  const taken = items.filter((i) => i.pageId === item.pageId && i.id !== item.id && isHeld(i)).map((i) => Date.parse(i.schedule.at));
  const free = (d) => d - now > 10 * 60_000 && !taken.some((t) => Math.abs(t - d) < 2 * 3_600_000);
  const own = at(item.date, best);
  if (free(own)) return own.toISOString();
  for (let n = 0; n < 14; n++) {
    const day = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 12));
    const slot = [SECOND_SLOT, best].sort().map((t) => at(day, t)).find(free);
    if (slot && day >= item.date) return slot.toISOString();
  }
  return own.toISOString();
}

/** The owner made this version final, for this time. auto: the app posts it; otherwise they do. */
export function schedulePost(id, when, { now = Date.now(), auto = false } = {}) {
  const item = getPlanItem(id), project = item?.projectId ? getProject(item.projectId) : null;
  if (!item || !project) throw new Error("Make this post first.");
  if (item.status === "posted") throw new Error("This post is already on Instagram.");
  if (["posting", "check"].includes(item.schedule?.state)) throw new Error("This post may be on Instagram already. Look at the page first.");
  if (!getPage(item.pageId)?.handle) throw new Error("Give this page its Instagram handle first (Pages).");
  const time = Date.parse(when);
  if (!Number.isFinite(time)) throw new Error("Pick a day and a time.");
  if (time - now < MIN_AHEAD_MS) throw new Error("That time has passed. Pick a later one.");
  if (time - now > MAX_AHEAD_MS) throw new Error("Pick a day within the next 75 days.");
  return savePlanItem(id, { date: localDate(new Date(time)), schedule: { at: new Date(time).toISOString(), projectId: project.id, state: auto ? "scheduled" : "final", note: "", files: [] } });
}

export function cancelSchedule(id) {
  const item = getPlanItem(id);
  if (!item?.schedule) return item;
  if (item.schedule.state === "posting") throw new Error("It is being posted right now.");
  return savePlanItem(id, { schedule: null });
}

/** Remembers exactly which files go out, straight after the export. A later change to the post can't slip in. */
export function freezeFiles(id) {
  const item = getPlanItem(id), project = getProject(item.projectId);
  const slides = (project.outputSlides || []).length;
  const names = ["carousel", "photo-post"].includes(project.format) ? Array.from({ length: slides }, (_, i) => `slide-${i + 1}.png`) : ["video.mp4", "cover.png"];
  const from = exportFolder(item), to = path.join(project.dir, "scheduled");
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(to, { recursive: true });
  const files = [...names, "caption.txt"].filter((n) => fs.existsSync(path.join(from, n)));
  if (!files.includes("caption.txt") || !(files.includes("video.mp4") || (slides && files.filter((f) => /^slide/.test(f)).length === slides))) throw new Error("The finished files are missing. Export the post again.");
  for (const n of files) fs.copyFileSync(path.join(from, n), path.join(to, n));
  return savePlanItem(id, { schedule: { ...item.schedule, files, aiLabel: needsAiLabel(project) } });
}

/** After a restart: a post that was going out may be out. Only the owner can say. */
export function recoverPosting() {
  for (const i of listPlan()) if (i.schedule?.state === "posting") savePlanItem(i.id, { schedule: { ...i.schedule, state: "check", note: "The app closed while it was being posted." } });
}

/** Marks posts whose time went by while the PC was off, and returns the next one to share now, or null. */
export function nextDue({ now = Date.now(), items = listPlan() } = {}) {
  const due = [];
  for (const i of items) {
    if (i.schedule?.state !== "scheduled" || i.status === "posted") continue;
    const late = now - Date.parse(i.schedule.at);
    if (late > LATE_MS) savePlanItem(i.id, { schedule: { ...i.schedule, state: "missed", note: "The app wasn't running at that time, so it wasn't posted." } });
    else if (late >= 0) due.push(i);
  }
  return due.sort((a, b) => a.schedule.at.localeCompare(b.schedule.at))[0] || null;
}

/** Shares one post now and writes down what came of it. */
export async function shareNow(id, { share }) {
  const item = getPlanItem(id);
  if (item?.schedule?.state !== "scheduled") return item;
  const schedule = { ...item.schedule };
  const project = getProject(schedule.projectId);
  const dir = project ? path.join(project.dir, "scheduled") : "";
  if (!schedule.files?.length || !schedule.files.every((n) => fs.existsSync(path.join(dir, n)))) return savePlanItem(id, { schedule: { ...schedule, state: "missed", note: "Its finished files weren't ready in time." } });
  // Written down first: if the app dies from here on, it is never shared a second time.
  savePlanItem(id, { schedule: { ...schedule, state: "posting", note: "" } });
  let out;
  try {
    out = await share({ page: getPage(item.pageId), files: schedule.files.map((name) => ({ from: path.join(dir, name), name })), aiLabel: schedule.aiLabel === true });
  } catch (err) {
    out = { state: "unsure", note: err.message };
  }
  if (out.state === "posted") return savePlanItem(id, { status: "posted", postedAt: new Date().toISOString(), schedule: { ...schedule, state: "posted", link: out.link, note: "" } });
  return savePlanItem(id, { schedule: { ...schedule, state: out.state === "stopped" ? "missed" : "check", signIn: out.kind === "ig-signed-out", note: String(out.note || "").slice(0, 300) } });
}
