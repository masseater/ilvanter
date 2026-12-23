import { describe, expect, test } from "vite-plus/test";
import { setRecordEvents } from "../src/core/battle.ts";
import {
  ECHO_GATE_HP,
  addPart,
  canCobble,
  caught,
  cobble,
  consumption,
  deployable,
  gatherYield,
  holdWeight,
  repairCost,
  tidePressure,
  crewRepair,
  echoNotes,
  finishBattle,
  gainXp,
  holdCapacity,
  jettison,
  newCampaign,
  nextRankXp,
  overloaded,
  passDays,
  passed,
  startBattle,
  tidePerDay,
  travelDays,
  type Campaign,
  type Echo,
} from "../src/core/campaign.ts";
import { eventOpen, gameOverCheck, gather, rest, sceneChoose, sceneNext, sceneStep, sortie, travel } from "../src/core/flow.ts";
import { cycleLabel, nextCycle, sceneOps } from "../src/core/story.ts";
import type { Battle, Slot, Unit } from "../src/core/types.ts";
import { EVENTS } from "../src/data/events.ts";
import { part } from "../src/data/parts.ts";
import { ROUTE, node } from "../src/data/route.ts";

setRecordEvents(false);

const camp = (f: (c: Campaign) => void = () => {}, cycle = 1): Campaign => {
  const c = newCampaign(1, "normal", cycle);
  f(c);
  return c;
};
const hub = (at: string, f: (c: Campaign) => void = () => {}) =>
  camp((c) => {
    c.node = at;
    c.stage = { t: "hub" };
    c.tide = node(at).x - 5;
    f(c);
  });
const fight = (c: Campaign, mission: string): Battle =>
  startBattle(
    c,
    mission,
    c.frames.map((f) => f.id),
  );
const mine = (b: Battle) => b.units.filter((u) => u.side === "ally" && !u.foot);
const end = (b: Battle, state: Unit["state"] = "out") => {
  for (const u of mine(b)) u.state = state;
  b.phase = "ended";
  b.result = state === "out" ? "escaped" : "wiped";
  return b;
};
const words = (c: Campaign, id: string, pc = 0): string[] => {
  c.stage = { t: "scene", id, pc };
  const out: string[] = [];
  for (let i = 0; i < 80; i++) {
    const s = sceneStep(c);
    if (s.kind === "say") {
      out.push(s.t);
      sceneNext(c);
    } else if (s.kind === "choice") {
      out.push(...s.options.map((o) => o.label));
      sceneChoose(c, s.options.findLast((o) => o.enabled)!.index);
    } else break;
  }
  return out;
};
const after = (id: string) => sceneOps(id).findIndex((o) => o.op === "battle") + 1;

describe("潮が追いつくと、渡りは終わる", () => {
  const edge = (gap: number) => hub("spring", (c) => (c.tide = node("spring").x - gap));
  test("母脚のいる所まで潮が来ると終わり、来なければ続く", () => {
    const [near, on] = [edge(0.01), edge(0)];
    expect([caught(near), caught(on)]).toEqual([false, true]);
    expect(gameOverCheck(near)).toBe(false);
    expect(near.stage.t).toBe("hub");
    expect(gameOverCheck(on)).toBe(true);
    expect(on.stage).toMatchObject({ t: "gameOver", reason: expect.stringContaining("潮が母脚に追いついた") });
  });
  test("休む、集める、寄り道する、歩く、のどれでも、その間に追いつかれれば終わる", () => {
    const acts: Record<string, (c: Campaign) => unknown> = {
      休む: rest,
      集める: gather,
      寄り道: sortie,
      歩く: (c) => {
        c.stage = { t: "route" };
        travel(c, node(c.node).next[0]!);
      },
    };
    const at: Record<string, string> = { 寄り道: ROUTE.find((n) => n.sortie)!.id };
    for (const [name, act] of Object.entries(acts)) {
      const c = hub(at[name] ?? "spring", (x) => (x.res.people = 40));
      c.tide = node(name === "歩く" ? node(c.node).next[0]! : c.node).x - tidePerDay(c) * 0.3;
      act(c);
      expect([name, c.stage.t]).toEqual([name, "gameOver"]);
    }
  });
  test("先導を失うか、乗り手がいなくなると終わる", () => {
    const lost = hub("spring", (c) => (c.pilots.sendo!.alive = false));
    expect(gameOverCheck(lost)).toBe(true);
    const none = hub("spring", (c) => {
      for (const p of Object.values(c.pilots)) p.alive = false;
    });
    expect(gameOverCheck(none)).toBe(true);
  });
});

