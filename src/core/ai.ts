import { leavingEnds, pursuers } from "./campaign.ts";
import { part } from "../data/parts.ts";
import {
  adjacentOrSame,
  aimOf,
  aimedAt,
  intentOf,
  threatReach,
  stride,
  provoked,
  PROVOKED_EVERY,
  RING_EVERY,
  CHIEF_ROAM,
  silent,
  reels,
  apply,
  chooseAim,
  canAttack,
  capacity,
  cargoLabel,
  cargoWeight,
  coverOf,
  emit,
  hitInfo,
  intact,
  shieldArm,
  load,
  mendGate,
  setTerrain,
  gateTargets,
  gateClosed,
  hornHidden,
  hitDamage,
  nextRing,
  moveRange,
  onExtract,
  reachable,
  tideForecast,
  unitAt,
  weapons,
  type Command,
} from "./battle.ts";
import { BLOCKS, COST, DIRS4, IMPASSABLE, cheb, idx, inside, lineOfSight, manh, terrainAt } from "./grid.ts";
import { int } from "./rng.ts";
import type { Battle, Cargo, Slot, Unit } from "./types.ts";

type Tile = { x: number; y: number };

function withPos<T>(u: Unit, x: number, y: number, f: () => T): T {
  const ox = u.x;
  const oy = u.y;
  u.x = x;
  u.y = y;
  try {
    return f();
  } finally {
    u.x = ox;
    u.y = oy;
  }
}

const active = (b: Battle, side: "ally" | "enemy") => b.units.filter((u) => u.side === side && u.state === "active" && !u.foot);

export function cargoValue(c: Cargo): number {
  switch (c.kind) {
    case "part":
      return part(c.def).value * (0.4 + (0.6 * c.hp) / part(c.def).armor);
    case "supply":
      return c.amount * (c.what === "provisions" ? 1 : 0.8);
    case "relic":
      return c.id === "heart" ? 30 : 8;
    case "person":
      return 25;
    case "pilot":
      return 40;
  }
}

type SlotPref = (a: Unit, t: Unit) => Slot[];

function bestAttack(
  b: Battle,
  a: Unit,
  pref: SlotPref,
  value: (a: Unit, t: Unit, s: Slot, chance: number, dmg: number) => number,
  only?: Unit,
) {
  let best: { cmd: Command; ev: number } | null = null;
  for (const t of b.units) {
    if (t.state !== "active" || t.side === a.side) continue;
    if (only && t !== only) continue;
    for (const { slot: ws, w } of weapons(a)) {
      if (!canAttack(b, a, ws, t)) continue;
      for (const s of pref(a, t)) {
        if (!intact(t, s) || hornHidden(b, t, s)) continue;
        const h = hitInfo(b, a, ws, t, s);
        const ev = value(a, t, s, h.chance, hitDamage(b, a, w, t, s));
        if (!best || ev > best.ev) best = { cmd: { t: "attack", unit: a.id, weapon: ws, target: t.id, slot: s }, ev };
      }
    }
  }
  return best;
}

function killValue(t: Unit, s: Slot, dmg: number): number {
  const p = t.parts[s]!;
  const core = t.parts.core!;
  let v = Math.min(dmg, p.hp);
  if (s === "core" && p.hp <= dmg) v += 12;
  if (s !== "core" && p.hp <= dmg) {
    v += 3;
    const over = Math.floor((dmg - p.hp) / 2);
    if (over >= core.hp) v += 12;
  }
  return v;
}

function threatOf(t: Unit): number {
  return weapons(t).reduce((s, w) => s + w.w.dmg, 0);
}

function tideMargin(b: Battle, x: number, y: number, forecasts: number[][]): number {
  for (let k = 0; k < forecasts.length; k++) if (x >= forecasts[k]![y]!) return k;
  return forecasts.length + 2;
}

function exposure(b: Battle, u: Unit, x: number, y: number): number {
  let e = 0;
  for (const o of b.units) {
    if (o.state !== "active" || o.side === u.side) continue;
    if (o.side === "enemy" && intentOf(b, o) !== u) continue;
    const mp = o.side === "enemy" ? stride(b, o) : moveRange(b, o);
    for (const { w } of weapons(o)) {
      const d = cheb(o.x, o.y, x, y);
      if (d > w.max + mp) continue;
      const cover = w.melee ? 0 : coverOf(b, o.x, o.y, x, y);
      const chance = Math.max(10, w.acc - cover * 20);
      e += (chance / 100) * w.dmg;
    }
  }
  return e;
}

export type AllyPolicy = "assault" | "dismantle" | "cautious" | "greedy" | "tactician" | "evasive" | "horn";
export const ALLY_POLICIES: AllyPolicy[] = ["assault", "dismantle", "cautious", "greedy", "tactician", "evasive", "horn"];

