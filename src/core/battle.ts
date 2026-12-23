import { ENEMIES, part } from "../data/parts.ts";
import { RELICS } from "../data/relics.ts";
import { REACTION_PENALTY, REST_STRIDE, SIGHT_BASE, TRAIT_VALUE } from "../data/rules.ts";
import { BLOCKS, COST, COVER, DIRS4, IMPASSABLE, cheb, idx, inside, isStone, lineOfSight, terrainAt } from "./grid.ts";
import { next, roll, seedRng } from "./rng.ts";
import type {
  Battle,
  BattleEvent,
  Cargo,
  Difficulty,
  MissionDef,
  PartState,
  Pickup,
  Pilot,
  Slot,
  Terrain,
  Unit,
  WeaponDef,
} from "./types.ts";
import { AIM_PENALTY, SLOTS, SLOT_NAME } from "./types.ts";

const TERRAIN_CHAR: Record<string, Terrain> = {
  ".": "plain",
  ",": "scrub",
  ":": "rubble",
  "#": "rock",
  P: "pillar",
  "~": "water",
  "=": "deck",
  w: "deep",
  G: "gate",
};

export type Command =
  | { t: "move"; unit: string; x: number; y: number }
  | { t: "attack"; unit: string; weapon: Slot; target: string; slot: Slot }
  | { t: "pull"; unit: string; weapon: Slot; pickup: string }
  | { t: "pickup"; unit: string; pickup: string; take: number[]; leave?: number[] }
  | { t: "drop"; unit: string; index: number }
  | { t: "extract"; unit: string }
  | { t: "overwatch"; unit: string }
  | { t: "mend"; unit: string; target: string; slot: Slot }
  | { t: "carry"; unit: string; target: string }
  | { t: "breakGate"; unit: string; weapon: Slot; x: number; y: number }
  | { t: "endTurn" };

export const RELIC_NAME: Record<string, string> = Object.fromEntries(Object.entries(RELICS).map(([id, r]) => [id, r.name]));

export function cargoWeight(c: Cargo): number {
  switch (c.kind) {
    case "part":
      return part(c.def).weight;
    case "supply":
      return Math.ceil(c.amount / 3);
    case "relic":
      return RELICS[c.id]?.carry ?? 1;
    case "person":
    case "pilot":
      return 2;
  }
}

export function cargoLabel(c: Cargo, pilots?: Record<string, Pilot>): string {
  switch (c.kind) {
    case "part":
      return part(c.def).name;
    case "supply":
      return `${c.what === "provisions" ? "糧" : "資材"}×${c.amount}`;
    case "relic":
      return RELIC_NAME[c.id] ?? "遺物";
    case "person":
      return c.name;
    case "pilot":
      return pilots?.[c.pilotId]?.name ?? "乗り手";
  }
}

export const intact = (u: Unit, s: Slot) => {
  const p = u.parts[s];
  return p !== undefined && p.hp > 0;
};

export function load(u: Unit): number {
  return u.cargo.reduce((a, c) => a + cargoWeight(c), 0);
}

export function capacity(b: Battle, u: Unit): number {
  if (u.foot) return 0;
  let c = 0;
  for (const s of SLOTS) {
    const p = u.parts[s];
    if (p && p.hp > 0) c += part(p.def).carry ?? 0;
  }
  const pilot = u.pilotId ? b.pilots[u.pilotId] : undefined;
  if (pilot?.traits.includes("scavenger")) c += TRAIT_VALUE.scavenger;
  return c;
}

export function moveRange(b: Battle, u: Unit): number {
  if (u.foot) return 2;
  const legs = u.parts.legs;
  if (!legs || legs.hp <= 0) return 1;
  let mp = part(legs.def).mp ?? 3;
  const back = u.parts.back;
  if (back && back.hp > 0) mp += part(back.def).mp ?? 0;
  const pilot = u.pilotId ? b.pilots[u.pilotId] : undefined;
  if (pilot?.traits.includes("swift")) mp += TRAIT_VALUE.swift;
  if (u.side === "ally" && b.rested) mp += REST_STRIDE;
  if (u.frenzy) mp += FRENZY_STRIDE;
  if (laden(b, u)) mp -= 1;
  return Math.max(1, mp);
}

export function weapons(u: Unit): { slot: Slot; w: WeaponDef }[] {
  const out: { slot: Slot; w: WeaponDef }[] = [];
  for (const s of ["armR", "armL"] as Slot[]) {
    const p = u.parts[s];
    if (p && p.hp > 0) {
      const w = part(p.def).weapon;
      if (w) out.push({ slot: s, w });
    }
  }
  if (!out.length && u.side === "ally" && !u.foot && u.parts.core && u.parts.core.hp > 0) out.push({ slot: "core", w: RAM });
  return out;
}

export const SHIELD_CATCH = 0.35;

export const shieldArm = (u: Unit): Slot | undefined =>
  (["armL", "armR"] as Slot[]).find((s) => intact(u, s) && !!part(u.parts[s]!.def).shield);

export function tideSight(b: Battle): number {
  const seen = b.units
    .filter((u) => u.side === "ally" && u.state === "active" && !u.foot && intact(u, "back"))
    .map((u) => part(u.parts.back!.def).tideSight ?? 0);
  return SIGHT_BASE + Math.max(0, ...seen);
}

export const RAM: WeaponDef = { name: "体当たり", dmg: 2, min: 1, max: 1, acc: 70, falloffFrom: 1, falloff: 0, melee: true };

const walksInTide = (u: Unit) => u.ai === "keeper" || u.ai === "boss";

const RAIDERS = new Set(["raider", "guard", "chief", "porter", "sniper"]);
export const isRaider = (u: Unit) => u.side === "enemy" && RAIDERS.has(u.ai ?? "");

export const CHIEF_RANGE = 3;
export const CHIEF_AIM = 10;

export function chiefNear(b: Battle, a: Unit): Unit | undefined {
  if (!isRaider(a) || a.ai === "chief" || a.routed) return undefined;
  const flag = (c: Unit) => intact(c, "back") && !!part(c.parts.back!.def).rally;
  return b.units.find((c) => c.ai === "chief" && c.state === "active" && !c.routed && flag(c) && cheb(c.x, c.y, a.x, a.y) <= CHIEF_RANGE);
}

export function hornHidden(b: Battle, t: Unit, slot: Slot): boolean {
  return t.ai === "boss" && slot === "back" && !t.frenzy && t.raised !== b.turn;
}

export function unitAt(b: Battle, x: number, y: number): Unit | undefined {
  return b.units.find((u) => u.state === "active" && u.x === x && u.y === y);
}

export function heightAt(b: Battle, x: number, y: number) {
  return b.height[idx(b, x, y)]!;
}

export type Step = { cost: number; prev: number };
export type Reach = Map<number, Step> & { via?: Map<number, Step> };

