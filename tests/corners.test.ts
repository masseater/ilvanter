import { describe, expect, test } from "vite-plus/test";
import { planEnemy } from "../src/core/ai.ts";
import { apply, capacity, cargoWeight, salvageWeight, endAllyPhase, moveRange, pickupsNear, setRecordEvents } from "../src/core/battle.ts";
import {
  addPart,
  deployable,
  consumption,
  finishBattle,
  fmtDays,
  frameStats,
  mount,
  muster,
  newCampaign,
  repairCost,
  spareParts,
  startBattle,
} from "../src/core/campaign.ts";
import { gameOverCheck, pickEvent } from "../src/core/flow.ts";
import { applyEffect, kanji, outcome, soundLegs, test as holds } from "../src/core/story.ts";
import { part } from "../src/data/parts.ts";
import type { Battle, Cargo, Unit } from "../src/core/types.ts";

setRecordEvents(false);

const camp = () => {
  const c = newCampaign(5, "normal", 1);
  c.day = 12;
  return c;
};
const fight = (mission: string) => {
  const c = camp();
  c.node = mission;
  return startBattle(
    c,
    mission,
    c.frames.map((f) => f.id),
  );
};
const shells = (b: Battle) => b.units.filter((u) => u.side === "ally" && !u.foot);
const foes = (b: Battle) => b.units.filter((u) => u.side === "enemy");
const lines = (b: Battle) => b.log.map((l) => l.text).join("\n");
const scrap = (amount: number): Cargo => ({ kind: "supply", what: "scrap", amount });
const near = (b: Battle, u: Unit, t: Unit) => {
  t.x = u.x + 1;
  t.y = u.y;
};

describe("荷を降ろす", () => {
  test("背負った乗り手を降ろすと、隣に徒歩の乗り手として立ち、背から消える", () => {
    const b = fight("pass");
    const [u, mate] = shells(b) as [Unit, Unit];
    const pilotId = mate.pilotId!;
    mate.state = "down";
    mate.pilotId = undefined;
    u.cargo = [{ kind: "pilot", pilotId }];
    expect(apply(b, { t: "drop", unit: u.id, index: 0 })).toBeNull();
    expect(u.cargo).toEqual([]);
    const foot = b.units.find((x) => x.foot && x.pilotId === pilotId && x.state === "active")!;
    expect(Math.max(Math.abs(foot.x - u.x), Math.abs(foot.y - u.y))).toBe(1);
    expect(b.pickups.some((p) => p.items.some((i) => i.kind === "pilot"))).toBe(false);
  });

  test("品を降ろすと、足もとに拾える形で残る", () => {
    const b = fight("pass");
    const u = shells(b)[0]!;
    const units = b.units.length;
    u.cargo = [scrap(2)];
    expect(apply(b, { t: "drop", unit: u.id, index: 0 })).toBeNull();
    expect(u.cargo).toEqual([]);
    expect(b.units.length).toBe(units);
    expect(b.pickups.find((p) => p.x === u.x && p.y === u.y)?.items).toEqual([scrap(2)]);
  });
});

describe("できない操作は断り、何も減らさない", () => {
  test("もう無い部位は撃てない", () => {
    const b = fight("quarry");
    const u = shells(b)[0]!;
    const foe = foes(b)[0]!;
    near(b, u, foe);
    foe.parts.legs!.hp = 0;
    const ap = u.ap;
    expect(apply(b, { t: "attack", unit: u.id, weapon: "armR", target: foe.id, slot: "legs" })).toBe("その部位はもう無い");
    expect(u.ap).toBe(ap);
  });

  test("行動が残っていなければ拾えない", () => {
    const b = fight("quarry");
    const u = shells(b)[0]!;
    u.cargo = [scrap(1)];
    apply(b, { t: "drop", unit: u.id, index: 0 });
    const pk = pickupsNear(b, u).find((p) => p.x === u.x && p.y === u.y)!;
    u.ap = 0;
    expect(apply(b, { t: "pickup", unit: u.id, pickup: pk.id, take: [0] })).toBe("行動が残っていない");
    expect(u.cargo).toEqual([]);
    u.ap = 1;
    expect(apply(b, { t: "pickup", unit: u.id, pickup: pk.id, take: [0] })).toBeNull();
    expect(u.cargo).toEqual([scrap(1)]);
  });
});

test("荷が積載いっぱいに近い殻は、歩みがちょうど1縮む", () => {
  const b = fight("quarry");
  const u = shells(b)[0]!;
  u.cargo = [];
  const free = moveRange(b, u);
  while (u.cargo.length < 40 && moveRange(b, u) === free) u.cargo.push(scrap(1));
  expect(capacity(b, u)).toBeGreaterThan(0);
  expect(moveRange(b, u)).toBe(free - 1);
});

