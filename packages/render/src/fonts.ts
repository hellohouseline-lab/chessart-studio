// Node only (import from "@chessart/render/fonts"): where the Syne font files live, for resvg.
// Kept out of the main entry so browser bundles don't pull in node:path or the font files.
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Static instances cut from the official variable font: resvg ignores the wght axis, so each weight
// used in a layout needs its own file. Browsers can use fonts/Syne[wght].ttf or Google Fonts instead.
export const SYNE_WEIGHTS = {
  400: "Regular",
  500: "Medium",
  600: "SemiBold",
  700: "Bold",
  800: "ExtraBold",
} as const;

export const FONT_DIR = fileURLToPath(new URL("../fonts/", import.meta.url));

export function syneFontFiles(): string[] {
  return Object.values(SYNE_WEIGHTS).map((name) => join(FONT_DIR, `Syne-${name}.ttf`));
}

// Ready to spread into resvg's options: new Resvg(svg, { font: resvgFontOptions(), fitTo: … }).
// System fonts stay off so a print renders the same on a laptop and on the server.
export function resvgFontOptions() {
  return { fontFiles: syneFontFiles(), loadSystemFonts: false, defaultFontFamily: "Syne" };
}