describe("糧", () => {
  test("1日に食べる分だけ減り、足りる間は誰も降りない", () => {
    const c = hub("spring", (x) => (x.res.provisions = consumption(x)));
    const people = c.res.people;
    expect(passDays(c, 1)).toEqual([]);
    expect([c.res.provisions, c.res.people]).toEqual([0, people]);
  });
  test("尽きると、日ごとに二人が母脚を降り、そのことを知らせる", () => {
    const c = hub("spring", (x) => (x.res.provisions = 0));
    const people = c.res.people;
    const notes = passDays(c, 3);
    expect(c.res.people).toBe(people - 6);
    expect(notes.filter((n) => n.includes("糧が尽きた") && n.includes("2人"))).toHaveLength(3);
  });
  test("足りないときは残りをすべて食べ、人は0より減らない", () => {
    const c = hub("spring", (x) => {
      x.res.provisions = 1;
      x.res.people = 40;
    });
    passDays(c, 1);
    expect([c.res.provisions, c.res.people]).toEqual([0, 38]);
    c.res.people = 1;
    passDays(c, 1);
    expect(c.res.people).toBe(0);
  });
});

describe("日が進むと", () => {
  test("潮が1日分近づき、負傷が1日分癒え、付けた部位が直り、予備は直らない", () => {
    const c = hub("spring", (x) => (x.pilots.haru!.injury = 2));
    const on = c.parts.find((p) => p.uid === c.frames[0]!.slots.core)!;
    on.hp = 1;
    const off = addPart(c, "core_std", 1);
    const tide = c.tide;
    passDays(c, 1);
    expect(c.tide - tide).toBeCloseTo(tidePerDay(c), 9);
    expect(c.pilots.haru!.injury).toBe(1);
    expect([on.hp, off.hp]).toEqual([1 + crewRepair(c), 1]);
  });
  test("潮が越えた集落は呑まれ、名を挙げて一度だけ知らせる", () => {
    const town = ROUTE.find((n) => n.settlement)!;
    const c = hub("eve", (x) => {
      x.tide = town.x - tidePerDay(x) * 0.5;
      for (const n of ROUTE) if (n.x < town.x) x.flags[`swallowed_${n.id}`] = true;
    });
    expect(c.flags[`swallowed_${town.id}`]).toBeUndefined();
    const told = passDays(c, 1);
    expect(c.flags[`swallowed_${town.id}`]).toBe(true);
    expect(told).toContain(`${town.label}が潮に呑まれた。`);
    c.tide -= tidePerDay(c);
    expect(passDays(c, 1).join()).not.toContain(town.label);
  });
  test("集落でない所は、呑まれても知らせない", () => {
    const wild = ROUTE.find((n) => !n.settlement && n.x > 0)!;
    const c = hub("eve", (x) => (x.tide = wild.x - tidePerDay(x) * 0.5));
    expect(passDays(c, 1).join()).not.toContain(`${wild.label}が潮に呑まれた`);
  });
  test("積みすぎると一日余計にかかる", () => {
    const c = hub("spring");
    const to = node("spring").next[0]!;
    const days = travelDays(c, to);
    for (let i = 0; !overloaded(c); i++) {
      expect(i).toBeLessThan(20);
      addPart(c, "core_iron");
    }
    expect(travelDays(c, to)).toBe(days + 1);
  });
});

