export type Stops = readonly [string, string];

export interface Palette {
  id: string;
  name: string;
  white: Stops;
  black: Stops;
  capture: Stops;
  castle: Stops;
  streak?: string; // a second pigment streaked through captures, where the palette has one
}

export const palettes: readonly Palette[] = [
  {
    // The original ChessArt colours, as on the shop prints.
    id: "classic",
    name: "Classic",
    white: ["#74FFFF", "#006294"],
    black: ["#000000", "#E6E7E8"],
    capture: ["#FEE700", "#FF0000"],
    castle: ["#FFD400", "#51DC00"],
  },
  {
    id: "aurora",
    name: "Aurora",
    white: ["#7CFFCB", "#00A6A6"],
    black: ["#2B1055", "#D3B8FF"],
    capture: ["#FF9AD5", "#FF2E63"],
    castle: ["#FFF59D", "#FFC400"],
  },
  {
    id: "ember",
    name: "Ember",
    white: ["#FFE08A", "#FF7A00"],
    black: ["#2A0E0E", "#F2C6B4"],
    capture: ["#FF3D00", "#B00020"],
    castle: ["#9CFF57", "#2E7D32"],
  },
  {
    id: "noir",
    name: "Noir",
    white: ["#FFFFFF", "#7A7A7A"],
    black: ["#1A1A1A", "#BDBDBD"],
    capture: ["#FF4D4D", "#B30000"],
    castle: ["#F5D06F", "#B8860B"],
  },
  {
    // Faded herbarium tones, made for Pressed Flowers on the Paper theme.
    id: "botanical",
    name: "Botanical",
    white: ["#F4C7CE", "#C2566F"],
    black: ["#C9D8EA", "#4A6FA5"],
    capture: ["#FFE29A", "#E07A1F"],
    castle: ["#EFE6F7", "#9B7BC4"],
  },
  {
    // Real pigments for Brush Strokes on the Paper theme: Prussian blue, lamp black, cadmium red, viridian.
    id: "ink",
    name: "Ink",
    white: ["#5F86AD", "#1B3A5C"],
    black: ["#5C5C5C", "#151515"],
    capture: ["#E2583A", "#AE231C"],
    castle: ["#5DA68C", "#1E6A55"],
  },
  {
    // Oil and acrylic pigments for Brush Strokes on Paper; each runs between two neighbouring hues
    // (cerulean to ultramarine, cadmium orange to crimson, sap to phthalo green) so streaks of
    // unmixed paint show.
    id: "oils",
    name: "Oils",
    white: ["#4C9BD6", "#1F3F9E"],
    black: ["#5A524B", "#17140F"],
    capture: ["#EE5A2C", "#B3172B"],
    castle: ["#7DB43F", "#14684A"],
    streak: "#F5BE2A", // cadmium yellow
  },
  {
    id: "neon",
    name: "Neon",
    white: ["#00F5FF", "#7B61FF"],
    black: ["#3D0066", "#FF00E5"],
    capture: ["#FAFF00", "#FF5C00"],
    castle: ["#39FF14", "#00B36B"],
  },
];

export function getPalette(id: string | undefined): Palette {
  return palettes.find((p) => p.id === id) ?? palettes[0]!;
}
