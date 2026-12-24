import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

process.env.REEL_STUDIO_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), "rides-"));
const { buildCollage, cleanCollageBeat, collageDirections, COLLAGE_THEMES } = await import("../lib/collage.mjs");
const { cleanStickers, inventive, launchAt, photoRide, RIDES, rideFile } = await import("../lib/rides.mjs");
const { creditedCaption, EMOJI_CREDIT, emojiCode, ensureEmoji } = await import("../lib/emoji.mjs");
const { formatScript, isLabelled, nameSpeakers, parseScript, spokenText } = await import("../lib/script-format.mjs");
const { keepApprovedWords, ownerWords } = await import("../lib/approved-words.mjs");
const { estimateDialogueDuration, parseScriptLinesForUi } = await import("../lib/local-ai.mjs");
const { cleanBrief } = await import("../lib/guides.mjs");
const { scriptFromBrief } = await import("../lib/planner.mjs");
const { planChanges } = await import("../lib/changes.mjs");
const { typedScript } = await import("../lib/photo-plan.mjs");

const beat = (more = {}) => ({ startSec: 0, endSec: 4, speechStartSec: 0, speechEndSec: 3.2, spokenLine: "He shops for a time machine.", highlightWord: "time machine", prop: "timemachine", propText: ["3 years ago"], pose: "cheer", ...more });
const SCRIPT = "Scene 1: He climbs into a time machine.\nNarrator: So he shops for a time machine.\n\nScene 2: He looks at us.\nAlex: I can explain.";

test("the host sits inside a ride and leaves before the scene ends", () => {
  for (const themeId of Object.keys(COLLAGE_THEMES)) for (const prop of RIDES) {
    if (themeId === "real-places" && prop === "timemachine") continue; // there it is a phone booth: test/places.test.mjs
    const { html, timeline } = buildCollage({ beats: [beat({ prop })], themeId, headSrc: (f) => f });
    assert.match(html, /ride-back[\s\S]*class="rider"[\s\S]*mini-me[\s\S]*ride-front/, "between the back and the front");
    assert.doesNotMatch(html, /mini-head|class="prw"|undefined|NaN/);
    assert.doesNotMatch(timeline.join("\n"), /y: 620|undefined|NaN|Infinity/, "he comes in with the ride, not on his own");
  }
  for (const b of [beat(), beat({ endSec: 1.6, speechEndSec: 1.5 })]) assert.ok(launchAt(b) + 0.6 <= b.endSec + 0.001);
  assert.equal(cleanCollageBeat(beat(), 1, 3, COLLAGE_THEMES["field-notes"]).pose, "cheer");
  assert.doesNotMatch(buildCollage({ beats: [beat()], themeId: "field-notes" }).html, /class="rider"/, "without a host it goes empty");
  assert.match(buildCollage({ beats: [beat({ shots: [{ src: "c.png", width: 400, height: 900 }] })], themeId: "field-notes" }).html, /class="rider"><img src="c\.png"/);
});

