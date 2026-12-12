// Pure logic: no React, no DOM. State in, state out.
export type TypingState = {
  target: string;
  typed: string;
  errors: number; // total wrong keystrokes (never decreases)
  startedAt: number | null;
  finishedAt: number | null;
};

export const createState = (target: string): TypingState => ({
  target, typed: "", errors: 0, startedAt: null, finishedAt: null,
});

export function applyKey(s: TypingState, key: string, now = Date.now()): TypingState {
  if (s.finishedAt !== null || s.target.length === 0) return s;
  if (key === "Backspace") return { ...s, typed: s.typed.slice(0, -1) };
  if (key.length !== 1) return s; // ignore Shift, Enter, arrows...
  const startedAt = s.startedAt ?? now;
  const expected = s.target[s.typed.length];
  const typed = s.typed + key;
  const errors = s.errors + (key === expected ? 0 : 1);
  const done = typed.length >= s.target.length;
  return { ...s, typed, errors, startedAt, finishedAt: done ? now : null };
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

export const charStatus = (s: TypingState, i: number): "correct" | "wrong" | "current" | "pending" =>
  i < s.typed.length ? (s.typed[i] === s.target[i] ? "correct" : "wrong")
  : i === s.typed.length ? "current" : "pending";
