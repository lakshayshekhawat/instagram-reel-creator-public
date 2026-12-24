// The cutout's real clothes: cut from the owner's own photos into a body and jointed arms, like a paper puppet.
// The pictures are private (storage/ is not in git). If an outfit's pictures are missing, the drawn clothes are used for the whole reel.
import fs from "node:fs";
import path from "node:path";

// s = shoulder on the 600x1180 body; upper / fore = arm lengths. Arm pictures are 200x300, with the joint at (100, 70), and hang straight down.
export const PHOTO_OUTFITS = {
  yellow: { label: "Yellow shirt", s: [214, 527], upper: 112, fore: 131 },
  tan: { label: "Tan shirt", s: [209.5, 530], upper: 114, fore: 121 },
  charcoal: { label: "Charcoal denim shirt", s: [205, 536], upper: 119, fore: 135 },
  white: { label: "White striped shirt", s: [204, 525], upper: 124, fore: 125 },
  peach: { bare: true, label: "Peach striped shirt", s: [212, 522.5], upper: 113, fore: 90 },
  floral: { bare: true, label: "Floral shirt", s: [203, 531], upper: 125, fore: 140 },
  gym: { bare: true, label: "Gym t-shirt and shorts", s: [210, 514], upper: 116, fore: 90 },
};
export const PHOTO_PARTS = ["body", "upper", "fore"];
// The owner's real open palm and pointing finger, shared by every outfit: 240x320 pictures at 2 px per unit, wrist at (120, 40), fingers down.
export const PHOTO_HANDS = ["hand-open", "hand-point"];
const HAND_SIZE = 0.86;
export const hasPhotoOutfit = (dir, name) => Boolean(PHOTO_OUTFITS[name]) && PHOTO_PARTS.every((p) => fs.existsSync(path.join(dir, `${name}-${p}.png`)));

const GYM = /\b(gym|workouts?|exercises?|protein|calories|squats?|deadlifts?|bench press|cardio|weight loss|fat loss|muscles?|dumbbells?|treadmill)\b/i;
/** Gym posts wear the gym clothes. Other posts take one of the look's outfits, always the same one for the same post. */
export function pickPhotoOutfit({ dir, choices = [], seed = "", text = "" }) {
  if (GYM.test(text) && hasPhotoOutfit(dir, "gym")) return "gym";
  const have = choices.filter((n) => hasPhotoOutfit(dir, n));
  if (!have.length) return "";
  let n = 0;
  for (const c of String(seed)) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return have[n % have.length];
}

// Where each hand goes (left hand first), and its shape. "hand" is the real hand in the photo.
const REST = [[192, 716], "hand"];
const REACH = {
  wave: { l: REST, r: [[520, 392], "open"] },
  point: { l: REST, r: [[545, 452], "point"] },
  shrug: { l: [[62, 566], "open"], r: [[538, 566], "open"] },
  cheer: { l: [[62, 372], "open"], r: [[538, 372], "open"] },
  think: { l: [[252, 508], "hand"], r: [[408, 716], "hand"], front: "l" },
  hips: { l: REST, r: [[408, 716], "hand"] },
  laptop: { l: [[196, 742], "hand"], r: [[404, 742], "hand"], laptop: true },
};

const turn = (dx, dy) => (Math.atan2(-dx, dy) * 180) / Math.PI;
const n1 = (v) => Number(v.toFixed(1));

/** Both arms are solved as left arms; the right one is the mirror image. Of the two ways to bend, take the lower, outer elbow. */
function bend(o, [tx, ty]) {
  const [sx, sy] = o.s, a = o.upper, b = o.fore, dx = tx - sx, dy = ty - sy, far = Math.hypot(dx, dy) || 1;
  const d = Math.min((a + b) * 0.985, Math.max(Math.abs(a - b) + 12, far)), ux = dx / far, uy = dy / far;
  const along = (a * a - b * b + d * d) / (2 * d), off = Math.sqrt(Math.max(0, a * a - along * along));
  const [ex, ey] = [1, -1].map((k) => [ux * along - uy * off * k, uy * along + ux * off * k]).sort((p, q) => q[1] * 1.5 - q[0] - (p[1] * 1.5 - p[0]))[0];
  return { ex: sx + ex, ey: sy + ey, up: turn(ex, ey), down: turn(ux * d - ex, uy * d - ey) };
}

