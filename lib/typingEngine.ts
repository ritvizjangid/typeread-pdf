// Pure logic: no React, no DOM. State in, state out.
/** Lenient advances the cursor on mistakes; strict blocks until the expected key is typed. */
export type TypingMode = "lenient" | "strict";

export type TypingState = {
  target: string;
  typed: string;
  errors: number; // total wrong keystrokes (never decreases)
  keyErrors: Record<string, number>; // expected char -> error count
  streak: number;
  bestStreak: number;
  startedAt: number | null;
  finishedAt: number | null;
};

export type WeakSentence = {
  text: string;
  errors: number;
  accuracy: number;
};

export type SessionRecord = {
  correctChars: number;
  errors: number;
  elapsedMs: number;
  keyErrors: Record<string, number>;
  chunksDone: number;
  score: number;
  bestStreak: number;
};

export const createState = (target: string): TypingState => ({
  target, typed: "", errors: 0, keyErrors: {}, streak: 0, bestStreak: 0, startedAt: null, finishedAt: null,
});

/** Applies a single key event to TypingState and returns the next immutable state. */
export function applyKey(
  s: TypingState,
  key: string,
  now = Date.now(),
  mode: TypingMode = "lenient",
): TypingState {
  if (s.finishedAt !== null || s.target.length === 0) return s;
  if (key === "Backspace") return { ...s, typed: s.typed.slice(0, -1) };
  if (key.length !== 1) return s; // ignore Shift, Enter, arrows...
  const startedAt = s.startedAt ?? now;
  const expected = s.target[s.typed.length];
  const wrong = key !== expected;
  const errors = s.errors + (wrong ? 1 : 0);
  const streak = wrong ? 0 : s.streak + 1;
  const bestStreak = Math.max(s.bestStreak, streak);
  const keyErrors = wrong && expected
    ? { ...s.keyErrors, [expected]: (s.keyErrors[expected] ?? 0) + 1 }
    : s.keyErrors;
  if (mode === "strict" && wrong) {
    return { ...s, errors, keyErrors, streak, bestStreak, startedAt };
  }
  const typed = s.typed + key;
  const done = typed.length >= s.target.length;
  return { ...s, typed, errors, keyErrors, streak, bestStreak, startedAt, finishedAt: done ? now : null };
}

/** Returns the most frequently missed expected characters, sorted descending. */
export function topWorstKeys(keyErrors: Record<string, number>, limit = 5) {
  return Object.entries(keyErrors)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key, errors]) => ({ key, errors }));
}

/** Computes live WPM (5 chars/word), accuracy, and completion for a single chunk. */
export function stats(s: TypingState, now = Date.now()) {
  const end = s.finishedAt ?? now;
  // Explicit null check so timestamp 0 (e.g. in unit tests) is not treated as unstarted.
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
  correctChars: 0, errors: 0, elapsedMs: 0, keyErrors: {}, chunksDone: 0, score: 0, bestStreak: 0,
});

/** Computes game points for a completed chunk based on accuracy, streak, and error penalty. */
export function scoreChunk(s: TypingState): number {
  const correct = [...s.typed].filter((c, i) => c === s.target[i]).length;
  const acc = stats(s).accuracy;
  return Math.max(0, Math.round(correct * 10 * (acc / 100) + s.bestStreak * 2 - s.errors * 5));
}

/** Picks the hardest mistaken sentences first for "retype weakest sentences" drills. */
export function weakestSentences(items: WeakSentence[], limit = 10): string[] {
  return [...items]
    .filter((w) => w.errors > 0 && w.text.length > 0)
    .sort((a, b) => b.errors - a.errors || a.accuracy - b.accuracy)
    .slice(0, limit)
    .map((w) => w.text);
}

/** Folds a finished chunk's metrics into the running SessionRecord. */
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
    score: session.score + scoreChunk(s),
    bestStreak: Math.max(session.bestStreak, s.bestStreak),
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
    score: session.score,
    bestStreak: session.bestStreak,
  };
}

export const charStatus = (s: TypingState, i: number): "correct" | "wrong" | "current" | "pending" =>
  i < s.typed.length ? (s.typed[i] === s.target[i] ? "correct" : "wrong")
  : i === s.typed.length ? "current" : "pending";
