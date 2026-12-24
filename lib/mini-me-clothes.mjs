// The cutout's clothes: drawn in the same ink style as the body, with folds, seams and fabric texture.
// Loose jeans, one strong colour on top and one small extra, like the characters in the owner's saved reels.
const INK = "#20232b";
const SHOE_Y = 1090;

export const OUTFITS = {
  overshirt: { top: "#b9502c", shade: "#7d2f17", light: "#d9774b", tee: "#f8f3e8", denim: "#6d7682", denimDark: "#434a55", denimLight: "#a5adb8", ripped: true, reach: 0.22, weave: "cord", accent: "#b9502c", extra: "watch" },
  varsity: { top: "#7c1f33", shade: "#4c0f1e", light: "#a23a50", tee: "#f8f3e8", sleeve: "#f1e6d0", sleeveShade: "#cbb994", denim: "#2f4a73", denimDark: "#1b2d4a", denimLight: "#6283b4", reach: 0.8, weave: "wool", accent: "#7c1f33", rib: true, extra: "letter" },
  knit: { top: "#f6eedc", shade: "#cfc0a0", light: "#fffaf0", stripe: "#1f3a5f", denim: "#4f79ad", denimDark: "#2f5180", denimLight: "#9dbde0", reach: 0.8, weave: "stripe", accent: "#1f3a5f", rib: true, extra: "bag" },
};
export const OUTFIT_NAMES = Object.keys(OUTFITS);
export const outfitOf = (name) => OUTFITS[name] || OUTFITS.overshirt;

const p = (d, fill, w = 7) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
const crease = (d, color, w = 5) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const soft = (d, color, opacity) => `<path d="${d}" fill="${color}" opacity="${opacity}"/>`;
const stitch = (d, color = "#e0a95c") => `<path d="${d}" fill="none" stroke="${color}" stroke-width="3" stroke-dasharray="8 6" stroke-linecap="round"/>`;

function weave(id, o) {
  if (o.weave === "stripe") return `<pattern id="${id}-top" width="60" height="46" patternUnits="userSpaceOnUse"><rect width="60" height="46" fill="${o.top}"/><rect y="4" width="60" height="17" fill="${o.stripe}"/><path d="M0 28Q8 24 15 28T30 28T45 28T60 28M0 39Q8 35 15 39T30 39T45 39T60 39" fill="none" stroke="${o.shade}" stroke-width="2.4" opacity=".7"/></pattern>`;
  if (o.weave === "cord") return `<pattern id="${id}-top" width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(2)"><rect width="13" height="13" fill="${o.top}"/><rect width="4" height="13" fill="${o.shade}" opacity=".42"/><rect x="7" width="3" height="13" fill="${o.light}" opacity=".55"/></pattern>`;
  return `<pattern id="${id}-top" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="${o.top}"/><circle cx="3" cy="4" r="1.6" fill="${o.light}" opacity=".6"/><circle cx="9" cy="9" r="1.6" fill="${o.shade}" opacity=".55"/></pattern>`;
}

export function clothesDefs(id, o) {
  return `${weave(id, o)}
    <pattern id="${id}-denim" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><rect width="9" height="9" fill="${o.denim}"/><rect width="3" height="9" fill="${o.denimDark}" opacity=".3"/><rect x="5" width="2" height="9" fill="${o.denimLight}" opacity=".3"/></pattern>
    <pattern id="${id}-rib" width="11" height="11" patternUnits="userSpaceOnUse"><rect width="11" height="11" fill="${o.weave === "stripe" ? o.stripe : o.top}"/><rect width="4" height="11" fill="#000" opacity=".28"/></pattern>
    <radialGradient id="${id}-fade"><stop offset="0" stop-color="${o.denimLight}" stop-opacity=".95"/><stop offset="1" stop-color="${o.denimLight}" stop-opacity="0"/></radialGradient>`;
}

/** What the sleeve is painted with, how far down the forearm it reaches, and its cuff. */
export const sleeve = (id, o) => ({ paint: o.sleeve || `url(#${id}-top)`, shade: o.sleeveShade || o.shade, reach: o.reach, cuff: o.rib ? `url(#${id}-rib)` : o.light, watch: o.extra === "watch" });

