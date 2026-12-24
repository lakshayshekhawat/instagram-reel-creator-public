// Things the host sits in and takes off with, and big emoji stickers. Paper-cut reels ask for them by name, like any other prop.
// Rides from pictures (lib/ride-art). w x h: size on screen. seat: where the host is cut off, as a share of the picture. cut: how much of the host shows. rw: the host's width.
// move: how it leaves. legs: a leg drawn over the side, for things you straddle.
const PICTURED = {
  car: { w: 860, h: 536, seat: [0.42, 0.08], rw: 520, words: /\b(cars?|taxi|road ?trip)\b/i },
  racecar: { w: 880, h: 413, seat: [0.45, 0.42], rw: 560, words: /\b(rac(e|ing) cars?|formula (1|one)|f1)\b/i },
  motorbike: { w: 860, h: 538, seat: [0.33, 0.33], rw: 520, legs: true, words: /\b(motor(bikes?|cycles?))\b/i },
  bicycle: { w: 820, h: 595, seat: [0.33, 0.2], rw: 490, legs: true, words: /\b(bicycles?)\b/i },
  scooter: { w: 700, h: 670, seat: [0.31, 0.46], rw: 520, legs: true, words: /\b(scooters?|scooty|vespa)\b/i },
  autorickshaw: { w: 740, h: 660, seat: [0.42, 0.66], cut: 0.98, rw: 520, words: /\b(auto ?rickshaws?|rickshaws?|tuk[- ]?tuks?)\b/i },
  skateboard: { w: 720, h: 330, seat: [0.5, 0.36], cut: 1, rw: 500, stand: true, words: /\b(skateboards?|skating|skates)\b/i },
  horse: { w: 820, h: 752, seat: [0.42, 0.42], rw: 500, legs: true, gait: true, words: /\b(horses?|gallop\w*|cowboys?)\b/i },
  boat: { w: 880, h: 352, seat: [0.33, 0.3], rw: 580, move: "sail", words: /\b((speed)?boats?|yachts?|sail(s|ing)?)\b/i },
  canoe: { w: 840, h: 602, seat: [0.36, 0.38], rw: 540, move: "sail", words: /\b(canoes?|kayaks?)\b/i },
  tractor: { w: 780, h: 637, seat: [0.29, 0.06], rw: 400, words: /\b(tractors?)\b/i },
  train: { w: 720, h: 745, seat: [0.2, 0.36], rw: 400, words: /\b(trains (leave|run|are)|(the|a) train|railway|locomotive)\b/i },
  dinosaur: { w: 800, h: 685, seat: [0.42, 0.28], rw: 460, legs: true, gait: true, words: /\b(dinosaurs?|jurassic|prehistoric|t-?rex)\b/i },
  elephant: { w: 760, h: 705, seat: [0.42, 0.14], rw: 400, gait: true, words: /\b(elephants?)\b/i },
  ufo: { w: 800, h: 806, seat: [0.4, 0.17], rw: 400, move: "fly", words: /\b(ufos?|aliens?|flying saucer)\b/i },
};
const FLOOR = 1120; // the wheels stand here, inside the 900 x 1250 ride box
export const RIDES = ["rocket", "timemachine", ...Object.keys(PICTURED)];
export const isRide = (prop) => RIDES.includes(prop);
/** A cutout from photos can end in a flat edge: it rides where the front hides that, never astride. */
export const photoRide = (prop) => (PICTURED[prop]?.legs || PICTURED[prop]?.stand ? "car" : prop);
/** The picture a ride is made from, or "" for one drawn here. */
export const rideFile = (prop) => (PICTURED[prop] ? `${prop}.webp` : "");
export const RIDE_PAUSE = 0.75; // quiet time after the line, so the take-off is seen

const INK = "#231c19";
const n3 = (n) => Number(n.toFixed(3));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Up to three emoji, whatever else the AI wrote around them. */
export function cleanStickers(raw) {
  const text = (Array.isArray(raw) ? raw : raw ? [raw] : []).map(String).join(" ");
  const parts = [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text)].map((s) => s.segment);
  return [...new Set(parts.filter((p) => /\p{Extended_Pictographic}|\p{Regional_Indicator}{2}/u.test(p)))].slice(0, 3);
}

/** The moment it leaves: when the line has been said, and always early enough to be seen. */
export const launchAt = (b) => n3(Math.max(b.startSec + 0.7, Math.min(b.speechEndSec ?? b.endSec, b.endSec - 0.7)));

