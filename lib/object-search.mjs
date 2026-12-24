// Finds a photo of an object the library doesn't have, cuts it out on this PC, and keeps it for next time (storage/objects).
// Sources: Pexels, then Pixabay, each only when the owner has saved a free key, then Openverse (no key; CC0, public domain or CC BY, which is credited in the caption), then Wikimedia Commons, only public domain or CC0.
// People are only ever taken from Pexels or Pixabay (stock photos), never from Openverse or Commons, where they are private people's snapshots.
// Pexels asks for a credit, Pixabay doesn't. Only the object's name is ever sent, never the script. Each key goes to its own site's search address and nowhere else.
// No picture is used unless Gemini has looked at it. When anything fails, the reel is made without that object.
import fs from "node:fs";
import path from "node:path";
import { runWithAi } from "./ai-router.mjs";
import { ensureCharacter, isCharacter } from "./characters.mjs";
import { ensureModels, MODELS_DIR } from "./cutouts.mjs";
import { generateJsonWithAi } from "./gemini.mjs";
import { runProcess } from "./media.mjs";
import { PYTHON_HELPERS_DIR, sanitizeSlug, STORAGE_ROOT } from "./paths.mjs";
import { findAntigravityExe, photosInBrowser } from "./antigravity-cli.mjs";
import { findObject } from "./real-art.mjs";

export const OBJECTS_DIR = path.join(STORAGE_ROOT, "objects");
export const PEXELS_CREDIT = "Photos provided by Pexels (pexels.com)";
const PEXELS = "https://api.pexels.com/v1/search";
const PIXABAY = "https://pixabay.com/api/";
const API = "https://commons.wikimedia.org/w/api.php";
const OPENVERSE = "https://api.openverse.org/v1/images/";
const HEADERS = { "User-Agent": "reel-studio/1.0 (local app)" };
const FREE = /^(cc0|cc-zero|public domain|pd\b|no restrictions)/i;
const MAX_NEW = 5; // searches a reel may start, so a build never waits long
const RETRY_DAYS = 7; // something that couldn't be found isn't looked for again before then
const MAX_BYTES = 12_000_000;
const DAY = 86_400_000;
const PEXELS_SITE = { name: "Pexels", limit: "200 searches an hour, 20,000 a month", refused: (res) => [401, 403].includes(res.status) };
const PIXABAY_SITE = { name: "Pixabay", limit: "100 searches a minute", refused: async (res) => res.status === 400 && /api key/i.test(await res.text()) }; // a wrong key is a 400 there

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Three tries with growing waits. Commons also says "too busy" inside a normal answer. */
async function ask(url, { fetchFn, json = true, wait = sleep, headers = HEADERS, site, tries = 3 }) {
  let why = "no answer";
  for (let attempt = 0; attempt < tries; attempt++) {
    if (attempt) await wait(1500 * 3 ** (attempt - 1));
    try {
      const res = await fetchFn(url, { headers, signal: AbortSignal.timeout(12_000) });
      if (await site?.refused(res)) throw Object.assign(new Error(`${site.name} doesn't accept the saved key. Check it in the settings`), { final: true });
      if (site && res.status === 429) throw Object.assign(new Error(`the free ${site.name} limit is used up for now (${site.limit})`), { final: true, limited: true });
      if (res.status === 429 && Number(res.headers.get("retry-after")) > 10) throw Object.assign(new Error("the photo source asked us to wait"), { final: true });
      if (res.status >= 400 && res.status < 500 && res.status !== 429) throw Object.assign(new Error(`photo source error ${res.status}`), { final: true });
      if (!res.ok) { why = `photo source error ${res.status}`; continue; }
      if (!json) {
        if (!/^image\//.test(res.headers.get("content-type") || "") || Number(res.headers.get("content-length")) > MAX_BYTES) throw Object.assign(new Error("not a usable picture"), { final: true });
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > MAX_BYTES) throw Object.assign(new Error("not a usable picture"), { final: true });
        return buf;
      }
      const data = await res.json();
      if (!data.error) return data;
      why = data.error.code || "photo source error";
    } catch (err) {
      if (err.final) throw err;
      why = err.name === "TimeoutError" ? "the photo source was too slow" : err.message;
    }
  }
  throw new Error(why);
}

const isOn = (host) => (url) => { try { const u = new URL(url); return u.protocol === "https:" && u.hostname === host; } catch { return false; } };
const onCommons = isOn("upload.wikimedia.org"), onPexels = isOn("images.pexels.com"), onPixabay = (url) => isOn("pixabay.com")(url) || isOn("cdn.pixabay.com")(url);