describe("戦いから帰ると", () => {
  test("経験は、出た分2に、倒した数と、離脱した分1を足した数", () => {
    const c = camp();
    const b = fight(c, "outpost");
    const [a, z] = mine(b);
    a!.kills = 3;
    end(b);
    z!.state = "down";
    const got = Object.fromEntries(finishBattle(c, b).xp.map((x) => [x.pilot, x.gain]));
    expect(got).toEqual({ [a!.pilotId!]: 6, [z!.pilotId!]: 2 });
    expect(c.pilots[a!.pilotId!]!.xp).toBe(6);
  });
  test("経験が貯まると位が上がる", () => {
    const p = camp().pilots.haru!;
    expect(nextRankXp(p)).toBe(4);
    expect(gainXp(p, 3).rankUp).toBe(false);
    expect(gainXp(p, 1).rankUp).toBe(true);
    expect([p.rank, nextRankXp(p)]).toEqual([2, 9]);
  });
  test("倒れた殻の部位のうち、残骸に残ったものは壊れて戻り、ほかは失われる", () => {
    const c = camp();
    const b = fight(c, "outpost");
    const u = mine(b)[0]!;
    const uid = (s: Slot) => u.parts[s]!.uid!;
    const [back, gone] = [uid("legs"), uid("core")];
    b.pickups.push({ id: "w", x: 5, y: 5, label: "残骸", items: [{ kind: "part", def: u.parts.legs!.def, hp: 5, uid: back }] });
    end(b);
    u.state = "down";
    const r = finishBattle(c, b);
    expect(c.parts.find((p) => p.uid === back)?.hp).toBe(0);
    expect(c.parts.some((p) => p.uid === gone)).toBe(false);
    expect(r.recovered).toEqual([part(u.parts.legs!.def).name]);
  });
  test("離脱した殻の傷は、そのまま母脚へ帰る", () => {
    const c = camp();
    const b = fight(c, "outpost");
    const u = mine(b)[0]!;
    u.parts.core!.hp = 3;
    finishBattle(c, end(b));
    expect(c.parts.find((p) => p.uid === u.parts.core!.uid)!.hp).toBe(3);
  });
});

