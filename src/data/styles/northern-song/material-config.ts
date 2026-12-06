/**
 * Northern Song material palette (艺术化复原参数，非考古实测色值).
 * All colours are sRGB hex strings shared by every historical renderer.
 */
export interface MaterialPalette {
  roofTile: string;
  roofRidge: string;
  timberDark: string;
  timberWarm: string;
  wallPlaster: string;
  wallBrick: string;
  water: string;
  groundEarth: string;
  bannerOchre: string;
  foliage: string;
  stoneBank: string;
  deckPlank: string;
  signboardWood: string;
  canopyCloth: string;
  /** Warm paper behind the bridgehead lantern frames. */
  lanternGlow: string;
}

export const NORTHERN_SONG_MATERIALS: MaterialPalette = {
  roofTile: "#626B69",
  roofRidge: "#4A5350",
  timberDark: "#76553B",
  timberWarm: "#A67D52",
  wallPlaster: "#DED5C2",
  wallBrick: "#928B7D",
  water: "#718E91",
  groundEarth: "#BFAE8C",
  bannerOchre: "#9D634A",
  foliage: "#65785D",
  stoneBank: "#9A9488",
  deckPlank: "#8E6B47",
  signboardWood: "#5C4430",
  canopyCloth: "#C4B49A",
  lanternGlow: "#E5B56F",
};