export function reachable(b: Battle, u: Unit, mp = moveRange(b, u)): Reach {
  const start = idx(b, u.x, u.y);
  const best = new Map<number, Step>([[start, { cost: 0, prev: -1 }]]);
  const open = [start];
  while (open.length) {
    open.sort((a, c) => best.get(a)!.cost - best.get(c)!.cost);
    const cur = open.shift()!;
    const cx = cur % b.w;
    const cy = Math.floor(cur / b.w);
    const cc = best.get(cur)!.cost;
    for (const [dx, dy] of DIRS4) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inside(b, nx, ny)) continue;
      const t = terrainAt(b, nx, ny);
      if (IMPASSABLE[t] && !(t === "gate" && u.foot)) continue;
      if (!walksInTide(u) && isStone(b, nx, ny)) continue;
      const dh = heightAt(b, nx, ny) - heightAt(b, cx, cy);
      if (Math.abs(dh) > 1) continue;
      const other = unitAt(b, nx, ny);
      if (other && other.side !== u.side) continue;
      const full = cc + COST[t] + (dh > 0 ? 1 : 0);
      const nc = cur === start ? Math.min(full, Math.max(1, mp)) : full;
      if (nc > mp) continue;
      const ni = idx(b, nx, ny);
      const prev = best.get(ni);
      if (!prev || prev.cost > nc) {
        best.set(ni, { cost: nc, prev: cur });
        open.push(ni);
      }
    }
  }
  const ends: Reach = new Map();
  for (const [k, v] of best) {
    const o = unitAt(b, k % b.w, Math.floor(k / b.w));
    if (!o || o === u) ends.set(k, v);
  }
  ends.via = best;
  return ends;
}

export function pathTo(b: Battle, reach: Reach, x: number, y: number): { x: number; y: number }[] {
  const path: { x: number; y: number }[] = [];
  const via = reach.via ?? reach;
  let k = idx(b, x, y);
  while (k >= 0 && via.has(k)) {
    path.unshift({ x: k % b.w, y: Math.floor(k / b.w) });
    k = via.get(k)!.prev;
  }
  return path;
}

export type HitInfo = { chance: number; parts: { label: string; value: number }[]; inRange: boolean; los: boolean };

export function coverOf(b: Battle, ax: number, ay: number, tx: number, ty: number): number {
  const dx = Math.sign(ax - tx);
  const dy = Math.sign(ay - ty);
  let c = 0;
  const cand: [number, number][] = [];
  if (dx !== 0) cand.push([tx + dx, ty]);
  if (dy !== 0) cand.push([tx, ty + dy]);
  for (const [x, y] of cand) if (inside(b, x, y)) c = Math.max(c, COVER[terrainAt(b, x, y)]);
  return c;
}

export function weaponAt(u: Unit, slot: Slot): WeaponDef | undefined {
  return weapons(u).find((x) => x.slot === slot)?.w;
}

export function hitInfo(b: Battle, a: Unit, weaponSlot: Slot, t: Unit, slot: Slot): HitInfo {
  const w = weaponAt(a, weaponSlot);
  if (!w) return { chance: 0, parts: [], inRange: false, los: false };
  const d = cheb(a.x, a.y, t.x, t.y);
  const inRange = d >= w.min && d <= w.max;
  const los = w.melee ? d <= w.max : lineOfSight(b, a.x, a.y, t.x, t.y);
  const parts: { label: string; value: number }[] = [{ label: w.name, value: w.acc }];
  const pilot = a.pilotId ? b.pilots[a.pilotId] : undefined;
  if (pilot && pilot.aim) parts.push({ label: "照準", value: pilot.aim });
  if (
    a.side === "ally" &&
    b.units.some(
      (o) =>
        o !== a &&
        o.side === "ally" &&
        o.state === "active" &&
        o.pilotId &&
        b.pilots[o.pilotId]?.traits.includes("lead") &&
        cheb(o.x, o.y, a.x, a.y) <= TRAIT_VALUE.leadRange,
    )
  )
    parts.push({ label: "導き", value: TRAIT_VALUE.lead });
  if (a.side === "enemy") {
    const aim = ENEMIES[a.frameId ?? ""]?.aim ?? 0;
    if (aim) parts.push({ label: "練度", value: aim });
    const bonus = enemyAimBonus(b);
    if (bonus) parts.push({ label: "難度", value: bonus });
    if (chiefNear(b, a)) parts.push({ label: "頭の声", value: CHIEF_AIM });
  }
  if (d > w.falloffFrom && w.falloff) parts.push({ label: "距離", value: -w.falloff * (d - w.falloffFrom) });
  if (!w.melee) {
    let cover = coverOf(b, a.x, a.y, t.x, t.y);
    const ha = heightAt(b, a.x, a.y);
    const ht = heightAt(b, t.x, t.y);
    if (ha > ht) {
      cover = Math.max(0, cover - 1);
      parts.push({ label: "高所", value: 10 });
    }
    if (cover === 2) parts.push({ label: "全遮蔽", value: -40 });
    if (cover === 1) parts.push({ label: "半遮蔽", value: -20 });
    if (terrainAt(b, t.x, t.y) === "scrub") parts.push({ label: "茂み", value: -10 });
  }
  let pen = AIM_PENALTY[slot];
  if (pen && pilot?.traits.includes("marksman")) pen = Math.floor(pen / 2);
  if (pen) parts.push({ label: `${SLOT_NAME[slot]}を狙う`, value: -pen });
  if (t.ai === "beast" && slot !== "core") parts.push({ label: "獣", value: 0 });
  const raw = parts.reduce((s, p) => s + p.value, 0);
  return { chance: Math.max(5, Math.min(95, raw)), parts, inRange, los };
}

export function canAttack(b: Battle, a: Unit, weaponSlot: Slot, t: Unit): boolean {
  if (a.ap < 1 || t.state !== "active" || t.side === a.side || !t.parts.core) return false;
  const w = weaponAt(a, weaponSlot);
  if (!w) return false;
  if (w.heavy && (a.moved || reloading(b, a))) return false;
  const h = hitInfo(b, a, weaponSlot, t, "core");
  return h.inRange && h.los;
}

let enemyShots = 0;

export function reloading(b: Battle, a: Unit): boolean {
  return a.fired !== undefined && b.turn - a.fired < 2;
}

export const PULL_AT = 6;

export const laden = (b: Battle, u: Unit): boolean => !u.foot && load(u) * 2 > capacity(b, u);

export function salvageWeight(u: Unit): number {
  return u.cargo.reduce((s, c) => s + (c.kind === "part" || (c.kind === "relic" && c.id === "heart") ? cargoWeight(c) : 0), 0);
}

export function pulling(b: Battle, u: Unit): boolean {
  return u.side === "ally" && u.state === "active" && !u.foot && salvageWeight(u) >= PULL_AT;
}

export function pullRows(b: Battle): number[] {
  const rows = new Array(b.h).fill(0);
  for (const u of b.units) if (pulling(b, u)) for (const y of [u.y - 1, u.y, u.y + 1]) if (y >= 0 && y < b.h) rows[y] = 1;
  return rows;
}

export function breakNote(t: Unit, s: Slot, gate = false): string {
  const p = t.parts[s];
  if (!p) return "";
  const d = part(p.def);
  if (s === "core")
    return SLOTS.some((x) => x !== "core" && t.parts[x] && part(t.parts[x]!.def).salvageable)
      ? "壊せば倒れる。残る部位は拾える"
      : "壊せば倒れる";
  if (s === "legs") return d.salvageable ? "壊せば歩みが1に落ちる。脚は拾えない" : "壊せば歩みが1に落ちる";
  if (d.tideCall) return `壊せば潮は招かれず、${gate ? "塩の門が崩れ、" : ""}潮守は去る。白蛇は次の敵の番、よろけて動けない`;
  if (d.rally) return `壊せば頭の声が届かず、近くの野盗の狙い+${CHIEF_AIM}が消える`;
  if (d.shield) return "壊せば盾で受けられなくなる";
  const loss = [
    d.weapon ? `${d.weapon.name}が使えなくなる` : "",
    d.mp ? `歩みが${d.mp}落ちる` : "",
    d.carry ? `積める量が${d.carry}減る` : "",
    d.tideSight ? `潮の予告が${d.tideSight}番ぶん縮む` : "",
  ].filter(Boolean);
  return loss.length ? `壊せば${loss.join("、")}` : "";
}

