import fs from "node:fs";
import path from "node:path";
import { STYLES_DIR, sanitizeSlug, safeJoin } from "./paths.mjs";
import { analyzeVideoLocal, analyzeImageLocal, probeMedia } from "./media.mjs";
import { analyzeStyleWithAi } from "./gemini.mjs";
import { engineOrder, runWithAi } from "./ai-router.mjs";
import { analyzeStyleOffline } from "./local-ai.mjs";

const BUILTIN_STYLES = [
  {
    id: "paper-grid-action",
    bestFor: "Training logs and step-by-step reels from your own clips.",
    builtin: true,
    category: "standard",
    mediaMode: "media",
    name: "Paper Grid & Bold Captions",
    description: "Full-screen footage with cream paper-grid hook/stat cards, yellow marker highlights, and bold outlined captions.",
    palette: {
      bg: "#0b0d10",
      primaryText: "#FFFFFF",
      accent: "#FFD400",
      outline: "#000000",
      cardBg: "#efe9dc",
      cardText: "#17130e",
      cardBorder: "#f26a1b",
    },
    typography: {
      displayFont: "Montserrat",
      bodyFont: "Montserrat",
      uppercaseHeadlines: true,
      captionStyle: "outline",
      captionPosition: "lower-third",
      captionSizePx: 54,
    },
    pacing: {
      hookDurationSec: 1.8,
      minShotSec: 1.2,
      maxShotSec: 2.8,
      punchIn: true,
      photoMotion: "zoom-in",
      transitionStyle: "hard-cut",
    },
    cards: {
      variant: "paper-grid",
      types: ["hook", "chapter", "stat", "takeaway"],
      position: "upper",
    },
    colorGrade: "eq=contrast=1.12:saturation=1.22:gamma=0.97,unsharp=5:5:0.6",
    audio: { maxSfx: 6, musicDuckVolume: 0.22 },
    rules: [
      "Open with a 1.8s physical hook and paper-grid hook card",
      "Keep footage full-screen 1080x1920 with subtle 5% punch-in on longer shots",
      "Highlight 1 key word per caption line",
    ],
  },
  {
    id: "clean-creator-story",
    bestFor: "Calm day-in-the-life reels with tidy cards.",
    builtin: true,
    category: "standard",
    mediaMode: "media",
    name: "Clean Creator Story & Pills",
    description: "Bright editorial story style with clean borderless cards, rounded pill captions, and crisp ~1.5s cuts.",
    palette: {
      bg: "#14110f",
      primaryText: "#FFFFFF",
      accent: "#FF5FA2",
      outline: "#17130e",
      cardBg: "#FAF3EB",
      cardText: "#1C1917",
      cardBorder: "#C87D55",
    },
    typography: {
      displayFont: "Montserrat",
      bodyFont: "Montserrat",
      uppercaseHeadlines: false,
      captionStyle: "pill",
      captionPosition: "lower-third",
      captionSizePx: 48,
    },
    pacing: {
      hookDurationSec: 1.6,
      minShotSec: 1.0,
      maxShotSec: 2.2,
      punchIn: true,
      photoMotion: "pan-right",
      transitionStyle: "hard-cut",
    },
    cards: {
      variant: "clean-editorial",
      types: ["hook", "chapter", "stat", "takeaway"],
      position: "upper",
    },
    colorGrade: "eq=contrast=1.06:saturation=1.14:gamma=1.01",
    audio: { maxSfx: 6, musicDuckVolume: 0.24 },
    rules: [
      "Open with a direct story hook in the first 1.6s",
      "Use clean pill captions and quick story-driven B-roll cuts",
    ],
  },
  {
    "id": "handwritten-vlog",
    "bestFor": "Personal, diary-style reels from your clips.",
    "builtin": true,
    "category": "standard",
    "mediaMode": "media",
    "name": "Handwritten Vlog",
    "description": "Your footage like a page from a diary: soft serif captions, with the word that matters scribbled over them in handwriting.",
    "palette": {
      "bg": "#1c1713",
      "primaryText": "#FFFDF8",
      "accent": "#ff7a59",
      "outline": "#1c1713",
      "cardBg": "#fffaf0",
      "cardText": "#231c19",
      "cardBorder": "#ff7a59"
    },
    "typography": {
      "displayFont": "Newsreader",
      "bodyFont": "Newsreader",
      "uppercaseHeadlines": false,
      "captionStyle": "handwritten",
      "captionPosition": "lower-third",
      "captionSizePx": 68
    },
    "pacing": {
      "hookDurationSec": 1.8,
      "minShotSec": 1.4,
      "maxShotSec": 3.0,
      "punchIn": true,
      "photoMotion": "pan-right",
      "transitionStyle": "hard-cut"
    },
    "cards": {
      "variant": "paper-grid",
      "types": [
        "hook",
        "chapter",
        "stat",
        "takeaway"
      ],
      "position": "upper"
    },
    "colorGrade": "eq=contrast=1.03:saturation=1.06:gamma=1.03",
    "audio": {
      "maxSfx": 6,
      "musicDuckVolume": 0.22
    },
    "rules": [
      "Personal and warm: sounds like a diary, never like an advert",
      "Let one honest moment hold a little longer",
      "One scribbled word per caption: the word that carries the feeling"
    ]
  },
  {
    "id": "loud-zine",
    "bestFor": "Hot takes and fast, punchy gym reels.",
    "builtin": true,
    "category": "standard",
    "mediaMode": "media",
    "name": "Loud Zine",
    "description": "Cut-out block letters slapped over fast footage, like a punk zine. For hot takes, gym days and jokes.",
    "palette": {
      "bg": "#16120f",
      "primaryText": "#16120f",
      "accent": "#e3262e",
      "outline": "#16120f",
      "cardBg": "#ffd23d",
      "cardText": "#16120f",
      "cardBorder": "#e3262e"
    },
    "typography": {
      "displayFont": "Impact",
      "bodyFont": "Impact",
      "uppercaseHeadlines": true,
      "captionStyle": "zine",
      "captionPosition": "lower-third",
      "captionSizePx": 66
    },
    "pacing": {
      "hookDurationSec": 1.4,
      "minShotSec": 0.8,
      "maxShotSec": 2.0,
      "punchIn": true,
      "photoMotion": "zoom-in",
      "transitionStyle": "hard-cut"
    },
    "cards": {
      "variant": "paper-grid",
      "types": [
        "hook",
        "chapter",
        "stat",
        "takeaway"
      ],
      "position": "upper"
    },
    "colorGrade": "eq=contrast=1.2:saturation=1.3:gamma=0.98",
    "audio": {
      "maxSfx": 6,
      "musicDuckVolume": 0.22
    },
    "rules": [
      "Fast and cheeky: most shots under 1.5 seconds",
      "Hook is a hot take or a dare",
      "2-4 words on screen at a time"
    ]
  },
  {
    id: "paper-cut-slides",
    bestFor: "Carousels that match your paper-cut reels.",
    builtin: true,
    category: "standard",
    mediaMode: "character",
    slidesOnly: true,
    name: "Paper-Cut Slides",
    description: "The look of your paper-cut reels as swipe slides: your cutout with its real face and clothes, photographed places, real objects, pinned posters and labels.",
    palette: { bg: "#efe6d6", primaryText: "#1d1a17", accent: "#d3201f", outline: "#fffdf8", cardBg: "#fbf3e0", cardText: "#1d1a17", cardBorder: "#ffd94a" },
    typography: { displayFont: "Montserrat", bodyFont: "Montserrat", uppercaseHeadlines: false, captionStyle: "tape-top", captionPosition: "top", captionSizePx: 46 },
    pacing: { hookDurationSec: 1.8, minShotSec: 1.4, maxShotSec: 2.8, punchIn: false, photoMotion: "zoom-in", transitionStyle: "hard-cut" },
    cards: { variant: "real-places", types: ["hook", "chapter", "stat", "takeaway"], position: "upper" },
    colorGrade: "",
    audio: { maxSfx: 6, musicDuckVolume: 0.22 },
    rules: [
      "One main thing per slide, big and clear, with empty space around it",
      "Slide 1 is calm: the cutout, a plain background and one poster",
      "Real photographed objects act out the line; text never covers the face",
    ],
  },
  {
    id: "scrapbook-sticker-character",
    bestFor: "Carousels and posts told by your cartoon self.",
    builtin: true,
    category: "standard",
    mediaMode: "character",
    name: "Scrapbook Sticker & Tape (Character)",
    description: "Uses your animated Alex character from the Gemini Pack on patterned paper backdrops with pink tape captions and coral headlines (no live photos).",
    palette: {
      bg: "#ebe5db",
      primaryText: "#2f231b",
      accent: "#e25845",
      outline: "#ffffff",
      cardBg: "#f2b5ae",
      cardText: "#2f231b",
      cardBorder: "#ffffff",
    },
    typography: {
      displayFont: "Montserrat",
      bodyFont: "Montserrat",
      uppercaseHeadlines: true,
      captionStyle: "tape-top",
      captionPosition: "top",
      captionSizePx: 46,
    },
    pacing: {
      hookDurationSec: 1.8,
      minShotSec: 1.4,
      maxShotSec: 2.8,
      punchIn: false,
      photoMotion: "zoom-in",
      transitionStyle: "hard-cut",
    },
    cards: {
      variant: "scrapbook-sticker-character",
      types: ["hook", "chapter", "stat", "takeaway"],
      position: "upper",
    },
    colorGrade: "",
    audio: { maxSfx: 6, musicDuckVolume: 0.22 },
    rules: [
      "Show only your animated character on patterned scrapbook paper (never combine with live photos)",
      "Place short captions on pink masking-tape strips near the top",
      "Use bold coral-red headlines with thick white sticker outlines",
    ],
  },
];

