// Client-side PDF -> per-page raw text. Never import on the server (pdfjs needs DOM APIs).
/** Dynamically loads pdfjs-dist, wires its bundled worker, and parses a File into a PDFDocumentProxy. */
async function openPdf(file: File) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const data = new Uint8Array(await file.arrayBuffer());
  return pdfjs.getDocument({ data }).promise;
}

/** Extracts raw text per page, reconstructing lines/spaces from item coordinates when hasEOL is omitted. */
export async function extractPages(file: File): Promise<string[]> {
  const doc = await openPdf(file);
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
        // Start a new line when Y shifts significantly (many PDFs omit hasEOL on line breaks).
        if (prevY !== null && Math.abs(y - prevY) > Math.max(2, h * 0.4)) {
          if (!text.endsWith("\n")) text += "\n";
          prevEndX = null;
        } else if (
          // Insert a space only on real horizontal gaps so kerning-split runs stay joined.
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
  return pages; // empty strings everywhere => scanned PDF, offer OCR via ocrPages
}

/** Renders each PDF page to a 2x canvas and runs lazy-loaded tesseract.js OCR. */
export async function ocrPages(
  file: File,
  onProgress?: (done: number, total: number) => void,
): Promise<string[]> {
  const [doc, { createWorker }] = await Promise.all([openPdf(file), import("tesseract.js")]);
  const worker = await createWorker("eng");
  const pages: string[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const viewport = page.getViewport({ scale: 2 }); // 2x scale improves small-font OCR accuracy
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas 2D context unavailable for OCR.");
      await page.render({ canvasContext: ctx, viewport }).promise;
      const { data: { text } } = await worker.recognize(canvas);
      pages.push(text);
      onProgress?.(i, doc.numPages);
    }
  } finally {
    await worker.terminate();
    await doc.destroy();
  }
  return pages;
}
