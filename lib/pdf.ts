// Client-side PDF -> per-page raw text. Never import on the server (pdfjs needs DOM APIs).
export async function extractPages(file: File): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();

  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages: string[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let text = "";
      let prevY: number | null = null;
      let prevEndX: number | null = null;
      for (const item of content.items) {
        if (!("str" in item)) continue;
        const x = item.transform?.[4] ?? 0;
        const y = item.transform?.[5] ?? 0;
        const h = item.height || Math.abs(item.transform?.[3] ?? 12) || 12;
        if (prevY !== null && Math.abs(y - prevY) > Math.max(2, h * 0.4)) {
          if (!text.endsWith("\n")) text += "\n";
          prevEndX = null;
        } else if (
          prevEndX !== null &&
          item.str &&
          !text.endsWith(" ") &&
          !text.endsWith("\n") &&
          !item.str.startsWith(" ") &&
          x - prevEndX > Math.max(1, h * 0.15)
        ) {
          text += " ";
        }
        text += item.str;
        if (item.hasEOL) {
          if (!text.endsWith("\n")) text += "\n";
          prevEndX = null;
        } else {
          prevEndX = x + (item.width ?? 0);
        }
        prevY = y;
      }
      pages.push(text);
    }
  } finally {
    await doc.destroy();
  }
  return pages; // empty strings everywhere => scanned PDF, needs OCR (TODO)
}
