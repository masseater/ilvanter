import { ENEMIES, part } from "../data/parts.ts";
import { PILOTS, START_FRAMES, owedTraits } from "../data/roster.ts";
import { RELICS } from "../data/relics.ts";
import { INJURY_DAYS, REST_STRIDE, TRAIT_VALUE } from "../data/rules.ts";
import { PASS_GATHER_DAY, ROUTE, node } from "../data/route.ts";
import { GATE_HP, RELIC_NAME, createBattle, isRaider, pressTide, tidePlan, type AllyInput, type TidePlan } from "./battle.ts";
import { mission } from "../data/missions.ts";
import { seedRng, type RngState } from "./rng.ts";
import type { Battle, Difficulty, MissionDef, Pilot, Slot } from "./types.ts";
import { SLOTS } from "./types.ts";

export type PartInst = { uid: string; def: string; hp: number };
export type FrameBuild = { id: string; name: string; slots: Partial<Record<Slot, string>>; pilot: string | null };
export type Flag = number | string | boolean;

export type Stage =
  | { t: "scene"; id: string; pc: number }
  | { t: "hub" }
  | { t: "route" }
  | { t: "deploy"; mission: string; after: string | null }
  | { t: "battle"; mission: string; after: string | null; battle: Battle }
  | { t: "result"; report: MissionReport; after: string | null }
  | { t: "demoEnd" }
  | { t: "gameOver"; reason: string };

export type MissionReport = {
  mission: string;
  result: Battle["result"];
  brought: string[];
  recovered: string[];
  lost: string[];
  pilotsLost: string[];
  turns: number;
  actions: number;
  xp: { pilot: string; gain: number; rankUp: boolean }[];
  pursuit: string[];
};

export const PURSUIT_TIDE = 0.1;
export const PURSUIT_FOOD = 2;
export const PURSUIT_BOSS = 0.4;

export const pursuitTide = (p: { beasts: number; boss: boolean }): number => p.beasts * PURSUIT_TIDE + (p.boss ? PURSUIT_BOSS : 0);
export const swallows = (gap: number, near: number): boolean => gap - near <= 1e-9;
export const leavingEnds = (b: Battle): boolean => b.tideGap !== undefined && swallows(b.tideGap, pursuitTide(pursuers(b)));

export function leavingWay(b: Battle): string {
  const pu = pursuers(b);
  const gap = b.tideGap ?? Infinity;
  if (pu.boss && !swallows(gap, pursuitTide({ ...pu, boss: false }))) return "白蛇の角を折れば間に合う";
  const boss = pu.boss && !swallows(gap, PURSUIT_BOSS);
  const spare = gap - (boss ? PURSUIT_BOSS : 0);
  const n = pu.beasts - Math.max(0, Math.ceil(spare / PURSUIT_TIDE - 1e-9) - 1);
  return `${pu.boss && !boss ? "白蛇の角を折り、" : ""}白化獣や潮守をあと${n}体倒せば間に合う`;
}

export function pursuers(b: Battle): { beasts: number; raiders: number; boss: boolean; names: string } {
  let beasts = 0;
  let keepers = 0;
  let raiders = 0;
  let boss = false;
  for (const u of b.units) {
    if (u.side !== "enemy" || u.state !== "active") continue;
    if (u.born !== undefined && b.turn - u.born < 2) continue;
    if (u.ai === "boss") boss = !!u.parts.back && u.parts.back.hp > 0;
    else if (isRaider(u)) raiders += u.routed ? 0 : 1;
    else if (u.ai === "beast") beasts++;
    else if (u.ai === "keeper") keepers++;
  }
  const names = [beasts ? `白化獣${beasts}体` : "", keepers ? `潮守${keepers}機` : ""].filter(Boolean).join("と");
  return { beasts: beasts + keepers, raiders, boss, names };
}

export type Campaign = {
  version: 1;
  seed: number;
  rng: RngState;
  day: number;
  node: string;
  visited: string[];
  tide: number;
  res: { provisions: number; scrap: number; people: number };
  relics: string[];
  parts: PartInst[];
  frames: FrameBuild[];
  pilots: Record<string, Pilot>;
  flags: Record<string, Flag>;
  journal: { day: number; text: string }[];
  stats: { battles: number; actions: number; shots: number; hits: number; turns: number; playMs: number };
  stage: Stage;
  uid: number;
  difficulty: Difficulty;
  cycle: number;
  rescued?: string[];
};

export function rescue(c: Campaign, name: string) {
  const list = (c.rescued ??= []);
  if (!list.includes(name)) list.push(name);
}

export const HOLD_BASE = 30;
export const HOLD_FLOOR = 10;
export const BEAM_HOLD = 3;
export const CREW_REPAIR = 3;
export const crewRepair = (c: Campaign) => CREW_REPAIR + Number(c.flags.crew ?? 0) - (c.flags.ration ? TERMS.rationToll : 0);

export type Echo = { rescued: string[]; horn: boolean; shellless: boolean };

export const ECHO_GATE_HP = GATE_HP + 4;
export const gateHp = (c: Campaign) => (c.flags.echo_gate ? ECHO_GATE_HP : GATE_HP) - (c.flags.escaped_tunnel ? TERMS.tunnelWedge : 0);

export function echoOf(c: Campaign): Echo {
  return { rescued: [...(c.rescued ?? [])], horn: !!c.flags.horn_broken, shellless: !!c.flags.pass_failed };
}