const shoe = (x, flip, o) => `<g transform="translate(${x} ${SHOE_Y}) scale(${flip ? -1.12 : 1.12} 1.12)">
  ${p("M-46 0C-44 -30 -18 -38 14 -34C30 -10 72 -10 82 20C84 32 78 36 64 36L-42 36C-52 36 -52 12 -46 0Z", "#fdfbf6", 6)}
  <path d="M34 -4C56 0 74 6 81 22L44 24C40 12 38 4 34 -4Z" fill="#e7e2d6"/><path d="M-44 6C-26 14 -6 16 8 8L4 -14C-12 -4 -30 -4 -42 -8Z" fill="${o.accent}"/>
  ${p("M-50 26H82C88 42 78 47 66 47H-42C-54 47 -56 38 -50 26Z", "#ffffff", 5)}${crease("M10 -24L30 -14M18 -32L36 -20", "#9aa2ad", 5)}</g>`;

function denimDetail(id, o) {
  return `<ellipse cx="238" cy="880" rx="34" ry="100" fill="url(#${id}-fade)"/><ellipse cx="364" cy="880" rx="34" ry="100" fill="url(#${id}-fade)"/>
    ${soft("M300 850C290 910 284 1000 288 1084L262 1084C262 990 274 900 300 850Z", o.denimDark, 0.55)}${soft("M300 850C310 910 318 1000 314 1084L338 1084C338 990 326 900 300 850Z", o.denimDark, 0.55)}
    ${soft("M206 742C186 860 160 980 150 1084L176 1084C182 980 200 860 222 770Z", o.denimDark, 0.45)}
    ${crease("M300 772V850M300 850C284 838 262 836 244 846M300 850C316 838 338 836 356 846", o.denimDark, 6)}
    ${crease("M176 1010C196 1024 220 1022 240 1008M168 1042C192 1058 224 1054 252 1038M424 1010C404 1024 380 1022 360 1008M432 1042C408 1058 376 1054 348 1038M214 930C228 940 244 940 256 932", o.denimDark, 5)}
    ${stitch("M216 770C228 806 254 812 280 800M384 770C372 806 346 812 320 800M313 776V826Q312 838 302 842")}
    ${o.ripped ? `${p("M214 912C232 900 252 902 264 912C254 930 226 932 214 912Z", "#b9794f", 4)}<path d="M218 909H260M222 917H256" stroke="#f3efe6" stroke-width="3.5"/>${p("M344 964C358 954 378 956 388 966C376 980 356 980 344 964Z", "#b9794f", 4)}<path d="M349 962H383M354 970H378" stroke="#f3efe6" stroke-width="3.5"/>` : ""}
    <path d="M150 1068C190 1078 240 1078 286 1070L286 1090C240 1098 190 1098 148 1088ZM314 1070C360 1078 410 1078 450 1068L452 1088C410 1098 360 1098 314 1090Z" fill="${o.denimLight}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>`;
}