describe("甲板と旅の決まり", () => {
  const eased = (d: "easy" | "normal" | "hard") => newCampaign(1, d, 1);
  test("難しさで、潮の速さと糧の減りが変わる", () => {
    const rate = (["easy", "normal", "hard"] as const).map((d) => +(tidePerDay(eased(d)) - tidePressure(eased(d))).toFixed(2));
    expect(rate).toEqual([0.55, 0.68, 0.74]);
    const eat = (["easy", "normal", "hard"] as const).map((d) => {
      const c = eased(d);
      c.res.people = 45;
      return consumption(c);
    });
    expect(eat).toEqual([5, 5, 5]);
    const big = (["normal", "hard"] as const).map((d) => {
      const c = eased(d);
      c.res.people = 40;
      return consumption(c);
    });
    expect(big).toEqual([4, 5]);
  });
  test("積荷は、予備の部位の重さと、糧10ごと資材10ごとに1。予備は重さの分だけ潮を速める", () => {
    const c = camp((x) => Object.assign(x.res, { provisions: 0, scrap: 0 }));
    const base = holdWeight(c);
    Object.assign(c.res, { provisions: 21, scrap: 10 });
    expect(holdWeight(c) - base).toBe(3 + 1);
    const slow = tidePerDay(c);
    addPart(c, "core_std");
    expect(holdWeight(c) - base).toBe(4 + part("core_std").weight);
    expect(tidePerDay(c) - slow).toBeCloseTo(part("core_std").weight / 60, 9);
  });
  test("糧の集まりは場所で違い、同じ場所では二度集められない", () => {
    const per = (kind: string) => {
      const at = ROUTE.find((n) => n.kind === kind && n.id !== "start")!;
      return gatherYield(hub(at.id, (c) => (c.res.people = 100)));
    };
    expect([per("water"), per("village"), per("camp"), per("hazard")]).toEqual([35, 30, 25, 10]);
    const c = hub("spring", (x) => (x.res.people = 40));
    expect(gather(c)).toBe(14);
    expect(gather(c)).toBe(0);
  });
  test("部位を直す資材は、減った装甲2につき1", () => {
    const c = camp();
    expect([12, 11, 8, 0].map((hp) => repairCost(c, addPart(c, "core_std", hp).uid))).toEqual([0, 1, 2, 6]);
  });
  test("負傷した乗り手と、壊れた胴の殻は出せない", () => {
    const c = camp();
    const n = deployable(c).length;
    c.pilots.haru!.injury = 1;
    expect(deployable(c).length).toBe(n - 1);
    c.parts.find((p) => p.uid === c.frames.find((f) => f.pilot === "sendo")!.slots.core)!.hp = 0;
    expect(deployable(c).length).toBe(n - 2);
  });
  test("徒歩で帰っても、背負われて帰っても、乗り手は2日の負傷を負う", () => {
    for (const how of ["foot", "carried"] as const) {
      const c = camp();
      const b = fight(c, "outpost");
      const u = b.units.find((x) => x.pilotId === "haru")!;
      const other = b.units.find((x) => x.pilotId === "sendo")!;
      end(b);
      u.state = "down";
      if (how === "foot") b.units.push({ ...structuredClone(u), id: "w", foot: true, state: "out", parts: {} });
      else other.cargo.push({ kind: "pilot", pilotId: "haru" });
      finishBattle(c, b);
      expect([how, c.pilots.haru!.injury]).toEqual([how, 2]);
    }
  });
  test("戦いで死んだ乗り手は殻から外れる", () => {
    const c = camp();
    const b = end(fight(c, "outpost"));
    b.pilots.haru!.alive = false;
    expect(finishBattle(c, b).pilotsLost).toEqual(["ハル"]);
    expect(c.frames.some((f) => f.pilot === "haru")).toBe(false);
  });
  test("峠に出さずに置いてきた殻があれば、そのことを覚える", () => {
    const of = (n: number) => {
      const c = camp();
      const b = startBattle(
        c,
        "pass",
        c.frames.slice(0, n).map((f) => f.id),
      );
      finishBattle(c, end(b, "down"));
      return !!c.flags.pass_reserve;
    };
    expect([of(1), of(2)]).toEqual([true, false]);
  });
  test("甲板の出来事は、同じものが二度起きない", () => {
    const c = hub("spring", (x) => {
      x.tide = -99;
      x.res.provisions = 999;
    });
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      rest(c);
      if (c.stage.t === "scene") seen.push(c.stage.id);
      c.stage = { t: "hub" };
    }
    expect(seen.length).toBeGreaterThan(5);
    expect(new Set(seen).size).toBe(seen.length);
  });
  test("死んだ乗り手は、場面で口を開かない", () => {
    const talk = (alive: boolean) => {
      const c = hub("eve", (x) => (x.pilots.haru!.alive = alive));
      c.stage = { t: "scene", id: "pass", pc: 0 };
      const who: string[] = [];
      for (let i = 0; i < 60; i++) {
        const s = sceneStep(c);
        if (s.kind !== "say") break;
        who.push(s.s);
        sceneNext(c);
      }
      return who;
    };
    expect(talk(true)).toContain("haru");
    expect(talk(false)).not.toContain("haru");
  });
});