/** Up to eight Pexels photos of the thing. Throws when the key is refused or the limit is reached. */
export async function searchPexels(name, key, { fetchFn = fetch, wait } = {}) {
  const data = await ask(`${PEXELS}?${new URLSearchParams({ query: `${name} isolated`, per_page: "15" })}`, { fetchFn, wait, site: PEXELS_SITE, headers: { ...HEADERS, Authorization: key } });
  return (Array.isArray(data.photos) ? data.photos : []).map((p) => ({ title: `${p.alt || name} (photo by ${p.photographer || "unknown"})`, page: p.url || "", url: p.src?.large || "", licence: "Pexels", width: p.width || 0, height: p.height || 0 }))
    .filter((p) => Math.min(p.width, p.height) >= 500 && onPexels(p.url)).slice(0, 8);
}

/** Up to eight Pixabay photos of the thing. Throws when the key is refused or the limit is reached. */
export async function searchPixabay(name, key, { fetchFn = fetch, wait } = {}) {
  const found = new Map();
  for (const q of [`${name} isolated`, name]) { // the plain name only when "isolated" finds too little
    const data = await ask(`${PIXABAY}?${new URLSearchParams({ key, q, image_type: "photo", safesearch: "true", per_page: "15" })}`, { fetchFn, wait, site: PIXABAY_SITE });
    for (const p of Array.isArray(data.hits) ? data.hits : []) {
      const photo = { title: `${p.tags || name} (photo by ${p.user || "unknown"})`, page: p.pageURL || "", url: p.largeImageURL || "", licence: "Pixabay", width: p.imageWidth || 0, height: p.imageHeight || 0 };
      if (Math.min(photo.width, photo.height) >= 500 && onPixabay(photo.url) && !found.has(p.id)) found.set(p.id, photo);
    }
    if (found.size >= 4) break;
  }
  return [...found.values()].slice(0, 8);
}

/** Pixabay's rules: the same search isn't sent twice within 24 hours. Kept without the key. */
async function pixabayOnceADay(name, slug, { config, dir, fetchFn, wait }) {
  const file = path.join(dir, "pixabay-searches.json");
  let kept = {};
  try { kept = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* none yet */ }
  kept = Object.fromEntries(Object.entries(kept).filter(([, s]) => Date.now() - s.at < DAY));
  if (!kept[slug]) {
    kept[slug] = { at: Date.now(), photos: await searchPixabay(name, config.pixabayApiKey, { fetchFn, wait }) };
    fs.writeFileSync(`${file}.part`, JSON.stringify(kept));
    fs.renameSync(`${file}.part`, file);
  }
  return kept[slug].photos;
}

/* Pixabay's search can work while it refuses the pictures, so it is used only after a check has really downloaded some. */
const CHECK_FILE = () => path.join(STORAGE_ROOT, "pixabay-check.json");
const CHECK_PICTURES = 5;

/** { at, ok, got, of, why } of the last check, or null when there was none yet. */
export function readPixabayCheck() {
  try { return JSON.parse(fs.readFileSync(CHECK_FILE(), "utf8")); } catch { return null; }
}

/** One search and a few real pictures, each asked for once. Pixabay is in use from now on when at least four of five arrive. Throws when the search itself fails. */
export async function checkPixabay(key, { fetchFn = fetch, wait = sleep, now = Date.now() } = {}) {
  const photos = (await searchPixabay("telephone", key, { fetchFn, wait })).slice(0, CHECK_PICTURES);
  let got = 0;
  for (const p of photos) {
    try { await ask(p.url, { fetchFn, json: false, wait, site: PIXABAY_SITE }); got++; } catch { /* counted as refused */ }
    await wait(1500);
  }
  const check = { at: new Date(now).toISOString(), ok: got >= CHECK_PICTURES - 1, got, of: photos.length };
  fs.writeFileSync(`${CHECK_FILE()}.part`, JSON.stringify(check));
  fs.renameSync(`${CHECK_FILE()}.part`, CHECK_FILE());
  return check;
}

/** Runs with the weekly research. It never stops the planning, and a check that couldn't run changes nothing. */
export async function weeklyPixabayCheck(config, { log = () => {}, now = Date.now(), ...opts } = {}) {
  const last = readPixabayCheck();
  if (!config?.pixabayApiKey || now - Date.parse(last?.at || 0) < 7 * DAY) return last;
  try {
    const c = await checkPixabay(config.pixabayApiKey, { now, ...opts });
    log(c.ok ? "Pixabay is giving out its pictures, so reels can use them." : `Pixabay gave out only ${c.got} of ${c.of} pictures, so it stays off until the next weekly check.`);
    return c;
  } catch (err) {
    log(`Pixabay couldn't be checked this time: ${err.message}`);
    return last;
  }
}

