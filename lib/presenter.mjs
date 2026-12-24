// The "Presenter style": a card on top acts out the line, one to three words sit in the middle, and the owner talks
// from a card below. Hands-free it is their paper cutout with its head over the edge; recorded, it is their own video.
// Same shape as buildCollage, so voice, frames, drafts and versions work as for any paper-cut. What it copies: guides/saved-posts-notes.md
import fs from "node:fs";
import { canTalk, miniMeSvg, MINI_FACES, MINI_POSES } from "./mini-me.mjs";
import { captionChunks } from "./studio3d/build.mjs";

export const PRESENTER_PROPS = ["chat", "error", "checklist", "approve", "stat", "code", "note", "versus", "search", "phone", "photo", "none"];
const SCENES = {
  light: { bg: "#f3f1ec", ink: "#17181c", box: "#e4572e", boxInk: "#fff", seat: "#dcd6ca" },
  dark: { bg: "#15161a", ink: "#ffffff", box: "#ffd21f", boxInk: "#17181c", seat: "#2b2d35" },
  strong: { bg: "#e4572e", ink: "#ffffff", box: "#17181c", boxInk: "#fff", seat: "#f6c9b4" },
};
export const PRESENTER_BACKDROPS = Object.keys(SCENES);
const FPS = 30;

const n3 = (n) => Number(n.toFixed(3));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const bare = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Mouth open or shut for each frame, from how loud the voice is. samples: mono, -1 to 1. */
export function mouthFrames(samples, rate, fps = FPS) {
  const size = rate / fps, loud = [];
  for (let f = 0; f * size < samples.length; f++) {
    let sum = 0;
    const from = Math.round(f * size), to = Math.min(samples.length, Math.round((f + 1) * size));
    for (let k = from; k < to; k++) sum += samples[k] * samples[k];
    loud.push(Math.sqrt(sum / Math.max(1, to - from)));
  }
  const top = [...loud].sort((a, b) => a - b)[Math.floor(loud.length * 0.92)] || 1;
  // Compared with its neighbours too, so the mouth closes between syllables and not only between sentences.
  const open = loud.map((v, i) => {
    const near = loud.slice(Math.max(0, i - 4), i + 5);
    return v > top * 0.22 && v >= (near.reduce((a, b) => a + b, 0) / near.length) * 0.96;
  });
  // A mouth never flips for a single frame.
  return open.map((o, i) => (i && i < open.length - 1 && open[i - 1] === open[i + 1] ? open[i - 1] : o));
}

/** Raw 32-bit samples from a file, for mouthFrames. */
export function readSamples(file) {
  const buf = fs.readFileSync(file);
  return new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + (buf.length & ~3)));
}

/** Fills gaps in a plan so that every beat can be drawn. A card that needs words is dropped when it has none. */
export function cleanPresenterBeat(b, i, count) {
  const propText = (Array.isArray(b.propText) ? b.propText : []).map((x) => String(x || "").replace(/[\p{Extended_Pictographic}\uFE0F✓✔✕✗]/gu, "").trim().slice(0, 52)).filter(Boolean).slice(0, 4);
  let prop = PRESENTER_PROPS.includes(b.prop) ? b.prop : "none";
  if (b.photo) prop = "photo";
  else if (prop === "photo") prop = "none";
  if ((!["photo", "none"].includes(prop) && !propText.length) || (["versus", "approve"].includes(prop) && propText.length < 2)) prop = "none";
  const pose = MINI_POSES.includes(b.pose) && b.pose !== "laptop" ? b.pose : prop === "none" ? "hips" : "point";
  const backdrop = SCENES[b.backdrop] ? b.backdrop : prop === "none" ? "dark" : ["light", "strong"][i % 2];
  let face = MINI_FACES.includes(b.face) ? b.face : "excited";
  // These faces have no photo with an open mouth: fine for a quick reaction, odd for a whole sentence.
  if (!canTalk(face) && b.endSec - b.startSec > 2.6) face = face === "confused" ? "shocked" : "excited";
  return { ...b, prop, propText, pose, face, backdrop, last: i === count - 1 };
}

