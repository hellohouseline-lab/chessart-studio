import { mix } from "./color";
import type { ArtGame, PieceType } from "./game";
import type { Rect } from "./layout";
import { LOGO_BLACK, LOGO_RATIO, LOGO_WHITE } from "./logo";
import type { Stops } from "./palettes";
import type { Scene } from "./scene";
import { FLOWER_KEY } from "./styles/flowers";
import { paperFilter, sceneMarkup } from "./svg";
import { ASCENT, CAP_HEIGHT, escapeXML, fitText, measureText, SYNE, wrapText } from "./text";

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
  custom?: string; // a personal line for gifts, under the place and year: "Our first game, Paris 2019"
  white?: string; // players' names, as in the PGN's White and Black tags
  black?: string;
  whiteTitle?: string; // their titles from WhiteTitle / BlackTitle (GM, IM, WGM…), printed before the name
  blackTitle?: string;
  moves?: string; // the whole game, under the players (see movetext)
}

export interface PosterOptions extends PosterText {
  width: number;
  height?: number; // defaults to width at `ratio`
  ratio?: PosterRatio; // default 3:4
  legend?: boolean; // the key along the bottom: colours, or the flower key for Pressed Flowers (default true)
  logo?: boolean | string; // the ChessArt monogram (default true), or an image URL to use instead
  labels?: boolean; // rank numbers and file letters on the art (default false)
  progress?: number; // moves to draw (default all)
  idPrefix?: string; // keeps ids unique when several SVGs share a page
}

const n = (v: number) => Math.round(v * 100) / 100;

// The layout Matt chose (23 Oct 2026): the shop designer's header over his original prints' footer
// (storefront session notes, mockup-composite.py, poster()). On review (24 Oct) he asked for a smaller
// title and names, no final move, and the whole game rather than three lines of it.
// Fractions of the sheet's width; a "top" is the top of a line box (baseline − ascent), as in Pillow.
const P = {
  margin: 0.07,
  title: 0.04,
  titleLine: 1.15, // line height when a long title wraps
  subtitle: 0.025,
  subtitleTop: 0.05, // title top → subtitle top
  logo: 0.075, // logo height, top right
  artTop: 0.098, // margin → art, under a one-line title
  footerGap: 0.03, // art → players
  player: 0.024,
  playerStep: 0.0312,
  dot: 0.009, // marker radius
  dotY: 0.0141, // a player's top → its marker's centre
  dotGap: 0.012,
  movesTop: 0.0804, // players' top → moves' top
  moves: 0.0145,
  movesLine: 1.4,
  movesLines: 3, // the space kept for the moves; longer games shrink their type to fit it…
  movesMin: 0.55, // …down to this fraction of the size, then take more lines
  keyGap: 0.016,
  key: 0.017,
  swatch: 0.016,
  bottom: 0.067, // key → sheet bottom
};

const FLOWER_PIECES: Array<[PieceType, string]> = [
  ["p", "pawn"],
  ["n", "knight"],
  ["b", "bishop"],
  ["r", "rook"],
  ["q", "queen"],
  ["k", "king"],
];

