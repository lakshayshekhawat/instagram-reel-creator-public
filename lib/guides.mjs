// The owner's playbooks (guides/*.md) and each post's edit brief, turned into text the AIs are told to follow.
// Only the part of a guide between the two markers is sent, so the notes around it cost nothing.
import fs from "node:fs";
import path from "node:path";
import { COLLAGE_BACKDROPS } from "./collage.mjs";
import { charactersText } from "./characters.mjs";
import { lessonsText } from "./lessons.mjs";
import { MINI_FACES, MINI_POSES } from "./mini-me.mjs";
import { PRESENTER_BACKDROPS } from "./presenter.mjs";
import { OBJECT_IDS, PLACE_IDS } from "./real-art.mjs";
import { STUDIO_ROOT } from "./paths.mjs";
import { RIDE_WORDS, STICKER_WORDS } from "./rides.mjs";
import { speakerOf } from "./script-format.mjs";

/** How every post ends: for engagement. The owner sends what is promised, and will automate it. */
export const THREE_ASKS = `ENDING, all three asks together: first ask viewers to comment ONE simple word from the topic to get one named thing, then ask them to save the post, and to share it with one specific kind of person. Keep it to 2 short lines (on a carousel, the last slide), for example: "Comment PROOF and I'll send you the prompt. Save this, and share it with a friend who trusts AI too much." The thing must be something the owner can put on one page from this post alone: its prompt, checklist or steps. Never say it already exists, has been used by others or gives results. These are the last words of the post: nothing after them, no "follow" and no promise of a part two. Put the same three asks in the post caption, with the same word. This overrides the one-ask rule and any earlier lesson about a single ask.`;

/** Claude was a character in the old AI videos only. Everywhere else it is just a tool he uses. */
export const NO_CLAUDE_CHARACTER = "Claude is never a character: it never appears, speaks, jokes, reacts or acts. Write just 'Alex', never 'paper Alex' or 'paper-cut Alex': the look is added later. Where he is drawn, he is a cutout, never low-poly; a filmed reel uses his real clips. Ordinary people may appear if the idea needs them. Dry remarks belong to the narrator or to Alex. Claude may be named only as the AI tool he uses, like any other app, and its replies may show as text on a screen.";

const START = "<!-- ai:start -->";
const END = "<!-- ai:end -->";
const MAX_GUIDE_CHARS = 7000;

/** name: "virality" or "editing". A missing or damaged guide returns "", never an error: posts can still be made. */
export function guideRules(name, dir = path.join(STUDIO_ROOT, "guides")) {
  try {
    const text = fs.readFileSync(path.join(dir, `${name}-guide.md`), "utf8").replace(/\r\n/g, "\n");
    const from = text.indexOf(START);
    const to = text.indexOf(END);
    return from >= 0 && to > from ? text.slice(from + START.length, to).trim().slice(0, MAX_GUIDE_CHARS) : "";
  } catch {
    return "";
  }
}

const SOUNDS = "whoosh-cinematic-fast.wav, whoosh-air.wav, swoosh-transition-vacuum.wav, click-select.wav, pop-long.wav, pop-bubble-alert.wav, notification.mp3, typing.mp3";

