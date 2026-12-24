// The picture library of the "Real places" look: photos of places and objects, and the sounds they make. Every source is in real-art/SOURCES.md.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isRide } from "./rides.mjs";

export const REAL_ART_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "real-art");
/** CC BY 4.0 asks for this in the caption of every reel that uses the sounds. */
export const SOUND_CREDIT = "Sound effects: Free Sounds Library (freesoundslibrary.com), CC BY 4.0, edited";

// ink: the colour of loose words on it. words: what a line says when it belongs there. paper: plain coloured paper, for scenes that are only an object.
export const PLACES = {
  corkboard: { ink: "dark", words: /\b(jobs?|hiring|listings?|notices?|rules?|plans?|reminders?|requirements?|list)\b/i },
  livingroom: { ink: "light", words: /\b(home|house|sofa|couch|evenings?|weekends?|meet|relax\w*)\b/i },
  desk: { ink: "dark", words: /\b(work\w*|desk|office|laptop|computer|app|code|coding|build\w*|built|prompts?|claude|ai|screen)\b/i },
  // front: the table before him, as a share of the picture's height. He sits behind it. Always shown in a frame.
  dinner: { ink: "dark", niche: true, front: 0.765, words: /\b(family dinners?|dinners?|dining|famil(y|ies)|relatives?|aunt(y|ies?)|uncles?|cousins?|festivals?|diwali|wedding|guests?)\b/i },
  hill: { ink: "light", words: /\b(outside|sky|travel\w*|journey|future|dream\w*|freedom|send|share)\b/i },
  meadow: { ink: "light", words: /\b(walk\w*|runs?|running|morning|fresh|alerts?|announce\w*)\b/i },
  beach: { ink: "light", words: /\b(holidays?|vacations?|break|rest|escape\w*|easy|calm|free time)\b/i },
  brickwall: { ink: "light", words: /\b(problem|wall|stuck|street|hard|tough|real|proof)\b/i },
  boutique: { ink: "light", niche: true, words: /\b(cloth(es|ing)|outfits?|fashion|styl(e|es|ist|ing)|wardrobe|dress\w*|fit checks?|shop(s|ping)?|store|buys?)\b/i },
  workspace: { ink: "dark", words: /\b(work\w*|office|laptop|team|boss|manager|meetings?|career|corporate|nine[- ]to[- ]five|9[- ]to[- ]5|app|build\w*|built)\b/i },
  room: { ink: "dark", words: /\b(empty|nothing|nobody|no one|start(s|ed|ing)?|new|blank|simple|alone|space|room)\b/i },
  houses: { ink: "light", words: /\b(city|town|street|outside|neighbou?rs?|commut\w*|leav(e|es|ing)|next|world|sunny|summer)\b/i },
  // niche: only where the line or the object belongs there, never as a filler.
  kitchen: { ink: "dark", niche: true, words: /\b(kitchen|cook\w*|eat(s|ing)?|food|meals?|breakfast|lunch|recipes?|protein|snacks?|diet|calories|coffee|chai|tea)\b/i },
  gym: { ink: "light", niche: true, words: /\b(gym|workouts?|exercis\w*|fitness|train(s|ed|ing)|yoga|stretch\w*|muscles?|squats?|reps?|sets|lift(s|ing)?|strength)\b/i },
  bedroom: { ink: "dark", niche: true, words: /\b(bed(room)?|sleep\w*|tired|nights?|wak(e|es|ing)|mornings?|lazy|dream(s|ing)?)\b/i },
  closet: { ink: "dark", niche: true, words: /\b(cloth(es|ing)|outfits?|wardrobe|closet|wear(s|ing)?|dress\w*|fit checks?|styl(e|es|ist|ing))\b/i },
  lilac: { ink: "dark", paper: true },
  clay: { ink: "dark", paper: true },
  olive: { ink: "dark", paper: true },
};
export const PLACE_IDS = Object.keys(PLACES);
export const placeFile = (id) => `place-${id}.webp`;

