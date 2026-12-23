import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, test } from "vite-plus/test";
import {
  FLOOD_RATE,
  RELIC_NAME,
  apply,
  breakNote,
  capacity,
  cargoWeight,
  chiefNear,
  createBattle,
  downUnit,
  fire,
  hitInfo,
  moveRange,
  reactionPenalty,
  setRecordEvents,
  shieldArm,
  tideForecast,
  tideSight,
} from "../src/core/battle.ts";
import {
  addPart,
  crewRepair,
  holdCapacity,
  holdWeight,
  injuryDays,
  newCampaign,
  passDays,
  startBattle,
  tidePerDay,
  tidePressure,
  type Campaign,
} from "../src/core/campaign.ts";
import { eventOpen } from "../src/core/flow.ts";
import { advance, choose, proceed, type Cond, type Step } from "../src/core/story.ts";
import type { Battle, PartDef, PilotTrait, Slot, Unit } from "../src/core/types.ts";
import { EVENTS, type DeckEvent } from "../src/data/events.ts";
import { MISSIONS } from "../src/data/missions.ts";
import { PARTS, part } from "../src/data/parts.ts";
import { RELICS, relicNote } from "../src/data/relics.ts";
import { PILOTS, RANK_TRAITS, START_FRAMES, TRAITS } from "../src/data/roster.ts";
import { ROUTE } from "../src/data/route.ts";
import { TRAIT_VALUE } from "../src/data/rules.ts";
import { SCENES } from "../src/data/scenes.ts";
import { checkLines } from "../tools/lines-lib.ts";

const TRAIT_IDS = Object.keys(TRAITS) as PilotTrait[];

function field(traits: PilotTrait[], seed = 1, mate: PilotTrait[] = []): Battle {
  const pilots = structuredClone(PILOTS);
  pilots.sendo!.traits = traits;
  pilots.haru!.traits = mate;
  const b = createBattle(
    MISSIONS.outpost!,
    START_FRAMES.map((f, i) => ({
      id: `a${i}`,
      name: f.name,
      pilotId: i ? "haru" : "sendo",
      frameId: f.id,
      parts: Object.fromEntries(Object.entries(f.parts).map(([s, d]) => [s, { def: d!, hp: part(d!).armor }])),
    })),
    pilots,
    seed,
    "normal",
  );
  b.terrain.fill("plain");
  b.height.fill(0);
  b.tide.front.fill(b.w);
  return b;
}
const ally = (b: Battle, i: number) => b.units.filter((u) => u.side === "ally")[i]!;
const foe = (b: Battle) => b.units.find((u) => u.side === "enemy")!;
const at = (u: Unit, x: number, y: number) => Object.assign(u, { x, y });

function reactionRate(traits: PilotTrait[]): number {
  let hits = 0;
  const n = 4000;
  const b = field(traits, 7);
  const [a, e] = [at(ally(b, 0), 2, 2), at(foe(b), 6, 2)];
  at(ally(b, 1), 0, 7);
  for (let i = 0; i < n; i++) {
    for (const s of Object.keys(e.parts) as Slot[]) e.parts[s]!.hp = 99;
    const before = Object.values(e.parts).reduce((x, p) => x + p.hp, 0);
    fire(b, a, "armR", e, "legs", true);
    if (Object.values(e.parts).reduce((x, p) => x + p.hp, 0) < before) hits++;
  }
  return (hits / n) * 100;
}

const TRAIT_PROOF: Record<PilotTrait, (t: PilotTrait[]) => number> = {
  lead: (t) => {
    const b = field([], 1, t);
    at(ally(b, 0), 2, 2);
    at(ally(b, 1), 2, 2 + TRAIT_VALUE.leadRange);
    at(foe(b), 6, 2);
    return hitInfo(b, ally(b, 0), "armR", foe(b), "core").chance;
  },
  scavenger: (t) => capacity(field(t), ally(field(t), 0)),
  swift: (t) => moveRange(field(t), ally(field(t), 0)),
  mender: (t) => {
    const b = field(t);
    at(ally(b, 0), 2, 2);
    at(ally(b, 1), 2, 3);
    const core = ally(b, 1).parts.core!;
    core.hp = 1;
    apply(b, { t: "mend", unit: ally(b, 0).id, target: ally(b, 1).id, slot: "core" });
    return core.hp;
  },
  sturdy: (t) => -injuryDays({ ...PILOTS.sou!, traits: t }),
  marksman: (t) => {
    const b = field(t);
    at(ally(b, 0), 2, 2);
    at(foe(b), 6, 2);
    return hitInfo(b, ally(b, 0), "armR", foe(b), "legs").chance;
  },
  steady: (t) => -reactionPenalty(field(t), ally(field(t), 0)),
};
const TRAIT_GAIN: Record<PilotTrait, number> = {
  lead: TRAIT_VALUE.lead,
  scavenger: TRAIT_VALUE.scavenger,
  swift: TRAIT_VALUE.swift,
  mender: TRAIT_VALUE.mender,
  sturdy: TRAIT_VALUE.sturdy,
  marksman: 0,
  steady: TRAIT_VALUE.steady,
};

