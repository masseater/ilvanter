import { beforeAll, describe, expect, test } from "vite-plus/test";
import { apply, fire, setRecordEvents, shieldArm, tideForecast, tidePlanNote, weapons } from "../src/core/battle.ts";
import {
  BEAM_HOLD,
  ECHO_GATE_HP,
  FORGE_COST,
  PURSUIT_BOSS,
  PURSUIT_FOOD,
  PURSUIT_TIDE,
  TERMS,
  battlePress,
  cobble,
  consumption,
  crewRepair,
  dismantle,
  echoNotes,
  echoOf,
  finishBattle,
  forgeCore,
  gainXp,
  gatherYield,
  holdCapacity,
  jettison,
  mountedUids,
  newCampaign,
  overloaded,
  passDays,
  passed,
  promoted,
  repair,
  repairCost,
  scrapValue,
  shellsPossible,
  spareParts,
  startBattle,
  tidePerDay,
  travelDays,
  type Campaign,
  type Echo,
} from "../src/core/campaign.ts";
import { eventOpen, gather, rest, sceneNext, sceneStep, sortie, sortieOf, travel } from "../src/core/flow.ts";
import { decode, encode } from "../src/core/save.ts";
import { sceneOps } from "../src/core/story.ts";
import type { Battle, Cargo, Unit } from "../src/core/types.ts";
import { EVENTS } from "../src/data/events.ts";
import { MISSIONS } from "../src/data/missions.ts";
import { ENEMIES, PARTS, part } from "../src/data/parts.ts";
import { PILOTS, RANK_TRAITS, owedTraits, rankOptions } from "../src/data/roster.ts";
import { PASS_GATHER_DAY, ROUTE, node } from "../src/data/route.ts";
import { INJURY_DAYS } from "../src/data/rules.ts";
import { collisions, labelSide, narrowX, placeLabels, UNIT, widePos } from "../src/render/mapLabels.ts";
import { breaches, collectStates, dataBreaks, entries, near, openTo, say, type States } from "../tools/promises-lib.ts";

let st: States;
beforeAll(() => {
  st = collectStates(4);
}, 120_000);

const list = entries();
const at = (e: (typeof list)[number]) => (st.choices.get(`${e.scene}@${e.pc}`) ?? []).filter((c) => openTo(e, c));
const copy = (c: Campaign, f?: (c: Campaign) => void) => {
  const k = structuredClone(c);
  f?.(k);
  return k;
};
const armorOf = (c: Campaign) => {
  const on = mountedUids(c);
  return c.parts.filter((p) => on.has(p.uid)).reduce((a, p) => a + p.hp, 0);
};

describe("選択肢の約束を、通しで現れた状態の上で確かめる", () => {
  test("どの選択肢も約束の表を持ち、通しのどこかで実際に選べる", () => {
    expect(list.filter((e) => !e.promise).map((e) => `${e.scene} ${e.label}`)).toEqual([]);
    expect(list.filter((e) => !at(e).length).map((e) => `${e.scene} ${e.label}`)).toEqual([]);
  });

  test("集めた状態は、三つの難しさと二つの周と、潮の近い時と遠い時を含む", () => {
    const all = [...st.choices.values()].flat();
    for (const d of ["easy", "normal", "hard"])
      for (const cycle of [1, 2])
        for (const close of [true, false])
          expect(all.filter((c) => c.difficulty === d && c.cycle === cycle && near(c) === close).length).toBeGreaterThan(10);
  });

  test("選んだ後に起きることは、書いたことと過不足なく一致する", () => {
    const bad = list.flatMap((e) =>
      at(e).flatMap((c) => breaches(e, c).map((b) => `${e.scene}「${e.label.slice(0, 16)}」${b}（${say(c)}）`)),
    );
    expect(bad.slice(0, 20)).toEqual([]);
  });

  test("選択の結果をどれか一つ抜くと、必ず食い違いとして見つかる", () => {
    const missed: string[] = [];
    let n = 0;
    for (const e of list)
      for (const d of dataBreaks(e)) {
        n++;
        const undo = d.apply();
        const found = at(e).some((c) => {
          try {
            return breaches(e, c).length > 0;
          } catch {
            return true;
          }
        });
        if (!found) missed.push(d.name);
        undo();
      }
    expect(n).toBeGreaterThan(100);
    expect(missed).toEqual([]);
  });

  test("今夜は直らない夜に、もう一度その代償を払う出来事は続かない", () => {
    const dear = EVENTS.filter((e) => JSON.stringify(e.steps).includes("no_repair_tonight"));
    expect(dear.length).toBeGreaterThan(3);
    for (const e of dear) {
      const pc = sceneOps(e.id).findIndex((o) => o.op === "choice");
      const calm = (st.choices.get(`${e.id}@${pc}`) ?? []).map((c) => copy(c, (k) => delete k.flags[`seen_${e.id}`]));
      const open = calm.filter((c) => eventOpen(c, e));
      expect(open.length, e.id).toBeGreaterThan(0);
      expect(
        open.filter((c) =>
          eventOpen(
            copy(c, (k) => (k.flags.no_repair_tonight = true)),
            e,
          ),
        ),
      ).toEqual([]);
    }
  });
});