export function newCampaign(seed: number, difficulty: Difficulty, cycle: number, echo?: Echo | null): Campaign {
  const c: Campaign = {
    version: 1,
    seed,
    rng: seedRng(seed),
    day: 1,
    node: "start",
    visited: ["start"],
    tide: -1.6,
    res: { provisions: 30, scrap: 12, people: 38 },
    relics: [],
    parts: [],
    frames: [],
    pilots: { sendo: structuredClone(PILOTS.sendo!), haru: structuredClone(PILOTS.haru!), sou: structuredClone(PILOTS.sou!) },
    flags: { cycle },
    journal: [],
    stats: { battles: 0, actions: 0, shots: 0, hits: 0, turns: 0, playMs: 0 },
    stage: { t: "scene", id: cycle > 1 ? "opening2" : "opening", pc: 0 },
    uid: 0,
    difficulty,
    cycle,
  };
  const pilotsFor = ["sendo", "haru"];
  START_FRAMES.forEach((t, i) => {
    const slots: Partial<Record<Slot, string>> = {};
    for (const s of SLOTS) {
      const d = t.parts[s];
      if (d) slots[s] = addPart(c, d).uid;
    }
    c.frames.push({ id: t.id, name: t.name, slots, pilot: pilotsFor[i] ?? null });
  });
  addPart(c, "arm_hook");
  if (cycle > 1 && echo) {
    if (echo.horn) c.flags.echo_horn = true;
    else if (!echo.shellless) c.flags.echo_gate = true;
    if (echo.shellless) {
      c.flags.echo_sou = true;
      const f = buildFrameFrom(c, ["core_old", "legs_std", "arm_rifle"]);
      f.pilot = "sou";
    }
    if (echo.rescued.includes("潮見のオト")) c.flags.echo_oto = true;
    if (echo.rescued.some((n) => n.startsWith("ニレの集落"))) c.flags.echo_elm = true;
  }
  return c;
}

export function addPart(c: Campaign, def: string, hp?: number, uid?: string): PartInst {
  const p: PartInst = { uid: uid ?? `u${++c.uid}`, def, hp: hp ?? part(def).armor };
  c.parts.push(p);
  return p;
}

export function partByUid(c: Campaign, uid: string | undefined): PartInst | undefined {
  return uid ? c.parts.find((p) => p.uid === uid) : undefined;
}

export function mountedUids(c: Campaign): Set<string> {
  const s = new Set<string>();
  for (const f of c.frames) for (const u of Object.values(f.slots)) if (u) s.add(u);
  return s;
}

export function spareParts(c: Campaign): PartInst[] {
  const m = mountedUids(c);
  return c.parts.filter((p) => !m.has(p.uid));
}

export function operable(c: Campaign, f: FrameBuild): boolean {
  const core = partByUid(c, f.slots.core);
  const legs = partByUid(c, f.slots.legs);
  return !!core && core.hp > 0 && !!legs;
}

export function frameWeight(c: Campaign, f: FrameBuild) {
  return SLOTS.reduce((a, s) => a + (partByUid(c, f.slots[s]) ? part(partByUid(c, f.slots[s])!.def).weight : 0), 0);
}

export function frameStats(c: Campaign, f: FrameBuild) {
  let mp = 0;
  let carry = 0;
  let armor = 0;
  const weapons: string[] = [];
  for (const s of SLOTS) {
    const p = partByUid(c, f.slots[s]);
    if (!p) continue;
    const d = part(p.def);
    mp += p.hp > 0 ? (d.mp ?? 0) : 0;
    carry += p.hp > 0 ? (d.carry ?? 0) : 0;
    armor += p.hp;
    if (d.weapon && p.hp > 0) weapons.push(d.weapon.name);
  }
  const pilot = f.pilot ? c.pilots[f.pilot] : undefined;
  if (pilot?.traits.includes("swift")) mp += TRAIT_VALUE.swift;
  const legs = partByUid(c, f.slots.legs);
  if (!legs || legs.hp <= 0) mp = 1;
  if (pilot?.traits.includes("scavenger")) carry += TRAIT_VALUE.scavenger;
  return { mp, carry, armor, weapons, weight: frameWeight(c, f) };
}

export const TERMS = {
  marshHaste: 1,
  weirDelay: 2,
  tunnelHaste: 1,
  scoutKeepers: 1,
  chartKeepers: 1,
  edaRings: 1,
  cliffShort: 1,
  hornToll: 5,
  rationToll: 1,
  lateKeepers: 1,
  decoyDelay: 3,
  restStride: REST_STRIDE,
  raidersPerAmbush: 6,
  tunnelWedge: 1,
  beamHold: BEAM_HOLD,
};

export function holdWeight(c: Campaign): number {
  const spare = spareParts(c).reduce((a, p) => a + part(p.def).weight, 0);
  return (
    spare + Math.ceil(c.res.provisions / 10) + Math.ceil(c.res.scrap / 10) + c.relics.reduce((a, r) => a + (RELICS[r]?.weight ?? 0), 0)
  );
}

export function holdCapacity(c: Campaign): number {
  const hull = Math.max(HOLD_FLOOR, HOLD_BASE - Number(c.flags.cobbled ?? 0) * BEAM_HOLD);
  return hull + c.relics.reduce((a, r) => a + (RELICS[r]?.hold ?? 0), 0);
}

