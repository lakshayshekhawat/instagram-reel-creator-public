import { SLIDE_SHAPE } from "./cut-slides.mjs";
import { ACT_RULES, CAST_RULES } from "./act.mjs";
import { SCRIPT_REF } from "./screen-refs.mjs";
import { collageDirections, isCollageTheme, VOICE_ACTING, VOICE_WRITING } from "./collage.mjs";
import fs from "node:fs";
import path from "node:path";
import { CAPTION_PROMPT_SNIPPET } from "./post-caption.mjs";
import { generateJsonWithClaude } from "./claude-cli.mjs";
import { guideRules, THREE_ASKS } from "./guides.mjs";
import { lessonsText } from "./lessons.mjs";
import { readRevision } from "./changes.mjs";
import { isLabelled, SCRIPT_RULES } from "./script-format.mjs";
import { claudeImageBlocks } from "./stills.mjs";
import { ANTIGRAVITY, findAntigravityExe, generateJsonWithAntigravity } from "./antigravity-cli.mjs";

const API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const UPLOAD_BASE = "https://generativelanguage.googleapis.com/upload/v1beta";

const MIME_BY_EXT = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
};

function guessMime(filePath) {
  return MIME_BY_EXT[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

async function fetchWithRetry(url, options = {}, retries = 2) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...options,
        signal: options.signal || AbortSignal.timeout(120_000),
      });
      if ((res.status === 429 || res.status === 503) && attempt < retries) {
        const waitMs = 1500 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
      }
    }
  }
  throw lastErr || new Error("Gemini request failed");
}

const PREFERRED_MODEL_PATTERNS = [
  "gemini-helium",
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-3-flash",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "hydrogen",
  "flash",
];

export async function listGeminiModels(apiKey) {
  if (!apiKey) throw new Error("Missing Gemini API key");
  const res = await fetchWithRetry(`${API_BASE}/models?key=${encodeURIComponent(apiKey)}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `Gemini API returned ${res.status}`);
  }
  const models = (data.models || [])
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
    .map((m) => ({
      name: m.name.replace(/^models\//, ""),
      displayName: m.displayName || m.name,
      description: m.description || "",
    }));
  return models;
}

/** Usable text models for this key, best first (the chosen one first, then the preferred list). */
export async function rankFreeModels(apiKey, preferred = "auto") {
  const models = (await listGeminiModels(apiKey)).filter((m) => {
    const n = m.name.toLowerCase();
    return !n.includes("tts") && !n.includes("image") && !n.includes("embed") && !n.includes("audio") && !n.includes("live");
  });
  const order = [];
  const add = (name) => {
    if (name && !order.includes(name)) order.push(name);
  };
  if (preferred && preferred !== "auto") add(models.find((m) => m.name === preferred)?.name);
  for (const pat of PREFERRED_MODEL_PATTERNS) {
    for (const m of models) if (m.name.toLowerCase().includes(pat)) add(m.name);
  }
  return order;
}

export function isQuotaError(err) {
  return /quota|exceeded|rate.?limit|429|resource.?exhausted/i.test(String(err?.message || err || ""));
}

// How many other models to try when one model's free quota is used up.
const MAX_MODEL_FALLBACKS = 3;
// After a fallback succeeds, use that model first for a while instead of re-hitting the exhausted ones.
const FALLBACK_MEMORY_MS = 60 * 60 * 1000;
let fallbackModel = { name: "", until: 0 };

export async function pickBestFreeModel(apiKey, preferred = "auto") {
  const models = await listGeminiModels(apiKey);
  if (!models.length) {
    throw new Error("No Gemini generateContent models available for this key");
  }
  if (preferred && preferred !== "auto") {
    const exact = models.find((m) => m.name === preferred);
    if (exact) return exact.name;
  }
  for (const pat of PREFERRED_MODEL_PATTERNS) {
    const hit = models.find(
      (m) => m.name.toLowerCase().includes(pat) && !m.name.toLowerCase().includes("tts") && !m.name.toLowerCase().includes("image"),
    );
    if (hit) return hit.name;
  }
  return models[0].name;
}

export async function uploadFileToGemini(apiKey, filePath, displayName) {
  const stat = fs.statSync(filePath);
  const mimeType = guessMime(filePath);
  const startRes = await fetchWithRetry(`${UPLOAD_BASE}/files?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: {
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(stat.size),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: displayName || path.basename(filePath) } }),
  });
  if (!startRes.ok) {
    const txt = await startRes.text();
    throw new Error(`Gemini file upload start failed (${startRes.status}): ${txt.slice(0, 240)}`);
  }
  const uploadUrl = startRes.headers.get("x-goog-upload-url");
  if (!uploadUrl) throw new Error("Gemini upload URL missing in response");

  const fileBytes = fs.readFileSync(filePath);
  const finRes = await fetchWithRetry(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Length": String(stat.size),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: fileBytes,
    signal: AbortSignal.timeout(300_000),
  });
  const finData = await finRes.json();
  if (!finRes.ok) {
    throw new Error(finData?.error?.message || `Gemini upload finalize failed (${finRes.status})`);
  }
  let fileObj = finData.file || finData;

  // Poll until video processing finishes
  const startedAt = Date.now();
  while (fileObj.state === "PROCESSING") {
    if (Date.now() - startedAt > 180_000) {
      throw new Error("Timed out waiting for Gemini to process uploaded media");
    }
    await new Promise((r) => setTimeout(r, 2500));
    const checkRes = await fetchWithRetry(`${API_BASE}/${fileObj.name}?key=${encodeURIComponent(apiKey)}`);
    const checkData = await checkRes.json();
    fileObj = checkData.file || checkData;
  }
  if (fileObj.state === "FAILED") {
    throw new Error(`Gemini media processing failed for ${path.basename(filePath)}`);
  }
  return { uri: fileObj.uri, mimeType: fileObj.mimeType || mimeType, name: fileObj.name };
}

