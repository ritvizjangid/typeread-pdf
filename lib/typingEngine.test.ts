import { test } from "node:test";
import assert from "node:assert/strict";
import { createState, applyKey, stats } from "./typingEngine.ts";

test("types a word, counts errors, finishes", () => {
  let s = createState("hi");
  s = applyKey(s, "x", 0);
  assert.equal(s.errors, 1);
  s = applyKey(s, "Backspace", 1);
  s = applyKey(s, "h", 2);
  s = applyKey(s, "i", 3);
  assert.equal(stats(s).done, true);
  assert.equal(s.errors, 1);
});