function field(c: Campaign, mission: string, over?: (c: Campaign) => void): Battle {
  const k = copy(c, over);
  return startBattle(
    k,
    mission,
    k.frames.map((f) => f.id),
  );
}

function hold(b: Battle) {
  for (const u of b.units)
    if (u.side === "ally" && u.state === "active") {
      u.x = 0;
      for (const p of Object.values(u.parts)) if (p) p.hp = Math.max(p.hp, 1) + 20;
    }
}

function firstMove(b: Battle): number {
  const before = [...b.tide.front];
  for (let t = 1; t < 9; t++) {
    hold(b);
    apply(b, { t: "endTurn" });
    if (b.tide.front.some((f, y) => f < before[y]!)) return t;
  }
  return 99;
}

const kinds = (b: Battle, type: string) =>
  b.units.filter((u) => u.frameId === type).length + b.incoming.filter((r) => r.type === type).length;
const goods = (b: Battle) => b.pickups.map((p) => p.label).sort();
const deployed = (mission: string) => {
  const all = st.deploys.get(mission) ?? [];
  expect(all.length, mission).toBeGreaterThan(0);
  return all;
};

describe("戦場の選択は、通しで着いた状態のどれでも約束どおりに効く", () => {
  const cases = [
    ["weir", "weir_shut", TERMS.weirDelay],
    ["tunnel", "tunnel_sealed", -TERMS.tunnelHaste],
    ["marsh", "marsh_reeds", -TERMS.marshHaste],
  ] as const;

  test.each(cases)("%s：選んだときの潮の動き出しは、選ばないときと書いた番だけ違う", (mission, flag, turns) => {
    const all = deployed(mission);
    expect(all.filter(near).length).toBeGreaterThan(0);
    const far = all.map((c) => copy(c, (k) => (k.tide = -20)));
    for (const c of [...all, ...far]) {
      const off = firstMove(field(c, mission, (k) => (k.flags[flag] = false)));
      const on = firstMove(field(c, mission, (k) => (k.flags[flag] = true)));
      expect(on - off, say(c)).toBe(turns);
    }
  });

  test.each(cases)("%s：選んだ後の潮は、どの番でも選ばないときの潮と食い違わない側にいる", (mission, flag, turns) => {
    for (const c of deployed(mission)) {
      const off = tideForecast(
        field(c, mission, (k) => (k.flags[flag] = false)),
        10,
      );
      const on = tideForecast(
        field(c, mission, (k) => (k.flags[flag] = true)),
        10,
      );
      on.forEach((f, y) => expect(turns > 0 ? f >= off[y]! : f <= off[y]!, say(c)).toBe(true));
      expect(on).not.toEqual(off);
    }
  });

  test("出撃前の潮の文に書いた番に、潮が実際に動き出す", () => {
    let said = 0;
    let chosen = 0;
    for (const [mission, all] of st.deploys)
      for (const c0 of all)
        for (const on of cases.some(([m]) => m === mission) ? [true, false] : [false]) {
          const c = copy(c0, (k) => {
            for (const [, flag] of cases) k.flags[flag] = on;
          });
          const note = tidePlanNote(battlePress(c, mission));
          const turn = /第(\d+)番の終わり/.exec(note ?? "")?.[1];
          if (on) expect(note, mission).toMatch(/水門を閉じた|東口を崩した|葦原を回った/);
          else expect(note ?? "").not.toMatch(/水門を閉じた|東口を崩した|葦原を回った/);
          if (!turn) continue;
          said++;
          if (on) chosen++;
          expect(firstMove(field(c, mission)), `${mission} ${note} ${say(c)}`).toBe(Number(turn));
        }
    expect(said).toBeGreaterThan(20);
    expect(chosen).toBeGreaterThan(20);
  });

  test("堰：閉じて流されるのは、上流の糧の樽だけ", () => {
    for (const c of deployed("weir")) {
      const off = goods(field(c, "weir", (k) => (k.flags.weir_shut = false)));
      const on = goods(field(c, "weir", (k) => (k.flags.weir_shut = true)));
      expect(off.filter((x) => !on.includes(x))).toEqual(["流れ着いた糧の樽"]);
    }
  });

  test("隧道：崩すと獣の増援は一体も出ない。沼：葦原を回ると大きな獣が一頭減る", () => {
    for (const c of deployed("tunnel")) {
      const late = (on: boolean) => {
        const b = field(c, "tunnel", (k) => (k.flags.tunnel_sealed = on));
        const start = b.units.length;
        for (let i = 0; i < 6; i++) {
          hold(b);
          apply(b, { t: "endTurn" });
        }
        return b.units.slice(start).filter((u) => u.ai === "beast").length;
      };
      expect(late(false)).toBeGreaterThan(0);
      expect(late(true)).toBe(0);
    }
    for (const c of deployed("marsh"))
      expect(
        kinds(
          field(c, "marsh", (k) => (k.flags.marsh_reeds = false)),
          "beast",
        ) -
          kinds(
            field(c, "marsh", (k) => (k.flags.marsh_reeds = true)),
            "beast",
          ),
      ).toBe(1);
  });

  test("峠：道を聞く、見取り図、遅れて着くことは、重ねてもそれぞれ潮守を書いた数だけ変える", () => {
    const all = deployed("pass");
    const count = (c: Campaign, scouted: boolean, chart: boolean, late?: boolean) =>
      kinds(
        field(c, "pass", (k) => {
          k.flags.pass_scouted = scouted;
          k.relics = k.relics.filter((r) => r !== "chart").concat(chart ? ["chart"] : []);
          if (late !== undefined) k.day = late ? PASS_GATHER_DAY + 3 : PASS_GATHER_DAY;
        }),
        "keeper",
      );
    expect(new Set(all.map((c) => c.day > PASS_GATHER_DAY)).size).toBe(2);
    for (const c of all) {
      for (const other of [true, false]) {
        expect(count(c, false, other) - count(c, true, other)).toBe(TERMS.scoutKeepers);
        expect(count(c, other, false) - count(c, other, true)).toBe(TERMS.chartKeepers);
      }
      expect(count(c, false, false, true) - count(c, false, false, false)).toBe(TERMS.lateKeepers);
    }
  });

  test("峠：手紙を読み上げると、白蛇は書いた回数より多く角を鳴らさない", () => {
    const rings = (c: Campaign, read: boolean) => {
      const b = field(c, "pass", (k) => (k.flags.eda_hesitates = read));
      for (let i = 0; i < 9; i++) {
        hold(b);
        apply(b, { t: "endTurn" });
      }
      return b.log.filter((l) => l.text.includes("角を鳴らし")).length;
    };
    for (const c of deployed("pass").slice(0, 12)) {
      expect(rings(c, true)).toBe(TERMS.edaRings);
      expect(rings(c, false)).toBeGreaterThan(TERMS.edaRings);
    }
  });

  test("窪地：心臓を積んで着くと、潮守が一体多い", () => {
    for (const c of deployed("hollow")) {
      const n = (on: boolean) =>
        kinds(
          field(c, "hollow", (k) => (k.relics = on ? ["heart"] : [])),
          "keeper",
        );
      expect(n(true) - n(false)).toBe(1);
    }
  });
});

