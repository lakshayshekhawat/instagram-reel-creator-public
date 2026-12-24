import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

process.env.REEL_STUDIO_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), "collage-"));
const { buildCollage, cleanCollageBeat, collageDirections, COLLAGE_PROPS, COLLAGE_THEMES, phrases, phraseTimes, withoutSounds } = await import("../lib/collage.mjs");
const { canTalk, HEAD_FILES, miniMeMotion, miniMeSvg, MINI_FACES, MINI_POSES } = await import("../lib/mini-me.mjs");
const { calmCapitals, liveliness } = await import("../lib/media.mjs");
const { BRIEF_OPTIONS } = await import("../lib/guides.mjs");
const { createProject } = await import("../lib/projects.mjs");
const { listStyles } = await import("../lib/styles.mjs");

const beat = (more = {}) => ({ startSec: 0, endSec: 3, speechStartSec: 0.1, speechEndSec: 2.7, spokenLine: "[laugh] Okay, be honest! It broke again.", highlightWord: "honest", prop: "error", propText: ["Oops"], pose: "point", ...more });

test("sound tags are for the voice only", () => {
  assert.equal(withoutSounds("[laugh] Yeah... I thought so."), "Yeah... I thought so.");
  const { html } = buildCollage({ beats: [beat()] });
  assert.doesNotMatch(html, /\[laugh\]/);
});

test("every spoken word is shown once, in order and in time", () => {
  const line = "So it guesses. And guesses. And then... oops! It breaks something else entirely this time.";
  assert.equal(phrases(line).join(" "), line);
  const times = phraseTimes(beat({ spokenLine: line }));
  assert.equal(times[0].start, 0.1);
  assert.ok(Math.abs(times.at(-1).end - 2.7) < 0.01);
  times.slice(1).forEach((t, i) => assert.equal(t.start, times[i].end));
});

test("the cutout is in every scene when chosen, and in none when not", () => {
  const beats = [beat(), beat({ startSec: 3, endSec: 6, prop: "none" })];
  const withMe = buildCollage({ beats, headSrc: (f) => `h/${f}.png` });
  assert.equal(withMe.html.match(/class="mini-me"/g).length, 2);
  assert.doesNotMatch(buildCollage({ beats }).html, /mini-me/);
});

test("every prop, pose and look draws, and text can't break the page", () => {
  for (const themeId of Object.keys(COLLAGE_THEMES)) {
    const beats = COLLAGE_PROPS.map((prop, i) => beat({ prop, propText: ["<b>one</b>", "two"], pose: MINI_POSES[i % MINI_POSES.length], startSec: i * 3, endSec: i * 3 + 3, photo: prop === "photo" ? '<img src="x.jpg" alt="" />' : "" }));
    const { html, timeline } = buildCollage({ beats, themeId, headSrc: (f) => f });
    assert.doesNotMatch(html, /<b>one<\/b>|undefined|NaN/);
    assert.doesNotMatch(timeline.join("\n"), /undefined|NaN|Infinity/);
  }
});

test("the two borrowed looks keep their own paper, story and big head", () => {
  const draw = (themeId, more) => buildCollage({ beats: [beat(more), beat({ startSec: 3, endSec: 6, prop: "none", backdrop: "spyglass", ...more })], themeId, headSrc: (f) => f });
  const notes = draw("field-notes", { prop: "none", backdrop: "spyglass" });
  assert.match(notes.html, /class="spy"/);
  assert.doesNotMatch(draw("field-notes", { prop: "chat", propText: ["hi"], backdrop: "spyglass" }).html, /class="spy"/, "a prop would be hidden behind the binoculars");
  const pad = draw("stop-motion", { prop: "none", backdrop: "gingham" });
  assert.match(pad.html, /class="mini-head"/);
  assert.doesNotMatch(pad.html, /bd-gingham|bd-spyglass/);
  assert.doesNotMatch(pad.timeline.join("\n"), /back\.out|sine|power/, "nothing glides in stop motion");
  assert.doesNotMatch(draw("candy-stripe", { prop: "none", backdrop: "spyglass" }).html, /class="spy"|mini-head/);
  assert.match(collageDirections(true, "field-notes"), /third person/);
  assert.doesNotMatch(collageDirections(true, "candy-stripe"), /third person|legal pad|spyglass/);
});