// Kept completely separate from Saved Styles — used exclusively by the Create AI Video tab
const AI_VIDEO_STYLES = [
  {
    id: "gemini-pack-3d",
    bestFor: "AI videos: a 3D sketch with you and Claude.",
    builtin: true,
    category: "ai-video",
    mediaMode: "character",
    name: "Low-Poly 3D Studio (Gemini Pack)",
    description: "Dedicated AI Video style with animated Alex & Claude characters in a dark navy low-poly studio, yellow taped sticker headlines, and 2–4 word yellow captions.",
    palette: {
      bg: "#0c1c36",
      primaryText: "#FFD400",
      accent: "#f97316",
      outline: "#000000",
      cardBg: "#13294b",
      cardText: "#FFD400",
      cardBorder: "#f97316",
    },
    typography: {
      displayFont: "Montserrat",
      bodyFont: "Montserrat",
      uppercaseHeadlines: true,
      captionStyle: "outline",
      captionPosition: "lower-third",
      captionSizePx: 54,
    },
    pacing: {
      hookDurationSec: 2.0,
      minShotSec: 1.5,
      maxShotSec: 3.0,
      punchIn: true,
      photoMotion: "zoom-in",
      transitionStyle: "hard-cut",
    },
    cards: {
      variant: "gemini-pack-3d",
      types: ["hook", "chapter", "stat", "takeaway"],
      position: "upper",
    },
    colorGrade: "",
    audio: { maxSfx: 5, musicDuckVolume: 0.18 },
    rules: [
      "Animated Alex & Claude characters only in a dark navy low-poly studio (never live photos)",
      "Alternate foreground close-ups & two-shots with camera push-in on active speaker",
      "Taped bold yellow sticker keyword headlines with thick dark outline and 2–4 word yellow captions",
    ],
  },
];

