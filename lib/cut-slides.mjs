// Carousel slides in the look of the paper-cut reels: the same cutout, places, objects and lettering, standing still on 4:5.
import { REF_RULES } from "./screen-refs.mjs";
import { addEmoji } from "./rides.mjs";
import { FONT_FACES } from "./collage.mjs";
import { ACT_CSS, cleanAct, pagesAround, placed, settleAct } from "./act.mjs";
import { cleanFace, miniMeSvg, MINI_POSES } from "./mini-me.mjs";
import { cleanLook, cleanPose, fitBox, pagesHtml, PLACES_CSS, wordPages } from "./places.mjs";
import { OBJECT_IDS, PLACE_IDS, PLACES, placeFile } from "./real-art.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const plain = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const isCutSlides = (style) => style?.cards?.variant === "real-places";

const H = 1350, TOP = 84, HEAD = 270;
const FRAME = { h: H, top: 70, hosts: { big: 720, normal: 580, small: 390 }, tops: { big: 640, normal: 660 } };

/** The slide as it can be drawn, whatever the AI sent. */
export function cleanSlide(s, i, before = null) {
  const act = cleanAct(s.act, { line: s.headline, first: i === 0 }) || cleanAct({ host: { size: "normal", side: "center" } });
  const pose = cleanPose(MINI_POSES.includes(s.pose) ? s.pose : i ? "point" : "wave", before?.pose);
  return { ...s, headline: String(s.headline || "").trim(), body: String(s.body || "").trim(), pose, face: cleanFace(cleanLook(s.face)), act, backdrop: PLACES[s.backdrop] ? s.backdrop : ["corkboard", "lilac", "olive", "clay"][i % 4] };
}

/** A new carousel has emoji on about half its slides, like the reels. What the AI left out comes from the slide's own words. */
export function slidesWithEmoji(given, recent = []) {
  // One wall for the whole carousel is dull: the slides in the middle go to other places.
  const dull = given.length > 2 && new Set(given.map((s) => s.backdrop)).size === 1, others = ["desk", "lilac", "workspace", "clay"].filter((p) => p !== given[0].backdrop);
  const slides = dull ? given.map((s, i) => (i && i < given.length - 1 ? { ...s, backdrop: others[(i - 1) % others.length] } : s)) : given;
  const beats = slides.map((s) => ({ act: s.act, spokenLine: `${s.headline || ""} ${s.body || ""}` }));
  return addEmoji(beats, recent, { most: Math.max(1, Math.floor(slides.length / 2)), y: 52 }).map((b, i) => (b.act ? { ...slides[i], act: b.act } : slides[i]));
}

/** What has to be fetched before drawing: objects outside the library, and emoji. The objects are the slides' own, so a corrected name reaches the drawing. */
export function slideObjects(slides) {
  const all = slides.flatMap((s) => (Array.isArray(s.act?.items) ? s.act.items : []));
  return { items: all.filter((x) => x?.kind === "object" && x.object), emojis: all.filter((x) => x?.kind === "emoji" && x.emoji).map((x) => x.emoji) };
}

/** The headline in the reels' lettering, the supporting line on a strip of paper under it, then the arranged pieces and the host. */
export function buildSlides({ slides, art, headSrc, outfit = "", clothesSrc = null, objects = {}, stickerSrc = () => "" }) {
  let before = null;
  const html = slides.map((raw, i) => {
    const s = cleanSlide(raw, i, before); before = s;
    const hot = String(s.highlightWord || "").toLowerCase().split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]+/gu, "")).filter(Boolean);
    // The poster carries the headline, so the supporting line goes on it too, under the headline.
    const poster = !s.act.captions && s.act.items.find((x) => x.kind === "poster"), own = poster || s.act.items.some((x) => x.kind === "poster" && plain(x.text.join(" ")).includes(plain(s.body))) ? "" : s.body; // never the same sentence twice
    const size = own ? fitBox([own], "strip", 880, 150, 46, 1.2, 30) : 0, rows = own ? Math.ceil(own.length / Math.floor(880 / (size * 0.68))) : 0;
    const zone = { x: 40, y: TOP, w: 1000, h: (s.act.captions ? HEAD : 0) + (rows ? rows * size * 1.2 + 60 : 0) };
    const act = { ...s.act, captions: zone.h > 0, host: { ...s.act.host, wide: ["shrug", "cheer"].includes(s.pose) },
      items: s.act.items.map((x) => (x !== poster ? x : { ...x, w: i ? x.w : Math.max(80, x.w), x: i ? x.x : 50, y: i ? x.y : 28, text: s.body && !plain(x.text.join(" ")).includes(plain(s.body)) ? [...x.text, s.body] : x.text })) };
    const { host, pieces } = settleAct(act, objects, { ...FRAME, words: zone });
    const words = s.act.captions && s.headline ? pagesHtml(wordPages([{ text: s.headline }], hot, { height: HEAD - 20, loud: i === 0 }), i) : "";
    const drawn = pieces.filter(({ item }) => item.kind !== "emoji" || stickerSrc(item.emoji)).map((p, k) => (p.item.kind === "pages" ? pagesAround(`ac-${i}-${k}`, FRAME) : placed(p, `ac-${i}-${k}`, { art, objects, stickerSrc }, FRAME))).join("");
    const me = host ? `<div class="host" style="left:${Math.round(host.left)}px;top:${Math.round(host.top)}px;width:${host.w}px">${act.host.size === "small" ? `<i class="floor"></i>` : ""}${miniMeSvg({ id: `mm${i}`, pose: s.pose, face: s.face, headSrc, flip: act.host.side === "right", outfit, clothesSrc })}</div>` : "";
    return `      <div id="slide-${i}" class="clip slide-frame places ink-${PLACES[s.backdrop].ink || "dark"}" data-start="${i}" data-duration="1.0" data-track-index="0">
        <img class="place" src="${art(placeFile(s.backdrop))}" alt="" />${drawn}${me}
        <div class="sl-words" style="top:${zone.y}px;height:${Math.round(zone.h)}px">${words}${own ? `<p class="sl-body" style="font-size:${size}px">${esc(own)}</p>` : ""}</div>
        ${slides.length > 1 ? `<span class="sl-num">${i + 1}/${slides.length}</span>` : ""}
      </div>`;
  }).join("\n");
  return { html, css: `${FONT_FACES}${PLACES_CSS}${ACT_CSS}
      .slide-frame .place { position: absolute; inset: 0; width: 1080px; height: 1350px; object-fit: cover; }
      .slide-frame .rpage, .slide-frame .rl { opacity: 1; } .slide-frame .rpage { position: static; }
      .sl-words { position: absolute; left: 40px; width: 1000px; z-index: 7; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; }
      .sl-body { max-width: 940px; margin: 0; padding: 14px 30px; background: #fffdf8; color: #1d1a17; font-family: "Montserrat", sans-serif; font-weight: 800; line-height: 1.2; text-align: center; box-shadow: 0 10px 18px rgba(30,20,10,.28); transform: rotate(-.6deg); }
      .sl-num { position: absolute; right: 34px; top: 26px; z-index: 8; padding: 6px 16px; background: #fffdf8; color: #1d1a17; font: 800 26px "Montserrat", sans-serif; box-shadow: 0 4px 8px rgba(30,20,10,.25); }` };
}

