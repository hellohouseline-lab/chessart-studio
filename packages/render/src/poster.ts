import type { ArtGame } from "./game";
import type { Rect } from "./layout";
import { LOGO_BLACK, LOGO_RATIO, LOGO_WHITE } from "./logo";
import type { Stops } from "./palettes";
import type { Scene } from "./scene";
import { paperFilter, sceneMarkup } from "./svg";
import { CAP_HEIGHT, escapeXML, fitText, measureText, SYNE, truncate, wrapText } from "./text";

// Print layouts: one SVG for the shop preview and the full-size print file. Render the print with resvg
// and the Syne files from "@chessart/render/fonts"; in a browser, load Syne (Google Fonts) on the page.

export type PosterRatio = "3:4" | "2:3";

export const POSTER_SIZES = {
  "12x16": { ratio: "3:4", inches: [12, 16] },
  "18x24": { ratio: "3:4", inches: [18, 24] },
  "24x36": { ratio: "2:3", inches: [24, 36] },
} as const satisfies Record<string, { ratio: PosterRatio; inches: readonly [number, number] }>;

export type PosterSize = keyof typeof POSTER_SIZES;

// Print file pixels: 12x16 at 300 dpi is 3600 × 4800.
export function posterPixels(size: PosterSize, dpi = 300): { width: number; height: number } {
  const [w, h] = POSTER_SIZES[size].inches;
  return { width: Math.round(w * dpi), height: Math.round(h * dpi) };
}

export function ratioHeight(width: number, ratio: PosterRatio): number {
  return Math.round(ratio === "2:3" ? width * 1.5 : (width * 4) / 3);
}

export interface PosterText {
  title?: string;
  subtitle?: string; // place and year: "London, 1851"
  white?: string;
  black?: string;
  custom?: string; // a personal line for gifts: "Our first game, Paris 2019"
  moves?: string; // the game's moves, printed under the title (see movetext)
}

export interface PosterOptions extends PosterText {
  width: number;
  height?: number; // defaults to width at `ratio`
  ratio?: PosterRatio; // default 3:4
  legend?: boolean; // colour key along the bottom (default true)
  logo?: boolean | string; // the ChessArt monogram (default true), or an image URL to use instead
  labels?: boolean; // rank numbers and file letters (default true, as on the original prints)
  progress?: number; // moves to draw (default all)
  idPrefix?: string; // keeps ids unique when several SVGs share a page
}

const n = (v: number) => Math.round(v * 100) / 100;

// Proportions of the original 12 × 16 in prints (3600 × 4800 px), as fractions of the sheet's width.
// Text lines up with the board's a- and h-file edges; the text block is anchored to the bottom and
// grows upwards, so a longer game pushes the title up rather than the legend down.
const P = {
  margin: 0.0733, // sheet edge to the a-/h-file edge
  squaresTop: 0.0667, // sheet top to the 8th rank, at 3:4
  minGap: 0.05, // least space between the file letters and the title
  title: 0.0238, // font sizes…
  subtitle: 0.0238,
  custom: 0.02,
  player: 0.0197,
  moves: 0.0133,
  legend: 0.0172,
  lineGap: 0.0289, // title → subtitle → custom baselines
  playerGap: 0.0211, // White → Black baselines
  marker: 0.0052, // player marker radius
  movesGap: 0.0433, // last header baseline → first line of moves
  movesLine: 1.25, // moves line height, in font sizes
  movesBottom: 0.1283, // sheet bottom to the last line of moves
  legendBottom: 0.0711, // sheet bottom to the legend baseline
  swatch: 0.0139,
  logo: 0.052, // logo height
  logoBottom: 0.0578,
};