// Dedicated to the Create Paper-Cut tab — multi-scene animated scrapbook & paper-cutout stories
const PAPER_CUT_STYLES = [
  {
    id: "paper-cut-story",
    bestFor: "Paper-cut reels. Pick a look below it.",
    builtin: true,
    category: "paper-cut",
    mediaMode: "hybrid",
    name: "Paper-Cutout Scrapbook Story",
    description:
      "Multi-scene animated paper-cutout reels (gingham clipboard, sunburst swirls, crumpled kraft, graph paper, yellow arch) with kinetic text, paper props, optional photos/clips, and voiceover.",
    palette: {
      bg: "#f4efe6",
      primaryText: "#111827",
      accent: "#f97316",
      outline: "#ffffff",
      cardBg: "#fffdf9",
      cardText: "#111827",
      cardBorder: "#d6c8b6",
    },
    typography: {
      displayFont: "Montserrat",
      bodyFont: "Montserrat",
      uppercaseHeadlines: true,
      captionStyle: "paper-kinetic",
      captionPosition: "center",
      captionSizePx: 54,
    },
    pacing: {
      hookDurationSec: 2.2,
      minShotSec: 1.8,
      maxShotSec: 4.5,
      punchIn: false,
      photoMotion: "zoom-in",
      transitionStyle: "paper-slide",
    },
    cards: {
      variant: "paper-cut-story",
      types: ["clipboard-note", "sunburst-swirl", "paper-grid-stamp", "crumpled-kraft", "arch-checkerboard", "clothesline-frame"],
      position: "center",
    },
    colorGrade: "eq=contrast=1.03:saturation=1.06:gamma=1.02",
    audio: { maxSfx: 6, musicDuckVolume: 0.18 },
    rules: [
      "Works with zero photos/clips using rotating textured paper scenes, cutout props, and kinetic typography",
      "Optionally weave uploaded photos/clips into 2x2 photo grids or taped scrapbook frames",
      "Never use AI-warped moving faces/bodies — keep optional characters as crisp paper-cutout stickers",
    ],
  },
];