export function shellWeight(c: Campaign): number {
  return spareParts(c).reduce((a, p) => a + part(p.def).weight, 0);
}

export function tidePressure(c: Campaign): number {
  return (
    shellWeight(c) / WEIGHT_PER_TIDE +
    c.parts.reduce((a, p) => a + (part(p.def).tidePull ?? 0), 0) +
    c.relics.reduce((a, r) => a + (RELICS[r]?.pull ?? 0), 0)
  );
}

export const WEIGHT_PER_TIDE = 60;

export function sparePull(def: string): number {
  return part(def).weight / WEIGHT_PER_TIDE + (part(def).tidePull ?? 0);
}

export function tidePerDay(c: Campaign): number {
  const base = c.difficulty === "easy" ? 0.55 : c.difficulty === "hard" ? 0.74 : 0.68;
  return base + tidePressure(c);
}

export const tideDays = (c: Campaign, x: number): string => (x / tidePerDay(c)).toFixed(1);

export function overloaded(c: Campaign): boolean {
  return holdWeight(c) > holdCapacity(c);
}

export function travelDays(c: Campaign, to: string): number {
  const n = node(to);
  const base = n.id === "cliff" && c.flags.cliff_short ? TERMS.cliffShort : (n.days ?? 1);
  return base + (overloaded(c) ? 1 : 0);
}

export function consumption(c: Campaign): number {
  const eaters = c.difficulty === "hard" ? 9 : 10;
  const full = Math.ceil(c.res.people / eaters);
  return c.flags.ration ? Math.min(Math.ceil(c.res.people / (eaters + 3)), Math.max(1, full - 1)) : full;
}

export function daysUntilCaught(c: Campaign): number {
  const x = node(c.node).x;
  return Math.max(0, (x - c.tide) / tidePerDay(c));
}

export function tidePress(c: Campaign): number {
  const m = daysUntilCaught(c);
  return m >= 3.5 ? 0 : Math.min(4, Math.ceil((3.5 - m) * 2));
}

const TIDE_CHOICES: Record<string, { flag: string; lag: number; cause: string }> = {
  marsh: { flag: "marsh_reeds", lag: -TERMS.marshHaste, cause: "葦原を回った" },
  weir: { flag: "weir_shut", lag: TERMS.weirDelay, cause: "水門を閉じた" },
  tunnel: { flag: "tunnel_sealed", lag: -TERMS.tunnelHaste, cause: "東口を崩した" },
};

export function fieldMission(c: Campaign, missionId: string): MissionDef {
  const m = mission(missionId);
  let enemies = [...m.enemies];
  if (missionId === "hollow" && c.relics.includes("heart")) enemies.push({ x: 14, y: 1, type: "keeper" });
  const turn = TIDE_CHOICES[missionId];
  const tide = {
    ...m.tide,
    ...(turn ? { haste: Math.max(0, -turn.lag) } : {}),
    ...(turn && c.flags[turn.flag] ? { lag: turn.lag, cause: turn.cause } : {}),
  };
  let pickups = m.pickups;
  let reinforcements = m.reinforcements;
  if (missionId === "marsh" && c.flags.marsh_reeds) enemies = enemies.filter((e) => e.type !== "beast");
  if (missionId === "weir" && c.flags.weir_shut) pickups = pickups.filter((p) => p.id !== "upstream");
  if (missionId === "tunnel" && c.flags.tunnel_sealed) reinforcements = (reinforcements ?? []).filter((r) => r.type !== "beast");
  if (missionId === "pass") {
    const spots = [
      [3, 2],
      [3, 6],
    ] as const;
    for (let i = 0; i < passKeepers(c); i++) enemies.push({ x: spots[i]![0], y: spots[i]![1], type: "keeper" });
    if (c.relics.includes("chart")) reinforcements = (reinforcements ?? []).filter((r) => r.x >= m.map[0]!.length - 1);
    if (c.flags.pass_scouted && passLate(c) === 0) {
      const i = (reinforcements ?? []).findIndex((r) => r.type === "keeper");
      if (i >= 0) reinforcements = reinforcements!.filter((_, j) => j !== i);
    }
    const ambush = AMBUSH_SPOTS.slice(0, passAmbush(c)).map((s) => ({ ...s, type: "raider_rifle" }));
    if (c.flags.pass_decoy) reinforcements = (reinforcements ?? []).map((r) => ({ ...r, turn: r.turn + TERMS.decoyDelay }));
    reinforcements = [...(reinforcements ?? []), ...ambush];
  }
  return { ...m, enemies, tide, pickups, reinforcements };
}

const AMBUSH_SPOTS = [
  { turn: 3, x: 0, y: 3 },
  { turn: 4, x: 0, y: 6 },
];
const TRAIL_FROM = 8;
export const passAmbush = (c: Campaign): number =>
  Math.min(AMBUSH_SPOTS.length, Math.floor(Number(c.flags.trailing_raiders ?? 0) / TERMS.raidersPerAmbush));

export function trailNote(c: Campaign, raiders: number): string {
  const total = Number(c.flags.trailing_raiders ?? 0) + raiders;
  return `峠より手前で残した野盗は峠へ先回りする。${TERMS.raidersPerAmbush}人ごとに銃持ちが1人、峠で待ち伏せる（合わせて${total}人）`;
}