type Profile = {
  loot: number;
  margin: number;
  exposure: number;
  pref: SlotPref;
  approach: number;
  rescue: boolean;
  overwatch: boolean;
  dropForPeople: boolean;
};

const prefCore: SlotPref = () => ["core"];
const prefDismantle: SlotPref = (_a, t) => {
  const out: Slot[] = [];
  if (t.ai === "beast") return ["core"];
  if (intact(t, "back") && part(t.parts.back!.def).tideCall) out.push("back");
  const shield = shieldArm(t);
  if (shield) out.push(shield);
  if (intact(t, "armL") && part(t.parts.armL!.def).weapon?.melee) out.push("armL");
  if (intact(t, "legs")) out.push("legs");
  out.push("armR", "core");
  return out.slice(0, 2);
};
const prefAll: SlotPref = () => ["core", "legs", "armL", "armR", "back"];

const PROFILES: Record<AllyPolicy, Profile> = {
  assault: { loot: 0.2, margin: 1, exposure: 0.2, pref: prefCore, approach: 1.2, rescue: false, overwatch: false, dropForPeople: false },
  dismantle: { loot: 1, margin: 2, exposure: 0.6, pref: prefDismantle, approach: 0.6, rescue: true, overwatch: false, dropForPeople: true },
  cautious: { loot: 0.4, margin: 4, exposure: 1.4, pref: prefCore, approach: 0.1, rescue: true, overwatch: true, dropForPeople: true },
  greedy: { loot: 2.2, margin: 1, exposure: 0.4, pref: prefCore, approach: 0.5, rescue: true, overwatch: false, dropForPeople: false },
  tactician: { loot: 1, margin: 2, exposure: 0.9, pref: prefAll, approach: 0.6, rescue: true, overwatch: true, dropForPeople: true },
  evasive: { loot: 1, margin: 2, exposure: 0.9, pref: prefAll, approach: 0.6, rescue: true, overwatch: true, dropForPeople: true },
  horn: { loot: 1, margin: 2, exposure: 0.9, pref: prefAll, approach: 0.6, rescue: true, overwatch: true, dropForPeople: true },
};

const HORN_SETUP: Partial<Record<AllyPolicy, number>> = { horn: 40, tactician: 12, dismantle: 12 };

function hornWindow(b: Battle, policy: AllyPolicy): Unit | undefined {
  return b.units.find(
    (e) =>
      e.ai === "boss" &&
      e.state === "active" &&
      !e.frenzy &&
      intact(e, "back") &&
      (policy === "horn" || e.raised === b.turn || nextRing(b, e) === b.turn),
  );
}

function evade(b: Battle, u: Unit, forecasts: number[][]): Command | null {
  const aimers = aimedAt(b, u);
  if (!aimers.length) return null;
  if (onExtract(b, u) && b.units.some((o) => o !== u && o.side === u.side && o.state === "active" && !o.foot))
    return { t: "extract", unit: u.id };
  if (u.moved) return null;
  const reach = reachable(b, u);
  let best: { x: number; y: number; s: number } | null = null;
  for (const k of reach.keys()) {
    const x = k % b.w;
    const y = Math.floor(k / b.w);
    const tm = tideMargin(b, x, y, forecasts);
    if (tm <= 1) continue;
    const gap = Math.min(...aimers.map((e) => cheb(e.x, e.y, x, y) - threatReach(b, e)));
    const safe = gap > 0;
    const out = !!b.extract[k];
    if (!safe && !out) continue;
    const s = (safe ? 100 : 50) - exitDist(b, x, y) * 0.5 + Math.min(gap, 3);
    if (!best || s > best.s) best = { x, y, s };
  }
  if (!best || (best.x === u.x && best.y === u.y)) return null;
  return { t: "move", unit: u.id, x: best.x, y: best.y };
}

function allyAttackValue(b: Battle, policy: AllyPolicy) {
  return (_a: Unit, t: Unit, s: Slot, chance: number, dmg: number) => {
    let v = killValue(t, s, dmg);
    if (t.ai === "chief") v += 6;
    if (t.ai === "porter") v += 4 + (t.cargo.length ? 6 : 0);
    if (t.ai === "sniper") v += 2;
    if (policy === "horn" && s === "back" && part(t.parts.back!.def).tideCall) v += 60;
    if (t.frenzy && s === "legs" && policy !== "assault" && policy !== "greedy") v += 16;
    if (policy === "tactician" || policy === "dismantle" || policy === "horn") {
      if (s === "back" && part(t.parts.back!.def).tideCall) v += gateClosed(b) ? 24 : 14;
      if (s === shieldArm(t)) v += 3;
      if ((s === "armL" || s === "armR") && t.parts[s]!.hp <= dmg) v += part(t.parts[s]!.def).weapon?.dmg ?? 0;
      if (s === "legs" && t.parts.legs!.hp <= dmg) v += 3;
      if ((policy === "tactician" || policy === "horn") && s !== "core" && t.parts[s]!.hp <= dmg) v -= part(t.parts[s]!.def).value * 0.4;
    }
    return (chance / 100) * v + (policy === "assault" ? 0 : threatOf(t) * 0.05);
  };
}

