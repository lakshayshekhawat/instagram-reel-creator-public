// The owner as a paper cutout: a real photo head on a drawn body. Poses and faces are fixed sets, so a plan can only ask for what exists.
import { clothesDefs, legsSit, legsStand, outfitOf, sleeve, torso } from "./mini-me-clothes.mjs";
import { photoDefs, photoFigure, PHOTO_OUTFITS } from "./mini-me-photo.mjs";

const INK = "#20232b", SKIN = "#bd7f5a", SKIN2 = "#a66a48";
const W = 600, H = 1180;

export const MINI_POSES = ["wave", "point", "shrug", "cheer", "think", "hips", "laptop"];
// What a plan can ask for. "look" turns to the prop beside the character.
export const MINI_FACES = ["excited", "laugh", "shocked", "confused", "eyeroll", "look"];
// Head pictures (all real photos): size on the body, and where the middle of the chin sits.
const HEADS = {
  excited: { w: 274, h: 435, chin: 0.54 },
  shocked: { w: 284, h: 444, chin: 0.56 },
  open: { w: 297, h: 465, chin: 0.55 },
  laugh: { w: 302, h: 454, chin: 0.56 },
  right: { w: 367, h: 415, chin: 0.47 },
  left: { w: 373, h: 422, chin: 0.53 },
  eyeroll: { w: 328, h: 466, chin: 0.53 },
  confused: { w: 314, h: 461, chin: 0.44 },
};
export const HEAD_FILES = Object.keys(HEADS);
// The first set of photos had other names; saved plans still use them.
const OLD_FACES = { smile: "excited", grin: "confused", done: "eyeroll" };
// These can talk: the photo with an open mouth takes turns with them. The others would look odd.
const TALKS = new Set(["excited", "laugh", "shocked"]);
export const cleanFace = (face) => (MINI_FACES.find((f) => String(face || "").toLowerCase().startsWith(f)) || OLD_FACES[face] || "excited");
export const canTalk = (face) => TALKS.has(cleanFace(face));

const line = (d, w, color) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const inked = (d, w, color) => line(d, w + 11, INK) + line(d, w, color);

function hand(x, y, rot, type) {
  const finger = (d, w = 13) => inked(d, w, SKIN);
  const fist = `<rect x="-25" y="-46" width="50" height="50" rx="19" fill="${SKIN}" stroke="${INK}" stroke-width="6"/><path d="M-10 -44v17M3 -45v17M14 -42v15" stroke="${SKIN2}" stroke-width="4" stroke-linecap="round"/>`;
  const shapes = {
    open: finger("M-17 -34L-29 -72") + finger("M-6 -38L-9 -84") + finger("M7 -38L12 -82") + finger("M18 -32L31 -67") + finger("M-19 -14L-45 -34", 14) + `<rect x="-24" y="-44" width="48" height="50" rx="18" fill="${SKIN}" stroke="${INK}" stroke-width="6"/><rect x="-20" y="-41" width="40" height="22" rx="8" fill="${SKIN}"/>`,
    point: finger("M-10 -38L-10 -96", 15) + fist + finger("M22 -20L2 -30", 12),
    thumb: finger("M-8 -36L-14 -80", 17) + fist,
    fist,
  };
  return `<g transform="translate(${x} ${y}) rotate(${rot})">${shapes[type]}</g>`;
}

/** The sleeve runs from the shoulder past the elbow, as far as this outfit's sleeve goes; the rest of the arm is bare. */
function arm(side, [ex, ey], [wx, wy], rot, type, cloth) {
  const sx = side === "l" ? 196 : 404, sy = 512;
  const at = (k) => `${ex + (wx - ex) * k} ${ey + (wy - ey) * k}`;
  const path = `M${sx} ${sy}L${ex} ${ey}L${at(cloth.reach)}`;
  const flat = (d, w, color) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}"/>`;
  const band = (from, to, w, color) => flat(`M${at(from - 0.03)}L${at(to + 0.03)}`, w + 11, INK) + flat(`M${at(from)}L${at(to)}`, w, color);
  // A fold on the inside of the elbow, and a soft shadow along the lower edge of the sleeve.
  const len = Math.hypot(ex - sx, ey - sy) || 1, nx = (-(ey - sy) / len) * 17, ny = ((ex - sx) / len) * 17, d = ny > 0 ? 1 : -1;
  const shadow = `M${sx + nx * d} ${sy + ny * d}L${ex + nx * d} ${ey + ny * d}`;
  return `<g class="mm-arm mm-arm-${side}">
    ${inked(`M${ex} ${ey}L${wx} ${wy}`, 38, SKIN)}${cloth.watch && side === "l" ? band(0.68, 0.8, 42, "#2a2f3a") + flat(`M${at(0.7)}L${at(0.78)}`, 20, "#8fd3c7") : ""}${hand(wx, wy, rot, type)}
    ${line(path, 77, INK)}${line(path, 65, cloth.paint)}<g opacity=".38">${line(shadow, 24, cloth.shade)}</g>
    ${line(`M${ex - 12} ${ey - 8}L${ex + 8} ${ey + 4}M${ex - 6} ${ey + 12}L${ex + 12} ${ey + 16}`, 4.5, cloth.shade)}
    ${band(cloth.reach - 0.02, cloth.reach + 0.16, 62, cloth.cuff)}
  </g>`;
}