export function targetableSlots(b: Battle, t: Unit): Slot[] {
  const open = SLOTS.filter((s) => intact(t, s) && !hornHidden(b, t, s));
  const calls = (s: Slot) => Number(!!part(t.parts[s]!.def).tideCall);
  return open.sort((x, y) => calls(y) - calls(x));
}

function log(b: Battle, text: string, tone?: "hit" | "miss" | "warn" | "info" | "stone") {
  b.log.push({ turn: b.turn, text, tone });
  if (b.log.length > 200) b.log.splice(0, b.log.length - 200);
}

export type TidePlan = { shift: number; sooner: number; surge: number; lag: number; first: number; cause: string };

const SURGE_TURNS = 8;

export function tidePlan(m: MissionDef, cols: number): TidePlan {
  const J = m.tide.rowJitter;
  const haste = m.tide.haste ?? 0;
  const lag = m.tide.lag ?? 0;
  const placed = [...m.enemies, ...m.pickups, ...m.allyStart];
  const clear = (shift: number, delay: number) =>
    placed.every((p) => {
      const acc = Math.max(0, 3 - Math.max(1, delay - haste)) / m.tide.every;
      return p.x < m.tide.start - shift - Math.floor(acc + J[p.y % J.length]!);
    });
  let shift = 0;
  while (shift < cols && clear(shift + 1, m.tide.delay)) shift++;
  let delay = m.tide.delay;
  const floor = Math.max(1 + haste, m.tide.delay - (cols - shift) * m.tide.every);
  while (delay > floor && clear(shift, delay - 1)) delay--;
  const sooner = m.tide.delay - delay;
  const rest = Math.max(0, cols - shift - sooner / m.tide.every);
  const surge = rest / SURGE_TURNS;
  const first = (surge > 0 ? Math.min(delay, SURGE_FROM) : delay) + lag;
  return { shift, sooner, surge, lag, first, cause: m.tide.cause ?? "" };
}

export function pressTide(b: Battle, plan: TidePlan) {
  if (plan.shift > 0) {
    b.tide.start -= plan.shift;
    b.tide.front = b.tide.front.map((f) => f - plan.shift);
  }
  if (plan.sooner > 0) b.tide.delay -= plan.sooner;
  if (plan.surge > 0) b.tide.surge = plan.surge;
  const note = tidePlanNote(plan);
  if (note) log(b, note, "warn");
}

export function tidePlanNote(plan: TidePlan): string | null {
  const why = [
    plan.sooner ? `母脚に近いぶん${plan.sooner}番早まり` : "",
    plan.lag ? `${plan.cause}ぶん${Math.abs(plan.lag)}番${plan.lag > 0 ? "遅れて" : "早まり"}` : "",
  ].filter(Boolean);
  const near = [
    plan.shift ? `${plan.shift}升近くから始まる` : "",
    plan.surge
      ? `第${surgeFrom(plan.lag)}番から速く寄せ、${SURGE_TURNS}番で${Math.max(1, Math.round(plan.surge * SURGE_TURNS))}升多く進む`
      : "",
  ].filter(Boolean);
  const out = [
    near.length || plan.sooner ? "母脚の背後まで潮が来ている" : "",
    near.length ? `この戦場の潮は${near.join("。")}` : "",
    why.length ? `潮の動き出しは${why.join("、")}、第${plan.first}番の終わりになる` : "",
  ].filter(Boolean);
  return out.length ? `${out.join("。")}。` : null;
}

export const GATE_HP = 6;

export function setTerrain(b: Battle, i: number, t: Terrain) {
  b.terrain[i] = t;
  b.rev = (b.rev ?? 0) + 1;
}

export function gateTargets(b: Battle, u: Unit, weaponSlot: Slot): { x: number; y: number }[] {
  const w = weaponAt(u, weaponSlot);
  if (!w || u.ap < 1 || u.foot || (w.heavy && (u.moved || reloading(b, u))) || w.pull) return [];
  const out: { x: number; y: number }[] = [];
  for (const i of b.gate ?? []) {
    if (b.terrain[i] !== "gate") continue;
    const x = i % b.w;
    const y = Math.floor(i / b.w);
    const d = cheb(u.x, u.y, x, y);
    if (d < w.min || d > w.max) continue;
    if (!lineOfSight(b, u.x, u.y, x, y)) continue;
    out.push({ x, y });
  }
  return out;
}

export function gateWeapons(b: Battle, u: Unit) {
  return weapons(u).filter((w) => gateTargets(b, u, w.slot).length > 0);
}

export function gateMendTurn(b: Battle): number | null {
  if (!b.gate?.length || !b.units.some((u) => u.ai === "boss" && u.state === "active" && intact(u, "back"))) return null;
  const broken = b.gate.filter((i) => b.terrain[i] !== "gate");
  if (!broken.length) return null;
  const first = Math.min(...broken.map((i) => (b.gateFell?.[i] ?? 0) + 1));
  return Math.max(b.turn, Math.max(0, b.tide.lastWall) + 4, first);
}

export const RING_EVERY = 3;
export const PROVOKED_EVERY = 2;

export function nextRing(b: Battle, u: Unit): number | null {
  if (u.ai !== "boss" || u.state !== "active" || u.frenzy || !intact(u, "back") || !part(u.parts.back!.def).tideCall) return null;
  if (b.ringLimit !== undefined && (u.rings ?? 0) >= b.ringLimit) return null;
  const call = Math.max(b.turn, b.tide.lastCall + (provoked(b, u) ? PROVOKED_EVERY : RING_EVERY));
  const mend = gateMendTurn(b);
  return mend === null ? call : Math.min(call, mend);
}

export function gateClosed(b: Battle): boolean {
  return (b.gate ?? []).some((i) => b.terrain[i] === "gate");
}

function openGate(b: Battle, felled: boolean) {
  const cells: { x: number; y: number }[] = [];
  for (const i of b.gate ?? []) {
    if (b.terrain[i] !== "gate") continue;
    setTerrain(b, i, "rubble");
    b.pillarHp[i] = 0;
    cells.push({ x: i % b.w, y: Math.floor(i / b.w) });
  }
  if (!cells.length) return;
  emit(b, { t: "gate", cells, dmg: 0, fell: true });
  log(
    b,
    felled ? "白蛇が膝を折った。西の口の塩の門が、音を立てて崩れ落ちた。" : "角が折れた。西の口の塩の門が、音を立てて崩れ落ちた。",
    "hit",
  );
}

function dismissKeepers(b: Battle) {
  const here = b.units.filter((u) => u.ai === "keeper" && u.state === "active");
  const later = b.incoming.filter((r) => r.turn > b.turn && ENEMIES[r.type]?.ai === "keeper");
  if (!here.length && !later.length) return;
  b.incoming = b.incoming.filter((r) => !later.includes(r));
  for (const u of here) {
    u.state = "out";
    emit(b, { t: "extract", unit: u.id });
  }
  log(b, here.length ? "角の音が止み、潮守は潮の中へ帰っていった。" : "角の音が止んだ。後から来るはずの潮守は、もう来ない。", "hit");
}

