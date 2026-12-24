// Paper cutouts of the person in a project's own photos. Everything runs on this PC; the photos are never sent anywhere for this.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { runProcess } from "./media.mjs";
import { PYTHON_HELPERS_DIR } from "./paths.mjs";

export const MODELS_DIR = path.join(PYTHON_HELPERS_DIR, "models");
// Downloaded once, and checked, so a broken or changed file is never used.
const MODELS = [
  { file: "u2net_human_seg.onnx", url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2net_human_seg.onnx", sha256: "01eb6a29a5c4d8edb30b56adad9bb3a2a0535338e480724a213e0acfd2d1c73c" },
  { file: "isnet-general-use.onnx", url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx", sha256: "60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a" },
  { file: "face_detection_yunet_2023mar.onnx", url: "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx", sha256: "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4" },
];
const VERSION = 3; // raise it when person_cutout.py changes how cutouts look

export async function ensureModels(log) {
  fs.mkdirSync(MODELS_DIR, { recursive: true });
  for (const m of MODELS) {
    const to = path.join(MODELS_DIR, m.file);
    if (fs.existsSync(to)) continue;
    log("Downloading the cutout tool (only the first time)...");
    const res = await fetch(m.url, { signal: AbortSignal.timeout(300_000) });
    if (!res.ok) throw new Error(`The cutout tool couldn't be downloaded (${res.status}).`);
    const data = Buffer.from(await res.arrayBuffer());
    if (crypto.createHash("sha256").update(data).digest("hex") !== m.sha256) throw new Error("The cutout tool's download was damaged.");
    fs.writeFileSync(`${to}.part`, data);
    fs.renameSync(`${to}.part`, to);
  }
}

async function cutPeople(jobs, { dir, log }) {
  await ensureModels(log);
  const list = path.join(dir, "jobs.json");
  fs.writeFileSync(list, JSON.stringify(jobs));
  const { stdout } = await runProcess("python", [path.join(PYTHON_HELPERS_DIR, "person_cutout.py"), MODELS_DIR, list], { timeoutMs: 120_000 + jobs.length * 30_000 });
  return JSON.parse(stdout.trim().split(/\r?\n/).at(-1));
}

/**
 * Returns a Map: media id → { file, width, height, cutBottom } for every photo with a clean cutout.
 * Photos without one are simply missing, and are shown as framed photos. Made once per photo, then kept with the project.
 */
export async function ensureCutouts(proj, photos, { log = () => {}, cut = cutPeople } = {}) {
  const dir = path.join(proj.dir, "cutouts"), index = path.join(dir, "cutouts.json");
  fs.mkdirSync(dir, { recursive: true });
  let done = {};
  try { const saved = JSON.parse(fs.readFileSync(index, "utf8")); if (saved.version === VERSION) done = saved.photos; } catch { /* none yet */ }
  const fileOf = (id) => path.join(dir, `${path.basename(String(id))}.png`);
  const headOf = (id) => fileOf(id).replace(/\.png$/, "-head.png");
  const todo = photos.filter((m) => m.isImage && (!done[m.id] || (done[m.id].ok && !fs.existsSync(fileOf(m.id)))));
  if (todo.length) {
    log(`Cutting the person out of ${todo.length} photo${todo.length === 1 ? "" : "s"}...`);
    const made = await cut(todo.map((m) => ({ id: m.id, input: m.path, output: fileOf(m.id) })), { dir, log });
    for (const m of todo) done[m.id] = made[m.id] || { ok: false, why: "no answer" };
    fs.writeFileSync(index, JSON.stringify({ version: VERSION, photos: done }, null, 2));
  }
  return new Map(photos.filter((m) => done[m.id]?.ok).map((m) => [m.id, { file: fileOf(m.id), headFile: done[m.id].head && fs.existsSync(headOf(m.id)) ? headOf(m.id) : "", ...done[m.id] }]));
}
