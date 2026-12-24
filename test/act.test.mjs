import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.REEL_STUDIO_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), "act-"));
const { buildCollage, cleanCollageBeat, COLLAGE_THEMES } = await import("../lib/collage.mjs");
const { ACT_KINDS, ACT_RULES, carriesLine, cleanAct, hostBox, settleAct, WORDS_ZONE, wordTime } = await import("../lib/act.mjs");
const { artOf, findObject, OBJECTS, tidyArranged } = await import("../lib/real-art.mjs");
const { arrangeConfig, engineOrder, runWithAi } = await import("../lib/ai-router.mjs");
const { SCREEN_REFS } = await import("../lib/screen-refs.mjs");
const { keepApprovedWords } = await import("../lib/approved-words.mjs");
const { buildDirection, guideRules } = await import("../lib/guides.mjs");
const { planChanges } = await import("../lib/changes.mjs");

const beat = (act, more = {}) => ({ startSec: 0, endSec: 4, speechStartSec: 0, speechEndSec: 3.4, spokenLine: "He checks the numbers, then he sends the app.", highlightWord: "numbers", prop: "none", propText: [], pose: "point", face: "excited", backdrop: "desk", act, ...more });
const build = (beats, more = {}) => buildCollage({ beats, themeId: "real-places", headSrc: (f) => `${f}.png`, stickerSrc: (s) => `${s}.png`, ...more });
const later = (act, more = {}) => [beat({ host: { size: "normal" }, items: [] }), beat(act, { startSec: 4, endSec: 8, speechStartSec: 4, speechEndSec: 7.4, ...more })];
const SAMPLE = { object: { object: "monitor", text: ["who said it?"] }, poster: { text: ["HOUSE RULES", "3 HOURS"], big: "3 HOURS", ring: true }, stamp: { text: ["No"] }, label: { text: ["Hello there"] }, bubble: { text: ["Hi"] }, pages: {}, emoji: { emoji: "🎯" } };

test("every kind of piece draws, with and without a host, and every move is after the start", () => {
  for (const kind of ACT_KINDS) for (const headSrc of [(f) => f, null]) {
    const made = build(later({ host: { size: "small", side: "left" }, items: [{ kind, ...SAMPLE[kind], on: "numbers", then: { on: "sends", x: 70, hide: true } }] }), { headSrc });
    assert.ok(/class="ac[ "]/.test(made.html), kind);
    assert.doesNotMatch(made.html + made.timeline.join("\n"), /undefined|NaN|Infinity|repeat: -1/, kind);
    for (const m of made.timeline.join("\n").matchAll(/, (-[\d.]+)\);/g)) assert.fail(`${kind}: ${m[1]}`);
  }
});

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
test("whatever is asked for, no text lands on the face, on the spoken words, on other text or outside the frame", () => {
  let seed = 7; const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
  for (let n = 0; n < 60; n++) {
    const kinds = ["poster", "label", "bubble", "stamp"], items = Array.from({ length: 1 + rnd(3) }, () => ({ kind: kinds[rnd(4)], text: ["Some words here", "and more of them"], x: rnd(100), y: rnd(100), w: 20 + rnd(60) }));
    const act = cleanAct({ host: { size: ["big", "normal", "small", "off"][rnd(4)], side: ["left", "center", "right"][rnd(3)] }, items });
    if (!act) continue;
    const { pieces } = settleAct(act), host = hostBox(act.host), boxes = pieces.map(({ item, m }) => ({ kind: item.kind, x: (item.x / 100) * 1080 - m.w / 2, y: (item.y / 100) * 1920 - m.h / 2, w: m.w, h: m.h }));
    boxes.forEach((b, i) => {
      assert.ok(b.x > 0 && b.x + b.w < 1080 && b.y > 0 && b.y + b.h < 1920, "in the frame");
      assert.ok(overlap(b, WORDS_ZONE) < b.w * b.h * 0.03, "off the spoken words");
      if (host) assert.ok(overlap(b, host.head) <= Math.min(b.w * b.h, host.head.w * host.head.h) * 0.061, "off the face");
      if (b.kind !== "stamp") boxes.slice(0, i).filter((x) => x.kind !== "stamp").forEach((x) => assert.ok(overlap(b, x) <= Math.min(b.w * b.h, x.w * x.h) * 0.041, "off other text"));
    });
  }
});

