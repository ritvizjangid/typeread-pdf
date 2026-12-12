"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { extractPages, ocrPages } from "@/lib/pdf";
import { cleanPagesAndChunk } from "@/lib/cleanText";
import {
  applyKey,
  charStatus,
  createSession,
  createState,
  recordChunk,
  scoreChunk,
  sessionStats,
  stats,
  topWorstKeys,
  weakestSentences,
  type SessionRecord,
  type TypingMode,
  type TypingState,
  type WeakSentence,
} from "@/lib/typingEngine";
import { deleteBook, listBooks, recordBookProgress, saveBook, updateBookPosition, type StoredBook } from "@/lib/storage";

const COLORS = { correct: "#6ee7a0", wrong: "#ff6b6b", current: "#fff", pending: "#6b7280" } as const;
const fmtKey = (k: string) => (k === " " ? "Space" : k);

type Settings = {
  fontSize: number;
  mode: TypingMode;
  showNextChunk: boolean;
  blurAhead: boolean;
};

const DEFAULT_SETTINGS: Settings = {
  fontSize: 24,
  mode: "lenient",
  showNextChunk: true,
  blurAhead: false,
};

export default function Home() {
  const [bookId, setBookId] = useState("");
  const [name, setName] = useState("");
  const [chunks, setChunks] = useState<string[]>([]);
  const [chunkPages, setChunkPages] = useState<number[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [idx, setIdx] = useState(0);
  const [pageScores, setPageScores] = useState<Record<number, number>>({});
  const [weakChunks, setWeakChunks] = useState<Record<number, WeakSentence>>({});
  const [drillMode, setDrillMode] = useState(false);
  const [library, setLibrary] = useState<StoredBook[]>([]);
  const [state, setState] = useState<TypingState | null>(null);
  const [session, setSession] = useState<SessionRecord>(createSession);
  const [now, setNow] = useState(Date.now());
  const [loading, setLoading] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState("Extracting PDF text...");
  const [pendingScanFile, setPendingScanFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  // Prevents double-recording a finished chunk across timer re-renders.
  const recordedRef = useRef(false);

  // Load persisted UI settings after mount to avoid SSR/client hydration mismatch.
  useEffect(() => {
    try {
      const raw = localStorage.getItem("typeread:settings");
      if (raw) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
    } catch {}
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try { localStorage.setItem("typeread:settings", JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);

  const load = useCallback((c: string[], i: number, cp: number[] = [], tp = 0) => {
    recordedRef.current = false;
    setChunks(c);
    setChunkPages(cp);
    setTotalPages(tp);
    setIdx(i);
    setState(c.length ? createState(c[i] ?? "") : null);
  }, []);

  const refreshLibrary = useCallback(async () => {
    setLibrary(await listBooks());
  }, []);

  const openBook = useCallback((book: StoredBook) => {
    const safeIdx = Math.min(book.idx, Math.max(book.chunks.length - 1, 0));
    setBookId(book.id);
    setName(book.name);
    setPageScores(book.pageScores ?? {});
    setWeakChunks(book.weakChunks ?? {});
    setDrillMode(false);
    setPendingScanFile(null);
    setError("");
    load(book.chunks, safeIdx, book.chunkPages ?? [], book.totalPages ?? 0);
  }, [load]);

  // Auto-resume the most recently opened book on initial load.
  useEffect(() => {
    listBooks().then((books) => {
      setLibrary(books);
      if (books[0]) openBook(books[0]);
    }).catch(() => {});
  }, [openBook]);

  /** Cleans, chunks, and persists extracted pages in IndexedDB while preserving prior position. */
  async function saveExtractedPages(f: File, pages: string[]) {
    const { chunks: c, chunkPages: cp, totalPages: tp } = cleanPagesAndChunk(pages);
    if (!c.length) {
      setBookId("");
      setName(f.name);
      load([], 0);
      return false;
    }
    const existing = library.find((b) => b.id === f.name);
    const legacyPos = Number(localStorage.getItem(`pos:${f.name}`) ?? 0);
    const savedIdx = existing ? existing.idx : legacyPos;
    const clampedIdx = Math.min(savedIdx, Math.max(c.length - 1, 0));
    const book: StoredBook = {
      id: f.name, name: f.name, chunks: c, chunkPages: cp, totalPages: tp, idx: clampedIdx, updatedAt: Date.now(),
    };
    await saveBook(book);
    openBook(book);
    await refreshLibrary();
    return true;
  }

  /** Handles PDF upload: tries embedded text first, or offers lazy OCR if all pages are empty. */
  async function onFile(f: File) {
    setLoading(true);
    setLoadingMsg("Extracting PDF text...");
    setPendingScanFile(null);
    setError("");
    try {
      const pages = await extractPages(f);
      if (pages.every((p) => !p.trim())) {
        setBookId("");
        setName(f.name);
        load([], 0);
        setPendingScanFile(f);
        return;
      }
      const ok = await saveExtractedPages(f, pages);
      if (!ok) setError("No extractable text found in this PDF.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read PDF.");
    } finally {
      setLoading(false);
    }
  }

  async function runOcr() {
    if (!pendingScanFile) return;
    const f = pendingScanFile;
    setLoading(true);
    setLoadingMsg("Loading OCR engine...");
    setError("");
    try {
      const pages = await ocrPages(f, (done, total) => setLoadingMsg(`Running OCR (${done}/${total} pages)...`));
      setPendingScanFile(null);
      const ok = await saveExtractedPages(f, pages);
      if (!ok) setError("OCR found no readable text in this PDF.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "OCR failed.");
    } finally {
      setLoading(false);
    }
  }

  // Persist chunk cursor changes for the active book (skipped during weakest-sentences drills).
  useEffect(() => {
    if (!bookId || drillMode) return;
    updateBookPosition(bookId, idx)
      .then(() => setLibrary((prev) => prev.map((b) => (b.id === bookId ? { ...b, idx, updatedAt: Date.now() } : b))))
      .catch(() => {});
  }, [bookId, idx, drillMode]);
  // Periodic tick keeps live WPM updating while typing.
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);

  const st = state ? stats(state, now) : null;
  const isDone = st?.done ?? false;
  // Record session metrics, page score, and mistakes once per chunk completion.
  useEffect(() => {
    if (isDone && state && st && !recordedRef.current) {
      recordedRef.current = true;
      setSession((prev) => recordChunk(prev, state));
      if (bookId && !drillMode) {
        const page = chunkPages[idx] ?? 1;
        const pts = scoreChunk(state);
        const weak: WeakSentence | undefined = state.errors > 0
          ? { text: state.target, errors: state.errors, accuracy: st.accuracy }
          : undefined;
        recordBookProgress(bookId, page, idx, pts, weak).then((updated) => {
          if (!updated) return;
          setPageScores(updated.pageScores ?? {});
          setWeakChunks(updated.weakChunks ?? {});
          setLibrary((prev) => prev.map((b) => (b.id === bookId ? updated : b)));
        }).catch(() => {});
      }
    }
  }, [isDone, state, st, bookId, drillMode, chunkPages, idx]);

  const startDrill = useCallback(() => {
    const weakList = weakestSentences(Object.values(weakChunks));
    if (!weakList.length) return;
    setDrillMode(true);
    load(weakList, 0, [], 0);
  }, [weakChunks, load]);

  const exitDrill = useCallback(() => {
    const active = library.find((b) => b.id === bookId);
    if (active) openBook(active);
  }, [library, bookId, openBook]);

  const nextChunk = useCallback(() => {
    if (idx < chunks.length - 1) load(chunks, idx + 1, chunkPages, totalPages);
  }, [idx, chunks, chunkPages, totalPages, load]);

  // Global key listener drives typing; skips modifier shortcuts and focused form controls.
  const hasTarget = state !== null;
  useEffect(() => {
    if (!hasTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Enter" && isDone) {
        e.preventDefault();
        nextChunk();
        return;
      }
      if (e.key === " " || e.key === "Backspace") e.preventDefault();
      setState((s) => (s ? applyKey(s, e.key, Date.now(), settings.mode) : s));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hasTarget, isDone, nextChunk, settings.mode]);

  const sess = sessionStats(session);
  const currentPage = chunkPages[idx];
  const currentPageScore = currentPage ? (pageScores[currentPage] ?? 0) : 0;
  const weakList = weakestSentences(Object.values(weakChunks));
  const progressPct = chunks.length ? Math.round(((idx + (isDone ? 1 : 0)) / chunks.length) * 100) : 0;
  const chunkWorst = state ? topWorstKeys(state.keyErrors, 4) : [];
  const nextChunkText = idx < chunks.length - 1 ? chunks[idx + 1] : "";
  // Keep the active word sharp while blurring everything after the next space.
  const blurBoundary = (() => {
    if (!state || !settings.blurAhead) return Infinity;
    const sp = state.target.indexOf(" ", state.typed.length);
    return sp === -1 ? state.target.length : sp + 1;
  })();

  return (
    <main style={{ maxWidth: 800, margin: "0 auto", padding: 32 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <h1 style={{ margin: 0 }}>typeread-pdf</h1>
        <div style={{ display: "flex", gap: 8 }}>
          {!drillMode && weakList.length > 0 && (
            <button
              type="button"
              onClick={(e) => { e.currentTarget.blur(); startDrill(); }}
              style={{ background: "#1f2937", color: "#fbbf24", border: "1px solid #fbbf2466",
                borderRadius: 6, padding: "6px 10px", cursor: "pointer", fontSize: 13 }}
            >
              Retype weakest sentences ({weakList.length})
            </button>
          )}
          {drillMode && (
            <button
              type="button"
              onClick={(e) => { e.currentTarget.blur(); exitDrill(); }}
              style={{ background: "#1f2937", color: "#93c5fd", border: "1px solid #93c5fd66",
                borderRadius: 6, padding: "6px 10px", cursor: "pointer", fontSize: 13 }}
            >
              Back to book
            </button>
          )}
          <button
            type="button"
            onClick={(e) => { e.currentTarget.blur(); setSettingsOpen((o) => !o); }}
            style={{ background: "#151821", color: "#cbd5e1", border: "1px solid #374151",
              borderRadius: 6, padding: "6px 10px", cursor: "pointer", fontSize: 13 }}
          >
            Settings
          </button>
        </div>
      </div>
      {settingsOpen && (
        <div style={{ marginTop: 12, padding: 14, background: "#151821", borderRadius: 8,
          display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center", fontSize: 13 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
            Font size ({settings.fontSize}px)
            <input
              type="range"
              min={16}
              max={36}
              step={2}
              value={settings.fontSize}
              onChange={(e) => { updateSettings({ fontSize: Number(e.target.value) }); e.currentTarget.blur(); }}
            />
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
            Mode
            <select
              value={settings.mode}
              onChange={(e) => { updateSettings({ mode: e.target.value as TypingMode }); e.currentTarget.blur(); }}
              style={{ background: "#0f1115", color: "#e6e6e6", border: "1px solid #374151", borderRadius: 4, padding: "2px 6px" }}
            >
              <option value="lenient">Lenient</option>
              <option value="strict">Strict</option>
            </select>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={settings.showNextChunk}
              onChange={(e) => { updateSettings({ showNextChunk: e.target.checked }); e.currentTarget.blur(); }}
            />
            Show next chunk dimmed
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={settings.blurAhead}
              onChange={(e) => { updateSettings({ blurAhead: e.target.checked }); e.currentTarget.blur(); }}
            />
            Blur ahead
          </label>
        </div>
      )}
      <div style={{ marginTop: 12 }}>
        <input
          type="file"
          accept="application/pdf"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.currentTarget.blur();
            e.currentTarget.value = "";
            if (file) onFile(file);
          }}
        />
      </div>
      {loading && <p>{loadingMsg}</p>}
      {!loading && pendingScanFile && (
        <div style={{ marginTop: 12, padding: "10px 14px", background: "#171c26", borderRadius: 6,
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 14 }}>
            All pages in <strong>{pendingScanFile.name}</strong> returned empty text (scanned PDF).
          </span>
          <button
            type="button"
            onClick={(e) => { e.currentTarget.blur(); runOcr(); }}
            style={{ background: "#6ee7a0", color: "#0f1115", border: "none", borderRadius: 6,
              padding: "6px 12px", fontWeight: 600, cursor: "pointer", fontSize: 13 }}
          >
            Run OCR (tesseract.js)
          </button>
        </div>
      )}
      {error && <p style={{ color: "#ff6b6b" }}>{error}</p>}
      {sess.chunksDone > 0 && (
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 16, padding: "10px 14px",
          background: "#151821", borderRadius: 6, fontSize: 13, color: "#cbd5e1" }}>
          <span>Session: {sess.chunksDone} chunks</span>
          <span>{sess.wpm} WPM</span>
          <span>{sess.accuracy}% acc</span>
          <span>Score: {sess.score}</span>
          <span>Best streak: {sess.bestStreak}</span>
          {sess.worstKeys.length > 0 && (
            <span>Worst keys: {sess.worstKeys.map((w) => `${fmtKey(w.key)}(${w.errors})`).join(" ")}</span>
          )}
        </div>
      )}
      {state && st && (
        <>
          <div style={{ marginTop: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, fontSize: 14, color: "#cbd5e1", marginBottom: 6 }}>
              <span>
                {drillMode ? "Weakest sentences drill" : name}
                {!drillMode && currentPage && totalPages ? ` - page ${currentPage}/${totalPages} (score ${currentPageScore})` : ""}
                {` - chunk ${idx + 1}/${chunks.length}`}
              </span>
              <span>Streak {state.streak} · {st.wpm} WPM · {st.accuracy}% acc</span>
            </div>
            <div style={{ height: 6, background: "#262933", borderRadius: 999, overflow: "hidden" }}>
              <div style={{ width: `${progressPct}%`, height: "100%", background: drillMode ? "#fbbf24" : "#6ee7a0", transition: "width 150ms" }} />
            </div>
          </div>
          <div style={{ fontFamily: "ui-monospace, monospace", fontSize: settings.fontSize, lineHeight: 1.7, marginTop: 20 }}>
            {[...state.target].map((ch, i) => {
              const s = charStatus(state, i);
              const blurred = settings.blurAhead && i >= blurBoundary;
              return (
                <span key={i} style={{
                  color: COLORS[s],
                  borderBottom: s === "current" ? "2px solid #fff" : "none",
                  background: s === "wrong" ? "#ff6b6b33" : "none",
                  filter: blurred ? "blur(4px)" : "none",
                  transition: "filter 120ms",
                }}>{ch}</span>
              );
            })}
          </div>
          {settings.showNextChunk && nextChunkText && (
            <p style={{
              fontFamily: "ui-monospace, monospace",
              fontSize: Math.max(14, settings.fontSize - 6),
              lineHeight: 1.6,
              color: "#6b7280",
              opacity: 0.55,
              marginTop: 14,
              filter: settings.blurAhead ? "blur(4px)" : "none",
            }}>
              {nextChunkText}
            </p>
          )}
          {st.done && (
            <div style={{ marginTop: 20, padding: "12px 16px", background: "#171c26", borderRadius: 8,
              display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <div style={{ fontSize: 14 }}>
                <strong>Chunk {idx + 1} complete</strong> · {st.wpm} WPM · {st.accuracy}% acc · {state.errors} err
                {chunkWorst.length > 0 && (
                  <span style={{ color: "#fca5a5" }}> · missed: {chunkWorst.map((w) => `${fmtKey(w.key)}(${w.errors})`).join(" ")}</span>
                )}
              </div>
              {idx < chunks.length - 1 ? (
                <button
                  type="button"
                  onClick={(e) => { e.currentTarget.blur(); nextChunk(); }}
                  style={{ background: "#6ee7a0", color: "#0f1115", border: "none", borderRadius: 6,
                    padding: "6px 12px", fontWeight: 600, cursor: "pointer" }}
                >
                  Next chunk (Enter)
                </button>
              ) : (
                <span style={{ color: "#6ee7a0", fontWeight: 600 }}>{drillMode ? "Drill finished!" : "Book finished!"}</span>
              )}
            </div>
          )}
        </>
      )}
      {library.length > 0 && (
        <section style={{ marginTop: 32, borderTop: "1px solid #262933", paddingTop: 16 }}>
          <h2 style={{ fontSize: 16, margin: "0 0 12px" }}>Library</h2>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
            {library.map((b) => (
              <li key={b.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "8px 12px", background: b.id === bookId ? "#1d2230" : "#151821", borderRadius: 6 }}>
                <button
                  type="button"
                  onClick={(e) => { e.currentTarget.blur(); openBook(b); }}
                  style={{ background: "none", border: "none", color: "inherit", cursor: "pointer",
                    textAlign: "left", padding: 0, font: "inherit", flex: 1 }}
                >
                  {b.name} <span style={{ color: "#9ca3af", fontSize: 13 }}>({b.idx + 1}/{b.chunks.length})</span>
                </button>
                <button
                  type="button"
                  onClick={async (e) => {
                    e.currentTarget.blur();
                    await deleteBook(b.id);
                    if (b.id === bookId) { setBookId(""); setName(""); load([], 0); }
                    await refreshLibrary();
                  }}
                  style={{ background: "none", border: "1px solid #374151", color: "#9ca3af",
                    borderRadius: 4, padding: "2px 8px", cursor: "pointer", fontSize: 12 }}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