export function buildTokensCss(style) {
  const p = style.palette || {};
  const t = style.typography || {};
  return `/* Auto-generated style tokens for ${style.name} */
:root {
  --style-bg: ${p.bg || "#0b0d10"};
  --style-text: ${p.primaryText || "#FFFFFF"};
  --style-accent: ${p.accent || "#FFD400"};
  --style-outline: ${p.outline || "#000000"};
  --style-card-bg: ${p.cardBg || "#efe9dc"};
  --style-card-text: ${p.cardText || "#17130e"};
  --style-card-border: ${p.cardBorder || "#f26a1b"};
  --style-font-display: "${t.displayFont || "Montserrat"}", "Montserrat", sans-serif;
  --style-font-body: "${t.bodyFont || "Montserrat"}", "Montserrat", sans-serif;
  --style-caption-size: ${Number(t.captionSizePx) || 54}px;
}
`;
}

export function ensureBuiltinStyles() {
  fs.mkdirSync(STYLES_DIR, { recursive: true });
  const allManaged = [...BUILTIN_STYLES, ...AI_VIDEO_STYLES, ...PAPER_CUT_STYLES];
  const activeBuiltinIds = new Set(allManaged.map((s) => s.id));
  // Remove retired built-in presets that were consolidated so the library stays clean
  for (const ent of fs.readdirSync(STYLES_DIR, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    const jp = path.join(STYLES_DIR, ent.name, "style.json");
    if (!fs.existsSync(jp)) continue;
    try {
      const data = JSON.parse(fs.readFileSync(jp, "utf8"));
      if (data.builtin && !activeBuiltinIds.has(ent.name)) {
        fs.rmSync(path.join(STYLES_DIR, ent.name), { recursive: true, force: true });
      }
    } catch {
      // ignore
    }
  }
  for (const st of allManaged) {
    const dir = path.join(STYLES_DIR, st.id);
    const jsonPath = path.join(dir, "style.json");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(jsonPath, JSON.stringify(st, null, 2), "utf8");
    fs.writeFileSync(path.join(dir, "tokens.css"), buildTokensCss(st), "utf8");
  }

  // Keep Scrapbook (Photos) strictly free of character overlays, and populate Scrapbook (Character)
  const photoScrapChars = path.join(STYLES_DIR, "scrapbook-sticker", "assets", "characters");
  const charScrapChars = path.join(STYLES_DIR, "scrapbook-sticker-character", "assets", "characters");
  const g3dChars = path.join(STYLES_DIR, "gemini-pack-3d", "assets", "characters");
  fs.mkdirSync(charScrapChars, { recursive: true });

  if (fs.existsSync(photoScrapChars)) {
    for (const f of fs.readdirSync(photoScrapChars)) {
      const src = path.join(photoScrapChars, f);
      const dst = path.join(charScrapChars, f);
      if (fs.statSync(src).isFile() && !fs.existsSync(dst)) {
        fs.copyFileSync(src, dst);
      }
    }
    fs.rmSync(photoScrapChars, { recursive: true, force: true });
  }
  const paperCutChars = path.join(STYLES_DIR, "paper-cut-story", "assets", "characters");
  fs.mkdirSync(paperCutChars, { recursive: true });
  if (fs.existsSync(g3dChars)) {
    for (const f of fs.readdirSync(g3dChars)) {
      if (!/^alex-.*\.(png|webp|jpg)$/i.test(f)) continue;
      const src = path.join(g3dChars, f);
      const dst = path.join(charScrapChars, f);
      if (!fs.existsSync(dst)) {
        fs.copyFileSync(src, dst);
      }
      const dstPc = path.join(paperCutChars, f);
      if (!fs.existsSync(dstPc)) {
        fs.copyFileSync(src, dstPc);
      }
    }
  }
}

export function listStyles({ includeAiVideo = false } = {}) {
  ensureBuiltinStyles();
  const entries = fs.readdirSync(STYLES_DIR, { withFileTypes: true });
  const styles = [];
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const jsonPath = path.join(STYLES_DIR, ent.name, "style.json");
    if (!fs.existsSync(jsonPath)) continue;
    try {
      const data = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
      if (!includeAiVideo && (data.category === "ai-video" || data.category === "paper-cut")) continue;
      const assetsDir = path.join(STYLES_DIR, ent.name, "assets");
      const charsDir = path.join(assetsDir, "characters");
      const assetFiles = fs.existsSync(assetsDir)
        ? fs.readdirSync(assetsDir).filter((f) => f !== "characters")
        : [];
      const characters = fs.existsSync(charsDir)
        ? fs
            .readdirSync(charsDir)
            .filter((f) => /\.(png|webp|jpg)$/i.test(f))
            .map((f) => ({
              name: f.replace(/\.[^.]+$/, ""),
              url: `/media/styles/${ent.name}/assets/characters/${encodeURIComponent(f)}`,
            }))
        : [];
      styles.push({ ...data, id: data.id || ent.name, materialFiles: assetFiles, characters });
    } catch {
      // skip invalid
    }
  }
  return styles.sort((a, b) => Number(Boolean(b.builtin)) - Number(Boolean(a.builtin)) || a.name.localeCompare(b.name));
}