const POSES = {
  wave: { l: [[104, 632], [196, 700], 100, "fist"], r: [[498, 560], [540, 420], 12, "open"] },
  point: { l: [[104, 632], [196, 700], 100, "fist"], r: [[496, 590], [566, 470], 38, "point"] },
  shrug: { l: [[106, 640], [36, 552], -48, "open"], r: [[494, 640], [564, 552], 48, "open"] },
  cheer: { l: [[98, 486], [56, 338], -14, "open"], r: [[502, 486], [544, 338], 14, "open"] },
  think: { l: [[96, 640], [214, 462], 28, "fist"], r: [[492, 650], [330, 690], -84, "fist"], front: "l" },
  hips: { l: [[104, 632], [196, 700], 100, "fist"], r: [[496, 632], [404, 700], -100, "fist"] },
  laptop: { l: [[122, 660], [226, 790], 128, "fist"], r: [[478, 660], [374, 790], -128, "fist"], sit: true },
};

/** Swaps the arms so the character points at whatever is on its other side. The face is never mirrored. */
const mirrored = (p) => {
  const m = ([[ex, ey], [wx, wy], rot, type]) => [[W - ex, ey], [W - wx, wy], -rot, type];
  return { ...p, l: m(p.r), r: m(p.l), front: p.front === "l" ? "r" : p.front };
};

const LAPTOP = `<g class="mm-laptop"><path d="M168 718H432L446 888H154Z" fill="#cfd5dd" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><circle cx="300" cy="802" r="17" fill="#f4f6f8" stroke="#8d96a3" stroke-width="4"/><rect x="128" y="884" width="344" height="22" rx="10" fill="#aeb7c2" stroke="${INK}" stroke-width="6"/></g>`;

export function miniMeSvg({ id, pose = "wave", face = "excited", headSrc, flip = false, outfit = "", clothesSrc = null, extra: over = "", moreFaces = [] }) {
  const real = clothesSrc && PHOTO_OUTFITS[outfit];
  const o = outfitOf(outfit), cloth = sleeve(id, o);
  const p = flip ? mirrored(POSES[pose] || POSES.wave) : POSES[pose] || POSES.wave;
  const chosen = cleanFace(face);
  const shown = chosen === "look" ? (flip ? "left" : "right") : chosen;
  const picture = (name, extra = "") => {
    const h = HEADS[name];
    return `<image${extra} href="${headSrc(name)}" x="${300 - h.w * h.chin}" y="${Math.max(22, 462 - h.h)}" width="${h.w}" height="${h.h}"/>`;
  };
  const arms = { l: arm("l", ...p.l, cloth), r: arm("r", ...p.r, cloth) };
  const head = `<g class="mm-head">${picture(shown, ' class="mm-shut"')}${TALKS.has(chosen) ? picture("open", ' class="mm-open" opacity="0"') : ""}${moreFaces.map((f) => picture(cleanFace(f), ` class="mm-more mm-${cleanFace(f)}" opacity="0"`)).join("")}${over}</g>`;
  return `<svg class="mini-me" id="${id}" viewBox="-60 -30 ${W + 120} ${H + 30}" data-pose="${pose}"${flip ? ' data-flip="1"' : ""}>
  <defs>
    ${real ? photoDefs(id, outfit) : clothesDefs(id, o)}
    <filter id="${id}-cut" x="-15%" y="-10%" width="130%" height="120%"><feMorphology in="SourceAlpha" operator="dilate" radius="9" result="fat"/><feFlood flood-color="#fffdf8"/><feComposite in2="fat" operator="in" result="edge"/><feGaussianBlur in="fat" stdDeviation="7"/><feOffset dy="12" result="s"/><feComponentTransfer in="s" result="shadow"><feFuncR type="linear" slope="0"/><feFuncG type="linear" slope="0"/><feFuncB type="linear" slope="0"/><feFuncA type="linear" slope=".28"/></feComponentTransfer><feMerge><feMergeNode in="shadow"/><feMergeNode in="edge"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <g filter="url(#${id}-cut)"><g class="mm-body">
    ${real ? photoFigure({ id, name: outfit, pose, flip, src: clothesSrc, head }) : `    ${p.sit ? legsSit(id, o) : legsStand(id, o)}
    <path d="M262 440H338V500H262Z" fill="${SKIN2}" stroke="${INK}" stroke-width="6"/>
    ${torso(id, o)}
    ${p.sit ? LAPTOP : ""}
    ${p.front === "l" ? arms.r + head + arms.l : p.front === "r" ? arms.l + head + arms.r : arms.l + arms.r + head}`}
  </g></g></svg>`;
}

