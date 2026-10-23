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

const immortal = parseGame(classicGames["The Immortal Game"]!);
const scene = buildScene(immortal);
const details = { ...posterText(immortal), title: "The Immortal Game" };

interface Text {
  x: number;
  y: number;
  weight: number;
  size: number;
  anchor: string;
  value: string;
}

// Every line of poster text (board labels sit in a <g> and aren't matched).
function texts(svg: string): Text[] {
  const re = /<text x="([\d.]+)" y="([\d.]+)" font-family="[^"]*" font-weight="(\d+)" font-size="([\d.]+)" fill="[^"]*"(?: text-anchor="(\w+)")?>([^<]*)<\/text>/g;
  return [...svg.matchAll(re)].map((m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
    weight: Number(m[3]),
    size: Number(m[4]),
    anchor: m[5] ?? "start",
    value: m[6]!.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&"),
  }));
}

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

  it("gives a 2:3 sheet's extra height to the margins, not the art", () => {
    const art = (svg: string) => Math.max(...[...svg.matchAll(/<path d="([^"]+)"/g)].flatMap((m) => [...m[1]!.matchAll(/-?\d+(\.\d+)?/g)].map((v) => Number(v[0]))));
    const t34 = texts(posterToSVG(scene, { ...details, width: 900 }));
    const t23 = texts(posterToSVG(scene, { ...details, width: 900, ratio: "2:3" }));
    expect(t23[0]!.size).toBe(t34[0]!.size);
    expect(t23[0]!.y - t34[0]!.y).toBeCloseTo(150, 0); // the text block stays anchored to the bottom
    expect(art(posterToSVG(scene, { ...details, width: 900, labels: false }))).toBeLessThan(900 * 1.05);
  });
});

