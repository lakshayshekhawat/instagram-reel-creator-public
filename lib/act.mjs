// "act": a scene of the Real places look arranged piece by piece, the way sample 19 was made by hand.
// Claude says what stands where, how big, and on which word it lands. This file keeps that inside the frame, off the face and off the words, and draws it.
import { bare, phraseTimes } from "./collage.mjs";
import { findObject, OBJECTS } from "./real-art.mjs";
import { cleanStickers } from "./rides.mjs";
import { REF_RULES } from "./screen-refs.mjs";
import { characterName, isCharacter } from "./characters.mjs";
import { fitBox, fitLine, GLASS } from "./places.mjs";
import { FRAME_BOX, FRAME_RULES, PICTURE_BOX } from "./frames.mjs";

const n3 = (n) => Number(n.toFixed(3));
const esc = (s) => String(s ?? "").replace(/(\p{L})-(?=\p{L})/gu, "$1\u2011").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const num = (v, lo, hi, or) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.max(lo, Math.min(hi, Number(v))) : or);
const say = (v, max = 40) => String(v ?? "").replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "").replace(/\s+/g, " ").trim().slice(0, max);

export const ACT_KINDS = ["object", "poster", "stamp", "label", "bubble", "pages", "emoji"];
const ENTERS = ["drop", "rise", "left", "right", "pop", "slam"];
const COLOURS = { stamp: ["green", "red"], label: ["yellow", "white", "red"], bubble: ["white", "yellow"] };
const MAX_ITEMS = 6, W = 1080, H = 1920;
export const HOST_SIZES = { big: 980, normal: 760, small: 440 };
const SEAT = 640; // how wide he is at a table
const SIDES = { left: 0.27, center: 0.5, right: 0.73 };
/** The words land here when a scene shows them. */
export const WORDS_ZONE = { x: 40, y: 275, w: 1000, h: 370 };
/** A reel's frame. A carousel slide is shorter and has its own (lib/cut-slides.mjs). */
export const REEL_FRAME = { h: H, top: 110, words: WORDS_ZONE, hosts: HOST_SIZES, tops: { big: 760, normal: 850 } };

const WRITTEN = new Set(["poster", "stamp", "label", "bubble"]);
/** Objects that carry words: the monitor on its glass, the typewriter on its page, the magnifier in its lens. */
const CARRIES = { monitor: 3, typewriter: 3, magnifier: 2, mobile: 2 };

/* ---------- what may be asked for ---------- */

function cleanItem(raw) {
  const kind = ACT_KINDS.includes(raw?.kind) ? raw.kind : "";
  if (!kind) return null;
  const object = kind === "object" ? (isCharacter(raw.object) && characterName(raw.object)) || findObject(raw.object) || String(raw.object || "").toLowerCase().replace(/[^a-z0-9 -]/g, "").trim().slice(0, 30) : "";
  const text = (Array.isArray(raw.text) ? raw.text : raw.text ? [raw.text] : []).map((t) => say(t)).filter(Boolean).slice(0, kind === "poster" ? 6 : kind === "object" ? CARRIES[object] || 0 : kind === "pages" || kind === "emoji" ? 0 : 2);
  const emoji = kind === "emoji" ? cleanStickers([raw.emoji])[0] || "" : "";
  if ((kind === "object" && !object) || (WRITTEN.has(kind) && !text.length) || (kind === "emoji" && !emoji)) return null;
  const then = raw.then && typeof raw.then === "object" && (raw.then.x !== undefined || raw.then.y !== undefined || raw.then.hide) ? { on: say(raw.then.on), x: num(raw.then.x, -40, 140, null), y: num(raw.then.y, -30, 130, null), w: num(raw.then.w, 4, 120, null), hide: raw.then.hide === true } : null;
  return {
    kind, object, emoji, text, or: kind === "object" ? cleanStickers([raw.or])[0] || "" : "",
    big: kind === "poster" ? say(raw.big) : "",
    ring: kind === "poster" && raw.ring === true,
    colour: COLOURS[kind]?.includes(raw.colour) ? raw.colour : COLOURS[kind]?.[0] || "",
    x: num(raw.x, 4, 96, 50), y: num(raw.y, 8, 96, 55),
    w: num(raw.w, 10, kind === "object" ? 110 : 88, { object: 50, poster: 72, stamp: 56, label: 46, bubble: 56, pages: 100, emoji: 18 }[kind]),
    tilt: num(raw.tilt, -14, 14, 0), on: say(raw.on), enter: ENTERS.includes(raw.enter) ? raw.enter : "", then,
  };
}

const KEEP_OFF = /^(a|an|the|of|to|in|on|at|for|by|with|and|or|but|so|is|are|was|be|it|its|this|that|he|she|his|her|you|your|my|we|they)$/;
const contentWords = (t) => String(t || "").split(/\s+/).map(bare).filter((w) => w && !KEEP_OFF.test(w));
/** The spoken words may only be left off when the scene itself shows them. */
export function carriesLine(items, line) {
  const shown = new Set(items.flatMap((x) => x.text).flatMap(contentWords)), need = contentWords(line);
  return need.length > 0 && need.filter((w) => shown.has(w)).length / need.length >= 0.7;
}