function choosePickup(b: Battle, u: Unit, items: Cargo[], loot: number): number[] {
  const room = capacity(b, u) - load(u);
  const order = items
    .map((c, i) => ({ i, v: cargoValue(c) / Math.max(1, cargoWeight(c)), w: cargoWeight(c), c }))
    .sort((a, z) => z.v - a.v);
  const out: number[] = [];
  let used = 0;
  for (const o of order) {
    if (loot < 0.5 && o.c.kind === "part" && o.v < 1.5) continue;
    if (used + o.w <= room) {
      out.push(o.i);
      used += o.w;
    }
  }
  return out;
}

const exitFields = new WeakMap<Battle, { rev: number; shell: Float64Array; foot: Float64Array; open: Float64Array }>();
const GATE_COST = 4;

function fields(b: Battle) {
  let e = exitFields.get(b);
  const rev = (b.rev ?? 0) * 1000 + b.tide.lastWall;
  if (!e || e.rev !== rev) {
    e = { rev, shell: exitField(b, false, true), foot: exitField(b, true, true), open: exitField(b, false, false) };
    exitFields.set(b, e);
  }
  return e;
}

export function exitDist(b: Battle, x: number, y: number, foot = false): number {
  const e = fields(b);
  return (foot ? e.foot : e.shell)[idx(b, x, y)]!;
}

function openPathDist(b: Battle, x: number, y: number): number {
  return fields(b).open[idx(b, x, y)]!;
}

function exitField(b: Battle, foot: boolean, throughGate: boolean): Float64Array {
  const dist = new Float64Array(b.w * b.h).fill(999);
  const passable = (i: number) => !IMPASSABLE[b.terrain[i]!] || (throughGate && b.terrain[i] === "gate");
  const open: number[] = [];
  b.extract.forEach((v, i) => {
    if (v && passable(i)) {
      dist[i] = 0;
      open.push(i);
    }
  });
  while (open.length) {
    open.sort((a, c) => dist[a]! - dist[c]!);
    const cur = open.shift()!;
    const cx = cur % b.w;
    const cy = Math.floor(cur / b.w);
    const ch = b.height[cur]!;
    const enter = COST[b.terrain[cur]!] + (!foot && b.terrain[cur] === "gate" ? GATE_COST : 0);
    for (const [dx, dy] of DIRS4) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inside(b, nx, ny)) continue;
      const ni = idx(b, nx, ny);
      if (!passable(ni)) continue;
      const dh = ch - b.height[ni]!;
      if (Math.abs(dh) > 1) continue;
      const nd = dist[cur]! + enter + (dh > 0 ? 1 : 0);
      if (nd < dist[ni]!) {
        dist[ni] = nd;
        open.push(ni);
      }
    }
  }
  return dist;
}

function stepToward(b: Battle, u: Unit, goal: (x: number, y: number) => number, avoid: (x: number, y: number) => number): Command | null {
  const reach = reachable(b, u);
  let best: Tile | null = null;
  let bs = -Infinity;
  for (const k of reach.keys()) {
    const x = k % b.w;
    const y = Math.floor(k / b.w);
    const s = -goal(x, y) - avoid(x, y);
    if (s > bs) {
      bs = s;
      best = { x, y };
    }
  }
  if (!best || (best.x === u.x && best.y === u.y)) return null;
  return { t: "move", unit: u.id, x: best.x, y: best.y };
}

