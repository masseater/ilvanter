// 試作C: 予算内でブロックを組んだ機体を自動で戦わせ、構造の良し悪しを試す（粗い試作、描画なし）
import { rng } from "./rng.ts";

type Block = "." | "A" | "G" | "C" | "E" | "P"; // 空, 装甲, 機銃, 砲, 機関, 操縦席
const COST: Record<Block, number> = { ".": 0, A: 1, G: 2, C: 3, E: 2, P: 0 };
const HP: Record<Block, number> = { ".": 0, A: 4, G: 2, C: 2, E: 2, P: 3 };
export type Design = Block[][]; // 3行 x 5列, 右が前
const ROWS = 3,
  COLS = 5,
  BUDGET = 18;

export function valid(d: Design) {
  const cells = d.flat();
  return cells.filter((c) => c === "P").length === 1 && cells.reduce((a, c) => a + COST[c], 0) <= BUDGET;
}
export function randomDesign(r: () => number): Design {
  for (;;) {
    const d: Design = Array.from({ length: ROWS }, () =>
      Array.from({ length: COLS }, () => ([".", "A", "G", "C", "E"] as Block[])[Math.floor(r() * 5)]!),
    );
    d[Math.floor(r() * ROWS)]![Math.floor(r() * COLS)] = "P";
    if (valid(d)) return d;
  }
}
function battle(a: Design, b: Design, r: () => number) {
  const hp = [a, b].map((d) => d.map((row) => row.map((c) => HP[c])));
  const ds = [a, b];
  for (let t = 0; t < 40; t++) {
    for (const side of [0, 1]) {
      const me = ds[side]!,
        mh = hp[side]!,
        foe = 1 - side,
        fh = hp[foe]!;
      const engines = me.flat().filter((c, i) => c === "E" && mh[Math.floor(i / COLS)]![i % COLS]! > 0).length;
      for (let y = 0; y < ROWS; y++)
        for (let x = 0; x < COLS; x++) {
          if (mh[y]![x]! <= 0) continue;
          const c = me[y]![x]!;
          let dmg = c === "G" ? 1 : c === "C" && t % 2 === 0 ? 3 : 0;
          if (!dmg) continue;
          if (r() > 0.55 + engines * 0.08) continue; // 機関が多いほど回避されにくい間合い
          const row = r() < 0.6 ? y : Math.floor(r() * ROWS);
          const fr = fh[row]!; // 相手の前面（相手にとって右端）から当たる
          for (let k = COLS - 1; k >= 0 && dmg > 0; k--)
            if (fr[k]! > 0) {
              const d = Math.min(fr[k]!, dmg);
              fr[k] -= d;
              dmg -= d;
              if (ds[foe]![row]![k] === "P" && fr[k]! <= 0) return side;
            }
        }
    }
  }
  return -1;
}
export function winRate(a: Design, b: Design, seed: number, n = 40) {
  const r = rng(seed);
  let w = 0;
  for (let i = 0; i < n; i++) {
    const res = battle(a, b, r);
    w += res === 0 ? 1 : res === -1 ? 0.5 : 0;
  }
  return w / n;
}
export function mutate(d: Design, r: () => number): Design {
  for (;;) {
    const n = d.map((row) => [...row]);
    const y = Math.floor(r() * ROWS),
      x = Math.floor(r() * COLS);
    if (n[y]![x] === "P") {
      const y2 = Math.floor(r() * ROWS),
        x2 = Math.floor(r() * COLS);
      n[y]![x] = n[y2]![x2]!;
      n[y2]![x2] = "P";
    } else n[y]![x] = ([".", "A", "G", "C", "E"] as Block[])[Math.floor(r() * 5)]!;
    if (valid(n)) return n;
  }
}
export const show = (d: Design) => d.map((r) => r.join("")).join("/");