/** A scene's arrangement as it can be drawn, or null. first: the reel's opening, which stays calm. */
export function cleanAct(raw, { line = "", first = false } = {}) {
  if (!raw || typeof raw !== "object") return null;
  let items = (Array.isArray(raw.items) ? raw.items : []).map(cleanItem).filter(Boolean).slice(0, MAX_ITEMS);
  let size = raw.host?.size === "off" ? "off" : HOST_SIZES[raw.host?.size] ? raw.host.size : "normal";
  if (first) { items = items.filter((x) => x.kind === "poster").slice(0, 1); if (size === "off") size = "normal"; }
  if (!items.length && size === "off") return null;
  const captions = !((raw.captions === "off" || raw.captions === false) && carriesLine(items, line));
  const side = SIDES[raw.host?.side] ? raw.host.side : "center", to = raw.host?.then;
  const walk = !first && size !== "off" && size !== "big" && SIDES[to?.side] && to.side !== side ? { then: { on: say(to.on), side: to.side } } : {};
  return { captions, host: { size, side, ...walk }, items };
}

/* ---------- sizes ---------- */

function posterLines(item, inner) {
  const bigAt = item.big ? item.text.findIndex((t) => bare(t) === bare(item.big)) : -1;
  return item.text.map((t, k) => {
    if (k === bigAt) { const size = fitLine(t, "imp", inner * 0.94, 200, 50); return { t, font: "imp", size, h: size * 1.2, big: true }; }
    if (!k) { const size = fitBox([t], "imp", inner, 230, 116, 1.08, 40); return { t, font: "imp", size, h: rowsOf(t, "imp", size, inner) * size * 1.12 }; }
    const size = fitBox([t], "times", inner, 150, 62, 1.15, 32);
    return { t, font: "times", size, h: rowsOf(t, "times", size, inner) * size * 1.22 };
  });
}
const WIDE = { imp: 0.53, times: 0.5, strip: 0.68, hand: 0.6 };
function rowsOf(text, font, size, width) {
  const room = Math.max(1, Math.floor(width / (size * WIDE[font])));
  let rows = 1, at = 0;
  for (const w of text.split(" ")) { if (at && at + 1 + w.length > room) { rows++; at = w.length; } else at += (at ? 1 : 0) + w.length; }
  return rows;
}

/** Real size in pixels, with the text sizes that fit it. found: photos of objects outside the library. */
function measure(item, found = {}, F = REEL_FRAME) {
  const w = (item.w / 100) * W;
  if (item.kind === "object") {
    const o = OBJECTS[item.object] || found[item.object] || { w: 1, h: 1 }, h = (w * o.h) / o.w;
    return item.object === "typewriter" && item.text.length ? { w, h: h + item.text.length * w * 0.12 + w * 0.1, art: h } : { w, h, art: h };
  }
  if (item.kind === "poster") {
    const pad = w * 0.075, lines = posterLines(item, w - pad * 2);
    return { w, h: Math.max(w * 0.5, lines.reduce((s, l) => s + l.h, 0) + pad * 2 + 44), lines, pad };
  }
  if (item.kind === "stamp") { const size = fitBox(item.text, "imp", w - 80, 300, 130, 1.08, 36); return { w, size, h: item.text.reduce((s, t) => s + rowsOf(t, "imp", size, w - 80), 0) * size * 1.08 + 64 }; }
  if (item.kind === "label" || item.kind === "bubble") { const size = item.slim ? Math.min(54, ...item.text.map((t) => fitLine(t, "strip", w - 110, 54, 26))) : fitBox(item.text, "strip", w - 110, 220, 66, 1.12, 32); return { w, size, h: item.text.reduce((s, t) => s + rowsOf(t, "strip", size, w - 110), 0) * size * 1.12 + 50 }; }
  if (item.kind === "emoji") return { w, h: w };
  return { w: W, h: F.h };
}

/** Where the host stands: always on the bottom edge. */
export function hostBox({ size, side, wide = false, front = 0 }, F = REEL_FRAME) {
  if (front && F.hosts[size]) { // he sits behind the table in the framed picture
    const w = SEAT, top = PICTURE_BOX.y + PICTURE_BOX.h * front - w * 0.9, left = Math.max(FRAME_BOX.x - 20, Math.min(FRAME_BOX.x + FRAME_BOX.w + 20 - w, SIDES[side] * W - w / 2));
    return { left, top, w, head: { x: left + w * 0.25, y: top + w * 0.05, w: w * 0.5, h: w * 0.63 } };
  }
  const w = F.hosts[size], edge = wide ? 20 : -40; // wide: arms out
  if (!w) return null;
  const top = F.tops[size] ?? F.h - w * 1.7, left = Math.max(edge, Math.min(W - edge - w, SIDES[side] * W - w / 2)); // no hand is cut off at the edge
  return { left, top, w, head: { x: left + w * 0.25, y: top + w * 0.05, w: w * 0.5, h: w * 0.63 } };
}