describe("技は、説明どおりに効く", () => {
  test.each(TRAIT_IDS)("%s", (id) => {
    const gain = TRAIT_PROOF[id]([id]) - TRAIT_PROOF[id]([]);
    if (TRAIT_GAIN[id]) expect(gain).toBe(TRAIT_GAIN[id]);
    else expect(gain).toBeGreaterThan(0);
    const said = TRAIT_GAIN[id];
    if (said) expect(TRAITS[id].desc).toContain(String(said));
  });

  test("沈着の者が構えて撃つと、持たない者より10高い割合で当たる", () => {
    const plain = reactionRate([]);
    const steady = reactionRate(["steady"]);
    expect(steady - plain).toBeGreaterThan(7);
    expect(steady - plain).toBeLessThan(13);
  });

  test("頑丈な者は、殻を失った負傷から一日早く戻る", () => {
    const back = (traits: PilotTrait[]) => {
      const c = newCampaign(1, "normal", 1);
      const p = c.pilots.haru!;
      p.traits = traits;
      p.injury = injuryDays(p);
      let days = 0;
      while (p.injury > 0) {
        passDays(c, 1);
        days++;
      }
      return days;
    };
    expect(back([]) - back(["sturdy"])).toBe(TRAIT_VALUE.sturdy);
  });

  test("位が上がるときに選べる技は、すべて効果の証明を持つ", () => {
    for (const t of RANK_TRAITS.flat()) expect(TRAIT_PROOF[t]).toBeTypeOf("function");
  });
});

const withPart = (slot: Slot, id: string) => {
  const b = field([]);
  const a = ally(b, 0);
  a.parts[slot] = { def: id, hp: part(id).armor };
  return { b, a };
};

const FIELD_PROOF: Partial<Record<keyof PartDef, (d: PartDef) => boolean>> = {
  mp: (d) => {
    const { b, a } = withPart(d.slot, d.id);
    const slot = d.slot;
    const on = moveRange(b, a);
    a.parts[slot]!.hp = 0;
    return on > moveRange(b, a);
  },
  carry: (d) => {
    const slot = d.slot;
    const { b, a } = withPart(slot, d.id);
    const on = capacity(b, a);
    a.parts[slot]!.hp = 0;
    return on > capacity(b, a);
  },
  shield: (d) =>
    (["armL", "armR"] as Slot[]).every((s) => {
      const { a } = withPart(s, d.id);
      if (s === "armR") a.parts.armL = { def: "arm_blade", hp: 3 };
      return shieldArm(a) === s;
    }),
  tideSight: (d) => {
    const { b, a } = withPart("back", d.id);
    const on = tideSight(b);
    a.parts.back!.hp = 0;
    return on - tideSight(b) === d.tideSight;
  },
  tideCall: (d) => breakNote({ parts: { back: { def: d.id, hp: 1 } } } as unknown as Unit, "back").includes("潮"),
  tidePull: (d) => {
    const c = newCampaign(1, "normal", 1);
    const before = tidePressure(c);
    addPart(c, d.id, 1);
    c.frames[0]!.slots[d.slot] = c.parts.at(-1)!.uid;
    return tidePressure(c) > before;
  },
  rally: (d) => {
    const b = field([]);
    const [chief, man] = [foe(b), structuredClone(foe(b))];
    Object.assign(chief, { ai: "chief" });
    chief.parts.back = { def: d.id, hp: 1 };
    Object.assign(man, { id: "m2", ai: "raider", x: chief.x + 1, y: chief.y });
    b.units.push(man);
    const near = !!chiefNear(b, man);
    chief.parts.back.hp = 0;
    return near && !chiefNear(b, man);
  },
};
const PLAIN = new Set(["id", "name", "slot", "armor", "weight", "value", "salvageable", "desc", "weapon"]);

