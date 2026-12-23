import { PILOTS } from "../data/roster.ts";
import { node } from "../data/route.ts";
import { part } from "../data/parts.ts";
import { mission } from "../data/missions.ts";
import { RELICS } from "../data/relics.ts";
import { SIGHT_BASE } from "../data/rules.ts";
import { RELIC_NAME } from "./battle.ts";
import {
  TERMS,
  addPart,
  beamFrame,
  beamsLeft,
  idlePilot,
  passed,
  canGrow,
  consumption,
  decoyWorks,
  crewRepair,
  gainXp,
  gateHp,
  operable,
  overloaded,
  fmtDays,
  daysUntilCaught,
  tidePerDay,
  dismantle,
  scrapValue,
  holdCapacity,
  holdWeight,
  rescue,
  jettison,
  mountedUids,
  passDays,
  spareParts,
  type Campaign,
  type Flag,
} from "./campaign.ts";
import type { Pilot, Slot } from "./types.ts";

export type Cond =
  | { flag: string; is?: Flag }
  | { not: Cond }
  | { relic: string }
  | { scrap: number }
  | { alive: string }
  | { seated: string }
  | { lostPilot: true }
  | { visited: string }
  | { day: number }
  | { margin: number }
  | { provisions: number }
  | { heavy: number }
  | { spare: true | "value" | "sound" }
  | { soundLegs: true }
  | { hasPart: string }
  | { damaged: true | "broken" }
  | { injured: true }
  | { spareBeam: true }
  | { decoyWorks: true }
  | { canGrow: string }
  | { reached: string }
  | { swallowed: string }
  | { shell: string }
  | { passed: boolean }
  | { all: Cond[] }
  | { any: Cond[] };

export type Effect = {
  set?: Record<string, Flag>;
  give?: { provisions?: number; scrap?: number; people?: number };
  join?: string;
  frame?: { name: string; parts: Partial<Record<Slot, string>>; pilot: string };
  drop?: string;
  tide?: number;
  tideMargin?: number;
  days?: number;
  journal?: string;
  part?: { def: string; hp: number };
  crew?: number;
  repairAll?: "worn" | "broken";
  scrapHeaviest?: boolean;
  dropHeaviest?: boolean;
  xp?: { pilot: string; n: number };
  aim?: { pilot: string; n: number };
  relic?: string;
  sellSpares?: number;
  wearSpares?: number;
  heal?: boolean;
  rescue?: string;
  halfDay?: boolean;
  wearLegs?: number;
  beamShell?: boolean;
};

export type Step =
  | { s: string; t: string }
  | { choice: { label: string; if?: Cond; why?: string; then: Step[] }[] }
  | { if: Cond; then: Step[]; else?: Step[] }
  | { do: Effect }
  | { battle: string }
  | { end: "hub" | "route" | "demoEnd" };

export type Scene = { id: string; bg: string; steps: Step[] };

export type Op =
  | { op: "say"; s: string; t: string }
  | { op: "choice"; options: { label: string; if?: Cond; why?: string; to: number }[] }
  | { op: "jumpUnless"; cond: Cond; to: number }
  | { op: "jump"; to: number }
  | { op: "do"; effect: Effect }
  | { op: "battle"; mission: string }
  | { op: "end"; to: "hub" | "route" | "demoEnd" };