// w x h: size on screen. animal: a reaction shot of its own. sound: heard as it lands.
export const OBJECTS = {
  cat: { w: 1000, h: 1216, animal: true, sound: "cat", words: /\b(cats?|gasps?|missed|shock\w*|forgot|oops)\b/i },
  loudspeakers: { w: 760, h: 766, sound: "horn", words: /\b(loud\w*|speaks?|speakers?|alerts?|announce\w*|shout\w*|noise)\b/i },
  telephone: { w: 780, h: 492, sound: "ring", words: /\b((tele)?phones?|calls?|calling|ring(s|ing)?)\b/i },
  postbox: { w: 400, h: 933, sound: "knock", words: /\b(send|post(ed|box)?|mail|letters?)\b/i },
  typewriter: { w: 860, h: 819, sound: "typing", words: /\b(writ(e|es|ing|ten)|wrote|typing|typed|scripts?|sentences?)\b/i },
  monitor: { w: 780, h: 834, sound: "click", words: /\b(computers?|monitors?|screens?|websites?)\b/i },
  magnifier: { w: 600, h: 688, sound: "whoosh", words: /\b(search\w*|look(s|ing)? (for|closely)|check\w*|inspect\w*|detective|find|clues?)\b/i },
  parrot: { w: 1000, h: 830, animal: true, side: true, sound: "bubble", words: /\b(speaks?|talk(s|ing)?|repeat(s|ing|ed)?|parrots?|says?|tells?|gossip)\b/i },
  puppy: { w: 690, h: 969, animal: true, sound: "boing", words: /\b(pupp(y|ies)|dogs?|sad|lonely|sorry|missed|please|cute|shy)\b/i },
  clock: { w: 740, h: 941, sound: "ring", words: /\b(clocks?|alarms?|time|hours?|minutes?|years?|late|deadlines?|every day|morning)\b/i },
  mobile: { w: 440, h: 946, sound: "ring", words: /\b((mobile )?phones?|messages?|text(s|ed)?|notifications?|alerts?)\b/i },
  handbag: { w: 740, h: 940, sound: "pop", words: /\b(hand)?bags?\b|\b(outfits?|fashion|accessor(y|ies)|fit checks?)\b/i },
  thread: { w: 760, h: 870, sound: "pop", words: /\b(threads?|sew(s|ing)?|stitch\w*|stylists?|tailor\w*|design(s|er|ing)?)\b/i },
  plane: { w: 800, h: 292, sound: "whoosh", words: /\b(send(s|ing)?|share|fly(ing)?|flight|paper planes?)\b/i },
  envelope: { w: 440, h: 340, sound: "pop", words: /\b(envelopes?|emails?|invit\w*|inbox)\b/i },
  laptop: { w: 900, h: 665, sound: "click", words: /\b(laptops?|computers?|code|coding|coders?|develop\w*|apps?|software|websites?|online|remote|links?)\b/i },
  cardboard: { w: 860, h: 582, sound: "knock", words: /\b(cardboard|boxes|parcels?|packages?)\b/i },
  hourglass: { w: 608, h: 920, sound: "ding", words: /\b(time|hours?|years?|wait\w*|patien(t|ce)|slow(ly)?|deadlines?|experience)\b/i },
  rocket: { w: 485, h: 930, sound: "launch", words: /\b(launch\w*|start-?ups?|rockets?|grow(s|ing|th)?|fast(er)?|ship(s|ped|ping)?)\b/i },
  headphones: { w: 720, h: 890, sound: "bubble", words: /\b(listen\w*|music|podcasts?|headphones?|hear(s|ing)?|quiet|focus\w*)\b/i },
  coffee: { w: 840, h: 735, sound: "ding", words: /\b(coffee|chai|tea|caffeine|awake|breaks?|mornings?)\b/i },
  dumbbell: { w: 860, h: 656, sound: "knock", words: /\b(dumbbells?|gym|weights?|lift(s|ing)?|workouts?|muscles?|strength|reps?|heavy)\b/i },
  banana: { w: 762, h: 820, sound: "pop", words: /\b(bananas?|fruits?|snacks?|carbs?|potassium|healthy)\b/i },
  burger: { w: 860, h: 694, sound: "pop", words: /\b(burgers?|junk( food)?|fast food|cheat (day|meal)|calories|hungry|cravings?|fat)\b/i },
  heels: { w: 880, h: 586, sound: "knock", words: /\b(heels?|shoes?|outfits?|fashion|styl(e|es|ist|ing)|glam\w*|dress\w*)\b/i },
  lipstick: { w: 800, h: 629, sound: "pop", words: /\b(lipsticks?|make-?up|beauty|cosmetics?|skin ?care|glow\w*)\b/i },
  mirror: { w: 840, h: 791, sound: "ding", words: /\b(mirrors?|reflect\w*|fit checks?|look(s|ing)? (good|great|like)|selfies?|vain|skin ?care|glow\w*)\b/i },
  // person: a cutout of someone from a free stock photo. Never next to words that make fun of how they look.
  aunty: { w: 760, h: 960, person: true, sound: "pop", words: /\baunt(y|ies?)\b/i },
  // Look-alikes for a nod to a show or film (lib/screen-refs.mjs); fine on their own too.
  sofa: { w: 900, h: 595, sound: "knock", words: /\b(sofas?|couch|on a break)\b/i },
  umbrella: { w: 440, h: 939, sound: "pop", words: /\b(umbrellas?|rain(y|ing)?|legendary)\b/i },
  chocolates: { w: 560, h: 844, sound: "pop", words: /\b(chocolates?|sweets|sugar|dessert)\b/i },
  flask: { w: 560, h: 844, sound: "bubble", words: /\b(experiment\w*|chemistry|science|scientists?|formula|lab)\b/i },
  spinningtop: { w: 760, h: 558, sound: "ding", words: /\b(dream\w*|spinning)\b/i },
};
export const OBJECT_IDS = Object.keys(OBJECTS);
export const objectFile = (id) => `${id}.webp`;

