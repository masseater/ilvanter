export const P = {
  paper: "#e8e1cc",
  paperDeep: "#dcd3ba",
  ink: "#2a241c",
  ink2: "#5c5144",
  faint: "#b3a88e",
  rule: "#c9bfa5",
  red: "#a8392a",
  redWash: "rgba(168,57,42,0.16)",
  ochre: "#b9852a",
  ochreWash: "rgba(185,133,42,0.22)",
  olive: "#6f7742",
  water: "#6f8f92",
  deep: "#4b666b",
  tide: "#f8f7f2",
  tideEdge: "#8d9ca1",
  tideHatch: "rgba(96,122,130,0.55)",
  white: "#fbfaf5",
} as const;

export const MINCHO = '"Zen Old Mincho", "Hiragino Mincho ProN", "Yu Mincho", serif';
export const GOTHIC = '"BIZ UDPGothic", "Hiragino Sans", "Yu Gothic", sans-serif';

export function hash2(x: number, y: number, s = 0): number {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
