// Older videos of a post.
// Before anything replaces a finished video or its slides, it is kept in <project>/history/<time>/ with the scenes, voice, script and settings
// that made it, so going back to it also makes the right HD export. Nothing here is ever deleted by the app, except with the whole project.
import fs from "node:fs";
import path from "node:path";
import { getPage } from "./pages.mjs";
import { EXPORT_ROOT, safeJoin, sanitizeSlug } from "./paths.mjs";
import { getProject, saveProjectMeta } from "./projects.mjs";

const fsp = fs.promises;
const HISTORY = "history";
// The post itself, not one of its videos: going back never touches these.
const STAYS = new Set(["id", "dir", "plan", "title", "media", "planItemId", "pageId", "versionOf", "createdAt", "updatedAt", "changes", "versionError", "fixedFrom"]);
const PLANS = ["plan.json", "raw-plan.json"];

const fileOf = (url) => { try { return path.basename(decodeURIComponent(String(url || "").split("?")[0])); } catch { return ""; } };
const videosOf = (p) => [p.finalUrl, p.draftUrl].filter(Boolean).map(fileOf);
/** What tells one finished result from another. "" = nothing finished. */
const keyOf = (p) => (["carousel", "photo-post"].includes(p.format) ? (p.outputSlides || [])[0]?.url || "" : videosOf(p).join("+"));

function entries(dir) {
  const root = path.join(dir, HISTORY);
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter((d) => /^\d+$/.test(d)).flatMap((id) => {
    try { return [{ ...JSON.parse(fs.readFileSync(path.join(root, id, "entry.json"), "utf8")), id }]; } catch { return []; }
  });
}

/** Keeps what is finished now, unless it is kept already. Throws when it can't, so the caller never replaces something that isn't safe. */
export async function keepCurrent(projectId, { now = Date.now() } = {}) {
  const proj = getProject(projectId);
  const key = proj && keyOf(proj);
  if (!key || entries(proj.dir).some((e) => e.key === key)) return null;
  const renders = path.join(proj.dir, "renders"), slides = ["carousel", "photo-post"].includes(proj.format);
  const files = (slides ? ["slides"] : [...new Set(videosOf(proj))]).filter((f) => fs.existsSync(path.join(renders, f)));
  if (!files.length) return null;
  // Slides are drawn together with their scenes. A video's scenes may already be newer than the video (frames_ready): then only the video is kept.
  const whole = (slides || proj.status !== "frames_ready") && fs.existsSync(path.join(proj.dir, "plan.json"));
  let id = now;
  while (fs.existsSync(path.join(proj.dir, HISTORY, String(id)))) id++;
  const to = path.join(proj.dir, HISTORY, String(id)), part = `${to}.part`;
  await fsp.rm(part, { recursive: true, force: true });
  await fsp.mkdir(part, { recursive: true });
  try {
    for (const f of [...files, "cover.png", ...(whole ? ["frames"] : [])]) if (fs.existsSync(path.join(renders, f))) await fsp.cp(path.join(renders, f), path.join(part, "renders", f), { recursive: true });
    if (whole) for (const f of ["build", ...PLANS]) if (fs.existsSync(path.join(proj.dir, f))) await fsp.cp(path.join(proj.dir, f), path.join(part, f), { recursive: true });
    const stamp = Number(/-(\d{13})\./.exec(files[0])?.[1] || /[?&]t=(\d{13})/.exec(key)?.[1]) || id;
    const meta = Object.fromEntries(Object.entries(proj).filter(([k]) => !STAYS.has(k)));
    fs.writeFileSync(path.join(part, "entry.json"), JSON.stringify({ key, madeAt: new Date(stamp).toISOString(), whole, final: Boolean(proj.finalUrl), files, meta }, null, 2));
    await fsp.rename(part, to);
  } catch (err) {
    await fsp.rm(part, { recursive: true, force: true }).catch(() => {});
    throw new Error(`The video you have now couldn't be kept, so nothing was replaced. ${String(err.message).slice(0, 160)}`);
  }
  return String(id);
}