export function mendGate(b: Battle): { x: number; y: number }[] {
  const cells: { x: number; y: number }[] = [];
  for (const i of b.gate ?? []) {
    if (b.terrain[i] === "gate" || (b.gateFell?.[i] ?? -1) >= b.turn) continue;
    const x = i % b.w;
    const y = Math.floor(i / b.w);
    if (unitAt(b, x, y) || b.pickups.some((p) => p.x === x && p.y === y)) continue;
    setTerrain(b, i, "gate");
    b.pillarHp[i] = b.gateHp ?? GATE_HP;
    cells.push({ x, y });
  }
  return cells;
}

export function snapshot(b: Battle) {
  return structuredClone({ units: b.units, pickups: b.pickups, front: b.tide.front, terrain: b.terrain });
}

export function emit(b: Battle, e: BattleEvent) {
  if (!recordEvents) return;
  b.events.push({ ...e, snap: snapshot(b) });
}

let recordEvents = true;
export function setRecordEvents(on: boolean) {
  recordEvents = on;
}

function salvageOf(u: Unit): Cargo[] {
  const out: Cargo[] = [];
  for (const s of SLOTS) {
    const p = u.parts[s];
    if (!p) continue;
    const d = part(p.def);
    if (!d.salvageable) continue;
    if (p.hp <= 0 && s !== "core") continue;
    out.push({ kind: "part", def: p.def, hp: p.hp, uid: p.uid });
  }
  return out;
}

function addPickup(b: Battle, x: number, y: number, label: string, items: Cargo[], key?: string) {
  if (!items.length) return;
  b.seq++;
  b.pickups.push({ id: `p${b.seq}`, x, y, label, items, ...(key ? { key } : {}) });
}

export function downUnit(b: Battle, u: Unit) {
  u.state = "down";
  u.overwatch = false;
  const wreck = salvageOf(u);
  if (u.side === "enemy") {
    const def = ENEMIES[u.frameId ?? ""];
    addPickup(b, u.x, u.y, `${u.name}の残骸`, [...wreck, ...(def?.drops ?? [])]);
    if (u.ai === "boss") {
      const spot = ejectSpot(b, u);
      const at = spot ?? u;
      addPickup(b, at.x, at.y, "脱出したエダ", [{ kind: "person", id: "eda", name: "エダ" }]);
      log(
        b,
        spot
          ? "エダが潮の外へ投げ出された。隣の升から背負って連れて帰れる。"
          : "白蛇は潮の際で倒れた。エダのまわりは、この番の終わりに潮に呑まれる。",
        "warn",
      );
      b.tide.flood = b.turn + 1;
      log(b, `白蛇の従えていた潮が、峠へ流れ込む。第${b.turn + 1}番の終わりから、潮は番ごとに${FLOOD_RATE}升多く進む。`, "warn");
    }
  } else {
    addPickup(b, u.x, u.y, `${u.name}の残骸`, wreck);
    if (u.pilotId) spawnFoot(b, u.pilotId, u.x, u.y);
  }
  for (const c of u.cargo) {
    if (c.kind === "pilot") {
      const spot = freeNear(b, u.x, u.y);
      if (spot) spawnFoot(b, c.pilotId, spot.x, spot.y);
    } else if (c.kind === "person") {
      addPickup(b, u.x, u.y, `落ちた${c.name}`, [c]);
      log(b, `${c.name}が地面に落ちた。隣の殻で拾い直せる。潮に呑まれれば戻らない。`, "warn");
    } else addPickup(b, u.x, u.y, `落ちた${cargoLabel(c, b.pilots)}`, [c]);
  }
  u.cargo = [];
  log(b, `${u.name}が倒れた。`, "warn");
}

const around = (x: number, y: number) => [
  { x, y },
  ...DIRS4.map(([dx, dy]) => ({ x: x + dx, y: y + dy })),
  { x: x + 1, y: y + 1 },
  { x: x - 1, y: y - 1 },
  { x: x + 1, y: y - 1 },
  { x: x - 1, y: y + 1 },
];

export function ejectSpot(b: Battle, u: Unit): { x: number; y: number } | null {
  const front = tideForecast(b, 1);
  const open = (c: { x: number; y: number }) =>
    inside(b, c.x, c.y) && c.x < front[c.y]! && !IMPASSABLE[terrainAt(b, c.x, c.y)] && (unitAt(b, c.x, c.y) ?? u) === u;
  return around(u.x, u.y).find(open) ?? null;
}

export function freeNear(b: Battle, x: number, y: number): { x: number; y: number } | null {
  for (const c of around(x, y))
    if (inside(b, c.x, c.y) && !IMPASSABLE[terrainAt(b, c.x, c.y)] && !unitAt(b, c.x, c.y) && !isStone(b, c.x, c.y)) return c;
  return null;
}

function spawnFoot(b: Battle, pilotId: string, x: number, y: number) {
  const name = b.pilots[pilotId]?.name ?? "乗り手";
  const existing = b.units.find((u) => u.foot && u.pilotId === pilotId);
  if (existing) {
    existing.state = "active";
    existing.x = x;
    existing.y = y;
    existing.ap = 0;
    return existing;
  }
  const u: Unit = {
    id: `foot_${pilotId}`,
    name,
    side: "ally",
    x,
    y,
    parts: {},
    pilotId,
    ap: 0,
    moved: false,
    overwatch: false,
    cargo: [],
    state: "active",
    facing: Math.PI,
    kills: 0,
    foot: true,
  };
  b.units.push(u);
  emit(b, { t: "eject", unit: u.id });
  log(b, `${name}が殻から脱出した。徒歩で西へ。`, "warn");
  return u;
}

function damage(b: Battle, t: Unit, slot: Slot, dmg: number): { destroyed: Slot[]; downed: boolean; redirected?: Slot } {
  const destroyed: Slot[] = [];
  let target: Slot = slot;
  let redirected: Slot | undefined;
  if (slot === "core") {
    const arm = shieldArm(t);
    if (arm && next(b.rng) < SHIELD_CATCH) {
      target = arm;
      redirected = arm;
    }
  }
  const p = t.parts[target];
  if (!p) return { destroyed, downed: false };
  const before = p.hp;
  p.hp = Math.max(0, p.hp - dmg);
  let overflow = 0;
  if (before > 0 && p.hp === 0) {
    destroyed.push(target);
    overflow = Math.floor((dmg - before) / 2);
  }
  if (target !== "core" && overflow > 0) {
    const core = t.parts.core!;
    core.hp = Math.max(0, core.hp - overflow);
    if (core.hp === 0) destroyed.push("core");
  }
  const downed = (t.parts.core?.hp ?? 0) <= 0;
  const horn = !!t.parts.back && !!part(t.parts.back.def).tideCall;
  if ((destroyed.includes("back") || downed) && horn) openGate(b, downed);
  if (horn && destroyed.includes("back")) dismissKeepers(b);
  if (horn && destroyed.includes("back") && !downed && !t.frenzy) {
    t.frenzy = true;
    t.raised = undefined;
    t.reeling = b.turn;
    t.aim = undefined;
    log(b, "角を折られた白蛇がよろけた。次の敵の番は動けない。その後は狂い、歩みが伸びて荷を積んだ殻へ這い寄る。脚を折れば鈍る。", "warn");
  }
  if (downed) downUnit(b, t);
  if (downed && t.ai === "chief") rout(b);
  return { destroyed, downed, redirected };
}

