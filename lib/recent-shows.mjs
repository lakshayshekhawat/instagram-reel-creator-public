// Which shows and films the last posts used, so the next one picks another.
import { listProjects } from "./projects.mjs";
import { versionRoot } from "./versions.mjs";

const LAST = 5;
// name: other words that give the same show away. All American, and well known in India.
const SHOWS = {
  "Friends": /\bin friends\b|\bfriends\b(?=[:,.]? (?:ross|rachel|joey|chandler|monica|phoebe))|\b(?:chandler bing|joey tribbiani|ross geller|rachel green|central perk)\b|"friends"|\bfrom friends\b|\blike (?:ross|rachel|joey|chandler|monica|phoebe)\b|\bon a break\b/i,
  "The Office": /\bthe office\b(?= \(us\)|,| us\b)|\bin the office\b(?=,)|\b(?:michael scott|dwight|jim halpert|dunder mifflin)\b/i,
  "How I Met Your Mother": /\bhow i met your mother\b|\b(?:barney stinson|ted mosby)\b|\bchallenge accepted\b/i,
  "The Big Bang Theory": /\bbig bang theory\b|\bsheldon\b|\bbazinga\b/i,
  "Brooklyn Nine-Nine": /\bbrooklyn (?:nine-nine|99)\b|\bjake peralta\b/i,
  "Modern Family": /\bmodern family\b|\bphil dunphy\b/i,
  "Breaking Bad": /\bbreaking bad\b|\bwalter white\b|\bheisenberg\b|\bsay my name\b/i,
  "Stranger Things": /\bstranger things\b|\bdemogorgon\b/i,
  "Suits": /\b(?:in|from) suits\b|\bharvey specter\b/i,
  "Game of Thrones": /\bgame of thrones\b|\bjon snow\b|\bwinter is coming\b/i,
  "Succession": /\b(?:in|from) succession\b|\blogan roy\b/i,
  "Inception": /\binception\b/i,
  "The Matrix": /\bthe matrix\b|\bred pill\b/i,
  "Forrest Gump": /\bforrest gump\b/i,
  "The Terminator": /\bterminator\b|\bi'?ll be back\b/i,
  "Iron Man": /\biron man\b|\btony stark\b/i,
  "The Avengers": /\bavengers\b|\bthanos\b/i,
  "The Devil Wears Prada": /\bdevil wears prada\b|\bmiranda priestly\b/i,
  "Titanic": /\btitanic\b/i,
  "Home Alone": /\bhome alone\b/i,
  "Mission: Impossible": /\bmission:? impossible\b/i,
  "The Social Network": /\bsocial network\b/i,
};

export const showsIn = (text) => Object.keys(SHOWS).filter((name) => SHOWS[name].test(String(text || "")));

/** texts: the latest posts' words, newest first. */
export function varyShows(texts) {
  const used = [...new Set(texts.slice(0, LAST).flatMap(showsIn))];
  if (!used.length) return "";
  const names = Object.keys(SHOWS).filter((n) => !used.includes(n)), from = (texts.join("").length * 7) % names.length;
  const free = [...names.slice(from), ...names.slice(0, from)].slice(0, 8); // another part of the list each time
  return `SHOWS THE LAST POSTS ALREADY USED: ${used.join(", ")}. Take a different one now, unless this post's own idea, its approved words or the owner's request names it. Not used lately, if one fits: ${free.join(", ")}. A song or another well-known show is fine too.`;
}

const words = (p) => [p.storyPrompt, ...(p.plan?.beats || []).map((b) => b.spokenLine), p.outputSlides?.length ? JSON.stringify(p.plan?.slides || "") : ""].join("\n");

/** For the post being written. extra: words of planned posts that have no project yet, newest first. */
export function recentShowsText({ pageId = "", project = null, extra = [] } = {}) {
  const root = project && versionRoot(project), seen = new Set();
  const others = listProjects()
    .filter((p) => (p.pageId || "") === (pageId || "") && (!project || (p.id !== project.id && versionRoot(p) !== root)))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .filter((p) => words(p).trim() && !seen.has(versionRoot(p)) && seen.add(versionRoot(p)));
  return varyShows([...extra.filter((t) => showsIn(t).length), ...others.map(words)]);
}