test("荷の匂いは、盤に残る殻のうち一番重く積んだ殻の列へ獣を寄せる", () => {
  const b = fight("quarry");
  const [u, gone] = shells(b) as [Unit, Unit];
  gone.y = u.y + 2;
  gone.cargo = Array.from({ length: 12 }, () => scrap(4));
  gone.state = "out";
  u.cargo = Array.from({ length: 6 }, () => scrap(4));
  for (const e of foes(b)) e.state = "down";
  b.incoming = [{ turn: 90, x: b.w - 1, y: 0, type: "beast" }];
  endAllyPhase(b);
  expect(b.incoming.filter((r) => r.type === "beast_lured").map((r) => r.y)).toEqual([u.y]);
});

test("門がもう崩れた後に角を折っても、門が崩れたとは言わない", () => {
  const fell = (cleared: boolean) => {
    const b = fight("pass");
    const boss = b.units.find((u) => u.ai === "boss")!;
    const u = shells(b)[0]!;
    if (cleared) for (const i of b.gate!) b.terrain[i] = "rubble";
    boss.raised = b.turn;
    boss.parts.back!.hp = 1;
    Object.assign(u, { x: boss.x + 3, y: boss.y });
    for (let i = 0; i < 60 && boss.parts.back!.hp > 0; i++) {
      u.ap = 2;
      u.fired = undefined;
      apply(b, { t: "attack", unit: u.id, weapon: "armR", target: boss.id, slot: "back" });
    }
    expect(boss.parts.back!.hp).toBe(0);
    return lines(b);
  };
  expect(fell(false)).toContain("塩の門が、音を立てて崩れ落ちた");
  expect(fell(true)).not.toContain("塩の門が、音を立てて崩れ落ちた");
});

test("門の無い戦場の白蛇は塩の柱を立て、それを知らせ、同じ番に撃ちもする", () => {
  const b = fight("pass");
  const boss = b.units.find((u) => u.ai === "boss")!;
  const u = shells(b)[0]!;
  b.gate = [];
  b.turn = 9;
  b.tide.lastWall = 0;
  Object.assign(u, { x: boss.x - 5, y: boss.y });
  planEnemy(b, boss);
  expect(b.terrain).toContain("pillar");
  expect(lines(b)).toContain("白蛇が塩の柱を立てた。");
});

test("継げるのは、継ぎ手の心得があり、行動が残り、隣にいる味方だけ", () => {
  const b = fight("quarry");
  const [u, mate] = shells(b) as [Unit, Unit];
  const foe = foes(b)[0]!;
  const mend = (target: Unit) => apply(b, { t: "mend", unit: u.id, target: target.id, slot: "core" });
  mate.parts.core!.hp -= 1;
  foe.parts.core!.hp -= 1;
  near(b, u, mate);
  foe.x = u.x;
  foe.y = u.y + 1;
  b.pilots[u.pilotId!]!.traits = [];
  expect(mend(mate)).toBe("継げない");
  b.pilots[u.pilotId!]!.traits = ["mender"];
  expect(mend(foe)).toBe("継げない");
  mate.x = u.x + 2;
  expect(mend(mate)).toBe("継げない");
  near(b, u, mate);
  u.ap = 0;
  expect(mend(mate)).toBe("継げない");
  u.ap = 1;
  expect(mend(mate)).toBeNull();
  expect(u.ap).toBe(0);
});

test("白蛇の塩の柱は、立ててから4番は次を立てない", () => {
  const b = fight("pass");
  const boss = b.units.find((u) => u.ai === "boss")!;
  const u = shells(b)[0]!;
  b.gate = [];
  b.tide.lastWall = 0;
  const raised: number[] = [];
  for (b.turn = 9; b.turn < 18; b.turn++) {
    b.terrain = b.terrain.map((t) => (t === "pillar" ? "rubble" : t));
    Object.assign(u, { x: boss.x - 5, y: boss.y });
    planEnemy(b, boss);
    if (b.terrain.includes("pillar")) raised.push(b.turn);
  }
  expect(raised).toEqual([9, 13, 17]);
});

test("徒歩で戻った乗り手に、殻で戦った経験は付かない", () => {
  const c = camp();
  const b = fight("quarry");
  for (const u of b.units) u.state = u.side === "ally" ? "out" : "down";
  const foot = shells(b)[1]!;
  foot.foot = true;
  b.phase = "ended";
  const who = finishBattle(c, b).xp.map((x) => x.pilot);
  expect(who).toContain(shells(b)[0]!.pilotId);
  expect(who).not.toContain(foot.pilotId);
});