const bar = (name = "") => `<div class="bar"><i></i><i></i><i></i>${esc(name)}</div>`;
const cursor = `<svg class="cur" viewBox="0 0 40 48" width="74" height="88"><path d="M4 3L4 38L13 30L19 44L26 41L20 28L33 27Z" fill="#17181c" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>`;
/** Long lines get smaller type instead of running out of the card. */
const fit = (text, big, room) => Math.round(Math.max(30, Math.min(big, room / Math.max(1, String(text).length * 0.6))));

/** The opening card already says something on the very first frame: that is what stops people scrolling. */
const cardHtml = (b) => (b.startSec === 0 ? drawCard(b).replace(/class="step\b/, 'class="still') : drawCard(b));

function drawCard(b) {
  const t = b.propText, li = (f) => t.map(f).join(""), size = (big, room) => fit(t.reduce((a, x) => (x.length > a.length ? x : a), ""), big, room);
  switch (b.prop) {
    case "chat": return `<div class="win">${bar("chat")}<div class="chat" style="font-size:${size(52, 1050)}px">${li((x, k) => `<div class="step ${k % 2 ? "them" : "me"}">${esc(x)}</div>`)}</div></div>`;
    case "error": return `<div class="win">${bar()}<div class="err"><b class="step">!</b><p class="step" style="font-size:${fit(t[0], 62, 1200)}px">${esc(t[0])}</p>${t[1] ? `<span class="step">${esc(t[1])}</span>` : ""}</div></div>`;
    case "checklist": return `<div class="win">${bar("list")}<div class="doc" style="font-size:${size(64, 800)}px">${li((x, k) => `<p class="step"><span>${k + 1}. ${esc(x.replace(/^\d+[.)]\s*/, ""))}</span></p>`)}</div></div>`;
    case "note": return `<div class="win">${bar("copy this")}<div class="doc" style="font-size:${size(66, 820)}px">${li((x) => `<p class="step"><span>${esc(x)}</span></p>`)}</div></div>`;
    case "approve": return `<div class="win">${bar("the plan")}<div class="plan" style="font-size:${size(42, 800)}px">${t.slice(0, -1).map((x) => `<div class="step f">${esc(x)}</div>`).join("")}<div class="yes">${esc(t.at(-1))}<div class="ok">${esc(t.at(-1))} ✓</div></div></div></div>${cursor}`;
    case "stat": return `<div class="stat"><div class="step num" style="font-size:${fit(t[0], 330, 880)}px">${esc(t[0])}</div>${t[1] ? `<div class="step cap2">${esc(t[1])}</div>` : ""}</div>`;
    case "code": return `<div class="win term">${bar("terminal")}<div class="code" style="font-size:${size(52, 830)}px">${li((x) => `<div class="step"><em>›</em> ${esc(x)}</div>`)}</div></div>`;
    case "versus": return `<div class="vs">${[["bad", "✕", t[0]], ["good", "✓", t[1]]].map(([c, m, x]) => `<div class="step ${c}"><b>${m}</b><span style="font-size:${fit(x, 52, 1300)}px">${esc(x)}</span></div>`).join("")}</div>`;
    case "search": return `<div class="win">${bar("search")}<div class="find"><div class="field2"><span class="type" style="font-size:${fit(t[0], 46, 740)}px">${esc(t[0])}</span></div>${t.slice(1).map((x) => `<div class="step hit"><i></i>${esc(x)}</div>`).join("") || `<div class="step hit bare"><i></i></div><div class="step hit bare"><i></i></div>`}</div></div>${cursor}`;
    case "phone": return `<div class="push" style="font-size:${size(44, 820)}px">${li((x) => `<div class="step"><b></b><span>${esc(x)}</span></div>`)}</div>`;
    case "photo": return `<div class="win pic step">${b.photo}</div>`;
    default: return "";
  }
}

/** Times inside a card: its parts arrive while the line is said. */
function cardMoves(b, S, from, to) {
  const out = [], steps = (cardHtml(b).match(/class="(?:[^"]* )?step\b/g) || []).length;
  const span = Math.max(0.4, to - from), gap = Math.min(0.95, (span * 0.75) / Math.max(1, steps));
  out.push(`tl.fromTo("${S} .top", { scale: 0.94, y: 40 }, { scale: 1, y: 0, duration: 0.28, ease: "back.out(1.6)" }, ${n3(b.startSec)});`);
  if (steps) out.push(`tl.fromTo("${S} .step", { opacity: 0, y: 26, scale: 0.94 }, { opacity: 1, y: 0, scale: 1, duration: 0.2, stagger: ${n3(gap)}, ease: "back.out(1.8)" }, ${n3(from + 0.05)});`);
  if (["checklist", "note"].includes(b.prop)) out.push(`tl.fromTo("${S} .doc span", { backgroundSize: "0% 86%" }, { backgroundSize: "100% 86%", duration: 0.35, stagger: ${n3(gap)}, ease: "power1.inOut" }, ${n3(from + 0.25)});`);
  if (b.prop === "error") out.push(`tl.fromTo("${S} .win", { x: -10 }, { x: 10, duration: 0.06, repeat: 7, yoyo: true, ease: "none" }, ${n3(from + 0.1)});`, `tl.set("${S} .win", { x: 0 }, ${n3(from + 0.62)});`);
  if (b.prop === "search") out.push(`tl.fromTo("${S} .type", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: ${n3(span * 0.5)}, ease: "steps(18)" }, ${n3(from)});`, `tl.fromTo("${S} .cur", { x: 0, y: 0 }, { x: 130, y: -270, duration: ${n3(span * 0.6)}, ease: "power2.inOut" }, ${n3(from)});`);
  if (b.prop === "approve") {
    const click = n3(from + span * 0.78);
    out.push(`tl.fromTo("${S} .cur", { x: 0, y: 0 }, { x: -230, y: -95, duration: ${n3(span * 0.7)}, ease: "power2.inOut" }, ${n3(from)});`, `tl.to("${S} .cur", { scale: 0.8, duration: 0.07, repeat: 1, yoyo: true }, ${click});`, `tl.set("${S} .ok", { opacity: 1 }, ${n3(click + 0.07)});`, `tl.fromTo("${S} .yes", { scale: 0.95 }, { scale: 1, duration: 0.3, ease: "back.out(3)", immediateRender: false }, ${n3(click + 0.07)});`);
  }
  return out;
}