describe("旅の選択は、通しで着いた状態のどれでも約束どおりに効く", () => {
  test("崖の縄：編んであれば、崖の旧道が書いた日数で越えられ、暦もその分しか進まない", () => {
    const all = st.routes.filter((c) => node(c.node).next.includes("cliff"));
    expect(all.length).toBeGreaterThan(5);
    for (const c of all) {
      const extra = overloaded(c) ? 1 : 0;
      const go = (rope: boolean) => {
        const k = copy(c, (x) => (x.flags.cliff_short = rope));
        const days = travelDays(k, "cliff");
        k.tide = -50;
        travel(k, "cliff");
        expect(k.day - c.day).toBe(days);
        return { days, k };
      };
      const rope = go(true);
      const bare = go(false);
      expect(rope.days).toBe(TERMS.cliffShort + extra);
      expect(bare.days).toBe(node("cliff").days! + extra);
      const words: string[] = [];
      for (let i = 0; i < 6; i++) {
        const s = sceneStep(rope.k);
        if (s.kind !== "say") break;
        words.push(s.t);
        sceneNext(rope.k);
      }
      expect(words.join()).toContain(`${"〇一二三四"[rope.days]}日で越え`);
    }
  });

  test("積みすぎると、どの行き先へも一日余計にかかり、暦もその分進む", () => {
    for (const c of st.routes) {
      const go = (scrap: number, to: string) => {
        const k = copy(c, (x) => {
          for (const p of spareParts(x)) jettison(x, { uid: p.uid });
          x.relics = [];
          x.res.scrap = scrap;
          x.tide = -99;
        });
        const said = travelDays(k, to);
        travel(k, to);
        expect(k.day - c.day).toBe(said);
        return said;
      };
      for (const to of node(c.node).next) if (!node(to).secret) expect(go(900, to) - go(0, to)).toBe(1);
    }
  });

  test("配給：減らした糧の減りは、減らさないより必ず少なく、夜の整備は書いた分だけ落ちる", () => {
    for (const c of [...st.hubs, ...st.routes]) {
      const full = consumption(copy(c, (k) => delete k.flags.ration));
      const cut = consumption(copy(c, (k) => (k.flags.ration = true)));
      if (full > 1) expect(cut, say(c)).toBeLessThan(full);
      const mend = (on: boolean) => crewRepair(copy(c, (k) => (k.flags.ration = on)));
      expect(mend(false) - mend(true)).toBe(TERMS.rationToll);
      const eaten = (on: boolean) => {
        const k = copy(c, (x) => {
          x.flags.ration = on;
          x.res.provisions = 50;
        });
        passDays(k, 1);
        return 50 - k.res.provisions;
      };
      expect(eaten(true)).toBe(cut);
      expect(eaten(false)).toBe(full);
    }
    for (let people = 11; people < 80; people++)
      for (const difficulty of ["easy", "normal", "hard"] as const) {
        const c = newCampaign(1, difficulty, 1);
        c.res.people = people;
        expect(consumption(copy(c, (k) => (k.flags.ration = true)))).toBeLessThan(consumption(c));
      }
  });

  test("夜の整備：甲板員が増えた分と、直らない夜は、付けた部位の装甲に出る", () => {
    let shown = 0;
    const fitted = st.hubs.filter((c) => {
      const on = mountedUids(c);
      return c.parts.some((p) => on.has(p.uid) && part(p.def).armor > 4);
    });
    expect(fitted.length).toBeGreaterThan(st.hubs.length / 2);
    for (const c of fitted) {
      const night = (f: (k: Campaign) => void) => {
        const k = copy(c, (x) => {
          delete x.flags.no_repair_tonight;
          const on = mountedUids(x);
          for (const p of x.parts) if (on.has(p.uid) && part(p.def).armor > 4) p.hp = 0;
          f(x);
        });
        const before = armorOf(k);
        passDays(k, 1);
        const first = armorOf(k) - before;
        passDays(k, 1);
        return { first, second: armorOf(k) - before - first };
      };
      const plain = night(() => {});
      expect(plain.first).toBeGreaterThan(0);
      const tired = night((k) => (k.flags.no_repair_tonight = true));
      expect(tired.first).toBe(0);
      expect(tired.second).toBeGreaterThan(0);
      if (night((k) => (k.flags.crew = Number(k.flags.crew ?? 0) + 1)).first > plain.first) shown++;
    }
    expect(shown).toBeGreaterThan(fitted.length * 0.9);
  });
});

