// Turns raw PDF text into something sane to type. ASCII-normalized on purpose.
const LIGATURES: Record<string, string> = { "ﬁ": "fi", "ﬂ": "fl", "ﬀ": "ff", "ﬃ": "ffi", "ﬄ": "ffl" };

function normalizeChars(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[ﬁﬂﬀﬃﬄ]/g, (c) => LIGATURES[c])
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ");
}

function stripRepeatedLines(pages: string[]): string[] {
  if (pages.length < 2) return pages;
  const threshold = Math.max(2, Math.ceil(pages.length * 0.5));
  const counts = new Map<string, number>();
  const pageLines = pages.map((p) =>
    p.split("\n").map((l) => l.trim().replace(/[ \t]+/g, " "))
  );
  for (const lines of pageLines) {
    for (const line of new Set(lines)) {
      if (!line) continue;
      counts.set(line, (counts.get(line) ?? 0) + 1);
    }
  }
  return pageLines.map((lines) =>
    lines.filter((line) => !line || (counts.get(line) ?? 0) < threshold).join("\n")
  );
}

function cleanSingleText(raw: string): string {
  let t = raw.replace(/(\w)-[ \t]*\n[ \t]*(\w)/g, "$1$2"); // de-hyphenate across line breaks
  t = t
    .split("\n")
    .filter((l) => !/^\s*(page\s*)?\d+\s*$/i.test(l)) // lone page numbers
    .join("\n");
  t = t.replace(/\n{2,}/g, "\u0000").replace(/\n/g, " ").replace(/\u0000/g, "\n"); // keep paragraphs
  t = t.replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n");
  return t.replace(/[^\x20-\x7E\n]/g, "").trim(); // drop anything untypeable
}

export function cleanText(input: string | string[]): string {
  const normalized = Array.isArray(input)
    ? stripRepeatedLines(input.map(normalizeChars)).join("\n\n")
    : normalizeChars(input);
  return cleanSingleText(normalized);
}

// Split into typeable chunks (~sentences), merging tiny ones, capping long ones.
export function chunkText(text: string, min = 40, max = 220): string[] {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  let buf = "";
  for (const s of sentences) {
    buf = buf ? `${buf} ${s}` : s;
    if (buf.length >= min) {
      while (buf.length > max) {
        const cut = buf.lastIndexOf(" ", max);
        out.push(buf.slice(0, cut > 0 ? cut : max));
        buf = buf.slice(cut > 0 ? cut + 1 : max);
      }
      if (buf.length >= min) { out.push(buf); buf = ""; }
    }
  }
  if (buf) out.push(buf);
  return out;
}

export function cleanPagesAndChunk(
  pages: string[],
  min = 40,
  max = 220,
): { chunks: string[]; chunkPages: number[]; totalPages: number } {
  const stripped = stripRepeatedLines(pages.map(normalizeChars));
  const chunks: string[] = [];
  const chunkPages: number[] = [];
  let buf = "";
  let bufPage = 1;

  for (let p = 0; p < stripped.length; p++) {
    const pageNum = p + 1;
    const cleaned = cleanSingleText(stripped[p]);
    if (!cleaned) continue;
    const sentences = cleaned.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
    for (const s of sentences) {
      if (!buf) bufPage = pageNum;
      buf = buf ? `${buf} ${s}` : s;
      if (buf.length >= min) {
        while (buf.length > max) {
          const cut = buf.lastIndexOf(" ", max);
          chunks.push(buf.slice(0, cut > 0 ? cut : max));
          chunkPages.push(bufPage);
          buf = buf.slice(cut > 0 ? cut + 1 : max);
          bufPage = pageNum;
        }
        if (buf.length >= min) {
          chunks.push(buf);
          chunkPages.push(bufPage);
          buf = "";
        }
      }
    }
  }
  if (buf) {
    chunks.push(buf);
    chunkPages.push(bufPage);
  }
  return { chunks, chunkPages, totalPages: pages.length };
}