export function planAlly(b: Battle, u: Unit, policy: AllyPolicy): Command | null {
  if (u.state !== "active" || u.ap < 1) return null;
  const pr = PROFILES[policy];
  const forecasts = [1, 2, 3, 4, 5, 6].map((k) => tideForecast(b, k));
  if (u.foot) {
    if (onExtract(b, u)) return { t: "extract", unit: u.id };
    return stepToward(
      b,
      u,
      (x, y) => exitDist(b, x, y, true) * 10,
      (x, y) => (x >= forecasts[0]![y]! ? 500 : 0),
    );
  }
  if (policy === "evasive") {
    const ev = evade(b, u, forecasts);
    if (ev) return ev;
  }
  if (pr.rescue || policy === "assault") {
    const foot = b.units.find((o) => o.foot && o.state === "active" && o.side === u.side && Math.abs(o.x - u.x) + Math.abs(o.y - u.y) <= 1);
    if (foot) {
      const room = capacity(b, u) - load(u);
      if (room < 2) {
        const di = u.cargo.findIndex((c) => c.kind === "part" || c.kind === "supply");
        if (di >= 0) return { t: "drop", unit: u.id, index: di };
      } else return { t: "carry", unit: u.id, target: foot.id };
    }
  }
  const lowCore = (u.parts.core?.hp ?? 0) <= part(u.parts.core!.def).armor * (u.pilotId && b.pilots[u.pilotId]?.avatar ? 0.5 : 0.35);
  if (policy === "horn" && !lowCore) {
    const hc = hornCommand(b, u, forecasts);
    if (hc) return hc;
  }
  const mp = moveRange(b, u);
  const turnsOut = Math.ceil(exitDist(b, u.x, u.y) / Math.max(1, mp));
  const margin = tideMargin(b, u.x, u.y, forecasts) - turnsOut;
  const enemies = active(b, "enemy");
  const hasPeople = u.cargo.some((c) => c.kind === "pilot" || c.kind === "person" || c.kind === "relic");
  const full = load(u) >= capacity(b, u) - 1;
  const retreat =
    lowCore ||
    margin <= pr.margin ||
    (hasPeople && policy !== "greedy") ||
    (full && pr.loot > 0.5) ||
    (enemies.length === 0 && !b.pickups.length);

  if (onExtract(b, u) && (retreat || enemies.length === 0)) {
    const pick = b.pickups.find((p) => adjacentOrSame(u.x, u.y, p.x, p.y));
    if (pick && u.ap >= 2) {
      const take = choosePickup(b, u, pick.items, pr.loot);
      if (take.length) return { t: "pickup", unit: u.id, pickup: pick.id, take };
    }
    return { t: "extract", unit: u.id };
  }

  if (pr.rescue) {
    for (const p of b.pickups) {
      const people = p.items.map((c, i) => ({ c, i })).filter((o) => o.c.kind === "pilot" || o.c.kind === "person");
      if (!people.length) continue;
      if (adjacentOrSame(u.x, u.y, p.x, p.y)) {
        const room = capacity(b, u) - load(u);
        if (room < 2 && pr.dropForPeople) {
          const di = u.cargo.findIndex((c) => c.kind === "part" || c.kind === "supply");
          if (di >= 0) return { t: "drop", unit: u.id, index: di };
        }
        if (room >= 2) return { t: "pickup", unit: u.id, pickup: p.id, take: [people[0]!.i] };
      }
    }
  }

  const attack = bestAttack(b, u, pr.pref, allyAttackValue(b, policy));
  if (attack && attack.cmd.t === "attack" && attack.cmd.slot === "back" && HORN_SETUP[policy]) {
    const t = b.units.find((x) => x.id === (attack.cmd as { target: string }).target);
    if (t?.ai === "boss" && tideMargin(b, u.x, u.y, forecasts) > 1) return attack.cmd;
  }
  const brk = gateClosed(b) && openPathDist(b, u.x, u.y) > exitDist(b, u.x, u.y) + 6 ? bestBreak(b, u) : null;
  if (brk && (retreat || !attack || attack.ev < 1.2)) return brk;
  if (!retreat && attack && attack.ev > 1.2 && !(margin <= pr.margin + 1 && u.ap === 2)) return attack.cmd;

  const pickNear = b.pickups.find((p) => adjacentOrSame(u.x, u.y, p.x, p.y));
  if (pickNear && (pr.loot >= 0.4 || pickNear.items.some((c) => c.kind !== "part"))) {
    const take = choosePickup(b, u, pickNear.items, pr.loot);
    if (take.length && (margin > 0 || take.some((i) => pickNear.items[i]!.kind === "pilot" || pickNear.items[i]!.kind === "person")))
      return { t: "pickup", unit: u.id, pickup: pickNear.id, take };
  }

  if ((u.ap >= 1 && !retreat) || (u.ap >= 1 && retreat)) {
    const reach = reachable(b, u);
    const horn = hornWindow(b, policy);
    let best: { x: number; y: number; s: number } | null = null;
    for (const k of reach.keys()) {
      const x = k % b.w;
      const y = Math.floor(k / b.w);
      const tm = tideMargin(b, x, y, forecasts);
      let s = 0;
      if (tm === 0) s -= 500;
      else if (tm === 1) s -= 40;
      if (retreat) {
        s -= exitDist(b, x, y) * 6;
        if (b.extract[k]) s += 30;
      } else {
        const room = capacity(b, u) - load(u);
        for (const f of b.units) if (f.foot && f.state === "active" && f.side === u.side && room >= 2) s += 30 / (manh(x, y, f.x, f.y) + 1);
        for (const p of b.pickups) {
          const d = manh(x, y, p.x, p.y);
          const val = p.items.reduce((a, c) => a + (cargoWeight(c) <= room ? cargoValue(c) : 0), 0);
          const people = p.items.some((c) => c.kind === "pilot" || c.kind === "person");
          const w = people && pr.rescue ? 3 : pr.loot;
          if (d <= 1) s += val * 0.5 * w;
          else s += (val * 0.5 * w) / (d + 1);
        }
        if (enemies.length) {
          const nearest = Math.min(...enemies.map((e) => cheb(x, y, e.x, e.y)));
          const ideal = Math.max(...weapons(u).map((w) => Math.min(w.w.max, w.w.falloffFrom + 1)), 1);
          s -= Math.abs(nearest - ideal) * pr.approach * 2;
          s -= exposure(b, u, x, y) * pr.exposure;
          const near = enemies.reduce((a, e) => (cheb(x, y, e.x, e.y) < cheb(x, y, a.x, a.y) ? e : a), enemies[0]!);
          s += coverOf(b, near.x, near.y, x, y) * 4;
          if (u.ap >= 2) {
            const atk = withPos(u, x, y, () => bestAttack(b, u, pr.pref, allyAttackValue(b, policy)));
            if (atk) s += atk.ev * 3;
          }
          const setup = HORN_SETUP[policy];
          if (setup && horn) {
            const d = cheb(x, y, horn.x, horn.y);
            if (weapons(u).some((w) => !w.w.pull && d >= w.w.min && d <= w.w.max)) s += setup;
            else s -= Math.min(6, d) * setup * 0.05;
          }
        } else {
          s -= exitDist(b, x, y) * 2;
        }
        s -= Math.max(0, x - (forecasts[2]![y]! - 2)) * 6;
      }
      if (!best || s > best.s) best = { x, y, s };
    }
    if (best && (best.x !== u.x || best.y !== u.y)) return { t: "move", unit: u.id, x: best.x, y: best.y };
  }
  if (attack && attack.ev > 0.3) return attack.cmd;
  if (pr.overwatch && enemies.length && weapons(u).some((w) => !w.w.heavy && !w.w.pull)) return { t: "overwatch", unit: u.id };
  return null;
}