/** One slide in the plan. */
export const SLIDE_SHAPE = `{
      "headline": "Bold headline (3-7 words)",
      "highlightWord": "1-2 words of the headline",
      "body": "Short supporting line (max 16 words)",
      "backdrop": "corkboard", "pose": "point", "face": "excited",
      "act": { "captions": "show", "host": { "size": "small", "side": "right" }, "items": [ { "kind": "object", "object": "monitor", "text": ["..."], "x": 40, "y": 68, "w": 60, "tilt": -2 } ] }
    }`;

/** For whoever arranges the slides. The same ideas as ACT_RULES, for a still 4:5 page. */
export const SLIDE_RULES = `THE LOOK is a hand-made paper collage, the same as the owner's paper-cut reels: a cutout of the creator (his real face) with photographed places and real objects. Slides stand still. First decide the carousel's one running idea and its callback: something slide 1 shows that comes back changed on the last slide. Then ARRANGE EVERY SLIDE BY HAND.
- "backdrop": one of ${PLACE_IDS.join(", ")} (lilac, clay and olive are plain coloured paper). Bright and simple; two slides may share one when the story stays there, but use at least 3 different ones, 1 or 2 of them real rooms.
- "pose": wave | point | shrug | cheer | hips. "face": excited | laugh | shocked | confused | eyeroll. Change both from slide to slide.
- "act": the frame is 1080 x 1350. x and y are the CENTRE of a piece and w its width, in percent of the frame. "host": size big | normal | small | off, side left | center | right; the host stands on the bottom edge. Heads: big y 50 to 85, normal y 51 to 78, small y 54 to 72; left x 27, center x 50, right x 73. Never put a piece on the face.
- The headline and the supporting line are set for you between y 6 and y 40: keep that band empty and never repeat them in a piece. Only when a poster shows the headline's own words, use "captions": "off".
- "items", at most 4 a slide. Kinds: object ("object": ${OBJECT_IDS.join(", ")}, or any plain, photographable thing; monitor and typewriter can carry "text" of up to 3 short lines, magnifier 1 or 2 very short ones), poster ("text" up to 6 lines, "big" the one line shown huge, "ring": true circles it), stamp ("text", "colour" green | red), label ("text", "colour" yellow | white | red), bubble ("text"), pages (papers flying around the host), emoji ("emoji", big, w 18 to 24: on about half the slides, one a slide, each a different one that shows a word of that slide, beside the host or the main thing, never on slide 1).
- ONE main thing per slide, big and clear, with empty space around it. Things act out the line: a label sticks to the screen, the stamp overrules the poster. Labels, stamps and posters use the very words of that slide, never other names for the same thing. A list or a template people should save goes on a poster, large enough to read on a phone.
- Slide 1: the host on a calm background and one poster that carries the headline itself, with the key words "big" and ringed, and captions off: the supporting line is printed on it for you. Host normal. Nothing else.
- The callback is the poster of slide 1 shown again with a stamp across it, or the same object, now changed.
- The last slide keeps every ask in the approved words (comment a word, save, share); the word to comment is the biggest thing on it.
- ${REF_RULES}`;