export function compile(steps: Step[]): Op[] {
  const ops: Op[] = [];
  const emit = (list: Step[]) => {
    for (const st of list) {
      if ("s" in st) ops.push({ op: "say", s: st.s, t: st.t });
      else if ("do" in st) ops.push({ op: "do", effect: st.do });
      else if ("battle" in st) ops.push({ op: "battle", mission: st.battle });
      else if ("end" in st) ops.push({ op: "end", to: st.end });
      else if ("if" in st) {
        const j = ops.length;
        ops.push({ op: "jumpUnless", cond: st.if, to: -1 });
        emit(st.then);
        if (st.else) {
          const jEnd = ops.length;
          ops.push({ op: "jump", to: -1 });
          (ops[j] as { to: number }).to = ops.length;
          emit(st.else);
          (ops[jEnd] as { to: number }).to = ops.length;
        } else (ops[j] as { to: number }).to = ops.length;
      } else if ("choice" in st) {
        const c: Op = { op: "choice", options: [] };
        ops.push(c);
        const ends: number[] = [];
        for (const o of st.choice) {
          c.options.push({ label: o.label, if: o.if, why: o.why, to: ops.length });
          emit(o.then);
          ends.push(ops.length);
          ops.push({ op: "jump", to: -1 });
        }
        for (const e of ends) (ops[e] as { to: number }).to = ops.length;
      }
    }
  };
  emit(steps);
  return ops;
}

export function test(c: Campaign, cond: Cond): boolean {
  if ("flag" in cond) return cond.is === undefined ? !!c.flags[cond.flag] : c.flags[cond.flag] === cond.is;
  if ("not" in cond) return !test(c, cond.not);
  if ("relic" in cond) return c.relics.includes(cond.relic);
  if ("scrap" in cond) return c.res.scrap >= cond.scrap;
  if ("alive" in cond) return !!c.pilots[cond.alive]?.alive;
  if ("seated" in cond) return c.frames.some((f) => f.pilot === cond.seated);
  if ("lostPilot" in cond) return Object.values(c.pilots).some((p) => !p.alive);
  if ("visited" in cond) return c.visited.includes(cond.visited);
  if ("day" in cond) return c.day >= cond.day;
  if ("margin" in cond) return daysUntilCaught(c) >= cond.margin;
  if ("provisions" in cond) return c.res.provisions >= cond.provisions;
  if ("heavy" in cond) return holdWeight(c) >= holdCapacity(c) * cond.heavy;
  if ("spare" in cond) return spareParts(c).some((p) => cond.spare === true || (cond.spare === "value" ? part(p.def).value > 0 : p.hp > 1));
  if ("soundLegs" in cond) return soundLegs(c).length > 0;
  if ("hasPart" in cond) return c.parts.some((p) => p.def === cond.hasPart);
  if ("damaged" in cond) {
    const m = mountedUids(c);
    return c.parts.some((p) => m.has(p.uid) && (p.hp > 0 || cond.damaged === "broken") && p.hp < part(p.def).armor);
  }
  if ("injured" in cond) return Object.values(c.pilots).some((p) => p.alive && p.injury > 0);
  if ("spareBeam" in cond) return !!idlePilot(c) && beamsLeft(c);
  if ("decoyWorks" in cond) return decoyWorks(c);
  if ("canGrow" in cond) return !!learner(c, cond.canGrow);
  if ("reached" in cond) return node(c.node).x >= node(cond.reached).x;
  if ("swallowed" in cond) return c.tide >= node(cond.swallowed).x;
  if ("shell" in cond) return c.frames.some((f) => (cond.shell === "any" || f.name === cond.shell) && operable(c, f));
  if ("passed" in cond) return passed(c) === cond.passed;
  if ("all" in cond) return cond.all.every((x) => test(c, x));
  return cond.any.some((x) => test(c, x));
}

export const soundLegs = (c: Campaign) => {
  const legs = new Set(c.frames.map((f) => f.slots.legs));
  return c.parts.filter((p) => legs.has(p.uid) && p.hp > 1);
};

export function learner(c: Campaign, who: string): Pilot | undefined {
  if (who !== "junior") return canGrow(c.pilots[who]) ? c.pilots[who] : undefined;
  return Object.values(c.pilots)
    .filter(canGrow)
    .sort((a, b) => a.xp - b.xp)[0];
}

