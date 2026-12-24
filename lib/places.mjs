// The "Real places" look, from sample 19 (approved 24 Dec 2026): every line happens in a photographed place, with a real object, and the host does something there.
// Things land fast and then stay still. Nothing wobbles while it waits.
import { bare, castHtml, castMotion, phraseTimes, propHtml } from "./collage.mjs";
import { ACT_CSS, buildAct, castBox, WORDS_ZONE } from "./act.mjs";
import { FRAME_CSS, frameParts, PATTERNS, PICTURE_BOX } from "./frames.mjs";
import { FIT_PROPS, bobbleHtml, bobbleTrip, homeBox } from "./bobble.mjs";
import { canTalk, miniMeSvg } from "./mini-me.mjs";
import { besidePoster, objectFile, OBJECTS, placeFile, PLACES, shownStickers } from "./real-art.mjs";
import { isRide, rideHtml, rideMotion, stickersHtml, launchAt } from "./rides.mjs";

const n3 = (n) => Number(n.toFixed(3));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const SMALL = /^(a|an|the|of|to|in|on|at|for|by|with|and|or|but|so|if|is|are|was|were|be|it|its|this|that|these|those|i|you|your|my|we|they|their|he|she|his|her|not|no|as|then|into|about|who|what|when|where|which|how|why|can|will|just|very)$/;

/* ---------- words ---------- */

// Average letter widths, as a share of the font size. Used to size text before the page exists, so nothing runs off its label.
const WIDE = { hand: 0.6, mark: 0.53, strip: 0.68, shout: 0.56, imp: 0.53, times: 0.5, type: 0.6 };
/** The biggest size at which the text fits one line of this width. */
export const fitLine = (text, font, width, max, min = 30) => Math.max(min, Math.min(max, Math.floor(width / (Math.max(1, String(text).length) * WIDE[font]))));
/** The biggest size at which the lines, wrapped, fit a box. */
export function fitBox(lines, font, width, height, max, lead = 1.2, min = 26) {
  for (let size = max; size > min; size -= 2) {
    const room = Math.floor(width / (size * WIDE[font]));
    const rows = lines.reduce((sum, l) => sum + wrapped(l, room), 0);
    if (rows * size * lead <= height && lines.every((l) => l.split(/\s+/).every((w) => w.length <= room))) return size;
  }
  return min;
}
function wrapped(text, room) {
  let rows = 1, at = 0;
  for (const w of String(text).split(/\s+/)) { if (at && at + 1 + w.length > room) { rows++; at = w.length; } else at += (at ? 1 : 0) + w.length; }
  return rows;
}

/** A phrase as runs: loose words, and the key words on a label. */
function runs(text, hot) {
  const words = text.split(" ").filter(Boolean), small = (w) => SMALL.test(bare(w));
  const hits = words.map((w) => hot.includes(bare(w)) && !small(w));
  if (!hits.some(Boolean)) {
    const best = words.reduce((m, w, i) => (!small(w) && bare(w).length > (m < 0 ? 3 : bare(words[m]).length) ? i : m), -1);
    if (best >= 0) hits[best] = true;
  }
  const out = [];
  words.forEach((w, i) => { if (out.length && out.at(-1).hot === hits[i]) out.at(-1).text += ` ${w}`; else out.push({ text: w, hot: hits[i] }); });
  return out;
}

const LOOSE = { hand: 92, strip: 66 };
/** The one scene whose key word goes much bigger: never the calm opening, and only a word short enough to be big. */
export function bigWordScene(list) {
  const fits = (b, i) => i > 0 && b.prop === "none" && bare(b.highlightWord || "").length > 2 && bare(b.highlightWord).length <= 8 && !SMALL.test(bare(b.highlightWord));
  const score = (b) => (b.face === "shocked" ? 2 : 0) + (b.energy === "high" ? 1 : 0);
  let best = -1;
  list.forEach((b, i) => { if (fits(b, i) && (best < 0 || score(b) > score(list[best]))) best = i; });
  return best;
}

/** Two phrases share the space above the picture: the first stays while the second lands under it. */
export function wordPages(say, hot, { height = 350, loud = false, big = false } = {}) {
  const pages = [];
  // The big word gets the space to itself: only its own phrase stands there.
  const at = big ? say.findIndex((p) => p.text.split(/\s+/).some((w) => hot.includes(bare(w)) && !SMALL.test(bare(w)))) : -1;
  if (at >= 0) {
    const part = (from, to, more) => (to > from ? wordPages(say.slice(from, to), hot, { height, ...more }).map((page) => ({ ...page, phrases: page.phrases.map((p) => ({ ...p, k: p.k + from })) })) : []);
    const solo = part(at, at + 1, { loud: true });
    for (const page of solo) for (const p of page.phrases) for (const r of p.runs) r.size = r.hot ? Math.round(Math.min(230, 860 / (r.text.length * WIDE.shout))) : Math.min(r.size, 66);
    return [...part(0, at, {}), ...solo, ...part(at + 1, say.length, { loud })];
  }
  for (let k = 0; k < say.length; k += 2) pages.push(say.slice(k, k + 2).map((p, j) => ({ ...p, k: k + j, runs: runs(p.text, hot) })));
  return pages.map((page, n) => {
    const label = loud && n === pages.length - 1 ? "shout" : "mark";
    const rows = (scale) => page.reduce((sum, p) => {
      let at = 0, tall = 0, h = 0;
      for (const r of p.runs) {
        const size = r.hot ? Math.min(150, 860 / (r.text.length * WIDE[label])) * scale : LOOSE.hand * scale;
        const parts = r.hot ? [r.text] : r.text.split(" ");
        for (const part of parts) {
          const w = part.length * size * WIDE[r.hot ? label : "hand"] + (r.hot ? 68 : 0) + 22;
          if (at && at + w > 960) { h += tall; at = 0; tall = 0; }
          at += w;
          tall = Math.max(tall, size * (r.hot ? 1.22 : 1.08));
        }
      }
      return sum + h + tall + 16;
    }, 0);
    let scale = 1.12;
    while (scale > 0.5 && rows(scale) > height) scale -= 0.04;
    return { label, phrases: page.map((p) => ({ ...p, runs: p.runs.map((r) => ({ ...r, size: Math.round(r.hot ? Math.min(150, 860 / (r.text.length * WIDE[label])) * scale : LOOSE.hand * scale) })) })) };
  });
}