test("残り1の腕の武器は、まだ一覧に出る", () => {
  const c = camp();
  const f = c.frames[0]!;
  const arm = c.parts.find((p) => p.uid === f.slots.armR)!;
  arm.hp = 1;
  const names = frameStats(c, f).weapons;
  arm.hp = 0;
  expect(frameStats(c, f).weapons.length).toBe(names.length - 1);
});

test("最初の日の夜には出来事が起きない", () => {
  const c = camp();
  c.flags.ev_nights = 3;
  c.day = 1;
  expect(pickEvent(c)).toBeNull();
  c.day = 2;
  expect(pickEvent(c)).not.toBeNull();
});

test("持ち替えると、選んだ品だけが入れ替わり、ほかはそのまま残る", () => {
  const b = fight("quarry");
  const u = shells(b)[0]!;
  u.cargo = [scrap(5)];
  apply(b, { t: "drop", unit: u.id, index: 0 });
  const pk = pickupsNear(b, u).find((p) => p.x === u.x && p.y === u.y)!;
  pk.items = [scrap(1), scrap(2), scrap(3)];
  u.cargo = [scrap(4), scrap(6), scrap(7)];
  u.parts.back = { def: "back_pack", hp: 3 };
  expect(apply(b, { t: "pickup", unit: u.id, pickup: pk.id, take: [0], leave: [1] })).toBeNull();
  expect(u.cargo).toEqual([scrap(4), scrap(7), scrap(1)]);
  expect(pk.items).toEqual([scrap(2), scrap(3), scrap(6)]);
});

test("積載は、残り1の部位まで数え、壊れた部位は数えない", () => {
  const b = fight("quarry");
  const u = shells(b)[0]!;
  const at = (hp: number) => {
    u.parts.back = { def: "back_pack", hp };
    return capacity(b, u);
  };
  expect(at(1)).toBe(at(3));
  expect(at(1) - at(0)).toBe(3);
});

test("壊れた胴しか無ければ、残った部位から殻は組めない", () => {
  const c = camp();
  c.frames = [];
  for (const p of c.parts) if (part(p.def).slot === "core") p.hp = 0;
  expect(muster(c)).toBe(false);
  c.parts.find((p) => part(p.def).slot === "core")!.hp = 1;
  expect(muster(c)).toBe(true);
  expect(c.frames.length).toBe(1);
});

test("無い部位は直す費用が掛からず、無い殻には付けられない", () => {
  const c = camp();
  expect(repairCost(c, "無い")).toBe(0);
  expect(mount(c, "無い", "core", null)).toBe("機体が無い");
});

test("日数は3日から整数で出し、数は一から九十九まで漢字で書く", () => {
  expect([2.99, 3, 3.9].map(fmtDays)).toEqual(["2.9", "3", "3"]);
  expect([0, 1, 9, 10, 11, 20, 99, 100, -1, 1.5].map(kanji)).toEqual([
    "〇",
    "一",
    "九",
    "十",
    "十一",
    "二十",
    "九十九",
    "100",
    "-1",
    "1.5",
  ]);
});

test("行動の無い殻、武器の無い腕、味方、倒れた敵には撃てない", () => {
  const b = fight("quarry");
  const [u, mate] = shells(b) as [Unit, Unit];
  const foe = foes(b)[0]!;
  near(b, u, foe);
  mate.x = u.x;
  mate.y = u.y + 1;
  const shoot = (target: Unit, weapon: "armR" | "back" = "armR") =>
    apply(b, { t: "attack", unit: u.id, weapon, target: target.id, slot: "core" });
  const ap = u.ap;
  u.ap = 0;
  expect(shoot(foe)).toBe("撃てない");
  u.ap = ap;
  u.parts.back = { def: "back_pack", hp: 3 };
  expect(shoot(foe, "back")).toBe("撃てない");
  expect(shoot(mate)).toBe("撃てない");
  foe.state = "down";
  expect(shoot(foe)).toBe("撃てない");
  expect(apply(b, { t: "attack", unit: u.id, weapon: "armR", target: "無い", slot: "core" })).toBe("撃てない");
  foe.state = "active";
  expect(shoot(foe)).toBeNull();
});

test("味方の番に、敵の駒は動かせない", () => {
  const b = fight("quarry");
  const foe = foes(b)[0]!;
  expect(apply(b, { t: "extract", unit: foe.id })).toBe("相手の番ではない");
});

