import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.REEL_STUDIO_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), "places-"));
const { buildCollage, cleanCollageBeat, collageDirections, COLLAGE_PROPS, COLLAGE_THEMES, lookStory } = await import("../lib/collage.mjs");
const { bigWordScene, faceCuts, tidy, wordPages } = await import("../lib/places.mjs");
const { ALTERNATES, artOf, findObject, freshness, freshNote, furnish, pickAlternates, recentArt, recentWords, OBJECT_IDS, objectFile, PLACE_IDS, placeFile, REAL_ART_DIR, shownStickers, SOUND_CREDIT, WEARS } = await import("../lib/real-art.mjs");
const { inventive } = await import("../lib/rides.mjs");
const { ensureObjects, searchPexels, searchPhotos, searchPixabay, checkPixabay, readPixabayCheck, weeklyPixabayCheck } = await import("../lib/object-search.mjs");
const { creditedCaption } = await import("../lib/emoji.mjs");
const { planChanges } = await import("../lib/changes.mjs");
const { briefOptions } = await import("../lib/guides.mjs");

const beat = (more = {}) => ({ startSec: 0, endSec: 4, speechStartSec: 0, speechEndSec: 3.4, spokenLine: "He checks the numbers, then he fixes the app.", highlightWord: "numbers", prop: "none", propText: [], pose: "point", face: "look", backdrop: "desk", ...more });
const build = (beats, more = {}) => buildCollage({ beats, themeId: "real-places", headSrc: (f) => `${f}.png`, ...more });
const TEXT = { note: ["Rule", "One"], stat: ["84%", "skip it"], calendar: ["May", "4"], versus: ["Wrong", "Right"], checklist: ["one", "two"], code: ["run it"], error: ["Broken"], search: ["what now?"], chat: ["Hi", "Hello"], phone: ["Hi"] };

test("every picture and sound the look can ask for is there", () => {
  for (const f of [...PLACE_IDS.map(placeFile), ...OBJECT_IDS.map(objectFile), ...WEARS.map(objectFile), "tear.webp", "cloud.webp", "booth-back.webp", "booth-front.webp", "timebox.webp"]) assert.ok(fs.existsSync(path.join(REAL_ART_DIR, f)), f);
  const all = new Set();
  for (const prop of COLLAGE_PROPS) for (const face of ["look", "eyeroll"]) for (const s of build([beat(), beat({ prop, propText: TEXT[prop] || ["x"], face, wear: "hat", startSec: 4, endSec: 8, speechStartSec: 4, speechEndSec: 7.4, enter: "tear" })]).sounds) all.add(s.name);
  for (const object of OBJECT_IDS) for (const s of build([beat({ object })]).sounds) all.add(s.name);
  for (const name of all) assert.ok(fs.existsSync(path.join(REAL_ART_DIR, "sounds", `${name}.mp3`)), name);
});

test("every kind of scene draws, with and without a host, and holds still", () => {
  for (const prop of COLLAGE_PROPS) for (const headSrc of [(f) => f, null]) for (const captions of [true, false]) {
    const made = build([beat({ prop, propText: TEXT[prop] || ["x"] }), beat({ prop, propText: TEXT[prop] || ["x"], startSec: 4, endSec: 5.2, speechStartSec: 4, speechEndSec: 5 })], { headSrc, captions });
    assert.doesNotMatch(made.html + made.timeline.join("\n"), /undefined|NaN|Infinity/, prop);
    assert.doesNotMatch(made.timeline.join("\n"), /yoyo: true, ease: "sine\.inOut"|repeat: -1/, `${prop}: nothing may wobble while it waits`);
    for (const m of made.timeline.join("\n").matchAll(/, (-[\d.]+)\);/g)) assert.fail(`${prop}: a move before the start (${m[1]})`);
  }
});

test("loud effects wait until the line has been said", () => {
  const b = beat({ prop: "versus", propText: ["Wrong", "Right"], face: "eyeroll" }), e = beat({ prop: "error", propText: ["Broken"] });
  for (const s of [...build([b]).sounds, ...build([e]).sounds]) if (["stamp", "scratch", "boing"].includes(s.name)) assert.ok(s.at >= 3.4, `${s.name} at ${s.at}`);
});

test("the whoosh between scenes is over the pause, not the first word", () => {
  const w = build([beat(), beat({ startSec: 4, endSec: 8, speechStartSec: 4, speechEndSec: 7.4 })]).sounds.find((s) => s.name.startsWith("whoosh"));
  assert.ok(w.at <= 3.75, `at ${w.at}`);
});

