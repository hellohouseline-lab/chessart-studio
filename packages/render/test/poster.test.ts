import { readFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import {
  artToSVG,
  buildScene,
  classicGames,
  garmentTheme,
  measureText,
  parseGame,
  posterPixels,
  posterText,
  posterToSVG,
  splitPgns,
} from "../src/index";
import { resvgFontOptions, syneFontFiles } from "../src/fonts";
import { LOGO_RATIO } from "../src/logo";

const immortal = parseGame(classicGames["The Immortal Game"]!);
const scene = buildScene(immortal);
const details = { ...posterText(immortal), title: "The Immortal Game" };
const MARGIN = 0.07;

interface Text {
  x: number;
  y: number;
  weight: number;
  size: number;
  fill: string;
  anchor: string;
  value: string;
}

// Every line of poster text (board labels, when on, sit in a <g> and aren't matched).
function texts(svg: string): Text[] {
  const re = /<text x="([\d.]+)" y="([\d.]+)" font-family="[^"]*" font-weight="(\d+)" font-size="([\d.]+)" fill="([^"]*)"(?: text-anchor="(\w+)")?>([^<]*)<\/text>/g;
  return [...svg.matchAll(re)].map((m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
    weight: Number(m[3]),
    size: Number(m[4]),
    fill: m[5]!,
    anchor: m[6] ?? "start",
    value: m[7]!.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&"),
  }));
}

const right = (t: Text) => (t.anchor === "end" ? t.x : t.x + measureText(t.value, t.weight, t.size));

const size = (svg: string) => {
  const m = /^<svg [^>]*width="(\d+)" height="(\d+)" viewBox="0 0 (\d+) (\d+)"/.exec(svg)!;
  return { width: Number(m[1]), height: Number(m[2]), vw: Number(m[3]), vh: Number(m[4]) };
};

const render = (svg: string, width?: number) =>
  new Resvg(svg, { font: resvgFontOptions(), ...(width ? { fitTo: { mode: "width" as const, value: width } } : {}) }).render();

describe("poster sizes", () => {
  it("knows Printful's print sizes at 300 dpi", () => {
    expect(posterPixels("12x16")).toEqual({ width: 3600, height: 4800 });
    expect(posterPixels("18x24")).toEqual({ width: 5400, height: 7200 });
    expect(posterPixels("24x36")).toEqual({ width: 7200, height: 10800 });
    expect(posterPixels("24x36", 150)).toEqual({ width: 3600, height: 5400 });
  });

  it("lays out 3:4 and 2:3 at any pixel size", () => {
    expect(size(posterToSVG(scene, { ...details, width: 900 }))).toEqual({ width: 900, height: 1200, vw: 900, vh: 1200 });
    expect(size(posterToSVG(scene, { ...details, width: 900, ratio: "2:3" }))).toEqual({ width: 900, height: 1350, vw: 900, vh: 1350 });
    expect(size(posterToSVG(scene, { ...details, width: 3600, height: 4800 }))).toEqual({ width: 3600, height: 4800, vw: 3600, vh: 4800 });
  });

  it("scales the whole layout with the sheet", () => {
    const small = texts(posterToSVG(scene, { ...details, width: 600 }));
    const large = texts(posterToSVG(scene, { ...details, width: 3600 }));
    expect(large.map((t) => t.value)).toEqual(small.map((t) => t.value));
    large.forEach((t, i) => {
      expect(t.size / small[i]!.size).toBeCloseTo(6, 1);
      expect(t.y / small[i]!.y).toBeCloseTo(6, 1);
    });
  });

  it("pins the header to the top and the footer to the bottom on a 2:3 sheet", () => {
    const t34 = texts(posterToSVG(scene, { ...details, width: 900 }));
    const t23 = texts(posterToSVG(scene, { ...details, width: 900, ratio: "2:3" }));
    const y = (all: Text[], value: string) => all.find((t) => t.value === value)!.y;
    expect(y(t23, "The Immortal Game")).toBe(y(t34, "The Immortal Game"));
    expect(y(t23, "London, 1851")).toBe(y(t34, "London, 1851"));
    for (const value of ["Adolf Anderssen", "Captures"]) expect(y(t23, value) - y(t34, value)).toBeCloseTo(150, 0);
  });

  it("sets the type at the sizes Matt approved", () => {
    // Title 4%, place and year 2.5%, players 2.4% of the width, all on the 7% margin; text is placed by
    // the top of its line box, as in the Pillow reference (Syne's ascent is 0.925 em).
    const W = 1000;
    const all = texts(posterToSVG(scene, { ...details, width: W }));
    const at = (value: string) => all.find((t) => t.value === value)!;
    expect(at("The Immortal Game")).toMatchObject({ x: 70, y: 70 + 0.925 * 40, size: 40, weight: 700 });
    expect(at("London, 1851")).toMatchObject({ x: 70, size: 25 });
    expect(at("London, 1851").y).toBeCloseTo(70 + 50 + 0.925 * 25, 1);
    expect(at("Adolf Anderssen")).toMatchObject({ size: 24, weight: 400 });
    expect(at("Lionel Kieseritzky").y - at("Adolf Anderssen").y).toBeCloseTo(31.2, 1);
    // No final move: nothing is set against the right margin.
    expect(all.filter((t) => t.anchor === "end")).toEqual([]);
  });
});

describe("poster text", () => {
  const svg = posterToSVG(scene, { ...details, custom: "Our first game, Paris 2019", width: 1200 });
  const all = texts(svg);
  const find = (value: string) => all.find((t) => t.value === value);

  it("reads place and year, players and moves from the game", () => {
    expect(posterText(immortal)).toMatchObject({ subtitle: "London, 1851", white: "Adolf Anderssen", black: "Lionel Kieseritzky" });
    expect(posterText(parseGame(classicGames["Game of The Century"]!))).toMatchObject({
      subtitle: "New York, 1956",
      white: "Donald Byrne",
      black: "Robert James Fischer",
    });
    expect(posterText(immortal).moves).toMatch(/^1\. e4 e5 2\. f4 exf4 3\. Bc4 Qh4\+ .* 23\. Be7# 1-0$/);
    expect(posterText(parseGame('[White "A"]\n[Black "B"]\n\n1. e4 *')).title).toBe("A v B");
  });

  it("prints players exactly as tagged, with their titles in bold", () => {
    const game = parseGame('[White "Carlsen, Magnus"]\n[Black "Nepomniachtchi, Ian"]\n[WhiteTitle "GM"]\n[BlackTitle "GM"]\n\n1. e4 e5 *');
    const text = posterText(game);
    expect(text).toMatchObject({ white: "Carlsen, Magnus", black: "Nepomniachtchi, Ian", whiteTitle: "GM", blackTitle: "GM" });
    const out = texts(posterToSVG(buildScene(game), { ...text, width: 1200 }));
    const row = (name: string) => {
      const n = out.find((t) => t.value === name)!;
      return out.filter((t) => t.y === n.y && t.x < n.x && t.anchor === "start");
    };
    expect(row("Carlsen, Magnus")).toEqual([expect.objectContaining({ value: "GM", weight: 700 })]);
    expect(row("Nepomniachtchi, Ian")).toEqual([expect.objectContaining({ value: "GM", weight: 700 })]);
    expect(posterText(immortal).whiteTitle).toBeUndefined();
  });

  it("sets every line in Syne, secondary text in a softer ink", () => {
    expect(find("The Immortal Game")).toMatchObject({ weight: 700, fill: "#FFFFFF" });
    expect(find("London, 1851")).toMatchObject({ weight: 400, fill: "#A6A6A6" });
    expect(find("Our first game, Paris 2019")).toMatchObject({ weight: 400, fill: "#FFFFFF" });
    expect(find("Adolf Anderssen")).toMatchObject({ anchor: "start", weight: 400 });
    expect(find("Lionel Kieseritzky")).toMatchObject({ anchor: "start", weight: 400 });
    for (const label of ["White", "Black", "Castling", "Captures"]) expect(find(label), label).toBeDefined();
    const moves = all.filter((t) => t.fill === "#A6A6A6" && t !== find("London, 1851"));
    expect(moves.map((t) => t.value).join(" ")).toBe(posterText(immortal).moves);
    expect(svg.match(/font-family="Syne, /g)!.length).toBe(all.length);
  });

  it("marks White and Black with dots in their pieces' colours (●/○), each on its player's line", () => {
    const markers = [...svg.matchAll(/<circle cx="[\d.]+" cy="([\d.]+)" r="[\d.]+" fill="(#\w+)" stroke="(#\w+)"/g)].map((m) => ({
      cy: Number(m[1]),
      fill: m[2],
      stroke: m[3],
    }));
    expect(markers.map((m) => [m.fill, m.stroke])).toEqual([
      ["#FFFFFF", "#FFFFFF"],
      ["#000000", "#FFFFFF"],
    ]);
    // Each dot sits on its own name's line: within the capitals, above the baseline.
    for (const [m, name] of [
      [markers[0]!, "Adolf Anderssen"],
      [markers[1]!, "Lionel Kieseritzky"],
    ] as const) {
      const t = find(name)!;
      expect(m.cy).toBeLessThan(t.y);
      expect(m.cy).toBeGreaterThan(t.y - t.size);
    }
  });

  it("stacks title, place and year, personal line, then players, moves and key", () => {
    const order = ["The Immortal Game", "London, 1851", "Our first game, Paris 2019", "Adolf Anderssen", "Lionel Kieseritzky", "Captures"];
    const ys = order.map((v) => find(v)!.y);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    const firstMove = all.find((t) => t.value.startsWith("1. e4"))!;
    expect(firstMove.y).toBeGreaterThan(find("Lionel Kieseritzky")!.y);
    expect(firstMove.y).toBeLessThan(find("Captures")!.y);
  });

  it("shows the flower key for Pressed Flowers", () => {
    const flowers = texts(posterToSVG(buildScene(immortal, { style: "pressed-flowers", theme: "paper", palette: "botanical" }), { ...details, width: 1200 }));
    const values = flowers.map((t) => t.value);
    for (const v of ["Forget-me-not", "pawn", "Larkspur", "knight", "Tulip", "bishop", "Daisy", "rook", "Rose", "queen", "Sunflower", "king"]) {
      expect(values, v).toContain(v);
    }
    expect(values).not.toContain("Castling");
    for (const t of flowers) expect(right(t), t.value).toBeLessThanOrEqual(1200 * (1 - MARGIN) + 0.5);
  });

  it("escapes names and leaves out what isn't given", () => {
    const out = texts(posterToSVG(scene, { width: 900, title: "Tom & Jerry <3", white: "", black: undefined, legend: false }));
    expect(out.map((t) => t.value)).toEqual(["Tom & Jerry <3"]);
    expect(posterToSVG(scene, { width: 900, white: "", black: "" })).not.toContain("<circle");
  });

  it("includes the logo unless asked not to, matching the background", () => {
    expect(svg).toContain('<image x="');
    expect(posterToSVG(scene, { ...details, width: 900, logo: false })).not.toContain("<image");
    expect(posterToSVG(scene, { ...details, width: 900, logo: "/logo.png" })).toContain('href="/logo.png"');
  });
});

describe("fitting text", () => {
  const W = 3600;
  const titleRoom = W * (1 - MARGIN) - 0.075 * W * LOGO_RATIO - 0.03 * W;
  const titles = (title: string) => texts(posterToSVG(scene, { ...details, title, width: W })).filter((t) => t.weight === 700 && t.anchor === "start");

  it("measures Syne as resvg draws it", () => {
    for (const [weight, value] of [
      [700, "The Immortal Game"],
      [400, "1. e4 e5 2. f4 exf4 3. Bc4 Qh4+"],
      [500, "Robert James Fischer"],
    ] as const) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="200"><text x="0" y="150" font-family="Syne" font-weight="${weight}" font-size="100">${value}</text></svg>`;
      const ink = new Resvg(svg, { font: resvgFontOptions() }).innerBBox()!;
      // Advance widths include side bearings, so they run slightly wider than the ink.
      expect(measureText(value, weight, 100) / ink.width, value).toBeGreaterThan(1);
      expect(measureText(value, weight, 100) / ink.width, value).toBeLessThan(1.06);
    }
  });

  it("keeps a short title at full size", () => {
    expect(titles("The Immortal Game")[0]!.size).toBe(0.04 * W);
  });

  it("shrinks a long title to fit beside the logo", () => {
    const title = "The Annual Sicilian Najdorf Club Championship";
    expect(measureText(title, 700, 0.04 * W)).toBeGreaterThan(titleRoom); // too wide at full size…
    const [line, ...rest] = titles(title);
    expect(rest).toHaveLength(0);
    expect(line!.size).toBeLessThan(0.04 * W);
    expect(line!.size).toBeGreaterThanOrEqual(0.04 * W * 0.7);
    expect(right(line!)).toBeLessThanOrEqual(titleRoom + 0.5);
  });

  it("wraps a very long title onto two lines rather than shrink it to nothing", () => {
    const title = "The Extraordinarily Long and Winding Championship Decider of the Summer Club Tournament";
    const all = texts(posterToSVG(scene, { ...details, title, width: W }));
    const lines = all.filter((t) => t.weight === 700 && t.anchor === "start");
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => l.value).join(" ")).toBe(title);
    for (const l of lines) expect(right(l)).toBeLessThanOrEqual(titleRoom + 0.5);
    // The place and year move down under the second line.
    expect(all.find((t) => t.value === "London, 1851")!.y - lines[1]!.y).toBeGreaterThan(0.025 * W);
  });

  it("cuts short what still won't fit", () => {
    const [line] = titles("Supercalifragilisticexpialidocious".repeat(4));
    expect(line!.value.endsWith("…")).toBe(true);
    expect(right(line!)).toBeLessThanOrEqual(titleRoom + 0.5);
  });

  it("prints every move of a long game, in smaller type and more lines", () => {
    const round = splitPgns(readFileSync(new URL("./fixtures/broadcast-round-finished.pgn", import.meta.url), "utf8"));
    const long = round.map((pgn) => parseGame(pgn)).find((g) => g.moves.length === 205)!;
    const text = posterText(long);
    const all = texts(posterToSVG(buildScene(long), { ...text, width: W }));
    const moves = all.filter((t) => t.fill === "#A6A6A6" && /\d+\. /.test(t.value));
    expect(moves.map((m) => m.value).join(" ")).toBe(text.moves);
    expect(moves.length).toBeGreaterThan(3);
    for (const m of moves) {
      expect(m.size).toBeGreaterThanOrEqual(0.0145 * W * 0.55 - 0.01);
      expect(right(m)).toBeLessThanOrEqual(W * (1 - MARGIN) + 0.5);
    }
    // The footer grows upwards: the players stay above the moves, the key below them.
    const players = all.filter((t) => t.weight === 400 && /Harikrishna|Yu, Yangyi/.test(t.value));
    expect(Math.max(...players.map((p) => p.y))).toBeLessThan(moves[0]!.y);
    expect(all.find((t) => t.value === "Captures")!.y).toBeGreaterThan(moves[moves.length - 1]!.y);
  });

  it("keeps a short game's moves at full size", () => {
    const moves = texts(posterToSVG(scene, { ...details, width: W })).filter((t) => t.fill === "#A6A6A6" && /\d+\. /.test(t.value));
    for (const m of moves) expect(m.size).toBe(0.0145 * W);
  });
});

// The print path: full-size files through resvg with the committed fonts. Pressed Flowers takes a few
// seconds here and much longer on CI runners, so the timeouts are generous.
describe("print files", () => {
  it("ships Syne with its licence", () => {
    expect(syneFontFiles()).toHaveLength(5);
    for (const file of syneFontFiles()) expect(readFileSync(file).readUInt32BE(0)).toBe(0x00010000);
    expect(readFileSync(new URL("../fonts/OFL.txt", import.meta.url), "utf8")).toContain("SIL OPEN FONT LICENSE Version 1.1");
  });

  for (const style of ["classic-arcs", "pressed-flowers"]) {
    it(`renders a 3600 × 4800 ${style} poster`, () => {
      const look = buildScene(immortal, { style, ...(style === "pressed-flowers" ? { theme: "paper", palette: "botanical" } : {}) });
      const image = render(posterToSVG(look, { ...details, ...posterPixels("12x16") }));
      expect(image.width).toBe(3600);
      expect(image.height).toBe(4800);
    }, 180_000);
  }
});

describe("apparel", () => {
  it("picks the art's theme from the garment", () => {
    expect(garmentTheme("black")).toBe("dark");
    expect(garmentTheme("White")).toBe("light");
    expect(garmentTheme("#1F2A44")).toBe("dark");
    expect(garmentTheme("#F5F0E1")).toBe("light");
    expect(() => garmentTheme("plaid")).toThrow();
  });

  it("draws the art alone on a transparent print area", () => {
    const look = buildScene(immortal, { theme: garmentTheme("black"), palette: "classic" });
    const svg = artToSVG(look, { width: 450, height: 600 });
    expect(size(svg)).toEqual({ width: 450, height: 600, vw: 450, vh: 600 });
    expect(svg).not.toContain("<rect");
    expect(svg).not.toContain("<text");

    const image = render(svg);
    expect([image.width, image.height]).toEqual([450, 600]);
    const px = image.pixels; // RGBA
    const alpha = (x: number, y: number) => px[(y * 450 + x) * 4 + 3]!;
    expect(alpha(0, 0)).toBe(0);
    expect(alpha(449, 599)).toBe(0);
    expect(alpha(225, 520)).toBe(0); // below the square art: it hangs from the top of the area
    let painted = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i]! > 0) painted++;
    expect(painted / (450 * 600)).toBeGreaterThan(0.1);
  });

  it("can centre the art in a tall print area", () => {
    const look = buildScene(immortal, { theme: "light" });
    const px = render(artToSVG(look, { width: 300, height: 500, align: "center" })).pixels;
    const rows = Array.from({ length: 500 }, (_, y) => {
      for (let x = 0; x < 300; x++) if (px[(y * 300 + x) * 4 + 3]! > 0) return true;
      return false;
    });
    // The 300 px art frame spans rows 100–400, and the squares' centres 117–383.
    expect(rows.indexOf(true)).toBeGreaterThan(95);
    expect(rows.lastIndexOf(true)).toBeLessThan(405);
  });
});