export function shotDamage(b: Battle, a: Unit, w: WeaponDef): number {
  return w.dmg + (a.side === "enemy" && b.difficulty === "hard" ? 1 : 0);
}

export const SALT_DMG = 1;

export function saltArmored(t: Unit, slot: Slot): boolean {
  return t.ai === "boss" && !t.frenzy && slot !== "back" && intact(t, "back") && !!part(t.parts.back!.def).tideCall;
}

export function hitDamage(b: Battle, a: Unit, w: WeaponDef, t: Unit, slot: Slot): number {
  const d = shotDamage(b, a, w);
  return saltArmored(t, slot) ? Math.min(d, SALT_DMG) : d;
}

export function rout(b: Battle) {
  const fled: string[] = [];
  for (const u of b.units)
    if (u.state === "active" && isRaider(u) && u.ai !== "chief" && !u.routed) {
      u.routed = true;
      u.aim = undefined;
      u.overwatch = false;
      fled.push(u.name);
    }
  log(b, fled.length ? `頭が倒れた。${fled.join("、")}は散り、戦場の端へ逃げていく。` : "頭が倒れた。", "hit");
}

export function reactionPenalty(b: Battle, a: Unit): number {
  return a.pilotId && b.pilots[a.pilotId]?.traits.includes("steady") ? 0 : REACTION_PENALTY;
}

export function reactionChance(b: Battle, a: Unit, chance: number): number {
  return Math.max(5, chance - reactionPenalty(b, a));
}

export function fire(b: Battle, a: Unit, weaponSlot: Slot, t: Unit, slot: Slot, reaction = false) {
  const w = weaponAt(a, weaponSlot);
  if (!w) return;
  const dmg = hitDamage(b, a, w, t, slot);
  if (w.heavy) a.fired = b.turn;
  const info = hitInfo(b, a, weaponSlot, t, slot);
  const chance = reaction ? reactionChance(b, a, info.chance) : info.chance;
  const hit = roll(b.rng, chance);
  b.stats.shots += a.side === "ally" ? 1 : 0;
  if (a.side === "enemy" && !reaction) enemyShots++;
  a.facing = Math.atan2(t.y - a.y, t.x - a.x);
  if (!hit) {
    emit(b, {
      t: "shot",
      unit: a.id,
      target: t.id,
      slot,
      hit: false,
      dmg: 0,
      weapon: w.name,
      destroyed: [],
      downed: false,
      melee: !!w.melee,
    });
    log(b, `${a.name}の${w.name}は外れた（見込み${chance}%）。`, "miss");
    return;
  }
  b.stats.hits += a.side === "ally" ? 1 : 0;
  const mark = b.log.length;
  const r = damage(b, t, slot, dmg);
  const after = b.log.splice(mark);
  if (r.downed) a.kills++;
  emit(b, {
    t: "shot",
    unit: a.id,
    target: t.id,
    slot,
    hit: true,
    dmg,
    redirected: r.redirected,
    weapon: w.name,
    destroyed: r.destroyed,
    downed: r.downed,
    melee: !!w.melee,
  });
  const where = r.redirected
    ? `${SLOT_NAME[slot]}を狙ったが盾が受けた`
    : `${SLOT_NAME[slot]}に${dmg}${saltArmored(t, slot) && dmg < shotDamage(b, a, w) ? "（塩の殻が受けた）" : ""}`;
  log(
    b,
    `${a.name}の${w.name}が${t.name}の${where}。${r.destroyed.length ? r.destroyed.map((s) => SLOT_NAME[s]).join("と") + "が壊れた。" : ""}`,
    "hit",
  );
  b.log.push(...after);
}

function triggerOverwatch(b: Battle, mover: Unit) {
  for (const w of b.units) {
    if (w.state !== "active" || !w.overwatch || w.side === mover.side) continue;
    for (const { slot, w: wd } of weapons(w)) {
      if (wd.heavy || wd.pull) continue;
      const h = hitInfo(b, w, slot, mover, "core");
      if (h.inRange && h.los) {
        w.overwatch = false;
        emit(b, { t: "overwatch", unit: w.id });
        fire(b, w, slot, mover, "core", true);
        return mover.state !== "active";
      }
    }
  }
  return false;
}

export function adjacentOrSame(ax: number, ay: number, bx: number, by: number) {
  return Math.abs(ax - bx) + Math.abs(ay - by) <= 1;
}

export function pickupsNear(b: Battle, u: Unit): Pickup[] {
  return b.pickups.filter((p) => adjacentOrSame(u.x, u.y, p.x, p.y));
}

export function onExtract(b: Battle, u: Unit) {
  return b.extract[idx(b, u.x, u.y)] === true;
}

