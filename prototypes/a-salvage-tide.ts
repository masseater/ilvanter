// 試作A: 白潮の前で、何を壊し何を持ち帰るかを選ぶ部位破壊タクティクス（粗い試作、描画なし）
import { rng, pick, stats } from "./rng.ts";

type Part = "core" | "legs" | "armL" | "armR";
type Unit = { side: 0 | 1; x: number; y: number; hp: Record<Part, number>; load: number; out: boolean; dead: boolean };
type Wreck = { x: number; y: number; value: number };
type Variant = { enemies: number; tideEvery: number; enemyHp: number; name: string };
const W = 10,
  H = 7,
  PARTS: Part[] = ["core", "legs", "armL", "armR"];
const MAXHP: Record<Part, number> = { core: 6, legs: 4, armL: 3, armR: 3 };

function mkUnit(side: 0 | 1, x: number, y: number, bonus = 0): Unit {
  return { side, x, y, hp: { core: 6 + bonus, legs: 4, armL: 3, armR: 3 }, load: 0, out: false, dead: false };
}
const alive = (u: Unit) => !u.dead && !u.out;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const moveRange = (u: Unit) => (u.hp.legs <= 0 ? 1 : 3) - Math.floor(u.load / 4);
const weapons = (u: Unit) =>
  [u.hp.armL > 0 ? { dmg: 4, range: 1, hit: 0.9 } : null, u.hp.armR > 0 ? { dmg: 2, range: 4, hit: 0.75 } : null].filter(Boolean) as {
    dmg: number;
    range: number;
    hit: number;
  }[];

type State = { units: Unit[]; wrecks: Wreck[]; tideX: number; turn: number; r: () => number; v: Variant; lost: number };

function wreckValue(u: Unit) {
  return (u.hp.legs > 0 ? 2 : 0) + (u.hp.armL > 0 ? 2 : 0) + (u.hp.armR > 0 ? 2 : 0) + 1;
}
function attack(s: State, a: Unit, t: Unit, part: Part, w: { dmg: number; hit: number }) {
  const hit = w.hit - (part === "core" ? 0 : 0.15);
  if (s.r() > hit) return;
  t.hp[part] -= w.dmg;
  if (t.hp.core <= 0) {
    t.dead = true;
    if (t.side === 1) s.wrecks.push({ x: t.x, y: t.y, value: wreckValue(t) });
    else s.lost++;
  }
}
function occupied(s: State, x: number, y: number) {
  return s.units.some((u) => alive(u) && u.x === x && u.y === y);
}
function reachable(s: State, u: Unit) {
  const out: { x: number; y: number }[] = [];
  const m = Math.max(0, moveRange(u));
  for (let x = 0; x < W; x++)
    for (let y = 0; y < H; y++)
      if (Math.abs(x - u.x) + Math.abs(y - u.y) <= m && (!occupied(s, x, y) || (x === u.x && y === u.y)) && x < s.tideX) out.push({ x, y });
  return out;
}