export const trails = (c: Campaign, missionId: string): boolean =>
  missionId !== "pass" && !c.flags.escaped_pass && node(c.node).x >= TRAIL_FROM;

export function trailWarning(c: Campaign, missionId: string): string | null {
  const m = fieldMission(c, missionId);
  const raiders = [...m.enemies, ...(m.reinforcements ?? [])].some((e) => e.type.startsWith("raider"));
  return raiders && trails(c, missionId) ? `${trailNote(c, 0)}。` : null;
}

export function battlePress(c: Campaign, missionId: string): TidePlan {
  return tidePlan(fieldMission(c, missionId), tidePress(c));
}

export function passLate(c: Campaign): number {
  return Math.max(0, Math.min(TERMS.lateKeepers, c.day - PASS_GATHER_DAY));
}

export function passKeepers(c: Campaign): number {
  return Math.max(0, passLate(c) - (c.flags.pass_scouted ? TERMS.scoutKeepers : 0));
}

const passKeepersLater = (c: Campaign): boolean => (fieldMission(c, "pass").reinforcements ?? []).some((r) => r.type === "keeper");

export function decoyWorks(c: Campaign): boolean {
  return passKeepersLater({ ...c, day: c.day + (c.node === "pass" ? 0 : travelDays(c, "pass")) });
}

export function passNotes(c: Campaign): string[] {
  const out: string[] = [];
  const late = passLate(c);
  if (late && !c.flags.pass_scouted) out.push(`峠に着くのが遅れた。西の口に潮守が${late}体多く立っている。`);
  if (late && c.flags.pass_scouted) out.push("峠に着くのが遅れ、潮守が集まっていた。道を知っていたので、増えた潮守を避けて入る。");
  if (!late && c.flags.pass_scouted) out.push("峠の道を知っている。東の尾根から後で降りてくるはずの潮守を、先に避けて入る。");
  if (c.flags.pass_decoy && passKeepersLater(c)) out.push(`谷の灯に釣られて、後から来る潮守は${TERMS.decoyDelay}番遅れる。`);
  const ambush = passAmbush(c);
  if (ambush) out.push(`手前で残した野盗が峠へ先回りしている。${ambush}人が後ろの岩陰から出てくる。`);
  if (c.flags.escaped_tunnel)
    out.push(`隧道の口から門の根へ楔を打ってある。塩の門の耐久は${GATE_HP}ではなく${GATE_HP - TERMS.tunnelWedge}から始まる。`);
  if (c.flags.pass_rested) out.push(`前夜によく休んだ。峠では殻の歩みが＋${TERMS.restStride}。`);
  if (c.relics.includes("chart")) out.push("峠の見取り図で、西の口の岩陰の潮守を避ける道が分かっている。");
  return out;
}

export function passDanger(c: Campaign, days: number): boolean {
  return swallows(node("pass").x - c.tide - days * tidePerDay(c), PURSUIT_BOSS);
}

export function sortieWarning(c: Campaign, missionId: string): string | null {
  const gap = node(c.node).x - c.tide;
  const m = fieldMission(c, missionId);
  const types = [...m.enemies, ...(m.reinforcements ?? [])].map((e) => ENEMIES[e.type]!.ai);
  const boss = types.includes("boss");
  const beasts = types.filter((t) => t === "beast" || t === "keeper").length;
  if (!swallows(gap, pursuitTide({ beasts, boss }))) return null;
  const left = `潮まであと${fmtDays(gap / tidePerDay(c))}日しかない。`;
  if (boss && swallows(gap, PURSUIT_BOSS))
    return `${left}白蛇の角を折らずに抜けると、潮が${tideDays(c, PURSUIT_BOSS)}日ぶん近づき、母脚が追いつかれて渡りが終わる。`;
  const spare = boss ? gap - PURSUIT_BOSS : gap;
  const n = Math.max(1, Math.ceil(spare / PURSUIT_TIDE - 1e-9));
  return `${left}${boss ? "白蛇の角を折らず、さらに" : ""}白化獣や潮守を${n}体残して帰ると、母脚が追いつかれて渡りが終わる。`;
}

export function fmtDays(d: number): string {
  return d < 3 ? (Math.floor(d * 10) / 10).toFixed(1) : String(Math.floor(d));
}

export function passDays(c: Campaign, days: number): string[] {
  const notes: string[] = [];
  for (let i = 0; i < days; i++) {
    c.day++;
    c.tide += tidePerDay(c);
    const need = consumption(c);
    if (c.res.provisions >= need) c.res.provisions -= need;
    else {
      c.res.provisions = 0;
      const leave = 2;
      c.res.people = Math.max(0, c.res.people - leave);
      notes.push(`糧が尽きた。${leave}人が母脚を降りた。`);
    }
    for (const p of Object.values(c.pilots)) if (p.injury > 0) p.injury--;
    if (c.flags.no_repair_tonight) delete c.flags.no_repair_tonight;
    else {
      const mounted = mountedUids(c);
      for (const p of c.parts) if (mounted.has(p.uid)) p.hp = Math.min(part(p.def).armor, p.hp + crewRepair(c));
    }
  }
  for (const n of ROUTE) {
    if (n.x <= c.tide && !c.flags[`swallowed_${n.id}`]) {
      c.flags[`swallowed_${n.id}`] = true;
      if (n.settlement) notes.push(`${n.label}が潮に呑まれた。`);
    }
  }
  return notes;
}