export const WEARS = ["hat", "shades"];

/** The library's own name for something, or "". "a red telephone" and "Phones" both find the telephone. */
export function findObject(name) {
  const n = String(name || "").toLowerCase().replace(/[^a-z0-9 -]/g, " ").replace(/\s+/g, " ").trim();
  if (!n || n === "none") return "";
  if (Object.hasOwn(OBJECTS, n)) return n;
  if (Object.hasOwn(OBJECTS, n.replace(/ /g, ""))) return n.replace(/ /g, "");
  const one = n.replace(/s$/, "");
  return OBJECT_IDS.find((id) => id === one || new RegExp(`\\b${id}s?\\b`).test(n)) || "";
}

// What the line itself names. Among equal matches the ones not in `old` win.
const newFirst = (list, old) => [...list.filter((x) => !old.includes(x)), ...list.filter((x) => old.includes(x))];
export const objectFor = (text, skip = new Set(), old = []) => newFirst(OBJECT_IDS.filter((id) => !skip.has(id) && OBJECTS[id].words.test(text || "")), old)[0] || "";

// Where a thing would really stand.
const OUTSIDE = ["hill", "meadow", "beach", "brickwall", "houses"], INSIDE = ["desk", "livingroom", "workspace", "room"], FASHION = ["boutique", "closet", "bedroom"];
const SPOT = {
  loudspeakers: OUTSIDE, postbox: OUTSIDE, rocket: OUTSIDE, plane: ["beach", "hill", "meadow", "houses"],
  telephone: INSIDE, typewriter: INSIDE, monitor: INSIDE, magnifier: INSIDE, envelope: INSIDE, laptop: INSIDE, hourglass: INSIDE, headphones: [...INSIDE, "bedroom"], mobile: [...INSIDE, "bedroom"], clock: [...INSIDE, "bedroom"],
  coffee: ["kitchen", "desk", "workspace", "livingroom"], banana: ["kitchen", "gym"], burger: ["kitchen"], dumbbell: ["gym", "room"],
  handbag: FASHION, heels: FASHION, lipstick: FASHION, mirror: FASHION, thread: ["boutique", "closet", "desk"],
};
const RIDES_LEAVE_FROM = ["hill", "beach", "meadow", "houses"], POSTER_WALLS = ["corkboard", "brickwall", "room", "workspace"], PHONE_ROOMS = [...INSIDE, "bedroom", "kitchen"], PAPERS = ["olive", "clay", "lilac"];
const PLAIN = ["corkboard", "room", "hill", "meadow", "beach"]; // calm enough to open a reel on

