// The desk-toy bobblehead of the person in the uploaded photos: their real head, unchanged, on a small drawn body with a spring neck.
const INK = "#20232b", W = 320, H = 600, NECK = 372;
const n3 = (x) => Math.round(x * 1000) / 1000;

/** The best head among a project's cutouts, or null when no photo shows a clear, uncovered face. */
export function pickHead(cutouts) {
  const heads = [...cutouts.values()].filter((c) => c.head?.score > 0 && c.headFile);
  return heads.sort((a, b) => b.head.score - a.head.score)[0] || null;
}

export function bobbleHtml({ src, width, height, skin }) {
  const tone = /^#[0-9a-f]{6}$/i.test(skin || "") ? skin : "#b98468";
  const scale = Math.min(300 / width, 350 / height), w = Math.round(width * scale), h = Math.round(height * scale);
  const ink = `stroke="${INK}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"`;
  const arm = (d) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="37" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#3b3f4a" stroke-width="24" stroke-linecap="round"/>`;
  return `<div id="bobble">
      <svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <ellipse cx="160" cy="568" rx="118" ry="24" fill="#8b5e3c" ${ink}/><ellipse cx="160" cy="556" rx="118" ry="24" fill="#b98050" ${ink}/>
        <path d="M128 482L124 540M192 482L196 540" stroke="${INK}" stroke-width="47" stroke-linecap="round"/><path d="M128 482L124 540M192 482L196 540" stroke="#e9dfcc" stroke-width="33" stroke-linecap="round"/>
        <path d="M98 556q0-20 26-20t24 20zM172 556q0-20 24-20t26 20z" fill="#fffdf8" ${ink}/>
        <path d="M112 412Q160 392 208 412L214 496H106Z" fill="#3b3f4a" ${ink}/>
        ${arm("M114 426Q84 456 104 484")}${arm("M206 426Q236 456 216 484")}
        <circle cx="108" cy="487" r="15" fill="${tone}" ${ink}/><circle cx="212" cy="487" r="15" fill="${tone}" ${ink}/>
        <path id="bobble-spring" d="M142 402h36l-36-13h36l-36-13h36l-36-13h36l-36-13h36" fill="none" stroke="#7d838f" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>
      </svg>
      <img id="bobble-head" src="${src}" alt="" style="left:${Math.round((W - w) / 2)}px;top:${NECK - h}px;width:${w}px;height:${h}px" />
    </div>`;
}

export const BOBBLE_CSS = `
      #bobble { position: absolute; left: 24px; bottom: 90px; width: ${W}px; height: ${H}px; z-index: 900; filter: drop-shadow(0 14px 12px rgba(0,0,0,.26)); }
      #bobble { transform-origin: 50% 100%; } #bobble svg, #bobble-head { position: absolute; } #bobble svg { inset: 0; }
      #bobble-head { transform-origin: 50% 100%; } #bobble-spring { transform-origin: 160px 404px; }`;

/** Runs in the page before anything moves: an object too tall for the space above the bobblehead is made smaller. */
export const PROP_ROOM = 490;
export const FIT_PROPS = `document.querySelectorAll(".prw .pr").forEach((el) => { const h = el.getBoundingClientRect().height; if (h > ${PROP_ROOM}) el.style.zoom = (${PROP_ROOM} / h).toFixed(3); });`;

/** hold: it reacts to each phrase with three quick nods, then stays still. */
/** It drops in once, then its head wobbles to the end and nods harder at the start of every scene. */
export function bobbleMotion({ start, end, scenes, hold = false }) {
  const from = start + 0.35, out = [`tl.from("#bobble", { y: 900, duration: 0.5, ease: "back.out(1.4)" }, ${n3(from)});`];
  const marks = [from + 0.5, ...scenes.filter((s) => s > from + 1.1), end];
  for (let i = 0; i < marks.length - 1; i++) {
    const at = marks[i], len = marks[i + 1] - at;
    if (len < 0.5) continue;
    // Big swings that settle: each one is smaller than the last, then small ones until the next scene.
    const swings = hold ? [10, -6, 0].slice(0, Math.floor(len / 0.24)) : Array.from({ length: Math.floor(len / 0.24) }, (_, k) => (k % 2 ? -1 : 1) * Math.max(2.5, 11 * 0.8 ** k));
    swings.forEach((deg, k) => out.push(`tl.to("#bobble-head", { rotation: ${n3(deg)}, y: ${k % 2 ? 5 : -3}, duration: 0.23, ease: "sine.inOut" }, ${n3(at + k * 0.24)});`,
      `tl.to("#bobble-spring", { skewX: ${n3(-deg * 0.7)}, duration: 0.23, ease: "sine.inOut" }, ${n3(at + k * 0.24)});`));
  }
  return out;
}

/* ---------- jumping about with the words (Real places) ---------- */

const FW = 1080, FH = 1920, OUT = 0.12, IN = 0.26, REST = 0.95; // it stays at least this long, so it can be seen
/** Its corner is kept free in every scene: bottom left, or bottom right when the person stands on the left. */
export const homeBox = (home) => ({ x: home === "right" ? FW - 334 : 24, y: 1230, w: 310, h: 600 });