test("the phone booth holds the host and leaves without the drawn ride", () => {
  const { html, timeline } = build([beat({ prop: "timemachine" })]);
  assert.match(html, /booth-back[\s\S]*class="inside"[\s\S]*mini-me[\s\S]*booth-front/);
  assert.match(timeline.join("\n"), /#bo-0", \{ y: -2300/);
});

test("hat and shades only go on a face that looks at the camera, and never on someone from a photo", () => {
  assert.match(build([beat({ wear: "hat", face: "eyeroll" })]).html, /excited[\s\S]*class="wear"/);
  assert.doesNotMatch(build([beat({ wear: "hat", shots: [{ src: "a.png", width: 400, height: 900 }] })]).html, /class="wear"/);
});

test("the new fields survive cleaning, are explained to the AI and count as changes", () => {
  const b = cleanCollageBeat({ spokenLine: "x", backdrop: "hill", object: "Alarm Clock!", wear: "shades", enter: "tear" }, 1, 3, COLLAGE_THEMES["real-places"]);
  assert.deepEqual([b.object, b.wear, b.enter, b.backdrop], ["alarm clock", "shades", "tear", "hill"]);
  assert.match(collageDirections("alex", "real-places"), /"object"[\s\S]*"wear"[\s\S]*"enter"/);
  assert.doesNotMatch(collageDirections("alex", "field-notes"), /"wear"/);
  assert.match(briefOptions("paper-cut", "real-places"), /corkboard/);
  for (const f of [{ object: "cat" }, { wear: "hat" }, { enter: "tear" }]) assert.ok(planChanges({ beats: [{ spokenLine: "x" }] }, { beats: [{ spokenLine: "x", ...f }] }).length, Object.keys(f)[0]);
  assert.equal(lookStory("real-places", "alex"), lookStory("field-notes", "alex"), "switching between them keeps an approved script");
});

test("a plan without places or objects is furnished from its own words", () => {
  const out = furnish([{ spokenLine: "A PM built an app." }, { spokenLine: "He shouts it loudly, a loud alert." }, { spokenLine: "Nobody calls." }, { spokenLine: "The end." }]);
  assert.ok(out.every((b) => PLACE_IDS.includes(b.backdrop)));
  assert.equal(out[1].object, "loudspeakers");
  assert.equal(out.filter((b) => b.enter === "tear").length, 1);
  out.forEach((b, i) => i && assert.notEqual(b.backdrop, out[i - 1].backdrop));
  assert.equal(findObject("a red telephone"), "telephone");
});

test("words are the spoken words, and sounds never pile up", () => {
  const pages = wordPages([{ text: "one two", start: 0 }, { text: "three", start: 1 }, { text: "four", start: 2 }], ["two"]);
  assert.equal(pages.flatMap((p) => p.phrases.flatMap((x) => x.runs.map((r) => r.text))).join(" "), "one two three four");
  assert.deepEqual(tidy([["pop", 1], ["pop", 1.02], ["ding", -1], ["pop", 2]]), [{ name: "ding", at: 0 }, { name: "pop", at: 1 }, { name: "pop", at: 2 }]);
});

test("the sound credit is added once, above the hashtags", () => {
  const caption = "Hello\n\n#pm #ai", once = creditedCaption({ postCaption: caption, lastAutoCaption: caption }, SOUND_CREDIT);
  if (once) { assert.ok(once.indexOf(SOUND_CREDIT) < once.indexOf("#pm")); assert.ok(!creditedCaption({ postCaption: once, lastAutoCaption: once }, SOUND_CREDIT)); }
  else assert.fail("no credit added");
});

const reply = (body, { status = 200, type = "application/json", headers = {} } = {}) => new Response(type === "application/json" ? JSON.stringify(body) : body, { status, headers: { "content-type": type, ...headers } });
const page = (n, licence, url = `https://upload.wikimedia.org/${n}.jpg`) => ({ index: n, title: `File:${n}.jpg`, imageinfo: [{ thumburl: url, descriptionurl: "https://commons.wikimedia.org/x", width: 2000, height: 2000, extmetadata: { LicenseShortName: { value: licence } } }] });

test("the photo search takes only free photos from Commons, and tries again when it is busy", async () => {
  let calls = 0;
  const fetchFn = async (url) => {
    assert.doesNotMatch(String(url), /He%20|narrator/i);
    return ++calls === 1 ? reply({ error: { code: "cirrussearch-too-busy-error" } }) : reply({ query: { pages: { a: page(2, "CC BY-SA 4.0"), b: page(1, "CC0"), c: page(3, "CC0", "https://evil.example/x.jpg") } } });
  };
  const found = await searchPhotos("alarm clock", { fetchFn, wait: async () => {} });
  assert.equal(calls, 2);
  assert.deepEqual(found.map((p) => p.title), ["File:1.jpg"]);
});

test("a found object is kept; an unverified, failed or missing one is left out and never stops the reel", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "obj-")), buildDir = path.join(dir, "b"), config = { geminiApiKey: "k", mode: "gemini" }, wait = async () => {};
  let searches = 0;
  const fetchFn = async (url) => String(url).includes("api.php") ? (searches++, reply({ query: { pages: { a: page(1, "CC0") } } })) : reply(Buffer.from([255, 216, 255]), { type: "image/jpeg" });
  const cut = async (_, out) => { fs.writeFileSync(out, "png"); return { ok: true, width: 900, height: 700 }; };
  const opts = { config, buildDir, dir, wait, fetchFn, cut };
  const beats = [{ object: "watering can" }, { object: "the telephone" }];
  const made = await ensureObjects(beats, { ...opts, choose: async (_, p) => p });
  assert.equal(beats[1].object, "telephone");
  assert.equal(made["watering can"].src, "assets/real/found-watering-can.png");
  assert.ok(fs.existsSync(path.join(dir, "watering-can.png")) && fs.existsSync(path.join(buildDir, "found-watering-can.png")), "in the shared folder and in this reel");
  await ensureObjects([{ object: "watering can" }], { ...opts, choose: async (_, p) => p });
  assert.equal(searches, 1, "kept for next time");
  const none = [{ object: "wheelbarrow" }];
  assert.deepEqual(await ensureObjects(none, { ...opts, choose: async () => [] }), {});
  assert.equal(none[0].object, "");
  const down = [{ object: "garden gnome" }];
  await ensureObjects(down, { ...opts, choose: async (_, p) => p, fetchFn: async () => { throw new Error("offline"); } });
  assert.equal(down[0].object, "");
});

