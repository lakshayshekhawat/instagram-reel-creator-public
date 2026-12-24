// Paper collage look: words land big as they are spoken, a prop acts out the line, and the owner's cutout reacts (or not).
import { BOBBLE_CSS, FIT_PROPS, bobbleHtml, bobbleMotion } from "./bobble.mjs";
import { PRESENTER_STORY, presenterDirections } from "./presenter.mjs";
import fs from "node:fs";
import path from "node:path";
import { canTalk, miniHeadMotion, miniHeadSvg, miniMeMotion, miniMeSvg, MINI_FACES, MINI_POSES } from "./mini-me.mjs";
import { PUBLIC_DIR } from "./paths.mjs";
import { buildPlaces, cleanLook, cleanPose } from "./places.mjs";
import { cleanAct } from "./act.mjs";
import { cleanFrame } from "./frames.mjs";
import { besidePoster, OBJECT_IDS, PLACE_IDS, WEARS } from "./real-art.mjs";
import { cleanStickers, isRide, RIDES, RIDES_CSS, RIDE_WORDS, rideHtml, rideMotion, STICKER_WORDS, stickersHtml, stickersMotion } from "./rides.mjs";

export const COLLAGE_BACKDROPS = ["stripes", "grid", "burst", "dots", "gingham", "notebook"];
export const COLLAGE_PROPS = ["chat", "error", "checklist", "stat", "code", "note", "versus", "search", "phone", "calendar", "bug", "idea", "target", ...RIDES, "photo", "none"];

/** Each set is a different brand mood, not the same cards in new colours. */
export const COLLAGE_THEMES = {
  "candy-stripe": { label: "Candy stripe", outfit: "overshirt", photoOutfits: ["floral", "charcoal", "peach"], bg: "#f7f4e8", soft: "#d6e2c5", ink: "#231c19", pop: "#1f6fe5", pop2: "#ff5a4e", card: "#fffdf7", shout: "#ffd84a", serif: "Newsreader", backdrops: ["stripes", "burst", "stripes", "dots"] },
  "night-desk": { label: "Night desk", outfit: "knit", photoOutfits: ["yellow", "white", "peach", "tan"], bg: "#17223b", soft: "#2c3d63", ink: "#fff6e4", pop: "#ffcf3f", pop2: "#ff7d5c", card: "#fff8ea", shout: "#8ee3c8", serif: "Newsreader", backdrops: ["grid", "dots", "burst", "grid"] },
  "zine-pop": { label: "Loud zine", outfit: "varsity", photoOutfits: ["charcoal", "white", "floral"], bg: "#ffd23d", soft: "#ffbf1f", ink: "#16120f", pop: "#e3262e", pop2: "#1746d1", card: "#ffffff", shout: "#ff9ec4", serif: "Impact", backdrops: ["burst", "dots", "stripes", "burst"] },
  "study-notes": { label: "Study notes", outfit: "varsity", photoOutfits: ["tan", "charcoal", "floral"], bg: "#fbfaf5", soft: "#cfdcf0", ink: "#26304a", pop: "#e2572b", pop2: "#2f8f6b", card: "#fff7c9", shout: "#bfe6ff", serif: "Newsreader", backdrops: ["notebook", "grid", "notebook", "dots"] },
  // From two reels the owner saved (23 Dec 2026). "only": these looks have their own paper, so a plan can't ask for another one.
  // The owner approved both on 23 Dec 2026. A new look starts with "trial: true": the planner skips it until its sample is approved.
  "field-notes": { label: "Field notes", look: "notes", outfit: "overshirt", photoOutfits: ["charcoal", "tan", "floral"], bg: "#f8f3dc", soft: "#ebe4c6", ink: "#432c20", pop: "#ee9ab4", pop2: "#e0708f", card: "#fffdf7", shout: "#bfe0a3", serif: "Rounded", backdrops: ["pinstripe", "pinstripe", "burst", "pinstripe"], only: ["pinstripe", "burst", "spyglass", "dim"] },
  "real-places": { label: "Real places", look: "places", outfit: "overshirt", photoOutfits: ["tan", "charcoal", "floral"], bg: "#b1a5c5", soft: "#d8d0e2", ink: "#1d1a17", pop: "#d3201f", pop2: "#ffd94a", card: "#fffdf7", shout: "#ffd94a", serif: "TimesB", backdrops: PLACE_IDS, only: PLACE_IDS },
  "stop-motion": { label: "Stop motion", look: "pad", outfit: "varsity", photoOutfits: ["white", "charcoal", "peach"], bg: "#f0eab2", soft: "#cdc98f", ink: "#14110d", pop: "#3f9ad6", pop2: "#ee6b9d", card: "#fffdf7", shout: "#f7a8c4", serif: "TimesB", backdrops: ["legal"], only: ["legal"] },
};

/** Fonts of the hand-made looks. They come with Windows or the app, and are copied into each build. */
export const LOOK_FONTS = [
  { family: "Hand", file: "hand.ttf", from: "C:/Windows/Fonts/segoeprb.ttf" },
  { family: "Impact", file: "impact.ttf", from: "C:/Windows/Fonts/impact.ttf" },
  { family: "Newsreader", file: "newsreader.woff2", from: path.join(PUBLIC_DIR, "fonts", "newsreader-italic-latin.woff2"), weight: "200 800" },
  { family: "Rounded", file: "rounded.ttf", from: "C:/Windows/Fonts/ARLRDBD.TTF" },
  { family: "Storybook", file: "storybook.ttf", from: "C:/Windows/Fonts/POORICH.TTF" },
  { family: "TimesB", file: "timesb.ttf", from: "C:/Windows/Fonts/timesbd.ttf" },
  { family: "TimesBI", file: "timesbi.ttf", from: "C:/Windows/Fonts/timesbi.ttf" },
  { family: "Typew", file: "typew.ttf", from: "C:/Windows/Fonts/courbd.ttf" },
];
export const FONT_FACES = LOOK_FONTS.map((f) => `
      @font-face { font-family: "${f.family}"; src: url("assets/fonts/${f.file}"); font-weight: ${f.weight || "400 800"}; font-display: block; }`).join("");