describe("甲板でできることは、通しで着いた甲板のどれでも書いたとおりに働く", () => {
  test("一日休むと、日が一日、潮が一日ぶん、負傷が一日ぶん進む", () => {
    for (const c of st.hubs) {
      const k = copy(c, (x) => (x.tide = -50));
      for (const p of Object.values(k.pilots)) if (p.alive) p.injury = INJURY_DAYS;
      const [rate, eat] = [tidePerDay(k), consumption(k)];
      k.res.provisions = 40;
      rest(k);
      expect(k.day).toBe(c.day + 1);
      expect(k.tide + 50).toBeCloseTo(rate);
      expect(k.res.provisions).toBe(40 - eat);
      for (const p of Object.values(k.pilots)) if (p.alive) expect(p.injury).toBe(INJURY_DAYS - 1);
    }
  });

  test("糧を集めると、書いた糧が入り、潮が半日ぶん近づき、その場所では二度できない", () => {
    let n = 0;
    for (const c of st.hubs) {
      const k = copy(c, (x) => (x.tide = -50));
      const got = gatherYield(k);
      if (got <= 0) continue;
      n++;
      const rate = tidePerDay(k);
      const had = k.res.provisions;
      expect(gather(k)).toBe(got);
      expect(k.res.provisions - had).toBe(got);
      expect(k.tide + 50).toBeCloseTo(rate / 2);
      expect(gatherYield(k)).toBe(0);
    }
    expect(n).toBeGreaterThan(10);
  });

  test("寄り道は半日かかり、その戦場へ出て、二度は行けない", () => {
    let n = 0;
    for (const c of st.hubs) {
      const so = sortieOf(c);
      const k = copy(c, (x) => (x.tide = -50));
      const rate = tidePerDay(k);
      sortie(k);
      if (!so || k.stage.t !== "deploy") continue;
      n++;
      expect(k.stage.mission).toBe(so.mission);
      expect(k.tide + 50).toBeCloseTo(rate / 2);
      expect(sortieOf(k)).toBeNull();
    }
    expect(n).toBeGreaterThan(3);
  });

  test("母脚の梁で組むと殻が一機出せるようになり、積める量が書いた分だけ減り、今夜は直らない", () => {
    let n = 0;
    let over = 0;
    for (const c of st.hubs) {
      const k = copy(c, (x) => {
        for (const p of [...x.parts]) jettison(x, { uid: p.uid });
        x.flags.cobbled = 0;
      });
      if (passed(c)) {
        expect(cobble(k)).toBeNull();
        over++;
        continue;
      }
      const cap = holdCapacity(k);
      expect(shellsPossible(k)).toBe(0);
      expect(cobble(k)).not.toBeNull();
      expect(shellsPossible(k)).toBe(1);
      expect(cap - holdCapacity(k)).toBe(BEAM_HOLD);
      expect(k.flags.no_repair_tonight).toBe(true);
      n++;
    }
    expect(n).toBeGreaterThan(10);
    expect(over).toBeGreaterThan(0);
  });

  test("鋳る、直す、解くは、画面に出す値段と同じだけ資材を動かす", () => {
    for (const c of st.hubs) {
      const k = copy(c, (x) => (x.res.scrap = 60));
      forgeCore(k);
      expect(60 - k.res.scrap).toBe(FORGE_COST);
      const made = k.parts.at(-1)!;
      expect(part(made.def).slot).toBe("core");
      made.hp = 1;
      const cost = repairCost(k, made.uid);
      const had = k.res.scrap;
      expect(cost).toBeGreaterThan(0);
      expect(repair(k, made.uid)).toBe(true);
      expect([had - k.res.scrap, made.hp]).toEqual([cost, part(made.def).armor]);
      const worth = scrapValue(k, made.uid);
      const then = k.res.scrap;
      dismantle(k, made.uid);
      expect(k.res.scrap - then).toBe(worth);
      expect(k.parts.includes(made)).toBe(false);
    }
  });
});