/** What each format can really draw. The planner must pick from these, or the builder can't follow the brief. */
export const BRIEF_OPTIONS = {
  "paper-cut": `visual = "prop + pose + backdrop". Paper collage: a cutout of the creator (real face, drawn body) stands beside one prop that acts out the line. Props: chat (short messages), error, checklist, stat (a big number), code, note, versus (bad way / good way), search, phone (notifications), calendar, bug, idea, target, ${RIDE_WORDS}, none (just the creator: reactions and the ending). Any beat but a ride may add stickers: ${STICKER_WORDS}. Be inventive: when a line names a thing or a journey, show it and let the creator use it. "He shops for a time machine" is him taking off in one, never a search box. Put the prop's exact words in onScreen. Poses: ${MINI_POSES.join(", ")}. Faces: ${MINI_FACES.join(", ")} (look = turns to the prop). Backdrops: ${COLLAGE_BACKDROPS.join(", ")}. The spoken words appear by themselves. Never the same prop or pose twice in a row. Sounds: ${SOUNDS}. 7-10 beats.`,
  presenter: `visual = "prop + pose + backdrop". The creator talks to the viewer from the lower half; a card on top acts out the line. Props: chat (short messages), error, checklist (steps), approve (a short plan whose button gets clicked), stat (one true number), code, note (a prompt to copy), versus (wrong way / right way), search, phone (notifications), none (just the creator, full screen: 2 or 3 times, for the turn and the ending, never first). Put the card's exact words in onScreen. Poses: ${MINI_POSES.filter((p) => p !== "laptop").join(", ")}. Faces: ${MINI_FACES.join(", ")}. Backdrops: ${PRESENTER_BACKDROPS.join(", ")}; change it with each thought. The spoken words appear by themselves. Never the same prop or pose twice in a row. Sounds: ${SOUNDS}. 10-13 beats.`,
  "ai-video": `visual = "camera + action + pose". Cameras: desk-shot, over-laptop, walking-wide, two-shot, alex-closeup, claude-closeup. Actions: sitting, typing, walking, standing. Poses: alex-normal, alex-3q, alex-front, alex-side, alex-surprised, alex-frustrated, alex-defeated, claude-deadpan, claude-3q, claude-front, claude-side, claude-blink, claude-brow, claude-smug. Start "say" with "Me:" (Alex speaking) or "Claude:". Sounds: ${SOUNDS}. 6-10 beats.`,
  reel: `visual = which of the filmed shots to use and how (punch-in, zoom-in, zoom-out, pan-left, pan-right, static). onScreen = a card or a 2-4 word callout. Sounds: ${SOUNDS}. 6-10 beats.`,
  carousel: "One beat per slide, exactly 4. sec = 0. say = the supporting line (max 16 words). onScreen = the slide's headline (3-7 words). visual = pose: alex-3q, alex-wave, alex-idea, alex-normal, alex-surprised, alex-front. No sound.",
  "photo-post": "Exactly 1 beat. sec = 0. say = the supporting line. onScreen = the headline. visual = pose, as for a carousel. No sound.",
};

/** What can be drawn, for whoever plans or checks a post. The Real places look has its own places and objects. */
export const briefOptions = (format, themeId = "") => (format === "paper-cut" && themeId === "real-places"
  ? BRIEF_OPTIONS["paper-cut"].replace(`Backdrops: ${COLLAGE_BACKDROPS.join(", ")}.`, `Backdrops are photographed places: ${PLACE_IDS.join(", ")} (lilac, clay and olive are plain coloured paper). The prop's words appear on a real thing: a pinned poster, a typewriter page, an old monitor or a ringing telephone. With prop none, name one real object to show big: ${OBJECT_IDS.join(", ")}, or any plain thing that can be photographed. The host may wear a hat or shades, at most twice.`)
  : BRIEF_OPTIONS[format]);

const str = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Keeps only the fields the app uses. Returns null when there is nothing to follow. */
export function cleanBrief(raw) {
  const beats = (Array.isArray(raw?.beats) ? raw.beats : [])
    .map((b) => ({
      sec: Math.min(15, Math.max(0, Number(b?.sec) || 0)),
      say: str(b?.say, 260),
      onScreen: str(b?.onScreen, 90),
      visual: str(b?.visual, 320),
      sound: str(b?.sound, 60),
      ...(speakerOf(b?.who) ? { who: speakerOf(b.who) } : {}),
      ...(str(b?.scene, 260) ? { scene: str(b.scene, 260) } : {}),
    }))
    .filter((b) => b.say || b.onScreen)
    .slice(0, 18);
  if (!beats.length) return null;
  return { beats, cover: str(raw.cover, 60), closing: str(raw.closing, 200), notes: str(raw.notes, 400), send: str(raw.send, 300) };
}