test("stickers are emoji only, three at most, and never on a ride", () => {
  assert.deepEqual(cleanStickers(["🚀 launch", "<b>", "👨‍💻", "🇮🇳", "☕"]), ["🚀", "👨‍💻", "🇮🇳"]);
  assert.match(buildCollage({ beats: [beat({ prop: "note", stickers: ["🚀"] })] }).html, /class="stk stk-0"[^>]*>🚀/);
  assert.doesNotMatch(buildCollage({ beats: [beat({ stickers: ["🚀"] })] }).html, /class="stk/);
  assert.match(collageDirections(true, "field-notes"), /timemachine[\s\S]*"stickers"/);
  assert.deepEqual(planChanges({ beats: [{ stickers: [] }] }, { beats: [{ stickers: ["🚀"] }] }), ["Scene 1: new drawing."]);
});

test("scene notes and names are never spoken, shown, timed or counted", () => {
  assert.deepEqual(parseScript(SCRIPT).map((l) => [l.speaker, l.say]), [["narrator", "So he shops for a time machine."], ["alex", "I can explain."]]);
  assert.equal(spokenText(SCRIPT), "So he shops for a time machine.\nI can explain.");
  const plan = keepApprovedWords({ format: "paper-cut", scriptLocked: true, storyPrompt: SCRIPT }, { beats: [{ spokenLine: "Narrator: x" }, { spokenLine: "y" }] });
  assert.deepEqual(plan.beats.map((b) => [b.spokenLine, b.speaker, b.sceneNote]), [["So he shops for a time machine.", "narrator", "He climbs into a time machine."], ["I can explain.", "alex", "He looks at us."]]);
  assert.doesNotMatch(plan.narrationScript, /Scene|Narrator|Alex:/);
  const seconds = (storyPrompt) => estimateDialogueDuration({ storyPrompt, format: "paper-cut" }).naturalDurationSec;
  assert.equal(seconds(SCRIPT), seconds(spokenText(SCRIPT)));
  const long = "You open the laptop and three hours are simply gone from your day again.";
  assert.deepEqual(typedScript({ storyPrompt: `Scene 1: A laptop.\nNarrator: ${long}\nNarrator: ${long}\nNarrator: ${long}`, targetDurationSec: 25 }), [long, long, long]);
});

test("the owner's change to a finished reel keeps names and scene notes", () => {
  const { storyPrompt } = ownerWords({ format: "paper-cut", scriptLocked: true, storyPrompt: SCRIPT, plan: { beats: [{ spokenLine: "New.", speaker: "narrator", sceneNote: "A rocket." }, { spokenLine: "Mine.", speaker: "alex" }] } });
  assert.equal(storyPrompt, "Scene 1: A rocket.\nNarrator: New.\n\nAlex: Mine.");
});

test("lines without a name belong to the narrator, not to two voices in turn", () => {
  assert.deepEqual(parseScriptLinesForUi({ storyPrompt: "Meet Alex.\nHe panics.\nHe recovers.", format: "paper-cut" }).map((l) => l.speaker), ["announcement", "announcement", "announcement"]);
  assert.deepEqual(parseScriptLinesForUi({ storyPrompt: SCRIPT, format: "paper-cut" }).map((l) => [l.index, l.speaker]), [[0, "announcement"], [1, "alex"]]);
  assert.equal(isLabelled("Meet Alex.\nHe panics."), false);
});

test("a planned script shows scenes and names only when there is more than one voice", () => {
  const brief = cleanBrief({ beats: [{ say: "Meet Alex.", who: "Narrator", scene: "He waves." }, { say: "Hi!", who: "me", scene: "He grins." }] });
  assert.equal(scriptFromBrief(brief, "paper-cut"), "Scene 1: He waves.\nNarrator: Meet Alex.\n\nScene 2: He grins.\nAlex: Hi!");
  assert.equal(scriptFromBrief(cleanBrief({ beats: [{ say: "Hi!", who: "alex", scene: "He grins." }, { say: "Bye." , who: "alex" }] }), "paper-cut"), "Hi!\nBye.");
  assert.equal(scriptFromBrief(cleanBrief({ beats: [{ say: "Old.", visual: "note + think" }] }), "paper-cut"), "Old.", "older briefs still work");
  assert.equal(formatScript(parseScript(SCRIPT)), SCRIPT);
});

test("a first draft that came back plain gets its rides and stickers", () => {
  const plain = { beats: ["This rule wants three hours.", "He shops for a time machine.", "AI missed it.", "Nothing here.", "He built a time machine."].map((spokenLine) => ({ spokenLine, prop: "search", propText: ["x"] })) };
  const { beats } = inventive(plain);
  assert.deepEqual(beats.map((b) => b.prop), ["search", "timemachine", "search", "search", "search"], "one ride of a kind");
  assert.ok(beats.filter((b) => b.stickers?.length).length >= 2);
  const own = { beats: [{ spokenLine: "AI wins.", prop: "rocket", stickers: [] }, { spokenLine: "AI again.", prop: "none", stickers: ["🧠"] }] };
  assert.deepEqual(inventive(own), own, "what the AI chose stays");
});

test("rides and stickers leave room for the bobblehead", () => {
  const bobble = { src: "b.png", width: 300, height: 350 }, shots = [{ src: "c.png", width: 400, height: 900 }];
  const draw = (more) => buildCollage({ beats: [beat({ shots, stickers: ["🚀", "🤖"], ...more })], themeId: "field-notes", bobble }).html;
  assert.match(draw(), /with-bobble[\s\S]*class="rider"[\s\S]*id="bobble"/);
  assert.equal(draw({ prop: "none" }).match(/class="stk /g).length, 1);
  assert.doesNotMatch(draw({ prop: "note", propText: ["x"] }), /class="stk /);
});

test("every ride has its picture, and only words that name it call it up", () => {
  for (const r of RIDES) if (rideFile(r)) assert.ok(fs.existsSync(new URL(`../lib/ride-art/${rideFile(r)}`, import.meta.url)), r);
  const ride = (spokenLine) => inventive({ beats: [{ spokenLine, prop: "none" }] }).beats[0].prop;
  assert.deepEqual(["My scooter broke.", "I took a tuk-tuk home.", "A race car pace.", "Riding a horse to work."].map(ride), ["scooter", "autorickshaw", "racecar", "horse"]);
  for (const line of ["What drives growth?", "Train your team.", "Ten minutes on a bike.", "Take care of it.", "Rowing is great cardio.", "Farmer's carries.", "Engagement farming.", "Carb cycling.", "Take off the lid.", "Uber's PM interview.", "The drive to improve.", "Sled pushes and a race pace run."]) assert.equal(ride(line), "none", line);
  assert.deepEqual(["scooter", "skateboard", "boat", "note"].map(photoRide), ["car", "car", "boat", "note"], "someone from photos never sits astride");
  const many = inventive({ beats: ["a car", "a horse", "a boat", "a rocket"].map((spokenLine) => ({ spokenLine, prop: "none" })) });
  assert.equal(many.beats.filter((b) => RIDES.includes(b.prop)).length, 2);
});

test("iPhone emojis are fetched once, retried, and never mixed with flat ones", async () => {
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(600)]), dir = fs.mkdtempSync(path.join(os.tmpdir(), "emoji-")), asked = [];
  const fetchFn = async (url) => { asked.push(url); if (url.includes("1f41b")) return { status: 404, ok: false }; if (asked.length === 1) throw new Error("slow"); return { status: 200, ok: true, arrayBuffer: async () => png }; };
  assert.equal(emojiCode("🏋️"), "1f3cb");
  assert.equal(emojiCode("👨‍💻"), "1f468-200d-1f4bb");
  const got = await ensureEmoji(["🤖", "🐛"], { dir, fetchFn });
  assert.deepEqual([...got.keys()], ["🤖"]);
  assert.deepEqual(asked.filter((u) => u.includes("1f41b")).map((u) => u.split("/").at(-1)), ["1f41b.png", "1f41b-fe0f.png"], "both spellings, once each");
  assert.ok(asked.every((u) => u.includes("img-apple-160")), "only iPhone emojis");
  const before = asked.length;
  await ensureEmoji(["🤖"], { dir, fetchFn });
  assert.equal(asked.length, before, "kept on this PC");
  const { html } = buildCollage({ beats: [beat({ prop: "none", stickers: ["🤖", "🐛"] })], stickerSrc: (s) => (s === "🤖" ? "a.png" : "") });
  assert.match(html, /class="stk stk-0"[^>]*><img src="a\.png"/);
  assert.doesNotMatch(html, /🐛|🤖/);
});

test("the picture credit goes in the app's own caption and never into the owner's", () => {
  const auto = "Hook\n\n#a #b";
  const done = creditedCaption({ postCaption: auto, lastAutoCaption: auto });
  assert.equal(done, `Hook\n\n${EMOJI_CREDIT}\n\n#a #b`);
  assert.equal(creditedCaption({ postCaption: done, lastAutoCaption: done }), null);
  assert.equal(creditedCaption({ postCaption: "my words", lastAutoCaption: auto }), null);
});

test("a line split into two scenes keeps its speaker, and so do the lines after it", () => {
  const script = "Scene 1: Home.\nNarrator: This is Alex. He wakes at six.\n\nAlex: I need eggs.\n\nNarrator: Save this.";
  const named = nameSpeakers(["This is Alex.", "He wakes at six.", "I need eggs.", "Save this."].map((spokenLine) => ({ spokenLine })), script);
  assert.deepEqual(named.map((b) => b.speaker), ["narrator", "narrator", "alex", "narrator"]);
  const plain = [{ spokenLine: "I need eggs." }];
  assert.equal(nameSpeakers(plain, "I need eggs."), plain);
});
