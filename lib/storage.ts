import { del, entries, get, set } from "idb-keyval";

export type StoredBook = {
  id: string;
  name: string;
  chunks: string[];
  chunkPages?: number[];
  totalPages?: number;
  idx: number;
  updatedAt: number;
};

const PREFIX = "book:";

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

export async function deleteBook(id: string): Promise<void> {
  await del(`${PREFIX}${id}`);
}