function hornCommand(b: Battle, u: Unit, forecasts: number[][]): Command | null {
  const boss = b.units.find((e) => e.ai === "boss" && e.state === "active" && !e.frenzy && intact(e, "back"));
  if (!boss) return null;
  if (tideMargin(b, u.x, u.y, forecasts) <= 1) return null;
  const ws = weapons(u).filter((w) => !w.w.pull);
  if (!ws.length) return null;
  if (boss.raised === b.turn) {
    const shot = bestAttack(b, u, () => ["back"], allyAttackValue(b, "horn"), boss);
    if (shot) return shot.cmd;
  }
  const knock = bestBreak(b, u);
  if (knock && b.turn - b.tide.lastCall >= PROVOKED_EVERY && b.gateHit !== b.turn && boss.raised !== b.turn) return knock;
  if (u.moved) return null;
  const inRange = (x: number, y: number) => {
    const d = cheb(x, y, boss.x, boss.y);
    return ws.some((w) => d >= Math.max(2, w.w.min) && d <= w.w.max) && withPos(u, x, y, () => lineOfSight(b, x, y, boss.x, boss.y));
  };
  const reach = reachable(b, u);
  let best: { x: number; y: number; s: number } | null = null;
  for (const k of reach.keys()) {
    const x = k % b.w;
    const y = Math.floor(k / b.w);
    const tm = tideMargin(b, x, y, forecasts);
    if (tm <= 2) continue;
    const s = (inRange(x, y) ? 50 : -cheb(x, y, boss.x, boss.y) * 3) - exposure(b, u, x, y) * 2 + coverOf(b, boss.x, boss.y, x, y) * 4;
    if (!best || s > best.s) best = { x, y, s };
  }
  if (!best || (best.x === u.x && best.y === u.y)) return null;
  return { t: "move", unit: u.id, x: best.x, y: best.y };
}

function bestBreak(b: Battle, u: Unit): Command | null {
  let best: { v: number; cmd: Command } | null = null;
  for (const { slot, w } of weapons(u))
    for (const g of gateTargets(b, u, slot)) {
      const hp = Math.max(1, b.pillarHp[idx(b, g.x, g.y)]!);
      const v = (Math.min(w.dmg, hp) / hp) * 10 + (w.dmg >= hp ? 5 : 0) - Math.abs(g.y - u.y) * 0.5;
      if (!best || v > best.v) best = { v, cmd: { t: "breakGate", unit: u.id, weapon: slot, x: g.x, y: g.y } };
    }
  return best?.cmd ?? null;
}

const heeds = (b: Battle, policy: AllyPolicy): AllyPolicy => (leavingEnds(b) && pursuers(b).boss ? "horn" : policy);

