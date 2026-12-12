Continue this Next.js 15 + TS app (typeread-pdf): upload PDF -> type its text chunk by chunk as a reading game. Read README + lib/ first. Keep lib/typingEngine.ts pure (no React/DOM); extend its test file for every change.

Do in order, run `npm run test` and `npm run build` after each, commit per step:
1. Verify the MVP works with a real PDF; fix bugs. In cleanText, strip repeated headers/footers (lines recurring across >=50% of pages).
2. Persist chunks + position in IndexedDB (idb-keyval) for resume without re-upload; add "Library" list of previously loaded PDFs.
3. Session UI: page/chunk progress bar, end-of-chunk summary, per-session stats (WPM, accuracy, worst keys).
4. Game layer: streaks, per-page score, mistakes saved; "retype weakest sentences" mode.
5. Settings: font size, strict/lenient mode, show next chunk dimmed, blur-ahead toggle.
6. Scanned PDFs: if all pages return empty text, offer OCR via tesseract.js (lazy-loaded).

Constraints: client-only, no backend, minimal deps, no UI library, don't rewrite working files wholesale, keep answers short. Ask before adding any dependency not listed.
