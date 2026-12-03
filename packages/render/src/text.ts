import { SYNE_ADVANCES, SYNE_ASCENT, SYNE_CAP_HEIGHT, SYNE_CHARS } from "./fontMetrics";

// Text measured with Syne's own advance widths (fontMetrics.ts), so layouts fit text the same way in
// the browser and on the print server. Kerning is ignored, which slightly overestimates: safe for fitting.

export const SYNE = "Syne, Helvetica, Arial, sans-serif";
export const CAP_HEIGHT = SYNE_CAP_HEIGHT;
export const ASCENT = SYNE_ASCENT;

const tables = new Map<number, Map<string, number>>();

function advances(weight: number): Map<string, number> {
  const w = Object.keys(SYNE_ADVANCES)
    .map(Number)
    .reduce((best, k) => (Math.abs(k - weight) < Math.abs(best - weight) ? k : best));
  let table = tables.get(w);
  if (!table) {
    const list = SYNE_ADVANCES[w]!.split(",").map((v) => parseInt(v, 36) / 1000);
    table = new Map([...SYNE_CHARS].map((c, i) => [c, list[i]!]));
    tables.set(w, table);
  }
  return table;
}

// Width of `text` in px at `size` px. Characters Syne lacks fall back to a wide glyph ("M").
export function measureText(text: string, weight: number, size: number): number {
  const table = advances(weight);
  const fallback = table.get("M")!;
  let em = 0;
  for (const c of text) em += table.get(c) ?? fallback;
  return em * size;
}

// The largest size ≤ `size` (and ≥ size × minScale) at which `text` fits `maxWidth`. Past that floor
// the text is cut short with an ellipsis rather than shrunk into illegibility.
export function fitText(
  text: string,
  weight: number,
  size: number,
  maxWidth: number,
  minScale = 0.5,
): { text: string; size: number } {
  const natural = measureText(text, weight, size);
  if (natural <= maxWidth) return { text, size };
  const scaled = (size * maxWidth) / natural;
  if (scaled >= size * minScale) return { text, size: scaled };
  return { text: truncate(text, weight, size * minScale, maxWidth), size: size * minScale };
}

export function truncate(text: string, weight: number, size: number, maxWidth: number): string {
  const chars = [...text];
  while (chars.length > 0 && measureText(chars.join("").trimEnd() + "…", weight, size) > maxWidth) chars.pop();
  return chars.join("").trimEnd() + "…";
}

// Greedy word wrap at a fixed size.
export function wrapText(text: string, weight: number, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measureText(next, weight, size) > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export const escapeXML = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