describe("持ち帰れなかった物と人は、後の話に出る", () => {
  const joint = (who: "raider" | "none" | "mine") => {
    const c = camp();
    const b = fight(c, "outpost");
    const it = { kind: "relic" as const, id: "joint" };
    if (who === "raider") b.units.find((u) => u.side === "enemy")!.cargo.push(it);
    if (who === "mine") mine(b)[0]!.cargo.push(it);
    if (who === "raider") b.units.find((u) => u.side === "enemy")!.state = "out";
    finishBattle(c, end(b));
    return c;
  };
  const JOINT = "yard";
  test("関節を野盗に持ち去られたか、置いてきたかで、ジンの言葉が変わる", () => {
    const say = (who: "raider" | "none" | "mine") => words(joint(who), JOINT, after(JOINT)).join();
    expect(joint("raider").flags.robbed_joint).toBe(true);
    expect(joint("none").flags.robbed_joint).toBeUndefined();
    expect(say("raider")).toContain("関節は野盗の背か");
    expect(say("none")).toContain("関節は持ち帰れなかったか");
    expect(say("mine")).not.toMatch(/関節は(野盗の背か|持ち帰れなかったか)/);
  });
  test("峠で離脱しなかった殻だけが、峠に残した殻として記録に残る", () => {
    const c = camp();
    const b = end(fight(c, "pass"));
    const [home, left] = mine(b);
    left!.state = "down";
    finishBattle(c, b);
    expect([c.flags[`left_${left!.frameId}`], c.flags[`fell_pass_${left!.name}`]]).toEqual([true, true]);
    expect([c.flags[`left_${home!.frameId}`], c.flags[`fell_pass_${home!.name}`]]).toEqual([undefined, undefined]);
  });
  test("峠より前に倒れた殻は、峠に残した殻に数えない", () => {
    const c = camp();
    const b = end(fight(c, "outpost"));
    const u = mine(b)[0]!;
    u.state = "down";
    finishBattle(c, b);
    expect(c.flags[`left_${u.frameId}`]).toBeUndefined();
  });
  test("鉄背が峠で倒れたかどうかで、クヌギの終幕の言葉が変わる", () => {
    const last = (fell: boolean) =>
      words(
        camp((c) => {
          c.flags.kunugi_shell = true;
          c.frames[0]!.name = "鉄背";
          c.pilots.kunugi = { ...c.pilots.sendo!, id: "kunugi", name: "クヌギ", avatar: false };
          if (fell) c.flags["fell_pass_鉄背"] = true;
        }),
        "demo_end",
      ).join();
    expect(last(false)).toContain("鉄背も、ここまで来た");
    expect(last(true)).not.toContain("鉄背も、ここまで来た");
  });
});

describe("次の周の知らせ", () => {
  const base: Echo = { rescued: [], horn: false, shellless: false };
  test("前の周にしたことの数だけ、名指しで知らせる", () => {
    const of = (e: Partial<Echo>, cycle = 2) => echoNotes({ ...base, ...e }, cycle);
    expect(of({}, 1)[0]).toContain("南の旧道が開く");
    expect(of({}).join()).not.toContain("南の旧道");
    expect(of({ horn: true })).toEqual([expect.stringContaining("白蛇の角は塩で継がれて固くなる")]);
    expect(of({})).toEqual([expect.stringContaining(`→${ECHO_GATE_HP}`)]);
    expect(of({ shellless: true })).toEqual([expect.stringContaining("最初の朝からソウの殻が出せる")]);
    expect(of({ horn: true, rescued: ["潮見のオト"] })[1]).toContain("オトが灯台ではなく前哨で待ち");
    expect(of({ horn: true, rescued: ["ニレの集落の人々（8人）"] })[1]).toContain("集落の人々が自分たちの糧を持って待っている");
  });
  test("次の周を始めるボタンは、終えた周の次の数で呼ぶ", () => {
    expect([1, 2, 3].map((cycle) => cycleLabel(nextCycle({ cycle })))).toEqual(["二周目を始める", "三周目を始める", "四周目を始める"]);
    expect(nextCycle({})).toBe(2);
  });
});