describe("poster text", () => {
  const svg = posterToSVG(scene, { ...details, custom: "Our first game, Paris 2019", width: 1200 });
  const all = texts(svg);
  const find = (value: string) => all.find((t) => t.value === value);

  it("reads title, place and year, players and moves from the game", () => {
    expect(posterText(immortal)).toMatchObject({ subtitle: "London, 1851", white: "Adolf Anderssen", black: "Lionel Kieseritzky" });
    expect(posterText(parseGame(classicGames["Game of The Century"]!)).subtitle).toBe("New York, 1956");
    expect(posterText(immortal).moves).toMatch(/^1\. e4 e5 2\. f4 exf4 3\. Bc4 Qh4\+ .* 23\. Be7# 1-0$/);
    expect(posterText(parseGame('[White "A"]\n[Black "B"]\n\n1. e4 *')).title).toBe("A v B");
  });

  it("prints every line in Syne", () => {
    expect(find("The Immortal Game")).toMatchObject({ weight: 700, anchor: "start" });
    expect(find("London, 1851")).toMatchObject({ weight: 400 });
    expect(find("Our first game, Paris 2019")).toBeDefined();
    expect(find("Adolf Anderssen")).toMatchObject({ anchor: "end" });
    expect(find("Lionel Kieseritzky")).toMatchObject({ anchor: "end" });
    for (const label of ["White", "Black", "O-O and O-O-O", "Captures"]) expect(find(label), label).toBeDefined();
    const moves = all.filter((t) => t.weight === 400 && /\d+\. /.test(t.value)).map((t) => t.value);
    expect(moves.join(" ")).toBe(posterText(immortal).moves);
    expect(svg.match(/font-family="Syne, /g)!.length).toBe(all.length + 1); // + the board labels
  });

  it("marks White ○/● and Black in their pieces' colours", () => {
    const markers = [...svg.matchAll(/<circle [^>]*fill="(#\w+)"/g)].map((m) => m[1]);
    expect(markers).toEqual(["#FFFFFF", "#000000"]);
  });

  it("puts the title, place and year above the moves, the moves above the legend", () => {
    const moves = all.find((t) => t.value.startsWith("1. e4"))!;
    expect(find("The Immortal Game")!.y).toBeLessThan(find("London, 1851")!.y);
    expect(find("London, 1851")!.y).toBeLessThan(find("Our first game, Paris 2019")!.y);
    expect(find("Our first game, Paris 2019")!.y).toBeLessThan(moves.y);
    expect(moves.y).toBeLessThan(find("Captures")!.y);
  });

  it("escapes names and leaves out what isn't given", () => {
    const out = texts(posterToSVG(scene, { width: 900, title: "Tom & Jerry <3", white: "", black: undefined, legend: false }));
    expect(out.map((t) => t.value)).toEqual(["Tom & Jerry <3"]);
  });

  it("includes the logo unless asked not to, matching the background", () => {
    expect(svg).toContain('<image x="');
    expect(posterToSVG(scene, { ...details, width: 900, logo: false })).not.toContain("<image");
    expect(posterToSVG(scene, { ...details, width: 900, logo: "/logo.png" })).toContain('href="/logo.png"');
  });
});

describe("fitting text", () => {
  // Players' names start where the longest one ends, measured back from its right edge.
  const titleRoom = (all: Text[]) => {
    const players = all.filter((t) => t.anchor === "end");
    return Math.min(...players.map((p) => p.x - measureText(p.value, p.weight, p.size)));
  };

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
    const all = texts(posterToSVG(scene, { ...details, width: 3600 }));
    expect(all[0]!.size).toBeCloseTo(0.0238 * 3600, 1);
  });

  it("shrinks a long title to fit beside the players", () => {
    const title = "The Annual Sicilian Najdorf Club Championship Final";
    const all = texts(posterToSVG(scene, { ...details, title, width: 3600 }));
    const line = all.find((t) => t.value === title)!;
    expect(line.size).toBeLessThan(0.0238 * 3600);
    expect(line.size).toBeGreaterThanOrEqual(0.0238 * 3600 * 0.7);
    expect(line.x + measureText(line.value, 700, line.size)).toBeLessThan(titleRoom(all));
  });

  it("wraps a very long title onto two lines rather than shrink it below the subtitle", () => {
    const title = "The Extraordinarily Long and Winding Championship Decider of the Summer Club Tournament";
    const all = texts(posterToSVG(scene, { ...details, title, width: 3600 }));
    const lines = all.filter((t) => t.weight === 700);
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => l.value).join(" ")).toBe(title);
    for (const l of lines) expect(l.x + measureText(l.value, 700, l.size)).toBeLessThan(titleRoom(all));
    expect(lines[1]!.y).toBeLessThan(all.find((t) => t.value === "London, 1851")!.y);
  });

  it("cuts short what still won't fit", () => {
    const title = "Supercalifragilisticexpialidocious".repeat(4);
    const all = texts(posterToSVG(scene, { ...details, title, width: 3600 }));
    const line = all.find((t) => t.weight === 700)!;
    expect(line.value.endsWith("…")).toBe(true);
    expect(line.x + measureText(line.value, 700, line.size)).toBeLessThan(titleRoom(all));
  });

  it("fits a 205-move game's moves between the art and the legend", () => {
    const round = splitPgns(readFileSync(new URL("./fixtures/broadcast-round-finished.pgn", import.meta.url), "utf8"));
    const long = round.map((pgn) => parseGame(pgn)).find((g) => g.moves.length === 205)!;
    const W = 3600;
    const all = texts(posterToSVG(buildScene(long), { ...posterText(long), width: W }));
    const moves = all.filter((t) => t.weight === 400 && t.anchor === "start" && t.size < 0.0134 * W && t.value !== "Captures");
    expect(moves.length).toBeGreaterThan(4);
    for (const m of moves) expect(m.x + measureText(m.value, 400, m.size)).toBeLessThanOrEqual(W * (1 - 0.0733) + 0.5);
    // The title stays clear of the file letters (8.8 squares down the art frame).
    const fileLetters = (0.0667 * W - (W * (1 - 2 * 0.0733)) / 16) + 8.8 * ((W * (1 - 2 * 0.0733)) / 8);
    expect(all[0]!.y - all[0]!.size).toBeGreaterThan(fileLetters);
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
