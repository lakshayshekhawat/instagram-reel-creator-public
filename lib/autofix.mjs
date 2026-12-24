// One round of fixing after the final check: the first draft stays, and a corrected copy is made next to it.
import fs from "node:fs";
import path from "node:path";
import { BRIEF_OPTIONS } from "./guides.mjs";
import { deleteProject, getProject, listProjects } from "./projects.mjs";
import { currentReview } from "./reviewer.mjs";
import { createFixCopy, hasOutput } from "./versions.mjs";

export const PASS_SCORE = 8;
const failed = (r) => Object.values(r.checks).filter((c) => !c.ok);
export const needsFix = (r) => Boolean(r && (failed(r).length || (r.score || 0) < PASS_SCORE));
/** A higher score wins; on a tie, fewer failed checks. */
export const isBetter = (a, b) => Boolean(a && b && ((a.score || 0) - (b.score || 0) || failed(b).length - failed(a).length) > 0);

export function fixRequest(project, review) {
  return `A final check of the finished post found these problems. Fix every one you can, and keep what already works.
PROBLEMS:
${failed(review).map((c) => `- ${c.note}`).join("\n") || "- Nothing failed, but it isn't strong enough yet."}
SUGGESTED CHANGES:
${review.fixes.map((f) => `- ${f}`).join("\n") || "- Make the hook clearer and the pace tighter."}
${project.scriptLocked ? "The owner approved the script: keep every spoken line and every slide's headline and supporting line word for word, in the same order. Change only pictures, small labels and timing." : "You may change spoken lines, on-screen text, visuals, order and timing."} Keep the topic and the true facts; never add claims.
Only use what can be drawn: ${BRIEF_OPTIONS[project.paperTheme === "presenter" ? "presenter" : project.format] || "what the plan already uses"}
If a suggested picture can't be drawn, use the closest honest option or no sticker at all. An unrelated picture is worse than none.
The post caption now reads: ${JSON.stringify(project.postCaption || "")}. If it needs fixing, add "postCaption" (without hashtags) to the JSON.`;
}

const fixesOf = (id) => listProjects().filter((p) => p.fixedFrom === id);

/** One corrected copy per post. A 3D reel is made from a hand-written scene, so it can't be corrected here. */
export function canFix(project, all) {
  if (!project || project.recorded || project.fixedFrom || !project.plan || fs.existsSync(path.join(project.dir, "studio3d"))) return false;
  return needsFix(currentReview(project)) && !all.some((p) => p.fixedFrom === project.id && hasOutput(p));
}

/** Returns { projectId, better } for the corrected copy, or null when no fix was needed or made. */
export async function fixPost({ projectId, config, log = () => {}, steps }) {
  const src = getProject(projectId);
  const before = currentReview(src);
  if (!canFix(src, fixesOf(projectId))) return null;
  // A copy with nothing in it is left over from a fix that a restart cut off.
  for (const p of fixesOf(projectId)) deleteProject(p.id);
  const copy = createFixCopy(projectId);
  try {
    log("Fixing what the check found...", 50, "Making a better version");
    await steps.revise({ projectId: copy.id, config, feedback: fixRequest(src, before), log });
  } catch (err) {
    deleteProject(copy.id);
    log(`The fix couldn't be made, so the first draft stands. ${err.message}`);
    return null;
  }
  await steps.review({ projectId: copy.id, config, log });
  return { projectId: copy.id, better: isBetter(currentReview(getProject(copy.id)), before) };
}