describe("戦いの後に書くことは、実際に起きたことと同じ", () => {
  const after = (scene: string, flags: Record<string, unknown>) => {
    const list = st.returns.get(scene) ?? [];
    expect(list.length, scene).toBeGreaterThan(0);
    return list.map((c) => {
      const a = copy(c, (k) => {
        Object.assign(k.flags, flags);
        k.res.people = 40;
      });
      const b = structuredClone(a);
      const said: string[] = [];
      for (let i = 0; i < 60; i++) {
        const s = sceneStep(b);
        if (s.kind !== "say") break;
        said.push(s.t);
        sceneNext(b);
      }
      return { a, b, said: said.join("") };
    });
  };

  test("六番渡り：人を連れ出せば三人増え、連れ出せなければ増えない", () => {
    for (const { a, b } of after("wreck", { saved_fumi: true })) expect(b.res.people - a.res.people).toBe(3);
    for (const { a, b } of after("wreck", { saved_fumi: false, saved_kuro: false })) expect(b.res.people).toBe(a.res.people);
  });

  test("隧道：ゲンを助ければ、毎晩の整備が一つ増える", () => {
    for (const { a, b } of after("tunnel", { saved_gen: true })) expect(crewRepair(b) - crewRepair(a)).toBe(1);
    for (const { a, b } of after("tunnel", { saved_gen: false })) expect(crewRepair(b)).toBe(crewRepair(a));
  });

  test("窪地：ナナが戻らなければ一人減り、後の夜にナナは出てこない", () => {
    const e = EVENTS.find((x) => x.id === "ev_fever")!;
    for (const { a, b } of after("night", { saved_nana: false })) {
      expect(a.res.people - b.res.people).toBe(1);
      delete b.flags.seen_ev_fever;
      expect(eventOpen(b, e)).toBe(false);
    }
  });

  test("峠：殻が一機も戻らなければ、言った人数だけ減る", () => {
    for (const { a, b, said } of after("pass", { escaped_pass: false })) {
      expect(a.res.people - b.res.people).toBe(10);
      expect(said).toContain("十人");
      expect(b.flags.pass_failed).toBe(true);
    }
  });

  test("風除けの窪地の夜：潮が跳ねた分は、サヨの言う日数と同じ", () => {
    const heard = new Set<string>();
    for (const c0 of st.returns.get("night")!)
      for (const heart of [true, false])
        for (const gap of [0.4, 1.2, 1.7, 2.2, 3, 5]) {
          const c = copy(c0, (k) => {
            k.relics = heart ? ["heart"] : [];
            k.stage = { t: "scene", id: "night", pc: 0 };
          });
          c.tide = node(c.node).x - gap * tidePerDay(c);
          const was = c.tide;
          let said = "";
          for (let i = 0; i < 9; i++) {
            const s = sceneStep(c);
            if (s.kind !== "say") break;
            said += s.t;
            sceneNext(c);
          }
          const moved = (c.tide - was) / tidePerDay(c);
          const leap = /一晩で([\d.]+)日分/.exec(said)?.[1];
          if (leap) expect(Math.abs(Number(leap) - moved), said).toBeLessThanOrEqual(0.1);
          else if (said.includes("すぐ後ろ")) expect([moved, gap < 1]).toEqual([0, true]);
          else {
            expect(said).toMatch(/最後尾から[1一]日のところまで寄せた/);
            expect((node(c.node).x - c.tide) / tidePerDay(c)).toBeCloseTo(1);
            expect(moved).toBeGreaterThan(0);
          }
          heard.add(leap ? "跳ねた" : said.includes("すぐ後ろ") ? "後ろ" : "寄せた");
        }
    expect(heard.size).toBe(3);
  });

  test("湧き水：着いただけで糧が増える", () => {
    const c = newCampaign(1, "normal", 1);
    c.stage = { t: "scene", id: "spring", pc: 0 };
    const had = c.res.provisions;
    for (let i = 0; i < 9 && sceneStep(c).kind === "say"; i++) sceneNext(c);
    expect(c.res.provisions - had).toBe(10);
  });

  test("残した敵と角の知らせは、甲板の「あと何日」が減った分と一致する", () => {
    let checked = 0;
    for (const c of deployed("pass")) {
      const k = structuredClone(c);
      k.res.people = 40;
      k.res.provisions = 3;
      const b = field(k, "pass");
      for (const u of b.units) if (u.side === "ally") u.state = "out";
      const guard = structuredClone(b.units.find((u) => u.ai === "keeper") ?? b.units.find((u) => u.ai === "boss")!);
      b.units.push(...[1, 2].map((i) => ({ ...guard, id: `r${i}`, ai: "raider" as const, state: "active" as const, cargo: [] })));
      const keepers = b.units.filter((u) => u.ai === "keeper" && u.state === "active").length;
      const r = finishBattle(k, b);
      const x = c.tide + keepers * PURSUIT_TIDE + PURSUIT_BOSS;
      expect(k.tide).toBeCloseTo(x);
      const told = r.pursuit.flatMap((t) => [...t.matchAll(/潮が([\d.]+)日ぶん近づいた/g)].map((m) => Number(m[1])));
      expect(told.length).toBe(keepers ? 2 : 1);
      const real = (k.tide - c.tide) / tidePerDay(k);
      expect(Math.abs(told.reduce((p, q) => p + q, 0) - real)).toBeLessThanOrEqual(0.1);
      expect(k.res.people).toBe(40 - TERMS.hornToll);
      expect(r.pursuit.join()).toContain(`${TERMS.hornToll}人が呑まれた`);
      expect(k.res.provisions).toBe(Math.max(0, 3 - 2 * PURSUIT_FOOD));
      expect(r.pursuit.join()).toContain("糧を3盗んだ");
      checked++;
    }
    expect(checked).toBeGreaterThan(10);
  });

  test("持ち帰った荷は、書いた種類と量で母脚に入る", () => {
    for (const c of deployed("outpost")) {
      const k = structuredClone(c);
      const b = field(k, "outpost");
      const u = b.units.find((x) => x.side === "ally")!;
      const cargo: Cargo[] = [
        { kind: "supply", what: "provisions", amount: 7 },
        { kind: "supply", what: "scrap", amount: 4 },
        { kind: "part", def: "arm_hook", hp: 2 },
        { kind: "relic", id: "joint" },
        { kind: "person", id: "roku", name: "作業員ロク" },
      ];
      u.cargo = cargo;
      for (const x of b.units) x.state = x.side === "ally" ? "out" : "down";
      const [p, s, n, spare] = [k.res.provisions, k.res.scrap, k.res.people, spareParts(k).length];
      finishBattle(k, b);
      expect([k.res.provisions - p, k.res.scrap - s, k.res.people - n, spareParts(k).length - spare]).toEqual([7, 4, 1, 1]);
      expect(k.relics).toContain("joint");
      expect(k.rescued).toContain("作業員ロク");
    }
  });
});