/* ---------- best match first, and enough new pictures ---------- */

/** Against the two reels before it: this much of a reel's photos and emojis is new. Photos go to 0.7 once the library has about 40 objects. */
export const NEW_PHOTOS = 0.5, NEW_EMOJIS = 0.7, MIN_OBJECTS = 5;
// Two photos for the same job. The one the last reels didn't use is taken.
export const ALTERNATES = { machine: ["booth", "timebox"], caller: ["telephone", "mobile"] };
export const NO_ART = { places: [], objects: [], stickers: [], machine: [], caller: [] };
const isRoom = (p) => Boolean(PLACES[p]) && !PLACES[p].paper;
const propObject = (prop) => (prop === "checklist" ? "typewriter" : ["code", "error", "search"].includes(prop) ? "monitor" : "");
/** A poster leaves room for one small real thing beside it, unless a person's photo stands there. */
export const besidePoster = (b) => ["note", "stat", "versus", "calendar"].includes(b.prop) && !b.mediaIds?.length && !b.shots?.length;
const objectOf = (b) => { const own = findObject(b.object) || b.object || ""; return !b.prop || b.prop === "none" ? own : besidePoster(b) && !OBJECTS[own]?.animal ? own : propObject(b.prop); };

// The emoji of a thing whose photo is already there says nothing new.
const TWINS = { laptop: ["💻", "🖥️"], monitor: ["💻", "🖥️"], coffee: ["☕"], hourglass: ["⌛", "⏳"], clock: ["⏰", "🕰️"], mobile: ["📱"], telephone: ["☎️", "📞"], handbag: ["👜"], heels: ["👠"], lipstick: ["💄"], mirror: ["🪞"], dumbbell: ["🏋️"], banana: ["🍌"], burger: ["🍔"], headphones: ["🎧"], rocket: ["🚀"], plane: ["✈️"], envelope: ["✉️", "📧"], postbox: ["📮"], magnifier: ["🔍", "🔎"], loudspeakers: ["📢", "📣"], cat: ["🐱"], parrot: ["🦜"], puppy: ["🐶"], thread: ["🧵"], typewriter: [] };
/** The one emoji a scene really shows. An iPhone calendar always says 17 July, so it never stands beside a calendar. Beside a person's photo a typewriter leaves no room for one. */
export const shownStickers = (b) => (isRide(b.prop) || (b.prop === "checklist" && (b.mediaIds?.length || b.shots?.length)) ? [] : (b.stickers || []).filter((s) => !(TWINS[objectOf(b)] || []).includes(s) && (b.prop !== "calendar" || !/[\u{1F4C5}\u{1F4C6}\u{1F5D3}]/u.test(s))).slice(0, 1));

const pieces = (b, kind) => (b.act?.items || []).filter((x) => x.kind === kind);
/** What a plan shows, kept on the project so the next reels can choose something else. */
export function artOf(beats, picks = {}) {
  const uses = (props) => beats.some((b) => props.includes(b.prop));
  const seen = (list) => [...new Set(list.filter(Boolean))];
  return {
    places: seen(beats.map((b) => b.backdrop).filter(isRoom)),
    objects: seen(beats.flatMap((b) => (b.act ? pieces(b, "object").map((x) => findObject(x.object) || x.object) : [objectOf(b)]))),
    stickers: seen(beats.flatMap((b) => (b.act ? pieces(b, "emoji").map((x) => x.emoji) : shownStickers(b)))),
    machine: uses(["timemachine"]) ? [picks.machine || "booth"] : [],
    caller: uses(["chat", "phone"]) ? [picks.caller || "telephone"] : [],
  };
}
const photosOf = (art) => [...new Set([...(art.places || []), ...(art.objects || []), ...(art.machine || []), ...(art.caller || [])])];

