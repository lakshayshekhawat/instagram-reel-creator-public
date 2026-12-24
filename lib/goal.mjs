// Your follower goal. Every plan starts from it, and the Plan page shows it. Change these to your own.
export const GOAL = { set: "2026-12-01", by: "2027-06-30", first: 1_000, final: 100_000 };

const num = (n) => Number(n).toLocaleString("en-US");
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** What the planner is told. followers: the page's last count, or null when it was never read. */
export function goalText({ today, followers = null } = {}) {
  const left = daysBetween(today, GOAL.by);
  const now = followers === null ? "" : ` It has ${num(followers)} now.`;
  if (left < 0) return `THE GOAL: ${num(GOAL.final)} followers as soon as possible.${now} Every idea must earn its place against that.`;
  const need = followers === null || left < 1 ? "" : ` That is about ${num(Math.max(0, Math.ceil((GOAL.first - followers) / left)))} new followers a day.`;
  return `THE GOAL: ${num(GOAL.first)} followers by ${GOAL.by} (${left} days left), then ${num(GOAL.final)} as soon as possible.${now}${need} Only reaching many strangers can do that, so every idea must earn its place against it: leave out anything that would only please people who already follow.`;
}