const OLD = { places: ["hill", "desk", "corkboard", "livingroom", "meadow"], objects: ["cat", "loudspeakers", "telephone"], stickers: ["🤖", "📅"], machine: ["booth"], caller: ["telephone"], at: "2026-12-24" };

test("against the last two reels, half the photos and 70% of the emojis are new", () => {
  const recent = recentArt([{ id: "a", realArt: OLD }, { id: "me", realArt: { places: ["beach"], at: "2027" } }, { id: "c" }], { id: "me" });
  assert.deepEqual(recent.places, OLD.places, "this reel's own pictures don't count against it");
  assert.deepEqual(pickAlternates(recent), { machine: "timebox", caller: "mobile" });
  const lines = ["This rule wants three hours.", "Observe the panic.", "Claude checks the date.", "An alert that speaks!", "He missed the calls.", "Send them this."];
  const { beats } = inventive({ beats: lines.map((spokenLine, i) => ({ spokenLine, prop: "none", backdrop: i % 2 ? "hill" : "desk", object: i === 4 ? "cat" : "", stickers: i ? [] : ["🤖"] })) }, { furnish: (b) => furnish(b, { recent }), recent: recent.stickers, shown: shownStickers, enough: (stickers) => freshness({ stickers }, recent).emojis.ok });
  const now = artOf(beats, pickAlternates(recent)), { photos, emojis } = freshness(now, recent);
  assert.ok(photos.fresh * 2 >= photos.total && photos.ok, JSON.stringify(photos));
  assert.ok(emojis.ok, JSON.stringify(emojis));
  assert.ok(now.objects.includes("cat"), "a picture the plan chose may come back");
  assert.ok(!OLD.places.includes(beats[0].backdrop) && !["lilac", "clay", "olive"].includes(beats[0].backdrop), "the first scene is always a new place");
  beats.forEach((b, i) => i && assert.notEqual(b.backdrop, beats[i - 1].backdrop));
  assert.match(recentWords(recent), /loudspeakers/);
  assert.doesNotMatch(recentWords(recentArt([])), /last two/);
});

test("places change before objects, and a better old photo beats a new one that says nothing", () => {
  const recent = { places: ["workspace", "desk"], objects: ["loudspeakers", "clock"], stickers: [], machine: [], caller: [] };
  const out = furnish([{ spokenLine: "Hello there." }, { spokenLine: "A loud alert.", object: "loudspeakers", backdrop: "beach" }, { spokenLine: "The date.", object: "clock", backdrop: "desk" }], { recent });
  assert.deepEqual([out[1].object, out[2].object], ["loudspeakers", "clock"]);
  assert.ok(!recent.places.includes(out[2].backdrop));
  const stuck = { places: ["livingroom"], objects: ["loudspeakers", "telephone"], stickers: ["🤖"], machine: [], caller: [] };
  assert.match(freshNote(stuck, stuck), /0% of the photos[\s\S]*0% of the emojis/, "a reel that falls short says so");
  assert.equal(freshNote({ places: ["hill"], objects: [], stickers: [] }, stuck), "");
});

test("among photos that fit equally, the new one is used", () => {
  const line = [{ spokenLine: "Hi." }, { spokenLine: "It takes hours." }], used = (objects) => ({ places: [], objects, stickers: [], machine: [], caller: [] });
  assert.equal(furnish(line, { recent: used(["clock"]) })[1].object, "hourglass");
  assert.equal(furnish(line, { recent: used(["hourglass"]) })[1].object, "clock");
});