export async function deleteGeminiFile(apiKey, fileName) {
  if (!fileName) return;
  try {
    await fetch(`${API_BASE}/${fileName}?key=${encodeURIComponent(apiKey)}`, { method: "DELETE" });
  } catch {
    // non-fatal cleanup
  }
}

function parseGeminiJsonText(text) {
  const cleaned = String(text || "").replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(firstObject(match[0]));
    throw new Error("Gemini did not return valid JSON");
  }
}

/**
 * Free-tier limits are per model: when one model's quota is used up, the same request
 * is retried on the next-best model (up to MAX_MODEL_FALLBACKS more). Other errors are not retried here.
 */
export async function generateJsonWithGemini(opts) {
  // The owner picked this exact model: use it or say why not, never another one.
  if (opts.exact) return generateJsonOnModel({ ...opts, activeModel: opts.model });
  let candidates = [];
  try {
    candidates = await rankFreeModels(opts.apiKey, opts.model);
  } catch {
    candidates = [];
  }
  if (!candidates.length) return generateJsonOnModel({ ...opts, activeModel: await pickBestFreeModel(opts.apiKey, opts.model) });
  if (fallbackModel.name && Date.now() < fallbackModel.until && candidates.includes(fallbackModel.name)) {
    candidates = [fallbackModel.name, ...candidates.filter((m) => m !== fallbackModel.name)];
  }
  let lastErr;
  for (const [i, activeModel] of candidates.slice(0, MAX_MODEL_FALLBACKS + 1).entries()) {
    try {
      const out = await generateJsonOnModel({ ...opts, activeModel });
      if (i > 0) fallbackModel = { name: activeModel, until: Date.now() + FALLBACK_MEMORY_MS };
      return out;
    } catch (err) {
      lastErr = err;
      // Next model on a used-up quota, a busy/overloaded model or a timeout; any other error is real.
      if (!isQuotaError(err) && !/high demand|overloaded|unavailable|503|timeout|timed out|aborted/i.test(String(err?.message))) throw err;
    }
  }
  throw lastErr;
}