export const legsStand = (id, o) => `${shoe(214, true, o)}${shoe(386, false, o)}
  ${p("M206 738L396 738C410 850 442 980 452 1086C410 1096 360 1096 314 1088C318 1000 310 910 300 850C290 910 282 1000 286 1088C240 1096 190 1096 148 1086C158 980 192 850 206 738Z", `url(#${id}-denim)`)}
  ${denimDetail(id, o)}`;

export const legsSit = (id, o) => `${p("M196 746C112 796 26 880 40 944C54 998 190 994 300 962C410 994 546 998 560 944C574 880 488 796 404 746Z", `url(#${id}-denim)`)}
  <ellipse cx="142" cy="862" rx="66" ry="40" transform="rotate(-38 142 862)" fill="url(#${id}-fade)"/><ellipse cx="458" cy="862" rx="66" ry="40" transform="rotate(38 458 862)" fill="url(#${id}-fade)"/>
  ${soft("M60 960C160 974 260 950 300 930C340 950 440 974 540 960C500 992 400 986 300 962C200 986 100 992 60 960Z", o.denimDark, 0.55)}
  ${crease("M112 946C210 926 280 898 330 866M488 946C404 930 350 914 316 898M74 912C92 922 112 922 128 912M526 912C508 922 488 922 472 912", o.denimDark, 6)}
  <g transform="translate(30 -128)">${shoe(100, true, o)}</g><g transform="translate(-30 -128)">${shoe(500, false, o)}</g>`;

const TORSO = "M196 484C230 466 262 462 300 486C338 462 370 466 404 484C426 560 418 680 412 766C340 776 260 776 188 766C182 680 174 560 196 484Z";
const HEM = "M187 736C260 748 340 748 413 736L412 772C340 782 260 782 188 772Z";
const FOLDS = "M214 690C230 700 246 700 258 692M386 690C370 700 354 700 342 692M222 606C232 616 240 618 248 616M378 606C368 616 360 618 352 616";

export function torso(id, o) {
  const top = `url(#${id}-top)`;
  const sides = `${soft("M196 484C174 560 182 680 188 766L222 770C210 680 206 580 222 500Z", o.shade, 0.4)}${soft("M404 484C426 560 418 680 412 766L378 770C390 680 394 580 378 500Z", o.shade, 0.4)}`;
  if (o.weave === "stripe") {
    return `${p(TORSO, top)}${sides}${crease(FOLDS, "#8b7c5c", 5)}${p(HEM, `url(#${id}-rib)`, 6)}
      ${p("M252 462C262 512 338 512 348 462L332 456C324 488 276 488 268 456Z", `url(#${id}-rib)`, 6)}
      ${crease("M392 492L212 724", INK, 22)}${crease("M392 492L212 724", "#8a4b2a", 13)}
      ${p("M166 700C196 690 238 692 262 704L256 782C230 790 194 788 170 778Z", "#9c5631", 7)}${p("M164 698C196 688 240 690 264 702L258 738C230 750 192 748 168 734Z", "#b56a40", 6)}<circle cx="213" cy="740" r="7" fill="#f0c66b" stroke="${INK}" stroke-width="3"/>`;
  }
  const tee = `${p(TORSO, o.tee)}${crease("M262 476C276 504 324 504 338 476", "#c9bfa9", 6)}${crease("M288 610C300 620 312 620 320 612M284 690C298 700 316 698 324 688", "#cfc6b2", 5)}`;
  const left = "M196 484C222 468 244 462 262 464C256 540 262 660 268 774C240 773 212 770 188 766C182 680 174 560 196 484Z";
  const right = "M404 484C378 468 356 462 338 464C344 540 338 660 332 774C360 773 388 770 412 766C418 680 426 560 404 484Z";
  const base = `${tee}${soft("M262 470C256 560 262 670 268 772L284 772C276 660 272 560 276 486ZM338 470C344 560 338 670 332 772L316 772C324 660 328 560 324 486Z", "#8f8672", 0.35)}${p(left, top)}${p(right, top)}${sides}${crease(FOLDS, o.shade, 5)}`;
  if (o.extra === "letter") {
    return `${base}${p("M187 736C214 742 240 745 266 746L268 780C240 780 212 778 188 772ZM413 736C386 742 360 745 334 746L332 780C360 780 388 778 412 772Z", `url(#${id}-rib)`, 6)}
      ${p("M234 466C240 458 254 454 264 456C266 484 280 500 288 512L272 524C250 508 238 488 234 466ZM366 466C360 458 346 454 336 456C334 484 320 500 312 512L328 524C350 508 362 488 366 466Z", `url(#${id}-rib)`, 6)}
      ${[556, 612, 668, 718].map((y) => `<circle cx="253" cy="${y}" r="7" fill="${o.tee}" stroke="${INK}" stroke-width="3"/>`).join("")}
      <path d="M348 560V604H376" fill="none" stroke="${INK}" stroke-width="22" stroke-linejoin="round"/><path d="M348 560V604H376" fill="none" stroke="#f4c95d" stroke-width="13"/>`;
  }
  return `${base}${stitch("M254 520C252 600 256 690 260 764M346 520C348 600 344 690 340 764", o.light)}
    ${p("M262 462L226 474L240 534L284 510ZM338 462L374 474L360 534L316 510Z", o.light, 6)}
    ${p("M338 588L386 584L384 638L362 650L340 640Z", top, 5)}${p("M336 582L388 578L387 598L362 608L337 602Z", o.light, 5)}
    ${[560, 620, 680, 736].map((y) => `<circle cx="251" cy="${y}" r="5.5" fill="#f3e2c4" stroke="${INK}" stroke-width="2.5"/>`).join("")}`;
}