export const pagesHtml = (pages, i) => pages.map((page, n) => `<div class="rpage" id="rg-${i}-${n}">${page.phrases.map((p) => `<div class="rl" id="cp-${i}-${p.k}">${p.runs.map((r) => (r.hot
  ? `<b class="${page.label}" style="font-size:${r.size}px">${esc(r.text.replace(/[,.;:]$/, ""))}</b>`
  : r.text.split(" ").map((w) => `<span style="font-size:${r.size}px">${esc(w)}</span>`).join(" "))).join(" ")}</div>`).join("")}</div>`).join("");

/* ---------- objects that carry words ---------- */

/** Lays a flat box over the four corners of the monitor's glass. */
function onGlass(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, d = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / d, k = (dx1 * dy3 - dx3 * dy1) / d;
  return `matrix3d(${[(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1].map((v) => Number(v.toFixed(7))).join(",")})`;
}
export const GLASS = onGlass(620, 600, [[106, 167], [715, 161], [718, 803], [122, 728]]);

const pin = `<i class="pin"></i>`;
const ringSvg = (id) => `<svg class="ink" viewBox="0 0 800 300" preserveAspectRatio="none"><path id="${id}" d="M735 82C700 -8 130 -8 48 116C10 240 330 264 490 258C700 248 800 160 668 45" pathLength="100" stroke-dasharray="100"/></svg>`;

/** Which real thing carries this prop's words. */
const CARRIER = { note: "poster", stat: "poster", calendar: "poster", versus: "poster", checklist: "typewriter", code: "monitor", error: "monitor", search: "monitor", chat: "telephone", phone: "telephone" };
export const carrierOf = (prop) => CARRIER[prop] || "";

function carrierHtml(b, i, src, caller) {
  const t = b.propText;
  switch (carrierOf(b.prop)) {
    case "poster": {
      let inner;
      if (b.prop === "stat") inner = `<div class="mid"><div class="huge" style="font-size:${fitLine(t[0], "imp", 640, 270)}px">${esc(t[0])}${ringSvg(`ink-${i}`)}</div></div>${t[1] ? `<div class="under" style="font-size:${fitBox([t[1]], "times", 660, 150, 76, 1.1)}px">${esc(t[1])}</div>` : ""}`;
      else if (b.prop === "calendar") inner = `<div class="caltop" style="font-size:${fitLine(t[0], "imp", 620, 92)}px">${esc(t[0])}</div><div class="mid"><div class="huge" style="font-size:${fitLine(t[1] || t[0], "imp", 640, 280)}px">${esc(t[1] || t[0])}</div></div>`;
      else if (b.prop === "versus") inner = `<div class="huge wrong" style="font-size:${fitBox([t[0]], "imp", 640, 210, 170, 1.05)}px"><span>${esc(t[0])}</span></div><svg class="ink cross" viewBox="0 0 800 600" preserveAspectRatio="none"><path id="ink-${i}" d="M95 390L705 210" pathLength="100" stroke-dasharray="100" stroke-width="20"/><path id="ink2-${i}" d="M105 220L700 385" pathLength="100" stroke-dasharray="100" stroke-width="20"/></svg><div class="stamp" id="stp-${i}" style="font-size:${fitBox([t[1]], "imp", 500, 180, 120, 1.05)}px">${esc(t[1])}</div>`;
      else inner = `<div class="head" style="font-size:${fitBox([t[0]], "imp", 660, 220, 128, 1.05)}px">${esc(t[0])}</div><div class="rule"></div><div class="mid lines">${t.slice(1).map((x) => `<div style="font-size:${fitBox(t.slice(1), "times", 640, 300, 78, 1.25)}px">${esc(x)}</div>`).join("")}</div>`;
      return `<div class="rp poster" id="rp-${i}">${pin}${inner}</div>`;
    }
    case "typewriter": {
      const size = fitLine(t.reduce((m, x) => (x.length > m.length ? x : m), ""), "type", 560, 58);
      return `<div class="rp typer" id="rp-${i}"><div class="sheetwrap"><div class="sheet" id="sheet-${i}">${t.map((x, k) => `<div class="tl" id="tl-${i}-${k}" style="font-size:${size}px">${t.length > 1 ? "+ " : ""}${esc(x)}</div>`).join("")}</div></div><img src="${src("typewriter")}" alt="" /></div>`;
    }
    case "monitor": {
      const lines = b.prop === "search" ? [t[0]] : t;
      const size = fitBox(lines.map((x) => `> ${x}`), "type", 560, b.prop === "search" ? 260 : 500, 84, 1.25);
      return `<div class="rp crt" id="rp-${i}"><div class="crtin"><img src="${src("monitor")}" alt="" /><div class="glass" style="transform:${GLASS}">${b.prop === "error" ? `<div class="gl bang">!</div>` : ""}${lines.map((x, k) => `<div class="gl${b.prop === "error" ? " bad" : k ? " two" : ""}" id="gl-${i}-${k}" style="font-size:${b.prop === "error" ? Math.min(size, 72) : size}px">${b.prop === "error" ? "" : "&gt; "}${esc(x)}</div>`).join("")}</div></div>${b.prop === "search" ? `<div class="lens" id="lens-${i}"><b>?</b><img src="${src("magnifier")}" alt="" /></div>` : ""}</div>`;
    }
    case "telephone":
      return `<div class="rp caller${caller === "mobile" ? " pocket" : ""}" id="rp-${i}"><div class="bubs">${t.map((x, k) => `<div class="bub2 ${k % 2 ? "r" : "l"}" id="bb-${i}-${k}" style="font-size:${fitLine(x, "strip", 640, 62)}px">${esc(x)}</div>`).join("")}</div><img id="tel-${i}" src="${src(caller)}" alt="" /></div>`;
    default: return "";
  }
}