describe("部位は、説明どおりに働く", () => {
  const all = Object.values(PARTS);
  test("部位の性能の欄は、すべて効き目の証明を持つ", () => {
    const keys = new Set(all.flatMap((d) => Object.keys(d)));
    expect([...keys].filter((k) => !PLAIN.has(k) && !FIELD_PROOF[k as keyof PartDef])).toEqual([]);
  });
  test("欄に値のある部位は、付けると必ずその分だけ変わる", () => {
    const idle: string[] = [];
    for (const d of all)
      for (const [k, proof] of Object.entries(FIELD_PROOF)) if (d[k as keyof PartDef] && !proof!(d)) idle.push(`${d.name}:${k}`);
    expect(idle).toEqual([]);
  });
  test("説明が触れる効き目は、欄に値を持つ", () => {
    const claims: [RegExp, (d: PartDef) => unknown][] = [
      [/潮の予告/, (d) => d.tideSight],
      [/潮を呼ぶ/, (d) => d.tideCall || d.tidePull],
      [/盾が受ける/, (d) => d.shield],
      [/移動＋/, (d) => d.mp],
      [/積載＋/, (d) => d.carry],
      [/引き寄せ/, (d) => d.weapon?.pull],
      [/構え直す/, (d) => d.weapon?.heavy],
      [/旗/, (d) => d.rally],
      [/速い/, (d) => d.mp! > part("legs_std").mp!],
      [/遅い/, (d) => d.mp! < part("legs_std").mp!],
      [/どの脚よりも多く/, (d) => all.every((o) => o === d || o.slot !== "legs" || !o.salvageable || o.carry! < d.carry!)],
    ];
    const bad = all.flatMap((d) => claims.filter(([re, ok]) => re.test(d.desc) && !ok(d)).map(([re]) => `${d.name} ${re}`));
    expect(bad).toEqual([]);
  });
});

describe("遺物は、説明どおりに積荷と潮を変える", () => {
  test.each(Object.keys(RELICS))("%s", (id) => {
    const c = newCampaign(1, "normal", 1);
    const [w, h, t] = [holdWeight(c), holdCapacity(c), tidePressure(c)];
    c.relics.push(id);
    const r = RELICS[id]!;
    expect([holdWeight(c) - w, holdCapacity(c) - h]).toEqual([r.weight, r.hold]);
    expect(tidePressure(c) - t).toBeCloseTo(r.pull);
    expect(cargoWeight({ kind: "relic", id } as never)).toBe(r.carry);
    expect(relicNote(id)).toContain(RELIC_NAME[id]);
    if (r.hold) expect(relicNote(id)).toContain(String(r.hold));
  });
});

function played(
  id: string,
  prepare: (c: Campaign) => void,
  pick: string,
): { before: Campaign; after: Campaign; fx: string[]; label: string } {
  const c = newCampaign(1, "normal", 1);
  prepare(c);
  c.stage = { t: "scene", id, pc: 0 };
  for (let i = 0; i < 80; i++) {
    const s = advance(c);
    if (s.kind === "choice") {
      const o = s.options.find((x) => x.label.includes(pick));
      if (!o) {
        choose(c, s.options.findLast((x) => x.enabled)!.index);
        continue;
      }
      const before = structuredClone(c);
      choose(c, o.index);
      for (let k = 0; k < 40; k++) {
        const n = advance(c);
        if (n.kind !== "say") break;
        proceed(c);
      }
      return { before, after: c, fx: o.fx, label: o.label };
    }
    if (s.kind !== "say") throw new Error(s.kind);
    proceed(c);
  }
  throw new Error("no choice");
}

describe("9回目の評価が落とした3件", () => {
  test("灰の宿場：クヌギを殻ごと迎えると、書いたとおりの分だけ潮が速まる", () => {
    const r = played("ashinn", (c) => void (c.flags.knows_pressure = true), "殻ごと");
    const faster = tidePerDay(r.after) - tidePerDay(r.before);
    expect(faster).toBeCloseTo(part("core_iron").tidePull!);
    expect(r.label).toContain(faster.toFixed(2));
    expect(r.fx.some((f) => f.startsWith("潮の速さ"))).toBe(true);
    expect(tidePerDay(played("ashinn", () => {}, "クヌギだけ").after) - tidePerDay(newCampaign(1, "normal", 1))).toBeCloseTo(0);
  });

  test("峠を越えた後の夜に、峠の前の出来事は開かない", () => {
    const c = newCampaign(1, "normal", 1);
    c.day = 20;
    c.node = "pass";
    for (const flag of ["escaped_pass", "pass_failed"]) {
      const v = structuredClone(c);
      v.flags[flag] = true;
      expect(EVENTS.filter((e) => e.span === "beforePass" && eventOpen(v, e)).map((e) => e.id)).toEqual([]);
    }
    for (const id of ["ev_cold", "ev_leavers", "ev_ration"]) expect(EVENTS.find((e) => e.id === id)!.span).toBe("beforePass");
  });
});

function conds(x: unknown, out: Cond[] = []): Cond[] {
  if (Array.isArray(x)) for (const v of x) conds(v, out);
  else if (x && typeof x === "object") {
    for (const [k, v] of Object.entries(x)) if ((k === "if" || k === "when") && v) out.push(v as Cond);
    for (const v of Object.values(x)) conds(v, out);
  }
  return out;
}
const flagsIn = (x: unknown): string[] =>
  Array.isArray(x)
    ? x.flatMap(flagsIn)
    : x && typeof x === "object"
      ? Object.entries(x).flatMap(([k, v]) => (k === "flag" ? [String(v)] : flagsIn(v)))
      : [];