const flame = (x, y, r, k = 1) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${k})"><g class="flame"><path d="M-62 0C-84 90 -34 130 0 230C34 130 84 90 62 0Z" fill="#ff7a2f" stroke="${INK}" stroke-width="8" stroke-linejoin="round"/><path d="M-32 0C-42 56 -16 84 0 140C16 84 42 56 32 0Z" fill="#ffd84a"/></g></g>`;

const ROCKET = {
  back: `<path d="M190 640L70 480L250 560Z" fill="#c93a31" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="M330 640Q320 520 372 500H560Q610 520 600 640Z" fill="#4b3a34" stroke="${INK}" stroke-width="9"/>`,
  front: () => `${flame(116, 760, 90, 1.15)}
    <path d="M120 690L104 700V820L120 830Z" fill="#8b95a3" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>
    <path d="M120 640C300 590 560 590 700 640Q800 676 880 760Q800 844 700 880C560 930 300 930 120 880Z" fill="#fffaf0" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/>
    <path d="M700 640Q800 676 880 760Q800 844 700 880Q736 760 700 640Z" fill="#e8443a" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>
    <path d="M132 824C300 868 560 868 712 826L700 880C560 930 300 930 120 880Z" fill="#231c19" opacity=".1"/>
    <path d="M210 800L60 990L330 906Z" fill="#e8443a" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>
    ${[330, 465, 600].map((x) => `<circle cx="${x}" cy="752" r="46" fill="#ffd84a" stroke="${INK}" stroke-width="9"/><circle cx="${x}" cy="752" r="29" fill="#8fd0ee"/><path d="M${x - 16} 746Q${x - 10} 732 ${x + 4} 732" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round"/>`).join("")}
    <path d="M612 612Q700 570 676 470" fill="none" stroke="${INK}" stroke-width="22" stroke-linecap="round"/><path d="M612 612Q700 570 676 470" fill="none" stroke="#8fd0ee" stroke-width="9" stroke-linecap="round"/>`,
};

const ticks = Array.from({ length: 12 }, (_, k) => `<path transform="rotate(${k * 30} 450 400)" d="M450 98V${k % 3 ? 126 : 146}" stroke="${INK}" stroke-width="${k % 3 ? 9 : 16}" stroke-linecap="round"/>`).join("");
const TIMEMACHINE = {
  back: `<g class="dial"><circle cx="450" cy="400" r="345" fill="#c98f2c" stroke="${INK}" stroke-width="10"/><circle cx="450" cy="400" r="312" fill="#fff3cf" stroke="${INK}" stroke-width="8"/>${ticks}<path class="hand-m" d="M450 400L640 190" stroke="${INK}" stroke-width="17" stroke-linecap="round"/><path class="hand-h" d="M450 400L250 300" stroke="#e8443a" stroke-width="22" stroke-linecap="round"/></g>
    <rect x="262" y="350" width="376" height="420" rx="70" fill="#b5372f" stroke="${INK}" stroke-width="10"/><g fill="#8f2821"><circle cx="312" cy="420" r="10"/><circle cx="588" cy="420" r="10"/><circle cx="312" cy="500" r="10"/><circle cx="588" cy="500" r="10"/></g>`,
  front: (label) => `${flame(250, 1010, 0, 0.8)}${flame(450, 1010, 0, 1.05)}${flame(650, 1010, 0, 0.8)}
    <path d="M120 660Q120 620 160 620H740Q780 620 780 660L820 960Q824 1016 770 1016H130Q76 1016 80 960Z" fill="#d9a441" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/>
    <path d="M92 900H808L820 960Q824 1016 770 1016H130Q76 1016 80 960Z" fill="#231c19" opacity=".13"/>
    <g fill="#a87522"><circle cx="156" cy="664" r="10"/><circle cx="744" cy="664" r="10"/><circle cx="124" cy="972" r="10"/><circle cx="776" cy="972" r="10"/></g>
    <rect x="215" y="694" width="470" height="124" rx="18" fill="#14201b" stroke="${INK}" stroke-width="9"/><text x="450" y="780" text-anchor="middle" font-family="Consolas, monospace" font-weight="700" font-size="${Math.min(66, Math.round(760 / Math.max(1, label.length)))}" fill="#7dff9b">${esc(label)}</text>
    ${[[250, "#e8443a"], [350, "#1f9d5a"], [450, "#ffd84a"], [550, "#1f6fe5"], [650, "#e8443a"]].map(([x, c]) => `<circle class="lamp" cx="${x}" cy="882" r="28" fill="${c}" stroke="${INK}" stroke-width="8"/>`).join("")}
    <path d="M770 700L856 560" stroke="${INK}" stroke-width="24" stroke-linecap="round"/><path d="M770 700L856 560" stroke="#aeb7c2" stroke-width="11" stroke-linecap="round"/><circle cx="858" cy="554" r="32" fill="#e8443a" stroke="${INK}" stroke-width="9"/>`,
};
const ART = { rocket: ROCKET, timemachine: TIMEMACHINE };

const WAVES = `<svg class="ride-sea" viewBox="0 0 1500 210">${[["#3f9fc4", 30, 0], ["#62bfdd", 84, 50]].map(([c, y, dx]) => `<path d="M${-100 + dx} ${y + 26}${"q50 -52 100 0t100 0".repeat(8)}V230H-100Z" fill="${c}" stroke="#fffdf8" stroke-width="7"/>`).join("")}</svg>`;
/** One leg over the side, so the host sits on it and not behind it. */
const JEANS = { floral: "#7b858d", peach: "#7b858d" }; // the other outfits wear black jeans, the gym one shorts
const leg = (x, y, k, outfit) => `<svg class="ride-leg" viewBox="0 0 900 1250"><g transform="translate(${x} ${y}) scale(${k})" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M-28 4L128 62L84 232" stroke="#fffdf8" stroke-width="102"/><path d="M-28 4L128 62L84 232" stroke="${outfit === "gym" ? "#b07c5f" : JEANS[outfit] || "#3b3a38"}" stroke-width="84"/>${outfit === "gym" ? `<path d="M-28 4L104 53" stroke="#23282c" stroke-width="88"/>` : ""}<path d="M-10 32L112 80L74 226" stroke="#14110d" stroke-width="20" opacity=".2"/><path d="M78 262H146" stroke="#fffdf8" stroke-width="74"/><path d="M78 260H146" stroke="#f1efe9" stroke-width="56"/><path d="M58 286H168" stroke="#a9a59b" stroke-width="13"/></g></svg>`;

function picturedHtml(b, i, rider, outfit) {
  const r = PICTURED[b.prop], left = (900 - r.w) / 2, top = FLOOR - r.h, rw = r.rw || 440, rh = Math.round((rw * 1210) / 720), cut = r.cut || 0.7;
  const x = left + r.w * r.seat[0], y = top + r.h * r.seat[1];
  const pic = `<img class="ride-pic" src="assets/rides/${rideFile(b.prop)}" alt="" style="left:${left}px;top:${top}px;width:${r.w}px;height:${r.h}px" />`;
  // A cutout from photos may be a bust or a whole person: the same share of it shows, and no leg is drawn for them.
  const host = rider ? `<div class="rider" style="left:${Math.round(x - rw / 2)}px;top:${Math.round(y - rh * cut)}px;width:${rw}px;height:${rh}px;clip-path:inset(-300px -300px ${Math.round((1 - cut) * 100)}% -300px)">${rider}</div>` : "";
  return `<div class="ride pictured ride-${b.prop}" id="rd-${i}"><div class="ride-in"><div class="ride-back">${r.stand ? pic : ""}</div>${host}<div class="ride-front">${r.stand ? "" : pic}${r.legs && rider.includes("mini-me") ? leg(Math.round(x), Math.round(y), n3(rw / 440), outfit) : ""}</div></div></div>${r.move === "sail" ? `<div class="sea" id="sea-${i}">${WAVES}</div>` : ""}`;
}

/** Comes in from the left, rolls, trots, floats or rocks, then leaves to the right (flying things leave upwards). */
function picturedMotion(b, i) {
  const r = PICTURED[b.prop], R = `#rd-${i}`, go = launchAt(b), at = n3(b.startSec + 0.02), fly = r.move === "fly", sail = r.move === "sail";
  const rev = n3(Math.max(b.startSec + 0.55, go - 0.45)), idle = rev - b.startSec - 0.5, beat = fly || sail ? 0.5 : r.gait ? 0.2 : 0.14;
  const sway = fly ? `y: -34, rotation: 2.5` : sail ? `y: 12, rotation: -3` : r.gait ? `y: -26, rotation: -3` : `y: -9, rotation: 0.6`;
  return [
    `tl.from("${R}", { x: -1300, ${fly ? "y: -420, rotation: 12, " : ""}duration: 0.5, ease: "${fly || sail ? "power3.out" : "back.out(1.15)"}" }, ${at});`,
    ...(sail ? [`tl.from("#sea-${i}", { y: 420, duration: 0.35, ease: "power3.out" }, ${at});`, `tl.to("#sea-${i} svg", { x: -200, duration: ${n3(b.endSec - b.startSec)}, ease: "none" }, ${b.startSec});`] : []),
    ...(idle > beat ? [`tl.to("${R} .ride-in", { ${sway}, duration: ${beat}, repeat: ${Math.max(1, Math.floor(idle / beat) - 1) | 1}, yoyo: true, ease: "sine.inOut" }, ${n3(b.startSec + 0.5)});`] : []),
    // A step back before it goes.
    `tl.to("${R}", { x: -70, rotation: ${fly || sail ? -4 : -7}, duration: ${n3(go - rev)}, ease: "power2.out" }, ${rev});`,
    ...(fly || sail ? [] : [`tl.fromTo("#sm-${i} i", { scale: 0, opacity: 1 }, { scale: 1.2, duration: 0.45, stagger: 0.04, ease: "power2.out" }, ${n3(go - 0.15)});`]),
    `tl.set("${R}", { zIndex: 6 }, ${go});`,
    `tl.to("${R}", { x: 1500, ${fly ? "y: -1500, " : ""}duration: 0.5, ease: "power2.in" }, ${n3(go + 0.02)});`,
  ];
}

/** rider: the host's markup, or "" for an empty one. Their legs are inside, so they are cut off below the seat. */
export function rideHtml(b, i, rider = "", outfit = "") {
  const smoke = `<div class="smoke${PICTURED[b.prop] ? " low" : ""}" id="sm-${i}">${[[-250, 150], [-120, 210], [20, 240], [160, 200], [270, 140]].map(([x, s]) => `<i style="left:${540 + x - s / 2}px;width:${s}px;height:${s}px"></i>`).join("")}</div>`;
  if (PICTURED[b.prop]) return smoke + picturedHtml(b, i, rider, outfit);
  const art = ART[b.prop], layer = (cls, inner) => `<svg class="ride-${cls}" viewBox="0 0 900 1250">${inner}</svg>`;
  const label = (b.propText?.[0] || "GO!").toUpperCase().slice(0, 18);
  return `${smoke}
      <div class="ride ride-${b.prop}" id="rd-${i}"><div class="ride-in">${layer("back", art.back)}${rider ? `<div class="rider">${rider}</div>` : ""}${layer("front", art.front(label))}</div></div>`;
}

/** Drops in, hums, shakes, then leaves the top of the screen in a cloud of smoke. */
export function rideMotion(b, i) {
  if (PICTURED[b.prop]) return picturedMotion(b, i);
  const R = `#rd-${i}`, go = launchAt(b), shake = n3(Math.max(b.startSec + 0.5, go - 0.55)), hum = shake - b.startSec - 0.45;
  const out = [
    `tl.from("${R}", { y: 1400, duration: 0.42, ease: "back.out(1.3)" }, ${n3(b.startSec + 0.02)});`,
    `tl.set("${R} .flame", { scaleY: 0, transformOrigin: "50% 0%" }, ${b.startSec});`,
    ...(hum > 0.3 ? [`tl.to("${R} .ride-in", { y: -14, rotation: 1, duration: 0.3, repeat: ${Math.max(1, Math.floor(hum / 0.3) - 1) | 1}, yoyo: true, ease: "sine.inOut" }, ${n3(b.startSec + 0.45)});`] : []),
    `tl.to("${R} .flame", { scaleY: 0.55, duration: 0.2, stagger: 0.05, ease: "power2.out" }, ${shake});`,
    `tl.to("${R} .ride-in", { x: 11, duration: 0.05, repeat: ${Math.max(3, Math.floor((go - shake) / 0.05) - 1) | 1}, yoyo: true, ease: "none" }, ${shake});`,
    `tl.fromTo("#sm-${i} i", { scale: 0, opacity: 1 }, { scale: 1.5, duration: 0.5, stagger: 0.04, ease: "power2.out" }, ${n3(go - 0.3)});`,
    `tl.set("${R}", { zIndex: 6 }, ${go});`, // over the words, never behind them
    `tl.to("${R} .flame", { scaleY: 1.5, duration: 0.12, ease: "none" }, ${go});`,
  ];
  if (b.prop === "timemachine") {
    out.push(`tl.to("${R} .hand-m", { rotation: -1440, svgOrigin: "450 400", duration: ${n3(go + 0.5 - b.startSec - 0.4)}, ease: "power3.in" }, ${n3(b.startSec + 0.4)});`,
      `tl.to("${R} .hand-h", { rotation: -360, svgOrigin: "450 400", duration: ${n3(go + 0.5 - b.startSec - 0.4)}, ease: "power3.in" }, ${n3(b.startSec + 0.4)});`,
      `tl.to("${R}", { y: -2100, scale: 0.75, duration: 0.55, ease: "power2.in" }, ${go});`);
  } else {
    out.push(`tl.to("${R}", { rotation: -38, duration: 0.22, ease: "power2.out" }, ${n3(go - 0.2)});`, `tl.to("${R}", { x: 1250, y: -1700, duration: 0.55, ease: "power2.in" }, ${n3(go + 0.03)});`);
  }
  return out;
}

/** Emoji land one after another as the line is said: round the host when they're alone, else under the prop. */
export const stickersHtml = (b, i, src = null) => (b.stickers || []).map((s, k) => `<div class="stk stk-${k}" id="st-${i}-${k}">${src ? `<img src="${src(s)}" alt="" />` : s}</div>`).join("");
export function stickersMotion(b, i, says = []) {
  const len = (b.speechEndSec ?? b.endSec) - b.startSec;
  return (b.stickers || []).flatMap((_, k) => {
    const id = `#st-${i}-${k}`, at = n3(says[k + 1]?.start ?? b.startSec + 0.3 + (len * k) / 4), tilt = k % 2 ? -1 : 1, left = b.endSec - at - 0.36;
    return [
      `tl.from("${id}", { scale: 0, rotation: ${tilt * 50}, duration: 0.32, ease: "back.out(2.4)" }, ${at});`,
      ...(left > 0.3 ? [`tl.to("${id}", { y: -26, rotation: ${tilt * 9}, duration: 0.42, repeat: ${Math.max(1, Math.floor(left / 0.42))}, yoyo: true, ease: "sine.inOut" }, ${n3(at + 0.34)});`] : []),
    ];
  });
}

export const RIDES_CSS = `
      @font-face { font-family: "Emoji"; src: local("Segoe UI Emoji"); }
      .ride { position: absolute; left: 90px; top: 660px; width: 900px; height: 1250px; z-index: 4; transform-origin: 50% 60%; filter: drop-shadow(7px 0 0 #fffdf8) drop-shadow(-7px 0 0 #fffdf8) drop-shadow(0 7px 0 #fffdf8) drop-shadow(0 -7px 0 #fffdf8) drop-shadow(0 20px 16px rgba(0,0,0,.26)); }
      .ride-in, .ride-in > svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
      .rider { position: absolute; left: 180px; top: 20px; width: 540px; clip-path: inset(-300px -300px 28% -300px); } .rider img { display: block; height: 860px; margin: 0 auto; }
      .pictured .rider svg { display: block; width: 100%; height: 100%; } .pictured .rider img { height: 100%; max-width: none; margin-left: 50%; transform: translateX(-50%); }
      .ride-pic { position: absolute; display: block; } .ride-back, .ride-front, .ride-leg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
      .smoke.low { left: -300px; right: 300px; top: 120px; } .sea { position: absolute; left: -100px; top: 1690px; z-index: 5; width: 1500px; height: 240px; } .sea svg { display: block; width: 1500px; height: 240px; }
      .ride-rocket .rider { top: 30px; left: 195px; }
      .smoke i { position: absolute; top: 1560px; border-radius: 50%; background: #fffdf8; box-shadow: inset -12px -14px 0 rgba(67,44,32,.12), 0 0 0 6px rgba(67,44,32,.16); transform: scale(0); } .smoke { position: absolute; inset: 0; z-index: 3; }
      .with-bobble .ride { zoom: .68; left: 344px; top: 824px; } .with-bobble .smoke { top: -330px; } .with-bobble .smoke.low { left: 0; right: 0; } .with-bobble .sea { top: 1545px; }
      .stk { position: absolute; z-index: 5; font-family: "Emoji", sans-serif; font-size: 190px; line-height: 1.2; filter: drop-shadow(6px 0 0 #fffdf8) drop-shadow(-6px 0 0 #fffdf8) drop-shadow(0 6px 0 #fffdf8) drop-shadow(0 -6px 0 #fffdf8) drop-shadow(0 14px 12px rgba(0,0,0,.26)); }
      .stk img { display: block; width: 250px; height: 250px; object-fit: contain; }
      .mid .stk-0 { left: 24px; top: 800px; } .mid .stk-1 { right: 24px; top: 960px; } .mid .stk-2 { left: 40px; top: 1330px; }
      .left .stk-0 { right: 330px; top: 1330px; } .left .stk-1 { right: 60px; top: 1390px; } .left .stk-2 { right: 200px; top: 1580px; }
      .right .stk-0 { left: 330px; top: 1330px; } .right .stk-1 { left: 60px; top: 1390px; } .right .stk-2 { left: 200px; top: 1580px; }`;

const RIDE_FOR = [
  ["timemachine", /\btime[- ]?(machine|travel\w*)\b|\b(back|travel\w*) (in time|to the (past|future))\b/i, "time travel"],
  ["rocket", /\b(rockets?|spaceships?|blast(s|ed|ing)? off|lift[- ]?off|skyrocket\w*|to the moon)\b/i, ""],
  ...Object.entries(PICTURED).sort(([a], [b]) => (b === "racecar") - (a === "racecar")).map(([name, r]) => [name, r.words, ""]),
];
const STICKER_FOR = [
  [/\b(ai|agents?|bots?|robots?|claude|gemini|chatgpt)\b/i, "🤖"], [/\b(jobs?|hiring|interviews?|resumes?|recruiters?)\b/i, "💼"], [/\b(money|salary|pay|paid|price|costs?)\b/i, "💰"],
  [/\b(bugs?|broken?|breaks?|crash\w*)\b/i, "🐛"], [/\b(code|coding|coder|laptop|developers?)\b/i, "💻"], [/\b(ideas?|plan)\b/i, "💡"], [/\b(link|links)\b/i, "🔗"],
  [/\b(gym|workouts?|squats?|lift(s|ing)?|muscles?|dumbbells?)\b/i, "🏋️"], [/\b(runs?|running|walk(s|ing)?|steps|cardio)\b/i, "👟"], [/\b(protein|eggs?|breakfast)\b/i, "🍳"], [/\b(food|meals?|eat(s|ing)?|cook(s|ing)?|recipes?)\b/i, "🍽️"],
  [/\b(coffee|chai)\b/i, "☕"], [/\b(sleep\w*|tired|nights?)\b/i, "🛌"], [/\b(panic\w*|stress\w*|scared|worried)\b/i, "🚨"], [/\b(alerts?|notifications?|missed)\b/i, "🔔"], [/\b(years?|months?|days?|calendar|dates?)\b/i, "📅"],
  [/\b(send|share)\b/i, "📤"], [/\b(save|bookmark)\b/i, "🔖"], [/\b(win|wins|won|finally|done)\b/i, "🎉"], [/\b(secret|nobody|no one)\b/i, "🔐"], [/\b(questions?|why|confus\w*)\b/i, "❓"],
  [/\b(outfits?|dress(es)?|fit checks?|clothes)\b/i, "👗"], [/\b(fashion|heels|style)\b/i, "👠"], [/\b(skincare|skin|cream)\b/i, "🧴"], [/\b(stylists?|tailor|sew\w*)\b/i, "✂️"], [/\b(make-?up|lipstick)\b/i, "💄"], [/\bnine-to-five\b/i, "⏰"],
  // Second choices, for when the first was in one of the last reels.
  [/\b(jobs?|hiring|interviews?|resumes?|recruiters?|hunter)\b/i, "🎯"], [/\b(ai|agents?|bots?|robots?|claude|gemini|chatgpt)\b/i, "🧠"], [/\b(years?|months?|days?|calendar|dates?)\b/i, "⌛"], [/\b(send|share)\b/i, "📮"],
  [/\b(alerts?|notifications?|missed|speaks?)\b/i, "📣"], [/\b(ideas?|plan)\b/i, "🗺️"], [/\b(panic\w*|stress\w*|scared|worried)\b/i, "🧯"], [/\b(problem|fix\w*|buil[dt]\w*)\b/i, "🧰"], [/\b(link|links)\b/i, "🧲"],
];

const MAX_RIDES = 2; // more than two makes a reel about vehicles

/** Emoji for a reel arranged by hand that came with too few: up to a third of its scenes, each on the word it shows. Never in the opening. */
export function addEmoji(beats, recent = [], { most = Math.floor(beats.length / 3), y = 42 } = {}) {
  const has = (b) => b.act?.items?.some((x) => x.kind === "emoji"), seen = new Set(beats.flatMap((b) => (b.act?.items || []).map((x) => x.emoji)));
  let left = most - beats.filter(has).length;
  return beats.map((b, i) => {
    if (!i || left <= 0 || !b.act || has(b) || (b.act.items || []).length > 2) return b;
    const hit = STICKER_FOR.find(([words, s]) => !seen.has(s) && !recent.includes(s) && words.test(b.spokenLine || ""));
    if (!hit) return b;
    seen.add(hit[1]); left--;
    const x = b.act.host?.size !== "off" && b.act.host?.side !== "left" ? 24 : 76;
    return { ...b, act: { ...b.act, items: [...(b.act.items || []), { kind: "emoji", emoji: hit[1], x, y, w: 20, tilt: x < 50 ? -8 : 8, on: b.spokenLine.match(hit[0])[0], enter: "pop" }] } };
  });
}

/** A first draft must not be plain: what the AI left out is added from the words themselves.
 * recent: the last reels' stickers. shown(beat): what a scene really shows. enough(shown): enough of them are new. */
export function inventive(given, { furnish = null, recent = [], shown = (b) => cleanStickers(b.stickers), enough = () => true } = {}) {
  if (!Array.isArray(given?.beats)) return given;
  const plan = given;
  const used = new Set(plan.beats.map((b) => b.prop).filter(isRide));
  const calm = (i) => furnish && !i; // that look opens on the host alone
  let beats = plan.beats.map((b, i) => {
    const hit = !calm(i) && used.size < MAX_RIDES && !isRide(b.prop) && !b.mediaIds?.length && RIDE_FOR.find(([name, words]) => !used.has(name) && words.test(b.spokenLine || ""));
    if (!hit) return b;
    used.add(hit[0]);
    return { ...b, prop: hit[0], propText: hit[2] ? [hit[2]] : [], pose: "cheer" };
  });
  if (furnish) beats = furnish(beats); // a look with real places and objects puts those in first
  let left = Math.ceil(beats.length / 2) - beats.filter((b) => isRide(b.prop) || b.object || cleanStickers(b.stickers).length).length;
  const seen = new Set(beats.flatMap((b) => cleanStickers(b.stickers)));
  const fits = (b) => { const all = STICKER_FOR.filter(([words, s]) => !seen.has(s) && words.test(b.spokenLine || "")).map(([, s]) => s); return [...all.filter((s) => !recent.includes(s)), ...all.filter((s) => recent.includes(s))]; };
  beats = beats.map((b, i) => {
    if (calm(i) || left <= 0 || isRide(b.prop) || b.object || cleanStickers(b.stickers).length) return b;
    const found = fits(b).slice(0, 2);
    if (!found.length) return b;
    left--;
    found.forEach((s) => seen.add(s));
    return { ...b, stickers: found };
  });
  // Too many from the last reels: another that fits the line takes its place, or it goes.
  const all = () => [...new Set(beats.flatMap(shown))];
  for (let i = 0; i < beats.length && !enough(all()); i++) {
    const b = beats[i];
    if (!shown(b).some((s) => recent.includes(s))) continue;
    const next = [...cleanStickers(b.stickers), ...fits(b)].find((s) => !recent.includes(s));
    if (next) seen.add(next);
    beats[i] = { ...b, stickers: next ? [next] : [] };
  }
  return { ...plan, beats };
}

/** For whoever plans or builds. */
export const RIDE_WORDS = `rides, which the host sits in or on, then leaves in as the line ends: ${RIDES.join(", ")} (timemachine's propText: what its display says, at most 3 words; the others take no text; at most ${MAX_RIDES} rides a reel)`;
export const STICKER_WORDS = "1 to 3 emoji that show the very thing being said (coffee, a dumbbell, a money bag, a bug), shown big as iPhone emoji cut-outs. Choose objects, food, animals and places, not smiley faces: the host's own face shows the feeling";