test("a piece lands on its word", () => {
  const b = beat(null), at = wordTime(b, "sends", 99);
  assert.ok(at > 1.5 && at < 3.4, String(at));
  assert.equal(wordTime(b, "banana", 99), 99);
});

test("the spoken words are only left off when the scene shows them", () => {
  const poster = [{ kind: "poster", text: ["This rule wants", "3 HOURS of coding"] }];
  assert.equal(cleanAct({ captions: "off", items: poster }, { line: "This rule wants years of coding." }).captions, false);
  assert.equal(cleanAct({ captions: "off", items: poster }, { line: "Nobody ever explained the invoice." }).captions, true);
  assert.equal(carriesLine([], ""), false);
});

test("the opening keeps the host and one poster, and stands finished on the first frame", () => {
  const act = cleanAct({ host: { size: "off" }, items: [{ kind: "object", object: "laptop" }, { kind: "poster", text: ["A"] }, { kind: "poster", text: ["B"] }] }, { first: true });
  assert.deepEqual([act.host.size, act.items.map((x) => x.text[0])], ["normal", ["A"]]);
  assert.doesNotMatch(build([beat(act)]).timeline.join("\n"), /from\("#(ac-0-0|mm0)"/);
});

test("in a second scene at the same place, what stands there doesn't arrive again", () => {
  const act = { host: { size: "small", side: "left" }, items: [{ kind: "poster", text: ["Same"], x: 60 }] };
  const beats = [beat({ host: { size: "normal" }, items: [] }), beat(act, { startSec: 4, endSec: 8 }), beat({ ...act, items: [...act.items, { kind: "stamp", text: ["Done"] }] }, { startSec: 8, endSec: 12 })];
  const tl = build(beats).timeline.join("\n");
  assert.match(tl, /from\("#ac-1-0"/); assert.doesNotMatch(tl, /from\("#(ac-2-0|mm2)", \{ [xys]/); assert.match(tl, /from\("#ac-2-1"/);
});

test("the arrangement survives cleaning twice, counts as a change and is counted as shown", () => {
  const th = COLLAGE_THEMES["real-places"], raw = beat({ captions: "off", host: { size: "off" }, items: [{ kind: "object", object: "cat" }, { kind: "emoji", emoji: "🎯" }] });
  const once = cleanCollageBeat(raw, 1, 3, th);
  assert.deepEqual(cleanCollageBeat(once, 1, 3, th).act, once.act);
  assert.ok(planChanges({ beats: [{ spokenLine: "x" }] }, { beats: [{ spokenLine: "x", act: raw.act }] }).length);
  assert.deepEqual([artOf([once]).objects, artOf([once]).stickers], [["cat"], ["🎯"]]);
});

test("an arranged reel is left alone but for the owner's rules", () => {
  const recent = { places: ["corkboard", "desk"], objects: ["cat"], stickers: [], machine: [], caller: [] };
  const act = (items = []) => ({ host: { size: "normal" }, items }), out = tidyArranged([
    { spokenLine: "Hi.", backdrop: "corkboard", act: act([{ kind: "poster", text: ["Hi"] }]) }, { spokenLine: "Two.", backdrop: "desk", act: act([{ kind: "object", object: "cat" }]) },
    { spokenLine: "Three.", backdrop: "desk", act: act() }, { spokenLine: "Four.", backdrop: "corkboard", act: act() }], { recent });
  assert.equal(out[0].backdrop, "room"); assert.equal(out[3].backdrop, "room", "the callback keeps its place");
  assert.equal(out[1].backdrop, out[2].backdrop); assert.notEqual(out[1].backdrop, "desk");
  assert.deepEqual(out.map((b) => b.act.items.length), [1, 1, 0, 0], "nothing is added");
});

test("a line may be split into scenes, but not one word may change", () => {
  const p = { format: "paper-cut", scriptLocked: true, storyPrompt: "One thing. Then another.\nThe end." };
  const plan = (lines) => ({ beats: lines.map((spokenLine) => ({ spokenLine })) });
  assert.equal(keepApprovedWords(p, plan(["One thing.", "Then another.", "The end."])).beats.length, 3);
  assert.deepEqual(keepApprovedWords(p, plan(["One thing.", "And another.", "The end."])).beats.map((b) => b.spokenLine), ["One thing. Then another.", "The end."]);
});

test("Claude arranges Real places reels only, a pick for the post wins, and a failure never becomes another AI", async () => {
  const cfg = { mode: "auto", geminiApiKey: "k", claudeBackup: false, claudeModel: "sonnet", arrangeBy: "opus" }, post = { format: "paper-cut", paperTheme: "real-places" };
  const mine = arrangeConfig(cfg, post);
  assert.deepEqual([engineOrder(mine), mine.claudeModel, mine.strictAi], [["claude"], "opus", true]);
  assert.deepEqual(engineOrder(arrangeConfig(cfg, { ...post, paperTheme: "field-notes" })), ["gemini"]);
  assert.deepEqual(engineOrder(arrangeConfig(cfg, { ...post, buildWith: { ai: "gemini", model: "auto" } })), ["gemini"], "the automatic fix never spends Claude");
  assert.deepEqual(engineOrder(arrangeConfig({ ...cfg, arrangeBy: "same" }, post)), ["gemini"]);
  assert.deepEqual(engineOrder(arrangeConfig({ ...cfg, mode: "offline" }, post)), []);
  await assert.rejects(runWithAi(mine, async () => { throw new Error("limit"); }, { status: () => ({ installed: true, signedIn: true }) }), (e) => e.reasons.length === 1);
});

test("whoever arranges gets the rules, and the brief's pictures only as ideas", () => {
  assert.match(ACT_RULES, /ONE main thing per scene/);
  assert.match(buildDirection({ format: "paper-cut", scriptLocked: true }, { arranged: true }), /2 or 3 beats/);
  assert.match(buildDirection({ format: "paper-cut", scriptLocked: true }), /one beat or slide per line/);
});

test("what the first Opus reel got wrong: a label sticks to the screen, short screen lines stay whole, no hand leaves the frame", () => {
  const act = cleanAct({ host: { size: "off" }, items: [{ kind: "object", object: "monitor", text: ["MY DEMO", "[ START ]"], x: 50, y: 60, w: 78 }, { kind: "label", text: ["FAKE"], x: 60, y: 58, w: 36 }] });
  const label = settleAct(act).pieces[1].item;
  assert.deepEqual([label.x, label.y], [60, 58]);
  const px = Number(build(later(act)).html.match(/id="ac-1-0-t1" style="font-size:([\d.]+)px/)[1]);
  assert.ok(px * 0.6 * "> [ START ]".length <= 560, String(px));
  for (const side of ["left", "right"]) { const h = hostBox({ size: "normal", side, wide: true }); assert.ok(h.left >= 0 && h.left + h.w <= 1080); }
  const lost = cleanAct({ host: { size: "off" }, items: [{ kind: "object", object: "odd thing" }, { kind: "label", text: ["START"] }] });
  assert.ok(settleAct(lost).host, "a missing photo never leaves an empty scene");
  assert.equal(settleAct(lost, { "odd thing": { w: 100, h: 100 } }).host, null);
});

test("a scene without the host never starts empty", () => {
  const act = cleanAct({ host: { size: "off" }, items: [{ kind: "label", text: ["START"], on: "sends" }, { kind: "object", object: "cardboard", on: "app" }] });
  assert.match(build(later(act)).timeline.join("\n"), /from\("#ac-1-1", \{[^}]*\}, 4\.04\)/);
});

const { buildSlides, cleanSlide, SLIDE_RULES } = await import("../lib/cut-slides.mjs");
const { listStyles, getStyle } = await import("../lib/styles.mjs");
const { castBox } = await import("../lib/act.mjs");

test("a person from the photos can be arranged too, beside their bobblehead", () => {
  const shots = [{ src: "a.png", width: 500, height: 900 }], act = { host: { size: "normal", side: "left" }, items: [{ kind: "label", text: ["Stylist"], x: 15, y: 80, on: "sends" }] };
  const made = buildCollage({ beats: later(act).map((b) => ({ ...b, shots })), themeId: "real-places", bobble: { src: "h.png", width: 200, height: 260, skin: "#b98468" } });
  assert.match(made.html, /class="me cast boxed" style="left:\d+px/); assert.match(made.html, /ac-label/);
  const alone = buildCollage({ beats: later({ host: { size: "off" }, items: [{ kind: "object", object: "laptop" }] }), themeId: "real-places" });
  assert.match(alone.html, /id="cs-1" class="[^"]*has-me/, "the words stay above the picture when nobody is in the scene");
  assert.ok(castBox({ size: "big", side: "left" }, shots, true).left >= 334, "never on the bobblehead");
  const label = made.html.match(/id="ac-1-0" style="left:(-?\d+)px;top:(\d+)px;width:(\d+)px;height:(\d+)px/).slice(1).map(Number);
  assert.ok(overlap({ x: label[0], y: label[1], w: label[2], h: label[3] }, { x: 24, y: 1230, w: 310, h: 600 }) < label[2] * label[3] * 0.04);
  assert.doesNotMatch(made.timeline.join("\n"), /undefined|NaN/);
});

test("Claude arranges paper-cuts only when the owner switches it on; carousels stay on Gemini", () => {
  const cfg = { mode: "auto", geminiApiKey: "k", geminiModel: "auto", claudeBackup: false, claudeModel: "sonnet", arrangeBy: "opus" };
  const mine = { format: "paper-cut", paperTheme: "real-places" }, friend = { ...mine, characterOverlay: "photos" };
  for (const post of [mine, friend]) {
    const by = arrangeConfig(cfg, post);
    assert.deepEqual([engineOrder(by), by.claudeModel], [["claude"], "opus"]);
    assert.deepEqual(engineOrder(arrangeConfig({ ...cfg, arrangeBy: "gemini" }, post)), ["gemini"]);
    assert.deepEqual(engineOrder(arrangeConfig({ ...cfg, mode: "claude", arrangeBy: "gemini" }, post)), ["gemini"], "the switch wins over the general setting");
    assert.deepEqual(engineOrder(arrangeConfig({ ...cfg, arrangeBy: "gemini" }, { ...post, buildWith: { ai: "claude", model: "opus" } })), ["claude"], "one post can still differ");
  }
  assert.deepEqual(engineOrder(arrangeConfig({ ...cfg, arrangeBy: undefined }, mine)), ["gemini"], "never by default");
  assert.deepEqual(engineOrder({ mode: "auto", geminiApiKey: "k" }), ["gemini"]);
  assert.deepEqual(engineOrder(arrangeConfig(cfg, { format: "carousel" })), ["gemini"]);
  assert.deepEqual(engineOrder(arrangeConfig(cfg, { format: "carousel", buildWith: { ai: "claude", model: "opus" } })), ["claude"]);
});

test("a script from the button asks for a comment word, a save and a share; a planned script keeps its brief's ending", async () => {
  const { generateStructuredScriptWithAi } = await import("../lib/gemini.mjs"), { CHECKS } = await import("../lib/reviewer.mjs");
  const sent = async (more) => { let text = ""; const real = globalThis.fetch; globalThis.fetch = async (_, o) => { text += String(o?.body || ""); throw new Error("stop"); }; try { await generateStructuredScriptWithAi({ ai: { kind: "gemini", apiKey: "k", model: "gemini-x", exact: true }, idea: "x", format: "carousel", ...more }); } catch {} finally { globalThis.fetch = real; } return text; };
  const own = await sent({}), planned = await sent({ brief: "1. say hi" });
  assert.match(own, /comment ONE simple word/); assert.match(own, /save the post, and to share it/); assert.match(own, /To send: /); assert.match(own, /nothing after them/);
  assert.doesNotMatch(planned, /comment ONE simple word|To send: /);
  assert.doesNotMatch(CHECKS.ask, /never a comment/, "the final check must not fail what the owner asked for");
});

test("a character picture the owner added is cut out and placed; a missing one is left out, never searched for", async () => {
  const { charactersText, ensureCharacter, listCharacters } = await import("../lib/characters.mjs"), { ensureObjects } = await import("../lib/object-search.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chars-")), buildDir = path.join(dir, "b");
  assert.match(charactersText(dir), /none have been added/);
  fs.writeFileSync(path.join(dir, "Joey_eating Pizza.JPG"), "x"); fs.writeFileSync(path.join(dir, "notes.txt"), "x");
  assert.deepEqual(listCharacters(dir).map((c) => c.name), ["joey eating pizza"]);
  assert.match(charactersText(dir), /"character: joey eating pizza"/);
  const act = cleanAct({ host: { size: "off" }, items: [{ kind: "object", object: "Character: Joey eating pizza", x: 50, y: 58, w: 40 }, { kind: "object", object: "character: Ross" }] });
  assert.equal(act.items[0].object, "character joey eating pizza", "not swapped for the library's pizza");
  const cutouts = async (p, [m]) => { const file = path.join(p.dir, `${m.id}.png`); fs.writeFileSync(file, "png"); return new Map([[m.id, { file, width: 600, height: 900 }]]); };
  const never = async () => { throw new Error("no search"); };
  const opts = { config: { geminiApiKey: "k", mode: "gemini" }, buildDir, dir: path.join(dir, "o"), fetchFn: never };
  const objects = await ensureObjects(act.items, { ...opts, character: (n, o) => ensureCharacter(n, { ...o, dir, cutouts }) });
  assert.deepEqual([objects["character joey eating pizza"].w, act.items[1].object], [600, ""]);
  assert.ok(fs.existsSync(path.join(buildDir, path.basename(objects["character joey eating pizza"].src))));
  assert.equal(settleAct(act, objects).pieces.length, 1);
  const photo = await ensureCharacter("character: joey eating pizza", { dir, cutouts: async () => new Map(), print: async () => ({ width: 848, height: 600 }) });
  assert.match(photo.file, /-photo\.png$/); assert.equal(await ensureCharacter("character: ../x", { dir }), null);
  assert.match(buildDirection({ format: "carousel", styleId: "paper-cut-slides" }), /CHARACTER PICTURES/); assert.doesNotMatch(buildDirection({ format: "reel" }), /CHARACTER PICTURES/);
});

test("pop references reach the plan, the script and the scenes, and never Indian-language ones", async () => {
  for (const rules of [ACT_RULES, SLIDE_RULES]) { assert.match(rules, /POP REFERENCES/); assert.match(rules, /THE TEST: point to one specific, famous moment/); assert.match(rules, /Never a Hindi/); }
  const guide = guideRules("virality"), editing = guideRules("editing");
  assert.match(guide, /pop reference/); assert.match(guide, /Never Hindi/); assert.match(guide, /so the video loops/, "the guide isn't cut off at its limit");
  assert.match(editing, /show, film or song/);
  const { generateStructuredScriptWithAi } = await import("../lib/gemini.mjs");
  const sent = async (brief) => { let text = ""; const real = globalThis.fetch; globalThis.fetch = async (_, o) => { text += String(o?.body || ""); throw new Error("stop"); }; try { await generateStructuredScriptWithAi({ ai: { kind: "gemini", apiKey: "k", model: "gemini-x", exact: true }, idea: "x", format: "carousel", brief }); } catch {} finally { globalThis.fetch = real; } return text; };
  assert.match(await sent(""), /POP REFERENCE: if one passes/); assert.doesNotMatch(await sent("1. say hi"), /POP REFERENCE: if one passes/);
  for (const r of SCREEN_REFS) if (r.object) { assert.ok(OBJECTS[r.object], r.object); assert.ok(fs.existsSync(new URL(`../lib/real-art/${r.object}.webp`, import.meta.url)), r.object); }
  assert.equal(findObject("spinning top"), "spinningtop");
});

test("paper-cut slides: calm first slide, whole words, nothing outside the page or on the face", () => {
  const slides = [
    { headline: "Your demo looks finished", highlightWord: "finished", body: "", backdrop: "corkboard", pose: "shrug", face: "confused", act: { captions: "off", host: { size: "off" }, items: [{ kind: "poster", text: ["YOUR DEMO LOOKS", "FINISHED"], big: "FINISHED", ring: true, x: 40, y: 25 }, { kind: "object", object: "cat" }] } },
    { headline: "Label every part", highlightWord: "label", body: "Works, fake, or not decided yet.", backdrop: "nowhere", pose: "think", face: "look", act: { host: { size: "small", side: "right" }, items: [{ kind: "label", text: ["FAKE"], x: 78, y: 62, w: 40 }, { kind: "pages" }] } },
    { headline: "No plan came for this one" }];
  const { html, css } = buildSlides({ slides, art: (f) => f, headSrc: (f) => f });
  assert.equal(html.match(/class="clip slide-frame/g).length, 3);
  assert.equal(html.match(/mini-me/g).length, 3); assert.doesNotMatch(html, /cat\.webp|undefined|NaN/);
  assert.match(html, /Works, fake, or not decided yet\./); assert.match(css, /ac-poster/);
  for (const m of html.matchAll(/id="ac-\d-\d" style="left:(-?\d+)px;top:(-?\d+)px;width:(\d+)px;height:(\d+)px/g)) { const [x, y, w, h] = m.slice(1).map(Number); assert.ok(x >= 0 && x + w <= 1080 && y >= 0 && y + h <= 1350); }
  assert.equal(cleanSlide(slides[1], 1).pose, "hips"); assert.match(SLIDE_RULES, /1080 x 1350/);
  assert.equal(getStyle("paper-cut-slides").slidesOnly, true); assert.ok(listStyles().some((s) => s.id === "paper-cut-slides"));
});

test("a scene arranged without anyone in it gets no extra photo, and a poster headline comes before its supporting line", async () => {
  const { useEveryPhoto } = await import("../lib/photo-plan.mjs");
  const beats = [{ spokenLine: "One.", mediaIds: ["a"], act: { host: { size: "normal" } } }, { spokenLine: "Two.", mediaIds: [], act: { host: { size: "off" } } }, { spokenLine: "Three.", mediaIds: [], act: { host: { size: "big" } } }];
  const { plan, left } = useEveryPhoto({ beats }, [{ id: "a" }, { id: "b" }], { fill: true });
  assert.deepEqual([plan.beats[1].mediaIds, plan.beats[2].mediaIds, left], [[], ["b"], []]);
  const { html } = buildSlides({ slides: [{ headline: "Looks finished", body: "And that is why they launch.", act: { captions: "off", items: [{ kind: "poster", text: ["LOOKS", "FINISHED"] }] } }], art: (f) => f, headSrc: (f) => f });
  assert.ok(html.indexOf("FINISHED") < html.indexOf("And that is why they launch.")); assert.equal(html.match(/that is why/g).length, 1);
  const twice = buildSlides({ slides: [{ headline: "One" }, { headline: "Say this", body: "\"This works. This is fake.\"", act: { host: { size: "off" }, items: [{ kind: "poster", text: ["THIS WORKS.", "This is fake."] }] } }], art: (f) => f, headSrc: (f) => f }).html;
  assert.doesNotMatch(twice, /sl-body/, "a sentence on the poster is not repeated above it");
});

test("an arranged reel about someone else gets emoji on the words they show, never in the opening or twice", async () => {
  const { addEmoji } = await import("../lib/rides.mjs");
  const act = () => ({ host: { size: "normal", side: "right" }, items: [] }), line = "She sits on a laptop.";
  const beats = addEmoji([line, line, line, "Nothing here.", "Nor here.", "Or here."].map((spokenLine) => ({ spokenLine, act: act() })));
  const got = beats.map((b) => b.act.items.length);
  assert.deepEqual([got[0], got[3]], [0, 0]); assert.ok(got.reduce((a, b) => a + b, 0) >= 1);
  const all = beats.flatMap((b) => b.act.items); assert.equal(new Set(all.map((x) => x.emoji)).size, all.length);
  assert.ok(all.every((x) => line.toLowerCase().includes(x.on.toLowerCase())));
});

test("nothing to read and no emoji stands behind a person from the photos, and a stamp follows its poster", () => {
  const cast = castBox({ size: "big", side: "center" }, [{ src: "a.png", width: 700, height: 1100 }], true);
  const act = cleanAct({ host: { size: "big", side: "center" }, items: [{ kind: "poster", text: ["HI, THIS IS", "RIYA"], big: "RIYA", x: 38, y: 48, w: 46 }, { kind: "stamp", text: ["HER CORNER"], x: 38, y: 50, w: 40 }, { kind: "emoji", emoji: "🎂", x: 80, y: 44, w: 22 }] }, { line: "This is her little corner." });
  const { pieces } = settleAct({ ...act, captions: true, cast, block: [{ x: 24, y: 1230, w: 310, h: 600 }] });
  const box = ({ item, m }) => ({ x: item.x * 10.8 - m.w / 2, y: item.y * 19.2 - m.h / 2, w: m.w, h: m.h });
  for (const p of pieces) { const b = box(p); assert.ok(b.x >= 0 && b.x + b.w <= 1080, "whole"); assert.ok(overlap(b, cast.body) <= b.w * b.h * 0.11, `${p.item.kind} is hidden`); }
  const of = (k) => pieces.find((p) => p.item.kind === k);
  const block = [{ x: 24, y: 1230, w: 310, h: 600 }], framed = castBox({ size: "normal", side: "right" }, [{ html: "<img>" }], true);
  const shoes = settleAct({ ...cleanAct({ host: { size: "normal", side: "right" }, items: [{ kind: "object", object: "heels", x: 70, y: 48, w: 30 }] }), captions: true, cast: framed, block }).pieces[0];
  assert.ok(shoes && overlap(box(shoes), framed.body) <= box(shoes).w * box(shoes).h * 0.21, "an object is not hidden by a framed photo");
  const time = settleAct({ ...cleanAct({ host: { size: "off" }, items: [{ kind: "object", object: "clock", x: 52, y: 55, w: 66 }, { kind: "emoji", emoji: "⏰", x: 76, y: 42, w: 20 }] }), captions: true, block }).pieces;
  if (time[1]) assert.ok(overlap(box(time[0]), box(time[1])) <= box(time[1]).w ** 2 * 0.16, "an emoji is not on the object");
  if (time[1]) assert.ok(box(time[1]).x + box(time[1]).w <= 1080, "an emoji is whole");
  assert.ok(of("emoji")); if (of("poster") && of("stamp")) assert.ok(overlap(box(of("poster")), box(of("stamp"))) > 0);
});

test("a new carousel gets emoji on about half its slides, never on the first", async () => {
  const { slidesWithEmoji } = await import("../lib/cut-slides.mjs");
  const act = () => ({ host: { size: "small", side: "left" }, items: [] });
  const slides = slidesWithEmoji([{ headline: "Send your plan", act: act() }, { headline: "Save the plan", act: act() }, { headline: "Say nothing here", act: act() }, { headline: "Send this", body: "To a friend.", act: act() }]);
  assert.deepEqual(slides.map((s) => s.act.items.length), [0, 1, 0, 1]);
  const { html } = buildSlides({ slides, art: (f) => f, headSrc: (f) => f, stickerSrc: () => "e.png" });
  assert.equal(html.match(/e\.png/g).length, 2);
  const same = slidesWithEmoji([1, 2, 3, 4].map(() => ({ headline: "Nothing", backdrop: "corkboard", act: act() })));
  assert.ok(new Set(same.map((s) => s.backdrop)).size >= 3); assert.equal(same[0].backdrop, same[3].backdrop);
  const split = buildSlides({ slides: [{ headline: "Looks done", body: "That is why they launch.", act: { captions: "off", items: [{ kind: "poster", text: ["LOOKS DONE", "That is why", "they launch."] }] } }], art: (f) => f, headSrc: (f) => f }).html;
  assert.equal(split.match(/they launch/g).length, 1, "a line split over the poster is not printed again");
});