/** The two or three words on screen, timed by the real words when they are known. */
function captionsFor(b, words, px) {
  const say = String(b.spokenLine || "").replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  if (!say) return [];
  const from = b.speechStartSec ?? b.startSec, to = Math.max(from + 0.3, b.speechEndSec ?? b.endSec);
  const chunks = captionChunks(say, from, to, words);
  // Long words in threes don't fit on one line.
  return chunks.map((c, i) => ({ ...c, size: Math.min(1, 940 / (Math.max(1, c.text.length) * 0.62 * px)), start: n3(i ? c.start : Math.min(c.start, from)), end: n3(i === chunks.length - 1 ? b.endSec : c.end) }));
}

/**
 * mouth: open or shut per frame, or null before the voice exists. beats[].words: when each spoken word starts, when known.
 * live: the path of the owner's own video, as long as the whole reel; it replaces the cutout.
 */
export function buildPresenter({ beats, headSrc = null, captions = true, outfit = "", clothesSrc = null, mouth = null, live = "" }) {
  const list = beats.map((b, i) => cleanPresenterBeat(b, i, beats.length));
  const tl = [], total = n3(list.at(-1)?.endSec || 0);
  const html = list.map((b, i) => {
    const S = `#ps-${i}`, me = `pm${i}`, full = b.prop === "none", c = SCENES[b.backdrop];
    const from = b.speechStartSec ?? b.startSec, to = Math.max(from + 0.4, b.speechEndSec ?? b.endSec);
    tl.push(`tl.set("${S}", { opacity: 1 }, ${n3(b.startSec)});`);
    if (!b.last) tl.push(`tl.set("${S}", { opacity: 0 }, ${n3(b.endSec)});`);
    if (!full) tl.push(...cardMoves(b, S, from, to));
    const hot = String(b.highlightWord || "").split(/\s+/).map(bare).filter(Boolean);
    const caps = (captions ? captionsFor(b, b.words, full ? 118 : 78) : []).map((w, k) => {
      const C = `#pc-${i}-${k}`;
      tl.push(`tl.set("${C}", { opacity: 1 }, ${w.start});`, `tl.fromTo("${C}", { scale: 0.84 }, { scale: 1, duration: 0.12, ease: "back.out(2)", immediateRender: false }, ${w.start});`, `tl.set("${C}", { opacity: 0 }, ${w.end});`);
      return `<div class="pcap" id="pc-${i}-${k}" style="font-size:${n3(w.size)}em">${w.text.split(" ").map((x) => (hot.includes(bare(x)) ? `<b>${esc(x)}</b>` : `<span>${esc(x)}</span>`)).join(" ")}</div>`;
    }).join("");
    let who = "";
    if (live) {
      // One video plays through; only its frame moves, so his voice and lips can't drift apart.
      tl.push(`tl.set("#pv", ${full ? "{ left: 0, top: 0, width: 1080, height: 1920, borderRadius: 0 }" : "{ left: 80, top: 1040, width: 920, height: 720, borderRadius: 48 }"}, ${n3(b.startSec)});`);
      tl.push(`tl.fromTo("#pv .zoom", { scale: ${full ? 1.02 : 1} }, { scale: ${full ? 1.09 : 1.05}, duration: ${n3(b.endSec - b.startSec)}, ease: "none", immediateRender: false }, ${n3(b.startSec)});`);
    } else if (headSrc) {
      tl.push(`tl.fromTo("#${me}", { scale: 1.05 }, { scale: 1, duration: 0.25, ease: "power2.out", immediateRender: false }, ${n3(b.startSec)});`);
      const tokens = Math.max(1, String(b.spokenLine || "").split(/\s+/).length);
      for (let n = 0; n < tokens; n += 2) {
        const at = b.words?.length === tokens ? b.words[n] : from + (n / tokens) * (to - from);
        tl.push(`tl.to("#${me} .mm-head", { rotation: ${n % 4 ? -2.6 : 2.6}, y: -5, svgOrigin: "300 455", duration: 0.13, ease: "power2.out" }, ${n3(at)});`, `tl.to("#${me} .mm-head", { rotation: 0, y: 0, svgOrigin: "300 455", duration: 0.16, ease: "power1.in" }, ${n3(at + 0.14)});`);
      }
      if (["wave", "cheer"].includes(b.pose)) for (const side of b.pose === "cheer" ? ["l", "r"] : ["r"]) tl.push(`tl.to("#${me} .mm-arm-${side}", { rotation: ${side === "l" ? -8 : 8}, svgOrigin: "${side === "l" ? 196 : 404} 512", duration: 0.2, repeat: ${Math.max(1, Math.floor((b.endSec - b.startSec) / 0.2) - 1)}, yoyo: true, ease: "sine.inOut" }, ${n3(b.startSec)});`);
      if (mouth && canTalk(b.face)) for (let f = Math.round(b.startSec * FPS), first = f; f < Math.round(b.endSec * FPS); f++) {
        if (f > first && Boolean(mouth[f]) === Boolean(mouth[f - 1])) continue;
        tl.push(`tl.set("#${me} .mm-open", { opacity: ${mouth[f] ? 1 : 0} }, ${n3(f / FPS)});`, `tl.set("#${me} .mm-shut", { opacity: ${mouth[f] ? 0 : 1} }, ${n3(f / FPS)});`);
      }
      who = `<div class="seat"></div><div class="who">${miniMeSvg({ id: me, pose: b.pose, face: b.face, flip: i % 2 === 1, headSrc, outfit, clothesSrc })}</div>`;
    }
    // Words over his real video need an edge to be readable on any background.
    return { scene: `<section class="ps${full ? " full" : ""}" id="ps-${i}" style="--bg:${c.bg};--ink:${c.ink};--seat:${c.seat}">${full ? "" : `<div class="top">${cardHtml(b)}</div>`}${who}</section>`,
      caps: `<div class="pcaps${full ? " full" : ""}${live && full ? " over" : ""}" style="--ink:${c.ink};--box:${c.box};--boxink:${c.boxInk}">${caps}</div>` };
  });
  const video = live ? `<div id="pv"><div class="zoom"><video id="pv-video" data-start="0" data-duration="${total}" data-track-index="1" muted playsinline src="${live}"></video></div></div>` : "";
  return { html: `${html.map((h) => h.scene).join("\n")}\n${video}\n${html.map((h) => h.caps).join("\n")}`, css: CSS, timeline: tl.map((l) => `      ${l}`), beats: list, background: "#15161a" };
}

