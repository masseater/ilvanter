export type RelicDef = { name: string; carry: number; weight: number; hold: number; pull: number; note: string };

export const RELICS: Record<string, RelicDef> = {
  heart: { name: "殻の心臓", carry: 6, weight: 6, hold: 14, pull: 0.35, note: "脈打っている。" },
  joint: { name: "母脚の替えの関節", carry: 5, weight: 0, hold: 8, pull: 0, note: "母脚の右の三番脚に継いである。" },
  sleepers: { name: "眠る人々", carry: 1, weight: 6, hold: 0, pull: 0, note: "石の行列から載せた三人。" },
  seeds: { name: "種の箱", carry: 1, weight: 4, hold: 0, pull: 0, note: "潮を拝む寺から預かった。" },
  chart: { name: "峠の見取り図", carry: 1, weight: 0, hold: 0, pull: 0, note: "峠の西の口の岩陰にいる潮守を避けられる。" },
  letter: { name: "エダの手紙", carry: 1, weight: 0, hold: 0, pull: 0, note: "旧道の祠にあった。峠で読み上げられる。" },
};

export function relicNote(id: string): string {
  const r = RELICS[id];
  if (!r) throw new Error(`relic ${id}`);
  const facts = [
    r.hold ? `積める量＋${r.hold}` : "",
    r.weight ? `重さ${r.weight}` : "",
    r.pull ? `潮が1日に${r.pull.toFixed(2)}速まる` : "",
  ].filter(Boolean);
  return `${r.name}　${facts.length ? `${facts.join("、")}。` : ""}${r.note}`;
}
