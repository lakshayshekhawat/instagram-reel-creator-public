import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const storage = fs.mkdtempSync(path.join(os.tmpdir(), "reel-research-"));
process.env.REEL_STUDIO_STORAGE = storage;
const { cleanFindings, readResearch, refreshResearch, researchText, REFRESH_MS } = await import("../lib/research.mjs");
test.after(() => fs.rmSync(storage, { recursive: true, force: true }));

const good = (n) => ({ area: "planning", advice: `Do ${n}`, evidence: "a study", source: "Buffer", url: `https://example.com/${n}` });
const DAY = 24 * 60 * 60 * 1000;

test("a finding without a real web address is dropped", () => {
  assert.equal(cleanFindings([good(1), { ...good(2), url: "javascript:alert(1)" }, { ...good(3), url: "" }]).length, 1);
});

test("research refreshes weekly, and a failed search keeps the last good note", async () => {
  let asked = 0;
  const answer = (findings) => async () => { asked++; return { data: { findings }, provider: "claude:test" }; };
  const now = Date.parse("2026-12-23T10:00:00Z");
  assert.equal(researchText(), "");
  await refreshResearch({ today: "2026-12-23", now, search: answer([good(1), good(2), good(3)]) });
  assert.match(researchText(), /Do 2/);
  await refreshResearch({ today: "2026-12-24", now: now + DAY, search: answer([]) });
  assert.equal(asked, 1, "not asked again within the week");
  const later = now + REFRESH_MS + 1;
  await refreshResearch({ today: "2026-12-30", now: later, search: async () => { asked++; throw new Error("limit"); } });
  assert.equal(readResearch().findings.length, 3);
  await refreshResearch({ today: "2026-12-30", now: later + 1000, search: answer([good(9)]) });
  assert.equal(asked, 2, "a failed search waits a day before trying again");
});

test("weekly ideas are added to the owner's note, never twice, and the owner's words stay", async () => {
  const { addIdeas, notePath } = await import("../lib/creator-note.mjs");
  assert.ok(notePath().startsWith(storage), "a test never writes in the real note");
  fs.writeFileSync(notePath(), "# Mine\n\n- [x] my own line\n\n<!-- new ideas go under this line -->\n");
  const idea = (n) => ({ idea: `Try ${n}`, why: "It works", url: `https://example.com/${n}` });
  fs.rmSync(path.join(storage, "research.json"), { force: true });
  await refreshResearch({ today: "2026-12-31", search: async () => ({ data: { findings: [good(1), good(2), good(3)], ideas: [idea("walking"), { idea: "no source" }] }, provider: "claude:test" }) });
  assert.equal(addIdeas([idea("walking"), idea("doors")], "2027-01-07"), 1);
  const note = fs.readFileSync(notePath(), "utf8");
  assert.match(note, /my own line[\s\S]*Week of 2027-01-07[\s\S]*Try doors[\s\S]*Week of 2026-12-31[\s\S]*Try walking/);
  assert.equal(note.match(/Try walking/g).length, 1);
  assert.doesNotMatch(note + researchText(), /no source/);
  assert.doesNotMatch(researchText(), /Try walking/);
});