export function apply(b: Battle, c: Command): string | null {
  if (b.phase === "ended") return "終わっている";
  if (c.t === "endTurn") {
    endAllyPhase(b);
    return null;
  }
  const u = b.units.find((x) => x.id === c.unit);
  if (!u || u.state !== "active") return "動けない";
  if (b.phase === "ally" && u.side !== "ally") return "相手の番ではない";
  b.stats.actions += u.side === "ally" ? 1 : 0;
  switch (c.t) {
    case "move": {
      if (u.ap < 1) return "行動が残っていない";
      const reach = reachable(b, u);
      const k = idx(b, c.x, c.y);
      if (!reach.has(k) || (c.x === u.x && c.y === u.y)) return "そこへは行けない";
      const path = pathTo(b, reach, c.x, c.y);
      u.ap -= 1;
      u.moved = true;
      u.overwatch = false;
      const walked: { x: number; y: number }[] = [{ x: u.x, y: u.y }];
      for (const step of path.slice(1)) {
        u.facing = Math.atan2(step.y - u.y, step.x - u.x);
        u.x = step.x;
        u.y = step.y;
        walked.push(step);
        const shared = b.units.some((o) => o !== u && o.state === "active" && o.x === u.x && o.y === u.y);
        if (!shared && triggerOverwatch(b, u)) break;
      }
      emit(b, { t: "move", unit: u.id, path: walked });
      return null;
    }
    case "attack": {
      const t = b.units.find((x) => x.id === c.target);
      if (!t || !canAttack(b, u, c.weapon, t)) return "撃てない";
      if (!intact(t, c.slot)) return "その部位はもう無い";
      if (hornHidden(b, t, c.slot)) return "角は胴の陰にある";
      fire(b, u, c.weapon, t, c.slot);
      u.ap = 0;
      return null;
    }
    case "breakGate": {
      const w = weaponAt(u, c.weapon);
      if (!w || u.ap < 1 || !gateTargets(b, u, c.weapon).some((g) => g.x === c.x && g.y === c.y)) return "崩せない";
      const i = idx(b, c.x, c.y);
      b.pillarHp[i] = Math.max(0, b.pillarHp[i]! - w.dmg);
      const fell = b.pillarHp[i] === 0;
      if (fell) {
        setTerrain(b, i, "rubble");
        b.gateFell = { ...b.gateFell, [i]: b.turn };
      }
      u.ap = 0;
      if (w.heavy) u.fired = b.turn;
      u.facing = Math.atan2(c.y - u.y, c.x - u.x);
      b.stats.shots++;
      b.stats.hits++;
      const before = b.gateHit;
      b.gateHit = b.turn;
      emit(b, { t: "gate", unit: u.id, cells: [{ x: c.x, y: c.y }], dmg: w.dmg, fell });
      log(
        b,
        fell ? `${u.name}の${w.name}が塩の門を崩した。殻が通れる。` : `${u.name}の${w.name}が塩の門を削った。残り${b.pillarHp[i]}。`,
        fell ? "hit" : "info",
      );
      const boss = b.units.find((o) => o.state === "active" && provoked(b, o));
      if (boss && before !== b.turn && nextRing(b, boss) === b.turn)
        log(b, "門を撃たれた白蛇が角へ力を溜めた。この番の終わりに鳴らし、次の番は角が撃てる。", "warn");
      return null;
    }
    case "pull": {
      const p = u.parts[c.weapon];
      const w = p && p.hp > 0 ? part(p.def).weapon : undefined;
      const pk = b.pickups.find((x) => x.id === c.pickup);
      if (!w?.pull || !pk || u.ap < 1) return "引けない";
      const d = cheb(u.x, u.y, pk.x, pk.y);
      if (d > w.max || d < 2 || !lineOfSight(b, u.x, u.y, pk.x, pk.y)) return "届かない";
      const dx = Math.sign(pk.x - u.x);
      const dy = Math.sign(pk.y - u.y);
      const nx = u.x + (Math.abs(pk.x - u.x) >= Math.abs(pk.y - u.y) ? dx : 0);
      const ny = u.y + (Math.abs(pk.x - u.x) >= Math.abs(pk.y - u.y) ? 0 : dy);
      if (!inside(b, nx, ny) || IMPASSABLE[terrainAt(b, nx, ny)]) return "引く先が無い";
      pk.x = nx;
      pk.y = ny;
      u.ap = 0;
      emit(b, { t: "pull", unit: u.id, pickup: pk.id });
      log(b, `${u.name}が銛で${pk.label}を引き寄せた。`, "info");
      return null;
    }
    case "pickup": {
      if (u.ap < 1) return "行動が残っていない";
      const pk = b.pickups.find((x) => x.id === c.pickup);
      if (!pk || !adjacentOrSame(u.x, u.y, pk.x, pk.y)) return "届かない";
      const take = [...new Set(c.take)].filter((i) => i >= 0 && i < pk.items.length).sort((a, z) => z - a);
      if (!take.length) return "何も選んでいない";
      const leave = [...new Set(c.leave ?? [])].filter((i) => i >= 0 && i < u.cargo.length).sort((a, z) => z - a);
      const add = take.reduce((s, i) => s + cargoWeight(pk.items[i]!), 0);
      const off = leave.reduce((s, i) => s + cargoWeight(u.cargo[i]!), 0);
      if (load(u) - off + add > capacity(b, u)) return "積みきれない";
      const got = take.map((i) => pk.items.splice(i, 1)[0]!);
      const left = leave.map((i) => u.cargo.splice(i, 1)[0]!);
      pk.items.push(...left);
      u.cargo.push(...got);
      if (!pk.items.length) b.pickups = b.pickups.filter((x) => x !== pk);
      u.ap -= 1;
      emit(b, { t: "pickup", unit: u.id, pickup: pk.id });
      log(
        b,
        `${u.name}が${got.map((x) => cargoLabel(x, b.pilots)).join("、")}を積んだ。${left.length ? `代わりに${left.map((x) => cargoLabel(x, b.pilots)).join("、")}を置いた。` : ""}`,
        "info",
      );
      return null;
    }
    case "drop": {
      const it = u.cargo[c.index];
      if (!it) return "無い";
      if (it.kind === "pilot") {
        const spot = freeNear(b, u.x, u.y);
        if (!spot || (spot.x === u.x && spot.y === u.y)) return "降ろす場所が無い";
        u.cargo.splice(c.index, 1);
        spawnFoot(b, it.pilotId, spot.x, spot.y);
        return null;
      }
      u.cargo.splice(c.index, 1);
      addPickup(b, u.x, u.y, `置いた${cargoLabel(it, b.pilots)}`, [it]);
      emit(b, { t: "drop", unit: u.id, pickup: `p${b.seq}` });
      log(b, `${u.name}が${cargoLabel(it, b.pilots)}を置いた。`, "info");
      return null;
    }
    case "extract": {
      if (!onExtract(b, u)) return "ここからは出られない";
      u.state = "out";
      u.ap = 0;
      emit(b, { t: "extract", unit: u.id });
      log(b, `${u.name}が離脱した。`, "info");
      checkEnd(b);
      return null;
    }
    case "overwatch": {
      if (u.ap < 1 || !weapons(u).some((w) => !w.w.heavy && !w.w.pull)) return "構えられない";
      u.overwatch = true;
      u.ap = 0;
      emit(b, { t: "overwatch", unit: u.id });
      return null;
    }
    case "carry": {
      const t = b.units.find((x) => x.id === c.target);
      if (!t || !t.foot || t.state !== "active" || t.side !== u.side || u.ap < 1 || u.foot) return "背負えない";
      if (Math.abs(t.x - u.x) + Math.abs(t.y - u.y) > 1) return "届かない";
      if (load(u) + 2 > capacity(b, u)) return "積みきれない";
      t.state = "carried";
      u.cargo.push({ kind: "pilot", pilotId: t.pilotId! });
      u.ap -= 1;
      emit(b, { t: "carry", unit: u.id, target: t.id });
      log(b, `${u.name}が${t.name}を背負った。`, "info");
      return null;
    }
    case "mend": {
      const pilot = u.pilotId ? b.pilots[u.pilotId] : undefined;
      const t = b.units.find((x) => x.id === c.target);
      if (!pilot?.traits.includes("mender") || !t || u.ap < 1 || t.side !== u.side || cheb(u.x, u.y, t.x, t.y) > 1) return "継げない";
      const p = t.parts[c.slot];
      if (!p || p.hp <= 0) return "壊れた部位は継げない";
      const max = part(p.def).armor;
      const amount = Math.min(TRAIT_VALUE.mender, max - p.hp);
      if (amount <= 0) return "傷んでいない";
      p.hp += amount;
      u.ap -= 1;
      emit(b, { t: "mend", unit: u.id, target: t.id, slot: c.slot, amount });
      return null;
    }
  }
}

export const SURGE_FROM = 3;
const surgeFrom = (lag = 0) => SURGE_FROM + Math.max(0, lag);
export const FLOOD_RATE = 4;

function tideStep(b: Battle, turn: number): number {
  const t = b.tide;
  return (
    (turn - (t.lag ?? 0) >= t.delay ? t.rate : 0) +
    (turn >= surgeFrom(t.lag) ? (t.surge ?? 0) : 0) +
    (t.flood !== undefined && turn >= t.flood ? FLOOD_RATE : 0)
  );
}

function frontFrom(t: Battle["tide"], prev: number[], acc: number, extra: number[]) {
  return prev.map((f, y) => Math.min(f, t.start - Math.floor(acc + t.jitter[y % t.jitter.length]!) - extra[y]!));
}

export function tideForecast(b: Battle, turns: number): number[] {
  const t = b.tide;
  let acc = t.acc;
  let front = t.front;
  const extra = [...t.extra];
  const pull = pullRows(b);
  for (let i = 0; i < turns; i++) {
    acc += tideStep(b, b.turn + i);
    for (let y = 0; y < extra.length; y++) extra[y] = extra[y]! + pull[y]!;
    if (t.pending && b.turn + i > t.pending.turn && (i === 0 || b.turn + i - 1 <= t.pending.turn))
      for (const r of t.pending.rows) extra[r] = extra[r]! + t.pending.amount;
    front = frontFrom(t, front, acc, extra);
  }
  return front;
}