const CSS = `
      .ps { position: absolute; inset: 0; opacity: 0; background: var(--bg); color: var(--ink); overflow: hidden; font-weight: 700; }
      .top { position: absolute; left: 80px; right: 80px; top: 200px; height: 650px; }
      .pcaps { position: absolute; left: 0; right: 0; top: 880px; height: 120px; z-index: 60; font-size: 78px; color: var(--ink); }
      .pcap { position: absolute; inset: 0; display: flex; justify-content: center; align-items: center; gap: .25em; opacity: 0; font-weight: 800; letter-spacing: -.026em; white-space: nowrap; }
      .pcap b { background: var(--box); color: var(--boxink); padding: .05em .3em .13em; border-radius: .23em; }
      .pcaps.full { top: 330px; height: 180px; font-size: 118px; } .pcaps.over { top: 1290px; color: #fff; } .over .pcap span { -webkit-text-stroke: .16em #15161a; paint-order: stroke fill; }
      /* He is clipped at the card's sides and bottom only, so his head comes out over the top edge. */
      .seat { position: absolute; left: 80px; right: 80px; top: 1160px; height: 600px; border-radius: 48px; background: var(--seat); }
      .who { position: absolute; left: 80px; right: 80px; top: 1160px; height: 600px; clip-path: inset(-400px 0 0 0 round 0 0 48px 48px); }
      .who .mini-me { position: absolute; left: 50%; top: -168px; width: 684px; height: 1150px; margin-left: -342px; transform-origin: 50% 60%; overflow: visible; }
      .ps.full .seat { display: none; } .ps.full .who { left: 0; right: 0; top: 620px; height: 1300px; clip-path: none; }
      .ps.full .who .mini-me { width: 1180px; height: 1984px; margin-left: -590px; top: -20px; }
      #pv { position: absolute; z-index: 40; overflow: hidden; left: 80px; top: 1040px; width: 920px; height: 720px; border-radius: 48px; background: #000; }
      #pv .zoom { position: absolute; inset: 0; transform-origin: 50% 35%; } #pv video { width: 100%; height: 100%; object-fit: cover; object-position: 50% 30%; display: block; }
      .win { position: absolute; inset: 0; border-radius: 34px; overflow: hidden; background: #fff; color: #17181c; box-shadow: 0 30px 60px rgba(0,0,0,.22); }
      .bar { height: 66px; background: #e9eaee; display: flex; align-items: center; gap: 14px; padding: 0 26px; font-size: 25px; color: #71757f; } .bar i { width: 20px; height: 20px; border-radius: 50%; background: #ff5f57; } .bar i + i { background: #febc2e; } .bar i + i + i { background: #28c840; margin-right: 14px; }
      .win > div:not(.bar) { height: 584px; display: flex; flex-direction: column; justify-content: center; }
      .chat { padding: 30px 44px; gap: 26px; } .chat div { max-width: 84%; padding: 22px 32px; border-radius: 30px; line-height: 1.2; } .chat .me { align-self: flex-end; background: #17181c; color: #fff; border-bottom-right-radius: 8px; } .chat .them { align-self: flex-start; background: #eceef3; border-bottom-left-radius: 8px; }
      .err { align-items: center; text-align: center; gap: 26px; padding: 0 60px; } .err b { width: 130px; height: 130px; border-radius: 50%; background: #e5383b; color: #fff; font-size: 88px; display: grid; place-items: center; } .err p { font-weight: 800; line-height: 1.15; } .err span { font-size: 36px; color: #6b7280; }
      .doc { padding: 30px 44px; gap: 44px; font-weight: 800; } .doc p { white-space: nowrap; } .doc span { background: linear-gradient(#ffe14d, #ffe14d) no-repeat 0 60% / 0% 86%; padding: 4px 12px; border-radius: 8px; }
      .plan { padding: 26px 50px; gap: 22px; } .plan .f { padding: 24px 30px; border-radius: 18px; background: #f0f2f6; } .yes { margin-top: 14px; padding: 30px; border-radius: 22px; text-align: center; background: #17181c; color: #fff; font-weight: 800; position: relative; } .ok { position: absolute; inset: 0; border-radius: 22px; background: #1f9d5a; display: grid; place-items: center; opacity: 0; }
      .cur { position: absolute; left: 700px; top: 590px; z-index: 3; }
      .stat { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 26px; } .num { font-weight: 800; letter-spacing: -.05em; line-height: 1; } .cap2 { background: #fff; color: #17181c; padding: 18px 36px; border-radius: 20px; font-size: 44px; text-align: center; box-shadow: 0 14px 30px rgba(0,0,0,.15); }
      .term { background: #101217; color: #d7f5e3; } .term .bar { background: #23262f; } .code { padding: 30px 46px; gap: 30px; font-family: Consolas, monospace; } .code div { white-space: nowrap; } .code em { color: #ffd21f; font-style: normal; }
      .vs { position: absolute; inset: 0; display: grid; grid-template-rows: 1fr 1fr; gap: 28px; } .vs > div { background: #fff; color: #17181c; border-radius: 34px; padding: 0 46px; display: flex; align-items: center; gap: 36px; line-height: 1.15; box-shadow: 0 20px 44px rgba(0,0,0,.18); } .vs b { flex: none; width: 110px; height: 110px; border-radius: 50%; display: grid; place-items: center; font-size: 66px; color: #fff; background: #e5383b; } .vs .good b { background: #1f9d5a; }
      .find { padding: 30px 50px; gap: 30px; } .field2 { border: 5px solid #17181c; border-radius: 60px; padding: 26px 40px; white-space: nowrap; overflow: hidden; } .type { display: inline-block; } .hit { display: flex; align-items: center; gap: 24px; font-size: 44px; } .hit i { width: 60px; height: 60px; border-radius: 16px; background: #dfe4ee; flex: none; } .hit.bare::after { content: ""; height: 26px; border-radius: 13px; background: #e9ecf2; flex: 1; }
      .push { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; gap: 26px; } .push div { background: #fff; color: #17181c; border-radius: 34px; padding: 30px 36px; display: flex; align-items: center; gap: 28px; line-height: 1.2; box-shadow: 0 16px 34px rgba(0,0,0,.2); } .push b { flex: none; width: 78px; height: 78px; border-radius: 20px; background: #e4572e; }
      .pic img, .pic video { width: 100%; height: 650px; object-fit: cover; display: block; }`;