export function copyLookFonts(dir) {
  for (const f of LOOK_FONTS) if (fs.existsSync(f.from)) fs.copyFileSync(f.from, path.join(dir, f.file));
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const bare = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const n3 = (n) => Number(n.toFixed(3));

/** "[laugh]" and friends are for the voice only. */
export const withoutSounds = (text) => String(text || "").replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();

// Words that never deserve the big handwriting, and that a phrase should not end on.
const SMALL = new Set("a an the of to in on at for by with from and or but so if is are was were be it its it's this that these those i you your my me we our they their he she his her not no as than then into about who who's what when where which how why can will just very".split(" "));

/** Splits a spoken line where a person would breathe: at punctuation, then into at most five words, keeping quotes and the key words whole. */
export function phrases(text, keyWords = "") {
  const key = String(keyWords).split(/\s+/).map(bare).filter(Boolean);
  const out = [];
  for (const part of withoutSounds(text).split(/(?<=[.!?…,:;]['"’”]?)\s+/)) {
    const words = part.split(/\s+/).filter(Boolean);
    let quoted = false;
    // glued[i]: words i and i+1 stay together.
    const glued = words.map((w, i) => {
      if (/^['"‘“]/.test(w)) quoted = true;
      if (/['"’”][.,!?…:;]*$/.test(w)) quoted = false;
      return quoted || key.some((k, n) => n < key.length - 1 && bare(w) === k && bare(words[i + 1] || "") === key[n + 1]);
    });
    for (let from = 0; from < words.length;) {
      const left = words.length - from;
      let take = left;
      if (left > 5) {
        let best = -Infinity;
        for (let n = 2; n <= 5; n++) {
          const end = from + n - 1;
          const score = (glued[end] ? -6 : 0) + (SMALL.has(words[end].toLowerCase()) ? -4 : 0) + (left - n === 1 ? -5 : 0) - Math.abs(n - 4);
          if (score > best) { best = score; take = n; }
        }
      }
      out.push(words.slice(from, from + take).join(" "));
      from += take;
    }
  }
  // A lone short word joins its neighbour, so nothing flashes by unread.
  return out.reduce((acc, p) => (acc.length && (p.split(" ").length < 2 || acc.at(-1).split(" ").length < 2) && (acc.at(-1) + p).length < 26 ? [...acc.slice(0, -1), `${acc.at(-1)} ${p}`] : [...acc, p]), []);
}

/** When each phrase is said. Uses real word times when there are any, or shares the time by length. */
export function phraseTimes(b) {
  const list = phrases(b.spokenLine, b.highlightWord);
  const from = b.speechStartSec ?? b.startSec, to = Math.max(from + 0.5, b.speechEndSec ?? b.endSec);
  const weight = (p) => p.length + (/[.!?…]$/.test(p) ? 5 : /[,:;]$/.test(p) ? 2 : 0);
  const total = list.reduce((s, p) => s + weight(p), 0) || 1;
  let at = from;
  return list.map((text) => {
    const start = at;
    at += (weight(text) / total) * (to - from);
    return { text, start: n3(start), end: n3(at) };
  });
}

function phraseHtml(text, hot) {
  const words = text.split(" ");
  const hits = words.map((w) => hot.includes(bare(w)));
  const small = (w) => SMALL.has(w.toLowerCase().replace(/[^a-z']/g, ""));
  if (hits.some((h, i) => h && !small(words[i]))) {
    // "not" counts inside "still not working", but not on its own.
    hits.forEach((h, i) => { if (h && small(words[i]) && !hits[i - 1] && !hits[i + 1]) hits[i] = false; });
  } else {
    hits.fill(false);
    const best = words.reduce((m, w, i) => (!small(w) && bare(w).length > (m < 0 ? 3 : bare(words[m]).length) ? i : m), -1);
    if (best >= 0) hits[best] = true;
  }
  let html = "", run = [];
  const flush = () => { if (run.length) html += `<span class="cw-hot">${esc(run.join(" "))}</span> `; run = []; };
  words.forEach((w, i) => { if (hits[i]) run.push(w.replace(/[,.;:]$/, "")); else { flush(); html += `<span class="cw">${esc(w)}</span> `; } });
  flush();
  return html;
}

const rays = `<svg class="rays" viewBox="0 0 200 120"><g stroke="currentColor" stroke-width="11" stroke-linecap="round"><path d="M100 10V52M42 26L66 60M158 26L134 60M8 74L46 86M192 74L154 86"/></g></svg>`;

// Drawn extras of the two looks: binoculars around the character, a camera frame, and the editor's selection box with paper stars.
const leaf = (x, r, h, c) => `<path transform="translate(${x} 1500) rotate(${r})" d="M0 0C-46 ${-h * 0.4} -34 ${-h * 0.8} 0 ${-h}C34 ${-h * 0.8} 46 ${-h * 0.4} 0 0Z" fill="${c}" stroke="#432c20" stroke-width="6"/><path transform="translate(${x} 1500) rotate(${r})" d="M0 -10V${-h * 0.8}" stroke="#432c20" stroke-width="4"/>`;
const spyglass = (id) => `<svg class="spy" viewBox="0 0 1080 1920">${leaf(150, -14, 330, "#9ccb7c")}${leaf(250, 9, 260, "#bfe0a3")}${leaf(350, -6, 200, "#9ccb7c")}${leaf(760, 8, 220, "#bfe0a3")}${leaf(850, -10, 300, "#9ccb7c")}${leaf(950, 13, 340, "#bfe0a3")}<mask id="${id}-spy"><rect width="1080" height="1920" fill="#fff"/><circle cx="360" cy="1130" r="345" fill="#000"/><circle cx="720" cy="1130" r="345" fill="#000"/></mask><rect width="1080" height="1920" fill="#432c20" mask="url(#${id}-spy)"/></svg>`;
const recFrame = `<svg class="rec" viewBox="0 0 900 1080"><path d="M20 130V20H130M770 20H880V130M880 950V1060H770M130 1060H20V950" fill="none" stroke="#432c20" stroke-width="12"/><circle cx="76" cy="84" r="15" fill="#e0708f"/><text x="104" y="98" font-family="Rounded, sans-serif" font-size="40" fill="#432c20">REC</text></svg>`;
const star = (x, y, s, r) => `<path class="star" transform="translate(${x} ${y}) rotate(${r}) scale(${s})" d="M0 -50L14 -17L49 -15L22 8L31 43L0 23L-31 43L-22 8L-49 -15L-14 -17Z" fill="#e2b93b" stroke="#a87f1d" stroke-width="5" stroke-linejoin="round"/>`;
const stars = `<svg class="deco" viewBox="0 0 1000 900">${star(70, 170, 1.2, -12)}${star(915, 90, 1.5, 14)}${star(120, 760, 0.9, 20)}${star(930, 700, 1.1, -18)}</svg>`;
const selection = `<svg class="deco" viewBox="0 0 1000 900"><rect x="40" y="30" width="900" height="830" fill="none" stroke="#7d3bdc" stroke-width="8"/><g fill="#fff" stroke="#cfc6de" stroke-width="3"><circle cx="40" cy="30" r="22"/><circle cx="940" cy="30" r="22"/><circle cx="40" cy="860" r="22"/><circle cx="940" cy="860" r="22"/><rect x="430" y="19" width="120" height="22" rx="11"/><rect x="430" y="849" width="120" height="22" rx="11"/></g><path d="M905 470L905 580L931 556L948 594L968 585L951 548L986 546Z" fill="#fff" stroke="#14110d" stroke-width="7" stroke-linejoin="round"/></svg>`;

export function propHtml(b, i) {
  const t = (b.propText || []).map((x) => String(x || "").trim()).filter(Boolean).slice(0, 4);
  const li = (f) => t.map(f).join("");
  switch (b.prop) {
    case "chat": return `<div class="pr chat">${li((x, k) => `<div class="step bub ${k % 2 ? "them" : "me"}">${esc(x)}</div>`)}</div>`;
    case "error": return `<div class="pr win"><div class="bar"><i></i><i></i><i></i></div><div class="err step"><b>!</b><span>${esc(t[0] || "Something broke")}</span></div>${t[1] ? `<div class="errsub step">${esc(t[1])}</div>` : ""}</div>`;
    case "checklist": return `<div class="pr paper"><div class="tape"></div>${li((x) => `<div class="step row"><svg viewBox="0 0 40 40"><rect x="4" y="4" width="32" height="32" rx="7"/><path class="tick" d="M11 21L18 28L31 11"/></svg><span>${esc(x)}</span></div>`)}</div>`;
    case "stat": return `<div class="pr stat"><div class="step num" style="font-size:${Math.min(210, Math.round(880 / Math.max(1, (t[0] || "").length)))}px">${esc(t[0] || "")}</div>${t[1] ? `<div class="step cap">${esc(t[1])}</div>` : ""}</div>`;
    case "code": return `<div class="pr win dark"><div class="bar"><i></i><i></i><i></i></div>${li((x) => `<div class="step cl"><em>›</em> ${esc(x)}</div>`)}</div>`;
    case "note": return `<div class="pr sticky"><div class="tape"></div>${li((x) => `<div class="step">${esc(x)}</div>`)}</div>`;
    case "versus": return `<div class="pr versus"><div class="step bad"><b>✕</b><span>${esc(t[0] || "")}</span></div><div class="step good"><b>✓</b><span>${esc(t[1] || "")}</span></div></div>`;
    case "search": return `<div class="pr"><div class="step search"><svg viewBox="0 0 48 48"><circle cx="20" cy="20" r="13"/><path d="M30 30L43 43"/></svg><span>${esc(t[0] || "")}</span><u></u></div></div>`;
    case "phone": return `<div class="pr phone"><div class="notch"></div>${li((x) => `<div class="step push"><b></b><span>${esc(x)}</span></div>`)}</div>`;
    case "calendar": return `<div class="pr cal"><div class="top">${esc(t[0] || "TODAY")}</div><div class="step day">${esc(t[1] || "")}</div></div>`;
    case "bug": return `<svg class="pr bug" viewBox="0 0 320 260"><g class="step"><path d="M70 80L28 48M62 136H12M74 188L34 222M250 80L292 48M258 136H308M246 188L286 222" stroke="#231c19" stroke-width="13" stroke-linecap="round"/><ellipse cx="160" cy="146" rx="98" ry="92" fill="#e8443a" stroke="#231c19" stroke-width="9"/><path d="M160 60V236" stroke="#231c19" stroke-width="7"/><circle cx="110" cy="120" r="17"/><circle cx="116" cy="184" r="13"/><circle cx="208" cy="124" r="15"/><circle cx="204" cy="188" r="16"/><path d="M100 72C104 20 216 20 220 72C190 92 130 92 100 72Z" fill="#231c19"/><circle cx="138" cy="58" r="13" fill="#fff"/><circle cx="182" cy="58" r="13" fill="#fff"/><circle cx="141" cy="61" r="6"/><circle cx="179" cy="61" r="6"/></g></svg>`;
    case "idea": return `<svg class="pr bulb" viewBox="0 0 260 300"><g class="step"><path d="M130 58C76 58 50 100 58 144C64 176 92 188 96 222H164C168 188 196 176 202 144C210 100 184 58 130 58Z" fill="#ffd84a" stroke="#231c19" stroke-width="9" stroke-linejoin="round"/><path d="M106 160L122 142L138 160L154 142V218" fill="none" stroke="#231c19" stroke-width="7" stroke-linejoin="round"/><rect x="94" y="222" width="72" height="44" rx="12" fill="#c7ced8" stroke="#231c19" stroke-width="9"/><path d="M130 10V34M36 40L56 60M224 40L204 60M6 130H32M254 130H228" stroke="#ff8a3c" stroke-width="12" stroke-linecap="round"/></g></svg>`;
    case "target": return `<svg class="pr bulb" viewBox="0 0 300 300"><g class="step"><circle cx="150" cy="150" r="128" fill="#fff" stroke="#231c19" stroke-width="9"/><circle cx="150" cy="150" r="92" fill="#e8443a"/><circle cx="150" cy="150" r="58" fill="#fff"/><circle cx="150" cy="150" r="26" fill="#e8443a"/><path d="M150 150L262 38M262 38L228 40M262 38L260 72" stroke="#231c19" stroke-width="13" stroke-linecap="round"/></g></svg>`;
    case "photo": return `<div class="pr stack">${(b.photos?.length ? b.photos : [b.photo]).map((p) => `<div class="step photo"><div class="tape"></div>${p}</div>`).join("")}</div>`;
    default: return "";
  }
}

/** "presenter" is drawn by lib/presenter.mjs. It is a kind of post of its own, so it isn't one of the looks to choose from. */
export const PRESENTER = "presenter";
export const isCollageTheme = (id) => id === PRESENTER || Object.hasOwn(COLLAGE_THEMES, String(id || ""));

const wordy = new Set(["chat", "error", "checklist", "stat", "code", "note", "versus", "search", "phone", "calendar"]);

/** Fills gaps in a plan so that every beat can be drawn. A prop that needs words is dropped when it has none. */
export function cleanCollageBeat(b, i, count, theme) {
  let propText = (Array.isArray(b.propText) ? b.propText : []).map((x) => String(x || "").replace(/[\p{Extended_Pictographic}\uFE0F✓✔✕✗]/gu, "").trim().slice(0, 44)).filter(Boolean);
  let prop = COLLAGE_PROPS.includes(b.prop) ? b.prop : "none";
  if (b.photo) prop = "photo";
  else if (prop === "photo") prop = "none";
  // A plan made for the older card look has a sticker and a headline: show the headline on a note.
  if (!b.prop && !b.photo && b.heroSticker && b.heroSticker !== "none" && b.headline) { prop = "note"; propText = [b.headline]; }
  const usable = (wordy.has(prop) && !propText.length) || (prop === "versus" && propText.length < 2) ? "none" : prop;
  // Both arms up would cover the prop beside the character.
  const ride = isRide(usable);
  const asked = ride ? (["wave", "cheer", "shrug", "point"].includes(b.pose) ? b.pose : "cheer") : b.pose === "cheer" && usable !== "none" ? "point" : b.pose;
  const pose = MINI_POSES.includes(asked) ? asked : i === 0 ? "wave" : usable === "none" ? "hips" : "point";
  return { ...b, prop: usable, propText, stickers: ride ? [] : cleanStickers(b.stickers), pose, face: b.face || "excited", backdrop: (theme.only || COLLAGE_BACKDROPS).includes(b.backdrop) ? b.backdrop : theme.backdrops[i % theme.backdrops.length], last: i === count - 1,
    ...(theme.look === "places" ? { object: usable === "none" || besidePoster({ ...b, prop: usable }) ? String(b.object || "").toLowerCase().replace(/[^a-z0-9 -]/g, "").trim().slice(0, 30).replace(/^none$/, "") : "", act: b.act && !isRide(usable) ? cleanAct(b.act, { line: b.spokenLine, first: i === 0 }) : null, wear: WEARS.includes(b.wear) ? b.wear : "", enter: b.enter === "tear" ? "tear" : "cut", frame: cleanFrame(b.frame) } : {}) };
}

/** When each of a scene's pictures shows: a new one lands where a phrase starts, or evenly when there are too few phrases. */
export function shotTimes(b, count) {
  const says = phraseTimes(b), len = b.endSec - b.startSec;
  const starts = Array.from({ length: count }, (_, k) => {
    const even = b.startSec + (len * k) / count;
    if (!k) return b.startSec;
    const near = says.map((p) => p.start).reduce((m, s) => (Math.abs(s - even) < Math.abs(m - even) ? s : m), Infinity);
    return Math.abs(near - even) < (len / count) * 0.35 ? near : even;
  });
  return starts.map((s, k) => ({ start: n3(s), end: n3(starts[k + 1] ?? b.endSec) }));
}

/** The person from the owner's photos: a paper cutout, or a framed photo where no clean cutout could be made. */
export function castHtml(b, i, alone, bobble, box = null) {
  const boxW = box ? box.w : bobble ? (alone ? 730 : 620) : alone ? 940 : 700, boxH = box ? box.h : alone ? 1150 : 1090;
  return b.shots.map((s, k) => {
    if (s.html) return `<div class="shot framed" id="sh-${i}-${k}"><div class="fig photo"><div class="tape"></div>${s.html}</div></div>`;
    const scale = Math.min(boxW / s.width, (boxH + (s.cutBottom ? 90 : 0)) / s.height);
    return `<div class="shot cut${s.cutBottom ? " low" : ""}" id="sh-${i}-${k}"><img class="fig" src="${s.src}" alt="" style="width:${Math.round(s.width * scale)}px;height:${Math.round(s.height * scale)}px" /></div>`;
  }).join("");
}

export function castMotion(b, i) {
  return shotTimes(b, b.shots.length).flatMap(({ start, end }, k) => {
    const id = `#sh-${i}-${k}`, tilt = (i + k) % 2 ? 1 : -1, left = Math.max(0.3, end - start - 0.45);
    return [
      ...(k ? [`tl.set("#sh-${i}-${k - 1}", { opacity: 0 }, ${start});`] : []),
      `tl.set("${id}", { opacity: 1 }, ${start});`,
      `tl.from("${id} .fig", { y: 760, rotation: ${tilt * 9}, duration: 0.4, ease: "back.out(1.5)" }, ${n3(start + 0.02)});`,
      `tl.to("${id} .fig", { rotation: ${tilt * 1.8}, duration: 0.5, repeat: ${Math.max(1, Math.floor(left / 0.5))}, yoyo: true, ease: "sine.inOut" }, ${n3(start + 0.44)});`,
    ];
  });
}

/** Returns the scene markup, styles and timeline lines for the paper composer. headSrc(face) gives the picture path; null = no character. */
export function buildCollage({ beats, themeId = "candy-stripe", headSrc = null, captions = true, outfit = "", clothesSrc = null, bobble = null, stickerSrc = null, art = (f) => f, objects = {}, picks = {} }) {
  const th = COLLAGE_THEMES[themeId] || COLLAGE_THEMES["candy-stripe"];
  const list = beats.map((b, i) => cleanCollageBeat(b, i, beats.length, th));
  if (th.look === "places") {
    const made = buildPlaces({ list, th, headSrc, outfit, clothesSrc, captions, bobble, stickerSrc, art, objects, picks });
    return { ...made, css: FONT_FACES + collageCss(th) + RIDES_CSS + (bobble ? BOBBLE_CSS : "") + made.css, timeline: made.timeline.map((l) => `      ${l}`), beats: list, background: th.bg };
  }
  const tl = [];
  const html = list.map((b, i) => {
    const hot = String(b.highlightWord || "").split(/\s+/).map(bare).filter(Boolean);
    const cast = Boolean(b.shots?.length);
    if (cast && (b.shots.length > 1 || (isRide(b.prop) && b.shots[0].html))) b.prop = "none"; // the pictures need the room
    const ride = isRide(b.prop);
    const id = `mm${i}`, alone = b.prop === "none" || ride;
    const side = alone ? "mid" : i % 2 || bobble ? "right" : "left"; // the bobblehead stands bottom left, under the prop
    const S = `#cs-${i}`;
    // Stop motion shows just the big head when there is no prop; the binoculars need him in the middle.
    // The bobblehead takes the bottom left: one sticker, and only where no object stands above it.
    if (stickerSrc) b.stickers = b.stickers.filter(stickerSrc); // one without a picture is left out, so two styles never mix
    if (bobble) b.stickers = alone ? b.stickers.slice(0, 1) : [];
    const bigHead = th.look === "pad" && alone && !ride && headSrc;
    const spy = b.backdrop === "spyglass" && alone && !ride && headSrc;
    if (b.backdrop === "spyglass" && !spy) b.backdrop = "pinstripe";
    const say = captions ? phraseTimes(b) : [{ text: b.headline || phrases(b.spokenLine)[0] || "", start: n3(b.startSec + 0.08), end: b.endSec }];
    tl.push(`tl.set("${S}", { opacity: 1, zIndex: ${10 + i} }, ${b.startSec});`);
    if (i && th.look) tl.push(`tl.set("#cs-${i - 1}", { opacity: 0 }, ${b.startSec});`);
    else if (i) {
      const move = [`x: 1080`, `y: 1920`, `scale: 0.2, rotation: -9`, `x: -1080`][i % 4];
      tl.push(`tl.from("${S}", { ${move}, duration: 0.3, ease: "power3.out" }, ${b.startSec});`, `tl.set("#cs-${i - 1}", { opacity: 0 }, ${n3(b.startSec + 0.3)});`);
    }
    if (!th.look || b.backdrop === "burst") tl.push(`tl.fromTo("${S} .bd", { scale: 1.02 }, { scale: 1.13, rotation: ${b.backdrop === "burst" ? 9 : 0}, duration: ${n3(b.endSec - b.startSec)}, ease: "none" }, ${b.startSec});`);
    say.forEach((p, k) => {
      // With the big head, a phrase above and the next one below stay up as a pair.
      const next = bigHead && k % 2 === 0 ? k + 2 : k + 1;
      const P = `#cp-${i}-${k}`, until = next >= say.length ? b.endSec + 0.3 : say[next].start;
      tl.push(`tl.set("${P}", { opacity: 1 }, ${p.start});`, `tl.from("${P}", { scale: 0.86, y: 26, duration: 0.16, ease: "back.out(2)" }, ${p.start});`,
        th.look === "notes" ? `tl.from("${P} .cw-hot", { backgroundSize: "0% 84%", duration: 0.24, ease: "power2.out" }, ${n3(p.start + 0.1)});` : `tl.from("${P} .cw-hot", { scale: 0.4, rotation: -14, duration: 0.26, ease: "back.out(2.6)" }, ${n3(p.start + 0.06)});`, `tl.set("${P}", { opacity: 0 }, ${n3(until)});`);
    });
    // The prop's parts arrive one by one while the line is spoken.
    const steps = Math.max(1, (propHtml(b, i).match(/class="step/g) || []).length);
    const from = b.startSec + 0.25, gap = Math.min(0.9, Math.max(0.22, ((b.speechEndSec ?? b.endSec) - from) * 0.7 / steps));
    if (!alone) {
      tl.push(`tl.from("${S} .pr", { scale: 0.5, rotation: ${i % 2 ? 16 : -16}, y: 180, duration: 0.36, ease: "back.out(1.7)" }, ${n3(from - 0.1)});`);
      tl.push(`tl.from("${S} .step", { scale: 0.3, opacity: 0, duration: 0.24, stagger: ${n3(gap)}, ease: "back.out(2.2)" }, ${n3(from + 0.12)});`);
      if (b.prop === "checklist") tl.push(`tl.from("${S} .tick", { strokeDashoffset: 40, duration: 0.2, stagger: ${n3(gap)} }, ${n3(from + 0.36)});`);
      const shake = ["error", "bug", "phone"].includes(b.prop);
      const left = Math.max(0.4, b.endSec - from - 0.7);
      tl.push(shake
        ? `tl.to("${S} .prw", { x: 9, rotation: 1.4, duration: 0.07, repeat: ${Math.max(3, Math.min(11, Math.floor(left / 0.07) | 1))}, yoyo: true, ease: "none" }, ${n3(from + 0.5)});`
        : `tl.to("${S} .prw", { y: -16, rotation: 1.2, duration: 0.6, repeat: ${Math.max(1, Math.floor(left / 0.6))}, yoyo: true, ease: "sine.inOut" }, ${n3(from + 0.4)});`);
    }
    // In Field notes a narrator tells the story, so his mouth only moves on his own lines.
    const talks = canTalk(b.face) && (b.speaker ? b.speaker === "alex" : th.look !== "notes");
    tl.push(...stickersMotion(b, i, say));
    if (ride) tl.push(...rideMotion(b, i));
    if (ride && !cast && headSrc) tl.push(...miniMeMotion({ id, talks, seated: true, pose: b.pose, start: b.startSec, speechStart: b.speechStartSec ?? b.startSec, speechEnd: b.speechEndSec ?? b.endSec, end: b.endSec, words: withoutSounds(b.spokenLine).split(" ").length }));
    if (ride) { /* drawn and moved as one piece */ }
    else if (cast) tl.push(...castMotion(b, i));
    else if (bigHead) tl.push(...miniHeadMotion({ id, talks, start: b.startSec, speechStart: b.speechStartSec ?? b.startSec, speechEnd: b.speechEndSec ?? b.endSec, end: b.endSec }));
    else if (headSrc) {
      tl.push(...miniMeMotion({ id, talks, pose: b.pose, flip: side === "right", start: b.startSec, speechStart: b.speechStartSec ?? b.startSec, speechEnd: b.speechEndSec ?? b.endSec, end: b.endSec, words: withoutSounds(b.spokenLine).split(" ").length }));
      tl.push(`tl.from("${S} .rays", { scale: 0, duration: 0.3, ease: "back.out(3)" }, ${n3(b.startSec + 0.4)});`);
    }
    const host = () => miniMeSvg({ id, pose: b.pose, face: b.face, headSrc, flip: side === "right", outfit: clothesSrc ? outfit : th.outfit, clothesSrc });
    const vehicle = ride ? rideHtml(b, i, cast ? `<img src="${b.shots[0].src}" alt="" />` : headSrc ? host() : "", outfit) : "";
    const me = ride ? "" : cast ? castHtml(b, i, alone, bobble) : !headSrc ? "" : bigHead ? `${i % 2 ? stars : selection}${miniHeadSvg({ id, face: b.face, headSrc })}`
      : `${alone && !spy ? rays : ""}${alone && !spy && th.look === "notes" && b.face === "shocked" ? recFrame : ""}${host()}`;
    return `<section id="cs-${i}" class="cs ${side}${headSrc || cast ? " has-me" : ""}${bigHead ? " big-head" : ""}${spy ? " spying" : ""}${bobble ? " with-bobble" : ""} p-${b.prop}">
      <div class="bd bd-${b.backdrop}"></div>
      <div class="words">${say.map((p, k) => `<div class="phrase${th.look ? ` ph${k % 2}` : ""}" id="cp-${i}-${k}">${phraseHtml(p.text, hot)}</div>`).join("")}</div>
      ${alone ? "" : `<div class="prw">${propHtml(b, i)}</div>`}
      ${me ? `<div class="me${cast ? " cast" : ""}${cast && bobble ? " beside" : ""}">${me}</div>` : ""}${spy ? spyglass(id) : ""}${vehicle}${stickersHtml(b, i, stickerSrc)}
    </section>`;
  }).join("\n");
  if (bobble && list.length) tl.unshift(FIT_PROPS), tl.push(...bobbleMotion({ start: list[0].startSec, end: list.at(-1).endSec, scenes: list.map((b) => b.startSec) }));
  // Stop motion: every movement goes in a few hard steps instead of gliding.
  const moves = th.look === "pad" ? tl.map((l) => l.replace(/ease: "[^"]+"/, 'ease: "steps(3)"')) : tl;
  return { html: bobble ? `${html}\n${bobbleHtml(bobble)}` : html, css: FONT_FACES + collageCss(th) + RIDES_CSS + (bobble ? BOBBLE_CSS : "") + (LOOK_CSS[th.look]?.(th) || ""), timeline: moves.map((l) => `      ${l}`), beats: list, background: th.bg };
}

/** How the story is told in the looks that have their own voice. Real places tells it the way Field notes does, so moving between them keeps the script. */
const DOCUMENTARY = `THE STORY: a tiny nature documentary about the creator, told in the third person ("This is Alex. He...", "Let's observe him in the wild."). A calm, dry narrator reports true, very specific habits; he looks caught out, and may cut in with 2 to 4 short lines of his own, in the first person ("I can explain."). Contrast is the joke: what he tells others, then what he does. End on an open question or a "part two?" and one reason to follow. This beats any instruction below to talk to "you".\n`;
const LOOK_STORY = {
  places: DOCUMENTARY,
  notes: `${DOCUMENTARY}- "backdrop": pinstripe is the normal paper. spyglass (prop none, pose laptop, once at most) is the "in the wild" shot. dim is for doubt or a confession. burst is for the one big moment.\n`,
  pad: `THE STORY: a quick, cheeky how-to on a yellow legal pad, moving like stop motion. With prop none the screen is just the creator's big talking head, with words above and below it: use that for the hook, for reactions and for the ending. The first line is a secret worth knowing ("No one's telling you..."). Then very short steps, one action each ("Open it. Paste this. Done."). "highlightWord" is the tool or the result.\n`,
};

/** How a story is told in this look, for whoever writes the words. Empty for looks that suit any script. */
export const lookStory = (themeId, cast = "") => themeId === PRESENTER ? PRESENTER_STORY : (cast === "photos" ? photoStory(themeId) : LOOK_STORY[COLLAGE_THEMES[themeId]?.look] || "").split("\n")[0];

/** The same story, about the person in the photos instead of the owner. */
function photoStory(themeId) {
  const look = COLLAGE_THEMES[themeId]?.look;
  return look === "notes" || look === "places"
    ? `THE STORY: a tiny, warm documentary about the person in the uploaded photos, told in the third person by a calm narrator. Use the name and pronouns in the script, and only facts from the script. It is NOT about the page's owner.
${look === "notes" ? `- "backdrop": pinstripe is the normal paper. dim is for doubt or a confession. burst is for the one big moment.\n` : ""}`
    : "THE STORY is about the person in the uploaded photos, not about the page's owner.\n";
}

/** What the builder AI is told it can use in this look. */
export function collageDirections(cast, themeId = "") {
  const withMe = cast === true || cast === "alex", photos = cast === "photos";
  if (themeId === PRESENTER) return presenterDirections(withMe);
  const th = COLLAGE_THEMES[themeId];
  const real = th?.look === "places";
  return `${photos ? photoStory(themeId) : LOOK_STORY[th?.look] || ""}THE LOOK: a hand-made paper collage. The spoken words land on screen by themselves, big, as they are said: never repeat them in a prop.
${withMe ? `THE HOST: a paper cutout of the creator (real face, drawn body) is in EVERY beat. He reacts to the line and explains the prop beside him.
- "pose": ${(real ? MINI_POSES.filter((p) => cleanPose(p) === p) : MINI_POSES).join(" | ")}. Match the feeling: shrug for confusion${real ? " or doubt" : ""}, cheer for a win (only with prop none), ${real ? "" : "think for a doubt, "}hips for a deadpan look, ${real ? "" : "laptop for working, "}point to explain. Never the same pose twice in a row.
- "face": ${(real ? MINI_FACES.filter((f) => cleanLook(f) === f) : MINI_FACES).join(" | ")} (${real ? "" : `look = turns to the prop, for "look at this"; `}eyeroll = unimpressed or sarcastic; confused = doubt or a question; shocked = bad surprise). Change the face on almost every beat, and make the change funny: excited, then an eyeroll.` : photos ? `THE HOST: the person in the uploaded photos, cut out of them like a paper sticker, is in EVERY beat.
- "mediaIds": the photo or photos for the beat (1, or 2 to 4 in turn when the line lists things). LOOK at each photo and match it to the words: the outfit photos on lines about outfits, a face mask on skincare, a smiling close-up to introduce them. Use every photo once before repeating any.
- "framedIds": photos from this beat's mediaIds to show whole, in a taped frame, instead of as a cutout. Use it only where the place matters.
- A small bobblehead of them (their real head on a drawn toy body) ${real ? "jumps about with the words" : "stands bottom left"} through the whole reel, besides the cutouts. "bobblehead", next to "beats" at the top of the plan, is true; false takes it away.
- With one photo in a beat, a prop may stand beside the person${th?.look === "places" ? ", or with prop none one real \"object\"" : ""}. With more than one, prop is none.` : `There is no drawn host on screen: the props, the words and any uploaded photos carry everything.
- "mediaIds": uploaded photos for the beat (1, or 2 to 4 in turn). LOOK at each photo and match it to the words. Use every photo once before repeating any.`}
- "prop": ONE object that acts out the line. Never the same prop twice in a row.
  chat (propText: 2-3 short messages, first one is the creator's), error (what broke, optional small detail), checklist (2-4 items), stat (one number, then what it counts: ONLY a number that is in the idea or the facts, never an invented amount), code (1-4 short lines), note (1-3 short lines), versus (always two: first the wrong way, marked with a cross, then the right way, marked with a tick), search (one search phrase), phone (2-3 notifications), calendar (a word, a day or number), bug, idea, target (no text), ${RIDE_WORDS}, photo (needs mediaIds), none (just him and the words: use it for reactions and the ending).
${real ? `- THE LOOK IS REAL PLACES AND REAL OBJECTS. Every beat happens somewhere, and the prop's words are written on a real thing: note, stat, calendar and versus on a pinned poster (a stat is circled in red; in a versus the first is crossed out and the second stamped over it), checklist on a typewriter page, code, error and search on an old monitor, chat and phone beside a ringing telephone. timemachine is a home-made time machine (a phone booth or a cardboard box) he takes off in.
- "object": with prop none, ONE real thing shown big because the line names it or acts like it; with note, stat, calendar or versus, a small one beside the poster (never an animal). Ready now: ${OBJECT_IDS.join(", ")} (the cat, the parrot and the puppy fill the screen by themselves: gasping, talking and looking sorry. One of them, once, on a punchline). Or any plain, photographable thing in one or two words (umbrella, watering can): the app looks for a photo of it. Never a person, a brand or an idea. At least 5 different ones a reel; "" where nothing in the line calls for one.
- "wear": ${WEARS.join(" | ")} | "". The hat is for looking into something, the shades for confidence. At most twice.
- "enter": cut | tear. tear rips the page open into this beat: once or twice, where the story turns.
- One running idea per reel: let the places and objects belong together. Things land fast, then hold still.
` : ""}- "stickers": ${STICKER_WORDS}. Use them on about half the beats, never with a ride.
- BE INVENTIVE: when a line names a thing, a place or a journey, SHOW it and let the host use it. A time machine, the future, the past or years: timemachine. Launching, growing or leaving: rocket. Going somewhere, commuting, racing, or an old or wild idea: the ride that fits it (car, scooter, autorickshaw, horse, dinosaur). A ride must come from the words, never just for fun. A line with a picture in it never gets a plain note or search box.
- "propText": real, specific, funny where it fits, at most 5 words each. No emoji in it: ticks and crosses are drawn for you. No made-up amounts, prices or statistics in ANY prop.
- "backdrop": ${(th?.only || COLLAGE_BACKDROPS).join(" | ")}. Change it when the thought changes.`;
}

/** How each line is said. The words themselves may already be settled. */
export const VOICE_ACTING = `- "energy": low (deadpan), normal, high (excited). Change it often: a deadpan line after an excited one is what makes it funny.
- "pauseAfterSec": 0.3 when lines run on, 0.4 normally, 0.7 to 0.9 before or after a punchline. Never rush.`;

/** How the voice should be written, so a cloned voice has something to act. */
export const VOICE_WRITING = `HOW TO WRITE THE VOICE (it is spoken by an AI copy of the creator, which sounds flat unless the words make it act):
- Write like a voice note to a friend. Short lines. Contractions. Talk to "you".
- React out loud: "Okay, be honest!", "Ooh.", "Wait, what?", "Nope!", "Yeah... I thought so."
- Mix lengths: a two-word line after a long one. Ask at least two real questions.
- Punctuation is the acting: "..." for a pause before a punchline, "!" for energy, ONE word in CAPITALS per line at most.
- [laugh], [chuckle], [sigh] or [gasp] at the start of a line, at most twice in the whole video, only where a person really would. Never on the first line: the hook starts with a word.
${VOICE_ACTING}
- No corporate words, no "in this video", nothing you would not say out loud.`;

function collageCss(t) {
  const dark = t.bg === "#17223b", edge = dark ? "#0c1426" : "#231c19", onCard = "#231c19";
  const loud = t.serif === "Impact";
  return `
      .cs { position: absolute; inset: 0; opacity: 0; overflow: hidden; background: ${t.bg}; color: ${t.ink}; }
      .bd { position: absolute; inset: -140px; }
      .bd-stripes { background: repeating-linear-gradient(90deg, ${t.soft} 0 62px, transparent 62px 124px); }
      .bd-grid { background-image: linear-gradient(${t.soft} 4px, transparent 4px), linear-gradient(90deg, ${t.soft} 4px, transparent 4px); background-size: 82px 82px; }
      .bd-dots { background-image: radial-gradient(${t.soft} 13px, transparent 14px); background-size: 74px 74px; }
      .bd-burst { inset: -600px; background: repeating-conic-gradient(from 0deg at 50% 60%, ${t.soft} 0deg 9deg, transparent 9deg 18deg); }
      .bd-gingham { background-image: linear-gradient(90deg, ${t.soft} 50%, transparent 50%), linear-gradient(${t.soft} 50%, transparent 50%); background-size: 96px 96px; opacity: .7; }
      .bd-notebook { background-image: linear-gradient(90deg, transparent 236px, #f0a3a3 236px 241px, transparent 241px), repeating-linear-gradient(transparent 0 70px, ${t.soft} 70px 74px); }
      .words { position: absolute; left: 60px; right: 60px; top: 210px; height: 440px; z-index: 5; }
      .phrase { position: absolute; inset: 0; opacity: 0; display: flex; flex-wrap: wrap; align-content: center; justify-content: center; align-items: baseline; column-gap: 24px; row-gap: 2px; text-align: center; }
      .cw { font-family: "${t.serif}", Georgia, serif; font-weight: ${loud ? 400 : 600}; font-size: ${loud ? 104 : 104}px; line-height: 1.06; letter-spacing: ${loud ? "0" : "-2px"}; ${loud ? "text-transform: uppercase;" : ""} text-shadow: 0 0 14px ${t.bg}, 0 0 14px ${t.bg}, 0 0 6px ${t.bg}; }
      .cw-hot { display: inline-block; font-family: "Hand", cursive; font-weight: 700; font-size: 148px; line-height: 1.1; color: ${t.pop}; transform: rotate(-3deg); letter-spacing: -3px; -webkit-text-stroke: 26px ${dark ? "#0a1122" : "#fffdf8"}; paint-order: stroke fill; filter: drop-shadow(0 9px 0 rgba(0,0,0,.16)); padding: 0 14px; }
      .prw { position: absolute; z-index: 3; top: 720px; width: 600px; display: flex; justify-content: center; }
      .left .prw { right: 34px; } .right .prw { left: 34px; }
      .cs:not(.has-me) .prw { left: 0; right: 0; width: 1080px; top: 860px; transform-origin: 50% 40%; zoom: 1; }
      .cs:not(.has-me) .pr { zoom: 1.45; }
      .cs:not(.has-me).mid .words { top: 560px; height: 700px; zoom: 1; }
      .cs:not(.has-me).mid .cw { font-size: 138px; } .cs:not(.has-me).mid .cw-hot { font-size: 196px; }
      .me { position: absolute; bottom: 180px; width: 590px; z-index: 4; }
      .left .me { left: 0; } .right .me { right: 0; } .mid .me { left: 200px; width: 680px; bottom: 60px; }
      .mini-me { width: 100%; display: block; overflow: visible; }
      .rays { position: absolute; left: 50%; top: -86px; width: 330px; margin-left: -165px; color: ${t.pop2}; }
      .pr { position: relative; color: ${onCard}; font-family: "Montserrat", sans-serif; font-weight: 800; font-size: 40px; line-height: 1.2; }
      .paper, .win, .versus > div, .cal { background: ${dark ? t.card : "#fffdf7"}; border: 7px solid ${edge}; box-shadow: 0 0 0 11px #fffdf8, 0 24px 34px rgba(0,0,0,.28); }
      .tape { position: absolute; top: -34px; left: 50%; width: 170px; height: 50px; margin-left: -85px; background: ${t.shout}; opacity: .9; transform: rotate(-4deg); }
      .chat { display: flex; flex-direction: column; gap: 22px; width: 560px; }
      .bub { padding: 24px 32px; border-radius: 36px; border: 6px solid ${edge}; box-shadow: 0 0 0 8px #fffdf8, 0 16px 22px rgba(0,0,0,.22); max-width: 88%; }
      .bub.me { position: static; width: auto; align-self: flex-end; background: ${t.pop}; color: ${t.pop === "#ffcf3f" ? onCard : "#fff"}; border-bottom-right-radius: 8px; } .bub.them { align-self: flex-start; background: #fffdf7; border-bottom-left-radius: 8px; }
      .paper { width: 540px; padding: 52px 40px 42px; border-radius: 12px; display: flex; flex-direction: column; gap: 28px; transform: rotate(2deg); }
      .row { display: flex; gap: 22px; align-items: center; } .row svg { width: 62px; flex: none; } .row rect { fill: #fff; stroke: ${edge}; stroke-width: 4; } .tick { fill: none; stroke: #1f9d5a; stroke-width: 6.5; stroke-linecap: round; stroke-dasharray: 40; stroke-dashoffset: 0; }
      .win { width: 550px; border-radius: 24px; overflow: hidden; padding-bottom: 34px; } .bar { display: flex; gap: 14px; padding: 20px 24px; background: ${t.shout}; border-bottom: 7px solid ${edge}; margin-bottom: 30px; } .bar i { width: 24px; height: 24px; border-radius: 50%; background: ${edge}; }
      .err { display: flex; align-items: center; gap: 24px; padding: 0 30px; font-size: 44px; } .err b { flex: none; width: 88px; height: 88px; border-radius: 50%; background: #e8443a; color: #fff; display: grid; place-items: center; font-size: 60px; } .errsub { padding: 24px 30px 0; font-size: 31px; opacity: .75; }
      .dark { background: #151a24; color: #d9f5e4; } .cl { padding: 9px 30px; font-family: Consolas, monospace; font-weight: 700; font-size: 35px; } .cl em { color: ${t.shout}; font-style: normal; }
      .stat { text-align: center; } .num { font-family: "Hand", cursive; font-size: 210px; line-height: 1; color: ${t.pop2}; -webkit-text-stroke: 30px #fffdf8; paint-order: stroke fill; filter: drop-shadow(0 14px 0 rgba(0,0,0,.18)); } .cap { display: inline-block; background: ${t.shout}; padding: 12px 28px; margin-top: 18px; transform: rotate(-2deg); }
      .sticky { width: 480px; min-height: 400px; padding: 70px 44px 44px; background: ${t.shout}; box-shadow: 0 26px 34px rgba(0,0,0,.26); font-family: "Hand", cursive; font-size: 58px; line-height: 1.25; transform: rotate(3deg); display: flex; flex-direction: column; justify-content: center; gap: 16px; } .sticky .tape { background: #ffffffb0; }
      .versus { display: flex; flex-direction: column; gap: 34px; width: 550px; } .versus > div { display: flex; align-items: center; gap: 24px; padding: 32px 30px; border-radius: 22px; } .versus b { flex: none; width: 78px; height: 78px; border-radius: 50%; color: #fff; display: grid; place-items: center; font-size: 46px; } .bad { transform: rotate(-2deg); } .bad b { background: #e8443a; } .good { transform: rotate(2deg); } .good b { background: #1f9d5a; }
      .search { display: flex; align-items: center; gap: 22px; width: 560px; padding: 30px 34px; border-radius: 60px; background: #fffdf7; border: 7px solid ${edge}; box-shadow: 0 0 0 11px #fffdf8, 0 22px 30px rgba(0,0,0,.26); } .search svg { width: 60px; flex: none; fill: none; stroke: ${t.pop}; stroke-width: 7; stroke-linecap: round; } .search u { width: 6px; height: 50px; background: ${t.pop2}; }
      .phone { width: 420px; min-height: 440px; border-radius: 58px; border: 17px solid #1b1b20; background: linear-gradient(160deg, ${t.pop}, ${t.pop2}); padding: 92px 20px 30px; display: flex; flex-direction: column; gap: 20px; box-shadow: 0 0 0 11px #fffdf8, 0 30px 40px rgba(0,0,0,.32); } .notch { position: absolute; top: 18px; left: 50%; width: 130px; height: 34px; margin-left: -65px; border-radius: 20px; background: #1b1b20; } .push { display: flex; gap: 16px; align-items: center; padding: 20px; border-radius: 26px; background: #fffffff0; font-size: 31px; } .push b { flex: none; width: 52px; height: 52px; border-radius: 15px; background: ${t.shout}; }
      .cal { width: 420px; border-radius: 26px; overflow: hidden; text-align: center; transform: rotate(4deg); } .cal .top { background: #e8443a; color: #fff; padding: 20px; font-size: 42px; } .cal .day { padding: 44px 24px; font-family: "Impact", sans-serif; font-weight: 400; font-size: 92px; line-height: 1; }
      .photo { width: 540px; padding: 22px 22px 74px; background: #fffdf8; box-shadow: 0 26px 36px rgba(0,0,0,.3); transform: rotate(3deg); } .photo img, .photo video { width: 100%; height: 600px; object-fit: cover; display: block; }
      .stack .photo + .photo { position: absolute; left: 0; top: 0; } .stack .photo:nth-child(even) { transform: rotate(-4deg); } .stack .photo:nth-child(3n) { transform: rotate(6deg); }
      .cs .me.cast { left: 0; right: 0; width: auto; top: 660px; bottom: 0; } .cs.left .me.cast { right: 430px; } .cs.right .me.cast { left: 430px; } .cs > .me.cast::before { display: none; } .cs.mid .me.cast.beside { left: 320px; } .cs.right .me.cast.beside { left: 400px; } .cs.mid .beside .photo { width: 690px; }
      .shot { position: absolute; inset: 0; opacity: 0; display: flex; align-items: flex-end; justify-content: center; } .shot.cut { padding-bottom: 96px; } .shot.low { padding-bottom: 0; margin-bottom: -22px; } .shot.framed { align-items: center; padding-bottom: 60px; }
      .shot .fig { transform-origin: 50% 100%; } .shot.cut .fig { filter: drop-shadow(0 16px 14px rgba(0,0,0,.26)); } .shot .photo { position: relative; width: 800px; } .shot .photo img, .shot .photo video { height: 860px; }
      .left .shot .photo, .right .shot .photo { width: 540px; } .left .shot .photo img, .right .shot .photo img { height: 640px; }
      .bug { width: 470px; filter: drop-shadow(6px 0 0 #fffdf8) drop-shadow(-6px 0 0 #fffdf8) drop-shadow(0 6px 0 #fffdf8) drop-shadow(0 -6px 0 #fffdf8) drop-shadow(0 20px 18px rgba(0,0,0,.3)); } .bulb { width: 420px; filter: drop-shadow(6px 0 0 #fffdf8) drop-shadow(-6px 0 0 #fffdf8) drop-shadow(0 6px 0 #fffdf8) drop-shadow(0 -6px 0 #fffdf8) drop-shadow(0 20px 18px rgba(0,0,0,.28)); }`;
}

/** What sets the two borrowed looks apart, on top of the shared collage styles. */
const LOOK_CSS = {
  notes: (t) => `
      .bd-pinstripe, .bd-dim { background: repeating-linear-gradient(90deg, ${t.soft} 0 4px, transparent 4px 17px, ${t.soft} 17px 19px, transparent 19px 41px); }
      .bd-dim { background-color: #cfc6ae; } .bd-spyglass { background: ${t.bg}; }
      .bd-burst { background: repeating-conic-gradient(from 0deg at 50% 60%, #f6cfd3 0deg 9deg, transparent 9deg 18deg); }
      .cw { font-size: 74px; font-weight: 400; letter-spacing: -1px; line-height: 1.2; text-shadow: none; }
      .phrase { column-gap: 18px; row-gap: 8px; }
      .cw-hot { font-family: "Storybook", Georgia, serif; font-weight: 400; font-size: 136px; line-height: 1.02; letter-spacing: -2px; color: ${t.ink}; -webkit-text-stroke: 0; filter: none; transform: rotate(-2deg); padding: 4px 30px 10px; border-radius: 14px 5px 16px 7px; background: linear-gradient(${t.pop}, ${t.pop}) 0 50% / 100% 84% no-repeat; }
      .ph1 .cw-hot { background-image: linear-gradient(${t.shout}, ${t.shout}); }
      .cs > .me::before { content: ""; position: absolute; left: 14%; right: 14%; bottom: -14px; height: 46px; border-radius: 50%; background: rgba(67,44,32,.14); }
      .bub.me { color: ${t.ink}; }
      .rec { position: absolute; left: -110px; top: -40px; width: 900px; }
      .rays { color: ${t.pop2}; }
      .spying .words { color: ${t.bg}; } .spying .words .cw-hot { color: ${t.ink}; } .spying .me { left: 250px; width: 580px; bottom: 110px; } .spying > .me::before { display: none; }
      .spy { position: absolute; inset: 0; width: 1080px; height: 1920px; z-index: 4; }`,
  pad: (t) => `
      .bd-legal { background-image: linear-gradient(90deg, transparent 356px, #c98a8a 356px 361px, transparent 361px), repeating-linear-gradient(transparent 0 66px, ${t.soft} 66px 69px), radial-gradient(120% 80% at 30% 20%, rgba(255,255,255,.35), transparent); }
      .cw { font-size: 128px; font-weight: 400; letter-spacing: -8px; line-height: .98; text-shadow: none; }
      .phrase { column-gap: 30px; }
      .cw-hot { font-family: "TimesBI", "Times New Roman", serif; font-weight: 400; font-size: 156px; line-height: 1; letter-spacing: -6px; color: ${t.pop}; -webkit-text-stroke: 11px ${t.ink}; filter: none; padding: 0 12px; }
      .ph1 .cw-hot { color: ${t.pop2}; }
      .num { font-family: "TimesBI", serif; -webkit-text-stroke: 14px ${t.ink}; }
      .big-head .words { top: 140px; height: 1500px; } .big-head .phrase { inset: 0 0 auto; height: 400px; align-content: flex-end; } .big-head .ph1 { inset: auto 0 0; align-content: flex-start; }
      .big-head .me { left: 40px; width: 1000px; bottom: auto; top: 590px; height: 620px; } .big-head .mini-head { position: absolute; left: 250px; top: 20px; height: 590px; width: 500px; overflow: visible; }
      .deco { position: absolute; left: 70px; top: -30px; width: 860px; height: 690px; overflow: visible; }`,
};