type Policy = (s: State, u: Unit) => void;
function doAttackBest(s: State, u: Unit, partChooser: (t: Unit) => Part) {
  const ws = weapons(u);
  const foes = s.units.filter((e) => alive(e) && e.side !== u.side);
  let best: { t: Unit; w: (typeof ws)[0] } | null = null;
  for (const w of ws) for (const t of foes) if (dist(u, t) <= w.range && (!best || w.dmg > best.w.dmg)) best = { t, w };
  if (best) {
    attack(s, u, best.t, partChooser(best.t), best.w);
    return true;
  }
  return false;
}
function pickup(s: State, u: Unit) {
  const i = s.wrecks.findIndex((w) => w.x === u.x && w.y === u.y);
  if (i >= 0) {
    u.load += s.wrecks[i]!.value;
    s.wrecks.splice(i, 1);
    return true;
  }
  return false;
}
function stepToward(s: State, u: Unit, goal: { x: number; y: number }, keep = 0) {
  const opts = reachable(s, u);
  let best = opts[0]!,
    bd = 1e9;
  for (const o of opts) {
    const d = Math.abs(dist(o, goal) - keep);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  u.x = best.x;
  u.y = best.y;
  if (u.x === 0) u.out = true;
}
const nearestFoe = (s: State, u: Unit) => s.units.filter((e) => alive(e) && e.side !== u.side).sort((a, b) => dist(u, a) - dist(u, b))[0];
const mustLeave = (s: State, u: Unit) => s.tideX - u.x <= 2 + Math.ceil(u.x / Math.max(1, moveRange(u)));

const policies: Record<string, Policy> = {
  random(s, u) {
    const o = pick(s.r, reachable(s, u));
    u.x = o.x;
    u.y = o.y;
    if (u.x === 0) {
      u.out = true;
      return;
    }
    if (!pickup(s, u)) doAttackBest(s, u, () => pick(s.r, PARTS));
  },
  aggressor(s, u) {
    if (mustLeave(s, u)) return stepToward(s, u, { x: 0, y: u.y });
    const f = nearestFoe(s, u);
    if (f) stepToward(s, u, f, 1);
    doAttackBest(s, u, () => "core");
  },
  disabler(s, u) {
    if (mustLeave(s, u)) return stepToward(s, u, { x: 0, y: u.y });
    const f = nearestFoe(s, u);
    if (f) stepToward(s, u, f, 3);
    doAttackBest(s, u, (t) => (t.hp.armL > 0 ? "armL" : t.hp.legs > 0 ? "legs" : "core"));
  },
  scavenger(s, u) {
    if (mustLeave(s, u) || u.load >= 8) return stepToward(s, u, { x: 0, y: u.y });
    const w = s.wrecks.sort((a, b) => dist(u, a) - dist(u, b))[0];
    if (w && !occupied(s, w.x, w.y)) {
      stepToward(s, u, w);
      if (pickup(s, u)) return;
    } else {
      const f = nearestFoe(s, u);
      if (f) stepToward(s, u, f, 2);
    }
    doAttackBest(s, u, () => "core");
  },
  // 1手先を期待値で読む方針：危険、潮、拾得、与ダメを重み付けで評価
  planner(s, u) {
    const foes = s.units.filter((e) => alive(e) && e.side !== u.side);
    let best = { score: -1e9, x: u.x, y: u.y, act: null as null | (() => void) };
    for (const o of reachable(s, u)) {
      const tideGap = s.tideX - o.x,
        eta = o.x / Math.max(1, moveRange(u));
      let base =
        (tideGap - eta < 2 ? -30 : 0) -
        foes.filter((f) => dist(f, o) <= 1 && f.hp.armL > 0).length * 3.5 -
        foes.filter((f) => dist(f, o) <= 4 && f.hp.armR > 0).length * 1.1;
      if (u.load > 0) base += (W - o.x) * 0.25 * Math.min(1, u.load / 6) + (o.x === 0 ? u.load * 1.5 + 6 : 0);
      const wr = s.wrecks.find((w) => w.x === o.x && w.y === o.y);
      const cands: { score: number; act: (() => void) | null }[] = [
        { score: base + (wr ? wr.value * 1.2 : 0), act: wr ? () => pickup(s, u) : null },
      ];
      const ws = weapons(u);
      for (const w of ws)
        for (const f of foes)
          if (dist(o, f) <= w.range)
            for (const p of PARTS) {
              if (f.hp[p] <= 0) continue;
              const hit = w.hit - (p === "core" ? 0 : 0.15);
              const kill = p === "core" && f.hp.core <= w.dmg;
              const threatCut = (p === "armL" ? 3 : p === "legs" ? 1.5 : p === "armR" ? 1.5 : 1) * (f.hp[p] <= w.dmg ? 1 : 0.4);
              const salvageLoss = p !== "core" && f.hp[p] <= w.dmg ? 2 : 0;
              cands.push({
                score: base + hit * ((kill ? 6 + wreckValue(f) * 0.6 : w.dmg * 0.6) + threatCut - salvageLoss),
                act: () => attack(s, u, f, p, w),
              });
            }
      for (const c of cands) if (c.score > best.score) best = { score: c.score, x: o.x, y: o.y, act: c.act };
    }
    u.x = best.x;
    u.y = best.y;
    if (u.x === 0) {
      u.out = true;
      return;
    }
    best.act?.();
  },
};

function enemyTurn(s: State, u: Unit) {
  const f = nearestFoe(s, u);
  if (!f) return;
  if (u.hp.legs > 0) stepToward(s, u, f, u.hp.armL > 0 ? 1 : 3);
  const t = s.units
    .filter((e) => alive(e) && e.side === 0)
    .sort((a, b) => a.hp.core - b.hp.core)
    .find((e) => weapons(u).some((w) => dist(u, e) <= w.range));
  if (t) {
    const w = weapons(u)
      .filter((w) => dist(u, t) <= w.range)
      .sort((a, b) => b.dmg - a.dmg)[0]!;
    attack(s, u, t, "core", w);
  }
}

export function runA(policy: string, seed: number, v: Variant) {
  const r = rng(seed);
  const s: State = { units: [], wrecks: [], tideX: W, turn: 0, r, v, lost: 0 };
  for (let i = 0; i < 3; i++) s.units.push(mkUnit(0, 1 + (i % 2), 1 + i * 2));
  for (let i = 0; i < v.enemies; i++) s.units.push(mkUnit(1, 6 + Math.floor(r() * 3), Math.floor(r() * H), v.enemyHp));
  for (s.turn = 1; s.turn <= 30; s.turn++) {
    for (const u of s.units.filter((u) => alive(u) && u.side === 0)) policies[policy]!(s, u);
    for (const u of s.units.filter((u) => alive(u) && u.side === 1)) enemyTurn(s, u);
    if (s.turn >= 3 && s.turn % v.tideEvery === 0) s.tideX--;
    for (const u of s.units)
      if (alive(u) && u.x >= s.tideX) {
        u.dead = true;
        if (u.side === 0) s.lost++;
      }
    if (!s.units.some((u) => alive(u) && u.side === 0)) break;
  }
  const home = s.units.filter((u) => u.side === 0 && u.out);
  const salvage = home.reduce((a, u) => a + u.load, 0);
  return { score: salvage + home.length * 5 - s.lost * 8, salvage, lost: s.lost, decisions: s.turn * 3 };
}

export const VARIANTS_A: Variant[] = [
  { name: "標準", enemies: 4, tideEvery: 2, enemyHp: 0 },
  { name: "潮が速い", enemies: 3, tideEvery: 1, enemyHp: 0 },
  { name: "重装の敵", enemies: 3, tideEvery: 3, enemyHp: 4 },
  { name: "大群", enemies: 7, tideEvery: 3, enemyHp: -2 },
];
export const POLICIES_A = Object.keys(policies);