// The CC0 category is searched because Commons answers it even while its general search is "too busy".
export async function searchPhotos(name, { fetchFn = fetch, wait } = {}) {
  const q = new URLSearchParams({ action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrlimit: "30", gsrsearch: `${name} incategory:CC-Zero`, prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "960", iiextmetadatafilter: "LicenseShortName" });
  const data = await ask(`${API}?${q}`, { fetchFn, wait });
  return Object.values(data.query?.pages || {}).sort((a, b) => a.index - b.index).map((p) => {
    const i = p.imageinfo?.[0] || {};
    return { title: p.title, page: i.descriptionurl || "", url: i.thumburl || "", licence: i.extmetadata?.LicenseShortName?.value || "", width: i.width || 0, height: i.height || 0 };
  }).filter((p) => FREE.test(p.licence) && Math.min(p.width, p.height) >= 500 && onCommons(p.url)).slice(0, 8);
}

const onOpenverse = (url) => isOn("live.staticflickr.com")(url) || onCommons(url);
/** Up to eight free photos through Openverse, which needs no key. CC BY ones carry the credit they ask for. */
export async function searchOpenverse(name, { fetchFn = fetch, wait } = {}) {
  const data = await ask(`${OPENVERSE}?${new URLSearchParams({ q: name, license: "cc0,pdm,by", category: "photograph", page_size: "20", mature: "false" })}`, { fetchFn, wait });
  return (Array.isArray(data.results) ? data.results : []).filter((p) => ["cc0", "pdm", "by"].includes(p.license) && Math.min(p.width || 0, p.height || 0) >= 500 && onOpenverse(p.url)).slice(0, 8)
    .map((p) => ({ title: String(p.title || name), page: p.foreign_landing_url || "", url: p.url, licence: `Openverse ${p.license}`, quick: true, width: p.width, height: p.height, ...(p.license === "by" ? { credit: `Photo of ${name}: ${String(p.creator || "unknown").slice(0, 60)}, CC BY ${p.license_version || ""}, cut out (${p.foreign_landing_url})` } : {}) }));
}

/** A person in the scene: aunty, boss, a customer. */
export const isPerson = (name) => /\b(aunt(y|ie)?|uncle|grand(ma|pa|mother|father)|mother|father|mom|mum|dad|parents?|boss|manager|man|woman|girl|boy|friends?|cousin|neighbou?r|customer|teacher|doctor|chef|family|people|person)\b/i.test(name) && !/\b(photo|chair|house|tree|cake|hat)\b/i.test(name);

/** Gemini picks the photos that would cut out cleanly, best first. */
async function choosePhotos(name, photos, { config, log }) {
  return runWithAi(config, async (ai) => {
    const parts = [{ text: isPerson(name) ? `Which of these ${photos.length} stock photos can be cut out as ONE paper sticker of a person for a funny, friendly reel in India: ${name}? It must be a real, bright colour photo of ONE adult who fits that role at a glance, seen from the front, with the whole head and shoulders sharp and in the picture and nobody touching or covering them. An Indian or South Asian person comes first when the photos are otherwise equal. Refuse children, famous people, logos and anything unsuitable. Return ONLY JSON: {"best": [numbers of the usable photos, best first]}, or {"best": []} when none is good enough.` : `Which of these ${photos.length} photos can be cut out as ONE paper sticker of: ${name}? It must be a real colour photo (not a drawing, painting, toy or old scan) of exactly that thing, whole, sharp, large in the picture, with nothing in front of it. Everyone must know at a glance what it is, so plain ones without writing come first. Refuse any photo with a person or part of one, a readable brand or logo, or anything unsuitable. Return ONLY JSON: {"best": [numbers of the usable photos, best first; empty if none]}` }];
    photos.forEach((p, n) => parts.push({ text: `Photo ${n + 1}` }, { inline_data: { mime_type: p.data[0] === 0x89 ? "image/png" : "image/jpeg", data: p.data.toString("base64") } }));
    const { data } = await generateJsonWithAi({ ai, parts, temperature: 0.1 });
    return [...new Set((Array.isArray(data?.best) ? data.best : []).map(Number))].filter((n) => photos[n - 1]).map((n) => photos[n - 1]);
  }, { log, order: ["gemini"] });
}

