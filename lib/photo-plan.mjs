// Which photo shows in which scene of a paper-cut reel, and whether a typed script is the voiceover itself.

const wordCount = (t) => (String(t || "").match(/[\p{L}\p{N}’'-]+/gu) || []).length;
const seconds = (b) => Math.max(Number(b.durationSec) || 0, wordCount(b.spokenLine) / 2.6);
/** A photo needs about a second to be seen. */
export const photoRoom = (b) => Math.max(1, Math.min(4, Math.floor(seconds(b) / 0.95)));

/**
 * fill: the person in the photos is the host, so a scene left empty borrows a photo from elsewhere.
 * Every uploaded photo gets a place. The AI's own choices stay; photos it left out go to scenes without one first, then to the longest scenes.
 * Only for a new plan: after the owner's change request, a photo they took out must stay out.
 */
// Arranged on purpose without anyone in it: a photo goes there only when no other scene has room.
const alone = (b) => b.act?.host?.size === "off";
export function useEveryPhoto(plan, visuals, { fill = false } = {}) {
  if (!plan?.beats?.length || !visuals.length) return { plan, left: [] };
  const known = new Set(visuals.map((v) => v.id));
  const seen = new Set();
  const beats = plan.beats.map((b) => ({ ...b, mediaIds: [...new Set((Array.isArray(b.mediaIds) ? b.mediaIds : []).filter((id) => known.has(id)))].slice(0, 4) }));
  let left = visuals.map((v) => v.id).filter((id) => !beats.some((b) => b.mediaIds.includes(id)));
  // A repeat gives way to a photo that hasn't been shown yet.
  for (const b of beats) {
    b.mediaIds = b.mediaIds.filter((id) => (seen.has(id) && left.length ? false : (seen.add(id), true)));
  }
  while (left.length) {
    const open = beats.filter((b) => b.mediaIds.length < photoRoom(b));
    if (!open.length) break;
    const share = (b) => (alone(b) ? -1 : b.mediaIds.length ? seconds(b) / (b.mediaIds.length + 1) : 100 + (b.prop && b.prop !== "none" && b.prop !== "photo" ? 0 : 1));
    open.reduce((best, b) => (share(b) > share(best) ? b : best)).mediaIds.push(left.shift());
  }
  if (fill) {
    let next = 0;
    beats.forEach((b, i) => {
      if (b.mediaIds.length || alone(b)) return;
      const near = new Set([...(beats[i - 1]?.mediaIds || []), ...(beats[i + 1]?.mediaIds || [])]);
      const pick = visuals.map((_, k) => visuals[(next + k) % visuals.length]).find((v) => !near.has(v.id)) || visuals[next % visuals.length];
      next = visuals.indexOf(pick) + 1;
      b.mediaIds = [pick.id];
    });
  }
  return { plan: { ...plan, beats }, left };
}

/** The photos a finished plan really shows. */
export const photosShown = (plan, visuals) => visuals.filter((v) => plan?.beats?.some((b) => (b.mediaIds || []).includes(v.id))).length;

/**
 * The lines of a voiceover the owner typed or pasted, or null when the text is only an idea for the AI to write from.
 * A text the AI wrote itself isn't theirs, and a short note can't fill the video.
 */
export function typedScript(project) {
  const text = String(project?.storyPrompt || "").replace(/\r/g, "").trim();
  const same = (a, b) => String(a || "").replace(/\s+/g, " ").trim() === String(b || "").replace(/\s+/g, " ").trim();
  if (!text || project.audioMode === "hybrid" || project.scriptLocked || (project.lastAutoScript ? same(text, project.lastAutoScript) : project.planItemId)) return null;
  if (wordCount(text) < (Number(project.targetDurationSec) || 25) * 1.1) return null;
  const lines = text.replace(/^\s*scene(\s*\d+)?\s*[:.–—-].*$/gim, "").split(/\n+|(?<=[.!?…]["'”’]?)\s+(?=["'“‘]?[\p{Lu}\p{N}])/u).map((l) => l.replace(/^\s*(me|narrator|claude|alex|announcement)\s*:\s*/i, "").replace(/^\[[^\]]*\]$/, "").trim()).filter(Boolean);
  // A long sentence becomes two scenes where it already pauses.
  return lines.flatMap((l) => (wordCount(l) > 14 ? l.split(/\s+[—–]\s+|(?<=;)\s+/) : [l])).filter((l) => wordCount(l));
}