test("塩の柱は荷の上に立たず、立てば耐久6から始まる", () => {
  const b = fight("pass");
  const boss = b.units.find((x) => x.ai === "boss")!;
  const u = shells(b)[0]!;
  b.gate = [];
  b.turn = 9;
  b.tide.lastWall = 0;
  Object.assign(u, { x: boss.x - 5, y: boss.y });
  const under = boss.y * b.w + boss.x - 2;
  b.pickups = [{ id: "p_x", x: boss.x - 2, y: boss.y, label: "荷", items: [scrap(1)] }];
  planEnemy(b, boss);
  expect(b.terrain[under]).not.toBe("pillar");
  const raised = b.terrain.flatMap((t, i) => (t === "pillar" ? [i] : []));
  expect(raised.length).toBeGreaterThan(0);
  expect(raised.map((i) => b.pillarHp[i])).toEqual(raised.map(() => 6));
});

test("死んだ乗り手と、怪我をした乗り手の殻は出撃に数えない", () => {
  const c = camp();
  const n = deployable(c).length;
  const p = deployable(c)[0]!.pilot;
  p.injury = 1;
  expect(deployable(c).length).toBe(n - 1);
  p.injury = 0;
  p.alive = false;
  expect(deployable(c).length).toBe(n - 1);
});

test("潮を引く積荷の重さは、部位と心臓だけを数える", () => {
  const b = fight("quarry");
  const u = shells(b)[0]!;
  u.cargo = [{ kind: "part", def: "back_pack", hp: 3 }, { kind: "relic", id: "heart" }, scrap(9), { kind: "relic", id: "sounder" }];
  expect(salvageWeight(u)).toBe(cargoWeight(u.cargo[0]!) + cargoWeight(u.cargo[1]!));
});

describe("選択の結果に出す文", () => {
  test("傷を癒やすと、癒えた人の名が出る", () => {
    const c = camp();
    for (const p of Object.values(c.pilots)) p.injury = 0;
    expect(applyEffect(c, { heal: true })).toEqual([]);
    c.pilots.haru!.injury = 2;
    expect(applyEffect(c, { heal: true })).toEqual([`${c.pilots.haru!.name}の傷が癒えた`]);
    expect(c.pilots.haru!.injury).toBe(0);
  });

  test("予備の覆いを剥がすと、減らせた部位の数だけ出る", () => {
    const c = camp();
    const spares = new Set(spareParts(c));
    c.parts = c.parts.filter((p) => !spares.has(p));
    expect(applyEffect(c, { wearSpares: 1 })).toEqual([]);
    addPart(c, "back_pack", 3);
    addPart(c, "back_pack", 1);
    expect(applyEffect(c, { wearSpares: 1 })).toEqual(["予備の部位1つの装甲が1減った"]);
  });

  test("脚の覆いを削ると、減らせた殻の数だけ出る", () => {
    const c = camp();
    const legs = soundLegs(c);
    expect(applyEffect(c, { wearLegs: 1 })).toEqual([`殻${legs.length}機の脚の装甲が減った`]);
    for (const p of legs) p.hp = 1;
    expect(applyEffect(c, { wearLegs: 1 })).toEqual([]);
  });

  test("照準が変わる選択は、誰がいくつ変わるかを出す", () => {
    const a = camp();
    const z = structuredClone(a);
    z.pilots.haru!.aim -= 5;
    expect(outcome(a, z)).toContain(`${a.pilots.haru!.name}の照準−5`);
  });

  test("日をまたいで糧を得る選択は、得る分と食べる分を分けて出す", () => {
    const a = camp();
    const eat = consumption(a);
    const after = (found: number) => {
      const z = structuredClone(a);
      z.day += 1;
      z.res.provisions += found - eat;
      return outcome(a, z);
    };
    expect(after(0)).toContain(`糧−${eat}`);
    expect(after(1)).toContain(`糧−${eat - 1}（得る1、食べる${eat}）`);
    expect(after(eat)).toContain(`糧±0（得る${eat}、食べる${eat}）`);
  });

  test("予備の部位の条件は、残り2から無事、値1から値打ちありと数える", () => {
    const c = camp();
    const spares = new Set(spareParts(c));
    c.parts = c.parts.filter((p) => !spares.has(p));
    expect(holds(c, { spare: true })).toBe(false);
    const p = addPart(c, "back_pack", 1);
    expect(holds(c, { spare: true })).toBe(true);
    expect(holds(c, { spare: "value" })).toBe(true);
    expect(holds(c, { spare: "sound" })).toBe(false);
    p.hp = 2;
    expect(holds(c, { spare: "sound" })).toBe(true);
  });
});

test("乗り手が一人も残らなければ渡りは終わる", () => {
  const c = camp();
  c.tide = -20;
  delete c.pilots.sendo;
  expect(gameOverCheck(c)).toBe(false);
  for (const p of Object.values(c.pilots)) p.alive = false;
  expect(gameOverCheck(c)).toBe(true);
  expect(c.stage).toMatchObject({ t: "gameOver", reason: "殻に乗る者が、もう誰もいない。" });
});