export function getAiVideoStyle() {
  return getStyle("gemini-pack-3d");
}

export function getPaperCutStyle() {
  return getStyle("paper-cut-story");
}

export function getStyle(styleId) {
  ensureBuiltinStyles();
  const slug = sanitizeSlug(styleId, "");
  if (!slug) return null;
  const dir = safeJoin(STYLES_DIR, slug);
  const jsonPath = path.join(dir, "style.json");
  if (!fs.existsSync(jsonPath)) return null;
  const data = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
  const assetsDir = path.join(dir, "assets");
  const charsDir = path.join(assetsDir, "characters");
  const assetFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];
  const characters = fs.existsSync(charsDir)
    ? fs
        .readdirSync(charsDir)
        .filter((f) => /\.(png|webp|jpg)$/i.test(f))
        .map((f) => ({
          name: f.replace(/\.[^.]+$/, ""),
          path: path.join(charsDir, f),
          url: `/media/styles/${slug}/assets/characters/${encodeURIComponent(f)}`,
        }))
    : [];
  return { ...data, id: slug, dir, assetsDir, materialFiles: assetFiles, characters };
}

export function saveStyle(styleInput, { draftDir = null } = {}) {
  ensureBuiltinStyles();
  const baseSlug = sanitizeSlug(styleInput.id || styleInput.name, "custom-style");
  let slug = baseSlug;
  let dir = safeJoin(STYLES_DIR, slug);

  // Avoid overwriting built-in styles when creating a new custom one unless explicitly updating same custom id
  if (!styleInput.overwrite && fs.existsSync(path.join(dir, "style.json"))) {
    const existing = JSON.parse(fs.readFileSync(path.join(dir, "style.json"), "utf8"));
    if (existing.builtin) {
      slug = `${baseSlug}-custom`;
      dir = safeJoin(STYLES_DIR, slug);
    }
  }

  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
  fs.mkdirSync(path.join(dir, "refs"), { recursive: true });

  const clean = {
    id: slug,
    builtin: Boolean(styleInput.builtin),
    name: String(styleInput.name || slug).trim(),
    description: String(styleInput.description || "").trim(),
    palette: styleInput.palette || BUILTIN_STYLES[0].palette,
    typography: styleInput.typography || BUILTIN_STYLES[0].typography,
    pacing: styleInput.pacing || BUILTIN_STYLES[0].pacing,
    cards: styleInput.cards || BUILTIN_STYLES[0].cards,
    colorGrade: typeof styleInput.colorGrade === "string" ? styleInput.colorGrade : "",
    audio: styleInput.audio || { maxSfx: 6, musicDuckVolume: 0.22 },
    rules: Array.isArray(styleInput.rules) ? styleInput.rules : [],
    updatedAt: new Date().toISOString(),
  };

  if (draftDir && fs.existsSync(draftDir)) {
    for (const sub of ["assets", "refs"]) {
      const srcSub = path.join(draftDir, sub);
      if (fs.existsSync(srcSub)) {
        for (const f of fs.readdirSync(srcSub)) {
          fs.copyFileSync(path.join(srcSub, f), path.join(dir, sub, f));
        }
      }
    }
  }

  fs.writeFileSync(path.join(dir, "style.json"), JSON.stringify(clean, null, 2), "utf8");
  fs.writeFileSync(path.join(dir, "tokens.css"), buildTokensCss(clean), "utf8");
  return getStyle(slug);
}