export function runAllyTurn(b: Battle, policy: AllyPolicy) {
  let guard = 0;
  for (const u of b.units) {
    if (u.side !== "ally") continue;
    while (u.state === "active" && u.ap > 0 && guard++ < 50) {
      const c = planAlly(b, u, heeds(b, policy));
      if (!c) break;
      const err = apply(b, c);
      if (err) break;
      if (b.phase !== "ally") return;
    }
  }
  if (b.phase === "ally") apply(b, { t: "endTurn" });
}

function enemyPref(b: Battle): SlotPref {
  return (a, t) => {
    if (a.ai === "raider" && t.cargo.length && intact(t, "legs")) return ["legs", "core"];
    if (a.ai === "boss" && intact(t, "legs") && b.turn % 2 === 0) return ["legs", "core"];
    return ["core"];
  };
}

function enemyAttackValue(_a: Unit, t: Unit, s: Slot, chance: number, dmg: number) {
  let v = killValue(t, s, dmg);
  if (t.cargo.length) v += 1.5;
  return (chance / 100) * v;
}

function ring(b: Battle, u: Unit) {
  if (u.raised === b.turn + 1) return;
  u.raised = b.turn + 1;
  u.rings = (u.rings ?? 0) + 1;
}

function bossAbilities(b: Battle, u: Unit): boolean {
  const allies = active(b, "ally");
  if (!allies.length || u.frenzy) return false;
  if (b.ringLimit !== undefined && (u.rings ?? 0) >= b.ringLimit) return false;
  let rang = false;
  if (intact(u, "back") && part(u.parts.back!.def).tideCall && b.turn - b.tide.lastCall >= (provoked(b, u) ? PROVOKED_EVERY : RING_EVERY)) {
    const rows = [...new Set(allies.flatMap((a) => [a.y - 1, a.y, a.y + 1]))].filter((r) => r >= 0 && r < b.h);
    rows.sort((r1, r2) => Math.min(...allies.map((a) => Math.abs(a.y - r1))) - Math.min(...allies.map((a) => Math.abs(a.y - r2))));
    const chosen = rows.slice(0, 4).sort((a, z) => a - z);
    b.tide.pending = { rows: chosen, amount: 2, turn: b.turn };
    b.tide.lastCall = b.turn;
    emit(b, { t: "call", rows: chosen });
    b.log.push({
      turn: b.turn,
      text: "白蛇が角を鳴らし、潮を招いた。印の列は次の番の終わりに2列進む。角が胴から持ち上がった。次の番だけ撃てる。",
      tone: "warn",
    });
    ring(b, u);
    rang = true;
  }
  if ((b.gate ?? []).length) {
    if (b.turn - Math.max(0, b.tide.lastWall) < 4 || !intact(u, "back")) return rang;
    const cells = mendGate(b);
    if (cells.length) {
      b.tide.lastWall = b.turn;
      emit(b, { t: "wall", cells });
      b.log.push({ turn: b.turn, text: "白蛇が角を鳴らした。崩れた塩の門が、また白く立ち上がった。", tone: "warn" });
      ring(b, u);
      rang = true;
    }
    return rang;
  }
  if (b.turn - b.tide.lastWall >= 4) {
    const target = allies.reduce((a, c) => (cheb(u.x, u.y, c.x, c.y) < cheb(u.x, u.y, a.x, a.y) ? c : a), allies[0]!);
    const cells: Tile[] = [];
    const dx = Math.sign(target.x - u.x);
    for (const dy of [-1, 0, 1]) {
      const x = u.x + dx * 2;
      const y = u.y + dy;
      if (
        inside(b, x, y) &&
        terrainAt(b, x, y) !== "rock" &&
        !unitAt(b, x, y) &&
        !b.pickups.some((p) => p.x === x && p.y === y) &&
        !b.extract[idx(b, x, y)]
      )
        cells.push({ x, y });
    }
    if (cells.length) {
      for (const c of cells) {
        setTerrain(b, idx(b, c.x, c.y), "pillar");
        b.pillarHp[idx(b, c.x, c.y)] = 6;
      }
      b.tide.lastWall = b.turn;
      emit(b, { t: "wall", cells });
      b.log.push({ turn: b.turn, text: "白蛇が塩の柱を立てた。", tone: "warn" });
    }
  }
  return rang;
}

function edgeDistance(b: Battle, x: number, y: number) {
  return Math.min(y, b.h - 1 - y, x);
}

export function lootValue(b: Battle, u: Unit, p: { x: number; y: number; items: Cargo[] }): number {
  const room = capacity(b, u) - load(u);
  const v = p.items.reduce((a, c) => a + (c.kind !== "person" && c.kind !== "pilot" && cargoWeight(c) <= room ? cargoValue(c) : 0), 0);
  return v <= 0 ? 0 : v - manh(u.x, u.y, p.x, p.y) * 0.6;
}