describe("峠を越えた後の夜", () => {
  const over = (f: (c: Campaign) => void = () => {}) =>
    hub("pass", (c) => {
      c.flags.escaped_pass = true;
      c.day = 14;
      f(c);
    });
  const rich = (c: Campaign) => {
    Object.assign(c.flags, { saved_roku: true, took_refugees: true, escaped_quarry: true, knows_pressure: true });
    c.res.scrap = 30;
    c.res.provisions = 30;
    for (const p of c.parts) p.hp = 1;
    for (let i = 0; i < 4; i++) addPart(c, "core_iron");
    c.pilots.tou = { ...c.pilots.haru!, id: "tou" };
  };
  const FIGHTING = /crew|repairAll|scrap|"part"|xp|dropHeaviest|scrapHeaviest|no_repair_tonight|"heal"|"aim"/;
  test("戦いに備えるための選択は、一つも出ない", () => {
    const c = over(rich);
    expect(passed(c)).toBe(true);
    const open = EVENTS.filter((e) => eventOpen(c, e));
    expect(open.map((e) => e.id)).toContain("ev_forest");
    expect(open.filter((e) => FIGHTING.test(JSON.stringify(e.steps))).map((e) => e.id)).toEqual([]);
    const before = hub("tower", (x) => {
      rich(x);
      x.day = 11;
    });
    expect(EVENTS.filter((e) => eventOpen(before, e) && FIGHTING.test(JSON.stringify(e.steps))).length).toBeGreaterThan(4);
  });
  test("殻が残っていなくても、母脚の梁で殻を組ませない", () => {
    const strip = (c: Campaign) => {
      for (const p of [...c.parts]) jettison(c, { uid: p.uid });
    };
    const [c, d] = [over(strip), hub("tower", strip)];
    expect([canCobble(c), canCobble(d)]).toEqual([false, true]);
    expect(cobble(c)).toBeNull();
    expect(cobble(d)).not.toBeNull();
  });
});

describe("峠の前夜", () => {
  const eve = (f: (c: Campaign) => void = () => {}) => {
    const c = hub("eve", f);
    c.stage = { t: "scene", id: "eve", pc: sceneOps("eve").findIndex((o) => o.op === "choice") };
    const s = sceneStep(c);
    if (s.kind !== "choice") throw new Error("no choice");
    return { c, s };
  };
  const open = (f?: (c: Campaign) => void) =>
    eve(f)
      .s.options.filter((o) => o.enabled)
      .map((o) => o.label);
  test("道を知り、傷も負傷も余る乗り手も無くても、何もしない以外の備えを選べる", () => {
    const left = open((c) => {
      c.flags.pass_scouted = true;
      delete c.pilots.sou;
    });
    expect(left.length).toBe(3);
    expect(left[0]).toContain("早く休ませる");
    expect(left[1]).toContain("囮の灯");
    expect(left[2]).toContain("何もしない");
  });
  test("殻の無い乗り手がいれば、梁の殻で出せる殻が増え、積める量が減る", () => {
    const { c, s } = eve();
    const o = s.options.find((x) => x.label.includes("母脚の梁"))!;
    expect(o.enabled).toBe(true);
    const [n, hold] = [c.frames.length, holdCapacity(c)];
    sceneChoose(c, o.index);
    sceneStep(c);
    expect(c.frames.length).toBe(n + 1);
    expect(c.frames.at(-1)!.pilot).toBe("sou");
    expect(hold - holdCapacity(c)).toBe(3);
    expect(c.flags.no_repair_tonight).toBe(true);
  });
  test("外せる梁が尽きていれば、梁の殻は選べず、理由が出る", () => {
    const { s } = eve((x) => {
      x.flags.cobbled = 6;
    });
    const o = s.options.find((x) => x.label.includes("母脚の梁"))!;
    expect([o.enabled, o.why]).toEqual([false, "外せる梁がもう無い"]);
  });
  test("出撃の前に、潮から離れた所で白蛇を倒すよう知らせる", () => {
    const said = words(hub("pass"), "pass").join();
    expect(said).toContain("潮から離れた所で膝を折らせろ");
    expect(said).toContain("隣の升から背負える");
  });
});