const FORAGE: Record<string, number> = { water: 0.35, village: 0.3, camp: 0.25, ruin: 0.2, battle: 0.2, hazard: 0.1, end: 0.1 };

export const GATHER_TIDE = 0.5;

export function gatherYield(c: Campaign): number {
  if (c.flags[`gathered_${c.node}`]) return 0;
  return Math.floor(c.res.people * (FORAGE[node(c.node).kind] ?? 0.2));
}

export function caught(c: Campaign): boolean {
  return c.tide >= node(c.node).x;
}

export function canTravel(c: Campaign, to: string): boolean {
  const here = node(c.node);
  if (!here.next.includes(to)) return false;
  const n = node(to);
  if (n.secret && c.cycle < 2) return false;
  return true;
}

export function deployable(c: Campaign): { frame: FrameBuild; pilot: Pilot }[] {
  const out: { frame: FrameBuild; pilot: Pilot }[] = [];
  for (const f of c.frames) {
    if (!operable(c, f) || !f.pilot) continue;
    const p = c.pilots[f.pilot];
    if (!p || !p.alive || p.injury > 0) continue;
    out.push({ frame: f, pilot: p });
  }
  return out;
}

export function startBattle(c: Campaign, missionId: string, chosen: string[]): Battle {
  const m = fieldMission(c, missionId);
  const allies: AllyInput[] = [];
  for (const fid of chosen.slice(0, m.allyStart.length)) {
    const f = c.frames.find((x) => x.id === fid);
    if (!f || !f.pilot) continue;
    const parts: AllyInput["parts"] = {};
    for (const s of SLOTS) {
      const p = partByUid(c, f.slots[s]);
      if (p) parts[s] = { def: p.def, hp: p.hp, uid: p.uid };
    }
    allies.push({ id: `a_${f.id}`, name: f.name, pilotId: f.pilot, parts, frameId: f.id });
  }
  const seed = (c.seed * 31 + c.stats.battles * 7919 + c.day) >>> 0;
  c.stats.battles++;
  const b = createBattle(m, allies, c.pilots, seed, c.difficulty);
  for (const u of b.units) {
    if (u.ai !== "boss" || !u.parts.back) continue;
    if (c.flags.echo_horn) u.parts.back = { ...u.parts.back, def: "back_horn_mended", hp: part("back_horn_mended").armor };
  }
  if (c.flags.eda_hesitates && missionId === "pass") b.ringLimit = TERMS.edaRings;
  if (missionId === "pass") b.gateHp = gateHp(c);
  if (missionId === "pass" && c.flags.pass_rested) b.rested = true;
  b.tideGap = node(c.node).x - c.tide;
  for (const i of b.gate ?? []) b.pillarHp[i] = b.gateHp ?? GATE_HP;
  pressTide(b, battlePress(c, missionId));
  return b;
}

const XP_RANK = [0, 4, 9];
export const MAX_RANK = XP_RANK.length;

export const canGrow = (p: Pilot | undefined): p is Pilot => !!p && p.alive && p.rank < MAX_RANK;
export const nextRankXp = (p: Pilot): number | undefined => XP_RANK[p.rank];
export const injuryDays = (p: Pilot) => INJURY_DAYS - (p.traits.includes("sturdy") ? TRAIT_VALUE.sturdy : 0);

export const promoted = (c: Campaign): Pilot[] => Object.values(c.pilots).filter((p) => p.alive && owedTraits(p) > 0);

export function gainXp(p: Pilot, n: number): { gain: number; rankUp: boolean } {
  if (!canGrow(p)) return { gain: 0, rankUp: false };
  const before = p.rank;
  p.xp += n;
  while (p.rank < MAX_RANK && p.xp >= XP_RANK[p.rank]!) p.rank++;
  const rankUp = p.rank > before;
  return { gain: n, rankUp };
}

const robbed = (b: Battle) =>
  b.units.filter((u) => u.side === "enemy" && (u.state === "out" || u.state === "active")).flatMap((u) => u.cargo);