/** How each carrier arrives and what it does, on the words. Every move ends: nothing repeats while the line is read. */
function carrierMotion(b, i, at, last) {
  const P = `#rp-${i}`, t = b.propText, start = b.startSec, out = [], snd = [];
  const spread = (k, n) => n3(at(Math.min(k, n)) + (k > n ? (k - n) * 0.3 : 0));
  const draw = (id, when, d) => out.push(`tl.fromTo("#${id}", { strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: ${d}, ease: "power2.inOut" }, ${n3(when)});`);
  switch (carrierOf(b.prop)) {
    case "poster":
      out.push(`tl.from("${P}", { scale: 1.5, opacity: 0, rotation: 7, duration: 0.18, ease: "power3.in" }, ${n3(start + 0.02)});`);
      snd.push(["knock", start + 0.2]);
      if (b.prop === "stat") { draw(`ink-${i}`, at(1), 0.4); snd.push(["pen", at(1)]); }
      if (b.prop === "versus") {
        const hit = Math.max(at(1), Math.min(last - 0.25, b.endSec - 0.7));
        draw(`ink-${i}`, hit - 0.5, 0.16); draw(`ink2-${i}`, hit - 0.28, 0.16);
        out.push(`tl.fromTo("#stp-${i}", { scale: 2.6, opacity: 0, rotation: 4 }, { scale: 1, opacity: 1, rotation: -8, duration: 0.17, ease: "power4.in" }, ${n3(hit)});`, ...shake(`#cam-${i}`, hit + 0.17, 4, 0, 11));
        snd.push(["pen", hit - 0.5], ["stamp", Math.max(hit + 0.17, last)]);
      }
      break;
    case "typewriter": {
      const n = t.length, step = 108;
      out.push(`tl.set("#sheet-${i}", { y: ${n * step} }, 0);`, `tl.from("${P}", { y: 1100, duration: 0.3, ease: "power3.out" }, ${n3(start + 0.02)});`);
      t.forEach((x, k) => {
        const when = Math.min(k ? spread(k, 3) : start + 0.3, b.endSec - 0.5 - (n - 1 - k) * 0.2);
        out.push(`tl.to("#sheet-${i}", { y: ${(n - 1 - k) * step}, duration: 0.12, ease: "power3.out" }, ${n3(when)});`,
          `tl.fromTo("#tl-${i}-${k}", { clipPath: "inset(-10% 100% -10% 0%)" }, { clipPath: "inset(-10% 0% -10% 0%)", duration: ${n3(Math.min(0.5, 0.03 * x.length))}, ease: "steps(${Math.max(2, x.length)})" }, ${n3(when + 0.1)});`);
      });
      snd.push(["typing", start + 0.4], ["ding", Math.max(start + 1.9, last)]);
      break;
    }
    case "monitor":
      out.push(`tl.from("${P} .crtin", { x: -1000, duration: 0.3, ease: "power3.out" }, ${n3(start + 0.02)});`);
      t.slice(0, b.prop === "search" ? 1 : 4).forEach((x, k) => out.push(`tl.fromTo("#gl-${i}-${k}", { clipPath: "inset(0% 100% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: ${n3(Math.min(0.45, 0.025 * x.length))}, ease: "steps(${Math.max(2, x.length)})" }, ${k ? spread(k, 3) : n3(start + 0.35)});`));
      snd.push([b.prop === "error" ? "bubble" : "click", start + 0.36]);
      if (b.prop === "error") { out.push(`tl.from("${P} .bang", { scale: 0, duration: 0.2, ease: "back.out(2.4)" }, ${n3(start + 0.34)});`, ...shake(`${P} .crtin`, start + 0.5, 5, 10, 0)); snd.push(["scratch", last]); }
      if (b.prop === "search") { out.push(`tl.fromTo("#lens-${i}", { x: 700, y: 520, rotation: 24 }, { x: 0, y: 0, rotation: 0, duration: 0.36, ease: "power3.out" }, ${n3(at(1))});`); snd.push(["whoosh", at(1)]); }
      break;
    case "telephone":
      out.push(`tl.from("#tel-${i}", { y: 900, duration: 0.26, ease: "power3.out" }, ${n3(start + 0.02)});`, ...shake(`#tel-${i}`, start + 0.32, 8, 7, 9, 3), ...shake(`#tel-${i}`, start + 0.95, 8, 7, 9, 3));
      snd.push(["ring", start + 0.3]);
      t.forEach((x, k) => { const when = spread(k, 4) + (k ? 0 : 0.4); out.push(`tl.from("#bb-${i}-${k}", { scale: 0.3, opacity: 0, rotation: ${k % 2 ? 9 : -9}, duration: 0.2, ease: "back.out(2.2)" }, ${n3(when)});`); if (k) snd.push(["bubble", when]); });
      break;
    default:
  }
  return { out, snd };
}

/** A short burst of hard jumps that ends where it began. */
function shake(sel, from, n, x, y, r = 0) {
  return Array.from({ length: n }, (_, k) => `tl.set("${sel}", { x: ${k === n - 1 ? 0 : k % 2 ? -x : x}, y: ${k === n - 1 ? 0 : k % 2 ? -y : y}${r ? `, rotation: ${k === n - 1 ? 0 : k % 2 ? -r : r}` : ""} }, ${n3(from + k * 0.045)});`);
}

/* ---------- the host ---------- */

// Laid over the real head, never instead of it. They sit straight only on faces that look at the camera.
const FRONT = new Set(["excited", "laugh", "shocked", "confused"]);
const WEAR = {
  hat: (src) => `<image class="wear" href="${src("hat")}" x="78" y="-86" width="420" height="255"/>`,
  shades: (src) => `<image class="wear" href="${src("shades")}" x="122" y="188" width="322" height="104" preserveAspectRatio="none"/>`,
};

// Left out until there are whole-body photos for them: the hand never reaches the chin, the laptop is held standing up,
// and the side-on face doesn't sit on a body that looks at the camera. Older plans that ask for them still draw.
const CLEAN_POSES = { think: ["hips", "shrug"], laptop: ["point", "hips"] };
/** The pose this look draws: never a broken one, and not the same as the scene before when it had to change. */
export const cleanPose = (pose, before = "") => (CLEAN_POSES[pose] ? CLEAN_POSES[pose].find((p) => p !== before) : pose);
export const cleanLook = (face) => (String(face).startsWith("look") ? "excited" : face);

// The next face in the same mood, so a new phrase gets a new face and never a wrong one. On his own lines only faces that can talk.
const NEXT_FACE = { excited: "laugh", laugh: "excited", shocked: "confused", confused: "eyeroll", eyeroll: "confused" };
const FACE_HOLD = 0.5;
/** Which face shows from when: a hard cut on a phrase, each held long enough to be seen. */
export function faceCuts({ face, says, start, end, talks, wear }) {
  const next = NEXT_FACE[face], cuts = [{ face, at: start }];
  if (!next || (talks && !canTalk(next)) || (wear && !FRONT.has(next))) return cuts;
  for (const p of says.slice(1)) if (p.start - cuts.at(-1).at >= FACE_HOLD && end - p.start >= FACE_HOLD) cuts.push({ face: cuts.length % 2 ? next : face, at: p.start });
  return cuts;
}