describe("約束の旗と前提", () => {
  test("場面と出来事が立てる旗は、どこかで必ず読まれる", () => {
    const steps = [...Object.values(SCENES).map((s) => s.steps), ...EVENTS.map((e) => e.steps)];
    const set = new Set<string>();
    const walk = (x: unknown): void => {
      if (Array.isArray(x)) x.forEach(walk);
      else if (x && typeof x === "object")
        for (const [k, v] of Object.entries(x)) {
          if (k === "set" && v) for (const f of Object.keys(v)) set.add(f);
          walk(v);
        }
    };
    walk(steps);
    const read = new Set([...conds(steps), ...EVENTS.map((e) => e.when), ...Object.values(ROUTE)].flatMap(flagsIn));
    const code = ["src/core", "src/ui/screens"].flatMap((d) => readdirSync(d).map((f) => readFileSync(`${d}/${f}`, "utf8"))).join("\n");
    expect([...set].filter((f) => !read.has(f) && !code.includes(`flags.${f}`))).toEqual([]);
  });

  test("前提を書き忘れた出来事を足すと、台詞の検査が落とす", () => {
    const make = (id: string, steps: Step[], over: Partial<DeckEvent> = {}): DeckEvent => ({
      id,
      bg: "camp",
      span: "always",
      cast: [],
      when: { day: 2 },
      weight: 1,
      steps: [...steps, { end: "hub" }],
      ...over,
    });
    const extra = [
      make("ev_test_pass", [{ s: "sayo", t: "峠の向こうまで、糧が保つかは怪しい。" }]),
      make("ev_test_cast", [{ s: "sayo", t: "ハル、薪をくべて。" }]),
      make("ev_test_idle", [{ s: "sayo", t: "休む？" }, { choice: [{ label: "休む", then: [{ do: { heal: true } }] }] }]),
      make("ev_test_stuck", [{ choice: [{ label: "払う", if: { scrap: 9999 }, then: [] }] }]),
    ];
    const found = checkLines(1, extra).problems.filter((p) => p.scene.startsWith("ev_test"));
    const rules = (id: string) => found.filter((p) => p.scene === id).map((p) => p.rule);
    expect(rules("ev_test_pass")).toContain("峠を越えた後の夜に、これからの峠の話をする");
    expect(rules("ev_test_cast")).toContain("倒れた乗り手を生きている前提で話す");
    expect(rules("ev_test_idle")).toContain("選んだ結果が何も変えない");
    expect(rules("ev_test_stuck")).toContain("選べる選択肢が一つも無い");
  }, 60000);

  test("配給を減らすと、毎晩の整備が減る", () => {
    const c = newCampaign(1, "normal", 1);
    const before = crewRepair(c);
    c.flags.ration = true;
    expect(before - crewRepair(c)).toBe(1);
  });
});

describe("峠の締め", () => {
  test("白蛇を倒すと、次の番の終わりから潮が書いた分だけ多く流れ込む", () => {
    setRecordEvents(false);
    const c = newCampaign(1, "normal", 1);
    const b = startBattle(
      c,
      "pass",
      c.frames.map((f) => f.id),
    );
    const boss = b.units.find((u) => u.ai === "boss")!;
    b.tide.pending = null;
    b.tide.surge = 0;
    const calm = tideForecast(b, 2);
    downUnit(b, boss);
    const wild = tideForecast(b, 2);
    const row = wild.findIndex((x, y) => calm[y]! - x >= 1);
    expect(row).toBeGreaterThanOrEqual(0);
    expect(calm[row]! - wild[row]!).toBeLessThanOrEqual(FLOOD_RATE);
    expect(b.log.map((l) => l.text).join()).toContain(`${FLOOD_RATE}升`);
  });
});

test("峠で殻を失った後に梁で組み直していれば、終幕は殻が無いと言わない", () => {
  const said = (rebuilt: boolean) => {
    const c = newCampaign(1, "normal", 1);
    c.flags.pass_failed = true;
    if (!rebuilt) for (const f of c.frames) f.slots = {};
    c.stage = { t: "scene", id: "demo_end", pc: 0 };
    const out: string[] = [];
    for (let i = 0; i < 80; i++) {
      const s = advance(c);
      if (s.kind !== "say") break;
      out.push(s.t);
      proceed(c);
    }
    return out.join("");
  };
  const none = /動かない架台だけ|もう数えるものが無い|書くことが無い/;
  expect(said(false)).toMatch(none);
  expect(said(true)).not.toMatch(none);
});