/** The brief belongs to one idea in one format. If the owner changes either in the editor, it no longer applies. */
export function activeBrief(project, idea = project?.storyIdea) {
  const b = project?.editBrief;
  if (!b?.beats?.length) return null;
  return b.format === project.format && String(b.forIdea || "").trim() === String(idea || "").trim() ? b : null;
}

export function briefText(brief) {
  if (!brief?.beats?.length) return "";
  const beats = brief.beats.map((b, i) => {
    const bits = [
      b.say && `${b.who || ""} say${b.who ? "s" : ""} "${b.say}"`.trim(),
      b.scene && `we see: ${b.scene}`,
      b.onScreen && `on screen "${b.onScreen}"`,
      b.visual && `visual: ${b.visual}`,
      b.sound && !/^none$/i.test(b.sound) && `sound: ${b.sound}`,
    ].filter(Boolean);
    return `${i + 1}. ${b.sec ? `${b.sec}s: ` : ""}${bits.join("; ")}`;
  });
  return [
    ...beats,
    brief.cover && `Cover text: "${brief.cover}"`,
    brief.closing && `Closing line: "${brief.closing}"`,
    brief.notes && `Editor's notes: ${brief.notes}`,
  ].filter(Boolean).join("\n");
}

export const MAX_BRIEF_SOUNDS = 6;

/**
 * A briefed post plays only the sounds its plan asked for. The plan's times are guesses made before the voice exists,
 * so each sound moves with its beat (one placed just before a beat belongs to it). planned / final: the same beats with their start and length before and after voicing.
 */
export function briefedCues(cues, planned = [], final = planned) {
  return (Array.isArray(cues) ? cues : []).slice(0, MAX_BRIEF_SOUNDS).map((c) => {
    const t = Number(c?.timeSec) || 0;
    const i = planned.findLastIndex((b) => b.startSec <= t + 0.3);
    if (i < 0 || !final[i]) return c;
    const share = Math.min(1, Math.max(0, (t - planned[i].startSec) / (planned[i].durationSec || 1)));
    return { ...c, timeSec: Number((final[i].startSec + share * final[i].durationSec).toFixed(2)) };
  });
}

/** Added to every storyboard prompt: the editing rules, plus this post's brief when it still applies. */
/** arranged: the scenes are placed by hand, so the brief's pictures are only ideas and a line may be split. */
export function buildDirection(project, { arranged = false } = {}) {
  const rules = guideRules("editing");
  const brief = briefText(activeBrief(project));
  return [
    rules && `EDITING RULES (the owner's playbook):\n${rules}`,
    lessonsText(project?.format),
    (arranged || project?.paperTheme === "real-places" || project?.styleId === "paper-cut-slides") && charactersText(),
    arranged ? project?.scriptLocked && "THE OWNER APPROVED THE SCRIPT. Every word is final and stays in the same order. A line may become 2 or 3 beats, split after punctuation. Pictures, timing and sounds are yours." : project?.scriptLocked && "THE OWNER APPROVED THE SCRIPT. Its words are final: use every line exactly as written, in the same order, with one beat or slide per line, even if the brief below has more or fewer. Pictures, timing and sounds are yours to choose. This beats any other instruction about wording.",
    brief && arranged ? `THE PLANNER'S NOTES. Keep the idea, the joke and the facts. The pictures in it are only suggestions: arrange better ones.
${brief}` : brief && `EDIT BRIEF FOR THIS POST. The planner already decided the edit: follow it beat by beat, in this order, with this on-screen text, these visuals and these sounds. Don't add, drop or reorder beats. If the script's wording differs from the brief, speak the script's words and keep the brief's visuals.\n${brief}`,
  ].filter(Boolean).join("\n\n");
}
