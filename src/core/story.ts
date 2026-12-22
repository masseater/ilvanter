import { PILOTS } from "../data/roster.ts";
import { node } from "../data/route.ts";
import { part } from "../data/parts.ts";
import {
  addPart,
  daysUntilCaught,
  tidePerDay,
  dismantle,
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
import type { Slot } from "./types.ts";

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
  | { spare: true }
  | { hasPart: string }
  | { damaged: true }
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
  repairAll?: boolean;
  scrapHeaviest?: boolean;
  dropHeaviest?: boolean;
  xp?: { pilot: string; n: number };
  relic?: string;
  sellSpares?: number;
  wearSpares?: number;
  heal?: boolean;
  rescue?: string;
  halfDay?: boolean;
  wearLegs?: number;
};

export type Step =
  | { s: string; t: string }
  | { choice: { label: string; if?: Cond; then: Step[] }[] }
  | { if: Cond; then: Step[]; else?: Step[] }
  | { do: Effect }
  | { battle: string }
  | { end: "hub" | "route" | "demoEnd" };

export type Scene = { id: string; bg: string; steps: Step[] };

export type Op =
  | { op: "say"; s: string; t: string }
  | { op: "choice"; options: { label: string; if?: Cond; to: number }[] }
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
          c.options.push({ label: o.label, if: o.if, to: ops.length });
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
  if ("spare" in cond) return spareParts(c).length > 0;
  if ("hasPart" in cond) return c.parts.some((p) => p.def === cond.hasPart);
  if ("damaged" in cond) {
    const m = mountedUids(c);
    return c.parts.some((p) => m.has(p.uid) && p.hp > 0 && p.hp < part(p.def).armor);
  }
  if ("all" in cond) return cond.all.every((x) => test(c, x));
  return cond.any.some((x) => test(c, x));
}

export function applyEffect(c: Campaign, e: Effect): string[] {
  const notes: string[] = [];
  if (e.set) Object.assign(c.flags, e.set);
  if (e.rescue) rescue(c, e.rescue);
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
    let n = 0;
    for (const f of c.frames) {
      const legs = f.slots.legs ? c.parts.find((p) => p.uid === f.slots.legs) : undefined;
      if (legs && legs.hp > 1) {
        legs.hp = Math.max(1, legs.hp - e.wearLegs);
        n++;
      }
    }
    if (n) notes.push(`殻${n}機の脚の装甲が${e.wearLegs}減った`);
  }
  if (e.tideMargin !== undefined) c.tide = Math.max(c.tide, node(c.node).x - e.tideMargin * tidePerDay(c));
  if (e.days) notes.push(...passDays(c, e.days));
  if (e.part) addPart(c, e.part.def, e.part.hp);
  if (e.crew) c.flags.crew = Number(c.flags.crew ?? 0) + e.crew;
  if (e.repairAll) {
    const m = mountedUids(c);
    for (const p of c.parts) if (m.has(p.uid) && p.hp > 0) p.hp = part(p.def).armor;
  }
  if (e.scrapHeaviest || e.dropHeaviest) {
    const heavy = spareParts(c).sort((a, b) => part(b.def).weight - part(a.def).weight)[0];
    if (heavy) {
      if (e.scrapHeaviest) notes.push(`${part(heavy.def).name}を資材${dismantle(c, heavy.uid)}に変えた`);
      else {
        jettison(c, { uid: heavy.uid });
        notes.push(`${part(heavy.def).name}を捨てた`);
      }
    }
  }
  if (e.xp) {
    const p = c.pilots[e.xp.pilot];
    if (p) p.xp += e.xp.n;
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
    const spares = spareParts(c);
    for (const sp of spares) jettison(c, { uid: sp.uid });
    c.res.provisions += spares.length * e.sellSpares;
    if (spares.length) notes.push(`予備の部位${spares.length}つを糧${spares.length * e.sellSpares}に換えた`);
  }
  if (e.journal) c.journal.push({ day: c.day, text: e.journal });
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

export type Shown =
  | { kind: "say"; s: string; t: string }
  | { kind: "choice"; options: { label: string; index: number; enabled: boolean }[] }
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
        return { kind: "say", s: op.s, t: op.t };
      case "choice":
        return { kind: "choice", options: op.options.map((o, i) => ({ label: o.label, index: i, enabled: !o.if || test(c, o.if) })) };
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
