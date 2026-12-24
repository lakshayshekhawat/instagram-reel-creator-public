// Turns a 3D scene file plus its voice track into a page HyperFrames can render.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const inlineJson = (v) => JSON.stringify(v).replace(/</g, "\\u003c");

/** Two or three words at a time, timed by the real word times when there are any. */
export function captionChunks(say, start, end, words = []) {
  const tokens = say.split(/\s+/).filter(Boolean);
  const total = tokens.reduce((n, w) => n + w.length + 1, 0);
  let seen = 0;
  const times = tokens.map((w, i) => {
    const guess = start + (seen / total) * (end - start);
    seen += w.length + 1;
    return words.length === tokens.length ? words[i] : guess;
  });
  const out = [];
  let from = 0;
  tokens.forEach((w, i) => {
    const size = i - from + 1;
    if (/[.!?,]$/.test(w) || size >= 3 || i === tokens.length - 1) {
      out.push({ text: tokens.slice(from, i + 1).join(" "), start: times[from], end: i === tokens.length - 1 ? end + 0.08 : times[i + 1] });
      from = i + 1;
    }
  });
  return out;
}

/** When a headline appears: with the word it belongs to, so it never gives a line away early. */
export function stickerTime(b) {
  if (!b.stickerWord) return b.speechStart + 0.05;
  const count = b.say.split(/\s+/).filter(Boolean).length;
  return b.words?.[b.stickerWord] ?? b.speechStart + (b.stickerWord / count) * (b.speechEnd - b.speechStart);
}

/** scene.beats must already have start, end, speechStart, speechEnd and (optionally) words. */
export function buildStudio3dPage({ scene, buildDir, id, mouth, fps = 30, gsapPath, fontsDir, sfxDir, captions = true }) {
  const assets = path.join(buildDir, "assets");
  for (const d of ["fonts", "sfx"]) fs.mkdirSync(path.join(assets, d), { recursive: true });
  fs.copyFileSync(gsapPath, path.join(assets, "gsap.min.js"));
  for (const f of ["vendor/three.iife.js", "studio3d.js", "screens.js"]) fs.copyFileSync(path.join(HERE, f), path.join(assets, path.basename(f)));
  for (const f of ["Montserrat-Bold.ttf", "Montserrat-ExtraBold.ttf"]) fs.copyFileSync(path.join(fontsDir, f), path.join(assets, "fonts", f));

  const beats = scene.beats;
  const total = Number(beats.at(-1).end.toFixed(3));
  const cues = beats.flatMap((b) => [...(b.sfx ? [[b.start, b.sfx]] : []), ...(b.sfxAt || []).map(([at, f]) => [b.start + at, f])]);
  for (const f of new Set(cues.map((c) => c[1]))) fs.copyFileSync(path.join(sfxDir, f), path.join(assets, "sfx", f));

  const caps = captions ? beats.flatMap((b) => (b.say ? captionChunks(b.say, b.speechStart, b.speechEnd, b.words).map((c) => ({ ...c, who: b.voice })) : [])) : [];
  const stickers = beats.filter((b) => b.sticker);
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1080, height=1920" />
    <title>${esc(scene.title)}</title>
    <script src="assets/gsap.min.js"></script>
    <script src="assets/three.iife.js"></script>
    <script src="assets/studio3d.js"></script>
    <script src="assets/screens.js"></script>
    <style>
      @font-face { font-family: "Montserrat"; src: url("assets/fonts/Montserrat-Bold.ttf") format("truetype"); font-weight: 700; }
      @font-face { font-family: "Montserrat"; src: url("assets/fonts/Montserrat-ExtraBold.ttf") format("truetype"); font-weight: 800; }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body, #root { width: 1080px; height: 1920px; overflow: hidden; background: #070f20; }
      #root { position: relative; font-family: "Montserrat", sans-serif; }
      #stage { position: absolute; inset: 0; width: 1080px; height: 1920px; }
      .cap, .sticker { position: absolute; left: 0; right: 0; text-align: center; opacity: 0; font-weight: 800; }
      .cap { top: 1480px; padding: 0 110px; font-size: 76px; line-height: 1.1; color: #ffd21f; -webkit-text-stroke: 16px #0a0a0a; paint-order: stroke fill; }
      .cap.claude { font-size: 68px; color: #ff9a3d; }
      .cap.narrator { color: #ffffff; }
      .sticker { top: 235px; padding: 0 80px; }
      .sticker span { display: inline-block; font-size: 92px; line-height: 1.04; color: #1a0d04; background: #ffd21f; padding: 20px 38px 22px; border-radius: 18px; transform: rotate(-2deg); box-shadow: 0 14px 0 rgba(0, 0, 0, 0.35); }
      .sticker.long span { font-size: 74px; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="${esc(id)}" data-start="0" data-duration="${total}" data-width="1080" data-height="1920">
      <canvas id="stage" width="1080" height="1920"></canvas>
      ${stickers.map((b, i) => `<div class="sticker${b.sticker.length > 13 ? " long" : ""}" id="st-${i}"><span>${esc(b.sticker)}</span></div>`).join("\n      ")}
      ${caps.map((c, i) => `<div class="cap ${c.who}" id="cap-${i}">${esc(c.text)}</div>`).join("\n      ")}
      <audio id="voice" src="assets/voice.wav" data-start="0" data-duration="${total}" data-track-index="10" data-volume="1"></audio>
      ${cues.map(([at, f], i) => `<audio id="sfx-${i}" src="assets/sfx/${esc(f)}" data-start="${at.toFixed(3)}" data-duration="${Math.min(1.2, total - at).toFixed(3)}" data-track-index="${11 + i}" data-volume="0.4"></audio>`).join("\n      ")}
    </div>
    <script>
      window.__timelines = window.__timelines || {};
      const data = ${inlineJson({ fps, beats, mouth })};
      data.draw = window.Studio3DScreens;
      const studio = window.Studio3D(document.getElementById("stage"), data);
      const tl = gsap.timeline({ paused: true, onUpdate: () => studio.render(tl.time()) });
      tl.to({ k: 0 }, { k: 1, duration: ${total}, ease: "none" }, 0);
      const show = (id, from, to, vars) => {
        tl.set(id, { opacity: 1 }, from);
        tl.from(id, { ...vars, duration: 0.16, ease: "back.out(1.8)", immediateRender: false }, from);
        tl.set(id, { opacity: 0 }, to);
      };
      ${stickers.map((b, i) => `show("#st-${i}", ${stickerTime(b).toFixed(3)}, ${b.end.toFixed(3)}, { scale: 0.6, y: 30 });`).join("\n      ")}
      ${caps.map((c, i) => `show("#cap-${i}", ${c.start.toFixed(3)}, ${c.end.toFixed(3)}, { scale: 0.86, y: 10 });`).join("\n      ")}
      window.__timelines[${inlineJson(id)}] = tl;
      const first = Number(new URLSearchParams(location.search).get("t")) || 0;
      document.fonts.ready.then(() => { tl.time(first); studio.render(tl.time()); });
    </script>
  </body>
</html>
`;
  fs.writeFileSync(path.join(buildDir, "index.html"), html, "utf8");
  return { totalDurationSec: total, sounds: cues.length };
}
