import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createState,
  applyKey,
  stats,
  charStatus,
  createSession,
  recordChunk,
  sessionStats,
  topWorstKeys,
} from "./typingEngine.ts";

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

test("tracks worst keys and aggregates session stats", () => {
  let s1 = createState("ab");
  s1 = applyKey(s1, "x", 0);
  s1 = applyKey(s1, "Backspace", 100);
  s1 = applyKey(s1, "a", 200);
  s1 = applyKey(s1, "y", 300); // wrong final char finishes chunk in default mode

  let s2 = createState("aa");
  s2 = applyKey(s2, "x", 20000);
  s2 = applyKey(s2, "Backspace", 20100);
  s2 = applyKey(s2, "a", 20200);
  s2 = applyKey(s2, "a", 32000);

  let sess = createSession();
  sess = recordChunk(sess, s1);
  sess = recordChunk(sess, s2);
  const st = sessionStats(sess);
  assert.equal(st.chunksDone, 2);
  assert.equal(st.accuracy, 50); // 3 correct / (3 correct + 3 errors)
  assert.deepEqual(topWorstKeys(sess.keyErrors, 2), [
    { key: "a", errors: 2 },
    { key: "b", errors: 1 },
  ]);
  assert.ok(st.wpm > 0);
});
