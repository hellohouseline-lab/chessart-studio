// Renders a poster or apparel print file to PNG through resvg with the committed Syne fonts, for review.
//   npm run poster -w @chessart/render -- --out <dir> [--game "The Immortal Game" | --pgn file.pgn]
//     [--style classic-arcs] [--theme dark] [--palette classic]
//     [--size 12x16|18x24|24x36] [--dpi 300] [--ratio 3:4|2:3 --width 1200]
//     [--title …] [--subtitle …] [--custom "Our first game, Paris 2019"]
//     [--legend false] [--logo false] [--labels true] [--progress 20]
//     [--apparel black|white] [--area 1800x2400]
// Defaults: The Immortal Game, the style's own look, 12x16 at 300 dpi. --apparel renders the art alone
// on a transparent background at the print area's size (default 12 × 16 in at 150 dpi).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import {
  artToSVG,
  buildScene,
  classicGames,
  garmentTheme,
  getStyle,
  parseGame,
  posterPixels,
  posterText,
  posterToSVG,
  POSTER_SIZES,
  ratioHeight,
  type PosterRatio,
  type PosterSize,
} from "../src/index";
import { resvgFontOptions } from "../src/fonts";

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i]!.replace(/^--/, ""), process.argv[i + 1] ?? "");
const flag = (k: string) => args.get(k) !== "false";

const out = args.get("out") ?? "posters";
mkdirSync(out, { recursive: true });

const name = args.has("pgn") ? undefined : (args.get("game") ?? "The Immortal Game");
const pgn = name ? classicGames[name] : readFileSync(args.get("pgn")!, "utf8");
if (!pgn) throw new Error(`No classic game called "${name}". Try: ${Object.keys(classicGames).join(", ")}`);
const game = parseGame(pgn);
const style = getStyle(args.get("style"));
const apparel = args.get("apparel");
const theme = apparel ? garmentTheme(apparel) : (args.get("theme") ?? style.defaults?.theme ?? "dark");
const palette = args.get("palette") ?? style.defaults?.palette ?? "classic";
const scene = buildScene(game, { style: style.id, theme, palette });
const progress = args.has("progress") ? Number(args.get("progress")) : undefined;

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
let svg: string;
let file: string;
let width: number;
let height: number;

if (apparel) {
  [width, height] = (args.get("area") ?? "1800x2400").split("x").map(Number) as [number, number];
  svg = artToSVG(scene, { width, height, progress });
  file = `${style.id}--${slug(name ?? "custom")}--${apparel}-garment-${palette}--${width}x${height}.png`;
} else {
  const size = (args.get("size") ?? "12x16") as PosterSize;
  if (!args.has("width") && !POSTER_SIZES[size]) throw new Error(`--size is one of ${Object.keys(POSTER_SIZES).join(", ")}`);
  const ratio = (args.get("ratio") ?? POSTER_SIZES[size]?.ratio ?? "3:4") as PosterRatio;
  ({ width, height } = args.has("width")
    ? { width: Number(args.get("width")), height: ratioHeight(Number(args.get("width")), ratio) }
    : posterPixels(size, Number(args.get("dpi") ?? 300)));
  const details = posterText(game);
  // Classic games print under their own names: "Game of the Century".
  const title = args.get("title") ?? (name ? name.replace(/(?<=\s)The\b/g, "the") : details.title);
  svg = posterToSVG(scene, {
    ...details,
    title,
    subtitle: args.get("subtitle") ?? details.subtitle,
    custom: args.get("custom"),
    width,
    height,
    legend: flag("legend"),
    labels: args.get("labels") === "true",
    logo: flag("logo"),
    progress,
  });
  file = `${style.id}--${slug(name ?? "custom")}--${theme}-${palette}--${ratio.replace(":", "x")}-${width}x${height}.png`;
}

const start = Date.now();
const png = new Resvg(svg, { font: resvgFontOptions(), fitTo: { mode: "width", value: width } }).render().asPng();
writeFileSync(join(out, file), png);
console.log(`${join(out, file)}  ${width}×${height}, ${(svg.length / 1024).toFixed(0)} KB svg, ${((Date.now() - start) / 1000).toFixed(1)}s`);