/** How much of it is new: { photos: { fresh, total, ok }, emojis: { ... } }. */
export function freshness(art, recent = NO_ART) {
  const count = (now, old, share) => { const fresh = now.filter((x) => !old.includes(x)).length; return { fresh, total: now.length, ok: fresh >= Math.ceil(now.length * share) }; };
  return { photos: count(photosOf(art), photosOf(recent), NEW_PHOTOS), emojis: count(art.stickers || [], recent.stickers || [], NEW_EMOJIS) };
}

/** Said on screen when a reel kept a better photo instead of a new one. */
export function freshNote(art, recent) {
  const { photos, emojis } = freshness(art, recent), pct = (x) => Math.round((100 * x.fresh) / x.total);
  return [
    !photos.ok && `Only ${pct(photos)}% of the photos are new compared with your last two reels, because the ones used before fit these lines better.`,
    !emojis.ok && `Only ${pct(emojis)}% of the emojis are new compared with your last two reels.`,
  ].filter(Boolean).join(" ");
}

/** What the two reels before this one showed. Versions of one post are one reel. `anyPictures` on a project: the owner lifted the rule for it, so it neither follows nor counts. */
export function recentArt(projects, proj = {}) {
  const root = (p) => p?.versionOf || p?.id, last = new Map();
  if (proj.anyPictures) return NO_ART;
  for (const p of projects.filter((p) => p.realArt && !p.anyPictures && root(p) !== root(proj)).sort((a, b) => String(b.realArt.at || "").localeCompare(String(a.realArt.at || "")))) if (!last.has(root(p)) && last.size < 2) last.set(root(p), p.realArt);
  return Object.fromEntries(Object.keys(NO_ART).map((k) => [k, [...new Set([...last.values()].flatMap((a) => a[k] || []))]]));
}

export const pickAlternates = (recent = NO_ART) => Object.fromEntries(Object.entries(ALTERNATES).map(([k, list]) => [k, list.find((x) => !(recent[k] || []).includes(x)) || list[0]]));

/** While the story is at the family dinner, its people are at that table, and a line that names Aunty shows her. */
export function keepAtDinner(beats) {
  if (!beats.some((b) => b.backdrop === "dinner")) return beats;
  return beats.map((b, i) => {
    const items = b.act?.items || [], there = items.some((x) => findObject(x.object) === "aunty"), named = OBJECTS.aunty.words.test(b.spokenLine || "");
    if (!there && !named) return b;
    // She needs the room a poster would take.
    const act = i && b.act && !there ? { ...b.act, items: [{ kind: "object", object: "aunty", x: 73, y: 60, w: 42, on: "aunty", enter: "pop" }, ...items.filter((x) => x.kind !== "poster")].slice(0, 5) } : b.act;
    return { ...b, backdrop: "dinner", ...(act ? { act } : {}) };
  });
}

/** For the AI: the rules, and what the last reels showed. */
export function recentWords(recent) {
  const lines = [["places", recent.places], ["objects", recent.objects], ["stickers", recent.stickers]].filter(([, l]) => l?.length).map(([k, l]) => `${k}: ${l.join(", ")}`);
  return `PICTURES. For every line first choose the photo that acts it out best. Show at least ${MIN_OBJECTS} different real objects and 4 different places. The FIRST scene is calm: only the host on a plain background, with one poster at most; no object, sticker, hat or ride in it.${lines.length ? ` The page's last two reels showed the list below. Repeat one only when it clearly fits a line best: at least half of this reel's photos and 70% of its stickers must be new, and the first scene's place is always new.\n${lines.join("\n")}` : ""}`;
}

/**
 * A reel arranged by hand is left as it was arranged. Only the owner's rules are applied: a calm opening, places that exist,
 * and enough new photos, by changing an old place everywhere it is shown, for a new one of the same sort.
 */
