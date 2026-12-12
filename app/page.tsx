"use client";
import { useCallback, useEffect, useState } from "react";
import { extractPages } from "@/lib/pdf";
import { chunkText, cleanText } from "@/lib/cleanText";
import { applyKey, charStatus, createState, stats, type TypingState } from "@/lib/typingEngine";

const COLORS = { correct: "#6ee7a0", wrong: "#ff6b6b", current: "#fff", pending: "#6b7280" } as const;

export default function Home() {
  const [name, setName] = useState("");
  const [chunks, setChunks] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  const [state, setState] = useState<TypingState | null>(null);
  const [now, setNow] = useState(Date.now());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback((c: string[], i: number) => {
    setChunks(c);
    setIdx(i);
    setState(c.length ? createState(c[i] ?? "") : null);
  }, []);

  async function onFile(f: File) {
    setLoading(true);
    setError("");
    try {
      const pages = await extractPages(f);
      const c = chunkText(cleanText(pages));
      if (!c.length) {
        setName(f.name);
        load([], 0);
        setError("No extractable text found in this PDF.");
        return;
      }
      const saved = Number(localStorage.getItem(`pos:${f.name}`) ?? 0);
      setName(f.name);
      load(c, Math.min(saved, Math.max(c.length - 1, 0)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read PDF.");
    } finally {
      setLoading(false);
    }
  }

  // TODO: persist the PDF's chunks in IndexedDB so resume works without re-uploading.
  useEffect(() => { if (name) localStorage.setItem(`pos:${name}`, String(idx)); }, [name, idx]);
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
    </main>
  );
}