/** One move of the head on each phrase, then still. The mouth only moves on the host's own lines. */
function hostMotion({ id, b, i, says, talks, enter = true, wear, cuts = [], snaps = [] }) {
  const out = [], T = `"#${id} .mm-head"`;
  if (enter) out.push(`tl.from("#${id}", { ${[`y: 900`, `x: ${i % 2 ? 900 : -900}`][i % 2 && b.prop !== "none" ? 1 : 0]}, duration: 0.32, ease: "power3.out" }, ${n3(b.startSec + 0.04)});`);
  says.forEach((p, k) => out.push(`tl.to(${T}, { rotation: ${[-6, 5, -3, 7][(k + i) % 4]}, y: ${k % 2 ? 0 : -10}, svgOrigin: "300 455", duration: 0.16, ease: "power2.out" }, ${n3(Math.max(b.startSec + 0.38, p.start))});`));
  // Exactly one face picture shows at any time: the face of this phrase, or the open mouth while he talks.
  const steps = cuts.slice(1).map((c) => ({ at: n3(c.at) }));
  if (talks) {
    const to = b.speechEndSec ?? b.endSec;
    for (let n = 0, at = b.speechStartSec ?? b.startSec; at < to + 0.16; n++, at += 0.16) steps.push({ at: n3(at), open: n % 2 === 0 && at < to });
  }
  const classes = ["mm-shut", ...[...new Set(cuts.slice(1).map((c) => c.face))].filter((f) => f !== cuts[0].face).map((f) => `mm-${f}`), ...(talks ? ["mm-open"] : [])];
  let open = false;
  for (const s of steps.sort((p, q) => p.at - q.at)) {
    if ("open" in s) open = s.open;
    const now = cuts.filter((c) => n3(c.at) <= s.at).at(-1)?.face, show = open ? "mm-open" : !now || now === cuts[0].face ? "mm-shut" : `mm-${now}`;
    for (const c of classes) out.push(`tl.set("#${id} .${c}", { opacity: ${c === show ? 1 : 0} }, ${s.at});`);
  }
  // The whole figure changes size together, from the shoes up, so the head always fits the body.
  snaps.forEach((at, k) => out.push(`tl.to("#${id}", { scale: ${k % 2 ? 1 : 0.93}, transformOrigin: "50% 98%", duration: 0.12, ease: "power3.out" }, ${n3(at)});`));
  if (wear) {
    // Hidden until it drops, or it would hang in the air over the words.
    const when = n3(says[Math.min(1, says.length - 1)].start);
    out.push(`tl.set("#${id} .wear", { opacity: 0 }, 0);`, `tl.set("#${id} .wear", { opacity: 1 }, ${when});`, `tl.fromTo("#${id} .wear", { y: -460 }, { y: 0, duration: 0.24, ease: "power3.in", immediateRender: false }, ${when});`);
  }
  return out;
}

/* ---------- scenes ---------- */

const still = (lines) => lines.filter((l) => !/yoyo: true, ease: "sine\.inOut"/.test(l));
const objectSize = (o, maxW, maxH) => { const k = Math.min(maxW / o.w, maxH / o.h); return { w: Math.round(o.w * k), h: Math.round(o.h * k) }; };