export function tidyArranged(planned, { recent = NO_ART, picks = pickAlternates(recent) } = {}) {
  const beats = planned.map((b, i) => ({ ...b, ...(b.act ? { prop: "none", propText: [], object: "", stickers: [] } : {}), backdrop: PLACES[b.backdrop] ? b.backdrop : i && PLACES[planned[i - 1].backdrop] ? planned[i - 1].backdrop : "lilac" }));
  if (!beats.length) return beats;
  Object.assign(beats[0], { object: "", stickers: [], wear: "" }, isRide(beats[0].prop) ? { prop: "none", propText: [] } : {});
  const isOld = (p) => recent.places.includes(p), used = (p) => beats.some((b) => b.backdrop === p);
  const swap = (from, to) => { for (const b of beats) if (b.backdrop === from) b.backdrop = to; };
  const first = beats[0].backdrop;
  // The place the first line itself names is the best match there is, so it stays.
  const named = PLACES[first].words?.test(beats[0].spokenLine || "");
  if (!named && ((isRoom(first) && isOld(first)) || !(PLAIN.includes(first) || PLACES[first].paper))) {
    const wall = beats[0].act?.items?.some((x) => x.kind === "poster") || besidePoster(beats[0]);
    swap(first, [...PLAIN.filter((p) => !isOld(p) && (!wall || POSTER_WALLS.includes(p))), ...PAPERS].find((p) => !used(p)) || "lilac");
  }
  const groups = [OUTSIDE, INSIDE, FASHION, POSTER_WALLS];
  for (const p of [...new Set(beats.slice(1).map((b) => b.backdrop))]) {
    if (freshness(artOf(beats, picks), recent).photos.ok) break;
    if (!isRoom(p) || !isOld(p) || beats.some((b) => b.backdrop === p && PLACES[p].words?.test(b.spokenLine || ""))) continue;
    const next = groups.filter((g) => g.includes(p)).flat().find((x) => !isOld(x) && !used(x) && !PLACES[x].niche);
    if (next) swap(p, next);
  }
  return beats;
}