// Title with place and year at the top left and the logo at the top right; the art, a square the full
// width inside the margins; then the players with their ●/○ markers, every move of the game, and a
// colour key (the flower key for Pressed Flowers). Text scales with the sheet; long text shrinks to fit.
// A taller sheet (2:3) centres the art between the pinned header and footer.
export function posterToSVG(scene: Scene, opts: PosterOptions): string {
  const W = opts.width;
  const H = opts.height ?? ratioHeight(W, opts.ratio ?? "3:4");
  const { theme, palette } = scene;
  const id = opts.idPrefix ?? "ca";
  const s = (k: keyof typeof P) => P[k] * W;
  const fg = theme.foreground;
  const muted = mix(fg, theme.background, 0.35); // #A6A6A6 on black: softer, still legible in print
  const left = s("margin");
  const right = W - left;
  const textW = right - left;
  const out: string[] = [`<rect width="${W}" height="${H}" fill="${theme.background}"/>`];
  const defs: string[] = [];
  if (theme.texture === "paper") {
    defs.push(paperFilter(`${id}sheet`, textW));
    out.push(`<rect width="${W}" height="${H}" filter="url(#${id}sheet)"/>`);
  }
  const text = (x: number, baseline: number, value: string, size: number, weight: number, fill: string, anchor = "start") =>
    out.push(
      `<text x="${n(x)}" y="${n(baseline)}" font-family="${SYNE}" font-weight="${weight}" font-size="${n(size)}" fill="${fill}"${anchor === "start" ? "" : ` text-anchor="${anchor}"`}>${escapeXML(value)}</text>`,
    );

  // Header. `grown` is how much taller it is than the reference's one-line title and place.
  const logo = opts.logo ?? true;
  const logoH = s("logo");
  const logoW = logoH * LOGO_RATIO;
  const titleW = textW - (logo ? logoW + 0.03 * W : 0);
  const titleBase = left + ASCENT * s("title");
  let grown = 0;
  const title = opts.title?.trim();
  if (title) {
    const lines = titleLines(title, s("title"), titleW);
    lines.forEach((l, i) => {
      const y = lines.length === 1 ? titleBase : left + ASCENT * l.size + i * l.size * P.titleLine;
      text(left, y, l.text, l.size, 700, fg);
      grown = Math.max(grown, y - titleBase);
    });
  }
  let lineBase = left + s("subtitleTop") + ASCENT * s("subtitle") + grown;
  const extraLines = [opts.subtitle?.trim(), opts.custom?.trim()].filter((v): v is string => !!v);
  extraLines.forEach((value, i) => {
    const fill = i === 0 && opts.subtitle?.trim() ? muted : fg;
    // Lines that start below the logo can run the full width.
    const width = lineBase - ASCENT * s("subtitle") > left + logoH + 0.005 * W ? textW : titleW;
    const t = fitText(value, 400, s("subtitle"), width, 0.5);
    text(left, lineBase, t.text, t.size, 400, fill);
    if (i > 0) grown += s("subtitle") * 1.3;
    lineBase += s("subtitle") * 1.3;
  });

  // Moves: the whole game, never cut. A long game sets them smaller to fit the usual three lines; a very
  // long one, at the smallest size, takes more lines and the footer grows.
  const movetext = opts.moves?.trim();
  let movesSize = s("moves");
  let moveLines: string[] = [];
  if (movetext) {
    moveLines = wrapText(movetext, 400, movesSize, textW);
    for (let k = 0.95; moveLines.length > P.movesLines && k >= P.movesMin - 1e-9; k -= 0.05) {
      movesSize = s("moves") * k;
      moveLines = wrapText(movetext, 400, movesSize, textW);
    }
  }
  const movesH = Math.max(P.movesLines * s("moves"), moveLines.length * movesSize) * P.movesLine;

  // Art between the header and the footer, which is pinned to the bottom. It's the full text width
  // when there's room (always at 3:4 and 2:3), and shrinks on a squatter sheet, under a long header or
  // over a very long game.
  const footerH = s("movesTop") + movesH + s("keyGap") + s("key") * 1.2;
  const artTop = left + s("artTop") + grown;
  const avail = H - artTop - s("footerGap") - footerH - s("bottom");
  const size = Math.max(0, Math.min(textW, avail));
  const slack = avail - size;
  const art: Rect = { x: (W - size) / 2, y: artTop + slack / 2, size };
  const foot = art.y + size + s("footerGap") + slack / 2;

  const board = sceneMarkup(scene, { rect: art, background: false, labels: opts.labels ?? false, font: SYNE, progress: opts.progress, idPrefix: id });
  defs.push(...board.defs);
  out.push(...board.body);
  if (logo) {
    const href = typeof logo === "string" ? logo : theme.dark ? LOGO_WHITE : LOGO_BLACK;
    out.push(
      `<image x="${n(right - logoW)}" y="${n(left)}" width="${n(logoW)}" height="${n(logoH)}" href="${escapeXML(href)}" preserveAspectRatio="xMidYMid meet"/>`,
    );
  }

  // Players, as named in the PGN, each marked by a dot in their pieces' colour outlined in the ink (●/○),
  // with their title (GM, IM…) in bold before the name when the PGN has one.
  const nameX = left + 2 * s("dot") + s("dotGap");
  [
    { name: opts.white?.trim(), title: opts.whiteTitle?.trim(), fill: "#FFFFFF" },
    { name: opts.black?.trim(), title: opts.blackTitle?.trim(), fill: "#000000" },
  ].forEach((p, i) => {
    if (!p.name) return;
    const top = foot + i * s("playerStep");
    const r = s("dot");
    out.push(
      `<circle cx="${n(left + r)}" cy="${n(top + s("dotY"))}" r="${n(r * (5 / 6))}" fill="${p.fill}" stroke="${fg}" stroke-width="${n(r / 3)}"/>`,
    );
    const base = top + ASCENT * s("player");
    // Fit title and name together: shrink both, then cut the name short.
    const titleAdvance = p.title ? measureText(`${p.title} `, 700, s("player")) : 0;
    const fit = fitText(p.name, 400, s("player"), right - nameX - titleAdvance, 0.6);
    const scale = fit.size / s("player");
    if (p.title) text(nameX, base, p.title, fit.size, 700, fg);
    text(nameX + titleAdvance * scale, base, fit.text, fit.size, 400, fg);
  });

  const movesTop = foot + s("movesTop");
  moveLines.forEach((line, i) => text(left, movesTop + ASCENT * movesSize + i * movesSize * P.movesLine, line, movesSize, 400, muted));

  // Key: each colour with its palette gradient, or for Pressed Flowers, each piece's flower.
  if (opts.legend ?? true) {
    const base = movesTop + movesH + s("keyGap") + ASCENT * s("key");
    const flowers = scene.style.id === "pressed-flowers";
    const items: Array<{ label: string; extra?: string; stops?: Stops }> = flowers
      ? FLOWER_PIECES.map(([p, piece]) => ({ label: FLOWER_KEY[p].name, extra: piece }))
      : [
          { label: "White", stops: palette.white },
          { label: "Black", stops: palette.black },
          { label: "Castling", stops: palette.castle },
          { label: "Captures", stops: palette.capture },
        ];
    // Each item is a swatch and a small gap (colours only), its label, then a wider gap to the next.
    // The whole key shrinks if it's wider than the text.
    const label = (it: (typeof items)[number]) => it.label + (it.extra ? `  ${it.extra}` : "");
    const swatchW = s("swatch") + 0.01 * W;
    const gap = (flowers ? 0.028 : 0.04) * W;
    const total = items.reduce((sum, it) => sum + (it.stops ? swatchW : 0) + measureText(label(it), 400, s("key")), 0) + gap * (items.length - 1);
    const k = Math.min(1, textW / total);
    const size = s("key") * k;
    let x = left;
    items.forEach((it, i) => {
      if (it.stops) {
        const sw = s("swatch") * k;
        defs.push(
          `<linearGradient id="${id}key${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${it.stops[0]}"/><stop offset="1" stop-color="${it.stops[1]}"/></linearGradient>`,
        );
        out.push(`<rect x="${n(x)}" y="${n(base - (CAP_HEIGHT * size) / 2 - sw / 2)}" width="${n(sw)}" height="${n(sw)}" fill="url(#${id}key${i})"/>`);
        x += swatchW * k;
      }
      text(x, base, it.label, size, 400, flowers ? muted : fg);
      if (it.extra) text(x + measureText(`${it.label}  `, 400, size), base, it.extra, size, 400, muted);
      x += measureText(label(it), 400, size) + gap * k;
    });
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs.join("")}</defs>${out.join("")}</svg>`;
}

// A title shrinks to fit its width. Rather than drop below 70%, it wraps onto two lines, and only then
// shrinks further (to 40%, then is cut short).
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

// Each move's number (a game set up from a FEN can start mid-game, with either side to move).
function moveNumbers(game: ArtGame): number[] {
  let num = Number(game.tags.FEN?.split(" ")[5]) || 1;
  return game.moves.map((m) => (m.side === "w" ? num : num++));
}

// The game's moves as printed: "1. e4 e5 2. f4 exf4 … 23. Be7# 1-0".
export function movetext(game: ArtGame): string {
  const nums = moveNumbers(game);
  const parts = game.moves.map((m, i) => (m.side === "w" ? `${nums[i]}. ${m.san}` : i === 0 ? `${nums[i]}... ${m.san}` : m.san));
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
    whiteTitle: tag("WhiteTitle"),
    blackTitle: tag("BlackTitle"),
    moves: movetext(game),
  };
}