/* ---------- nothing covers a face or the words ---------- */

const share = (a, b) => { const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return x > 0 && y > 0 ? (x * y) / Math.min(a.w * a.h, b.w * b.h) : 0; };
const boxOf = (item, m, F) => ({ x: (item.x / 100) * W - m.w / 2, y: (item.y / 100) * F.h - m.h / 2, w: m.w, h: m.h });
const reads = (item) => WRITTEN.has(item.kind) || (item.kind === "object" && item.text.length > 0 && item.object !== "magnifier");

/** Moves a piece as little as possible until nothing is hidden. Returns the pieces with their sizes; one that can't fit is left out. */
export function settleAct(act, found = {}, F = REEL_FRAME) {
  // Its one picture couldn't be found: the host steps in, so the scene is never empty.
  const has = (x) => x.kind === "poster" || (x.kind === "object" && (OBJECTS[x.object] || found[x.object]));
  const bare = act.host.size === "off" && act.items.some((x) => x.kind === "object") && !act.items.some(has);
  // cast: the person from the photos stands in for the host. block: what else must stay in sight (their bobblehead).
  const zone = F.words, found2 = act.items.find((x) => (OBJECTS[x.object] || found[x.object])?.person),
    // Someone else in the scene stands beside the host, never behind him.
    beside = found2 && !act.cast && act.host.side === "center" ? { ...act.host, side: "left" } : act.host,
    host = act.cast || hostBox(bare ? { ...act.host, size: "normal" } : beside, F), out = [], read = [], moved = [], things = [];
  const { front, foot } = act.host, block = [...(act.block || []), ...(front ? [{ x: FRAME_BOX.x, y: PICTURE_BOX.y + PICTURE_BOX.h * front, w: FRAME_BOX.w, h: PICTURE_BOX.h * (1 - front) + 60 }] : [])];
  // A person sits at the table, or stands on the bottom edge of the picture.
  const person = !act.cast && foot && found2 ? { ...found2, w: front ? 42 : Math.max(44, Math.min(54, found2.w)), tilt: 0 } : null;
  if (person) {
    const m = measure(person, found, F), bottom = front ? PICTURE_BOX.y + PICTURE_BOX.h * front + 60 : foot, x = act.host.size === "off" ? 50 : beside.side === "right" ? 27 : 73;
    const b = { x: (x / 100) * W - m.w / 2, y: bottom - m.h, w: m.w, h: m.h };
    out.push({ item: { ...person, x, y: ((bottom - m.h / 2) / F.h) * 100 }, m }); things.push(b); block.push({ x: b.x + b.w * 0.2, y: b.y + b.h * 0.12, w: b.w * 0.72, h: b.h * 0.6 }); // her face: a bubble may touch the top of her hair
  }
  for (const raw of act.items) {
    if (person && raw === found2) continue;
    if (raw.kind === "object" && !OBJECTS[raw.object] && !found[raw.object]) continue;
    let item = { ...raw };
    // What someone else says or wants stands over them, not over the host.
    if (person && act.host.size !== "off" && item.kind === "bubble") item = { ...item, w: 44, slim: act.items.filter((x) => x.kind === "bubble").length > 1, x: beside.side === "right" ? 27 : 73, y: Math.min(item.y, 40) };
    // A stamp goes along with the poster it was put on.
    const under = act.cast && item.kind === "stamp" && moved.find(({ from: r }) => Math.abs(r.x - raw.x) < r.w / 2 && Math.abs(r.y - raw.y) < 15);
    if (under) item = { ...item, x: under.to.x + (raw.x - under.from.x) * (under.to.w / under.from.w), y: under.to.y + (raw.y - under.from.y) * (under.to.w / under.from.w), w: Math.min(item.w, under.to.w * 1.1) };
    if (item.kind === "pages") { out.push({ item, m: measure(item, found, F) }); continue; }
    let done = null;
    for (let tries = 0; tries < 5 && !done; tries++) {
      const m = measure(item, found, F), at = boxOf(item, m, F), animal = OBJECTS[item.object]?.animal;
      const free = (b) => {
        if (reads(item) && (b.x < 24 || b.x + b.w > W - 24 || b.y < F.top || b.y + b.h > F.h - 60)) return false;
        // A person cut out of a photo stands in front of everything: nothing goes behind them, and no emoji half off the frame or on an object.
        if (host?.body && !animal && share(b, host.body) > (item.kind === "object" && !reads(item) ? 0.2 : 0.1)) return false;
        if (block.length && item.kind === "emoji" && things.some((t) => share(b, t) > 0.15)) return false;
        if ((host?.body || block.length) && item.kind === "emoji" && (b.x < 24 || b.x + b.w > W - 24)) return false;
        if (block.some((x) => share(b, x) > (reads(item) ? 0.03 : 0.25))) return false;
        if (act.captions && share(b, zone) > (reads(item) ? 0.02 : 0.12)) return false;
        if (host && (reads(item) || ["emoji"].includes(item.kind) || item.object === "magnifier") && share(b, host.head) > 0.06) return false;
        if (reads(item) && item.kind !== "stamp" && read.some((r) => share(b, r) > 0.04)) return false;
        return !(item.kind === "emoji" && read.some((r) => share(b, r) > 0.1));
      };
      let best = null;
      for (let dy = -1100; dy <= 1100; dy += 20) for (let dx = -600; dx <= 600; dx += 30) {
        const b = { ...at, x: at.x + dx, y: at.y + dy };
        const far = Math.hypot(dx * (person && item.kind === "bubble" ? 4 : 1), dy) + (act.captions && dy < 0 && b.y + b.h <= zone.y + 20 ? 900 : 0); // rather below the words, with the picture, than above them
        if (best && far >= best.far) continue;
        if (!animal && b.x + b.w * 0.5 < 0 || b.x + b.w * 0.5 > W || b.y + b.h * 0.4 > F.h) continue;
        if (free(b)) best = { far, dx, dy, b };
      }
      if (best) done = { item: { ...item, x: item.x + (best.dx / W) * 100, y: item.y + (best.dy / F.h) * 100 }, m, b: best.b };
      else item = { ...item, w: item.w * 0.85 };
    }
    if (!done) continue;
    if (WRITTEN.has(done.item.kind)) read.push(done.b); // a label may stick to a screen or a page: that is what it is for
    if (item.kind === "object") things.push(done.b);
    if (item.kind === "poster") moved.push({ from: raw, to: done.item });
    out.push({ item: done.item, m: done.m });
  }
  return { host, pieces: out };
}