test("a prop with nothing to say is left out, and old plans become notes", () => {
  const theme = COLLAGE_THEMES["candy-stripe"];
  assert.equal(cleanCollageBeat({ prop: "chat", propText: [] }, 1, 3, theme).prop, "none");
  assert.equal(cleanCollageBeat({ prop: "versus", propText: ["only one"] }, 1, 3, theme).prop, "none");
  assert.deepEqual(cleanCollageBeat({ prop: "versus", propText: ["Frontend ❌", "Server ✅"] }, 1, 3, theme).propText, ["Frontend", "Server"]);
  assert.equal(cleanCollageBeat({ prop: "note", propText: ["hi"], pose: "cheer" }, 1, 3, theme).pose, "point", "raised arms never cover the prop");
  assert.equal(cleanCollageBeat({ prop: "none", pose: "cheer" }, 1, 3, theme).pose, "cheer");
  assert.equal(cleanCollageBeat({ prop: "spaceship" }, 1, 3, theme).prop, "none");
  assert.deepEqual(cleanCollageBeat({ heroSticker: "terminal", headline: "SIX AGENTS" }, 1, 3, theme).propText, ["SIX AGENTS"]);
});

test("the character turns to face a prop on the other side", () => {
  const draw = (flip) => miniMeSvg({ id: "m", pose: "point", face: "smile", headSrc: (f) => f, flip });
  assert.match(draw(false), /translate\(566 470\)/);
  assert.match(draw(true), /translate\(34 470\)/);
});

test("the planner is only offered props the look can draw", () => {
  const offered = BRIEF_OPTIONS["paper-cut"];
  for (const prop of COLLAGE_PROPS.filter((p) => p !== "photo")) assert.ok(offered.includes(prop), prop);
  assert.match(collageDirections(true), /in EVERY beat/);
  assert.doesNotMatch(collageDirections(false), /"pose"/);
});

test("shouted words are spoken normally, abbreviations are kept", () => {
  assert.equal(calmCapitals("Then? FRESH chat! AI has NO idea, so check your API key."), "Then? fresh chat! AI has no idea, so check your API key.");
});

test("excited lines move more than deadpan ones", () => {
  assert.ok(liveliness("high").spread > liveliness("normal").spread);
  assert.ok(liveliness("low").spread < liveliness("", "friendly").spread);
});

test("new paper-cut posts start with the owner in them; only the styles in use are on offer", () => {
  const p = createProject({ title: "New", format: "paper-cut" });
  assert.equal(p.characterOverlay, "alex");
  assert.ok(COLLAGE_THEMES[p.paperTheme]);
  assert.equal(createProject({ title: "Props only", format: "paper-cut", characterOverlay: "none" }).characterOverlay, "none");
  const ids = listStyles().map((s) => s.id).sort();
  assert.deepEqual(ids, ["clean-creator-story", "handwritten-vlog", "loud-zine", "paper-cut-slides", "paper-grid-action", "scrapbook-sticker-character"]);
});