export function chooseLoot(b: Battle, u: Unit): string | undefined {
  if (u.ai !== "porter" || u.routed || u.cargo.length) return undefined;
  const wanted = u.want ? b.pickups.find((p) => p.key === u.want && lootValue(b, u, { ...p, x: u.x, y: u.y }) > 0) : undefined;
  if (wanted) return wanted.id;
  let best: { id: string; v: number } | undefined;
  for (const p of b.pickups) {
    const v = lootValue(b, u, p);
    if (v > 0 && (!best || v > best.v)) best = { id: p.id, v };
  }
  return best?.id;
}

function flee(b: Battle, u: Unit, forecasts: number[][]): Command | null {
  if (edgeDistance(b, u.x, u.y) === 0) return { t: "extract", unit: u.id };
  return stepToward(
    b,
    u,
    (x, y) => edgeDistance(b, x, y) * 10,
    (x, y) => (x >= forecasts[0]![y]! ? 500 : 0),
  );
}

function crawl(b: Battle, u: Unit) {
  const t = aimOf(b, u);
  if (!t) return;
  const step = stepToward(
    b,
    u,
    (x, y) => cheb(x, y, t.x, t.y),
    () => 0,
  );
  if (step) apply(b, step);
}

export function planEnemy(b: Battle, u: Unit) {
  if (reels(b, u)) return;
  if (u.ai === "boss" && bossAbilities(b, u) && (b.gate ?? []).length) {
    if (provoked(b, u)) crawl(b, u);
    return;
  }
  if (silent(b, u) && weapons(u).length) {
    if (u.ai !== "guard") return;
    const f = tideForecast(b, 2);
    if (u.x < f[u.y]!) return;
  }
  const lost = u.aim !== undefined && !aimOf(b, u);
  const unaimed = !aimOf(b, u);
  if (unaimed) {
    u.aim = chooseAim(b, u);
    const t = aimOf(b, u);
    if (lost && t) b.log.push({ turn: b.turn, text: `${u.name}は狙いを${t.name}へ移した。`, tone: "warn" });
  }
  let guard = 0;
  let struck = false;
  while (u.state === "active" && u.ap > 0 && b.phase !== "ended" && guard++ < 6) {
    const cmd = chooseEnemyCommand(b, u);
    if (!cmd) break;
    if (cmd.t === "extract") {
      u.state = "out";
      const took = u.cargo.map((c) => cargoLabel(c, b.pilots)).join("、");
      b.log.push({ turn: b.turn, text: took ? `${u.name}が${took}を抱えて逃げ去った。` : `${u.name}が戦場から逃げ去った。`, tone: "warn" });
      emit(b, { t: "extract", unit: u.id });
      break;
    }
    const before = u.ap;
    const err = apply(b, cmd);
    if (err || u.ap === before) break;
    if (cmd.t === "attack") struck = true;
  }
  if (!struck && u.ai === "beast" && u.state === "active" && u.ap === 0 && b.phase !== "ended") {
    const t = aimOf(b, u);
    if (t) {
      u.ap = 1;
      const bite = bestAttack(b, u, enemyPref(b), enemyAttackValue, t);
      if (bite) apply(b, bite.cmd);
      u.ap = 0;
    }
  }
}

export const LOOT_LINGER = 6;

function spent(b: Battle, u: Unit): boolean {
  return b.turn >= LOOT_LINGER || !weapons(u).length || (u.parts.core?.hp ?? 0) * 2 <= part(u.parts.core!.def).armor;
}

function shotWithin(b: Battle, u: Unit): boolean {
  const target = aimOf(b, u);
  if (!target) return false;
  const shot = () => !!bestAttack(b, u, enemyPref(b), enemyAttackValue, target);
  if (shot()) return true;
  if (u.ap < 2) return false;
  const front = tideForecast(b, 1);
  for (const k of reachable(b, u).keys()) {
    const x = k % b.w;
    const y = Math.floor(k / b.w);
    if (x < front[y]! && withPos(u, x, y, shot)) return true;
  }
  return false;
}