export function deleteStyle(styleId) {
  const st = getStyle(styleId);
  if (!st) return false;
  if (st.builtin) throw new Error("Built-in styles cannot be deleted");
  fs.rmSync(st.dir, { recursive: true, force: true });
  return true;
}

/**
 * Analyzes uploaded raw reference reels & materials in a temporary staging folder
 * and returns a proposed style blueprint + provider used.
 */
export async function analyzeReferenceForStyle({
  stagingDir,
  styleName,
  notes,
  config,
  log,
}) {
  const refsDir = path.join(stagingDir, "refs");
  const assetsDir = path.join(stagingDir, "assets");
  const refFiles = fs.existsSync(refsDir) ? fs.readdirSync(refsDir) : [];
  const assetFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];

  if (!refFiles.length && !assetFiles.length) {
    throw new Error("Please upload at least one reference reel or style material.");
  }

  const refAnalyses = [];
  for (const file of refFiles) {
    const full = path.join(refsDir, file);
    const info = await probeMedia(full);
    if (info.isImage) {
      log?.(`Inspecting reference image ${file}...`);
      const imgMetrics = await analyzeImageLocal(full);
      refAnalyses.push({
        filename: file,
        path: full,
        isImage: true,
        metrics: { duration: 0, cutCount: 0, avgShotSec: 2.0, ...imgMetrics },
      });
    } else {
      log?.(`Measuring cuts & colors in ${file}...`);
      const outDir = path.join(stagingDir, "analysis", path.basename(file, path.extname(file)));
      const metrics = await analyzeVideoLocal(full, outDir);
      refAnalyses.push({ filename: file, path: full, isImage: false, metrics });
    }
  }

  const materialFiles = [];
  for (const file of assetFiles) {
    const full = path.join(assetsDir, file);
    const info = await probeMedia(full);
    materialFiles.push({ filename: file, path: full, isImage: info.isImage });
  }

  if (engineOrder(config).length && refAnalyses.length) {
    try {
      const res = await runWithAi(config, (ai) => analyzeStyleWithAi({ ai, styleName, notes, refAnalyses, materialFiles, log }), { log: (m) => log?.(m) });
      return { ...res, refAnalyses };
    } catch (err) {
      log?.(`AI unavailable (${err.message}) Falling back to local analysis...`);
      if (config.mode === "gemini") throw err;
    }
  }

  log?.("Extracting style locally with scene & color analysis...");
  const offline = await analyzeStyleOffline({
    ollamaModel: config.ollamaModel,
    styleName,
    notes,
    refAnalyses,
  });
  return { ...offline, refAnalyses };
}