async function cutObject(input, output) {
  await ensureModels(() => {});
  const { stdout } = await runProcess("python", [path.join(PYTHON_HELPERS_DIR, "object_cutout.py"), MODELS_DIR, input, output], { timeoutMs: 90_000 });
  return JSON.parse(stdout.trim().split(/\r?\n/).at(-1));
}

/** A person is cut out like the people in the owner's photos: one missing part of the head is refused. */
async function cutPerson(input, output) {
  await ensureModels(() => {});
  const jobs = `${output}.json`;
  fs.writeFileSync(jobs, JSON.stringify([{ id: "one", input, output }]));
  try {
    const { stdout } = await runProcess("python", [path.join(PYTHON_HELPERS_DIR, "person_cutout.py"), MODELS_DIR, jobs], { timeoutMs: 120_000 });
    const made = JSON.parse(stdout.trim().split(/\r?\n/).at(-1)).one || {};
    return { ...made, ok: Boolean(made.ok) && !(made.headMissing > 0.02) };
  } finally { fs.rmSync(jobs, { force: true }); }
}
const cutAny = (input, output, name) => (isPerson(name) ? cutPerson(input, output) : cutObject(input, output));

function readIndex(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8")); } catch { return {}; }
}
function remember(dir, slug, entry) {
  const file = path.join(dir, "index.json");
  fs.writeFileSync(`${file}.part`, JSON.stringify({ ...readIndex(dir), [slug]: entry }, null, 2));
  fs.renameSync(`${file}.part`, file);
}

async function findNew(name, slug, opts) {
  const { config, log, fetchFn, wait } = opts;
  if (config.pexelsApiKey) {
    try {
      const made = await tryPhotos(name, slug, await searchPexels(name, config.pexelsApiKey, { fetchFn, wait }), opts);
      if (made) return made;
    } catch (err) { log(`Pexels couldn't help: ${err.message}. Trying ${opts.usePixabay ? "Pixabay" : "Wikimedia Commons"}.`); }
  }
  if (opts.browse) {
    try {
      const made = await tryPhotos(name, slug, await opts.browse(name), opts);
      opts.asked.browser = true;
      if (made) return made;
    } catch (err) { log(`Antigravity's browser couldn't help: ${err.message}`); }
  }
  if (opts.usePixabay) {
    try {
      const made = await tryPhotos(name, slug, await pixabayOnceADay(name, slug, opts), opts);
      opts.asked.pixabay = true;
      if (made) return made;
    } catch (err) { log(`Pixabay couldn't help: ${err.message}. Trying Wikimedia Commons.`); }
  }
  if (isPerson(name)) return null;
  try {
    const made = await tryPhotos(name, slug, await searchOpenverse(name, { fetchFn, wait }), opts);
    if (made) return made;
  } catch (err) { log(`Openverse couldn't help: ${err.message}. Trying Wikimedia Commons.`); }
  return tryPhotos(name, slug, await searchPhotos(name, { fetchFn, wait }), opts);
}

async function tryPhotos(name, slug, found, { config, dir, log, fetchFn, choose, cut, wait }) {
  const photos = [];
  let limited = false; // Pixabay can refuse the pictures (429) while its search works: stop asking, and don't call the object missing
  const started = Date.now(); // a slow photo site may not hold up the reel for minutes
  // Flickr's and Pexels' picture servers are quick: all at once, one try each.
  const quick = found.length > 0 && found.every((p) => p.quick);
  if (quick) for (const r of await Promise.allSettled(found.map(async (p) => ({ ...p, data: await ask(p.url, { fetchFn, json: false, wait, tries: 1 }) })))) { if (r.status === "fulfilled") photos.push(r.value); }
  if (!quick) for (const p of found) { if (Date.now() - started > 45_000) break; try { photos.push({ ...p, data: await ask(p.url, { fetchFn, json: false, wait, site: p.licence === "Pixabay" ? PIXABAY_SITE : undefined }) }); } catch (err) { if (err.limited) { limited = true; break; } /* the others may do */ } }
  const none = () => { if (limited) throw new Error("it isn't giving out its pictures right now"); return null; };
  if (!photos.length) return none();
  for (const p of (await choose(name, photos, { config, log })).slice(0, 2)) {
    const raw = path.join(dir, `${slug}.download`);
    fs.writeFileSync(raw, p.data);
    try {
      const made = await cut(raw, path.join(dir, `${slug}.png`), name);
      if (made.ok) return { file: `${slug}.png`, name, width: made.width, height: made.height, ...(isPerson(name) ? { person: true } : {}), title: p.title, page: p.page, licence: p.licence, ...(p.credit ? { credit: p.credit } : {}), at: new Date().toISOString() };
    } finally { fs.rmSync(raw, { force: true }); }
  }
  return none();
}