const upright = (name, cx, feet, s, from = "up") => ({ name, side: cx < 440 ? "left" : cx > 640 ? "right" : "mid", kind: from === "pop" ? "pop" : "stand", x: cx - 184, y: feet - 1830, s, r: 0, from: "up", box: { x: cx - 150 * s, y: feet - 590 * s, w: 300 * s, h: Math.min(590 * s, FH - feet + 590 * s) } });
// Leaning in from the edge, so only the head and shoulders show.
const peek = (side, cy) => { const right = side === "right", s = 0.95; return { name: `${side}-${cy}`, side, kind: "peek", x: (right ? 1190 : -110) - 184, y: cy + 190 - 1830, s, r: right ? -58 : 58, from: side, box: { x: right ? 690 : 0, y: cy - 205, w: 390, h: 400 } }; };
const HOMES = { left: upright("home-left", 184, 1830, 1), right: upright("home-right", 896, 1830, 1) };
const SPOTS = [HOMES.left, HOMES.right, peek("right", 780), peek("left", 780), peek("right", 1080), peek("left", 1080), peek("right", 1380), peek("left", 1380),
  upright("pop-mid", 540, 2130, 1.2, "pop"), upright("pop-left", 230, 2130, 1.2, "pop"), upright("pop-right", 850, 2130, 1.2, "pop"), upright("mid", 540, 1830, 0.9)];
const cover = (a, b) => { const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return x > 0 && y > 0 ? (x * y) / Math.min(a.w * a.h, b.w * b.h) : 0; };

/** Where it is, and from when. scenes: { start, end, phrases: [start], home, busy: [boxes], free } ; free: false = only its own corner is surely empty. */
export function bobbleSpots(scenes) {
  const stops = [], used = {};
  scenes.forEach((s, i) => {
    const home = HOMES[s.home] || HOMES.left;
    const open = i && s.free !== false ? SPOTS.filter((p) => p === home || s.busy.every((b) => cover(p.box, b) < 0.04)) : [home]; // the reel opens calmly
    const times = [i ? s.start + 0.03 : s.start + 0.35, ...s.phrases];
    for (const at of times) {
      const last = stops.at(-1);
      if (last && at !== times[0] && at - last.at < REST || at > s.end - 0.6 && at !== times[0]) continue;
      const cost = (p) => (p === last?.spot ? 50 : 0) + (p.side === last?.spot.side ? 3 : 0) + (p.kind === last?.spot.kind ? 4 : 0) + (used[p.name] || 0) * 2 + (used[p.kind] || 0) * 0.5;
      const spot = open.reduce((best, p) => (cost(p) < cost(best) ? p : best));
      used[spot.name] = (used[spot.name] || 0) + 1; used[spot.kind] = (used[spot.kind] || 0) + 1;
      stops.push({ at: n3(at), spot });
    }
  });
  return stops;
}

const OFF = { up: { x: 0, y: 760 }, left: { x: -520, y: 60 }, right: { x: 520, y: 60 } };
/** It ducks out just before the word and pops up somewhere else on it. With nowhere else to go, it hops where it stands. */
export function bobbleTrip(scenes) {
  if (!scenes.length) return [];
  const stops = bobbleSpots(scenes), out = [];
  stops.forEach(({ at, spot }, k) => {
    const before = stops[k - 1]?.spot, to = `x: ${n3(spot.x)}, y: ${n3(spot.y)}, scale: ${spot.s}, rotation: ${spot.r}`;
    if (before === spot) {
      out.push(`tl.to("#bobble", { y: ${n3(spot.y - 170)}, rotation: ${spot.r + (k % 2 ? 9 : -9)}, duration: 0.13, ease: "power2.out" }, ${at});`, `tl.to("#bobble", { ${to}, duration: 0.17, ease: "power2.in" }, ${n3(at + 0.13)});`);
    } else {
      const off = OFF[spot.from];
      if (before) { const go = OFF[before.from]; out.push(`tl.to("#bobble", { x: ${n3(before.x + go.x)}, y: ${n3(before.y + go.y)}, duration: ${OUT}, ease: "power2.in" }, ${n3(at - OUT - 0.02)});`); }
      out.push(`tl.fromTo("#bobble", { x: ${n3(spot.x + off.x)}, y: ${n3(spot.y + off.y)}, scale: ${spot.s}, rotation: ${spot.r} }, { ${to}, duration: ${IN}, ease: "back.out(1.5)", immediateRender: ${k === 0} }, ${at});`);
    }
    // The head follows a moment later, then holds still.
    [13, -8, 0].forEach((deg, j) => out.push(`tl.to("#bobble-head", { rotation: ${k % 2 ? -deg : deg}, y: ${j % 2 ? 5 : j ? 0 : -3}, duration: 0.15, ease: "sine.inOut" }, ${n3(at + IN + j * 0.16)});`,
      `tl.to("#bobble-spring", { skewX: ${n3((k % 2 ? deg : -deg) * 0.7)}, duration: 0.15, ease: "sine.inOut" }, ${n3(at + IN + j * 0.16)});`));
  });
  return out;
}