async function generateJsonOnModel({ apiKey, activeModel, parts, temperature = 0.35, useWebSearch = false, withCaption = false }) {
  if (withCaption) parts = [...parts, { text: CAPTION_PROMPT_SNIPPET }];

  const runOnce = async (withSearch) => {
    const payload = {
      contents: [{ role: "user", parts }],
      generationConfig: withSearch
        ? { temperature }
        : { temperature, responseMimeType: "application/json" },
    };
    if (withSearch) {
      payload.tools = [{ google_search: {} }];
    }
    const res = await fetchWithRetry(
      `${API_BASE}/models/${encodeURIComponent(activeModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(180_000),
      },
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `Gemini generateContent failed (${res.status})`);
    }
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    if (!text) {
      throw new Error("Gemini returned an empty response");
    }
    return { model: activeModel, data: parseGeminiJsonText(text) };
  };

  if (useWebSearch) {
    try {
      return await runOnce(true);
    } catch {
      return await runOnce(false);
    }
  }
  return await runOnce(false);
}

/**
 * Same request, either engine. `ai` comes from ai-router.mjs:
 * { kind: "gemini", apiKey, model } or { kind: "claude", model }.
 */
export async function generateJsonWithAi({ ai, parts, temperature, useWebSearch = false, withCaption = false }) {
  if (ai.kind === "claude") {
    const content = parts.map((p) => (p.text !== undefined ? { type: "text", text: p.text } : p));
    if (withCaption) content.push({ type: "text", text: CAPTION_PROMPT_SNIPPET });
    const out = await generateJsonWithClaude({ content, model: ai.model, webSearch: useWebSearch });
    return { ...out, provider: `claude:${out.model}` };
  }
  const onThisPc = async () => {
    const out = await generateJsonWithAntigravity({ parts: withCaption ? [...parts, { text: CAPTION_PROMPT_SNIPPET }] : parts, webSearch: useWebSearch });
    return { ...out, provider: `gemini:${out.model}` };
  };
  if (ai.model === ANTIGRAVITY) return onThisPc();
  // The free limit ran out: Gemini in the Antigravity app goes on with the same request. A model picked by name is never swapped.
  const canSwitch = !ai.exact && Boolean(findAntigravityExe()) && !parts.some((p) => p.file_data);
  if (canSwitch && Date.now() < apiUsedUpUntil) return onThisPc();
  let out;
  try {
    out = await generateJsonWithGemini({ apiKey: ai.apiKey, model: ai.model, exact: ai.exact, parts, temperature, useWebSearch, withCaption });
  } catch (err) {
    if (!canSwitch || !isQuotaError(err)) throw err;
    apiUsedUpUntil = Date.now() + 30 * 60 * 1000;
    try { return await onThisPc(); } catch (other) { throw new Error(`${err.message} ${other.message}`); }
  }
  return { ...out, provider: `gemini:${out.model}` };
}
let apiUsedUpUntil = 0; // while the API limit is used up, go straight to Antigravity

/** Adds one photo or clip to the request: Gemini gets the file, Claude gets stills. */
async function addVisual({ ai, parts, uploaded, item, label, log, stills = 6, small = false }) {
  if (ai.kind === "claude") {
    log?.(`Preparing ${item.isImage ? "" : "stills from "}${item.filename} for Claude...`);
    parts.push({ text: label }, ...(await claudeImageBlocks(item.path, { isImage: item.isImage, durationSec: item.duration, count: stills })));
    return;
  }
  if (ai.model === ANTIGRAVITY) {
    for (const b of await claudeImageBlocks(item.path, { isImage: item.isImage, durationSec: item.duration, count: stills })) parts.push(b.type === "image" ? { inline_data: { mime_type: b.source.media_type, data: b.source.data } } : { text: `${label}: ${b.text}` });
    return;
  }
  parts.push({ text: label });
  if (small && item.isImage) {
    // Many phone photos at full size would be too big for one request.
    const [still] = (await claudeImageBlocks(item.path, { isImage: true })).filter((b) => b.type === "image");
    if (still) { parts.push({ inline_data: { mime_type: "image/jpeg", data: still.source.data } }); return; }
  }
  if (item.isImage && fs.statSync(item.path).size < 3_500_000) {
    parts.push({ inline_data: { mime_type: guessMime(item.path), data: fs.readFileSync(item.path).toString("base64") } });
    return;
  }
  log?.(`Uploading ${item.filename} to Gemini...`);
  const ref = await uploadFileToGemini(ai.apiKey, item.path, item.filename);
  uploaded.push(ref.name);
  parts.push({ file_data: { mime_type: ref.mimeType, file_uri: ref.uri } });
}

const KEEP_TO_FACTS =
  "FACTS: keep to the story/script given here, including its closing line. Never add personal experiences, numbers, results, names or claims about the creator that are not in it.";

/**
 * Looks at uploaded clips & photos and returns a complete reel storyboard plan.
 */
export async function planReelWithAi({
  ai,
  mediaItems,
  style,
  audioMode,
  transcript,
  musicBeats,
  targetDurationSec,
  language,
  storyPrompt,
  statLabel,
  dayNumber,
  direction = "",
  log,
}) {
  const uploaded = [];
  try {
    const parts = [];
    // Upload up to 10 media items (keep within free tier payload/processing budget)
    const itemsToSend = mediaItems.slice(0, 10);
    for (let i = 0; i < itemsToSend.length; i++) {
      const item = itemsToSend[i];
      if (!item || item.role === "music" || item.role === "voiceover" || item.role === "line_vo" || (!item.isImage && !item.hasVideo)) continue;
      const label = item.isImage
        ? `Media ID "${item.id}" (photo, ${item.width}x${item.height}, filename: ${item.filename}):`
        : `Media ID "${item.id}" (video clip, duration: ${item.duration.toFixed(2)}s, hasAudio: ${item.hasAudio}, filename: ${item.filename}):`;
      await addVisual({ ai, parts, uploaded, item, label, log });
    }

    const promptText = `You are a short-form Instagram Reels video director.
Watch the provided clips and photos carefully and build a tight, cohesive 9:16 vertical reel storyboard JSON.

CHOSEN STYLE:
- Name: ${style.name}
- Description: ${style.description}
- Pacing: hook ${style.pacing.hookDurationSec}s, typical shot ${style.pacing.minShotSec}s–${style.pacing.maxShotSec}s, punchInOnLongShots=${style.pacing.punchIn}
- Cards allowed: ${JSON.stringify(style.cards?.types || ["hook", "chapter", "stat"])}
- Language for captions & cards: ${language === "hinglish" ? "Hinglish in Roman script ONLY (never Devanagari)" : "English"}

AUDIO MODE: ${audioMode}
TARGET TOTAL DURATION: ~${targetDurationSec} seconds
USER STORY / CONTEXT: ${storyPrompt || "Create an engaging, well-paced reel from these clips and photos."}
OPTIONAL DAY LABEL: ${dayNumber || ""}
OPTIONAL STAT HIGHLIGHT: ${statLabel || ""}
${transcript?.text ? `TRANSCRIPT (${transcript.audio_duration_secs}s): ${transcript.text}` : "NO SPOKEN TRANSCRIPT."}
${musicBeats?.onsets?.length ? `MUSIC BEAT ONSETS (sec): ${JSON.stringify(musicBeats.onsets.slice(0, 40))} (BPM ~${musicBeats.estimatedBpm})` : ""}

STRICT RULES:
1. Only use Media IDs from the list above. Every shot must fit within the clip's real duration (for photos, pick durationSec 1.4–3.0s and a Ken Burns motion: "zoom-in", "zoom-out", "pan-left", or "pan-right").
2. If audioMode is "voiceover" or "talking", total shot durations should match the spoken audio duration (~${transcript?.audio_duration_secs || targetDurationSec}s).
3. If audioMode is "tts", write a crisp, natural spoken narration script ("narrationScript") that fits ~${targetDurationSec}s (roughly ${Math.round(targetDurationSec * 2.2)} words).
4. If audioMode is "music", create engaging on-screen story cards / text beats so the silent reel tells a clear story set to music.
5. ${KEEP_TO_FACTS}
6. Keep hook headline short (3–7 words, split into "pre" and 1–3 word "key" highlight). Keep chapter/stat/cue text concise so nothing overflows a 1080x1920 phone screen.
${direction ? `\n${direction}\n` : ""}
Return ONLY valid JSON matching this exact schema:
{
  "title": "Short reel title",
  "narrationScript": "Optional spoken script (required if audioMode is tts, else empty string)",
  "hook": {
    "kicker": "SHORT KICKER",
    "pre": "HOOK START",
    "key": "KEY PHRASE",
    "durationSec": 1.8
  },
  "shots": [
    {
      "mediaId": "exact media id",
      "sourceStartSec": 0.0,
      "durationSec": 2.2,
      "motion": "punch-in | zoom-in | zoom-out | pan-left | pan-right | static",
      "reason": "Why this moment was picked"
    }
  ],
  "cards": [
    {
      "type": "chapter | stat | takeaway",
      "startSec": 3.0,
      "durationSec": 2.6,
      "kicker": "LABEL",
      "headline": "Main card text",
      "subline": "Optional short subline"
    }
  ],
  "cues": [
    {
      "startSec": 8.5,
      "durationSec": 1.4,
      "text": "2-4 WORD CALLOUT"
    }
  ],
  "captionLines": [
    {
      "startSec": 0.2,
      "endSec": 2.4,
      "text": "Short caption line when no transcript exists",
      "highlightWord": "caption"
    }
  ],
  "sfxCues": [
    {
      "timeSec": 1.8,
      "sound": "whoosh-cinematic-fast.wav | whoosh-air.wav | swoosh-transition-vacuum.wav | click-select.wav | pop-long.wav | pop-bubble-alert.wav | chime.mp3 | notification.mp3 | ping.mp3 | typing.mp3 | sparkle.mp3"
    }
  ],
  "coverHint": {
    "timeSec": 1.5,
    "headline": "3-5 WORD COVER TITLE",
    "highlightWord": "TITLE"
  }
}`;

    parts.push({ text: promptText });
    log?.(`Asking ${ai.kind === "claude" ? "Claude" : "Gemini"} to direct the reel...`);
    const { provider, data } = await generateJsonWithAi({ ai, parts, withCaption: true });
    return { provider, plan: data };
  } finally {
    for (const name of uploaded) {
      await deleteGeminiFile(ai.apiKey, name);
    }
  }
}

/** The uploaded photos and clips, each under its id, so the AI can see what it is placing. Returns the names to delete at Gemini afterwards. */
async function showVisuals({ ai, parts, visuals, uploaded, log }) {
  for (const item of visuals.slice(0, 16)) {
    await addVisual({ ai, parts, uploaded, item, stills: 2, small: true, log, label: `Media ID "${item.id}" (${item.isImage ? "photo" : `clip, ${Number(item.duration || 0).toFixed(1)}s`}):` });
  }
}

/** visuals: the project's photos and clips. rules: what the post's look can draw. note: what the AI says it did and couldn't do. */
export async function revisePlanWithAi({ ai, currentPlan, feedback, style, language, direction = "", visuals = [], rules = "", log }) {
  const prompt = `Update this existing reel/carousel/post JSON based on the user's plain-English feedback.
Style: ${style.name}. Language: ${language}.
User feedback: "${feedback}"
Current JSON:
${JSON.stringify(currentPlan, null, 2)}
${direction ? `\nBACKGROUND, for keeping the rest consistent. The user's feedback always wins over it:\n${direction}\n` : ""}
${rules ? `\nWHAT THIS LOOK CAN DRAW (fields outside this list are ignored, so a change made there does nothing):\n${rules}\n` : ""}${visuals.length ? `\nUPLOADED PHOTOS AND CLIPS, shown above: ${visuals.map((v) => v.id).join(", ")}. You may add, move or remove their ids wherever the feedback asks for it. Never use an id that isn't in this list.\n` : ""}
Change only what the user asked for, and keep everything else as it is, including valid media ids and field names.
Be honest: a request that this JSON can't carry out goes in "notDone" with the reason in simple words. Never claim something you didn't change.
Return ONLY valid JSON in this shape:
{ "plan": <the complete updated JSON, same schema as the current JSON>, "done": ["one short plain sentence per change you made"], "notDone": ["one short plain sentence per thing you could not do, and why"] }`;
  const uploaded = [], parts = [];
  try {
    await showVisuals({ ai, parts, visuals, uploaded, log });
    parts.push({ text: prompt });
    const { provider, data } = await generateJsonWithAi({ ai, parts, temperature: 0.25 });
    return { provider, ...readRevision(data) };
  } finally {
    for (const name of uploaded) await deleteGeminiFile(ai.apiKey, name);
  }
}

/**
 * Plans a 4:5 Photo Post (1 slide) or Carousel (3-6 slides) using Gemini.
 */
export async function planSlidesWithAi({
  ai,
  mediaItems,
  style,
  format,
  slideCount,
  language,
  storyPrompt,
  statLabel,
  dayNumber,
  rules = "", // the paper-cut look: every slide is arranged piece by piece (lib/cut-slides.mjs)
  direction = "",
  log,
}) {
  const uploaded = [];
  try {
    const parts = [];
    const visuals = mediaItems.filter((m) => m.role !== "music" && m.role !== "voiceover" && m.role !== "line_vo" && (m.isImage || m.hasVideo)).slice(0, 8);
    for (const item of visuals) {
      const label = item.isImage
        ? `Media ID "${item.id}" (photo, ${item.filename}):`
        : `Media ID "${item.id}" (clip, duration: ${item.duration.toFixed(1)}s, ${item.filename}):`;
      await addVisual({ ai, parts, uploaded, item, label, log });
    }

    const targetSlides = format === "photo-post" ? 1 : Math.max(2, Math.min(7, Number(slideCount) || 4));
    const prompt = `You are designing an Instagram ${format === "photo-post" ? "Single Photo Post" : `${targetSlides}-Slide Carousel`} (4:5 portrait, 1080x1350) in the "${style.name}" style.
Style description: ${style.description}
${rules ? `\n${rules}\n` : `Media mode: ${style.mediaMode === "character" ? "CHARACTER-ONLY (use ONLY the animated Alex character on patterned scrapbook paper — NO live photos)" : "PHOTOS & CLIPS (NO animated characters)"}`}
Language: ${language === "hinglish" ? "Hinglish in Roman script ONLY" : "English"}
Story / Topic: ${storyPrompt || "Turn these visuals into a high-impact post."}
Day label: ${dayNumber || ""}
Stat highlight: ${statLabel || ""}

${KEEP_TO_FACTS}
${direction ? `\n${direction}\n` : ""}
Return ONLY valid JSON:
{
  "title": "Post title",
  "slides": [
    ${rules ? SLIDE_SHAPE : `{
      "mediaId": "${style.mediaMode === "character" ? "" : "exact media id from above (or empty string if text-focused slide)"}",
      "frameTimeSec": 0.8,
      "kicker": "SHORT TAG",
      "headline": "Bold concise headline (3-7 words)",
      "highlightWord": "1-2 word highlight",
      "body": "Short supporting line (max 16 words)",
      "characterPose": "${style.mediaMode === "character" ? "alex-3q | alex-wave | alex-idea | alex-normal | alex-surprised | alex-front" : "none"}"
    }`}
  ]
}
Provide exactly ${targetSlides} slide(s). Slide 1 must be the strongest hook.`;

    parts.push({ text: prompt });
    log?.(`Asking ${ai.kind === "claude" ? "Claude" : "Gemini"} to design ${targetSlides} slide(s)...`);
    const { provider, data } = await generateJsonWithAi({ ai, parts, withCaption: true });
    return { provider, plan: data };
  } finally {
    for (const name of uploaded) {
      await deleteGeminiFile(ai.apiKey, name);
    }
  }
}

/**
 * Plans a Low-Poly 3D Studio AI Video skit (Alex & Claude characters only, no live photos).
 */
export async function planAiVideoWithAi({
  ai,
  handle = "",
  castMode = "both",
  audioMode = "tts",
  transcript,
  targetDurationSec = 25,
  language = "english",
  storyPrompt = "",
  direction = "",
}) {
  const prompt = `You are directing a 9:16 vertical Low-Poly 3D Studio animated skit${handle ? ` for @${handle}` : ""} (Gemini Pack style).
CAST ALLOWED: ${castMode === "alex" ? "Alex ONLY" : castMode === "claude" ? "Claude ONLY" : "Alex AND Claude"}
- Alex poses: alex-normal, alex-3q, alex-front, alex-side, alex-surprised, alex-frustrated, alex-defeated
- Claude poses: claude-deadpan, claude-3q, claude-front, claude-side, claude-blink, claude-brow, claude-smug

RULES:
- Never include live photos. Only the animated characters in a warm-lit dark navy low-poly studio with an ergonomic office chair, wooden desk, front-facing laptop on the table, secondary desk terminal monitor, 6-pane wall terminal rig, warm desk lamp, coffee mug, bookshelf, and window blinds.
- Props must be physically accurate: laptop screen faces the characters/camera (never double-sided).
- Give every beat an explicit physical action ("sitting" | "typing" | "walking" | "standing") and varied camera framing ("desk-shot" | "over-laptop" | "walking-wide" | "two-shot" | "alex-closeup" | "claude-closeup") so characters live in the scene and move naturally.
- Start immediately at 0.0s with Beat 1 (do NOT add a generic "WATCH THIS SKIT" banner).
- Speak ONLY the quoted dialogue (NEVER speak stage directions like "Claude, deadpan:").
- Emotion follows the spoken words; Claude stays deadpan.
- Captions are lowercase/casual yellow 2–4 word chunks (NOT full sentences, NOT all-caps).
- Keyword stickers: bold outlined 1–2 word sticker at the top taken from that beat's own topic (e.g. SIX AGENTS, PM, QA), max 1 per beat. Never a script-writing word like HOOK or CTA.
- End card beats marked "caption only" must have "silent": true and "isEndcard": true.
- Language: ${language === "hinglish" ? "Hinglish in Roman script ONLY" : "English"}.
- Target total duration: ~${targetDurationSec}s.
- Audio mode: ${audioMode}.
- ${KEEP_TO_FACTS}
${transcript?.text ? `VOICEOVER TRANSCRIPT (${transcript.audio_duration_secs}s): ${transcript.text}` : ""}
USER IDEA / SCRIPT: ${storyPrompt || "Alex runs six AI coding agents at once and misses prompts until Claude drops a deadpan punchline."}
${direction ? `\n${direction}\n` : ""}
Return ONLY valid JSON:
{
  "title": "Short skit title",
  "narrationScript": "Full spoken dialogue combined naturally for TTS (~${Math.round(targetDurationSec * 2.2)} words)",
  "beats": [
    {
      "durationSec": 2.4,
      "speaker": "alex | claude | announcement",
      "emotion": "frustrated | overwhelmed | calm | relaxed | deadpan | neutral",
      "action": "sitting | typing | walking | standing",
      "spokenLine": "Exact spoken line (or CTA text if silent end card)",
      "silent": false,
      "isEndcard": false,
      "pauseAfterSec": 0.22,
      "alexPose": "alex-frustrated",
      "claudePose": "claude-deadpan",
      "camera": "desk-shot | over-laptop | walking-wide | two-shot | alex-closeup | claude-closeup",
      "activeTerminal": "LEAD | FRONTEND | DESIGNER | QA | PM | BACKEND | ALL | ",
      "props": ["laptop", "chair", "terminals", "desk-terminal"],
      "keywordSticker": "Optional 1-2 word top sticker or empty string",
      "caption": "2-4 word chunk or full spokenLine",
      "highlightWord": "word"
    }
  ],
  "sfxCues": [
    { "timeSec": 1.8, "sound": "pop-bubble-alert.wav | click-select.wav | whoosh-cinematic-fast.wav | swoosh-transition-vacuum.wav | notification.mp3 | typing.mp3 | chime.mp3" }
  ],
  "coverHint": {
    "timeSec": 1.5,
    "headline": "3-4 WORD COVER",
    "highlightWord": "COVER"
  }
}`;
  const { provider, data } = await generateJsonWithAi({
    ai,
    parts: [{ text: prompt }],
    temperature: 0.4,
    withCaption: true,
  });
  return { provider, plan: data };
}

/**
 * Plans a multi-scene 9:16 Paper-Cutout Scrapbook Story reel (works with 0 or more optional photos/clips).
 */
export async function planPaperCutWithAi({
  ai,
  mediaItems = [],
  audioMode = "tts",
  transcript = null,
  targetDurationSec = 30,
  language = "english",
  storyPrompt = "",
  characterMode = "none",
  paperTheme = "builder-kraft",
  paperLayout = "auto-mix",
  exactWords = false, // the owner approved or typed the script: its words are final
  arranged = false, // every scene is placed by hand (lib/act.mjs)
  direction = "",
  log,
}) {
  const visuals = mediaItems.filter((m) => m.role !== "music" && m.role !== "voiceover" && m.role !== "line_vo" && (m.isImage || m.hasVideo));
  const mediaSummary = visuals.length
    ? `OPTIONAL UPLOADED VISUALS (${visuals.length}): ${visuals.map((v) => `${v.id} (${v.isImage ? "photo" : `clip ${v.duration.toFixed(1)}s`}, ${v.filename})`).join(", ")}`
    : "OPTIONAL UPLOADED VISUALS: NONE (pure paper-cutout scenes only; set mediaIds: [] and mediaLayout: 'none').";

  const layoutHint =
    paperLayout === "tech-grid"
      ? "ONLY use: clipboard-note, paper-grid-stamp, crumpled-kraft, clothesline-frame."
      : paperLayout === "kraft-poster"
        ? "ONLY use: crumpled-kraft, paper-grid-stamp, clipboard-note, arch-checkerboard."
        : "Rotate across: clipboard-note, sunburst-swirl, paper-grid-stamp, crumpled-kraft, arch-checkerboard, clothesline-frame.";

  if (isCollageTheme(paperTheme)) {
    const collagePrompt = `You are the creative director of a big Instagram page: part social media manager, part illustrator, part comedian. Direct a 9:16 paper collage reel people send to a friend.
${mediaSummary}
Language: ${language === "hinglish" ? "Hinglish in Roman script ONLY" : "English"}. Target: about ${targetDurationSec}s, 7-10 beats of 1.5 to 4 seconds${targetDurationSec > 40 ? " (up to 16 beats for this longer video)" : ""}.
${transcript?.text ? `VOICEOVER TRANSCRIPT (${transcript.audio_duration_secs}s). Use these words exactly: ${transcript.text}` : ""}
USER IDEA / SCRIPT: ${storyPrompt || "A candid, witty creator story."}

${KEEP_TO_FACTS}

${collageDirections(characterMode, paperTheme)}
${arranged ? `
${ACT_RULES}
${characterMode === "photos" ? `${CAST_RULES}
` : ""}` : ""}
${transcript?.text ? "" : exactWords ? `THE SCRIPT IS FINAL. ${arranged ? "Copy its words into \"spokenLine\" exactly, in the same order: one beat per line, or 2 to 3 beats for a line with several thoughts." : "Make exactly one beat per line of it, in the same order, and copy each line into \"spokenLine\" word for word."} You choose everything else.\n${isLabelled(storyPrompt) ? `${SCRIPT_RULES}\n` : ""}${VOICE_ACTING}` : `${VOICE_WRITING}\nIf a script is given, keep its meaning, facts, first-line topic and order, but NOT its wording: it was written to be read, and you are writing it to be performed. At least half the lines must have a reaction, a question or a punchline pause.`}
${direction ? `\n${direction}\nIf the brief names older paper cards or stickers (clipboard, terminal, agents...), keep its idea and choose the closest prop above.\n` : ""}
Return ONLY valid JSON:
{
  "title": "Short reel title",${arranged ? `
  "runningIdea": "the reel's one visual idea and how it comes back at the end",` : ""}
  "narrationScript": "all spokenLines joined",
  "beats": [
    { "durationSec": 3, "spokenLine": "One spoken line", "energy": "low | normal | high", "pauseAfterSec": 0.3, "headline": "2-5 word version of the line", "highlightWord": "the 1-2 words FROM spokenLine that carry the meaning", "prop": "chat", "propText": ["..."], "stickers": ["🚀"], "pose": "shrug", "face": "eyeroll", ${paperTheme === "real-places" ? '"backdrop": "desk", "object": "", "wear": "", "enter": "cut"' + (arranged ? ', "frame": { "pattern": "pink-gingham", "shape": "taped" }, "act": { "captions": "show", "host": { "size": "normal", "side": "center" }, "items": [ { "kind": "object", "object": "monitor", "text": ["..."], "x": 45, "y": 55, "w": 78, "tilt": 0, "on": "words", "enter": "left" } ] }' : "") : '"backdrop": "stripes"'}, "mediaIds": []${isLabelled(storyPrompt) ? ', "speaker": "narrator | alex | claude", "sceneNote": "what we see"' : ""}${characterMode === "photos" ? ', "framedIds": []' : ""} }
  ],
  "sfxCues": [ { "timeSec": 0.4, "sound": "pop-bubble-alert.wav | click-select.wav | pop-long.wav | whoosh-air.wav | swoosh-transition-vacuum.wav | notification.mp3 | typing.mp3 | sparkle.mp3" } ],
  "coverHint": { "timeSec": 1.0, "headline": "3-5 WORD COVER", "highlightWord": "WORD" }
}`;
    const uploaded = [], parts = [];
    try {
      await showVisuals({ ai, parts, visuals, uploaded, log });
      parts.push({ text: collagePrompt });
      const made = await generateJsonWithAi({ ai, parts, temperature: 0.8, withCaption: true });
      return { provider: made.provider, plan: made.data };
    } finally {
      for (const name of uploaded) await deleteGeminiFile(ai.apiKey, name);
    }
  }

  const prompt = `You are directing a 9:16 vertical Paper-Cutout Scrapbook Story reel (theme: ${paperTheme}, layout: ${paperLayout}).
${mediaSummary}
Optional character cutout stickers: ${characterMode === "alex" ? "Allowed (subtle die-cut paper sticker only, max 1-2 beats)" : "NONE (do not include character stickers)"}.
Language: ${language === "hinglish" ? "Hinglish in Roman script ONLY" : "English"}.
Audio mode: ${audioMode}.
Target duration: ~${targetDurationSec}s.
${transcript?.text ? `VOICEOVER TRANSCRIPT (${transcript.audio_duration_secs}s): ${transcript.text}` : ""}
USER IDEA / SCRIPT: ${storyPrompt || "A candid, witty creator story told with paper cutouts, realistic prop stickers, and bold kinetic text."}

${KEEP_TO_FACTS}

SCENE LAYOUTS: ${layoutHint}
REALISTIC TOPIC STICKER ("heroSticker"): Pick the sticker that matches what is being said in that beat!
- "agents" (when talking about AI agents, bots, team, employees)
- "terminal" (when talking about terminals, CLI, screens, logs, watching monitors)
- "laptop" (when talking about computers, laptops, coding, desk)
- "hook" (when talking about hooks, triggers, automation scripts)
- "notification" (when talking about alerts, questions, permissions, calling out)
- "doc" (when talking about docs, guides, comments, notes)
- "tv" | "camera" | "megaphone" | "none"
${direction ? `\n${direction}\n` : ""}
Return ONLY valid JSON:
{
  "title": "Short reel title",
  "narrationScript": "Full natural spoken voiceover (~${Math.round(targetDurationSec * 2.3)} words)",
  "beats": [
    {
      "durationSec": 3.4,
      "scene": "clipboard-note | sunburst-swirl | paper-grid-stamp | crumpled-kraft | arch-checkerboard | clothesline-frame",
      "spokenLine": "Exact natural voiceover line for this scene",
      "kicker": "SHORT TAG (e.g. 6 AGENTS or HOOK.SH or empty)",
      "headline": "2-6 word main visual headline",
      "highlightWord": "1-2 word highlight",
      "subline": "Optional short typed subline (> ...)",
      "statNumber": "Optional big number (e.g. 6 or 4,000) or empty string",
      "textStyle": "typewriter | marker-highlight | stamp-box | bold-outline | ransom-cutout",
      "heroSticker": "agents | terminal | laptop | hook | notification | doc | tv | camera | megaphone | none",
      "props": ["paperclip", "star"],
      "mediaIds": [],
      "mediaLayout": "none | single-polaroid | grid-2x2 | clothesline",
      "characterSticker": "none"
    }
  ],
  "sfxCues": [
    { "timeSec": 0.4, "sound": "pop-bubble-alert.wav | click-select.wav | pop-long.wav | whoosh-air.wav | swoosh-transition-vacuum.wav | notification.mp3 | typing.mp3 | sparkle.mp3" }
  ],
  "coverHint": {
    "timeSec": 1.0,
    "headline": "SHORT COVER",
    "highlightWord": "COVER"
  }
}`;
  const { provider, data } = await generateJsonWithAi({
    ai,
    parts: [{ text: prompt }],
    temperature: 0.45,
    withCaption: true,
  });
  return { provider, plan: data };
}

export async function generateStructuredScriptWithAi({
  ai,
  idea = "",
  format = "reel",
  audioMode = "tts",
  castMode = "both",
  language = "english",
  targetDurationSec = 25,
  slideCount = 4,
  facts = "",
  handle = "",
  shows = "", // the shows recent posts used, to pick another
  brief = "", // the planner's edit brief, as text: its beats replace the general structure below
  labelled = false, // paper-cut with more than one voice: names and scene notes, for the owner to read
  story = "", // how the chosen look tells a story, such as a third-person documentary
}) {
  const viralRules = guideRules("virality");
  const isHybrid = audioMode === "hybrid";
  const formatGuide =
    format === "ai-video"
      ? `FORMAT: Low-Poly 3D Studio AI Video (animated desk scene with Alex, a 6-pane terminal wall, laptop, mug, and Claude floating beside him).
- Cast setting: ${castMode}.
- Write visual cues in [brackets] (desk/terminal/laptop/close-up/walking + optional keyword stickers from the topic, like "sticker SIX AGENTS") followed by spoken dialogue lines.
- Characters allowed: ${isHybrid || audioMode === "tts" ? "Me: (Alex's personal lines), Claude: (dry deadpan commentary), Narrator: (short voice announcements or callouts)" : "spoken dialogue lines matching the scene"}.
- Include a final silent visual CTA beat: [End card, caption only]\n"..."`
      : format === "paper-cut"
        ? `${VOICE_WRITING.split("\n").filter((l) => !/"energy"|"pauseAfterSec"/.test(l)).join("\n")}
FORMAT: 9:16 Paper-Cutout Scrapbook Story (pure multi-layout tactile paper cards, kinetic stamps, clipped screenshots, and topic-matched die-cut stickers — ZERO 3D office/desk/room/camera directions!).
- Do NOT write [sitting at desk], [camera close-up], or room stage directions.
- Each line = 1 punchy visual beat (~6-14 spoken words) for one animated paper card.
${
  isHybrid
    ? `- AUDIO IS HYBRID (My Voice + AI Narrator): Format EVERY spoken line starting with either "Me: " (your personal story, struggle, action, takeaway) or "Narrator: " (punchy hook/system alert/stat/definition/CTA). Never omit the prefix!`
    : labelled
    ? `- MORE THAN ONE VOICE: write two lines per beat and leave an empty line between beats. First "Scene 1: " and one plain sentence saying what we see happen. Then "Narrator: " or "Alex: " and the words they say. The beat's words count only what is spoken.`
    : `- AUDIO IS SINGLE VOICE: Write clean flowing lines with NO [brackets] and NO "Me:"/"Narrator:" speaker labels (1 line per card beat, ~6-8 lines total).`
}`
        : format === "carousel"
          ? `FORMAT: ${slideCount}-Slide Educational / Storytelling Instagram Carousel (4:5 portrait cards).
- One line per slide, exactly like this: "Slide 1 (Hook): Headline | supporting line", "Slide 2: Headline | supporting line", up to "Slide ${slideCount} (CTA): Headline | supporting line". Headline: 3-7 words. Supporting line: at most 16 words.`
          : format === "photo-post"
            ? `FORMAT: Single 4:5 Editorial Photo Post.
- Output ONE line, exactly like this: "Headline | supporting line". Headline: 3-7 words. The supporting line holds the takeaway, at most 16 words.`
            : `FORMAT: Short-form Vertical Action Reel (~${targetDurationSec}s, fast visual cuts).
${
  isHybrid
    ? `- AUDIO IS HYBRID: Tag each spoken beat with "Me: " (personal story) or "Narrator: " (hook, callout, or CTA) so they split cleanly in the voice studio.`
    : `- Write 5-7 crisp, high-retention spoken voiceover lines (1 line per beat, no [brackets] or speaker prefixes).`
}`;

  const prompt = `${brief
    ? "Write the final script for a post that is already planned. The planner chose the hook, the beats and the order: turn its brief into the finished script, one line per beat, in the same order. Keep the hook word for word. You may smooth a line so it sounds natural when spoken, but don't add beats, ideas or facts."
    : "First search the web for current viral Instagram Reels & YouTube Shorts hook structures in AI, coding, productivity, and builder niches. Use those live insights to craft a scroll-stopping script tailored specifically to this format and narration mode."}

RAW IDEA: "${idea}"
LANGUAGE: ${language === "hinglish" ? "Hinglish in Roman script ONLY (no Devanagari)" : "Natural conversational English"}
TARGET LENGTH: ~${format === "carousel" ? `${slideCount} slides` : `${targetDurationSec} seconds`} (keep natural clarity over speed; do not compress the proposition)

TRUE FACTS ABOUT THE CREATOR${handle ? ` (@${handle})` : ""}:
${facts || "(none given: only the raw idea is true)"}
Never invent experiences, numbers, results, clients, follower counts or quotes. This is spoken in the creator's own voice, so a made-up detail is a lie to their audience.

${viralRules ? `WHAT MAKES A POST SPREAD (the owner's playbook):\n${viralRules}\n\n` : ""}${lessonsText(format)}\n\n${brief ? `EDIT BRIEF TO FOLLOW:\n${brief}` : `MANDATORY 4-PART SCRIPT STRUCTURE:
1. **3-Second Hook (0-3s):** A vivid, pattern-interrupt opener using what's working right now in viral tech/builder reels so viewers stop scrolling immediately.
2. **Personal Story / Problem:** first person, but ONLY from the raw idea and the true facts above. If they hold no matching experience, describe the viewer's problem instead ("you open six terminals and..."), never an invented "I".
3. **Educational Core / Clear Proposition:** Plain-English explanation of how it works and why the viewer benefits.
4. ${THREE_ASKS}`}
${story ? `${story}\n` : ""}${brief ? "" : `${SCRIPT_REF}${shows ? `\n${shows}` : ""}\n`}${formatGuide}

Return ONLY valid JSON (no markdown commentary outside JSON):
{
  "title": "Short punchy project title (3-6 words)",
  "viralityInsight": "1-2 brief sentences on the hook angle used and why it stops the scroll. Only call it trending if your web search really showed it.",
  "script": "The complete formatted script ready to paste directly into the Story/Script box (using \\n newlines between beats)",
  "notes": "1 brief plain-English sentence describing how the script was adapted for this format and voice mode.${!brief ? " Then: \"To send: \" and exactly what the owner must have ready for people who comment the word." : ""}"
}`;

  const { provider, data } = await generateJsonWithAi({
    ai,
    parts: [{ text: prompt }],
    temperature: 0.5,
    withCaption: true,
    useWebSearch: !brief,
  });
  return {
    provider,
    title: String(data?.title || "").trim(),
    viralityInsight: String(data?.viralityInsight || "").trim(),
    script: String(data?.script || "").trim(),
    notes: String(data?.notes || "").trim(),
    postCaption: String(data?.postCaption || "").trim(),
    hashtags: Array.isArray(data?.hashtags) ? data.hashtags.map(String) : [],
  };
}

/**
 * Watches raw reference reels + material notes and extracts a reusable Style blueprint.
 */
export async function analyzeStyleWithAi({
  ai,
  styleName,
  notes,
  refAnalyses,
  materialFiles,
  log,
}) {
  const uploaded = [];
  try {
    const parts = [];
    for (const ref of refAnalyses.slice(0, 3)) {
      await addVisual({
        ai,
        parts,
        uploaded,
        item: { ...ref, duration: ref.metrics.duration },
        label: `Reference Reel "${ref.filename}" (measured: ${ref.metrics.duration}s, ${ref.metrics.cutCount} cuts, avg shot ${ref.metrics.avgShotSec}s, dominant colors ${ref.metrics.palette.join(", ")}):`,
        log,
        stills: 12,
      });
    }

    for (const mat of materialFiles.slice(0, 5)) {
      if (mat.isImage && fs.statSync(mat.path).size < 3_500_000) {
        await addVisual({ ai, parts, uploaded, item: mat, label: `Brand/style material image "${mat.filename}":`, log });
      }
    }

    const prompt = `Analyze these raw reference reels and user materials to create a reusable Reel Style definition named "${styleName}".
User notes: "${notes || "Extract the exact editing rhythm, visual tone, typography, captions, and transitions."}"

Return ONLY valid JSON with this exact schema:
{
  "name": "${styleName}",
  "description": "2-sentence plain English description of the style",
  "palette": {
    "bg": "#0b0d10",
    "primaryText": "#FFFFFF",
    "accent": "#FFD400",
    "outline": "#000000",
    "cardBg": "#efe9dc",
    "cardText": "#17130e",
    "cardBorder": "#f26a1b"
  },
  "typography": {
    "displayFont": "Montserrat",
    "bodyFont": "Montserrat",
    "uppercaseHeadlines": true,
    "captionStyle": "outline | dark-strip | pill | clean",
    "captionPosition": "lower-third | middle-lower | center",
    "captionSizePx": 56
  },
  "pacing": {
    "hookDurationSec": 1.8,
    "minShotSec": 1.2,
    "maxShotSec": 3.0,
    "punchIn": true,
    "photoMotion": "zoom-in",
    "transitionStyle": "hard-cut"
  },
  "cards": {
    "variant": "paper-grid | dark-glass | clean-editorial | bold-minimal",
    "types": ["hook", "chapter", "stat", "takeaway"],
    "position": "upper | center"
  },
  "colorGrade": "eq=contrast=1.10:saturation=1.18:gamma=0.98,unsharp=5:5:0.5",
  "audio": {
    "maxSfx": 6,
    "musicDuckVolume": 0.22
  },
  "rules": [
    "3 to 5 concise actionable editing rules derived from the reference reels"
  ]
}`;
    parts.push({ text: prompt });
    log?.("Extracting visual & editing style...");
    const { provider, data } = await generateJsonWithAi({ ai, parts });
    return { provider, style: data };
  } finally {
    for (const name of uploaded) {
      await deleteGeminiFile(ai.apiKey, name);
    }
  }
}

/** The first complete { } in a text. Gemini sometimes adds a stray bracket after a finished answer. */
export function firstObject(text) {
  let depth = 0, quoted = false;
  for (let i = text.indexOf("{"); i >= 0 && i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && !--depth) return text.slice(text.indexOf("{"), i + 1);
  }
  return text;
}