/* ---------- on which word ---------- */

/** When these words are said. Unknown words: spread over the line. */
export function wordTime(b, words, fallback) {
  const want = String(words || "").split(/\s+/).map(bare).filter(Boolean);
  if (want.length) for (const p of phraseTimes(b)) {
    const list = p.text.split(/\s+/), at = list.findIndex((_, i) => want.every((w, j) => i + j >= list.length || bare(list[i + j]) === w));
    if (at >= 0) return n3(p.start + ((p.end - p.start) * list.slice(0, at).join(" ").length) / Math.max(1, p.text.length));
  }
  return fallback;
}

/* ---------- drawing ---------- */

const ring = (id) => `<svg class="ac-ring" viewBox="0 0 800 300" preserveAspectRatio="none"><path id="${id}" d="M735 82C700 -8 130 -8 48 116C10 240 330 264 490 258C700 248 800 160 668 45" pathLength="100" stroke-dasharray="100"/></svg>`;
const FACE = { imp: "Impact", times: "TimesB" };

function pieceHtml({ item, m }, id, { art, found }) {
  if (item.kind === "poster") return `<div class="ac-poster" style="padding:${Math.round(m.pad + 34)}px ${Math.round(m.pad)}px ${Math.round(m.pad)}px"><i class="ac-pin"></i>${m.lines.map((l) => `<div class="${l.big ? `ac-big${l.t.length > 12 ? " ac-long" : ""}` : ""}" style="font-family:'${FACE[l.font]}';font-size:${Math.round(l.size)}px;${l.font === "imp" ? "text-transform:uppercase" : ""}">${l.big ? `<span>${esc(l.t)}${item.ring ? ring(`${id}-r`) : ""}</span>` : esc(l.t)}</div>`).join("")}</div>`;
  if (item.kind === "stamp") return `<div class="ac-stamp ${item.colour}" style="font-size:${m.size}px">${item.text.map((t) => `<div>${esc(t)}</div>`).join("")}</div>`;
  if (item.kind === "label" || item.kind === "bubble") return `<div class="ac-${item.kind} ${item.colour}" style="font-size:${m.size}px">${item.text.map((t) => `<div>${esc(t)}</div>`).join("")}</div>`;
  if (item.kind === "emoji") return `<img src="${found.stickerSrc(item.emoji)}" alt="" style="width:100%;height:100%" />`;
  const own = OBJECTS[item.object], src = own ? art(`${item.object}.webp`) : found.objects[item.object].src, k = m.w / (own?.w || 1);
  const img = `<img src="${src}" alt="" style="position:absolute;left:0;bottom:0;width:${Math.round(m.w)}px;height:${Math.round(m.art)}px" />`;
  if (!item.text.length) return img;
  if (item.object === "monitor") {
    const size = Math.min(fitBox(item.text.map((t) => `> ${t}`), "type", 560, 500, 88, 1.25), ...item.text.filter((t) => t.length <= 16).map((t) => fitLine(`> ${t}`, "type", 540, 88, 30)));
    return `<div style="position:absolute;left:0;top:0;width:972px;height:1039px;transform:scale(${n3(m.w / 972)});transform-origin:0 0"><img src="${src}" alt="" style="width:972px;height:1039px" /><div class="glass" style="transform:${GLASS}">${item.text.map((t, j) => `<div class="gl${j ? " two" : ""}" id="${id}-t${j}" style="font-size:${size}px">&gt; ${esc(t)}</div>`).join("")}</div></div>`;
  }
  if (item.object === "mobile") { // on its little screen
    const rows = item.text.flatMap((t) => t.split(" ")).slice(0, 3), size = Math.min(m.w * 0.15, ...rows.map((t) => fitLine(t, "type", m.w * 0.52, m.w * 0.15, 14)));
    return `${img}<div class="ac-screen" style="left:${n3(m.w * 0.17)}px;top:${n3(m.art * 0.287)}px;width:${n3(m.w * 0.62)}px;height:${n3(m.art * 0.17)}px;font-size:${n3(size)}px">${rows.map((t) => `<div>${esc(t)}</div>`).join("")}</div>`;
  }
  if (item.object === "magnifier") {
    const rows = item.text.length === 1 && item.text[0].split(" ").length <= 3 ? item.text[0].split(" ") : item.text; // one word a row reads best in a round lens
    const d = 248 * (m.w / 520), size = Math.min(...rows.map((t) => fitLine(t, "type", d * 0.66, d * 0.3, 16)));
    return `<div class="ac-lens" style="left:${n3(209 * (m.w / 520))}px;top:${n3(32 * (m.w / 520))}px;width:${n3(d)}px;height:${n3(d)}px;font-size:${size}px">${rows.map((t) => `<div>${esc(t)}</div>`).join("")}</div>${img}`;
  }
  const size = Math.min(...item.text.map((t) => fitLine(t, "type", m.w * 0.58, 58 * k * 1.1, 24)));
  return `<div class="ac-sheet" style="left:${n3(m.w * 0.16)}px;width:${n3(m.w * 0.68)}px;height:${n3(m.h - m.art * 0.8)}px;padding:${n3(m.w * 0.04)}px">${item.text.map((t, j) => `<div id="${id}-t${j}" style="font-size:${size}px;line-height:${n3(m.w * 0.12)}px">${esc(t)}</div>`).join("")}</div>${img}`;
}