/** A soft, shaded hand, drawn only when the real hand pictures are missing. It hangs from the wrist, fingers down. */
function softHand(id, type) {
  const finger = (d, w) => `<path d="${d}" stroke="#8d5638" stroke-width="${w + 3}"/><path d="${d}" stroke="url(#${id}-skin)" stroke-width="${w}"/><path d="${d}" stroke="#e9b592" stroke-width="${w * 0.32}" opacity=".45" transform="translate(-2 0)"/>`;
  const palm = `<path d="M-16 -10C-18 6 -25 14 -24 30C-23 46 -12 52 2 52C17 52 24 44 24 30C24 14 18 6 16 -10Z" fill="url(#${id}-skin)" stroke="#8d5638" stroke-width="1.6"/>`;
  const shape = type === "open"
    ? finger("M-17 44L-27 82", 12) + finger("M-6 48L-9 94", 12.5) + finger("M6 48L10 92", 12.5) + finger("M17 42L27 76", 11.5) + finger("M-19 22L-43 40", 13) + palm + `<path d="M-15 24C-6 34 -4 42 -4 48M17 26C8 28 -4 28 -12 20" stroke="#8d5638" stroke-width="2" opacity=".5"/>`
    : finger("M-10 40L-12 98", 13) + palm + finger("M3 34L4 52", 14) + finger("M15 32L16 48", 13) + finger("M-18 20L4 34", 13);
  return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${shape}</g>`;
}

function arm(id, o, src, side, [target, type]) {
  const left = side === "l", at = bend(o, left ? target : [600 - target[0], target[1]]), real = type === "hand";
  const photo = real ? "" : src(`hand-${type}`);
  const shape = photo ? `<image href="${photo}" x="-60" y="-20" width="120" height="160" transform="scale(${HAND_SIZE})"/>` : softHand(id, type);
  const pic = (part, x, y, rot, clip = "") => {
    const picture = `<image href="${src(part)}" x="-100" y="-70" width="200" height="300"${clip}/>`;
    const palm = part === "fore" && !real ? `<g transform="translate(0 ${o.fore - 6})">${shape}</g>` : "";
    // A real hand comes out of the sleeve; on a bare arm it goes on top, so its soft wrist edge hides the join.
    return `<g transform="translate(${n1(x)} ${n1(y)}) rotate(${n1(rot)})">${photo && !o.bare ? palm + picture : picture + palm}</g>`;
  };
  const fore = pic("fore", at.ex, at.ey, at.down, real ? "" : ` clip-path="url(#${id}-wrist)"`);
  // The outer group is what the movement turns, so the mirroring sits inside it.
  return `<g class="mm-arm mm-arm-${side}"><g${left ? "" : ' transform="translate(600 0) scale(-1 1)"'}>${fore}${pic("upper", ...o.s, at.up)}</g></g>`;
}

const LAPTOP = (id) => `<g class="mm-laptop"><path d="M190 612Q190 600 202 600H398Q410 600 410 612L416 742H184Z" fill="url(#${id}-metal)" stroke="#7f8791" stroke-width="2"/><circle cx="300" cy="672" r="13" fill="#f3f5f7" opacity=".9"/><path d="M172 742H428L424 754Q422 758 416 758H184Q178 758 176 754Z" fill="#a4abb4" stroke="#7f8791" stroke-width="2"/></g>`;

export const photoDefs = (id, name) => `<linearGradient id="${id}-skin" gradientUnits="userSpaceOnUse" x1="-24" y1="0" x2="26" y2="60"><stop offset="0" stop-color="#d59a74"/><stop offset="1" stop-color="#b0714d"/></linearGradient>
    <linearGradient id="${id}-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e3e7eb"/><stop offset="1" stop-color="#b2b9c1"/></linearGradient>
    <clipPath id="${id}-wrist"><rect x="-100" y="-70" width="200" height="${70 + PHOTO_OUTFITS[name].fore}"/></clipPath>`;

/** The body and arms in real clothes. The head goes on top, or behind the hand that touches the chin. */
export function photoFigure({ id, name, pose, flip, src, head }) {
  const o = PHOTO_OUTFITS[name], p = REACH[pose] || REACH.wave, across = ([[x, y], type]) => [[600 - x, y], type];
  const l = arm(id, o, src, "l", flip ? across(p.r) : p.l), r = arm(id, o, src, "r", flip ? across(p.l) : p.r);
  const front = p.front ? (flip ? "r" : "l") : "";
  const body = `<image href="${src("body")}" x="0" y="0" width="600" height="1180"/>${p.laptop ? LAPTOP(id) : ""}`;
  return body + (front === "l" ? r + head + l : front === "r" ? l + head + r : l + r + head);
}