describe("昇格で選ぶ技は、後回しにしても失わない", () => {
  const learn = (p: Campaign["pilots"][string]) => {
    const got: string[][] = [];
    while (owedTraits(p)) {
      const opts = rankOptions(p);
      expect(opts.length).toBeGreaterThan(1);
      got.push(opts);
      p.traits.push(opts[0]!);
    }
    return got;
  };

  test("位2と位3を続けて後回しにしても、技を二回、位ごとの候補から選べる", () => {
    const c = newCampaign(1, "normal", 1);
    const p = c.pilots.haru!;
    gainXp(p, 4);
    expect([p.rank, owedTraits(p)]).toEqual([2, 1]);
    gainXp(p, 5);
    expect([p.rank, owedTraits(p)]).toEqual([3, 2]);
    expect(promoted(c)).toEqual([p]);
    const got = learn(p);
    expect(got[0]).toEqual(RANK_TRAITS[0]);
    expect(got[1]).toContain("swift");
    expect(p.traits.length).toBe(3);
    expect(promoted(c)).toEqual([]);
  });

  test("一度の経験で位が二つ上がっても、技を二回選べる", () => {
    for (const id of Object.keys(PILOTS)) {
      const p = structuredClone(PILOTS[id]!);
      gainXp(p, 20);
      expect(p.rank).toBe(3);
      expect(learn(p).length).toBe(3 - PILOTS[id]!.rank);
    }
  });

  test("技を失ったまま残っている記録は、読み直すと失った分を選べる", () => {
    const c = newCampaign(1, "normal", 1);
    const p = c.pilots.haru!;
    Object.assign(p, { rank: 3, xp: 12, traits: ["scavenger", "swift"] });
    const old = { ...c, pendingRank: [] };
    const back = decode(encode(old as Campaign));
    expect(promoted(back).map((x) => x.id)).toEqual(["haru"]);
    expect(rankOptions(back.pilots.haru!)).toEqual(RANK_TRAITS[0]);
    const waiting = { ...c, pendingRank: ["haru"] };
    expect(owedTraits(decode(encode(waiting as Campaign)).pilots.haru!)).toBe(1);
  });

  test("通しで現れる乗り手は、位の分だけ技を持つか、選べる", () => {
    for (const c of [...st.hubs, ...st.routes])
      for (const p of Object.values(c.pilots)) {
        const base = PILOTS[p.id]!;
        expect(p.traits.length + owedTraits(p)).toBe(base.traits.length + p.rank - base.rank);
        expect(new Set(p.traits).size).toBe(p.traits.length);
      }
  });

  test("倒れた乗り手の昇格は待たない", () => {
    const c = newCampaign(1, "normal", 1);
    gainXp(c.pilots.haru!, 4);
    c.pilots.haru!.alive = false;
    expect(promoted(c)).toEqual([]);
  });
});