function advanceTide(b: Battle) {
  const t = b.tide;
  const before = [...t.front];
  t.acc += tideStep(b, b.turn);
  if (t.pending && b.turn > t.pending.turn) {
    for (const r of t.pending.rows) t.extra[r] = t.extra[r]! + t.pending.amount;
    t.pending = null;
  }
  const pull = pullRows(b);
  for (let y = 0; y < t.extra.length; y++) t.extra[y] = t.extra[y]! + pull[y]!;
  const pullers = b.units.filter((u) => pulling(b, u));
  if (pullers.length) log(b, `積んだ殻の部品に引かれ、潮が${pullers.map((u) => u.name).join("と")}の列へ寄った。`, "warn");
  t.front = frontFrom(t, t.front, t.acc, t.extra);
  emit(b, { t: "tide", before, after: [...t.front] });
  for (const u of b.units) {
    if (u.state !== "active" || walksInTide(u)) continue;
    if (isStone(b, u.x, u.y)) {
      u.state = "stone";
      emit(b, { t: "stone", unit: u.id });
      log(b, `${u.name}が潮に呑まれ、石になった。`, "stone");
      if (u.side === "ally" && u.pilotId) {
        const p = b.pilots[u.pilotId];
        if (p) p.alive = false;
      }
    }
  }
  const lost = b.pickups.filter((p) => isStone(b, p.x, p.y));
  for (const p of lost) {
    for (const it of p.items)
      if (it.kind === "pilot") {
        const pl = b.pilots[it.pilotId];
        if (pl) {
          pl.alive = false;
          log(b, `${pl.name}が潮に呑まれた。`, "stone");
        }
      }
    for (const it of p.items)
      if (it.kind === "person") {
        (b.peopleLost ??= []).push(it.name);
        log(b, `${it.name}が潮に呑まれた。`, "stone");
      }
  }
  b.pickups = b.pickups.filter((p) => !isStone(b, p.x, p.y));
  for (let i = 0; i < b.terrain.length; i++) {
    const x = i % b.w;
    const y = Math.floor(i / b.w);
    if (isStone(b, x, y)) b.extract[i] = false;
  }
}

export function checkEnd(b: Battle) {
  const allies = b.units.filter((u) => u.side === "ally");
  const leader = allies.find((u) => u.pilotId && b.pilots[u.pilotId]?.avatar);
  const leaderPilot = Object.values(b.pilots).find((p) => p.avatar);
  if (leaderPilot && !leaderPilot.alive) {
    b.result = "leaderLost";
    b.phase = "ended";
    emit(b, { t: "phase", phase: "ended" });
    return;
  }
  void leader;
  if (allies.some((u) => u.state === "active")) return;
  for (const p of b.pickups)
    for (const it of p.items)
      if (it.kind === "pilot") {
        const pl = b.pilots[it.pilotId];
        if (pl && pl.alive) {
          pl.alive = false;
          log(b, `${pl.name}は戦場に残された。`, "stone");
        }
      }
  b.result = leaderPilot && !leaderPilot.alive ? "leaderLost" : allies.some((u) => u.state === "out") ? "escaped" : "wiped";
  b.phase = "ended";
  emit(b, { t: "phase", phase: "ended" });
}

export type EnemyPlanner = (b: Battle, u: Unit) => void;
let enemyPlanner: EnemyPlanner = () => {};
export function setEnemyPlanner(p: EnemyPlanner) {
  enemyPlanner = p;
}

export function endAllyPhase(b: Battle) {
  if (b.phase !== "ally") return;
  b.phase = "enemy";
  emit(b, { t: "phase", phase: "enemy" });
  for (const u of b.units)
    if (u.side === "enemy" && u.state === "active") {
      u.ap = 2;
      u.moved = false;
    }
  const order = b.units.filter((u) => u.side === "enemy" && u.state === "active");
  const armed = order.some((u) => weapons(u).length > 0);
  const shotsBefore = enemyShots;
  for (const u of order) {
    if (ended(b)) return;
    if (u.state !== "active") continue;
    enemyPlanner(b, u);
  }
  if (armed) {
    b.stats.enemyTurns = (b.stats.enemyTurns ?? 0) + 1;
    if (enemyShots === shotsBefore) b.stats.quietTurns = (b.stats.quietTurns ?? 0) + 1;
  }
  if (ended(b)) return;
  advanceTide(b);
  checkEnd(b);
  if (ended(b)) return;
  b.turn++;
  spawnReinforcements(b);
  lure(b);
  setAims(b);
  for (const u of b.units)
    if (u.side === "ally" && u.state === "active") {
      u.ap = 2;
      u.moved = false;
      u.overwatch = false;
    }
  b.phase = "ally";
  emit(b, { t: "phase", phase: "ally" });
}

export type Incoming = { turn: number; x: number; y: number; type: string };

export function arrivalSpot(b: Battle, r: Incoming, front = tideForecast(b, 1)): { x: number; y: number } | null {
  const y = r.y;
  const edge = Math.ceil(front[y]!) - 1;
  const blocked = (x: number) => !!unitAt(b, x, y) || IMPASSABLE[terrainAt(b, x, y)];
  let x = Math.min(r.x, edge);
  if (r.x > edge) while (x >= 0 && blocked(x)) x--;
  if (x < 0 || blocked(x)) return null;
  return { x, y };
}

export function incomingSoon(b: Battle, within = 2): (Incoming & { at: { x: number; y: number } | null; in: number })[] {
  return b.incoming
    .filter((r) => r.turn > b.turn && r.turn <= b.turn + within)
    .map((r) => ({ ...r, in: r.turn - b.turn, at: arrivalSpot(b, r, tideForecast(b, r.turn - b.turn)) }));
}

export const LURE_AT = 6;
export const LURE_WARN = 2;

export function lureWeight(b: Battle): number {
  return b.units
    .filter((u) => u.side === "ally" && u.state === "active" && !u.foot)
    .reduce((s, u) => s + u.cargo.reduce((a, c) => a + (c.kind === "person" || c.kind === "pilot" ? 0 : cargoWeight(c)), 0), 0);
}

function lure(b: Battle) {
  if (lureWeight(b) < LURE_AT) return;
  const heaviest = b.units
    .filter((u) => u.side === "ally" && u.state === "active" && !u.foot && u.cargo.length)
    .sort((a, z) => load(z) - load(a))[0];
  if (!heaviest) return;
  const turn = b.turn + LURE_WARN;
  b.incoming.push({ turn, x: b.w - 1, y: heaviest.y, type: "beast_lured" });
  log(b, `積んだ荷の匂いが潮へ流れた。第${turn}番、${heaviest.name}のいる列の潮の縁に白化獣が寄ってくる。`, "warn");
}

function spawnReinforcements(b: Battle) {
  for (const r of b.incoming) {
    if (r.turn !== b.turn) continue;
    const spot = arrivalSpot(b, r);
    if (!spot) continue;
    const u = makeEnemy(b, r.type, spot.x, spot.y);
    u.ap = 0;
    u.born = b.turn;
    emit(b, { t: "spawn", unit: u.id });
    log(b, `${u.name}が現れた。`, "warn");
  }
}