const FROM = { drop: "y: -1700", rise: "y: 1700", left: "x: -1200", right: "x: 1200", pop: "scale: 0", slam: "scale: 2.6, opacity: 0" };
const ENTER = { object: "drop", poster: "slam", stamp: "slam", label: "left", bubble: "pop", emoji: "pop" };
const SOUND = { poster: "knock", stamp: "stamp", label: "pop", bubble: "bubble", emoji: "pop" };
const LAYER = { pages: 1, object: 2, poster: 3, bubble: 5, label: 5, stamp: 6, emoji: 6 };

/** One settled piece in its place, standing still. */
export function placed(p, id, { art, objects = {}, stickerSrc = () => "" }, F = REEL_FRAME) {
  const { item, m } = p, z = item.object === "magnifier" ? 6 : item.kind === "object" && item.text.length ? 3 : LAYER[item.kind];
  return `<div class="ac" id="${id}" style="left:${Math.round((item.x / 100) * W - m.w / 2)}px;top:${Math.round((item.y / 100) * F.h - m.h / 2)}px;width:${Math.round(m.w)}px;height:${Math.round(m.h)}px;z-index:${z}"><div class="ac-in" style="transform:rotate(${item.tilt}deg)">${pieceHtml(p, id, { art, found: { objects, stickerSrc } })}</div></div>`;
}
const PAGES = [[60, 690, -12], [800, 660, 11], [30, 1130, 8], [830, 1090, -9], [90, 1530, -7], [760, 1560, 12]];
export const pagesAround = (id, F = REEL_FRAME) => PAGES.map(([x, y, r], j) => `<div class="ac ac-page" id="${id}-${j}" style="left:${x}px;top:${Math.round((y * F.h) / H)}px;z-index:1"><i style="transform:rotate(${r}deg)"></i></div>`).join("");