describe("次の朝に変わることは、二周目に実際に変わる", () => {
  const none: Echo = { rescued: [], horn: false, shellless: false };
  const start = (e: Partial<Echo>, cycle = 2) => newCampaign(1, "normal", cycle, { ...none, ...e });
  const boss = (c: Campaign) => field(c, "pass").units.find((u) => u.ai === "boss")!.parts.back!.hp;
  const gate = (c: Campaign) => {
    const b = field(c, "pass");
    return b.pillarHp[b.gate![0]!]!;
  };
  const jin = (c: Campaign) => {
    c.stage = { t: "scene", id: "ev_serpent", pc: 0 };
    let said = "";
    for (let i = 0; i < 9; i++) {
      const s = sceneStep(c);
      if (s.kind !== "say") break;
      said += s.t;
      sceneNext(c);
    }
    return said;
  };

  test("角を折れば角が、門を抜ければ門が、書いた値に固くなる", () => {
    const [horn, door] = [start({ horn: true }), start({})];
    expect(echoNotes({ ...none, horn: true }, 1).join()).toContain(`→${boss(horn)}`);
    expect(echoNotes(none, 1).join()).toContain(`→${gate(door)}`);
    expect([boss(door), gate(horn)]).toEqual([part("back_horn").armor, 6]);
  });

  test("盛られた門は、白蛇が立て直した後も同じ厚さで立つ", () => {
    const b = field(start({}), "pass");
    const i = b.gate![0]!;
    b.terrain[i] = "rubble";
    b.pillarHp[i] = 0;
    b.gateFell = { [i]: 0 };
    for (let t = 0; t < 8 && (b.terrain[i] as string) !== "gate"; t++) {
      hold(b);
      for (const u of b.units) if (u.side === "ally") u.x = 1;
      for (const u of b.units) if (u.side === "ally") u.x = 5;
      apply(b, { t: "endTurn" });
    }
    expect(b.terrain[i]).toBe("gate");
    expect(b.pillarHp[i]).toBe(ECHO_GATE_HP);
  });

  test("ジンの言う発数で、その周の門が崩れる", () => {
    const need = (c: Campaign) => Math.ceil(gate(c) / part("arm_cannon").weapon!.dmg);
    for (const c of [start({}, 1), start({ horn: true }), start({})])
      expect(jin(structuredClone(c))).toContain(`${"〇一二三四"[need(c)]}発で崩れる`);
    expect(need(start({}))).toBeGreaterThan(need(start({ horn: true })));
  });

  test("殻を失った周の次は、ソウの乗った殻が最初の朝から出せる", () => {
    const c = start({ shellless: true });
    const f = c.frames.find((x) => x.pilot === "sou");
    expect(f).toBeDefined();
    expect(field(c, "outpost").units.filter((u) => u.side === "ally" && !u.foot).length).toBeGreaterThan(1);
    expect(start({}).frames.some((x) => x.pilot === "sou")).toBe(false);
  });

  test("オトを救った周の次は、前哨でオトが加わる。ニレの集落は糧を持って待つ", () => {
    const c = start({ rescued: ["潮見のオト", "ニレの集落の人々（8人）"] });
    expect([c.flags.echo_oto, c.flags.echo_elm]).toEqual([true, true]);
    const pc = sceneOps("opening2").findIndex((o) => o.op === "battle") + 1;
    c.stage = { t: "scene", id: "opening2", pc };
    const had = c.res.people;
    for (let i = 0; i < 20 && sceneStep(c).kind === "say"; i++) sceneNext(c);
    expect(c.res.people - had).toBe(1);
    expect([c.flags.knows_pressure, c.flags.took_oto]).toEqual([true, true]);
    expect(c.rescued).toContain("潮見のオト");
  });

  test("南の旧道は二周目だけに開く", () => {
    const go = (cycle: number) => {
      const c = start({}, cycle);
      c.stage = { t: "route" };
      travel(c, "oldroad");
      return c.node;
    };
    expect([go(1), go(2)]).toEqual(["start", "oldroad"]);
  });

  test("終幕に着いた周の結び方は、次の周の始まりに渡る", () => {
    const c = newCampaign(1, "normal", 1);
    c.flags.horn_broken = true;
    c.rescued = ["潮見のオト"];
    expect(echoOf(c)).toEqual({ rescued: ["潮見のオト"], horn: true, shellless: false });
  });
});

type Has = (mission: string) => boolean;
const carries =
  (f: (c: Cargo) => boolean): Has =>
  (m) =>
    MISSIONS[m]!.pickups.some((p) => p.items.some(f));
const slot = (s: string) => carries((c) => c.kind === "part" && part(c.def).slot === s);
const foe =
  (ais: string[]): Has =>
  (m) =>
    [...MISSIONS[m]!.enemies, ...(MISSIONS[m]!.reinforcements ?? [])].some((e) => ais.includes(ENEMIES[e.type]!.ai ?? ""));