export function finishBattle(c: Campaign, b: Battle): MissionReport {
  delete c.flags.pushed;
  const brought: string[] = [];
  const lost: string[] = [];
  const pilotsLost: string[] = [];
  const xp: MissionReport["xp"] = [];
  const keep = new Set<string>();
  for (const u of b.units) {
    if (u.side !== "ally") continue;
    const f = c.frames.find((x) => x.id === u.frameId);
    if (u.foot) {
      const p = u.pilotId ? c.pilots[u.pilotId] : undefined;
      if (p && u.state === "out") {
        p.injury = injuryDays(p);
        brought.push(`${p.name}（負傷）`);
      }
      continue;
    }
    if (u.state === "out") {
      for (const s of SLOTS) {
        const ps = u.parts[s];
        if (ps?.uid) {
          const inst = partByUid(c, ps.uid);
          if (inst) {
            inst.hp = ps.hp;
            keep.add(ps.uid);
          }
        }
      }
      for (const cg of u.cargo) {
        if (cg.tag) c.flags[cg.tag] = true;
        switch (cg.kind) {
          case "part": {
            const existing = cg.uid ? partByUid(c, cg.uid) : undefined;
            if (existing) {
              existing.hp = cg.hp;
              keep.add(existing.uid);
              if (f) for (const s of SLOTS) if (f.slots[s] === existing.uid) delete f.slots[s];
            } else keep.add(addPart(c, cg.def, cg.hp).uid);
            brought.push(part(cg.def).name);
            break;
          }
          case "supply":
            c.res[cg.what] += cg.amount;
            brought.push(`${cg.what === "provisions" ? "糧" : "資材"}${cg.amount}`);
            break;
          case "relic":
            if (!c.relics.includes(cg.id)) c.relics.push(cg.id);
            c.flags[`got_${cg.id}`] = true;
            brought.push(RELIC_NAME[cg.id] ?? "遺物");
            break;
          case "person":
            c.flags[`saved_${cg.id}`] = true;
            rescue(c, cg.name);
            if (u.pilotId) c.flags[`rescuer_${cg.id}`] = u.pilotId;
            if (cg.id !== "eda" && cg.id !== "nana") c.res.people += 1;
            brought.push(cg.name);
            break;
          case "pilot": {
            const p = c.pilots[cg.pilotId];
            if (p) {
              p.injury = injuryDays(p);
              brought.push(`${p.name}（負傷）`);
            }
            break;
          }
        }
      }
    } else if (f) {
      lost.push(`${f.name}（${u.state === "stone" ? "潮に呑まれた" : u.state === "down" ? "倒れた" : "戦場に残した"}）`);
    }
  }
  const recovered: string[] = [];
  const peopleLost = (b.peopleLost ?? []).map((n) => `${n}（潮に呑まれた）`);
  for (const pk of b.pickups)
    for (const it of pk.items) {
      if (it.kind === "person") {
        peopleLost.push(`${it.name}（連れ出せなかった）`);
        continue;
      }
      if (it.kind !== "part" || !it.uid || keep.has(it.uid)) continue;
      const inst = partByUid(c, it.uid);
      if (!inst) continue;
      inst.hp = 0;
      keep.add(it.uid);
      recovered.push(part(it.def).name);
    }
  for (const u of b.units)
    if (u.side === "ally" && u.state === "stone")
      for (const cg of u.cargo) if (cg.kind === "person") peopleLost.push(`${cg.name}（潮に呑まれた）`);
  lost.push(...peopleLost);
  const allyUids = new Set<string>();
  for (const u of b.units) if (u.side === "ally") for (const s of SLOTS) if (u.parts[s]?.uid) allyUids.add(u.parts[s]!.uid!);
  for (const uid of allyUids)
    if (!keep.has(uid)) {
      c.parts = c.parts.filter((p) => p.uid !== uid);
      for (const f of c.frames) for (const s of SLOTS) if (f.slots[s] === uid) delete f.slots[s];
    }
  for (const [id, bp] of Object.entries(b.pilots)) {
    const p = c.pilots[id];
    if (!p) continue;
    if (p.alive && !bp.alive) {
      p.alive = false;
      pilotsLost.push(p.name);
      for (const f of c.frames) if (f.pilot === id) f.pilot = null;
    }
  }
  for (const u of b.units) {
    if (u.side !== "ally" || !u.pilotId || u.foot) continue;
    const p = c.pilots[u.pilotId];
    if (!p || !p.alive) continue;
    xp.push({ pilot: p.id, ...gainXp(p, 2 + u.kills + (u.state === "out" ? 1 : 0)) });
  }
  for (const it of robbed(b)) if (it.kind === "relic") c.flags[`robbed_${it.id}`] = true;
  if (b.mission === "pass" && c.frames.some((f) => operable(c, f) && !b.units.some((u) => u.frameId === f.id))) c.flags.pass_reserve = true;
  if (b.mission === "pass")
    for (const u of b.units)
      if (u.side === "ally" && !u.foot && u.frameId && u.state !== "out") {
        c.flags[`left_${u.frameId}`] = true;
        c.flags[`fell_pass_${u.name}`] = true;
      }
  if (b.units.some((u) => u.ai === "boss" && u.state === "down")) c.flags.serpent_down = true;
  if (b.units.some((u) => u.ai === "boss" && u.parts.back && u.parts.back.hp <= 0)) c.flags.horn_broken = true;
  c.stats.actions += b.stats.actions;
  c.stats.shots += b.stats.shots;
  c.stats.hits += b.stats.hits;
  c.stats.turns += b.turn;
  const pursuit: string[] = [];
  const pu = pursuers(b);
  c.tide += pursuitTide(pu);
  if (pu.beasts) {
    pursuit.push(`残した${pu.names}が母脚の跡を潮へ伝えた。潮が${tideDays(c, pu.beasts * PURSUIT_TIDE)}日ぶん近づいた`);
  }
  if (pu.boss) {
    pursuit.push(`角の折れていない白蛇が背後で鳴いた。潮が${tideDays(c, PURSUIT_BOSS)}日ぶん近づいた`);
    if (b.units.some((u) => u.side === "ally" && !u.foot && u.state === "out")) {
      const toll = Math.min(c.res.people, TERMS.hornToll);
      c.res.people -= toll;
      c.flags.horn_toll = true;
      pursuit.push(`角に招かれた潮が母脚の最後尾に届き、${toll}人が呑まれた`);
    }
  }
  if (pu.raiders) {
    const food = Math.min(c.res.provisions, pu.raiders * PURSUIT_FOOD);
    c.res.provisions -= food;
    pursuit.push(
      food > 0
        ? `残した野盗${pu.raiders}人が後をつけ、夜のうちに糧を${food}盗んだ`
        : `残した野盗${pu.raiders}人が後をつけてきたが、盗む糧はもう無かった`,
    );
    if (trails(c, b.mission)) {
      pursuit.push(trailNote(c, pu.raiders));
      c.flags.trailing_raiders = Number(c.flags.trailing_raiders ?? 0) + pu.raiders;
    }
  }
  const report: MissionReport = {
    mission: b.mission,
    result: b.result,
    brought,
    recovered,
    lost,
    pilotsLost,
    turns: b.turn,
    actions: b.stats.actions,
    xp,
    pursuit,
  };
  c.flags[`done_${b.mission}`] = true;
  if (b.units.some((u) => u.side === "ally" && !u.foot && u.state === "out")) c.flags[`escaped_${b.mission}`] = true;
  c.journal.push({
    day: c.day,
    text:
      [
        `${mission(b.mission).name}：${brought.length ? brought.join("、") + "を持ち帰った" : "何も持ち帰れなかった"}`,
        recovered.length ? `回収班が${recovered.join("、")}を引き揚げた` : "",
        lost.length ? `${lost.join("、")}を失った` : "",
        ...pursuit,
      ]
        .filter(Boolean)
        .join("。") + "。",
  });
  return report;
}