/**
 * Makes every object the beats ask for drawable. Library names are put right on the beats; the rest come from the kept ones or a new search.
 * Returns name -> { src, w, h }. An object that can't be had is taken off its beat, and what was left out is in the log.
 */
export async function ensureObjects(beats, { missing = [], config, buildDir, log = () => {}, dir = OBJECTS_DIR, fetchFn = fetch, choose = choosePhotos, cut = cutAny, wait, browse = fetchFn === fetch && findAntigravityExe() ? photosInBrowser : null, character = ensureCharacter } = {}) {
  const out = {};
  let searches = 0;
  const usePixabay = Boolean(config?.pixabayApiKey && readPixabayCheck()?.ok);
  fs.mkdirSync(dir, { recursive: true });
  // A browser search takes a minute or two, so three run side by side. What they find is kept, and picked up below.
  const names = browse ? [...new Set(beats.filter((b) => b.object && (!b.prop || b.prop === "none") && !isCharacter(b.object) && !findObject(b.object)).map((b) => String(b.object)))].slice(0, MAX_NEW) : [];
  if (names.length > 1) {
    const left = [...names], opts = { config, buildDir, log, dir, fetchFn, choose, cut, wait, browse };
    await Promise.all([1, 2, 3].map(async () => { while (left.length) await ensureObjects([{ object: left.shift() }], opts); }));
    searches = MAX_NEW;
  }
  for (const b of beats) {
    if (!b.object || (b.prop && b.prop !== "none")) continue;
    if (isCharacter(b.object)) { // the owner's own picture, never searched for
      if (out[b.object]) continue;
      const made = await character(b.object, { log }).catch((err) => (log(`${b.object}: ${err.message}`), null));
      if (!made) { log(`The reel is made without the ${b.object}: there is no picture of it in the characters folder.`); b.object = ""; continue; }
      fs.mkdirSync(buildDir, { recursive: true });
      fs.copyFileSync(made.file, path.join(buildDir, path.basename(made.file)));
      out[b.object] = { src: `assets/real/${path.basename(made.file)}`, w: made.width, h: made.height, sound: "pop" };
      continue;
    }
    const known = findObject(b.object);
    if (known) { b.object = known; continue; }
    const name = String(b.object).toLowerCase().replace(/[^a-z0-9 -]/g, " ").replace(/\s+/g, " ").trim().slice(0, 30), slug = sanitizeSlug(name, "");
    b.object = name;
    if (!slug) { b.object = ""; continue; }
    if (out[name]) continue;
    let kept = readIndex(dir)[slug];
    const missed = kept?.missing && (kept.openverse || isPerson(name)) && (kept.pexels || !config?.pexelsApiKey) && (kept.pixabay || !usePixabay) && (kept.browser || !browse) && Date.now() - Date.parse(kept.at) < RETRY_DAYS * DAY;
    if (!kept?.file || !fs.existsSync(path.join(dir, kept.file))) {
      kept = null;
      if (!missed && searches < MAX_NEW && config?.geminiApiKey && config.mode !== "offline") {
        searches++;
        log(`Looking for a photo of: ${name}...`);
        const asked = { pixabay: false, browser: false }; // only true once Pixabay's photos were looked at, so a miss during an outage is looked for again
        try {
          kept = await findNew(name, slug, { config, dir, log, fetchFn, choose, cut, wait, asked, usePixabay, browse });
          remember(dir, slug, kept || { missing: true, openverse: true, pexels: Boolean(config.pexelsApiKey), ...asked, at: new Date().toISOString() });
        } catch (err) { log(`No photo of ${name} this time: ${err.message}`); } // a failed search may work next time, so it isn't remembered
      }
    }
    if (!kept) { log(`The reel is made without the ${name}: there was no clean photo of it.`); if (!missing.includes(name)) missing.push(name); b.object = ""; continue; }
    fs.mkdirSync(buildDir, { recursive: true });
    fs.copyFileSync(path.join(dir, kept.file), path.join(buildDir, `found-${kept.file}`));
    out[name] = { src: `assets/real/found-${kept.file}`, w: kept.width, h: kept.height, sound: "pop", ...(kept.person ? { person: true } : {}), ...(kept.licence === "Pexels" ? { credit: PEXELS_CREDIT } : kept.credit ? { credit: kept.credit } : {}) };
  }
  return out;
}