export function makeEnemy(b: Battle, type: string, x: number, y: number): Unit {
  const def = ENEMIES[type];
  if (!def) throw new Error(`enemy ${type}`);
  b.seq++;
  const parts: Partial<Record<Slot, PartState>> = {};
  for (const s of SLOTS) {
    const id = def.parts[s];
    if (id) parts[s] = { def: id, hp: part(id).armor };
  }
  const u: Unit = {
    id: `e${b.seq}`,
    name: def.name,
    side: "enemy",
    x,
    y,
    parts,
    ai: def.ai,
    ap: 2,
    moved: false,
    overwatch: false,
    cargo: [],
    state: "active",
    facing: Math.PI,
    frameId: type,
    kills: 0,
  };
  b.units.push(u);
  return u;
}

export type AllyInput = { id: string; name: string; pilotId: string; parts: Partial<Record<Slot, PartState>>; frameId: string };

export function createBattle(
  m: MissionDef,
  allies: AllyInput[],
  pilots: Record<string, Pilot>,
  seed: number,
  difficulty: Difficulty,
): Battle {
  const h = m.map.length;
  const w = m.map[0]!.length;
  const terrain: Terrain[] = [];
  const height: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      terrain.push(TERRAIN_CHAR[m.map[y]![x]!] ?? "plain");
      height.push(m.height ? Number(m.height[y]![x] ?? 0) : 0);
    }
  const extract = terrain.map((_, i) => (m.extract === "west" ? i % w === 0 : false));
  if (m.extract !== "west") for (const e of m.extract) extract[e.y * w + e.x] = true;
  const rate = 1 / m.tide.every;
  const tide = {
    start: m.tide.start,
    acc: 0,
    rate,
    delay: m.tide.delay,
    ...(m.tide.lag ? { lag: m.tide.lag } : {}),
    jitter: m.tide.rowJitter,
    extra: new Array(h).fill(0),
    front: new Array(h).fill(m.tide.start),
    pending: null,
    lastCall: -1,
    lastWall: -9,
  };
  const b: Battle = {
    mission: m.id,
    w,
    h,
    terrain,
    height,
    pillarHp: terrain.map((t) => (t === "pillar" ? 6 : t === "gate" ? GATE_HP : 0)),
    gate: terrain.flatMap((t, i) => (t === "gate" ? [i] : [])),
    extract,
    units: [],
    pickups: [],
    tide,
    turn: 1,
    phase: "ally",
    rng: seedRng(seed),
    log: [],
    events: [],
    seq: 0,
    pilots: structuredClone(pilots),
    difficulty,
    result: null,
    incoming: structuredClone(m.reinforcements ?? []),
    stats: { shots: 0, hits: 0, actions: 0 },
  };
  tide.front = frontFrom(tide, tide.front, 0, tide.extra);
  allies.forEach((a, i) => {
    const s = m.allyStart[i];
    if (!s) return;
    b.units.push({
      id: a.id,
      name: a.name,
      side: "ally",
      x: s.x,
      y: s.y,
      parts: structuredClone(a.parts),
      pilotId: a.pilotId,
      ap: 2,
      moved: false,
      overwatch: false,
      cargo: [],
      state: "active",
      facing: 0,
      frameId: a.frameId,
      kills: 0,
    });
  });
  for (const e of m.enemies) {
    const u = makeEnemy(b, e.type, e.x, e.y);
    if (e.want) u.want = e.want;
    if (u.ai === "chief") u.home = { x: e.x, y: e.y };
  }
  for (const p of m.pickups) addPickup(b, p.x, p.y, p.label, structuredClone(p.items), p.id);
  setAims(b);
  log(b, m.objective, "info");
  return b;
}

export function aimOf(b: Battle, e: Unit): Unit | undefined {
  if (!e.aim) return undefined;
  const t = b.units.find((x) => x.id === e.aim);
  return t && t.state === "active" && !t.foot && t.side !== e.side ? t : undefined;
}

export const FRENZY_STRIDE = 2;
export const CHIEF_ROAM = 2;

export function provoked(b: Battle, e: Unit): boolean {
  return e.ai === "boss" && !e.frenzy && b.gateHit === b.turn && intact(e, "back");
}

export function stride(b: Battle, e: Unit): number {
  if (e.ai === "beast") return moveRange(b, e) * 2;
  if (e.ai === "chief") return Math.min(moveRange(b, e), CHIEF_ROAM + (e.home ? cheb(e.x, e.y, e.home.x, e.home.y) : 0));
  if (e.ai === "sniper") return 0;
  const ws = weapons(e);
  if (ws.length && ws.every((w) => w.w.heavy)) return 0;
  return moveRange(b, e);
}

export function threatReach(b: Battle, e: Unit): number {
  return stride(b, e) + Math.max(0, ...weapons(e).map((w) => w.w.max));
}

export const reels = (b: Battle, e: Unit): boolean => e.reeling === b.turn;

export function silent(b: Battle, e: Unit): boolean {
  if (reels(b, e)) return true;
  const ws = weapons(e);
  return !ws.length || ws.every((w) => w.w.heavy && reloading(b, e));
}

export function chooseAim(b: Battle, e: Unit): string | undefined {
  const shells = b.units.filter((u) => u.side !== e.side && u.state === "active" && !u.foot);
  if (!shells.length || silent(b, e) || e.routed) return undefined;
  const reach = threatReach(b, e);
  const greedy = e.ai === "raider" || !!e.frenzy;
  const still = stride(b, e) === 0;
  const minR = Math.min(...weapons(e).map((w) => w.w.min));
  const score = (t: Unit) => {
    const d = cheb(e.x, e.y, t.x, t.y);
    const near = d <= reach && (!still || d >= minR);
    return (near ? 0 : 1000) + (near && greedy && t.cargo.length ? -100 - load(t) : 0) + d * 10 + (t.parts.core?.hp ?? 0) * 0.1;
  };
  return shells.reduce((a, t) => (score(t) < score(a) ? t : a), shells[0]!).id;
}

let lootPicker: (b: Battle, u: Unit) => string | undefined = () => undefined;
export function setLootPicker(f: (b: Battle, u: Unit) => string | undefined) {
  lootPicker = f;
}

export function setAims(b: Battle) {
  for (const e of b.units)
    if (e.side === "enemy" && e.state === "active") {
      e.aim = chooseAim(b, e);
      if (e.ai === "porter") e.loot = lootPicker(b, e);
    }
}

export function intentOf(b: Battle, e: Unit): Unit | undefined {
  const t = aimOf(b, e);
  if (t) return t;
  const id = chooseAim(b, e);
  return id ? b.units.find((x) => x.id === id) : undefined;
}

export function aimedAt(b: Battle, t: Unit): Unit[] {
  return b.units.filter((e) => e.side === "enemy" && e.state === "active" && intentOf(b, e) === t);
}

export function allyUnits(b: Battle) {
  return b.units.filter((u) => u.side === "ally");
}

export function nextOf<T>(arr: T[], cur: T | undefined, dir: 1 | -1): T | undefined {
  if (!arr.length) return undefined;
  const i = cur === undefined ? -1 : arr.indexOf(cur);
  return arr[(i + dir + arr.length) % arr.length];
}

export function enemyAimBonus(b: Battle) {
  return b.difficulty === "easy" ? -12 : b.difficulty === "hard" ? 8 : 0;
}

export function stoneNextTurn(b: Battle, x: number, y: number): boolean {
  const f = tideForecast(b, 1);
  return x >= f[y]!;
}

export function randomFloat(b: Battle) {
  return next(b.rng);
}

function ended(b: Battle): boolean {
  return b.phase === "ended";
}