/** Only the head, big, for the stop-motion look. */
export function miniHeadSvg({ id, face = "excited", headSrc }) {
  const chosen = cleanFace(face), shown = chosen === "look" ? "right" : chosen;
  const picture = (name, extra) => { const h = HEADS[name]; return `<image ${extra} href="${headSrc(name)}" x="${-h.w * h.chin}" y="${-h.h}" width="${h.w}" height="${h.h}"/>`; };
  return `<svg class="mini-head" id="${id}" viewBox="-200 -480 400 490"><filter id="${id}-drop" x="-20%" y="-10%" width="140%" height="125%"><feDropShadow dx="0" dy="9" stdDeviation="6" flood-opacity=".25"/></filter><g class="mm-head" filter="url(#${id}-drop)">${picture(shown, 'class="mm-shut"')}${TALKS.has(chosen) ? picture("open", 'class="mm-open" opacity="0"') : ""}</g></svg>`;
}

/** Tilts left and right in hard steps, about three a second, with the mouth snapping open and shut while talking. */
export function miniHeadMotion({ id, start, speechStart, speechEnd, end, talks = false }) {
  const out = [], tilt = [-7, 0, 7, 0], t = (n) => Number(n.toFixed(3));
  for (let i = 0, at = start; at < end; i++, at += 0.3) out.push(`tl.set("#${id} .mm-head", { rotation: ${tilt[i % 4]}, svgOrigin: "0 -200" }, ${t(at)});`);
  if (talks) for (let i = 0, at = speechStart; at < speechEnd + 0.2; i++, at += 0.17) {
    const open = i % 2 === 0 && at < speechEnd ? 1 : 0;
    out.push(`tl.set("#${id} .mm-open", { opacity: ${open} }, ${t(at)});`, `tl.set("#${id} .mm-shut", { opacity: ${1 - open} }, ${t(at)});`);
  }
  return out;
}

/** Movement for one beat: lands with a bounce, nods while talking, and keeps one hand alive. */
export function miniMeMotion({ id, pose, start, speechStart, speechEnd, end, words = 8, flip = false, talks = false, seated = false }) {
  const t = (n) => Number(n.toFixed(3));
  // Seated: the vehicle brings him in and carries him off.
  const out = seated ? [] : [
    `tl.from("#${id}", { y: 620, rotation: -7, duration: 0.42, ease: "back.out(1.5)" }, ${t(start + 0.05)});`,
  ];
  const talk = Math.max(0.4, speechEnd - speechStart);
  const nods = Math.max(2, Math.min(24, Math.round(words * 0.9)));
  const step = talk / nods;
  for (let i = 0; i < nods; i++) {
    const at = speechStart + i * step, dir = i % 2 ? 1 : -1, big = i % 4 === 0 ? 1.5 : 1;
    out.push(`tl.to("#${id} .mm-head", { rotation: ${t(dir * 3 * big)}, y: ${t(-9 * big)}, svgOrigin: "300 455", duration: ${t(step * 0.45)}, ease: "power2.out" }, ${t(at)});`);
    if (talks) {
      out.push(`tl.set("#${id} .mm-open", { opacity: 1 }, ${t(at + step * 0.12)});`, `tl.set("#${id} .mm-shut", { opacity: 0 }, ${t(at + step * 0.12)});`);
      out.push(`tl.set("#${id} .mm-shut", { opacity: 1 }, ${t(at + step * 0.58)});`, `tl.set("#${id} .mm-open", { opacity: 0 }, ${t(at + step * 0.58)});`);
    }
    out.push(`tl.to("#${id} .mm-head", { y: 0, svgOrigin: "300 455", duration: ${t(step * 0.5)}, ease: "power1.in" }, ${t(at + step * 0.47)});`);
  }
  const span = Math.max(0.5, end - start - 0.4);
  const swing = { wave: ["r", 13, 0.22], cheer: ["both", 9, 0.2], point: ["r", 5, 0.32], shrug: ["both", 6, 0.4], laptop: ["both", 2.5, 0.12] }[pose];
  if (swing) {
    const n = Math.max(1, Math.floor(span / swing[2]) - 1);
    for (const side of swing[0] === "both" ? ["l", "r"] : [flip ? "l" : "r"]) {
      out.push(`tl.to("#${id} .mm-arm-${side}", { rotation: ${side === "l" ? -swing[1] : swing[1]}, svgOrigin: "${side === "l" ? 196 : 404} 512", duration: ${swing[2]}, repeat: ${n}, yoyo: true, ease: "sine.inOut" }, ${t(start + 0.4)});`);
    }
  }
  if (!seated) out.push(`tl.to("#${id} .mm-body", { rotation: 1.6, svgOrigin: "300 1120", duration: 0.55, repeat: ${Math.max(1, Math.floor(span / 0.55) - 1)}, yoyo: true, ease: "sine.inOut" }, ${t(start + 0.4)});`);
  return out;
}