export const PRESENTER_STORY = `THE STORY: a fast, friendly explainer in the creator's own voice ("I" and "you"), said straight to the camera. Line 1 is the news or the pain plus the payoff. Then name the fix, show how it works in 3 or 4 short steps, give one honest proof or limit, and end by asking to comment one word for the thing you will send, and to save it and share it with one kind of person. No third person, no narrator, no sound tags like [laugh]: the creator may read these lines aloud themself, so every line must be easy to say in one breath.`;

/** What the builder AI is told it can use in this look. */
export const presenterDirections = (withMe) => `${PRESENTER_STORY}
THE LOOK: ${withMe ? "the creator talks from a card at the bottom and " : ""}a card on top acts out the line. The spoken words appear by themselves in the middle: never repeat the whole line in a card. Something new on screen in every beat.
- "prop": what the top card shows. Never the same one twice in a row.
  chat (propText: 2-3 short messages, first one is the creator's), error (what broke, optional small detail), checklist (2-4 steps), approve (1-3 lines of a plan, then the button's word, which gets clicked), stat (one number, then what it counts: ONLY a number that is in the idea or the facts), code (1-4 short lines), note (1-3 lines to copy, such as a prompt), versus (first the wrong way, then the right way), search (one search phrase, then 0-2 results), phone (2-3 notifications), photo (needs mediaIds), none (just the creator, full screen: 2 or 3 times in the video, for the turn and the ending, never for the first line).
- "propText": real and specific, at most 6 words each. No emoji. No made-up amounts, prices or statistics.
${withMe ? `- "pose": ${MINI_POSES.filter((p) => p !== "laptop").join(" | ")}. Never the same twice in a row.\n- "face": excited, laugh or shocked on most beats (they can talk); confused, eyeroll or look for a quick reaction.\n` : ""}- "backdrop": light | strong | dark. Change it with each new thought; dark suits "none".`;
