// Once the owner approves a script, those are the words of the post. The builder may choose pictures and timing,
// never wording, so its answer is corrected here instead of trusted.
import { withoutSounds } from "./collage.mjs";
import { formatScript, isLabelled, parseScript } from "./script-format.mjs";

const words = (t) => withoutSounds(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const wordSet = (t) => new Set(words(t).split(" ").filter(Boolean));

/** One line per beat or slide, as the owner approved them. */
export const scriptLines = (script) => String(script || "").replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);

/** "Slide 2: Headline | supporting line" in two parts. Without a "|" it is all headline. */
function slideParts(line) {
  const text = line.replace(/^slide\s*\d+[^:|]{0,24}:\s*/i, "");
  const at = text.indexOf("|");
  return at < 0 ? { headline: text.trim(), body: "" } : { headline: text.slice(0, at).trim(), body: text.slice(at + 1).trim() };
}

const keepHighlight = (key, line) => (key && words(line).includes(words(key)) ? key : "");

/** Checks a slide script before it is approved, and counts its slides. Throws in words the owner can act on. */
export function checkSlideScript(script, format) {
  const lines = scriptLines(script);
  const max = format === "photo-post" ? 1 : 7, min = format === "photo-post" ? 1 : 2;
  if (lines.length < min || lines.length > max) throw new Error(format === "photo-post" ? "A post is one line: headline | supporting line." : `A carousel needs 2 to 7 slides, one line each. This has ${lines.length}.`);
  const bad = lines.findIndex((l) => { const p = slideParts(l); return !p.headline || !p.body; });
  if (bad >= 0) throw new Error(`Line ${bad + 1} needs a headline and a supporting line, with | between them.`);
  return lines.length;
}

/** The beat whose words are nearest to a line; on a tie, the one at the same place in the video. */
function nearestBeat(line, beats, place, from) {
  const want = wordSet(line);
  const score = (b, i) => [...wordSet(b.spokenLine)].filter((w) => want.has(w)).length / Math.max(1, want.size) - Math.abs(i - place) * 0.05;
  let best = from;
  for (let i = from; i < beats.length; i++) if (score(beats[i], i) > score(beats[best], best)) best = i;
  return best;
}

/** Puts the approved words back into a plan the AI made. Posts without an approved script are left alone. */
export function keepApprovedWords(project, plan) {
  if (!project?.scriptLocked || !plan) return plan;
  const parsed = project.format === "paper-cut" ? parseScript(project.storyPrompt) : [];
  const lines = project.format === "paper-cut" ? parsed.map((l) => l.say) : scriptLines(project.storyPrompt);
  if (!lines.length) return plan;
  if (project.format === "reel") return { ...plan, narrationScript: lines.join(" ") };
  if (project.format === "paper-cut" && Array.isArray(plan.beats) && plan.beats.length) {
    // A line split into several scenes is fine while every word stands, in order.
    if (plan.beats.length > lines.length && plan.beats.every((b) => words(b.spokenLine)) && words(plan.beats.map((b) => b.spokenLine).join(" ")) === words(lines.join(" "))) return { ...plan, narrationScript: lines.join(" ") };
    const same = plan.beats.length === lines.length;
    let from = 0;
    const beats = lines.map((line, i) => {
      const place = lines.length > 1 ? Math.round((i * (plan.beats.length - 1)) / (lines.length - 1)) : 0;
      const at = same ? i : nearestBeat(line, plan.beats, place, from);
      from = at;
      const beat = { ...plan.beats[at], ...(parsed[i].speaker ? { speaker: parsed[i].speaker } : {}), ...(parsed[i].scene ? { sceneNote: parsed[i].scene } : {}) };
      if (words(beat.spokenLine) === words(line)) return { ...beat, spokenLine: line };
      return {
        ...beat,
        spokenLine: line,
        highlightWord: keepHighlight(beat.highlightWord, line),
        durationSec: Math.max(1.5, Number((words(line).split(" ").length / 2.45 + 0.4).toFixed(1))),
      };
    });
    return { ...plan, beats, narrationScript: lines.join(" ") };
  }
  if (["carousel", "photo-post"].includes(project.format)) {
    const parts = lines.map(slideParts).slice(0, project.format === "photo-post" ? 1 : 7);
    // One slide per approved line. A slide the AI left out borrows the picture of its last one.
    return { ...plan, slides: parts.map((p, i) => {
      const s = plan.slides?.[i] || plan.slides?.at(-1) || {};
      return { ...s, ...p, highlightWord: keepHighlight(s.highlightWord, p.headline) };
    }) };
  }
  return plan;
}

/** Every word a finished plan says or shows as its main text, to compare two versions. */
export function planWords(plan) {
  const said = plan?.beats?.length ? plan.beats.map((b) => b.spokenLine) : plan?.slides?.length ? plan.slides.map((s) => `${s.headline} ${s.body || ""}`) : [plan?.narrationScript];
  return words(said.filter(Boolean).join(" "));
}

/** After the owner's own change to a finished post: its new words are the approved ones, so no later rebuild undoes them. */
export function ownerWords(project) {
  const { plan, format } = project || {};
  if (format === "ai-video") return { scriptLocked: false };
  if (!planWords(plan)) return {};
  const script = format === "paper-cut" && plan.beats?.length && isLabelled(project.storyPrompt)
    ? formatScript(plan.beats.map((b) => ({ speaker: b.speaker, say: b.spokenLine, scene: b.sceneNote })))
    : plan.beats?.length
    ? plan.beats.map((b) => b.spokenLine).filter(Boolean).join("\n")
    : plan.slides?.length
      ? plan.slides.map((s, i) => `${format === "carousel" ? `Slide ${i + 1}: ` : ""}${s.headline}${s.body ? ` | ${s.body}` : ""}`).join("\n")
      : String(plan.narrationScript).split(/(?<=[.!?])\s+/).join("\n");
  return { storyPrompt: script, ...(format === "carousel" ? { slideCount: plan.slides.length } : {}) };
}