const RAIDERS = ["raider", "guard", "chief", "porter", "sniper"];
const HINT_WORDS: [RegExp, Has | null][] = [
  ...Object.values(PARTS)
    .filter((p) => p.salvageable && p.name.length > 1)
    .map((p): [RegExp, Has] => [new RegExp(p.name), carries((c) => c.kind === "part" && c.def === p.id)]),
  [/銛の腕/, carries((c) => c.kind === "part" && c.def === "arm_harpoon")],
  [/白化獣/, foe(["beast"])],
  [/潮守/, foe(["keeper"])],
  [/狙撃手/, foe(["sniper"])],
  [/野盗/, foe(RAIDERS)],
  [/糧/, carries((c) => c.kind === "supply" && c.what === "provisions")],
  [/資材/, carries((c) => c.kind === "supply" && c.what === "scrap")],
  [/脚/, slot("legs")],
  [/胴/, slot("core")],
  [/三本の坑道/, (m) => MISSIONS[m]!.map.filter((r) => /^[^#]{5}/.test(r) && r.split("#").length < 4).length >= 3],
  [/奥の台/, (m) => MISSIONS[m]!.enemies.some((e) => ENEMIES[e.type]!.ai === "sniper" && MISSIONS[m]!.height![e.y]![e.x] !== "0")],
  [/がいる|が残っている|が見張っている|に散り|に|と|が|。|、|の$/, null],
];

function strayHints(hint: string, mission: string): string[] {
  const out: string[] = [];
  let rest = hint;
  for (const [re, ok] of HINT_WORDS) {
    const all = new RegExp(re.source, "g");
    if (all.test(rest) && ok && !ok(mission)) out.push(`${re.source}が戦場に無い`);
    rest = rest.replace(all, "");
  }
  return rest ? [...out, `確かめられない言葉「${rest}」`] : out;
}

describe("案内に書いたものは、着いた先にある", () => {
  const sorties = ROUTE.filter((n) => n.sortie);
  test.each(sorties.map((n) => [n.sortie!.label, n.sortie!]))("%s", (_l, s) => {
    expect(strayHints(s.hint, s.mission)).toEqual([]);
    for (const extra of ["重砲の腕がある。", "殻の心臓。", "銛の腕と背嚢。"])
      expect(strayHints(`${s.hint}${extra}`, s.mission).length).toBeGreaterThan(0);
  });
});

test("行路の案内に書いた敵と荷は、着いた先の戦場にある", () => {
  const claims: [RegExp, Has][] = [
    [/白化獣/, foe(["beast"])],
    [/潮守/, foe(["keeper"])],
    [/野盗/, foe(RAIDERS)],
    [/胴/, slot("core")],
    [/糧の箱/, carries((c) => c.kind === "supply" && c.what === "provisions")],
    [/関節/, carries((c) => c.kind === "relic" && c.id === "joint")],
    [/脈打つ/, carries((c) => c.kind === "relic" && c.id === "heart")],
  ];
  let said = 0;
  for (const n of ROUTE) {
    if (!n.scene) continue;
    const fights = sceneOps(n.scene).flatMap((o) => (o.op === "battle" ? [o.mission] : []));
    for (const [re, ok] of claims)
      if (re.test(n.hint)) {
        said++;
        expect(fights.some(ok), `${n.label} ${n.hint}`).toBe(true);
      }
  }
  expect(said).toBeGreaterThan(8);
});

describe("盾は、説明どおりの割合で胴への弾を受ける", () => {
  const caught3 = (over: (u: Unit) => void) => {
    setRecordEvents(false);
    const c = newCampaign(1, "normal", 1);
    const b = field(c, "outpost");
    const u = b.units.find((x) => x.side === "ally" && shieldArm(x))!;
    const e = b.units.find((x) => x.side === "enemy")!;
    e.parts.armR = { def: "arm_blade", hp: 9 };
    b.terrain.fill("plain");
    Object.assign(e, { x: u.x + 1, y: u.y });
    over(u);
    const arm = (["armL", "armR"] as const).find((s) => u.parts[s]?.def === "arm_shield")!;
    let [shield, core, hits] = [0, 0, 0];
    for (let i = 0; i < 3000; i++) {
      for (const s of ["core", arm] as const) if (u.parts[s]!.hp > 0) u.parts[s]!.hp = 99;
      const was = u.parts[arm]!.hp;
      fire(b, e, weapons(e)[0]!.slot, u, "core");
      if (!b.log.at(-1)!.text.includes("外れた")) hits++;
      if (u.parts[arm]!.hp < was) shield++;
      else if (u.parts.core!.hp < 99) core++;
    }
    expect(shield + core).toBe(hits);
    return shield / hits;
  };
  test("3度に1度ほど受け、壊れた盾は受けない", () => {
    const rate = caught3(() => {});
    expect(rate).toBeGreaterThan(0.28);
    expect(rate).toBeLessThan(0.4);
    expect(caught3((u) => void (u.parts.armL = { def: "arm_shield", hp: 0 }))).toBe(0);
    expect(PARTS.arm_shield!.desc).toContain("3度に1度");
  });
});

test("行路の地名は、隣の印にも他の地名にも重ならない", () => {
  const bad: string[] = [];
  for (const cycle of [1, 2]) {
    const shown = ROUTE.filter((n) => !n.secret || cycle > 1);
    const label = (n: (typeof ROUTE)[number]) => n.label.length * 14 + 10;
    for (const [w, h] of [
      [1024, 768],
      [1280, 720],
      [1366, 768],
      [1440, 900],
      [1920, 1080],
    ] as const) {
      const pts = shown.map((n) => ({ ...widePos(w, h, n), w: label(n) }));
      const dys = placeLabels(pts, (i) => labelSide(shown[i]!, false));
      if (collisions(pts, dys) > 0) bad.push(`${cycle}周目 ${w}×${h}`);
    }
    for (const w of [320, 360, 393, 430, 768]) {
      const pts = shown.map((n) => ({ x: narrowX(w, n), y: n.x * UNIT, w: label(n) }));
      const dys = placeLabels(pts, (i) => labelSide(shown[i]!, true));
      if (collisions(pts, dys) > 0) bad.push(`${cycle}周目 幅${w}`);
    }
  }
  expect(bad).toEqual([]);
});

test("盤の向きが変わるスマホでも合うよう、戦場の説明は画面の上下左右で場所を言わない", () => {
  for (const m of Object.values(MISSIONS)) expect(`${m.name} ${m.objective}${m.intro ?? ""}`).not.toMatch(/盤の[上下左右]|[上下左右]の端/);
});
