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

  const load = useCallback((c: string[], i: number) => { setChunks(c); setIdx(i); setState(createState(c[i] ?? "")); }, []);

  async function onFile(f: File) {
    const pages = await extractPages(f);
    const c = chunkText(cleanText(pages.join("\n")));
    const saved = Number(localStorage.getItem(`pos:${f.name}`) ?? 0);
    setName(f.name);
    load(c, Math.min(saved, Math.max(c.length - 1, 0)));
  }

  // TODO: persist the PDF's chunks in IndexedDB so resume works without re-uploading.
  useEffect(() => { if (name) localStorage.setItem(`pos:${name}`, String(idx)); }, [name, idx]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);

  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === " " || e.key === "Backspace") e.preventDefault();
      setState((s) => (s ? applyKey(s, e.key) : s));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state === null]);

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
      <input type="file" accept="application/pdf" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      {state && st && (
        <>
          <p>{name} - chunk {idx + 1}/{chunks.length} - {st.wpm} WPM - {st.accuracy}% acc</p>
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
