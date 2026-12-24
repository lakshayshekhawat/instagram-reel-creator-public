import test from "node:test";
import assert from "node:assert/strict";
import { cleanSticker, endcardText } from "../lib/composer.mjs";

test("the end card only asks for what the script asks for", () => {
  assert.deepEqual(endcardText({ spokenLine: "Start simple. Save this for your next build." }), { ctaText: "save this", promptLine: "Start simple. Save this for your next build." });
  assert.equal(endcardText({ spokenLine: "Comment SETUP and I'll send it" }).ctaText, "Comment SETUP");
  assert.equal(endcardText({ spokenLine: "See you tomorrow." }).ctaText, "");
});

test("HOOK is only shown when the reel is about a hook", () => {
  assert.equal(cleanSticker("HOOK", "[Close-up. Sticker: HOOK]\nMe: A simple app."), "");
  assert.equal(cleanSticker("HOOK", "Me: So I built a hook."), "HOOK");
  assert.equal(cleanSticker("PUSH BACK", "x"), "PUSH BACK");
});
