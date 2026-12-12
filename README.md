# typeread-pdf

Read a PDF by typing it. Upload a PDF, it is cleaned and split into sentence-sized chunks, and you type each one with live WPM/accuracy. Runs fully in the browser.

## Run
```bash
npm install
npm run dev      # http://localhost:3000
npm run test     # typing engine tests (Node 22.6+)
```

## Layout
- `lib/pdf.ts` - PDF.js text extraction (client only)
- `lib/cleanText.ts` - cleaning + chunking
- `lib/typingEngine.ts` - pure typing logic (+ tests)
- `app/page.tsx` - upload + typing UI
- `PROMPT.md` - paste into your AI coding agent to continue

## Roadmap
See `PROMPT.md`.