export function lacking(c: Campaign, cond: Cond): string[] {
  if (test(c, cond)) return [];
  if ("scrap" in cond) return [`資材が${cond.scrap}要る（いま${c.res.scrap}）`];
  if ("provisions" in cond) return [`糧が${cond.provisions}要る（いま${c.res.provisions}）`];
  if ("relic" in cond) return [`${RELIC_NAME[cond.relic] ?? "遺物"}を積んでいない`];
  if ("spare" in cond)
    return [cond.spare === "value" ? "売れる予備の部位が無い" : cond.spare === "sound" ? "覆いの残る予備の部位が無い" : "予備の部位が無い"];
  if ("spareBeam" in cond) return [idlePilot(c) ? "外せる梁がもう無い" : "殻に乗っていない、動ける乗り手がいない"];
  if ("decoyWorks" in cond) return ["後から来る潮守がいない"];
  if ("injured" in cond) return ["負傷した乗り手がいない"];
  if ("canGrow" in cond) return [`${PILOTS[cond.canGrow]?.name ?? "乗り手"}に教えることがもう無い`];
  if ("soundLegs" in cond) return ["支えられる脚の殻が無い"];
  if ("hasPart" in cond) return [`${part(cond.hasPart).name}が無い`];
  if ("damaged" in cond) return ["傷んだ部位が無い"];
  if ("alive" in cond) return [`${PILOTS[cond.alive]?.name ?? "乗り手"}がいない`];
  if ("margin" in cond) return [`潮まで${cond.margin}日の間が要る（いま${fmtDays(daysUntilCaught(c))}日）`];
  if ("all" in cond) return cond.all.flatMap((x) => lacking(c, x));
  return [];
}

function supplied(c0: Campaign, cond: Cond): Campaign {
  const c = structuredClone(c0);
  const raise = (x: Cond) => {
    if ("scrap" in x) c.res.scrap = Math.max(c.res.scrap, x.scrap);
    else if ("provisions" in x) c.res.provisions = Math.max(c.res.provisions, x.provisions);
    else if ("all" in x) x.all.forEach(raise);
  };
  raise(cond);
  return c;
}

