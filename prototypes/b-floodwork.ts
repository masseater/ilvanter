// 試作B: 周期的な洪水に、限られた土嚢で流れを読んで備える治水（粗い試作、描画なし）
import { rng, stats } from "./rng.ts";

const W = 20,
  H = 12;
type Variant = { name: string; pulse: number; every: number; budget: number; villages: number };
type State = { g: number[]; w: number[]; vil: number[]; r: () => number; v: Variant; budget: number };
const idx = (x: number, y: number) => y * W + x;

function terrain(r: () => number) {
  const g = new Array(W * H).fill(0).map((_, i) => {
    const x = i % W,
      y = Math.floor(i / W);
    return 6 - x * 0.25 + Math.sin(y * 0.9 + r() * 6) * 1.2 + r() * 1.5;
  });
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < g.length; i++) {
      const x = i % W,
        y = Math.floor(i / W);
      let s = g[i]!,
        n = 1;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const X = x + dx,
          Y = y + dy;
        if (X >= 0 && Y >= 0 && X < W && Y < H) {
          s += g[idx(X, Y)]!;
          n++;
        }
      }
      g[i] = s / n;
    }
  return g;
}
function flow(s: State, iters = 6) {
  for (let k = 0; k < iters; k++) {
    const d = new Array(W * H).fill(0);
    for (let i = 0; i < W * H; i++) {
      if (s.w[i]! <= 0.001) continue;
      const x = i % W,
        y = Math.floor(i / W),
        lvl = s.g[i]! + s.w[i]!;
      const nb: number[] = [];
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const X = x + dx,
          Y = y + dy;
        if (X >= 0 && Y >= 0 && X < W && Y < H) nb.push(idx(X, Y));
      }
      for (const j of nb) {
        const diff = lvl - (s.g[j]! + s.w[j]!);
        if (diff > 0) {
          const m = Math.min(s.w[i]! / nb.length, diff / 2);
          d[i] -= m;
          d[j] += m;
        }
      }
      if (x === W - 1) d[i] -= s.w[i]! * 0.3;
    }
    for (let i = 0; i < W * H; i++) s.w[i] = Math.max(0, s.w[i]! + d[i]!);
  }
  for (let i = 0; i < W * H; i++) s.w[i] = Math.max(0, s.w[i]! - 0.02);
}
const flooded = (s: State) => s.vil.filter((i) => s.w[i]! > 0.4).length;
function clone(s: State): State {
  return { ...s, g: [...s.g], w: [...s.w], vil: [...s.vil] };
}
function pulse(s: State, t: number) {
  if (t % s.v.every === 0) for (let y = 0; y < H; y++) s.w[idx(0, y)] += s.v.pulse;
}
function place(s: State, i: number) {
  if (s.budget <= 0) return;
  s.g[i] += 1.5;
  s.budget--;
}

type Policy = (s: State, t: number) => void;
const cand = (s: State) => Array.from({ length: W * H }, (_, i) => i).filter((i) => !s.vil.includes(i) && i % W > 0);
const policies: Record<string, Policy> = {
  random(s) {
    const c = cand(s);
    place(s, c[Math.floor(s.r() * c.length)]!);
  },
  ring(s) {
    const v = s.vil.slice().sort((a, b) => s.g[a]! - s.g[b]!)[0]!;
    const x = v % W,
      y = Math.floor(v / W);
    const ring = [
      [-1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [-1, 1],
      [1, 0],
    ]
      .map(([dx, dy]) => idx(Math.min(W - 1, Math.max(0, x + dx!)), Math.min(H - 1, Math.max(0, y + dy!))))
      .filter((i) => !s.vil.includes(i));
    place(s, ring.sort((a, b) => s.g[a]! - s.g[b]!)[0]!);
  },
  wall(s) {
    const col = 4;
    const c = Array.from({ length: H }, (_, y) => idx(col, y)).sort((a, b) => s.g[a]! - s.g[b]!);
    place(s, c[0]!);
  },
  lookahead(s, t) {
    let best = -1,
      bv = 1e9;
    const c = cand(s);
    for (let k = 0; k < 24; k++) {
      const i = c[Math.floor(s.r() * c.length)]!;
      const sim = clone(s);
      place(sim, i);
      let f = 0;
      for (let tt = t; tt < t + 6; tt++) {
        pulse(sim, tt);
        flow(sim);
        f += flooded(sim) + sim.vil.reduce((a, j) => a + sim.w[j]!, 0);
      }
      if (f < bv) {
        bv = f;
        best = i;
      }
    }
    if (best >= 0) place(s, best);
  },
};

export function runB(policy: string, seed: number, v: Variant) {
  const r = rng(seed);
  const g = terrain(r);
  const vil: number[] = [];
  while (vil.length < v.villages) {
    const i = idx(8 + Math.floor(r() * 10), Math.floor(r() * H));
    if (!vil.includes(i)) vil.push(i);
  }
  const s: State = { g, w: new Array(W * H).fill(0), vil, r, v, budget: v.budget };
  const lostSet = new Set<number>();
  for (let t = 1; t <= 30; t++) {
    policies[policy]!(s, t);
    pulse(s, t);
    flow(s);
    for (const i of s.vil) if (s.w[i]! > 0.4) lostSet.add(i);
  }
  return { score: v.villages - lostSet.size, decisions: 30 };
}
export const VARIANTS_B: Variant[] = [
  { name: "標準", pulse: 1.2, every: 3, budget: 30, villages: 5 },
  { name: "大水", pulse: 2.2, every: 4, budget: 30, villages: 5 },
  { name: "資材不足", pulse: 1.2, every: 3, budget: 12, villages: 5 },
  { name: "集落多", pulse: 1.0, every: 2, budget: 30, villages: 8 },
];
export const POLICIES_B = Object.keys(policies);
export { stats };