// The art plus title, place and year, players, a personal line, the moves, a colour key and the logo,
// in the composition of the original ChessArt prints. Text scales with the sheet; long text shrinks to fit.
export function posterToSVG(scene: Scene, opts: PosterOptions): string {
  const W = opts.width;
  const H = opts.height ?? ratioHeight(W, opts.ratio ?? "3:4");
  const { theme, palette } = scene;
  const id = opts.idPrefix ?? "ca";
  const s = (k: keyof typeof P) => P[k] * W;
  const fg = theme.foreground;
  const left = s("margin");
  const right = W - left;
  const textW = right - left;
  const out: string[] = [];
  const defs: string[] = [];
  const text = (x: number, y: number, value: string, size: number, weight: number, fill: string, anchor = "start") =>
    out.push(
      `<text x="${n(x)}" y="${n(y)}" font-family="${SYNE}" font-weight="${weight}" font-size="${n(size)}" fill="${fill}"${anchor === "start" ? "" : ` text-anchor="${anchor}"`}>${escapeXML(value)}</text>`,
    );

  // Art: the board's eight squares span the text width, from the same top margin as the originals.
  // A taller sheet (2:3) gives its extra height to the top margin and the gap above the text, two parts
  // to one, which evens them out (the 3:4 gap is already twice the top margin).
  // A squatter sheet shrinks the board instead, so the text block still fits below it.
  const extra = H - (W * 4) / 3;
  const unit = extra < 0 ? Math.max(textW / 16, textW / 8 + extra / 8.5) : textW / 8;
  const squaresTop = s("squaresTop") + (Math.max(0, extra) * 2) / 3;
  const art: Rect = { x: W / 2 - 4.5 * unit, y: squaresTop - unit / 2, size: 9 * unit };
  const labels = opts.labels ?? true;
  const artBottom = art.y + (labels ? 8.9 : 8.5) * unit;

  // Header row: players on the right, title on the left in whatever width they leave.
  const players = [
    { name: opts.white, fill: "#FFFFFF" },
    { name: opts.black, fill: "#000000" },
  ].filter((p): p is { name: string; fill: string } => !!p.name?.trim());
  const r = s("marker");
  const nameEnd = right - 2 * r - 0.0094 * W;
  const names = players.map((p) => ({ ...p, ...fitText(p.name.trim(), 500, s("player"), textW * 0.42, 0.6) }));
  const playersW = names.length ? Math.max(...names.map((p) => measureText(p.text, 500, p.size))) + (right - nameEnd) : 0;
  const titleW = textW - (playersW ? playersW + 0.04 * W : 0);

  // Left column: title, place and year, personal line. Each line's `dy` is its baseline below the title's.
  const leftLines: Array<{ text: string; size: number; weight: number; fill: string; dy: number }> = [];
  // A line whose capitals start below the last player's name can run the full width.
  const widthAt = (dy: number, size: number) =>
    !names.length || dy - CAP_HEIGHT * size > (names.length - 1) * s("playerGap") + 0.006 * W ? textW : titleW;
  let dy = 0;
  if (opts.title?.trim()) {
    for (const line of titleLines(opts.title.trim(), s("title"), titleW)) {
      leftLines.push({ ...line, weight: 700, fill: fg, dy });
      dy += line.size * 1.2;
    }
    dy += s("lineGap") - leftLines[leftLines.length - 1]!.size * 1.2;
  }
  for (const [value, size, fill] of [
    [opts.subtitle, s("subtitle"), fg],
    [opts.custom, s("custom"), theme.muted],
  ] as const) {
    if (!value?.trim()) continue;
    leftLines.push({ ...fitText(value.trim(), 400, size, widthAt(dy, size), 0.5), weight: 400, fill, dy });
    dy += s("lineGap");
  }
  const headerSpan = Math.max(leftLines[leftLines.length - 1]?.dy ?? 0, (names.length - 1) * s("playerGap"), 0);
  const headerCap = CAP_HEIGHT * Math.max(s("title"), names.length ? s("player") : 0);

  // Moves: as large as the space between the art and the legend allows, then cut short.
  const movesLast = H - s("movesBottom");
  const firstBaselineMin = artBottom + s("minGap") + headerCap;
  let moveLines: string[] = [];
  let movesSize = s("moves");
  const movetext = opts.moves?.trim();
  if (movetext) {
    const room = movesLast - (firstBaselineMin + headerSpan + s("movesGap"));
    const fits = (size: number) => {
      const lines = wrapText(movetext, 400, size, textW);
      return { lines, ok: (lines.length - 1) * size * P.movesLine <= room };
    };
    let fit = fits(movesSize);
    for (let k = 0.95; !fit.ok && k >= 0.5; k -= 0.05) fit = fits((movesSize = s("moves") * k));
    moveLines = fit.lines;
    if (!fit.ok) {
      const max = Math.max(1, Math.floor(room / (movesSize * P.movesLine)) + 1);
      moveLines = moveLines.slice(0, max);
      const last = `${moveLines[max - 1]!} …`;
      moveLines[max - 1] = measureText(last, 400, movesSize) <= textW ? last : truncate(last, 400, movesSize, textW);
    }
  }
  const movesTop = moveLines.length ? movesLast - (moveLines.length - 1) * movesSize * P.movesLine : movesLast;
  const titleY = moveLines.length ? movesTop - s("movesGap") - headerSpan : movesLast - headerSpan;

  // Sheet.
  out.push(`<rect width="${W}" height="${H}" fill="${theme.background}"/>`);
  if (theme.texture === "paper") {
    defs.push(paperFilter(`${id}sheet`, art.size));
    out.push(`<rect width="${W}" height="${H}" filter="url(#${id}sheet)"/>`);
  }
  const board = sceneMarkup(scene, { rect: art, background: false, labels, font: SYNE, progress: opts.progress, idPrefix: id });
  defs.push(...board.defs);
  out.push(...board.body);

  leftLines.forEach((l) => text(left, titleY + l.dy, l.text, l.size, l.weight, l.fill));
  names.forEach((p, i) => {
    const y = titleY + i * s("playerGap");
    text(nameEnd, y, p.text, p.size, 500, fg, "end");
    // Each marker is the player's piece colour, outlined so both show on any background (●/○).
    out.push(
      `<circle cx="${n(right - r)}" cy="${n(y - (CAP_HEIGHT * s("player")) / 2)}" r="${n(r * 0.88)}" fill="${p.fill}" stroke="${fg}" stroke-width="${n(r * 0.24)}"/>`,
    );
  });
  moveLines.forEach((line, i) => text(left, movesTop + i * movesSize * P.movesLine, line, movesSize, 400, fg));

  // Logo and colour key along the bottom.
  const logoH = s("logo");
  const logoW = logoH * LOGO_RATIO;
  const logo = opts.logo ?? true;
  if (logo) {
    const href = typeof logo === "string" ? logo : theme.dark ? LOGO_WHITE : LOGO_BLACK;
    out.push(
      `<image x="${n(right - logoW)}" y="${n(H - s("logoBottom") - logoH)}" width="${n(logoW)}" height="${n(logoH)}" href="${escapeXML(href)}" preserveAspectRatio="xMidYMid meet"/>`,
    );
  }
  if (opts.legend ?? true) {
    const keys: Array<[string, Stops]> = [
      ["White", palette.white],
      ["Black", palette.black],
      ["O-O and O-O-O", palette.castle],
      ["Captures", palette.capture],
    ];
    const room = textW - (logo ? logoW + 0.04 * W : 0);
    // Swatch, gap, label, wider gap; sized in proportion to the font.
    const natural = (size: number) =>
      keys.reduce((sum, [label]) => sum + (size / P.legend) * (P.swatch + 0.019 + 0.047) + measureText(label, 400, size), 0) -
      (size / P.legend) * 0.047;
    let size = s("legend");
    if (natural(size) > room) size *= room / natural(size);
    const k = size / s("legend");
    const sw = s("swatch") * k;
    const y = H - s("legendBottom");
    let x = left;
    keys.forEach(([label, stops], i) => {
      defs.push(
        `<linearGradient id="${id}key${i}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${stops[0]}"/><stop offset="1" stop-color="${stops[1]}"/></linearGradient>`,
      );
      out.push(
        `<rect x="${n(x)}" y="${n(y - (CAP_HEIGHT * size) / 2 - sw / 2)}" width="${n(sw)}" height="${n(sw)}" rx="${n(sw * 0.2)}" fill="url(#${id}key${i})"/>`,
      );
      x += sw + 0.019 * W * k;
      text(x, y, label, size, 400, fg);
      x += measureText(label, 400, size) + 0.047 * W * k;
    });
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs.join("")}</defs>${out.join("")}</svg>`;
}

// A title shrinks to fit its width. Rather than drop below 70% (smaller than the place and year under
// it), it wraps onto two lines, and only then shrinks further (to 40%, then is cut short).
function titleLines(title: string, size: number, width: number): Array<{ text: string; size: number }> {
  const one = fitText(title, 700, size, width, 0.4);
  if (one.size >= size * 0.7) return [one];
  for (let k = 1; k >= 0.4; k -= 0.025) {
    const lines = wrapText(title, 700, size * k, width);
    if (lines.length === 2 && lines.every((l) => measureText(l, 700, size * k) <= width)) {
      return k * size > one.size ? lines.map((text) => ({ text, size: size * k })) : [one];
    }
  }
  return [one];
}

export interface ArtOptions {
  width: number; // the print area, in px
  height: number;
  align?: "top" | "center"; // where the square art sits in a taller area (default top, under the collar)
  progress?: number;
  idPrefix?: string;
}

// Apparel: the art alone on a transparent background, as large as fits the print area. Build the scene
// with the garment's theme (garmentTheme) so the art is made for the colour it's printed on.
export function artToSVG(scene: Scene, opts: ArtOptions): string {
  const { width: W, height: H } = opts;
  const size = Math.min(W, H);
  const rect: Rect = { x: (W - size) / 2, y: opts.align === "center" ? (H - size) / 2 : 0, size };
  const { defs, body } = sceneMarkup(scene, {
    rect,
    background: false,
    board: false,
    labels: false,
    progress: opts.progress,
    idPrefix: opts.idPrefix,
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs.join("")}</defs>${body.join("")}</svg>`;
}