export function applyEffect(c: Campaign, e: Effect): string[] {
  const notes: string[] = [];
  if (e.set) Object.assign(c.flags, e.set);
  if (e.rescue) rescue(c, fill(c, e.rescue, { ops: [], pc: 0, effect: e }));
  if (e.give) {
    for (const [k, v] of Object.entries(e.give) as [keyof typeof c.res, number][]) c.res[k] = Math.max(0, c.res[k] + v);
  }
  if (e.join && PILOTS[e.join] && !c.pilots[e.join]) c.pilots[e.join] = structuredClone(PILOTS[e.join]!);
  if (e.frame) {
    const slots: Partial<Record<Slot, string>> = {};
    for (const [s, d] of Object.entries(e.frame.parts) as [Slot, string][]) slots[s] = addPart(c, d, part(d).armor).uid;
    c.frames.push({ id: `f${++c.uid}`, name: e.frame.name, slots, pilot: e.frame.pilot });
  }
  if (e.drop) jettison(c, { relic: e.drop });
  if (e.tide) c.tide += e.tide;
  if (e.halfDay) c.tide += tidePerDay(c) * 0.5;
  if (e.wearLegs) {
    const worn = soundLegs(c);
    for (const legs of worn) legs.hp = Math.max(1, legs.hp - e.wearLegs);
    if (worn.length) notes.push(`殻${worn.length}機の脚の装甲が減った`);
  }
  if (e.tideMargin !== undefined) c.tide = Math.max(c.tide, node(c.node).x - e.tideMargin * tidePerDay(c));
  if (e.days) notes.push(...passDays(c, e.days));
  if (e.part) addPart(c, e.part.def, e.part.hp);
  if (e.crew) c.flags.crew = Number(c.flags.crew ?? 0) + e.crew;
  if (e.repairAll) {
    const m = mountedUids(c);
    for (const p of c.parts) if (m.has(p.uid) && (p.hp > 0 || e.repairAll === "broken")) p.hp = part(p.def).armor;
  }
  if (e.scrapHeaviest || e.dropHeaviest) {
    const heavy = spareParts(c)
      .filter((p) => !e.scrapHeaviest || scrapValue(c, p.uid) > 0)
      .sort((a, b) => part(b.def).weight - part(a.def).weight)[0];
    if (heavy) {
      if (e.scrapHeaviest) notes.push(`${part(heavy.def).name}を資材${dismantle(c, heavy.uid)}に変えた`);
      else {
        jettison(c, { uid: heavy.uid });
        notes.push(`${part(heavy.def).name}を捨てた`);
      }
    }
  }
  if (e.xp) {
    const p = learner(c, e.xp.pilot);
    if (p) gainXp(p, e.xp.n);
  }
  if (e.aim) {
    const p = c.pilots[e.aim.pilot];
    if (p) p.aim += e.aim.n;
  }
  if (e.relic && !c.relics.includes(e.relic)) c.relics.push(e.relic);
  if (e.heal) {
    const hurt = Object.values(c.pilots).filter((p) => p.alive && p.injury > 0);
    for (const p of hurt) p.injury = 0;
    if (hurt.length) notes.push(`${hurt.map((p) => p.name).join("、")}の傷が癒えた`);
  }
  if (e.wearSpares) {
    const worn = spareParts(c).filter((sp) => sp.hp > 1);
    for (const sp of worn) sp.hp = Math.max(1, sp.hp - e.wearSpares);
    if (worn.length) notes.push(`予備の部位${worn.length}つの装甲が${e.wearSpares}減った`);
  }
  if (e.sellSpares) {
    const spares = spareParts(c).filter((sp) => part(sp.def).value > 0);
    for (const sp of spares) jettison(c, { uid: sp.uid });
    c.res.provisions += spares.length * e.sellSpares;
    if (spares.length) notes.push(`予備の部位${spares.length}つを糧${spares.length * e.sellSpares}に換えた`);
  }
  if (e.beamShell) notes.push(`${beamFrame(c).name}を組んだ`);
  if (e.journal) c.journal.push({ day: c.day, text: fill(c, e.journal, { ops: [], pc: 0, effect: e }) });
  return notes;
}

const cache = new Map<string, Op[]>();
let sceneLookup: (id: string) => Scene = () => {
  throw new Error("scenes not set");
};
export function setScenes(f: (id: string) => Scene) {
  sceneLookup = f;
  cache.clear();
}
export function sceneOps(id: string): Op[] {
  let ops = cache.get(id);
  if (!ops) {
    ops = compile(sceneLookup(id).steps);
    cache.set(id, ops);
  }
  return ops;
}
export function sceneBg(id: string) {
  return sceneLookup(id).bg;
}

