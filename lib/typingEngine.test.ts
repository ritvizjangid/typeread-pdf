import { test } from "node:test";
import assert from "node:assert/strict";
import { createState, applyKey, stats, charStatus } from "./typingEngine.ts";

test("types a word, counts errors, finishes", () => {
  let s = createState("hi");
  s = applyKey(s, "x", 0);
  assert.equal(s.errors, 1);
  s = applyKey(s, "Backspace", 1);
  s = applyKey(s, "h", 2);
  s = applyKey(s, "i", 3);
  const st = stats(s);
  assert.equal(st.done, true);
  assert.equal(s.errors, 1);
  assert.ok(st.wpm > 0);
  assert.equal(st.accuracy, 67);
});

test("ignores empty target and extra keys after completion", () => {
  const empty = applyKey(createState(""), "a", 10);
  assert.equal(empty.typed, "");
  assert.equal(empty.finishedAt, null);

  let s = applyKey(createState("a"), "a", 1000);
  s = applyKey(s, "b", 2000);
  assert.equal(s.typed, "a");
  assert.equal(charStatus(s, 0), "correct");
});
