// Client-only IndexedDB persistence (via idb-keyval) for uploaded books, positions, and game stats.
import { del, entries, get, set } from "idb-keyval";
import type { WeakSentence } from "./typingEngine";

export type StoredBook = {
  id: string;
  name: string;
  chunks: string[];
  chunkPages?: number[];
  totalPages?: number;
  idx: number;
  pageScores?: Record<number, number>;
  weakChunks?: Record<number, WeakSentence>;
  updatedAt: number;
};

const PREFIX = "book:";

/** Lists all saved books sorted by most recently opened. */
export async function listBooks(): Promise<StoredBook[]> {
  const all = await entries<string, StoredBook>();
  return all
    .filter(([k]) => typeof k === "string" && k.startsWith(PREFIX))
    .map(([, v]) => v)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getBook(id: string): Promise<StoredBook | undefined> {
  return get<StoredBook>(`${PREFIX}${id}`);
}

export async function saveBook(book: StoredBook): Promise<void> {
  await set(`${PREFIX}${book.id}`, book);
}

export async function updateBookPosition(id: string, idx: number): Promise<void> {
  const existing = await getBook(id);
  if (!existing) return;
  await saveBook({ ...existing, idx, updatedAt: Date.now() });
}

/** Accumulates page score and saves the worst mistake record for a completed chunk. */
export async function recordBookProgress(
  id: string,
  page: number,
  chunkIdx: number,
  chunkScore: number,
  weak?: WeakSentence,
): Promise<StoredBook | undefined> {
  const existing = await getBook(id);
  if (!existing) return undefined;
  const pageScores = { ...(existing.pageScores ?? {}) };
  pageScores[page] = (pageScores[page] ?? 0) + chunkScore;
  const weakChunks = { ...(existing.weakChunks ?? {}) };
  if (weak && weak.errors > 0) {
    const prev = weakChunks[chunkIdx];
    if (!prev || weak.errors >= prev.errors) weakChunks[chunkIdx] = weak;
  }
  const updated: StoredBook = { ...existing, pageScores, weakChunks, updatedAt: Date.now() };
  await saveBook(updated);
  return updated;
}

export async function deleteBook(id: string): Promise<void> {
  await del(`${PREFIX}${id}`);
}