export function repairCost(c: Campaign, uid: string): number {
  const p = partByUid(c, uid);
  if (!p) return 0;
  const miss = part(p.def).armor - p.hp;
  return Math.ceil(miss / 2);
}

export function repair(c: Campaign, uid: string): boolean {
  const p = partByUid(c, uid);
  if (!p) return false;
  const cost = repairCost(c, uid);
  if (cost <= 0 || c.res.scrap < cost) return false;
  c.res.scrap -= cost;
  p.hp = part(p.def).armor;
  return true;
}

export function mount(c: Campaign, frameId: string, slot: Slot, uid: string | null): string | null {
  const f = c.frames.find((x) => x.id === frameId);
  if (!f) return "機体が無い";
  if (uid) {
    const p = partByUid(c, uid);
    if (!p) return "部品が無い";
    const d = part(p.def);
    const ok = d.slot === slot || ((slot === "armL" || slot === "armR") && (d.slot === "armL" || d.slot === "armR"));
    if (!ok) return "その場所には付かない";
    for (const g of c.frames) for (const s of SLOTS) if (g.slots[s] === uid) delete g.slots[s];
    f.slots[slot] = uid;
  } else delete f.slots[slot];
  return null;
}

export const FRAME_NAMES = ["クグイ", "モズ", "シギ", "ツバメ", "カケス"];

function buildFrameFrom(c: Campaign, defs: string[]): FrameBuild {
  const f = emptyFrame(c);
  for (const d of defs) f.slots[part(d).slot] = addPart(c, d).uid;
  return f;
}

function emptyFrame(c: Campaign): FrameBuild {
  const name = FRAME_NAMES.find((n) => !c.frames.some((f) => f.name === n)) ?? `殻${c.frames.length + 1}`;
  const f: FrameBuild = { id: `f${++c.uid}`, name, slots: {}, pilot: null };
  c.frames.push(f);
  return f;
}

export function echoNotes(e: Echo, cycle: number): string[] {
  const out: string[] = [];
  if (cycle < 2) out.push("南の旧道が開く。昔の渡りの祠が残り、潮守がうろつく道");
  if (e.horn)
    out.push(
      `角を折ったので、白蛇の角は塩で継がれて固くなる（装甲${part("back_horn").armor}→${part("back_horn_mended").armor}）。門を崩すほうが楽になる`,
    );
  else if (!e.shellless) out.push(`門を崩して抜けたので、塩の門が厚く盛られる（耐久${GATE_HP}→${ECHO_GATE_HP}）。角を折るほうが楽になる`);
  if (e.shellless) out.push("峠で殻を失ったので、前哨の倉に組みかけの殻が残っている。最初の朝からソウの殻が出せる");
  if (e.rescued.includes("潮見のオト")) out.push("潮見のオトを救ったので、オトが灯台ではなく前哨で待ち、最初から乗る");
  if (e.rescued.some((n) => n.startsWith("ニレの集落"))) out.push("ニレの集落を乗せたので、集落の人々が自分たちの糧を持って待っている");
  return out;
}

export function buildFrame(c: Campaign): FrameBuild | null {
  const spare = spareParts(c);
  const core = spare.find((p) => part(p.def).slot === "core");
  const legs = spare.find((p) => part(p.def).slot === "legs");
  if (!core || !legs) return null;
  const name = FRAME_NAMES.find((n) => !c.frames.some((f) => f.name === n)) ?? `殻${c.frames.length + 1}`;
  const f: FrameBuild = { id: `f${++c.uid}`, name, slots: { core: core.uid, legs: legs.uid }, pilot: null };
  c.frames.push(f);
  return f;
}

export function jettison(c: Campaign, what: { uid?: string; provisions?: number; scrap?: number; relic?: string }) {
  if (what.uid) {
    c.parts = c.parts.filter((p) => p.uid !== what.uid);
    for (const f of c.frames) for (const s of SLOTS) if (f.slots[s] === what.uid) delete f.slots[s];
  }
  if (what.provisions) c.res.provisions = Math.max(0, c.res.provisions - what.provisions);
  if (what.scrap) c.res.scrap = Math.max(0, c.res.scrap - what.scrap);
  if (what.relic) {
    c.relics = c.relics.filter((r) => r !== what.relic);
    c.flags[`dropped_${what.relic}`] = true;
  }
}