function chooseEnemyCommand(b: Battle, u: Unit): Command | null {
  const allies = active(b, "ally");
  const forecasts = [1, 2, 3].map((k) => tideForecast(b, k));
  const immune = u.ai === "keeper" || u.ai === "boss";
  const shoots = u.ai === "raider" && !u.routed && shotWithin(b, u);
  const fleeing = u.routed || (u.ai === "porter" && load(u) >= 1) || (u.ai === "raider" && load(u) >= 3 && !shoots && spent(b, u));
  if (fleeing) return flee(b, u, forecasts);
  if (u.ai === "porter") {
    const pk = b.pickups.find((p) => p.id === u.loot) ?? b.pickups.find((p) => p.id === chooseLoot(b, u));
    if (!pk) return flee(b, u, forecasts);
    u.loot = pk.id;
    if (adjacentOrSame(u.x, u.y, pk.x, pk.y)) {
      const room = capacity(b, u) - load(u);
      const take: number[] = [];
      let used = 0;
      pk.items.forEach((c, i) => {
        if (c.kind === "person" || c.kind === "pilot") return;
        if (used + cargoWeight(c) <= room) {
          take.push(i);
          used += cargoWeight(c);
        }
      });
      if (take.length) return { t: "pickup", unit: u.id, pickup: pk.id, take };
      return flee(b, u, forecasts);
    }
    return stepToward(
      b,
      u,
      (x, y) => manh(x, y, pk.x, pk.y) * 10,
      (x, y) => (x >= forecasts[0]![y]! ? 500 : x >= forecasts[1]![y]! ? 40 : 0),
    );
  }
  if (u.ai === "raider" && u.ap >= 1 && !shoots) {
    const pk = b.pickups.find(
      (p) => adjacentOrSame(u.x, u.y, p.x, p.y) && p.items.some((c) => c.kind === "part" || c.kind === "relic" || c.kind === "supply"),
    );
    if (pk) {
      const take = choosePickup(
        b,
        u,
        pk.items.filter((c) => c.kind !== "pilot" && c.kind !== "person"),
        1,
      ).map((i) => pk.items.indexOf(pk.items.filter((c) => c.kind !== "pilot" && c.kind !== "person")[i]!));
      if (take.length) return { t: "pickup", unit: u.id, pickup: pk.id, take };
    }
  }
  const target = aimOf(b, u);
  const now = target ? bestAttack(b, u, enemyPref(b), enemyAttackValue, target) : null;
  const still = (u.ai === "guard" || u.ai === "sniper") && stride(b, u) === 0;
  if (now && (u.moved || still || now.ev > 2.5)) return now.cmd;
  if (u.ap < 1) return null;
  if (still && u.x < forecasts[1]![u.y]!) return null;
  const reach = reachable(b, u);
  let best: { x: number; y: number; s: number } | null = null;
  const approach = u.ai === "beast" ? 3 : u.ai === "keeper" ? 2 : u.ai === "boss" ? 1.2 : u.ai === "guard" ? 0 : 0.8;
  for (const k of reach.keys()) {
    const x = k % b.w;
    const y = Math.floor(k / b.w);
    let s = 0;
    if (u.home && cheb(x, y, u.home.x, u.home.y) > CHIEF_ROAM && u.x < forecasts[1]![u.y]!) continue;
    if (!immune) {
      if (x >= forecasts[0]![y]!) s -= 500;
      else if (x >= forecasts[1]![y]!) s -= 60;
      else if (x >= forecasts[2]![y]!) s -= 10;
    }
    if (allies.length) {
      const goal = aimOf(b, u);
      const near = goal ?? allies.reduce((a, c) => (cheb(x, y, c.x, c.y) < cheb(x, y, a.x, a.y) ? c : a), allies[0]!);
      s -= cheb(x, y, near.x, near.y) * approach;
      if (u.ai !== "beast") s += coverOf(b, near.x, near.y, x, y) * 3;
      if (u.ai === "guard") s -= manh(x, y, u.x, u.y) * 3;
      if (u.ap >= 2 && target) {
        const atk = withPos(u, x, y, () => {
          const save = u.moved;
          u.moved = true;
          const r = bestAttack(b, u, enemyPref(b), enemyAttackValue, target);
          u.moved = save;
          return r;
        });
        if (atk) s += atk.ev * 4;
      }
      if (u.ai === "raider") {
        for (const p of b.pickups) {
          if (p.items.every((c) => c.kind === "pilot" || c.kind === "person")) continue;
          s += 6 / (manh(x, y, p.x, p.y) + 1);
        }
        for (const a of allies) if (a.cargo.length) s -= cheb(x, y, a.x, a.y) * 0.3;
      }
    }
    s += int(b.rng, 100) / 1000;
    if (!best || s > best.s) best = { x, y, s };
  }
  if (best && (best.x !== u.x || best.y !== u.y)) return { t: "move", unit: u.id, x: best.x, y: best.y };
  if (now) return now.cmd;
  return null;
}

export function anyBlocking(b: Battle, x: number, y: number) {
  return BLOCKS[terrainAt(b, x, y)];
}

export function onlyFootLeft(b: Battle): boolean {
  const allies = b.units.filter((u) => u.side === "ally" && u.state === "active");
  return allies.length > 0 && allies.every((u) => u.foot);
}

export function retreatOnFoot(b: Battle) {
  let g = 0;
  while (b.phase === "ally" && onlyFootLeft(b) && g++ < 60) runAllyTurn(b, "cautious");
}
