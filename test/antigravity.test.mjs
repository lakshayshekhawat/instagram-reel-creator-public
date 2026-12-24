import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.REEL_STUDIO_STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), "agy-"));
const { ANTIGRAVITY, generateJsonWithAntigravity, readAntigravity, writeTask } = await import("../lib/antigravity-cli.mjs");
const { buildConfig, aiFor, cleanChoice } = await import("../lib/ai-router.mjs");
const { modelLabel } = await import("../lib/ai-models.mjs");
const ok = (response) => ({ stdout: JSON.stringify({ status: "SUCCESS", response }), stderr: "" });

test("the request and its pictures are written down whole, and the folder is cleared afterwards", async () => {
  let seen = null;
  const long = "rule ".repeat(30000), png = Buffer.from("picture");
  const out = await generateJsonWithAntigravity({ exe: "agy", parts: [{ text: long }, { inline_data: { mime_type: "image/png", data: png.toString("base64") } }], run: async ({ cwd, prompt }) => {
    seen = { cwd, prompt, text: fs.readFileSync(path.join(cwd, "request.md"), "utf8"), pic: fs.readFileSync(path.join(cwd, "picture-1.png")) };
    return ok('```json\n{"a": 1}\n```');
  } });
  assert.deepEqual(out, { model: ANTIGRAVITY, data: { a: 1 } });
  assert.ok(seen.text.startsWith(long) && seen.text.includes("picture-1.png") && seen.pic.equals(png));
  assert.ok(seen.prompt.length < 1000); assert.equal(fs.existsSync(seen.cwd), false);
  assert.throws(() => writeTask(process.env.REEL_STUDIO_STORAGE, [{ file_data: { file_uri: "x" } }]), /uploaded clip/);
});

test("an answer that isn't JSON is asked for once more, other failures say why without the owner's email", async () => {
  let n = 0;
  assert.deepEqual((await generateJsonWithAntigravity({ exe: "agy", parts: [{ text: "x" }], run: async () => ok(++n === 1 ? "sorry" : '{"b":2}') })).data, { b: 2 });
  await assert.rejects(generateJsonWithAntigravity({ exe: "", parts: [] }), /isn't installed/);
  assert.throws(() => readAntigravity("", "error for a.b@c.com: please sign in"), (e) => e.kind === "signed-out" && !/@/.test(e.message));
  assert.throws(() => readAntigravity(JSON.stringify({ status: "ERROR", error: "quota exceeded" })), (e) => e.kind === "limit");
});

test("it can be picked for one post, and is then never swapped", () => {
  const pick = cleanChoice({ ai: "gemini", model: ANTIGRAVITY });
  assert.deepEqual(pick, { ai: "gemini", model: ANTIGRAVITY });
  const ai = aiFor("gemini", buildConfig({ geminiApiKey: "k", mode: "auto" }, pick));
  assert.equal(ai.model, ANTIGRAVITY); assert.equal(ai.exact, true);
  assert.equal(modelLabel(ANTIGRAVITY), "Gemini in Antigravity");
});

test("its browser finds stock photos, only from the one site, and people are cut out as people", async () => {
  const { photosInBrowser } = await import("../lib/antigravity-cli.mjs"), { ensureObjects } = await import("../lib/object-search.mjs");
  let allow = [], prompt = "";
  const photos = await photosInBrowser('Angry "boss" $(x)', { exe: "agy", run: async (o) => { allow = o.allow; prompt = o.prompt; return ok(JSON.stringify({ photos: [{ page: "https://www.pexels.com/photo/angry-man-7927255/", alt: "man" }, { page: "https://evil.example/photo/1234/" }, { page: "https://www.pexels.com/photo/angry-man-7927255/" }] })); } });
  assert.equal(photos.length, 1); assert.match(photos[0].url, /^https:\/\/images\.pexels\.com\/photos\/7927255\//);
  assert.match(prompt, /search\/angry%20boss%20x\//); assert.ok(allow.length && allow.every((r) => /pexels\.com|browser_(navigate|snapshot|wait_for|close)\)$/.test(r)));
  const dir = path.join(process.env.REEL_STUDIO_STORAGE, "o"), searched = [];
  const beats = ["angry boss", "red kettle", "blue kettle"].map((object) => ({ object }));
  const made = await ensureObjects(beats, { config: { geminiApiKey: "k" }, dir, buildDir: path.join(dir, "b"), fetchFn: async () => new Response(Buffer.from("x"), { headers: { "content-type": "image/jpeg" } }), choose: async (_, p) => p, browse: async (n) => { searched.push(n); return photos; }, cut: async (_, out) => { fs.writeFileSync(out, "png"); return { ok: true, width: 10, height: 12 }; } });
  assert.equal(made["angry boss"].person, true); assert.equal(made["red kettle"].person, undefined);
  assert.equal(searched.length, 3); assert.equal(Object.keys(made).length, 3);
});
