// Frame over frame: a cute patterned page at the back, a framed picture on it, and the host and
// the things overlapping the edge of the frame. Everything here is drawn in code, so nothing is downloaded. It lands with the scene, then holds still.
const n3 = (n) => Number(n.toFixed(3));

/** What the picture stands in, on a 1080 x 1920 page. The spoken words land on the pattern above it. */
export const FRAME_BOX = { x: 50, y: 640, w: 980, h: 1130 };
const PAD = 26;
export const PICTURE_BOX = { x: FRAME_BOX.x + PAD, y: FRAME_BOX.y + PAD, w: FRAME_BOX.w - PAD * 2, h: FRAME_BOX.h - PAD * 2 };

const uri = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
const tile = (w, h, inner) => uri(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${inner}</svg>`);
const star = (cx, cy, r, fill, points = 5, inner = 0.45, turn = 0) => `<polygon fill="${fill}" points="${Array.from({ length: points * 2 }, (_, k) => { const a = (Math.PI * k) / points - Math.PI / 2 + turn, d = k % 2 ? r * inner : r; return `${(cx + Math.cos(a) * d).toFixed(1)},${(cy + Math.sin(a) * d).toFixed(1)}`; }).join(" ")}"/>`;
const bow = (x, y, s, c, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${s})" fill="none" stroke="${c}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M0 0C-18-30-58-34-56-6C-54 20-18 14 0 0C18-30 58-34 56-6C54 20 18 14 0 0M0 0C-8 22-20 34-34 46M0 0C8 22 20 34 34 46"/></g>`;
const flower = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0V74" stroke="#4f7a45" stroke-width="7"/><path d="M0 62C-34 58-42 36-44 24C-20 26-4 40 0 62C4 40 20 26 44 24C42 36 34 58 0 62" fill="#4f7a45"/><path d="M0 6C-40-16-34-52-14-50C-4-50 0-42 0-36C0-42 4-50 14-50C34-52 40-16 0 6" fill="#a8322f"/></g>`;

/** Wavy rays from the middle of the page, like the blue ones in the saved reels. */
function swirl(a, b, c) {
  const cx = 540, cy = 860, rays = 27, edge = (k) => Array.from({ length: 25 }, (_, j) => { const r = j * 64, t = (k / rays) * Math.PI * 2 + 0.11 * Math.sin(r / 105) * Math.min(1, r / 260); return [(cx + Math.cos(t) * r).toFixed(0), (cy + Math.sin(t) * r).toFixed(0)].join(" "); });
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="1300" height="2140" viewBox="-110 -110 1300 2140"><rect x="-110" y="-110" width="1300" height="2140" fill="${a}"/>${Array.from({ length: rays }, (_, k) => (k % 3 ? `<path fill="${k % 3 === 1 ? b : c}" d="M${edge(k).join("L")}L${edge(k + 1).reverse().join("L")}Z"/>` : "")).join("")}</svg>`);
}
const gingham = (c, more = "") => `background:${more}linear-gradient(90deg,${c} 50%,transparent 50%) 0 0/120px 120px,linear-gradient(${c} 50%,transparent 50%) 0 0/120px 120px,#fffaf2`;

// ink: the colour of loose words on it.
export const PATTERNS = {
  "pink-gingham": { ink: "dark", css: gingham("rgba(244,150,168,.42)") },
  "yellow-gingham": { ink: "dark", css: gingham("rgba(247,212,96,.42)", `${tile(360, 360, bow(90, 90, 0.8, "#8fb2d8", -12) + bow(270, 270, 0.8, "#8fb2d8", 14))} 0 0/360px 360px,`) },
  "blue-swirl": { ink: "dark", css: `background:${swirl("#f6ead0", "#7db9de", "#bfe0d6")} 0 0/100% 100%` },
  "peach-swirl": { ink: "dark", css: `background:${swirl("#fff3df", "#f9b7a0", "#fbd98c")} 0 0/100% 100%` },
  "blue-stars": { ink: "light", calm: "31,87,173", css: `background:${tile(420, 420, star(90, 100, 58, "#ffc93c", 8, 0.55) + star(300, 60, 26, "#ff8a5c") + star(320, 300, 64, "#ffc93c", 8, 0.55, 0.3) + star(110, 320, 30, "#fff3d6"))} 0 0/420px 420px,#1f57ad` },
  "tulip-stripes": { ink: "dark", calm: "248,234,210", css: `background:${tile(432, 520, flower(108, 120, 1) + flower(324, 380, 1))} 0 0/432px 520px,repeating-linear-gradient(90deg,#f3b8bd 0 108px,#f8ead2 108px 216px)` },
  "red-dots": { ink: "dark", calm: "249,237,216", css: "background:radial-gradient(circle,#d9594f 11px,transparent 12px) 0 0/90px 90px,radial-gradient(circle,#d9594f 11px,transparent 12px) 45px 45px/90px 90px,#f9edd8" },
  "lilac-grid": { ink: "dark", css: `background:${tile(480, 480, star(110, 120, 34, "#fffdf8", 4, 0.3) + star(350, 330, 44, "#ffd94a", 4, 0.3))} 0 0/480px 480px,linear-gradient(rgba(255,255,255,.6) 4px,transparent 4px) 0 0/80px 80px,linear-gradient(90deg,rgba(255,255,255,.6) 4px,transparent 4px) 0 0/80px 80px,#cdbdf0` },
};
export const PATTERN_IDS = Object.keys(PATTERNS);
export const FRAME_SHAPES = ["taped", "clipboard", "arch", "torn", "tv"];

/** A scene's frame as it can be drawn, or null. "none" stays "none": the picture then fills the page. */
export function cleanFrame(raw) {
  if (raw === "none" || raw?.shape === "none") return { shape: "none", pattern: "" };
  if (!raw || typeof raw !== "object" || (!FRAME_SHAPES.includes(raw.shape) && !PATTERNS[raw.pattern])) return null;
  return { shape: FRAME_SHAPES.includes(raw.shape) ? raw.shape : "taped", pattern: PATTERNS[raw.pattern] ? raw.pattern : PATTERN_IDS[0] };
}

/** At most this share of the scenes may fill the page without a frame. */
export const FULL_PAGE = 0.25;
/** Gives every scene of a new Real places reel its frame: what was asked for where it can be drawn, and a varied one where it was left out. full(b): the scene needs the whole page. */
export function framed(beats, { seed = 0, change = false, full = () => false, must = () => false } = {}) {
  let open = Math.floor(beats.length * FULL_PAGE), turn = Math.abs(Math.trunc(seed));
  let last = null;
  return beats.map((b, i) => {
    if (full(b)) { last = null; return { ...b, frame: { shape: "none", pattern: "" } }; }
    let frame = cleanFrame(b.frame);
    if (change && frame && !(i === 0 && frame.shape === "none" && must(b))) { last = frame.shape === "none" ? null : frame; return { ...b, frame }; } // what was asked for wins
    if (frame?.shape === "none") { if (i && open > 0 && !must(b)) { open--; last = null; return { ...b, frame }; } frame = null; }
    // The story stays where it was: so does its frame.
    if (last && beats[i - 1]?.backdrop === b.backdrop) frame = last;
    else if (!frame || (last && frame.pattern === last.pattern)) {
      turn++;
      const pattern = PATTERN_IDS.map((_, k) => PATTERN_IDS[(turn + k) % PATTERN_IDS.length]).find((p) => p !== last?.pattern);
      frame = { shape: frame?.shape || FRAME_SHAPES[turn % FRAME_SHAPES.length], pattern };
    }
    last = frame;
    return { ...b, frame };
  });
}

/** Two or three times a reel he walks to the other side of the frame, where whoever arranged it left that out. */
export function walks(beats, want = 2) {
  let have = beats.filter((b) => b.act?.host?.then).length;
  return beats.map((b, i) => {
    const h = b.act?.host, said = String(b.spokenLine || "").split(/\s+/).filter(Boolean);
    if (have >= want || !i || i === beats.length - 1 || !h || h.then || !["small", "normal"].includes(h.size) || !["left", "right"].includes(h.side) || said.length < 5 || (b.act.items || []).length > 1) return b;
    have++;
    return { ...b, act: { ...b.act, host: { ...h, then: { on: said[Math.floor(said.length / 2)], side: h.side === "left" ? "right" : "left" } } } };
  });
}

const tape = (x, y, r, c = "rgba(255,221,120,.86)") => `<i class="fr-tape" style="left:${x}px;top:${y}px;transform:rotate(${r}deg);background:${c}"></i>`;
const deco = (x, y, w, h, inner) => `<svg class="fr-deco" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px" viewBox="0 0 ${w} ${h}">${inner}</svg>`;
const CLIP = `<svg class="fr-deco" style="left:415px;top:-14px;width:150px;height:118px" viewBox="0 0 190 150"><path d="M70 66V34a25 25 0 0 1 50 0v32" fill="none" stroke="#c9a24b" stroke-width="13"/><rect x="18" y="62" width="154" height="70" rx="12" fill="#d8b45f"/><rect x="18" y="108" width="154" height="24" rx="10" fill="#a9823a"/></svg>`;
const EXTRAS = {
  taped: tape(-50, 20, -38) + tape(850, 14, 36, "rgba(247,168,196,.86)"),
  clipboard: CLIP + deco(-40, -40, 190, 170, bow(95, 75, 1.35, "#ee7f98", -14)),
  arch: deco(-34, 60, 200, 200, star(100, 100, 92, "#f0609a", 8, 0.55)) + deco(840, 940, 170, 170, star(85, 85, 78, "#ffc93c", 8, 0.55)),
  torn: deco(850, -50, 170, 170, star(85, 85, 74, "#ffc93c", 8, 0.55)) + deco(-30, 1010, 130, 130, star(65, 65, 56, "#7db9de", 5)),
  tv: `<svg class="fr-deco" style="left:790px;top:1040px;width:170px;height:70px" viewBox="0 0 170 70"><circle cx="45" cy="35" r="28" fill="#fffdf8" stroke="#3a2c28" stroke-width="7"/><path d="M45 35L58 18" stroke="#3a2c28" stroke-width="8" stroke-linecap="round"/><circle cx="125" cy="35" r="28" fill="#ffc93c" stroke="#3a2c28" stroke-width="7"/><path d="M125 35L112 18" stroke="#3a2c28" stroke-width="8" stroke-linecap="round"/></svg>`,
};

/**
 * The page and the framed picture of scene i. front: the part of the picture that stands before the host (a table he sits at), as a share of its height.
 * same: it already stood there in the scene before.
 */
export function frameParts(frame, i, { src, front = 0, start = 0, same = false }) {
  const id = `fr-${i}`;
  const back = `<div class="fr-page" style="${PATTERNS[frame.pattern].css.replace(/"/g, "&quot;")}"></div><div class="fr-calm" style="--c:${PATTERNS[frame.pattern].calm || "255,250,240"};--a:${PATTERNS[frame.pattern].calm ? 0.8 : 0.5}"></div><div class="fr fr-${frame.shape}" id="${id}"><div class="fr-paper"></div><div class="fr-pic"><img src="${src}" alt="" /></div>${EXTRAS[frame.shape]}</div>`;
  const over = front ? `<div class="fr fr-${frame.shape} fr-front" id="${id}-f"><div class="fr-pic"><img src="${src}" alt="" style="clip-path:inset(${n3(front * 100)}% 0 0 0)" /></div></div>` : "";
  const sel = `"#${id}"`; // a picture he sits in never slides: he would float without his table
  const tl = same || front ? [] : [`tl.from(${sel}, { ${[`y: 1500, rotation: 6`, `x: 1200, rotation: 9`, `scale: 0.55, rotation: -7`][i % 3]}, duration: 0.3, ease: "${i % 3 === 2 ? "back.out(1.6)" : "power3.out"}" }, ${n3(start + 0.01)});`];
  return { back, over, tl: i ? tl : [] }; // the reel opens with it in place
}

export const FRAME_CSS = `
      .fr-page { position: absolute; inset: -110px; } .fr-calm { position: absolute; left: -110px; right: -110px; top: 190px; height: 520px; background: linear-gradient(rgba(var(--c),0), rgba(var(--c),var(--a)) 22%, rgba(var(--c),var(--a)) 78%, rgba(var(--c),0)); } .fr { position: absolute; left: ${FRAME_BOX.x}px; top: ${FRAME_BOX.y}px; width: ${FRAME_BOX.w}px; height: ${FRAME_BOX.h}px; transform-origin: 50% 60%; }
      .fr-front { z-index: 4; } .fr-paper { position: absolute; inset: 0; background: #fffdf8; box-shadow: 0 26px 44px rgba(50,30,20,.38); } .fr-pic { position: absolute; inset: ${PAD}px; overflow: hidden; } .fr-pic img { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 62%; }
      .fr-tape { position: absolute; width: 190px; height: 58px; box-shadow: 0 5px 9px rgba(50,30,20,.2); } .fr-deco { position: absolute; overflow: visible; filter: drop-shadow(0 7px 7px rgba(50,30,20,.28)); }
      .fr-clipboard .fr-paper { background: #2f4a78; border-radius: 26px; } .fr-clipboard .fr-pic { border: 14px solid #fffdf8; box-sizing: border-box; }
      .fr-arch .fr-paper { border-radius: 490px 490px 0 0/420px 420px 0 0; background: #ffd23f; } .fr-arch .fr-pic { border-radius: 464px 464px 0 0/394px 394px 0 0; }
      .fr-torn .fr-paper { inset: -16px; box-shadow: none; clip-path: polygon(0 1.6%,7% .4%,16% 1.8%,27% .2%,39% 1.6%,52% .3%,64% 1.9%,77% .5%,88% 1.7%,100% .4%,99% 12%,100% 27%,98.8% 41%,100% 57%,99% 72%,100% 86%,99% 99%,90% 98.4%,78% 100%,65% 98.5%,51% 99.8%,38% 98.3%,24% 100%,12% 98.6%,0 99.7%,1.1% 84%,0 69%,1.2% 52%,0 37%,1% 20%); }
      .fr-tv .fr-paper { border-radius: 90px; background: #e2452f; } .fr-tv .fr-pic { border-radius: 72px; } .fr-tv .fr-pic::after { content: ""; position: absolute; inset: 0; border-radius: 72px; box-shadow: inset 0 0 50px rgba(20,10,5,.4); } .fr-tv.fr-front .fr-pic::after { display: none; }`;

/** For whoever arranges the scenes. */
export const FRAME_RULES = `FRAME OVER FRAME. The page is layered like a scrapbook: a cute pattern at the back, a framed picture of the place on it, then the host and the things standing in front and overlapping the edge of the frame.
- Every beat has a "frame": { "pattern": ${PATTERN_IDS.join(" | ")}, "shape": ${FRAME_SHAPES.join(" | ")} }. The "backdrop" is the picture inside it. The frame fills y 33 to 92; the spoken words land on the pattern above it.
- Two or three patterns a reel: a new one when the story turns, the same one while it stays in the same place. "frame": "none" (the picture fills the page) for at most one scene in four, on a big reaction.
- Put the important thing INSIDE the frame (y 40 to 75) and let one piece stick out over its edge.
- "host" may have "then": { "on": "a later spoken word", "side": "left | center | right" }: he walks to the other side of the frame. Use it in 2 or 3 scenes, where the line turns.`;