export function scrapValue(c: Campaign, uid: string): number {
  const p = partByUid(c, uid);
  if (!p) return 0;
  const d = part(p.def);
  if (!d.value) return 0;
  return Math.max(1, Math.round((d.value * (1 + p.hp / d.armor)) / 2));
}

export function dismantle(c: Campaign, uid: string): number {
  if (mountedUids(c).has(uid)) return 0;
  const v = scrapValue(c, uid);
  if (!v) return 0;
  c.parts = c.parts.filter((p) => p.uid !== uid);
  c.res.scrap += v;
  return v;
}

export const FORGE_COST = 10;

export function forgeCore(c: Campaign): PartInst | null {
  if (c.res.scrap < FORGE_COST) return null;
  c.res.scrap -= FORGE_COST;
  return addPart(c, "core_old");
}

export function shellsPossible(c: Campaign): number {
  const count = (s: Slot) => c.parts.filter((p) => part(p.def).slot === s).length;
  return Math.min(count("core"), count("legs"));
}

export function shellsNeeded(c: Campaign): number {
  return Math.min(2, Object.values(c.pilots).filter((p) => p.alive).length);
}

export function muster(c: Campaign): boolean {
  if (deployable(c).length) return true;
  const fit = Object.values(c.pilots)
    .filter((p) => p.alive)
    .sort((a, b) => a.injury - b.injury)[0];
  if (!fit) return false;
  let f = c.frames.find((x) => operable(c, x));
  if (!f) {
    const core = c.parts.filter((p) => part(p.def).slot === "core" && p.hp > 0).sort((a, b) => b.hp - a.hp)[0];
    const legs = c.parts.filter((p) => part(p.def).slot === "legs").sort((a, b) => b.hp - a.hp)[0];
    if (!core || !legs) return false;
    f = c.frames.find((x) => x.slots.core === core.uid) ?? c.frames[0] ?? emptyFrame(c);
    mount(c, f.id, "core", core.uid);
    mount(c, f.id, "legs", legs.uid);
  }
  if (fit.injury > 0) {
    fit.injury = 0;
    c.flags.pushed = fit.id;
    c.journal.push({ day: c.day, text: `動ける乗り手がいない。${fit.name}が怪我をおして${f.name}に乗った。` });
  }
  assignPilot(c, f.id, fit.id);
  return true;
}

export const passed = (c: Campaign): boolean => !!(c.flags.escaped_pass || c.flags.pass_failed);

export function canCobble(c: Campaign): boolean {
  if (passed(c)) return false;
  return shellsPossible(c) < shellsNeeded(c) || (c.stage.t === "deploy" && !c.frames.some((f) => operable(c, f)));
}

export function cobble(c: Campaign): FrameBuild | null {
  return canCobble(c) ? beamFrame(c) : null;
}

export const beamsLeft = (c: Campaign): boolean => HOLD_BASE - (Number(c.flags.cobbled ?? 0) + 1) * BEAM_HOLD >= HOLD_FLOOR;

export function idlePilot(c: Campaign): Pilot | undefined {
  const seated = new Set(c.frames.filter((x) => operable(c, x)).map((x) => x.pilot));
  return Object.values(c.pilots).find((p) => p.alive && p.injury === 0 && !seated.has(p.id));
}

export function beamFrame(c: Campaign): FrameBuild {
  const idle = c.frames.filter((x) => !operable(c, x));
  const f = idle.sort((a, b) => Object.keys(b.slots).length - Object.keys(a.slots).length)[0] ?? emptyFrame(c);
  const fill = (s: Slot, beam: string) => {
    const cur = partByUid(c, f.slots[s]);
    if (cur && (s !== "core" || cur.hp > 0)) return;
    const spare = spareParts(c).find((p) => part(p.def).slot === s && p.hp > 0);
    f.slots[s] = (spare ?? addPart(c, beam)).uid;
  };
  fill("core", "core_beam");
  fill("legs", "legs_beam");
  const armed = (["armR", "armL"] as Slot[]).some((s) => {
    const p = partByUid(c, f.slots[s]);
    return !!p && p.hp > 0 && !!part(p.def).weapon;
  });
  if (!armed) f.slots.armR = addPart(c, "arm_rivet").uid;
  const pilot = f.pilot ? c.pilots[f.pilot] : undefined;
  if (!pilot?.alive || pilot.injury > 0) {
    const seated = new Set(c.frames.filter((x) => x !== f && operable(c, x)).map((x) => x.pilot));
    const free = Object.values(c.pilots).filter((p) => p.alive && !seated.has(p.id));
    const sub = free.find((p) => p.injury === 0) ?? free[0];
    if (sub) assignPilot(c, f.id, sub.id);
  }
  c.flags.cobbled = Number(c.flags.cobbled ?? 0) + 1;
  c.flags.no_repair_tonight = true;
  c.journal.push({ day: c.day, text: `母脚の梁を外し、${f.name}を組んだ。母脚に積める量が減った。` });
  return f;
}

export function assignPilot(c: Campaign, frameId: string, pilotId: string | null) {
  for (const f of c.frames) if (pilotId && f.pilot === pilotId) f.pilot = null;
  const f = c.frames.find((x) => x.id === frameId);
  if (f) f.pilot = pilotId;
}
