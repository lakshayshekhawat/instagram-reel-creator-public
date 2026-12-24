import test from "node:test";
import assert from "node:assert/strict";
import { CHECKS, checkFinished, cleanReview, currentReview, reviewKey } from "../lib/reviewer.mjs";

test("exporting keeps the check; a new draft needs a new one", () => {
  const p = { draftUrl: "/d1.mp4", finalUrl: null };
  p.review = { of: reviewKey(p) };
  assert.ok(currentReview({ ...p, finalUrl: "/f1.mp4" }));
  assert.equal(currentReview({ ...p, draftUrl: "/d2.mp4" }), null);
});

test("an incomplete check is refused, never shown as passed", () => {
  const checks = Object.fromEntries(Object.keys(CHECKS).map((k) => [k, { ok: true, note: "" }]));
  assert.ok(cleanReview({ checks, score: 6 }));
  assert.equal(cleanReview({ checks: { ...checks, facts: {} } }), null);
});

test("a check that can't run doesn't fail the finished post", async () => {
  const lines = [];
  await checkFinished({ projectId: "x", config: {}, log: (m) => lines.push(m), review: async () => { throw new Error("limit reached"); } });
  assert.match(lines.at(-1), /didn't run: limit reached/);
});