/** Everything in an arranged scene but the host. Each piece lands fast on its word, then stays still. */
export function buildAct(b, i, { act, before = null, art, objects = {}, stickerSrc = () => "" }) {
  const from = { ...act.host, wide: ["shrug", "cheer"].includes(b.pose) };
  // Where he walks to is kept free as well.
  const goal = from.then && !act.cast ? hostBox({ ...from, side: from.then.side }) : null;
  const { host, pieces } = settleAct({ ...act, host: from, ...(goal ? { block: [...(act.block || []), goal.head] } : {}) }, objects), tl = [], sounds = [], html = [], last = b.speechEndSec ?? b.endSec;
  const main = Math.max(0, pieces.findIndex((p) => ["object", "poster"].includes(p.item.kind)));
  // While he crosses the frame the pieces stay where they are: one that moved too landed on his face.
  if (goal) for (const p of pieces) if (p.item.then && !p.item.then.hide) p.item = { ...p.item, then: null };
  pieces.forEach((p, k) => {
    const { item, m } = p, id = `ac-${i}-${k}`, sel = `"#${id}"`;
    const early = (i === 0 && !k) || Boolean(before?.items.some((x) => x.kind === item.kind && x.object === item.object && x.emoji === item.emoji && x.text.join() === item.text.join())); // the opening, or it already stands there
    const spread = b.startSec + 0.04 + (k * Math.max(0.3, last - b.startSec)) / (pieces.length + 1);
    const opens = !host && k === main; // with no host, the main picture comes first: a scene never starts empty
    const at = opens ? n3(b.startSec + 0.04) : Math.min(n3(Math.max(b.startSec + 0.04, wordTime(b, item.on, n3(spread)))), n3(b.endSec - 0.5));
    if (item.kind === "emoji" && !stickerSrc(item.emoji)) return;
    if (item.kind === "pages") {
      if (early) return;
      html.push(pagesAround(id));
      PAGES.forEach(([x, y], j) => tl.push(`tl.from("#${id}-${j}", { x: ${540 - x - 110}, y: ${1250 - y}, scale: 0, rotation: ${j % 2 ? 120 : -120}, duration: 0.34, ease: "power3.out" }, ${n3(at + j * 0.03)});`));
      sounds.push(["whoosh-fast", at]);
      return;
    }
    html.push(placed(p, id, { art, objects, stickerSrc }));
    const enter = item.enter || ENTER[item.kind];
    if (!early) {
      tl.push(`tl.from(${sel}, { ${FROM[enter]}, duration: ${enter === "slam" ? 0.17 : 0.28}, ease: "${enter === "pop" ? "back.out(2)" : enter === "slam" ? "power4.in" : "power3.out"}" }, ${at});`);
      const name = OBJECTS[item.object]?.sound || SOUND[item.kind] || "pop";
      sounds.push([name, ["stamp", "scratch", "boing"].includes(name) ? Math.max(at + 0.17, last) : at + 0.12]);
    }
    if (item.kind === "poster" && item.ring && !(early && i) && m.lines.some((l) => l.big)) {
      const when = wordTime(b, item.big, n3(at + 0.5));
      tl.push(`tl.fromTo("#${id}-r", { strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.4, ease: "power2.inOut" }, ${when});`);
      sounds.push(["pen", when]);
    }
    if (!early && ["monitor", "typewriter"].includes(item.object)) item.text.forEach((t, j) => {
      const when = n3(Math.min(b.endSec - 0.4, wordTime(b, t, n3(at + 0.3 + j * 0.45))));
      tl.push(`tl.fromTo("#${id}-t${j}", { clipPath: "inset(-10% 100% -10% 0%)" }, { clipPath: "inset(-10% 0% -10% 0%)", duration: ${n3(Math.min(0.45, 0.03 * t.length))}, ease: "steps(${Math.max(2, t.length)})" }, ${Math.max(when, n3(at + 0.2))});`);
    });
    if (item.then) {
      const t = item.then, when = n3(Math.max(at + 0.35, Math.min(b.endSec - 0.45, wordTime(b, t.on, n3((at + last) / 2)))));
      const to = [t.x !== null && `x: ${Math.round(((t.x - item.x) / 100) * W)}`, t.y !== null && `y: ${Math.round(((t.y - item.y) / 100) * H)}`, t.w && `scale: ${n3(t.w / item.w)}`].filter(Boolean);
      if (to.length) { tl.push(`tl.to(${sel}, { ${to.join(", ")}, duration: 0.36, ease: "power3.inOut" }, ${when});`); sounds.push(["whoosh", when]); }
      if (t.hide) tl.push(`tl.set(${sel}, { opacity: 0 }, ${n3(when + 0.36)});`);
    }
  });
  // Where the pieces stand, and where they go: whatever moves about the scene keeps off all of it.
  const boxes = pieces.filter(({ item }) => item.kind !== "pages").flatMap(({ item, m }) => {
    const box = (x, y, k) => ({ x: (x / 100) * W - (m.w * k) / 2, y: (y / 100) * H - (m.h * k) / 2, w: m.w * k, h: m.h * k }), t = item.then;
    return [box(item.x, item.y, 1), ...(t ? [box(t.x ?? item.x, t.y ?? item.y, t.w ? t.w / item.w : 1)] : [])];
  });
  const walk = goal && host ? { x: Math.round(goal.left - host.left), at: n3(Math.max(b.startSec + 0.7, Math.min(b.endSec - 0.7, wordTime(b, from.then.on, n3((b.startSec + last) / 2))))) } : null;
  return { host, walk, html: html.join(""), tl, sounds, boxes };
}