test("phrases break where a person would, and small words never get the big handwriting", () => {
  assert.ok(phrases("Still typing 'still not working' to AI? Do this instead.", "still not working").some((p) => p.includes("'still not working'")));
  for (const p of phrases("Send this to a friend building their first app with AI today please.").slice(0, -1)) assert.doesNotMatch(p, / (a|the|to|of|with|their)$/);
  const { html } = buildCollage({ beats: [beat({ spokenLine: "App with AI.", highlightWord: "nothing here" })] });
  assert.doesNotMatch(html, /cw-hot">with/);
});

test("every face draws a real picture, old plans keep working, and only fitting faces talk", () => {
  const names = (face, flip) => [...miniMeSvg({ id: "m", face, flip, headSrc: (f) => f }).matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  for (const face of [...MINI_FACES, "smile", "grin", "done", "nonsense"]) for (const f of names(face, false)) assert.ok(HEAD_FILES.includes(f), f);
  assert.deepEqual(names("look", false), ["right"]);
  assert.deepEqual(names("look", true), ["left"]);
  assert.deepEqual(names("done", false), ["eyeroll"]);
  assert.deepEqual(names("eyerolling", false), ["eyeroll"]);
  assert.deepEqual(names("excited", false), ["excited", "open"]);
  assert.ok(canTalk("smile") && !canTalk("eyeroll"));
  const tl = miniMeMotion({ id: "m", pose: "wave", start: 0, speechStart: 0.1, speechEnd: 2, end: 2.3, talks: true });
  const mouth = tl.filter((l) => l.includes("mm-open"));
  assert.equal(mouth.length % 2, 0);
  assert.match(mouth.at(-1), /opacity: 0/, "the mouth ends closed");
});

test("every look has a real outfit, and each outfit draws in every pose", async () => {
  const { OUTFITS, OUTFIT_NAMES } = await import("../lib/mini-me-clothes.mjs");
  for (const t of Object.values(COLLAGE_THEMES)) assert.ok(OUTFITS[t.outfit], t.label);
  for (const outfit of OUTFIT_NAMES) for (const pose of MINI_POSES) {
    const svg = miniMeSvg({ id: "m", pose, outfit, headSrc: (f) => f });
    assert.doesNotMatch(svg, /undefined|NaN/, `${outfit} ${pose}`);
    for (const [, ref] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(svg.includes(`id="${ref}"`), ref);
  }
});

test("photo clothes draw in every pose and direction, and never mix with the drawn ones", async () => {
  const { PHOTO_OUTFITS } = await import("../lib/mini-me-photo.mjs");
  for (const t of Object.values(COLLAGE_THEMES)) for (const n of t.photoOutfits) assert.ok(PHOTO_OUTFITS[n], n);
  for (const outfit of Object.keys(PHOTO_OUTFITS)) for (const pose of MINI_POSES) for (const flip of [false, true]) {
    const svg = miniMeSvg({ id: "m", pose, outfit, flip, headSrc: (f) => f, clothesSrc: (p) => `${p}.png` });
    assert.doesNotMatch(svg, /undefined|NaN|m-denim|m-top/, `${outfit} ${pose}`);
    assert.equal((svg.match(/href="body\.png"/g) || []).length, 1);
    for (const side of ["l", "r"]) assert.match(svg, new RegExp(`mm-arm-${side}`));
  }
  assert.match(miniMeSvg({ id: "m", outfit: "knit", headSrc: (f) => f }), /m-denim/);
});

test("real hands are used when their pictures exist, and drawn ones when they don't", () => {
  const draw = (hands, outfit) => miniMeSvg({ id: "m", pose: "point", outfit, headSrc: (f) => f, clothesSrc: (p) => (p.startsWith("hand-") && !hands ? "" : `${p}.png`) });
  for (const outfit of ["tan", "gym"]) {
    assert.match(draw(true, outfit), /href="hand-point\.png"/);
    assert.doesNotMatch(draw(false, outfit), /hand-point|href=""/);
    assert.match(draw(false, outfit), /url\(#m-skin\)/);
  }
});

test("a post keeps its photo outfit, gym posts wear gym clothes, and missing pictures mean drawn clothes", async () => {
  const { pickPhotoOutfit, PHOTO_PARTS } = await import("../lib/mini-me-photo.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clothes-"));
  const add = (n) => PHOTO_PARTS.forEach((p) => fs.writeFileSync(path.join(dir, `${n}-${p}.png`), "x"));
  assert.equal(pickPhotoOutfit({ dir, choices: ["tan", "white"], seed: "a", text: "my gym day" }), "");
  add("tan"); add("white"); add("gym");
  fs.writeFileSync(path.join(dir, "peach-body.png"), "x");
  const pick = (seed, text = "") => pickPhotoOutfit({ dir, choices: ["tan", "white", "peach"], seed, text });
  assert.equal(pick("post-1"), pick("post-1"));
  assert.deepEqual([...new Set(["a", "b", "c", "d", "e"].map((s) => pick(s)))].sort(), ["tan", "white"]);
  assert.equal(pick("a", "How much protein I eat"), "gym");
  fs.rmSync(dir, { recursive: true, force: true });
});
