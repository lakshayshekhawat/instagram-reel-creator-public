// The Presenter tab: making a reel there, and keeping the owner's own version safe from new scenes. Runs a real server on empty storage.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

const PORT = 4300 + (process.pid % 500);
const API = `http://127.0.0.1:${PORT}/api/projects`;
const storage = fs.mkdtempSync(path.join(os.tmpdir(), "rs-presenter-tab-"));
let server;

const call = async (url, method = "GET", body) => {
  const res = await fetch(url, { method, body: body && typeof body !== "string" ? JSON.stringify(body) : body, headers: { "Content-Type": "application/json" } });
  return { status: res.status, ...(await res.json()) };
};
const change = (id, patch) => {
  const file = path.join(storage, "projects", id, "meta.json");
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), ...patch }));
};
const make = async (extra) => (await call(API, "POST", { title: "Talk", format: "paper-cut", characterOverlay: "alex", ...extra })).project;

before(async () => {
  server = spawn(process.execPath, ["server.mjs"], { env: { ...process.env, REEL_STUDIO_STORAGE: storage, PORT: String(PORT), REEL_STUDIO_AUTOPILOT: "0" }, stdio: "ignore" });
  for (let i = 0; i < 100; i++) {
    if (await fetch(API).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("The test server didn't start.");
});
after(async () => {
  const gone = new Promise((r) => server.once("exit", r));
  server.kill();
  await gone;
  fs.rmSync(storage, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test("a reel made in the Presenter tab keeps its look; other paper-cuts can't be given one by accident", async () => {
  const talk = await make({ paperTheme: "presenter" });
  assert.deepEqual([talk.format, talk.paperTheme], ["paper-cut", "presenter"]);
  assert.equal((await call(`${API}/${talk.id}`)).project.paperTheme, "presenter");
  assert.notEqual((await make({})).paperTheme, "presenter");
  assert.notEqual((await make({ format: "reel", paperTheme: "presenter" })).paperTheme, "presenter");
});

test("the owner's video needs a finished hands-free reel of this style, and a real video file", async () => {
  const send = (id, name = "me.mp4") => call(`${API}/${id}/recording?filename=${name}`, "PUT", "not a video");
  const talk = await make({ paperTheme: "presenter" });
  assert.match((await send(talk.id)).error, /hands-free version first/);
  const plain = await make({});
  change(plain.id, { draftUrl: "/x.mp4" });
  assert.match((await send(plain.id)).error, /hands-free version first/);
  change(talk.id, { draftUrl: "/x.mp4" });
  assert.match((await send(talk.id, "me.txt")).error, /MP4 or MOV/);
  assert.equal((await send(talk.id)).status, 400);
  const { projects } = await call(API);
  assert.equal(projects.some((p) => p.versionOf === talk.id), false); // nothing half-made is left behind
  change(talk.id, { recorded: "me.mp4", recordedFrom: "gone" });
  assert.match((await send(talk.id)).error, /was deleted/);
});

test("a recorded version can't get new scenes and can't lose the ones it was recorded for", async () => {
  const mine = await make({ paperTheme: "presenter" });
  change(mine.id, { recorded: "me.mp4", draftUrl: "/x.mp4" });
  const plan = path.join(storage, "projects", mine.id, "raw-plan.json");
  fs.writeFileSync(plan, "{}");
  for (const action of ["revise", "revise-draft", "discard"]) assert.equal((await call(`${API}/${mine.id}/${action}`, "POST", { feedback: "faster" })).status, 409, action);
  assert.ok(fs.existsSync(plan));
});