export const ACT_CSS = `
      .ac { position: absolute; } .ac-in { position: absolute; inset: 0; color: #1d1a17; }
      .ac-poster { position: absolute; inset: 0; box-sizing: border-box; background: #fbf3e0; box-shadow: 0 18px 30px rgba(50,25,5,.42); text-align: center; display: flex; flex-direction: column; justify-content: space-evenly; line-height: 1.08; clip-path: polygon(0 1%,12% 0,30% 1.2%,55% 0,80% 1%,100% 0,99.4% 30%,100% 62%,99% 99%,84% 98.4%,66% 100%,48% 98.6%,30% 100%,14% 98.7%,.6% 100%,1% 60%,0 30%); }
      .ac-pin { position: absolute; left: calc(50% - 22px); top: 14px; width: 44px; height: 44px; border-radius: 50%; background: radial-gradient(circle at 35% 30%,#ff8a7d,#d3201f 55%,#8e0f10); box-shadow: 5px 12px 10px rgba(0,0,0,.35); }
      .ac-screen { position: absolute; display: flex; flex-direction: column; justify-content: center; align-items: center; line-height: 1.12; font-family: '${FACE.times}'; font-weight: 700; color: #0d2b26; background: #a9d8c4; border-radius: 6px; transform: rotate(3deg); }
      .ac-big { white-space: nowrap; } .ac-big span { position: relative; display: inline-block; } .ac-ring { position: absolute; left: -7%; top: -14%; width: 114%; height: 128%; overflow: visible; fill: none; stroke: #d3201f; stroke-width: 14; stroke-linecap: round; } .ac-long .ac-ring { top: -42%; height: 184%; left: -5%; width: 110%; stroke-width: 11; }
      .ac-stamp { position: absolute; inset: 0; box-sizing: border-box; display: flex; flex-direction: column; justify-content: center; text-align: center; font-family: "Impact", sans-serif; line-height: 1.08; text-transform: uppercase; border: 14px solid; border-radius: 22px; background: rgba(251,243,224,.94); } .ac-stamp.green { color: #1f8a3b; } .ac-stamp.red { color: #d3201f; }
      .ac-label, .ac-bubble { position: absolute; inset: 0; box-sizing: border-box; display: flex; flex-direction: column; justify-content: center; text-align: center; font-family: "Montserrat", sans-serif; font-weight: 800; line-height: 1.12; box-shadow: 0 12px 20px rgba(30,20,10,.3); }
      .ac-label.yellow, .ac-bubble.yellow { background: #ffd94a; } .ac-label.white, .ac-bubble.white { background: #fffdf8; } .ac-label.red { background: #d3201f; color: #fffdf8; } .ac-label { clip-path: polygon(0 5%,34% 0,70% 4%,100% 0,99% 52%,100% 95%,62% 100%,30% 96%,0 100%,1% 48%); } .ac-bubble { border-radius: 50px; }
      .ac-lens { position: absolute; border-radius: 50%; background: radial-gradient(circle at 38% 32%,#28584a,#0e211b 75%); color: #ffd94a; font-family: "Typew", monospace; line-height: 1.1; display: flex; flex-direction: column; justify-content: center; text-align: center; white-space: nowrap; }
      .ac-sheet { position: absolute; top: 0; box-sizing: border-box; background: #fffdf6; box-shadow: 0 6px 16px rgba(0,0,0,.2); } .ac-sheet div { font-family: "Typew", monospace; white-space: nowrap; color: #23201d; }
      .ac-page { width: 220px; height: 285px; } .ac-page i { position: absolute; inset: 0; background: repeating-linear-gradient(#fffdf6 0 30px,#b9b4a8 30px 33px); border: 14px solid #fffdf6; box-shadow: 0 10px 18px rgba(30,20,10,.3); box-sizing: border-box; }`;

/** The person from the photos, standing where the scene wants them. bobble: the corner their bobblehead keeps ("left", "right"), or false. */
export function castBox({ size, side }, shots, bobble) {
  const small = size === "small" && shots.every((s) => !s.html), boxW = size === "big" ? 800 : small ? 480 : 700, boxH = size === "big" ? 1200 : small ? 720 : 1000;
  const onRight = bobble === "right", from = bobble && !onRight ? 340 : 20, to = onRight ? 740 : 1060, w = Math.min(boxW, to - from), at = bobble && !onRight && side === "left" ? 0.5 : SIDES[side];
  const left = Math.max(from, Math.min(to - w, at * W - w / 2)), top = H - boxH;
  // What the photos really cover: the widest and the tallest of them (a photo in a frame is about 540 by 830).
  const sizes = shots.map((s) => { if (s.html) return [560, 850]; const k = Math.min(w / s.width, (boxH + (s.cutBottom ? 90 : 0)) / s.height); return [s.width * k, Math.min(boxH, s.height * k)]; });
  const bw = Math.min(w, Math.max(...sizes.map((x) => x[0]))), bh = Math.max(...sizes.map((x) => x[1]));
  return { left, top, w, h: boxH, body: { x: left + (w - bw) / 2, y: H - bh, w: bw, h: bh }, head: { x: left + w * 0.2, y: top, w: w * 0.6, h: boxH * 0.36 } };
}
/** Added to the rules when the host is the person in the uploaded photos. */
export const CAST_RULES = `THE HOST HERE is the person in the uploaded photos: the photos in a beat's "mediaIds", cut out, one after the other. Pose, face and wear do nothing. A beat with a host names 1 to 3 photos, a beat with the host off names none, and every uploaded photo is used once. Use 2 to 4 emoji in the whole reel, each in its own scene, on the word it shows, never in the first scene. Choose the photo whose clothes and mood fit the words. Their bobblehead jumps to a new spot with the words by itself: never place it yourself. It always needs one empty corner: bottom right (x over 67, y over 62) when the host side is left, otherwise bottom left (x under 33, y over 62). Change the host's side from scene to scene, and leave empty space at the edges so the bobblehead can peek in.`;