/** What the AI left out of a first draft is added from the words themselves, then repeats are swapped until enough is new. A better match is never swapped for a worse one. */
export function furnish(planned, { recent = NO_ART, picks = pickAlternates(recent), withPhoto = false } = {}) {
  const beats = planned.map((b) => ({ ...b, backdrop: PLACES[b.backdrop] ? b.backdrop : "" }));
  // The opening: the host on a plain background, one poster at most, nothing else.
  if (beats[0]) Object.assign(beats[0], { object: "", stickers: [], wear: "" }, isRide(beats[0].prop) || ["idea", "bug", "target"].includes(beats[0].prop) ? { prop: "none", propText: [] } : {});
  const bare = (b) => !b.prop || b.prop === "none", onPhone = (b) => ["chat", "phone"].includes(b?.prop), roomFor = (b) => !b.mediaIds?.length || (withPhoto && b.mediaIds.length === 1);
  const used = new Set(beats.map(objectOf).filter(Boolean)), oldThings = [...recent.objects, ...recent.caller, ...recent.machine];
  const give = (b, extra = []) => { const id = objectFor(b.spokenLine, new Set([...used, ...extra]), oldThings); if (id) { b.object = id; used.add(id); } return id; };

  // Objects. The first scene introduces the host.
  beats.forEach((b, i) => {
    // The same phone twice in a row: the second line gets a thing of its own when its words name one.
    if (i && onPhone(b) && onPhone(beats[i - 1]) && give(b, ["mobile", "telephone"])) Object.assign(b, { prop: "none", propText: [], backdrop: "" });
    if (i && bare(b) && !b.object && roomFor(b)) give(b);
  });
  const animals = OBJECT_IDS.filter((id) => OBJECTS[id].animal);
  for (const b of beats.slice(1)) if (besidePoster(b) && !objectOf(b)) { b.object = ""; give(b, animals); }
  // Drawn props without words of their own have no real thing to show them in this look.
  for (const b of beats.slice(1)) if (["idea", "bug", "target"].includes(b.prop) && roomFor(b) && give(b)) Object.assign(b, { prop: "none", propText: [] });

  // Places.
  const names = (b, p) => Boolean(PLACES[p]?.words?.test(b.spokenLine || ""));
  const isOld = (p) => recent.places.includes(p), times = (p) => beats.filter((b) => b.backdrop === p).length;
  const free = (i) => (p) => p !== beats[i - 1]?.backdrop && p !== beats[i + 1]?.backdrop;
  const best = (list, b) => [...list].sort((x, y) => times(x) - times(y) || names(b, y) - names(b, x) || isOld(x) - isOld(y))[0] || "";
  /** Every place that suits the scene: where its thing would stand, or what the line names, or anywhere plain. */
  const suits = (b, i) => {
    const ok = free(i), thing = objectOf(b), spot = isRide(b.prop) ? RIDES_LEAVE_FROM : besidePoster(b) ? POSTER_WALLS : SPOT[thing];
    if (!spot && (OBJECTS[thing]?.animal || onPhone(b))) return PAPERS.filter(ok);
    if (spot?.some(ok)) return spot.filter(ok);
    const named = PLACE_IDS.filter((p) => ok(p) && names(b, p));
    return named.some((p) => !times(p)) ? named : PLACE_IDS.filter((p) => ok(p) && isRoom(p) && !PLACES[p].niche);
  };
  // A ride takes off outdoors, and a big thing stands where it belongs, unless the line names the place.
  for (const b of beats) {
    const home = isRide(b.prop) ? RIDES_LEAVE_FROM : bare(b) && OUTSIDE === SPOT[objectOf(b)] ? OUTSIDE : null;
    if (home && !home.includes(b.backdrop) && !names(b, b.backdrop)) b.backdrop = "";
  }
  if (beats[0] && (!PLAIN.includes(beats[0].backdrop) || isOld(beats[0].backdrop))) {
    // A plain place the last reels didn't show, or else plain coloured paper.
    const fresh = PLAIN.filter((p) => !isOld(p) && (!besidePoster(beats[0]) || POSTER_WALLS.includes(p)));
    beats[0].backdrop = best(fresh.length ? fresh : PAPERS, beats[0]);
    if (beats[1]?.backdrop === beats[0].backdrop) beats[1].backdrop = "";
  }
  beats.forEach((b, i) => {
    if (i && b.backdrop === beats[i - 1].backdrop) b.backdrop = "";
    // A place shown before gives way to a new one that the line itself names.
    else if (i && isRoom(b.backdrop) && beats.slice(0, i).some((x) => x.backdrop === b.backdrop)) b.backdrop = PLACE_IDS.find((p) => isRoom(p) && !times(p) && names(b, p)) || b.backdrop;
    if (!b.backdrop) b.backdrop = best(suits(b, i), b);
  });

  // Enough new: places first, since any place that suits is as good; an object only for a new one that the line names too.
  const enough = () => freshness(artOf(beats, picks), recent).photos.ok;
  beats.forEach((b, i) => {
    if (enough() || !i || !isRoom(b.backdrop) || !isOld(b.backdrop)) return;
    const next = (onPhone(b) ? PHONE_ROOMS.filter(free(i)) : suits(b, i)).filter((p) => isRoom(p) && !isOld(p) && (names(b, p) || !names(b, b.backdrop)));
    if (next.length) b.backdrop = best(next, b);
  });
  beats.forEach((b, i) => {
    if (enough() || !i || !(besidePoster(b) || bare(b)) || !oldThings.includes(objectOf(b))) return;
    const next = objectFor(b.spokenLine, new Set([...used, ...oldThings, ...(besidePoster(b) ? animals : [])]));
    if (!next) return;
    b.object = next; used.add(next);
    if (bare(b) && SPOT[next] && !SPOT[next].includes(b.backdrop)) b.backdrop = best(suits(b, i), b);
  });

  if (!beats.some((b) => b.enter === "tear")) { const b = beats.slice(1).find((_, k) => k + 1 >= Math.floor(beats.length / 2)); if (b) b.enter = "tear"; }
  return beats;
}
