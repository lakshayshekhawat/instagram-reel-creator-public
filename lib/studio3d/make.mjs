// Makes a 3D reel from a scene file and adds it as a new version of an existing post. The original isn't touched.
// Run from the project folder:  node lib/studio3d/make.mjs <scene name> <project id> [folder with ready voice lines]
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { extractCoverFrame, getVoiceClone, runProcess, synthesizeCharacterSpeech } from "../media.mjs";
import { BRAND_FONTS_DIR, GSAP_PATH, HERK_KIT_ROOT, HYPERFRAMES_MJS, SFX_DIR, STUDIO_ROOT } from "../paths.mjs";
import { getProject, saveProjectMeta, saveProjectPlan } from "../projects.mjs";
import { createVersion } from "../versions.mjs";
import { buildStudio3dPage } from "./build.mjs";

const TIMED = ["start", "end", "speechStart", "speechEnd", "words"];
const KOKORO = { narrator: ["af_heart", "1.12"], claude: ["bm_george", "0.95"] };

export async function makeStudio3d({ sceneName, projectId, linesDir = "", log = console.log }) {
  const scene = (await import(pathToFileURL(path.join(STUDIO_ROOT, "lib", "studio3d", "scenes", `${path.basename(sceneName)}.mjs`)))).default;
  const source = getProject(projectId);
  if (!source) throw new Error("Project not found");
  if (!getVoiceClone(source.voiceAlex)) throw new Error("The cloned voice for this post is missing. Pick a voice first.");

  const proj = createVersion(projectId, { ai: "claude", model: "opus" });
  const work = path.join(proj.dir, "studio3d");
  fs.mkdirSync(work, { recursive: true });
  fs.writeFileSync(path.join(work, "beats.json"), JSON.stringify(scene.beats), "utf8");

  for (const [i, b] of scene.beats.entries()) {
    if (!b.say) continue;
    const out = path.join(work, `line_${i}.wav`);
    const ready = linesDir && path.join(linesDir, `line_${i}.wav`);
    log(`Voice line ${i + 1} of ${scene.beats.length}`);
    if (ready && fs.existsSync(ready)) fs.copyFileSync(ready, out);
    else if (b.voice === "alex") await synthesizeCharacterSpeech(b.say, out, { voiceId: source.voiceAlex });
    else await runProcess("node", [HYPERFRAMES_MJS, "tts", b.say, "-v", KOKORO[b.voice][0], "-s", KOKORO[b.voice][1], "-o", out], { cwd: HERK_KIT_ROOT, timeoutMs: 120_000 });
  }
  await runProcess("python", [path.join(STUDIO_ROOT, "python", "studio3d_voice.py"), work], { timeoutMs: 300_000, onLine: log });

  const timed = JSON.parse(fs.readFileSync(path.join(work, "timed.json"), "utf8"));
  const beats = scene.beats.map((b, i) => ({ ...b, ...Object.fromEntries(TIMED.map((k) => [k, timed.beats[i][k]])) }));
  const buildDir = path.join(work, "page");
  const { totalDurationSec } = buildStudio3dPage({ scene: { ...scene, beats }, buildDir, id: `${sceneName}-3d`, mouth: timed.mouth, gsapPath: GSAP_PATH, fontsDir: BRAND_FONTS_DIR, sfxDir: SFX_DIR });
  fs.copyFileSync(path.join(work, "voice.wav"), path.join(buildDir, "assets", "voice.wav"));

  const stamp = Date.now();
  const file = path.join(proj.dir, "renders", `final-${stamp}.mp4`);
  await runProcess("node", [HYPERFRAMES_MJS, "render", buildDir, "--quality", "high", "--low-memory-mode", "--workers", "1", "--output", file], { cwd: HERK_KIT_ROOT, timeoutMs: 1_800_000, onLine: (l) => /\d+%/.test(l) && log(l.trim()) });
  const coverSec = beats[scene.cover.beat].start + scene.cover.at;
  await extractCoverFrame(file, path.join(proj.dir, "renders", "cover.png"), coverSec);

  saveProjectPlan(proj.id, {
    title: scene.title,
    totalDurationSec,
    hook: beats[0].say,
    coverHint: { timeSec: coverSec, headline: beats[0].sticker },
    beats: beats.map((b) => ({ startSec: b.start, endSec: b.end, speechStartSec: b.speechStart, speechEndSec: b.speechEnd ?? b.end, speaker: b.voice || "announcement", spokenLine: b.say || "", silent: !b.say })),
  });
  const url = `/media/projects/${proj.id}/renders/${path.basename(file)}?t=${stamp}`;
  saveProjectMeta(proj.id, {
    storyPrompt: beats.filter((b) => b.say).map((b) => `${{ alex: "Me", claude: "Claude", narrator: "Narrator" }[b.voice]}: ${b.say}`).join("\n"),
    postCaption: scene.caption || source.postCaption,
    providerUsed: scene.madeBy,
    status: "exported",
    // Both point at the full-quality file, so exporting never redraws this in the flat 2D style.
    draftUrl: url,
    finalUrl: url,
    coverUrl: `/media/projects/${proj.id}/renders/cover.png?t=${stamp}`,
    voicePending: false,
    versionError: "",
  });
  return { projectId: proj.id, file, totalDurationSec };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [sceneName, projectId, linesDir] = process.argv.slice(2);
  console.log(await makeStudio3d({ sceneName, projectId, linesDir }));
}