/** art(name): the picture's address, or "" when this build doesn't have it. objects: what else can be drawn, found for this reel: name -> { src, w, h }. */
export function buildPlaces({ list, th, headSrc, outfit, clothesSrc, captions, bobble, stickerSrc, art, objects = {}, picks = {} }) {
  const caller = picks.caller || "telephone";
  if (headSrc) list.forEach((b, i) => { b.pose = cleanPose(b.pose, list[i - 1]?.pose); b.face = cleanLook(b.face); });
  const biggest = bigWordScene(list);
  const tl = [], sounds = [], trip = []; // trip: where the bobblehead may go, scene by scene
  let tears = 0;
  const html = list.map((b, i) => {
    const S = `#cs-${i}`, id = `mm${i}`, place = PLACES[b.backdrop] || {}, len = b.endSec - b.startSec;
    const hot = String(b.highlightWord || "").split(/\s+/).map(bare).filter(Boolean);
    const cast = Boolean(b.shots?.length);
    if (cast && (b.shots.length > 1 || (isRide(b.prop) && b.shots[0].html))) { b.prop = "none"; b.object = ""; }
    if (stickerSrc) b.stickers = b.stickers.filter(stickerSrc);
    // The story stays where it was: what already stands there doesn't arrive again.
    const same = i > 0 && b.act && list[i - 1].act && list[i - 1].backdrop === b.backdrop && b.enter !== "tear" && b.act.host.size === list[i - 1].act.host.size && b.act.host.side === (list[i - 1].act.host.then?.side || list[i - 1].act.host.side);
    const inFrame = b.frame && b.frame.shape !== "none" ? b.frame : place.front ? { shape: "taped", pattern: "pink-gingham" } : null, seat = inFrame && !cast ? place.front || 0 : 0;
    const home = b.act && cast && b.act.host.side === "left" ? "right" : "left"; // the bobblehead's own corner
    const stand = b.act && cast ? castBox(b.act.host, b.shots, bobble && home) : null; // a photo that was given to this scene is always shown
    const act = b.act ? buildAct(b, i, { before: same ? list[i - 1].act : null, act: cast ? { ...b.act, cast: stand, block: bobble ? [homeBox(home)] : [] } : headSrc ? { ...b.act, host: { ...b.act.host, front: seat, ...(cast ? {} : { foot: inFrame ? PICTURE_BOX.y + PICTURE_BOX.h : 1990 }) } } : { ...b.act, host: { ...b.act.host, size: "off" }, block: bobble ? [homeBox(home)] : [] }, art, objects, stickerSrc: stickerSrc || undefined }) : null;
    if (act) { b.prop = "none"; b.object = ""; b.stickers = []; }
    const ride = isRide(b.prop), booth = b.prop === "timemachine", carrier = carrierOf(b.prop);
    const thing = b.prop === "none" && b.object ? (OBJECTS[b.object] ? { ...OBJECTS[b.object], src: art(objectFile(b.object)) } : objects[b.object]) : null;
    const near = !cast && besidePoster(b) && b.object && !OBJECTS[b.object]?.animal ? (OBJECTS[b.object] ? { ...OBJECTS[b.object], src: art(objectFile(b.object)) } : objects[b.object]) : null;
    const photo = b.prop === "photo", sticker = shownStickers(b);
    const busy = Boolean(carrier || thing || photo);
    const said = phraseTimes(b), says = act && !b.act.captions ? [] : captions ? said : [{ text: b.headline || said[0]?.text || "", start: n3(b.startSec + 0.08), end: b.endSec }];
    trip.push({ start: b.startSec, end: b.endSec, phrases: said.map((p) => p.start), home, free: Boolean(act), busy: act ? [...act.boxes, ...(stand ? [stand.body] : []), ...(b.act.captions ? [WORDS_ZONE] : [])] : [] });
    const at = (k) => said[Math.min(k, said.length - 1)]?.start ?? b.startSec + 0.3, last = b.speechEndSec ?? b.endSec;
    const loud = b.face === "shocked" || b.energy === "high" && i % 3 === 2;
    const pages = wordPages(says.filter((p) => p.text), hot, { loud, big: i === biggest, height: !headSrc && !cast && !busy && !act ? 620 : 350 });

    tl.push(`tl.set("${S}", { opacity: 1, zIndex: ${10 + i} }, ${b.startSec});`);
    if (i) tl.push(`tl.set("#cs-${i - 1}", { opacity: 0 }, ${b.startSec});`);
    // The page tears open into the new scene: it covers the cut, twice a reel at most.
    if (i && b.enter === "tear" && tears < 2) {
      tears++;
      tl.push(`tl.set("#tear", { opacity: 1, y: 2100 }, ${n3(b.startSec - 0.3)});`, `tl.to("#tear", { y: -290, duration: 0.27, ease: "power2.in" }, ${n3(b.startSec - 0.28)});`, `tl.to("#tear", { y: -2700, duration: 0.3, ease: "power2.out" }, ${n3(b.startSec + 0.03)});`, `tl.set("#tear", { opacity: 0 }, ${n3(b.startSec + 0.34)});`);
      sounds.push(["rip", b.startSec - 0.26]);
    } else if (i && !same) sounds.push([i % 2 ? "whoosh" : "whoosh-fast", b.startSec - 0.28]); // in the pause between two lines, never on the first word

    pages.forEach((page, n) => {
      const next = pages[n + 1]?.phrases[0]?.start;
      page.phrases.forEach((p) => {
        const P = `#cp-${i}-${p.k}`;
        tl.push(`tl.set("${P}", { opacity: 1 }, ${p.start});`, `tl.from("${P}", { ${[`scale: 0.4, rotation: -8`, `x: ${i % 2 ? 500 : -500}`, `scale: 1.5, rotation: 5`][(p.k + i) % 3]}, duration: 0.18, ease: "${(p.k + i) % 3 === 2 ? "power3.in" : "power3.out"}" }, ${p.start});`);
        if (p.k) sounds.push([page.label === "shout" ? "shutter" : "pop", p.start]);
      });
      if (next) tl.push(`tl.set("#rg-${i}-${n}", { opacity: 0 }, ${n3(next)});`);
    });

    // One push of the camera, on the words that matter.
    const push = (more = "") => len > 1.6 && !ride && tl.push(`tl.to("#cam-${i}", { scale: 1.09${more}, duration: 0.26, ease: "power3.inOut" }, ${n3(at(said.length > 2 ? 2 : 1))});`);
    let shoes = false;

    const talks = canTalk(b.face) && b.speaker === "alex";
    const wear = headSrc && !cast ? (booth ? "shades" : b.wear) : "";
    const face = wear && !FRONT.has(b.face) ? "excited" : b.face;
    const flip = ["typewriter", "monitor", "telephone"].includes(carrier) || (busy && i % 2 === 0); // he turns to what stands beside him
    const cuts = headSrc && !cast ? faceCuts({ face, says: said, start: b.startSec, end: last, talks, wear }) : [];
    const moreFaces = [...new Set(cuts.map((c) => c.face))].filter((f) => f !== face);
    const pushAt = said.length > 2 ? 2 : 1; // the phrase the camera pushes in on
    const snaps = said.slice(1).filter((p, k) => k + 1 !== pushAt && p.start - b.startSec > 0.6).map((p) => p.start);
    const hostSvg = (more = {}) => miniMeSvg({ id, moreFaces, pose: b.pose, face, headSrc, flip, outfit: clothesSrc ? outfit : th.outfit, clothesSrc, extra: wear ? WEAR[wear]((n) => art(objectFile(n))) : "", ...more });
    let main = "", me = "", cls = "";

    if (act) {
      main = act.html;
      tl.push(...act.tl); sounds.push(...act.sounds);
    } else if (carrier) {
      main = carrierHtml(b, i, (n) => art(objectFile(n)), caller);
      const m = carrierMotion(b, i, at, last);
      tl.push(...m.out); sounds.push(...m.snd);
      if (near) {
        const size = objectSize(near, headSrc ? 380 : 520, headSrc ? 430 : 560), when = n3(at(1));
        main += `<div class="rp near" id="nr-${i}"><img src="${near.src}" alt="" style="width:${size.w}px;height:${size.h}px" /></div>`;
        tl.push(`tl.from("#nr-${i}", { x: -620, rotation: -14, duration: 0.26, ease: "power3.out" }, ${when});`);
        sounds.push(["pop", when + 0.08]);
      }
    } else if (photo) {
      main = `<div class="rp pic" id="rp-${i}">${propHtml(b, i)}</div>`;
      tl.push(`tl.from("#rp-${i}", { scale: 1.4, opacity: 0, rotation: 8, duration: 0.18, ease: "power3.in" }, ${n3(b.startSec + 0.04)});`);
      sounds.push(["shutter", b.startSec + 0.18]);
    } else if (thing) {
      const alone = thing.animal || (!headSrc && !cast), size = alone ? objectSize(thing, 1040, 1080) : objectSize(thing, 760, 720);
      const tall = !alone && thing.h > thing.w * (headSrc && !cast ? 0.95 : 1.4); // stands on the ground beside him
      if (tall) Object.assign(size, objectSize(thing, 560, 1050));
      cls = alone ? ` solo${thing.side ? " aside" : ""}` : tall ? " tall" : "";
      main = `<div class="rp obj${cls}" id="rp-${i}"><img src="${thing.src}" alt="" style="width:${size.w}px;height:${size.h}px" /></div>`;
      const when = n3(b.startSec + 0.03);
      tl.push(alone ? `tl.from("#rp-${i}", { scale: 0.7, y: 420, duration: 0.22, ease: "back.out(1.7)" }, ${when});` : `tl.from("#rp-${i}", { y: -1200, rotation: ${i % 2 ? 9 : -9}, duration: 0.3, ease: "power3.out" }, ${when});`);
      if (!alone) tl.push(`tl.to("#rp-${i}", { scale: 1.08, duration: 0.09, ease: "power2.out" }, ${n3(at(1))});`, `tl.to("#rp-${i}", { scale: 1, duration: 0.14, ease: "back.out(2)" }, ${n3(at(1) + 0.09)});`);
      sounds.push([thing.sound || "pop", thing.sound === "horn" || thing.sound === "cat" ? b.startSec + 0.1 : when + 0.1]);
      b.solo = Boolean(thing.animal);
      b.tall = tall;
    }

    if (booth) {
      const rider = cast ? `<img class="inbooth" src="${b.shots[0].src}" alt="" />` : headSrc ? hostSvg({ pose: "hips", flip: false }) : "", B = `#bo-${i}`, go = launchAt(b);
      const sign = (b.propText[0] || "TIME MACHINE").toUpperCase();
      me = (picks.machine === "timebox"
        ? `<div class="crate" id="bo-${i}"><img src="${art("timebox.webp")}" alt="" /><div class="sitter">${rider}</div><img class="front" src="${art("timebox.webp")}" alt="" /><div class="scrawl" style="font-size:${fitBox([sign], "hand", 400, 300, 150, 1)}px">${esc(sign)}</div></div>`
        : `<div class="booth" id="bo-${i}"><img src="${art("booth-back.webp")}" alt="" /><div class="inside">${rider}</div><img src="${art("booth-front.webp")}" alt="" /><div class="sign" style="font-size:${fitLine(b.propText[0] || "TIME MACHINE", "imp", 350, 46, 20)}px">${esc(sign)}</div></div>`) + `
        <div class="puffs" id="pf-${i}">${[[-160, 1500, 620], [120, 1560, 560], [420, 1470, 680], [640, 1580, 560], [-60, 1680, 560], [330, 1690, 640]].map(([x, y, w]) => `<img src="${art("cloud.webp")}" alt="" style="left:${x}px;top:${y}px;width:${w}px" />`).join("")}</div>`;
      tl.push(`tl.from("${B}", { y: -1900, duration: 0.3, ease: "power2.in" }, ${n3(b.startSec + 0.03)});`, `tl.to("${B}", { scaleY: 0.955, duration: 0.06 }, ${n3(b.startSec + 0.33)});`, `tl.to("${B}", { scaleY: 1, duration: 0.14, ease: "back.out(3)" }, ${n3(b.startSec + 0.39)});`,
        `tl.set("#pf-${i} img", { scale: 0 }, 0);`, `tl.to("${B}", { y: 34, scaleY: 0.95, duration: 0.2, ease: "power2.out" }, ${n3(go - 0.3)});`,
        `tl.to("${B}", { y: -2300, scaleY: 1.08, duration: 0.44, ease: "power3.in" }, ${n3(go)});`, `tl.to("#pf-${i} img", { scale: 1, duration: 0.2, stagger: 0.018, ease: "back.out(1.8)" }, ${n3(go + 0.02)});`);
      if (rider && !cast) tl.push(...hostMotion({ id, b, i, says: said, talks, enter: false, wear, cuts }));
      sounds.push(["knock", b.startSec + 0.3], ["launch", go - 0.15]);
    } else if (ride) {
      me = rideHtml(b, i, cast ? `<img src="${b.shots[0].src}" alt="" />` : headSrc ? hostSvg() : "", outfit);
      tl.push(...still(rideMotion(b, i)));
      if (headSrc && !cast) tl.push(...hostMotion({ id, b, i, says: said, talks, enter: false, wear, cuts }));
      sounds.push(["knock", b.startSec + 0.4], ["launch", launchAt(b) - 0.1]);
    } else if (cast && act) {
      me = `<div class="me cast boxed" style="left:${Math.round(stand.left)}px;right:auto;width:${stand.w}px;top:${stand.top}px">${castHtml(b, i, true, bobble, stand)}</div>`;
      tl.push(...still(castMotion(b, i)));
    } else if (cast) {
      me = `<div class="me cast${bobble ? " beside" : ""}">${castHtml(b, i, !busy, bobble)}</div>`;
      tl.push(...still(castMotion(b, i)));
    } else if (act) {
      if (headSrc && act.host) {
        me = `<div class="host" id="hw-${i}" style="${seat ? `clip-path:polygon(-900px -900px,1980px -900px,1980px ${Math.round(PICTURE_BOX.y + PICTURE_BOX.h * 0.9 - act.host.top)}px,-900px ${Math.round(PICTURE_BOX.y + PICTURE_BOX.h * 0.9 - act.host.top)}px);` : ""}left:${Math.round(act.host.left)}px;top:${Math.round(act.host.top)}px;width:${act.host.w}px">${hostSvg({ flip: b.act.host.side === "right" })}</div>`;
        tl.push(...hostMotion({ id, b, i, says: said, talks, wear, cuts, enter: i > 0 && !same && !seat }));
        if (act.walk) { tl.push(`tl.to("#hw-${i}", { x: ${act.walk.x}, duration: 0.5, ease: "power2.inOut" }, ${act.walk.at});`, `tl.to("#hw-${i}", { y: -46, duration: 0.125, yoyo: true, repeat: 3, ease: "power1.out" }, ${act.walk.at});`); sounds.push(["whoosh", act.walk.at]); }
      }
    } else if (headSrc && !b.solo) {
      // He changes size from scene to scene: whole, close up, or small in a wide place.
      const size = busy ? (b.tall ? "with-tall" : `with-${carrier || "thing"}`) : i && !place.paper && !b.stickers.length && i % 4 === 3 ? "small" : i && i % 3 === 2 ? "close" : "whole";
      // Where his shoes show, they stand on a soft shadow, and the camera pushes in from the floor so they stay in the picture.
      shoes = ["whole", "small", "with-tall"].includes(size);
      me = `<div class="host ${size}${flip ? " on-right" : ""}">${shoes ? `<i class="floor" id="fl-${i}"></i>` : ""}${hostSvg()}</div>`;
      if (i && shoes) tl.push(`tl.from("#fl-${i}", { opacity: 0, duration: 0.1 }, ${n3(b.startSec + 0.3)});`);
      tl.push(...hostMotion({ id, b, i, says: said, talks, wear, cuts, snaps: i ? snaps : [], enter: i > 0 })); // the reel opens with him already there
      if (wear) sounds.push(["click", at(1) + 0.24]);
      if (b.face === "eyeroll" || b.face === "confused") sounds.push(["boing", last]);
    }
    push(shoes ? `, transformOrigin: "50% 94%"` : "");
    if (sticker.length) { tl.push(`tl.from("#st-${i}-0", { scale: 0, rotation: 40, duration: 0.24, ease: "back.out(2.4)" }, ${n3(at(1))});`); sounds.push(["pop", at(1)]); }

    const paper = inFrame ? frameParts(inFrame, i, { src: art(placeFile(b.backdrop)), front: seat, start: b.startSec, same: i > 0 && list[i - 1].backdrop === b.backdrop && list[i - 1].frame?.pattern === inFrame.pattern && list[i - 1].frame?.shape === inFrame.shape }) : null;
    if (paper) tl.push(...paper.tl);
    const ink = paper ? PATTERNS[inFrame.pattern].ink : place.ink || "dark";
    const side = cast ? (busy ? "right" : "mid") : "mid";
    return `<section id="cs-${i}" class="cs places ${busy ? "busy " : ""}${side}${headSrc || cast || act ? " has-me" : ""}${cast && busy ? " shared" : ""}${bobble ? " with-bobble" : ""} ink-${ink}${paper ? " in-frame" : ""} p-${b.prop}">
      <div class="cam" id="cam-${i}">${paper ? paper.back : `<img class="place" src="${art(placeFile(b.backdrop))}" alt="" />`}${thing?.animal ? `<div class="sunrays"></div>` : ""}${main}${me}${paper ? paper.over : ""}</div>
      <div class="rwords">${pagesHtml(pages, i)}</div>${stickersHtml({ stickers: sticker }, i, stickerSrc).replace('class="stk', `class="stk ${near ? "off-near " : ""}by-${carrier || (thing?.animal ? "animal" : thing ? "thing" : photo ? "photo" : "host")}`)}
    </section>`;
  }).join("\n") + `\n<img id="tear" src="${art("tear.webp")}" alt="" />`;
  if (bobble && list.length) {
    tl.unshift(FIT_PROPS);
    tl.push(...bobbleTrip(trip));
  }
  return { html: bobble ? `${html}\n${bobbleHtml(bobble)}` : html, css: PLACES_CSS + ACT_CSS + FRAME_CSS, timeline: tl, sounds: tidy(sounds) };
}

/** Sorted, never two of the same at once, and never before the reel starts. */
export function tidy(sounds) {
  const out = [];
  for (const [name, time] of [...sounds].sort((a, b) => a[1] - b[1])) {
    const at = n3(Math.max(0, time));
    if (out.some((s) => at - s.at < 0.09 || (s.name === name && at - s.at < 0.25))) continue;
    out.push({ name, at });
  }
  return out;
}

export const PLACES_CSS = `
      .cs .me.cast.boxed .photo { width: 540px; }
      .cam { position: absolute; inset: 0; transform-origin: 50% 46%; } .place { position: absolute; left: -60px; top: -90px; width: 1200px; height: 2100px; object-fit: cover; }
      .rwords { position: absolute; left: 50px; right: 50px; top: 285px; height: 350px; z-index: 6; }
      .rpage { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; gap: 16px; }
      .rl { opacity: 0; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; column-gap: 20px; row-gap: 20px; font-family: "Hand", cursive; line-height: 1.02; color: #1d1a17; }
      .ink-light .rl { color: #fffdf8; text-shadow: 0 4px 0 rgba(20,35,60,.5), 0 0 22px rgba(20,35,60,.45); }
      .mark { font-family: "TimesB", serif; font-weight: 400; line-height: 1; background: #ffd94a; color: #1d1a17; padding: 4px 30px 14px; white-space: nowrap; text-shadow: none; box-shadow: 0 10px 18px rgba(30,20,10,.25); transform: rotate(-2deg); }
      .shout { font-family: "Impact", sans-serif; font-weight: 400; line-height: 1.02; text-transform: uppercase; color: #fffdf8; background: #d3201f; padding: 14px 34px 18px; white-space: nowrap; text-shadow: none; transform: rotate(-3deg); clip-path: polygon(0 6%,20% 0,52% 5%,84% 0,100% 8%,97% 46%,100% 92%,70% 100%,38% 95%,8% 100%,2% 55%); }
      .rp { position: absolute; color: #1d1a17; z-index: 2; }
      .poster { left: 160px; top: 655px; width: 760px; height: 600px; padding: 70px 40px 40px; background: #fbf3e0; box-shadow: 0 18px 30px rgba(50,25,5,.42); text-align: center; transform: rotate(-1.5deg); display: flex; flex-direction: column; clip-path: polygon(0 1%,12% 0,30% 1.2%,55% 0,80% 1%,100% 0,99.4% 30%,100% 62%,99% 99%,84% 98.4%,66% 100%,48% 98.6%,30% 100%,14% 98.7%,.6% 100%,1% 60%,0 30%); }
      .pin { position: absolute; left: 358px; top: 14px; width: 44px; height: 44px; border-radius: 50%; background: radial-gradient(circle at 35% 30%,#ff8a7d,#d3201f 55%,#8e0f10); box-shadow: 5px 12px 10px rgba(0,0,0,.35); z-index: 2; }
      .poster .mid { flex: 1; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 10px; } .huge { position: relative; font-family: "Impact", sans-serif; line-height: 1.05; text-transform: uppercase; } .huge .ink { left: -8%; top: -12%; width: 116%; height: 124%; }
      .under, .lines { font-family: "TimesB", serif; line-height: 1.15; } .head { font-family: "Impact", sans-serif; line-height: 1.05; text-transform: uppercase; } .rule { height: 6px; background: #1d1a17; margin: 20px 40px 8px; }
      .caltop { font-family: "Impact", sans-serif; color: #fffdf8; background: #d3201f; margin: -10px -40px 0; padding: 14px; text-transform: uppercase; }
      .ink { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; fill: none; stroke: #d3201f; stroke-width: 14; stroke-linecap: round; }
      .wrong { height: 220px; display: flex; align-items: center; justify-content: center; } .poster .cross { inset: auto; left: 60px; top: 70px; width: 640px; height: 220px; } .stamp { position: absolute; left: 90px; right: 90px; bottom: 45px; font-family: "Impact", sans-serif; line-height: 1.05; color: #1f8a3b; border: 14px solid #1f8a3b; border-radius: 22px; padding: 18px 26px; background: rgba(251,243,224,.95); text-transform: uppercase; z-index: 3; }
      .typer { left: 90px; top: 655px; width: 900px; height: 1300px; } .typer > img { position: absolute; left: -10px; top: 470px; width: 920px; } .sheetwrap { position: absolute; left: 140px; top: 0; width: 620px; height: 570px; overflow: hidden; }
      .sheet { position: absolute; left: 0; right: 0; bottom: 0; background: #fffdf6; padding: 40px 30px 60px; min-height: 100px; } .tl { height: 108px; line-height: 108px; font-family: "Typew", monospace; white-space: nowrap; color: #23201d; }
      .crt { left: 40px; top: 640px; width: 860px; height: 900px; } .crtin { position: absolute; left: 0; top: 0; width: 972px; height: 1039px; transform: scale(.87); transform-origin: 0 0; } .crtin > img { width: 972px; height: 1039px; }
      .glass { position: absolute; left: 0; top: 0; width: 620px; height: 600px; transform-origin: 0 0; padding: 40px 34px; font-family: "Typew", monospace; display: flex; flex-direction: column; gap: 14px; overflow: hidden; } .gl { color: #7dffb0; line-height: 1.18; } .gl.two { color: #ffd94a; } .gl.bad { color: #ff8d80; text-align: center; } .bang { align-self: center; width: 150px; height: 150px; border-radius: 50%; background: #d3201f; color: #fffdf8; font: 400 120px/146px "Impact", sans-serif; text-align: center; flex: none; }
      .lens { position: absolute; left: 230px; top: 330px; width: 520px; } .lens img { position: relative; width: 100%; display: block; } .lens b { position: absolute; left: 209px; top: 32px; width: 248px; height: 248px; border-radius: 50%; background: radial-gradient(circle at 38% 32%,#28584a,#0e211b 75%); color: #ffd94a; font: 700 190px/248px "Typew", monospace; text-align: center; }
      .caller { left: 70px; top: 645px; width: 940px; height: 960px; } .bubs { display: flex; flex-direction: column; gap: 18px; } .bub2 { font-family: "Montserrat", sans-serif; font-weight: 800; line-height: 1.05; background: #fffdf8; padding: 24px 38px 28px; border-radius: 50px; box-shadow: 0 12px 20px rgba(60,25,5,.3); align-self: flex-start; } .bub2.r { align-self: flex-end; background: #ffd94a; } .caller > img { position: absolute; left: -20px; bottom: 0; width: 690px; }
      .obj { left: 0; right: 0; top: 650px; height: 720px; display: flex; align-items: center; justify-content: center; } .obj.tall { left: 60px; right: auto; top: 760px; height: 1050px; align-items: flex-end; } .obj.solo { top: 690px; height: 1250px; align-items: flex-end; transform-origin: 50% 100%; }
      .sunrays { position: absolute; inset: 0; background: repeating-conic-gradient(from 4deg at 50% 62%,rgba(255,250,220,.26) 0 9deg,transparent 9deg 18deg); }
      .pic { left: 180px; top: 660px; width: 720px; zoom: 1.2; left: 150px; top: 550px; }
      .host { position: absolute; z-index: 4; } .host.whole { left: 190px; width: 700px; top: 690px; } .host.close { left: -90px; width: 1260px; top: 660px; } .host.small { left: 330px; width: 420px; top: 1130px; }
      .host.with-poster { left: 190px; width: 700px; top: 1215px; } .host.with-typewriter { left: 590px; width: 480px; top: 1250px; } .host.with-monitor { left: 520px; width: 620px; top: 1130px; } .host.with-telephone { left: 560px; width: 600px; top: 1130px; } .host.with-tall { left: 490px; width: 590px; top: 880px; } .floor { position: absolute; left: 17%; bottom: -1.6%; width: 66%; height: 7.5%; border-radius: 50%; background: radial-gradient(closest-side,rgba(25,18,10,.62),rgba(25,18,10,.34) 55%,transparent); } .host.with-thing { left: 200px; width: 680px; top: 1290px; }
      .booth { position: absolute; left: 224px; top: 640px; width: 632px; height: 1508px; transform: none; transform-origin: 50% 100%; zoom: .86; left: 312px; top: 700px; z-index: 3; } .booth > img { position: absolute; left: 0; top: 0; width: 632px; height: 1508px; } .inside { position: absolute; left: 158px; top: 423px; width: 293px; height: 819px; background: linear-gradient(#26313d,#10161d); overflow: hidden; } .inside .mini-me { position: absolute; left: -127px; top: 70px; width: 547px; } .inbooth { position: absolute; bottom: 0; left: 50%; height: 760px; transform: translateX(-50%); }
      .crate { position: absolute; left: 90px; top: 1130px; width: 900px; height: 758px; transform-origin: 50% 100%; z-index: 3; } .crate > img { position: absolute; left: 0; top: 0; width: 900px; height: 758px; } .crate .front { clip-path: polygon(0 24.5%,17% 25%,70% 29.7%,77.5% 22%,100% 22%,100% 100%,0 100%); }
      .sitter { position: absolute; left: 90px; top: -430px; width: 600px; } .sitter .mini-me { position: absolute; left: 0; top: 0; width: 600px; } .sitter .inbooth { left: 50%; top: 20px; bottom: auto; height: 1000px; } .scrawl { position: absolute; left: 165px; top: 310px; width: 440px; height: 340px; display: flex; align-items: center; justify-content: center; text-align: center; font-family: "Hand", cursive; font-weight: 700; line-height: 1; color: #1d1a17; transform: rotate(4deg) skewY(2deg); }
      .pocket > img { left: 40px; bottom: -120px; width: 330px; transform-origin: 50% 90%; } .obj.aside { justify-content: flex-end; }
      .sign { position: absolute; left: 112px; top: 222px; width: 376px; height: 66px; line-height: 66px; font-family: "Impact", sans-serif; letter-spacing: 2px; text-align: center; white-space: nowrap; } .puffs { position: absolute; inset: 0; z-index: 4; } .puffs img { position: absolute; }
      .places .stk-0 { left: 60px; top: 720px; } .places:not(.has-me) .stk-0 { left: 340px; top: 1000px; zoom: 1.2; }
      .places .stk img { width: 200px; height: 200px; }
      .places .by-poster { left: 60px; top: 1330px; } .places .by-telephone { left: auto; right: 90px; top: 905px; } .places .by-monitor, .places .by-typewriter { left: auto; right: 50px; top: 760px; } .places .by-animal { left: 90px; top: 760px; } .places .by-thing { left: 60px; top: 1400px; } .places .by-photo { left: 50px; top: 1400px; }
      .near { left: 20px; top: 1300px; width: 380px; height: 520px; display: flex; align-items: flex-end; justify-content: center; z-index: 5; } .places:not(.has-me) .near { left: 270px; width: 540px; top: 1400px; } .has-me:has(.near) .host.with-poster { left: 300px; }
      .places .stk.off-near { left: auto; right: 40px; top: 1290px; }
      .places.shared .stk-0 { left: 60px; top: 760px; right: auto; }
      .places.shared .by-poster { top: 1050px; } /* under the poster, never over its words */
      .places:not(.has-me) .poster { top: 760px; } .places:not(.has-me):not(.busy).p-none .rwords { top: 500px; height: 620px; }
      .shared:not(:has(.stk)) .obj { justify-content: flex-start; } /* clear of the photo beside it */
      .shared .rp { transform-origin: 0 0; zoom: .64; left: 30px; top: 1010px; } .shared .me.cast { z-index: 4; }
      #tear { position: absolute; left: -60px; top: 0; width: 1200px; height: 2500px; z-index: 800; opacity: 0; }`;