/** For whoever arranges the scenes. Written from what made sample 19 work. */
export const ACT_RULES = `ARRANGE EVERY SCENE BY HAND. First decide the reel's one running idea and its callback: something the opening shows that comes back changed near the end (a poster that gets stamped, a pile that shrinks). Then place every piece yourself. This replaces what is said above about "the host in every beat", stickers on half the beats and changing the backdrop: here a scene may hold no host, and two scenes in a row may share a place when the story stays there.
${FRAME_RULES}
- "act": the arrangement of a beat, with prop none, propText [], stickers [] and object "". The frame is 1080 x 1920. x and y are the CENTRE of a piece and w its width, all in percent of the frame.
  { "captions": "show" | "off", "host": { "size": "big" | "normal" | "small" | "off", "side": "left" | "center" | "right" }, "items": [ ... ] }
- An item: { "kind": ..., "x": 50, "y": 45, "w": 70, "tilt": -2, "on": "the exact spoken word or words it lands with", "enter": "drop | rise | left | right | pop | slam", "then": { "on": "a later spoken word", "x": .., "y": .., "w": .., "hide": true } }. "then" moves it once (a letter into the postbox, a lens over a screen); leave it out otherwise. Kinds:
  object: "object" is one of the ready objects or any plain, photographable thing. When a line names a person, show that person: "aunty" is ready as a cutout, and any other person is found as a stock photo ("angry boss", "uncle", "customer": two or three plain words). One person a scene, w 42 to 54, never an emoji of them, and nothing rude about how they look. mobile shows up to 3 words on its screen ("text"). monitor and typewriter can show "text" (up to 3 short lines), magnifier can show 1 or 2 very short lines inside its lens.
  Any object that isn't in the ready list also has "or": one emoji of the same thing, shown if no photo is found.
  poster: "text" up to 6 lines, the first is the headline; "big": the one line shown huge; "ring": true circles it in red.
  stamp: "text", "colour" green | red. It may land across a poster. label: a paper strip, "colour" yellow | white | red. bubble: a speech bubble, white | yellow.
  pages: blank papers burst out around the host (panic, too much work). emoji: "emoji", at most one in a scene and in at most a third of the scenes.
- The spoken words land by themselves between y 15 and y 33: keep that band empty. When a poster or label already shows the line's words, use "captions": "off" and that band is yours.
- The host stands on the bottom edge. big: head around y 42 to 74. normal: y 46 to 71. small: y 64 to 78. Never put a piece on the face. Side: left x 27, center x 50, right x 73.
- ONE main thing per scene, big and clear, with empty space around it. Sizes: a poster w 70 to 78, x 50, y 24 to 28, with captions off (its words are the line's own words); an object alone in a scene w 66 to 78, y 53 to 57; an object beside the host w 28 to 36. A stamp lands on part of a poster, so its headline can still be read. Usually 1 or 2 items, at most 4. A scene with one object and no host is strong: use 2 to 4 of them. An animal fills the frame (w 100, y 72) with the host off, once, on a punchline.
- The setting is the one the words name: a family dinner is the "dinner" backdrop, where he sits at the table between the family (host normal), and it stays the backdrop while the story stays at that dinner.
- The first scene: the host in a calm frame, in the place the first line names, and one poster that carries the opening line itself, with the key words "big" and ringed, and captions off. Nothing else.
- Things act, they don't decorate: the lens finds the date on the screen, the stamp overrules the poster, the letter goes into the postbox. Every piece must come from the line it lands on.
- ${REF_RULES}
- A ride beat (timemachine, rocket...) has no act. At most one ride, only when the words ask for it.
- Never use the poses think or laptop, nor the faces look and eyeroll: his body doesn't fit them yet.
- A long line may become 2 or 3 beats: split it only after punctuation, keep every word in order, and repeat its speaker.
EXAMPLE of the level wanted (another reel; never copy its content): 1 corkboard, poster "HOUSE RULES / No phone / before 9 AM" with 9 AM ringed, host normal, captions off. 2 bedroom, host only, big. 3 desk, monitor typing 'just one video', then the magnifier slides over it with 2 HOURS LATER in the lens, host small on the right. 4 clay paper, only a ringing telephone. 5 the corkboard and the same poster again, now stamped TRY AGAIN in green, no host. 6 the hill, a small host by the postbox, an envelope sliding into it on "send".`;