test("a reel the owner freed from the rule neither follows it nor counts for the next one, and versions are one reel", () => {
  const all = [{ id: "free", anyPictures: true, realArt: { places: ["closet"], at: "9" } }, { id: "v", versionOf: "a", realArt: { places: ["gym"], at: "8" } }, { id: "a", realArt: { places: ["hill"], at: "7" } }, { id: "b", realArt: { places: ["beach"], at: "6" } }];
  assert.deepEqual(recentArt(all, { id: "me" }).places, ["gym", "beach"]);
  assert.deepEqual(recentArt(all, { id: "free", anyPictures: true }).places, []);
  assert.deepEqual(recentArt(all, { id: "a" }).places, ["beach"], "nor do a post's own versions");
});

test("beside one photo of a person a real thing may stand, never beside several", () => {
  const plan = [{ spokenLine: "Meet her." , mediaIds: ["a"] }, { spokenLine: "On her laptop.", mediaIds: ["b"] }, { spokenLine: "Her shoes.", mediaIds: ["c", "d"] }];
  const out = furnish(plan, { withPhoto: true });
  assert.deepEqual(out.map((b) => b.object || ""), ["", "laptop", ""]);
  assert.ok(furnish(plan).every((b) => !b.object));
});

test("both time machines hold the host, and both phones ring", () => {
  for (const machine of ALTERNATES.machine) {
    const { html, timeline } = build([beat({ prop: "timemachine" })], { picks: { machine } });
    assert.match(html, /id="bo-0"[\s\S]*mini-me/);
    assert.match(timeline.join("\n"), /#bo-0", \{ y: -2300/);
  }
  for (const caller of ALTERNATES.caller) assert.match(build([beat({ prop: "phone", propText: ["Hi"] })], { picks: { caller } }).html, new RegExp(`${caller}\\.webp`));
});

test("the same place or phone never comes twice in a row, also when the AI asks for it", () => {
  const out = furnish([{ spokenLine: "One.", prop: "note", backdrop: "corkboard" }, { spokenLine: "He missed the questions.", prop: "phone", backdrop: "olive", propText: ["Hi"] }, { spokenLine: "An alert that speaks!", prop: "chat", backdrop: "olive", propText: ["Hey"] }, { spokenLine: "The end.", prop: "none", backdrop: "olive" }]);
  out.forEach((b, i) => i && assert.notEqual(b.backdrop, out[i - 1].backdrop));
  assert.deepEqual([out[1].prop, out[2].prop, out[2].object], ["phone", "none", "loudspeakers"]);
});

const pexels = (more = {}) => ({ alt: "clock", photographer: "Asha", url: "https://www.pexels.com/photo/1", width: 3000, height: 2000, src: { large: "https://images.pexels.com/photos/1/a.jpeg" }, ...more });

test("Pexels: the key goes only to its own address, and only its own pictures are fetched", async () => {
  const seen = [];
  const fetchFn = async (url, { headers }) => { seen.push([new URL(url).hostname, headers.Authorization]); return reply({ photos: [pexels(), pexels({ src: { large: "https://evil.example/a.jpeg" } }), pexels({ width: 200 })] }); };
  assert.equal((await searchPexels("watering can", "secret", { fetchFn })).length, 1);
  assert.deepEqual(seen, [["api.pexels.com", "secret"]]);
  let tries = 0;
  await assert.rejects(searchPexels("x", "bad", { fetchFn: async () => (tries++, reply({}, { status: 401 })) }), /doesn't accept/);
  await assert.rejects(searchPexels("x", "k", { fetchFn: async () => (tries++, reply({}, { status: 429 })) }), /limit is used up/);
  assert.equal(tries, 2, "a refused key or a used-up limit isn't tried again");
});

test("Pexels comes first and is credited; when it can't help, Commons is asked without the key", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pex-")), cut = async (_, out) => { fs.writeFileSync(out, "png"); return { ok: true, width: 900, height: 700 }; };
  const opts = { config: { geminiApiKey: "k", pexelsApiKey: "secret", mode: "gemini" }, buildDir: path.join(dir, "b"), dir, wait: async () => {}, cut, choose: async (_, p) => p };
  const calls = [];
  const web = (ok) => async (url, { headers }) => {
    const host = new URL(url).hostname;
    calls.push([host, Boolean(headers.Authorization)]);
    if (host === "api.pexels.com") return ok ? reply({ photos: [pexels()] }) : reply({}, { status: 429 });
    return host === "commons.wikimedia.org" ? reply({ query: { pages: { a: page(1, "CC0") } } }) : reply(Buffer.from([255, 216, 255]), { type: "image/jpeg" });
  };
  const a = await ensureObjects([{ object: "watering can" }], { ...opts, fetchFn: web(true) });
  assert.match(a["watering can"].credit, /Pexels/);
  const b = await ensureObjects([{ object: "garden chair" }], { ...opts, fetchFn: web(false) });
  assert.ok(b["garden chair"] && !b["garden chair"].credit);
  for (const [host, key] of calls) assert.equal(key, host === "api.pexels.com", host);
});

const pixabay = (id, more = {}) => ({ id, tags: "watering can", user: "Asha", pageURL: `https://pixabay.com/photos/${id}/`, imageWidth: 3000, imageHeight: 2000, largeImageURL: `https://pixabay.com/get/${id}_1280.jpg`, ...more });

test("Pixabay: the key goes only to its search address, and only its own pictures are fetched", async () => {
  const seen = [];
  const hits = [pixabay(1), pixabay(2, { largeImageURL: "https://evil.example/a.jpg" }), pixabay(3, { imageWidth: 200 }), pixabay(4, { largeImageURL: "http://pixabay.com/get/4.jpg" })];
  const found = await searchPixabay("watering can", "secret", { fetchFn: async (url) => (seen.push(new URL(url)), reply({ hits })) });
  assert.equal(found.length, 1);
  assert.doesNotMatch(JSON.stringify(found), /secret/);
  assert.deepEqual(seen.map((u) => [u.origin + u.pathname, u.searchParams.get("key"), u.searchParams.get("q")]), [["https://pixabay.com/api/", "secret", "watering can isolated"], ["https://pixabay.com/api/", "secret", "watering can"]], "too few photos: the plain name is tried once");
  let tries = 0;
  const says = (status, text) => ({ fetchFn: async () => (tries++, reply(text, { status, type: "text/html" })) });
  await assert.rejects(searchPixabay("x", "secret", says(400, "[ERROR 400] Invalid API key.")), (e) => /Pixabay doesn't accept/.test(e.message) && !e.message.includes("secret"));
  await assert.rejects(searchPixabay("x", "k", says(429, "")), /Pixabay limit is used up/);
  await assert.rejects(searchPixabay("x", "k", says(403, "<html>")), /photo source error 403/, "being blocked isn't called a wrong key");
  assert.equal(tries, 3, "none of these is tried again");
});

const pixabayWorks = (ok) => { fs.mkdirSync(process.env.REEL_STUDIO_STORAGE, { recursive: true }); fs.writeFileSync(path.join(process.env.REEL_STUDIO_STORAGE, "pixabay-check.json"), JSON.stringify({ at: new Date().toISOString(), ok, got: ok ? 5 : 0, of: 5 })); };

test("Pixabay is off until a check has downloaded real pictures, and is checked once a week", async () => {
  const wait = async () => {}, config = { pixabayApiKey: "secret", geminiApiKey: "k", mode: "gemini" }, now = Date.parse("2026-12-24T10:00:00Z"), WEEK = 7 * 86_400_000;
  let calls = [], refused = 5;
  const fetchFn = async (url) => {
    const u = new URL(url);
    calls.push(u.hostname);
    if (u.pathname === "/api/") return reply({ hits: [1, 2, 3, 4, 5].map((n) => pixabay(n)) });
    if (u.hostname !== "pixabay.com") return reply({ query: { pages: {} } });
    return refused-- > 0 ? reply("", { status: 429 }) : reply(Buffer.from([255, 216, 255]), { type: "image/jpeg" });
  };
  fs.rmSync(path.join(process.env.REEL_STUDIO_STORAGE, "pixabay-check.json"), { force: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pix-"));
  await ensureObjects([{ object: "watering can" }], { config, buildDir: path.join(dir, "b"), dir, wait, fetchFn, choose: async (_, p) => p });
  assert.ok(!calls.includes("pixabay.com"), "not asked before a check");
  assert.equal(await weeklyPixabayCheck({}, { fetchFn, wait, now }), null, "no key, no check");
  assert.equal((await weeklyPixabayCheck(config, { fetchFn, wait, now })).ok, false);
  calls = [];
  await weeklyPixabayCheck(config, { fetchFn, wait, now: now + WEEK - 1 });
  assert.equal(calls.length, 0);
  await weeklyPixabayCheck(config, { fetchFn: async () => { throw new Error("offline"); }, wait, now: now + WEEK });
  assert.equal(readPixabayCheck().got, 0, "a check that couldn't run changes nothing");
  refused = 1;
  assert.deepEqual(await weeklyPixabayCheck(config, { fetchFn, wait, now: now + WEEK }).then((c) => [c.ok, c.got, c.of]), [true, 4, 5]);
  await assert.rejects(checkPixabay("bad", { fetchFn: async () => reply("[ERROR 400] Invalid API key.", { status: 400, type: "text/html" }), wait }), /doesn't accept/);
  assert.equal(readPixabayCheck().ok, true);
  assert.doesNotMatch(JSON.stringify(readPixabayCheck()), /secret/);
});

test("Pixabay is asked before Commons, needs no credit, and the same search isn't sent twice in a day", async () => {
  pixabayWorks(true);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pix-")), cut = async (_, out) => { fs.writeFileSync(out, "png"); return { ok: true, width: 900, height: 700 }; };
  const opts = { config: { geminiApiKey: "k", pixabayApiKey: "secret", mode: "gemini" }, buildDir: path.join(dir, "b"), dir, wait: async () => {}, cut, choose: async (_, p) => p };
  let calls = [], up = true;
  const fetchFn = async (url) => {
    const u = new URL(url);
    calls.push(u.hostname + u.pathname);
    if (u.pathname === "/api/") return up ? reply({ hits: [1, 2, 3, 4].map((n) => pixabay(n)) }) : reply({}, { status: 429 });
    assert.ok(!url.includes("secret"), "a picture is fetched without the key");
    return u.hostname === "commons.wikimedia.org" ? reply({ query: { pages: {} } }) : reply(Buffer.from([255, 216, 255]), { type: "image/jpeg" });
  };
  const index = () => JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  const searches = () => calls.filter((c) => c === "pixabay.com/api/").length;

  // Gemini can't choose: nothing is kept, and the next try uses the same answer.
  await ensureObjects([{ object: "watering can" }], { ...opts, fetchFn, choose: async () => { throw new Error("limit"); } });
  const a = await ensureObjects([{ object: "watering can" }], { ...opts, fetchFn });
  assert.ok(a["watering can"] && !a["watering can"].credit);
  assert.equal(index()["watering-can"].licence, "Pixabay");
  assert.equal(searches(), 1);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, "pixabay-searches.json"), "utf8"), /secret/);

  // Something missed before the key was saved, or while Pixabay was down, is looked for again.
  fs.writeFileSync(path.join(dir, "index.json"), JSON.stringify({ "garden-chair": { missing: true, pexels: false, at: new Date().toISOString() } }));
  up = false; calls = [];
  assert.deepEqual(await ensureObjects([{ object: "garden chair" }], { ...opts, fetchFn }), {});
  assert.ok(searches() === 1 && calls.includes("commons.wikimedia.org/w/api.php"), "Commons is still asked");
  up = true;
  assert.ok((await ensureObjects([{ object: "garden chair" }], { ...opts, fetchFn }))["garden chair"]);

  // A real miss is left alone for a week.
  await ensureObjects([{ object: "tin bucket" }], { ...opts, fetchFn, choose: async () => [] });
  assert.equal(index()["tin-bucket"].pixabay, true);
  calls = [];
  await ensureObjects([{ object: "tin bucket" }], { ...opts, fetchFn });
  assert.equal(calls.length, 0);
});

test("Pixabay refusing its pictures: one try, then Commons, and the object isn't given up for a week", async () => {
  pixabayWorks(true);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pix-")), calls = [], log = [];
  const fetchFn = async (url) => {
    const u = new URL(url);
    calls.push(u.hostname + u.pathname.slice(0, 5));
    if (u.pathname === "/api/") return reply({ hits: [1, 2, 3, 4].map((n) => pixabay(n)) });
    return u.hostname === "pixabay.com" ? reply("Rate limit exceeded", { status: 429, type: "text/plain" }) : reply({ query: { pages: {} } });
  };
  const opts = { config: { geminiApiKey: "k", pixabayApiKey: "secret", mode: "gemini" }, buildDir: path.join(dir, "b"), dir, wait: async () => {}, fetchFn, log: (m) => log.push(m), choose: async (_, p) => p };
  await ensureObjects([{ object: "watering can" }], opts);
  assert.equal(calls.filter((c) => c === "pixabay.com/get/").length, 1);
  assert.ok(calls.some((c) => c.startsWith("commons.")));
  assert.match(log.join("\n"), /isn't giving out its pictures/);
  await ensureObjects([{ object: "watering can" }], opts);
  assert.equal(calls.filter((c) => c === "pixabay.com/get/").length, 2, "looked for again the next time");
  assert.equal(calls.filter((c) => c === "pixabay.com/api/").length, 1);
});

test("emojis show beside whatever is on screen, and a hat never hangs over the words before it lands", () => {
  const src = (s) => `${s}.png`;
  for (const more of [{ prop: "note", propText: ["Hi"] }, { prop: "phone", propText: ["Hi"] }, { object: "clock" }, { object: "parrot" }, {}]) assert.match(build([beat({ ...more, stickers: ["🎯"] })], { stickerSrc: src }).html, /class="stk by-\w+/, JSON.stringify(more));
  assert.doesNotMatch(build([beat({ prop: "rocket", stickers: ["🎯"] })], { stickerSrc: src }).html, /class="stk/);
  assert.doesNotMatch(build([beat({ prop: "calendar", propText: ["February", "2025"], stickers: ["📅"] })], { stickerSrc: src }).html, /class="stk/, "the emoji's own date would contradict it");
  assert.match(build([beat({ wear: "hat" })]).timeline.join("\n"), /\.wear", \{ opacity: 0 \}, 0\)/);
});

test("a place shown before gives way to a new one the line names, and a kitchen is never a filler", () => {
  const out = furnish([{ spokenLine: "Meet him.", prop: "none", backdrop: "beach" }, { spokenLine: "One.", prop: "none", backdrop: "clay" }, { spokenLine: "He leaves for the city.", prop: "none", backdrop: "beach" }]);
  assert.equal(out[2].backdrop, "houses");
  const plain = furnish(Array.from({ length: 9 }, () => ({ spokenLine: "Hmm." })));
  assert.ok(plain.every((b) => !["kitchen", "gym", "closet", "boutique", "bedroom"].includes(b.backdrop)));
});

test("a ride takes off outdoors, unless the line names the place", () => {
  const out = furnish([{ spokenLine: "Hi." }, { spokenLine: "No years required!", prop: "rocket", backdrop: "bedroom" }, { spokenLine: "He buys a time machine.", prop: "timemachine", backdrop: "boutique" }, { spokenLine: "Send this.", object: "postbox", backdrop: "clay" }]);
  assert.ok(["hill", "beach", "meadow", "houses"].includes(out[1].backdrop));
  assert.equal(out[2].backdrop, "boutique");
  assert.ok(!PLACE_IDS.slice(-3).includes(out[3].backdrop));
});

test("a plan from before a place was removed still draws", () => {
  const out = furnish([{ spokenLine: "One.", backdrop: "office" }, { spokenLine: "Two.", backdrop: "aisle" }]);
  assert.ok(out.every((b) => PLACE_IDS.includes(b.backdrop)));
  assert.match(build([beat({ backdrop: "station" })]).html, /place-(?!station)\w+\.webp/);
});


test("beside a person's photo, the emoji sits under the poster and not over its words", () => {
  const { html, css } = build([beat({ prop: "versus", propText: ["the day job", "the dream job"], stickers: ["👗"], shots: [{ src: "c.png", width: 400, height: 900 }] })], { stickerSrc: (s) => `${s}.png` });
  assert.match(html, /class="stk by-poster/);
  assert.match(css, /\.places\.shared \.by-poster \{ top: 1050px/);
});

test("a small real thing stands beside a poster, never an animal, and never beside a person's photo", () => {
  assert.match(build([beat({ prop: "note", propText: ["Rule"], object: "laptop" })]).html, /class="rp near"[^>]*><img src="laptop\.webp"/);
  assert.doesNotMatch(build([beat({ prop: "note", propText: ["Rule"], object: "cat" })]).html, /class="rp near"/);
  assert.doesNotMatch(build([beat({ prop: "note", propText: ["Rule"], object: "laptop", shots: [{ src: "c.png", width: 400, height: 900 }] })]).html, /class="rp near"/);
  assert.equal(cleanCollageBeat({ spokenLine: "x", prop: "note", propText: ["Rule"], object: "laptop" }, 1, 3, COLLAGE_THEMES["real-places"]).object, "laptop");
  assert.deepEqual(artOf([{ prop: "note", object: "laptop" }, { prop: "phone", object: "banana" }]).objects, ["laptop"]);
});

test("a phone shown as the caller counts as shown, so it never replaces a better old photo", () => {
  const recent = { places: ["beach"], objects: ["loudspeakers"], stickers: [], machine: [], caller: ["mobile", "telephone"] };
  assert.equal(furnish([{ spokenLine: "Hi." }, { spokenLine: "An alert that speaks!", object: "loudspeakers", backdrop: "beach" }], { recent })[1].object, "loudspeakers");
});

test("a stray bracket after a finished Gemini answer does not lose the plan", async () => {
  const { firstObject } = await import("../lib/gemini.mjs");
  assert.deepEqual(JSON.parse(firstObject('{"a": "} \\" {", "b": {"c": 1}}\n}')), { a: '} " {', b: { c: 1 } });
});

test("an emoji never repeats the photo beside it, and never covers a typed page", () => {
  assert.deepEqual(shownStickers({ prop: "none", object: "laptop", stickers: ["💻", "☕"] }), ["☕"]);
  assert.deepEqual(shownStickers({ prop: "checklist", mediaIds: ["a"], stickers: ["🧥"] }), []);
});

test("a reel opens on the host and a plain background, with one poster at most", () => {
  const first = { spokenLine: "This rule wants three hours of coding with a time machine.", prop: "note", propText: ["Hiring"], object: "coffee", stickers: ["📰"], wear: "hat", backdrop: "workspace" };
  const open = (b, recent) => inventive({ beats: [b, { spokenLine: "Two." }, { spokenLine: "Three." }] }, { furnish: (x) => furnish(x, recent ? { recent } : {}) }).beats[0];
  const a = open(first);
  assert.deepEqual([a.prop, a.object, a.stickers, a.wear], ["note", "", [], ""]);
  assert.ok(["corkboard", "room"].includes(a.backdrop), a.backdrop);
  assert.equal(open({ ...first, prop: "rocket" }).prop, "none");
  assert.equal(open({ ...first, prop: "none" }).prop, "none", "nor is a ride added to it");
  const old = { places: ["corkboard", "room", "hill", "meadow", "beach"], objects: [], stickers: [], machine: [], caller: [] };
  assert.ok(["lilac", "clay", "olive"].includes(open(first, old).backdrop));
  assert.doesNotMatch(build([beat()]).timeline.join("\n"), /from\("#mm0", \{ [xy]:/, "he is there from the first frame");
});

/* The host: learned from the saved reels on 24 Dec 2026. */
const HOSTED = [beat({ prop: "note", propText: ["Rule"], pose: "think", face: "confused" }), beat({ pose: "laptop", face: "look", speaker: "alex", startSec: 4, endSec: 8, speechStartSec: 4, speechEndSec: 7.4, spokenLine: "Wait. He checks the numbers. Then he fixes the app, and it works." })];

test("poses and faces that look broken are never drawn, whatever a plan asks for", () => {
  const { html, beats } = build(HOSTED);
  assert.doesNotMatch(html, /data-pose="(think|laptop)"|(left|right)\.png/);
  assert.ok(beats.every((b, i) => !i || b.pose !== beats[i - 1].pose));
  const told = collageDirections("alex", "real-places");
  assert.doesNotMatch(told.match(/"pose": .*/)[0] + told.match(/"face": .*/)[0], /\b(think|laptop)\b|look =|\| look/);
});

test("the face changes with the words, and exactly one face shows at any time", () => {
  for (const speaker of ["alex", "narrator"]) for (const wear of ["", "hat"]) for (const face of ["excited", "laugh", "shocked", "confused", "eyeroll"]) {
    const { html, timeline } = build([beat(), beat({ ...HOSTED[1], face, wear, speaker })]);
    const svg = html.match(/<svg class="mini-me" id="mm1"[\s\S]*?<\/svg>/)[0];
    const shown = {};
    for (const m of svg.matchAll(/<image class="mm-(?:more mm-)?(\w+)"( opacity="0")?/g)) shown[m[1]] = m[2] ? 0 : 1;
    const sets = timeline.flatMap((l) => [...l.matchAll(/tl\.set\("#mm1 \.mm-(\w+)", \{ opacity: (\d) \}, ([\d.]+)\)/g)]).map((m) => [m[1], +m[2], +m[3]]).sort((a, b) => a[2] - b[2]);
    for (const at of [4, ...new Set(sets.map((s) => s[2]))]) {
      for (const [name, v] of sets.filter((s) => s[2] === at)) { assert.ok(name in shown, name); shown[name] = v; }
      assert.equal(Object.values(shown).reduce((a, b) => a + b, 0), 1, `${speaker} ${face} ${wear} at ${at}`);
    }
  }
  assert.match(build(HOSTED).timeline.join("\n"), /#mm1 \.mm-laugh", \{ opacity: 1/);
});

test("on his own lines he only changes to a face that can talk, under a hat only to one that looks at the camera, and never in a flash", () => {
  const says = [{ start: 0 }, { start: 0.3 }, { start: 1 }, { start: 2 }, { start: 2.8 }];
  assert.deepEqual(faceCuts({ face: "excited", says, start: 0, end: 3, talks: true }).map((c) => [c.face, c.at]), [["excited", 0], ["laugh", 1], ["excited", 2]]);
  assert.equal(faceCuts({ face: "shocked", says, start: 0, end: 3, talks: true }).length, 1);
  assert.equal(faceCuts({ face: "confused", says, start: 0, end: 3, wear: "hat" }).length, 1);
});

test("the opening stays calm: no size changes, and no much bigger word", () => {
  const { timeline } = build([beat({ highlightWord: "panic", face: "shocked", spokenLine: "Observe the panic. Then wait. Then go. Then stop." })]);
  assert.doesNotMatch(timeline.join("\n"), /"#mm0", \{ scale/);
  assert.equal(bigWordScene([beat({ highlightWord: "panic" }), beat({ highlightWord: "numbers" }), beat({ highlightWord: "panic", face: "shocked" })]), 2);
  assert.equal(bigWordScene([beat({ highlightWord: "panic" })]), -1);
});

test("the big word has the space to itself, and every phrase is still shown once", () => {
  const say = ["Meet Alex,", "part-time gardener.", "Observe the panic.", "Then wait."].map((text, k) => ({ text, start: k }));
  const pages = wordPages(say, ["panic"], { big: true });
  assert.deepEqual(pages.flatMap((p) => p.phrases.map((x) => x.k)), [0, 1, 2, 3]);
  assert.deepEqual(pages.map((p) => p.phrases.length), [2, 1, 1]);
  assert.ok(pages[1].phrases[0].runs.find((r) => r.hot).size > 200);
});

test("where his shoes show he stands on a shadow", () => {
  const { html, timeline } = build(HOSTED);
  assert.match(html, /class="floor"/);
  assert.match(timeline.join("\n"), /"#cam-1", \{ scale: 1.09, transformOrigin: "50% 94%"/, "a push from the middle would cut the shoes off");
  assert.doesNotMatch(timeline.join("\n"), /"#fl-0"/);
});