const DIGITS = "〇一二三四五六七八九";
export function kanji(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n >= 100) return String(n);
  if (n < 10) return DIGITS[n]!;
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${t > 1 ? DIGITS[t] : ""}十${o ? DIGITS[o] : ""}`;
}

export const nextCycle = (meta: { cycle?: number }): number => Math.max(1, meta.cycle ?? 1) + 1;
export const cycleLabel = (cycle: number): string => `${kanji(cycle)}周目を始める`;

type GiveKey = "provisions" | "scrap" | "people";

function amount(c: Campaign, e: Effect, key: string): number | string | undefined {
  if (key === "provisions" || key === "scrap" || key === "people") return e.give?.[key] === undefined ? undefined : Math.abs(e.give[key]!);
  if (key === "xp") return e.xp?.n;
  if (key === "aim") return e.aim && Math.abs(e.aim.n);
  if (key === "tide") return e.tide === undefined ? undefined : fmtDays(e.tide / tidePerDay(c));
  const v = (e as Record<string, unknown>)[key];
  return typeof v === "number" ? v : undefined;
}

function effectAt(c: Campaign, ops: Op[], from: number, key: string, dir: 1 | -1): number | string {
  for (let i = from; i >= 0 && i < ops.length; i += dir) {
    const op = ops[i]!;
    if (op.op !== "do") continue;
    const v = amount(c, op.effect, key);
    if (v !== undefined) return v;
  }
  throw new Error(`no ${key} ${dir > 0 ? "after" : "before"} ${from}`);
}

function choiceAt(ops: Op[], pc: number): number {
  for (let i = pc; i < ops.length; i++) if (ops[i]!.op === "choice") return i;
  throw new Error(`no choice after ${pc}`);
}

export type Where = { ops: Op[]; pc: number; effect?: Effect };

function token(c: Campaign, key: string, arg: string, at?: Where): number | string {
  switch (key) {
    case "people":
      return c.res.people;
    case "do":
    case "done": {
      const local = at?.effect && amount(c, at.effect, arg);
      if (local !== undefined) return local;
      if (!at) throw new Error(`{${key}:${arg}} needs a place`);
      return effectAt(c, at.ops, key === "do" ? at.pc + 1 : at.pc - 1, arg, key === "do" ? 1 : -1);
    }
    case "gave": {
      const [scene, k] = arg.split(".");
      return effectAt(c, sceneOps(scene!), 0, k!, 1);
    }
    case "eat": {
      if (!at) throw new Error("{eat} needs a place");
      const after = dryRun(c, at.ops, choiceAt(at.ops, at.pc), Number(arg));
      return consumption(after);
    }
    case "relic":
      if (!RELICS[arg]) throw new Error(`relic ${arg}`);
      return RELICS[arg].carry;
    case "sight":
      return arg === "base" ? SIGHT_BASE : SIGHT_BASE + (part(arg).tideSight ?? 0);
    case "pull":
      return (part(arg).tidePull ?? 0).toFixed(2);
    case "route":
      return node(arg).days ?? 1;
    case "trip":
      return Number(c.flags.trip_days ?? node(c.node).days ?? 1);
    case "term":
      if (!(arg in TERMS)) throw new Error(`term ${arg}`);
      return TERMS[arg as keyof typeof TERMS];
    case "days":
      return fmtDays(Number(arg) / tidePerDay(c));
    case "shots": {
      const w = part(arg).weapon;
      if (!w) throw new Error(`weapon ${arg}`);
      return Math.ceil(gateHp(c) / w.dmg);
    }
    case "foes": {
      const [m, type] = arg.split(".");
      return mission(m!).enemies.filter((e) => e.type === type).length;
    }
  }
  throw new Error(`unknown token {${key}}`);
}

export function fill(c: Campaign, text: string, at?: Where): string {
  return text.replace(/\{(#?)([a-z]+)(?::([\w.]+))?\}/g, (_m, digits: string, key: string, arg = "") => {
    const v = token(c, key, arg, at);
    return typeof v === "number" && !digits ? kanji(v) : String(v);
  });
}

function branchEnd(ops: Op[], at: number): number {
  const op = ops[at];
  if (op?.op !== "choice") throw new Error(`not a choice at ${at}`);
  const next = op.options[1]!.to - 1;
  return (ops[next] as { to: number }).to;
}

export function dryRun(c0: Campaign, ops: Op[], at: number, index: number): Campaign {
  const op = ops[at];
  if (op?.op !== "choice") throw new Error(`not a choice at ${at}`);
  const c = structuredClone(c0);
  const end = branchEnd(ops, at);
  let pc = op.options[index]!.to;
  for (let guard = 0; guard < 500 && pc !== end; guard++) {
    const o = ops[pc];
    if (!o || o.op === "choice" || o.op === "battle" || o.op === "end") break;
    if (o.op === "jumpUnless") pc = test(c, o.cond) ? pc + 1 : o.to;
    else if (o.op === "jump") pc = o.to;
    else {
      if (o.op === "do") applyEffect(c, o.effect);
      pc++;
    }
  }
  return c;
}

const sign = (n: number) => (n > 0 ? `＋${n}` : `−${-n}`);

function armor(c: Campaign, uids: Set<string>): number {
  return c.parts.filter((p) => uids.has(p.uid)).reduce((a, p) => a + p.hp, 0);
}

export function outcome(a: Campaign, b: Campaign): string[] {
  const out: string[] = [];
  if (b.day > a.day) out.push(`${b.day - a.day}日が過ぎる`);
  const names: Record<GiveKey, string> = { people: "人", provisions: "糧", scrap: "資材" };
  const eaten = consumption(a) === consumption(b) && b.res.provisions > 0 ? consumption(a) * (b.day - a.day) : 0;
  const found = b.res.provisions - a.res.provisions + eaten;
  for (const k of ["people", "provisions", "scrap"] as GiveKey[])
    if (k === "provisions" && eaten && found > 0)
      out.push(`糧${found === eaten ? "±0" : sign(found - eaten)}（得る${found}、食べる${eaten}）`);
    else if (b.res[k] !== a.res[k]) out.push(`${names[k]}${sign(b.res[k] - a.res[k])}`);
  if (consumption(b) !== consumption(a)) out.push(`糧の減り 一日${consumption(a)}→${consumption(b)}`);
  for (const id of Object.keys(b.pilots)) if (!a.pilots[id]) out.push(`${b.pilots[id]!.name}が加わる`);
  if (b.frames.length !== a.frames.length) out.push(`殻${sign(b.frames.length - a.frames.length)}`);
  for (const [id, p] of Object.entries(b.pilots)) {
    const was = a.pilots[id];
    if (was && p.xp !== was.xp) out.push(`${p.name}の経験${sign(p.xp - was.xp)}${p.rank > was.rank ? "（位が上がる）" : ""}`);
    if (was && p.aim !== was.aim) out.push(`${p.name}の照準${sign(p.aim - was.aim)}`);
  }
  const healed = Object.entries(a.pilots).filter(([id, p]) => p.alive && p.injury > 0 && (b.pilots[id]?.injury ?? 0) === 0).length;
  if (healed) out.push(`負傷${healed}人が治る`);
  const crew = crewRepair(b) - crewRepair(a);
  if (crew) out.push(`毎晩の整備${sign(crew)}`);
  const mountedA = mountedUids(a);
  const mountedB = mountedUids(b);
  const shell = armor(b, mountedB) - armor(a, mountedA);
  if (shell && b.frames.length === a.frames.length) out.push(`殻の装甲${sign(shell)}`);
  const spareA = spareParts(a);
  const spareB = spareParts(b);
  if (spareB.length !== spareA.length) out.push(`予備の部位${sign(spareB.length - spareA.length)}`);
  else {
    const worn = spareB.reduce((s, p) => s + p.hp, 0) - spareA.reduce((s, p) => s + p.hp, 0);
    if (worn) out.push(`予備の装甲${sign(worn)}`);
  }
  for (const r of b.relics) if (!a.relics.includes(r)) out.push(`${RELIC_NAME[r] ?? r}を得る`);
  for (const r of a.relics) if (!b.relics.includes(r)) out.push(`${RELIC_NAME[r] ?? r}を手放す`);
  if (holdWeight(b) !== holdWeight(a)) out.push(`積荷${sign(holdWeight(b) - holdWeight(a))}`);
  if (holdCapacity(b) !== holdCapacity(a)) out.push(`積める量${sign(holdCapacity(b) - holdCapacity(a))}`);
  if (overloaded(b) && !overloaded(a)) out.push("重すぎて次の移動に1日余計");
  if (b.flags.no_repair_tonight && !a.flags.no_repair_tonight) out.push("今夜は部位が直らない");
  const speed = tidePerDay(b) - tidePerDay(a);
  if (a.flags.knows_pressure && Math.abs(speed) >= 0.01) out.push(`潮の速さ 一日${tidePerDay(a).toFixed(2)}→${tidePerDay(b).toFixed(2)}`);
  const ma = daysUntilCaught(a);
  const mb = daysUntilCaught(b);
  if (fmtDays(ma) !== fmtDays(mb)) out.push(`潮まで ${fmtDays(ma)}→${fmtDays(mb)}日`);
  else if (Math.abs(mb - ma) >= 0.05) out.push(`潮が${Math.abs(mb - ma).toFixed(1)}日ぶん${mb < ma ? "近づく" : "遠のく"}`);
  return out;
}

export function preview(c: Campaign, ops: Op[], at: number, index: number): string[] {
  const op = ops[at];
  const cond = op?.op === "choice" ? op.options[index]?.if : undefined;
  const from = cond && !test(c, cond) ? supplied(c, cond) : c;
  return outcome(from, dryRun(from, ops, at, index));
}

export type Fight = "must" | "may" | "none";

export function sceneFight(id: string): Fight {
  if (!id) return "none";
  const ops = sceneOps(id);
  const seen = new Set<number>();
  let fight = false;
  let peace = false;
  const open = [0];
  while (open.length) {
    const pc = open.pop()!;
    if (seen.has(pc)) continue;
    seen.add(pc);
    const op = ops[pc];
    if (!op || op.op === "end") peace = true;
    else if (op.op === "battle") fight = true;
    else if (op.op === "choice") open.push(...op.options.map((o) => o.to));
    else if (op.op === "jump") open.push(op.to);
    else {
      open.push(pc + 1);
      if (op.op === "jumpUnless") open.push(op.to);
    }
  }
  return fight ? (peace ? "may" : "must") : "none";
}

export type Shown =
  | { kind: "say"; s: string; t: string }
  | { kind: "choice"; options: { label: string; index: number; enabled: boolean; why: string; fx: string[] }[] }
  | { kind: "battle"; mission: string }
  | { kind: "end"; to: "hub" | "route" | "demoEnd" };

export function advance(c: Campaign): Shown {
  const st = c.stage;
  if (st.t !== "scene") throw new Error("not in scene");
  const ops = sceneOps(st.id);
  for (let guard = 0; guard < 500; guard++) {
    const op = ops[st.pc];
    if (!op) return { kind: "end", to: "hub" };
    switch (op.op) {
      case "say":
        if (c.pilots[op.s] && !c.pilots[op.s]!.alive) {
          st.pc++;
          break;
        }
        return { kind: "say", s: op.s, t: fill(c, op.t, { ops, pc: st.pc }) };
      case "choice":
        return {
          kind: "choice",
          options: op.options.map((o, i) => {
            const enabled = !o.if || test(c, o.if);
            const lack = enabled || !o.if ? [] : lacking(c, o.if);
            return {
              label: fill(c, o.label, { ops, pc: st.pc }),
              index: i,
              enabled,
              why: enabled ? "" : lack.join("、") || (o.why ?? ""),
              fx: preview(c, ops, st.pc, i),
            };
          }),
        };
      case "jumpUnless":
        st.pc = test(c, op.cond) ? st.pc + 1 : op.to;
        break;
      case "jump":
        st.pc = op.to;
        break;
      case "do":
        applyEffect(c, op.effect);
        st.pc++;
        break;
      case "battle":
        return { kind: "battle", mission: op.mission };
      case "end":
        return { kind: "end", to: op.to };
    }
  }
  throw new Error("scene loop");
}

export function choose(c: Campaign, index: number) {
  const st = c.stage;
  if (st.t !== "scene") return;
  const op = sceneOps(st.id)[st.pc];
  if (op?.op !== "choice") return;
  const o = op.options[index];
  if (!o || (o.if && !test(c, o.if))) return;
  c.flags[`chose_${st.id}_${st.pc}`] = index;
  st.pc = o.to;
}

export function proceed(c: Campaign) {
  const st = c.stage;
  if (st.t === "scene") st.pc++;
}
