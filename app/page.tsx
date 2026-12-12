"use client";
import { useCallback, useEffect, useState } from "react";
import { extractPages } from "@/lib/pdf";
import { chunkText, cleanText } from "@/lib/cleanText";
import { applyKey, charStatus, createState, stats, type TypingState } from "@/lib/typingEngine";
import { deleteBook, listBooks, saveBook, updateBookPosition, type StoredBook } from "@/lib/storage";

const COLORS = { correct: "#6ee7a0", wrong: "#ff6b6b", current: "#fff", pending: "#6b7280" } as const;

export default function Home() {
  const [bookId, setBookId] = useState("");
  const [name, setName] = useState("");
  const [chunks, setChunks] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  const [library, setLibrary] = useState<StoredBook[]>([]);
  const [state, setState] = useState<TypingState | null>(null);
  const [now, setNow] = useState(Date.now());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback((c: string[], i: number) => {
    setChunks(c);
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
    setError("");
    load(book.chunks, safeIdx);
  }, [load]);

  useEffect(() => {
    listBooks().then((books) => {
      setLibrary(books);
      if (books[0]) openBook(books[0]);
    }).catch(() => {});
  }, [openBook]);

  async function onFile(f: File) {
    setLoading(true);
    setError("");
    try {
      const pages = await extractPages(f);
      const c = chunkText(cleanText(pages));
      if (!c.length) {
        setBookId("");
        setName(f.name);
        load([], 0);
        setError("No extractable text found in this PDF.");
        return;
      }
      const existing = library.find((b) => b.id === f.name);
      const legacyPos = Number(localStorage.getItem(`pos:${f.name}`) ?? 0);
      const savedIdx = existing ? existing.idx : legacyPos;
      const clampedIdx = Math.min(savedIdx, Math.max(c.length - 1, 0));
      const book: StoredBook = { id: f.name, name: f.name, chunks: c, idx: clampedIdx, updatedAt: Date.now() };
      await saveBook(book);
      openBook(book);
      await refreshLibrary();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read PDF.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!bookId) return;
    updateBookPosition(bookId, idx)
      .then(() => setLibrary((prev) => prev.map((b) => (b.id === bookId ? { ...b, idx, updatedAt: Date.now() } : b))))
      .catch(() => {});
  }, [bookId, idx]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);

  const hasTarget = state !== null;
  useEffect(() => {
    if (!hasTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === " " || e.key === "Backspace") e.preventDefault();
      setState((s) => (s ? applyKey(s, e.key) : s));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hasTarget]);

  const st = state ? stats(state, now) : null;
  useEffect(() => {
    if (st?.done && idx < chunks.length - 1) {
      const t = setTimeout(() => load(chunks, idx + 1), 600);
      return () => clearTimeout(t);
    }
  }, [st?.done, idx, chunks, load]);

  return (
    <main style={{ maxWidth: 800, margin: "0 auto", padding: 32 }}>
      <h1>typeread-pdf</h1>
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
      {loading && <p>Extracting PDF text...</p>}
      {error && <p style={{ color: "#ff6b6b" }}>{error}</p>}
      {state && st && (
        <>
          <p>{name} - chunk {idx + 1}/{chunks.length} - {st.wpm} WPM - {st.accuracy}% acc{st.done && idx === chunks.length - 1 ? " - Done!" : ""}</p>
          <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 24, lineHeight: 1.7 }}>
            {[...state.target].map((ch, i) => {
              const s = charStatus(state, i);
              return (
                <span key={i} style={{ color: COLORS[s], borderBottom: s === "current" ? "2px solid #fff" : "none",
                  background: s === "wrong" ? "#ff6b6b33" : "none" }}>{ch}</span>
              );
            })}
          </div>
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
