import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanText, chunkText, cleanPagesAndChunk } from "./cleanText.ts";

test("strips repeated headers and footers across >=50% of pages", () => {
  const pages = [
    "My Header\nFirst page body.\nShared Footer\n1",
    "My Header\nSecond page body.\nShared Footer\n2",
    "My Header\nThird page body.\n3",
  ];
  const cleaned = cleanText(pages);
  assert.equal(cleaned.includes("My Header"), false);
  assert.equal(cleaned.includes("Shared Footer"), false);
  assert.match(cleaned, /First page body\./);
  assert.match(cleaned, /Second page body\./);
  assert.match(cleaned, /Third page body\./);
});

test("keeps lines appearing on <50% of pages and does not strip 1-page docs", () => {
  const fourPages = [
    "Rare Note\nAlpha.",
    "Beta.",
    "Gamma.",
    "Delta.",
  ];
  assert.match(cleanText(fourPages), /Rare Note/);
  assert.equal(cleanText(["Only Page\nHello world."]), "Only Page Hello world.");
});

test("normalizes ligatures, de-hyphenates, and chunks sentences", () => {
  const raw = "A \uFB01rst exam-\nple with \u201Cquotes\u201D.\nPage 12\n";
  const cleaned = cleanText(raw);
  assert.equal(cleaned, 'A first example with "quotes".');
  const chunks = chunkText("Short one. Another short sentence here that exceeds forty chars.", 40, 220);
  assert.equal(chunks.length, 1);
});

test("cleanPagesAndChunk tracks 1-based page numbers for each chunk", () => {
  const pages = [
    "Shared Title\nFirst page has enough characters to form its own complete chunk.",
    "Shared Title\nSecond page also has enough characters to form another chunk.",
  ];
  const res = cleanPagesAndChunk(pages, 40, 220);
  assert.equal(res.totalPages, 2);
  assert.equal(res.chunks.length, 2);
  assert.deepEqual(res.chunkPages, [1, 2]);
});