/** For the list under the preview, newest first. The one on screen isn't in it. */
export function listOldVideos(project) {
  const dir = project.dir || getProject(project.id)?.dir;
  if (!dir) return [];
  const key = keyOf(project);
  return entries(dir).filter((e) => e.key !== key).sort((a, b) => b.madeAt.localeCompare(a.madeAt) || Number(b.id) - Number(a.id)).map((e) => {
    const slides = e.files[0] === "slides", at = `/media/projects/${project.id}/${HISTORY}/${e.id}/renders/`;
    const first = slides ? fileOf(e.meta.outputSlides?.[0]?.url) : "";
    return { id: e.id, madeAt: e.madeAt, whole: e.whole, kind: slides ? "slides" : e.final ? "final" : "draft", url: slides ? `${at}slides/${encodeURIComponent(first)}` : `${at}${encodeURIComponent(e.files[0])}` };
  });
}

/** Puts an older video back with everything that made it. The one it replaces is kept first. */
export async function goBackTo(projectId, id) {
  const proj = getProject(projectId);
  const entry = proj && entries(proj.dir).find((e) => e.id === String(id));
  if (!entry) throw new Error("That older video isn't there any more.");
  if (!entry.whole) throw new Error("Only the video itself was kept, not its scenes. You can still watch and download it.");
  await keepCurrent(projectId);
  const from = path.join(proj.dir, HISTORY, entry.id);
  for (const f of ["build", ...PLANS]) {
    await fsp.rm(path.join(proj.dir, f), { recursive: true, force: true });
    if (fs.existsSync(path.join(from, f))) await fsp.cp(path.join(from, f), path.join(proj.dir, f), { recursive: true });
  }
  for (const f of fs.readdirSync(path.join(from, "renders"))) {
    const to = path.join(proj.dir, "renders", f);
    if (["frames", "slides"].includes(f)) await fsp.rm(to, { recursive: true, force: true });
    await fsp.cp(path.join(from, "renders", f), to, { recursive: true, force: true });
  }
  const there = (url) => (url && fs.existsSync(path.join(proj.dir, "renders", fileOf(url))) ? url : null);
  // A setting that didn't exist then goes back to not being set.
  const gone = Object.fromEntries(Object.keys(proj).filter((k) => !STAYS.has(k) && !(k in entry.meta)).map((k) => [k, undefined]));
  return saveProjectMeta(projectId, { ...gone, ...entry.meta, draftUrl: there(entry.meta.draftUrl), finalUrl: there(entry.meta.finalUrl) });
}

/** Every HD export also lands in "final export", named after the post and the time, so no export replaces another. */
export function copyToExports(projectId) {
  const proj = getProject(projectId);
  const page = getPage(proj.pageId), title = sanitizeSlug(proj.title, "post"), d = new Date();
  const two = (n) => String(n).padStart(2, "0"), when = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}`;
  const dir = safeJoin(EXPORT_ROOT, sanitizeSlug(page?.handle || page?.name, "no-page"), title), name = `${title} ${when}`;
  const renders = path.join(proj.dir, "renders");
  const slides = (proj.outputSlides || []).map((s, i) => [path.join(renders, "slides", fileOf(s.url)), `${name} slide-${i + 1}.png`]);
  const files = ["carousel", "photo-post"].includes(proj.format) ? slides : [[path.join(renders, fileOf(proj.finalUrl)), `${name}.mp4`], [path.join(renders, "cover.png"), `${name} cover.png`]];
  if (!files.length || !fs.existsSync(files[0][0]) || !fs.statSync(files[0][0]).isFile()) return "";
  fs.mkdirSync(dir, { recursive: true });
  for (const [from, to] of files) if (fs.existsSync(from)) fs.copyFileSync(from, path.join(dir, to));
  return path.join(dir, files[0][1]);
}