// Dark art for dark garments, light art for light ones. Takes "black", "white" or a hex colour.
export function garmentTheme(garment: string): "dark" | "light" {
  const named: Record<string, string> = { black: "#000000", white: "#FFFFFF" };
  const hex = (named[garment.toLowerCase()] ?? garment).replace("#", "");
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as [number, number, number];
  if ([r, g, b].some(Number.isNaN)) throw new Error(`Unknown garment colour: ${garment}`);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5 ? "dark" : "light";
}

// The game's moves as printed: "1. e4 e5 2. f4 exf4 … 23. Be7# 1-0".
export function movetext(game: ArtGame): string {
  let num = Number(game.tags.FEN?.split(" ")[5]) || 1;
  const parts: string[] = [];
  game.moves.forEach((m, i) => {
    if (m.side === "w") parts.push(`${num}. ${m.san}`);
    else {
      parts.push(i === 0 ? `${num}... ${m.san}` : m.san);
      num++;
    }
  });
  if (game.result !== "*") parts.push(game.result === "1/2-1/2" ? "½-½" : game.result);
  return parts.join(" ");
}

// Poster text from a game's PGN tags. The title defaults to "White v Black"; pass your own for named games.
export function posterText(game: ArtGame): PosterText {
  const tag = (k: string) => {
    const v = game.tags[k]?.trim();
    return v && v !== "?" && !/^\?+$/.test(v) ? v : undefined;
  };
  const white = tag("White");
  const black = tag("Black");
  const year = /^(\d{4})/.exec(tag("Date") ?? tag("UTCDate") ?? "")?.[1];
  const site = tag("Site");
  // "London ENG" → London, "New York, NY USA" → New York, "https://lichess.org/abc" → lichess.org
  const place = site
    ? /^https?:\/\//.test(site)
      ? new URL(site).hostname.replace(/^www\./, "")
      : site.replace(/\s+[A-Z]{3}$/, "").split(",")[0]!.trim()
    : undefined;
  return {
    title: white && black ? `${white} v ${black}` : tag("Event"),
    subtitle: [place, year].filter(Boolean).join(", ") || undefined,
    white,
    black,
    moves: movetext(game),
  };
}
