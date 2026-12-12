// Pure logic: no React, no DOM. State in, state out.
export type TypingState = {
  target: string;
  typed: string;
  errors: number; // total wrong keystrokes (never decreases)
  keyErrors: Record<string, number>; // expected char -> error count
  startedAt: number | null;
  finishedAt: number | null;
};

export type SessionRecord = {
  correctChars: number;
  errors: number;
  elapsedMs: number;
  keyErrors: Record<string, number>;
  chunksDone: number;
};

export const createState = (target: string): TypingState => ({
  target, typed: "", errors: 0, keyErrors: {}, startedAt: null, finishedAt: null,
});

export function applyKey(s: TypingState, key: string, now = Date.now()): TypingState {
  if (s.finishedAt !== null || s.target.length === 0) return s;
  if (key === "Backspace") return { ...s, typed: s.typed.slice(0, -1) };
  if (key.length !== 1) return s; // ignore Shift, Enter, arrows...
  const startedAt = s.startedAt ?? now;
  const expected = s.target[s.typed.length];
  const typed = s.typed + key;
  const wrong = key !== expected;
  const errors = s.errors + (wrong ? 1 : 0);
  const keyErrors = wrong && expected
    ? { ...s.keyErrors, [expected]: (s.keyErrors[expected] ?? 0) + 1 }
    : s.keyErrors;
  const done = typed.length >= s.target.length;
  return { ...s, typed, errors, keyErrors, startedAt, finishedAt: done ? now : null };
}

export function topWorstKeys(keyErrors: Record<string, number>, limit = 5) {
  return Object.entries(keyErrors)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key, errors]) => ({ key, errors }));
}

export function stats(s: TypingState, now = Date.now()) {
  const end = s.finishedAt ?? now;
  const mins = s.startedAt !== null ? Math.max((end - s.startedAt) / 60000, 1 / 600) : 0;
  const correct = [...s.typed].filter((c, i) => c === s.target[i]).length;
  return {
    wpm: mins ? Math.round(correct / 5 / mins) : 0,
    accuracy: s.typed.length + (s.errors - (s.typed.length - correct)) > 0
      ? Math.round((correct / (correct + s.errors)) * 100) : 100,
    done: s.finishedAt !== null,
  };
}

export const createSession = (): SessionRecord => ({
  correctChars: 0, errors: 0, elapsedMs: 0, keyErrors: {}, chunksDone: 0,
});

export function recordChunk(session: SessionRecord, s: TypingState): SessionRecord {
  const correct = [...s.typed].filter((c, i) => c === s.target[i]).length;
  const elapsed = s.startedAt !== null && s.finishedAt !== null
    ? Math.max(s.finishedAt - s.startedAt, 100)
    : 0;
  const keyErrors = { ...session.keyErrors };
  for (const [k, count] of Object.entries(s.keyErrors)) {
    keyErrors[k] = (keyErrors[k] ?? 0) + count;
  }
  return {
    correctChars: session.correctChars + correct,
    errors: session.errors + s.errors,
    elapsedMs: session.elapsedMs + elapsed,
    keyErrors,
    chunksDone: session.chunksDone + 1,
  };
}

export function sessionStats(session: SessionRecord) {
  const mins = session.elapsedMs > 0 ? Math.max(session.elapsedMs / 60000, 1 / 600) : 0;
  const total = session.correctChars + session.errors;
  return {
    wpm: mins ? Math.round(session.correctChars / 5 / mins) : 0,
    accuracy: total > 0 ? Math.round((session.correctChars / total) * 100) : 100,
    worstKeys: topWorstKeys(session.keyErrors),
    chunksDone: session.chunksDone,
  };
}

export const charStatus = (s: TypingState, i: number): "correct" | "wrong" | "current" | "pending" =>
  i < s.typed.length ? (s.typed[i] === s.target[i] ? "correct" : "wrong")
  : i === s.typed.length ? "current" : "pending";
