import { describe, expect, test } from "vite-plus/test";
import { planEnemy } from "../src/core/ai.ts";
import {
  CHIEF_AIM,
  FLOOD_RATE,
  LURE_AT,
  LURE_WARN,
  apply,
  canAttack,
  cargoWeight,
  chooseAim,
  downUnit,
  tideSight,
  capacity,
  createBattle,
  ejectSpot,
  hitInfo,
  incomingSoon,
  isRaider,
  load,
  lureWeight,
  makeEnemy,
  moveRange,
  pathTo,
  pulling,
  reachable,
  reactionChance,
  reloading,
  setRecordEvents,
  setTerrain,
  shotDamage,
  tideForecast,
  weaponAt,
  weapons,
} from "../src/core/battle.ts";
import { fieldMission, newCampaign, startBattle } from "../src/core/campaign.ts";
import { idx, isStone } from "../src/core/grid.ts";
import { AIM_PENALTY } from "../src/core/types.ts";
import type { Battle, Cargo, Difficulty, MissionDef, Slot, Terrain, Unit } from "../src/core/types.ts";
import { MISSIONS } from "../src/data/missions.ts";
import { ENEMIES, PARTS, part } from "../src/data/parts.ts";
import { PILOTS } from "../src/data/roster.ts";

setRecordEvents(false);

const FLAT: MissionDef = {
  id: "flat",
  name: "平地",
  place: "",
  map: Array.from({ length: 7 }, () => ".".repeat(14)),
  extract: "west",
  tide: { start: 40, every: 3, delay: 30, rowJitter: [0] },
  allyStart: [
    { x: 3, y: 3 },
    { x: 1, y: 6 },
  ],
  enemies: [],
  pickups: [],
  objective: "",
  turnLimit: 40,
  music: "",
};

type Shell = Partial<Record<Slot, string>>;
const SHELL: Shell = { core: "core_std", legs: "legs_std", armR: "arm_rifle", armL: "arm_hook" };

function flat(shells: Shell[] = [SHELL], difficulty: Difficulty = "normal", seed = 1): Battle {
  return createBattle(
    FLAT,
    shells.map((s, i) => ({
      id: `a${i}`,
      name: `殻${i}`,
      pilotId: ["sendo", "haru"][i]!,
      frameId: `f${i}`,
      parts: Object.fromEntries(Object.entries(s).map(([k, d]) => [k, { def: d!, hp: part(d!).armor }])),
    })),
    structuredClone(PILOTS),
    seed,
    difficulty,
  );
}

const first = (b: Battle) => b.units[0]!;
const ground = (b: Battle, x: number, y: number, t: Terrain) => setTerrain(b, idx(b, x, y), t);
const supply = (amount: number): Cargo => ({ kind: "supply", what: "scrap", amount });
const spare = (def: string): Cargo => ({ kind: "part", def, hp: part(def).armor });
const chance = (b: Battle, a: Unit, t: Unit, slot: Slot = "core") => hitInfo(b, a, "armR", t, slot).chance;
const says = (b: Battle, word: string) => b.log.some((l) => l.text.includes(word));

describe("命中の見込みは、盤の上のものごとに決まった分だけ動く", () => {
  const duel = (d: Difficulty = "normal") => {
    const b = flat([SHELL], d);
    return { b, u: first(b), e: makeEnemy(b, "raider_rifle", 7, 3) };
  };
  const diff = (f: (b: Battle) => void) => {
    const x = duel();
    const before = chance(x.b, x.u, x.e);
    f(x.b);
    return chance(x.b, x.u, x.e) - before;
  };

  test("平地の値は、武器の命中に乗り手の照準を足した値", () => {
    const { b, u, e } = duel();
    expect(chance(b, u, e)).toBe(part("arm_rifle").weapon!.acc + b.pilots.sendo!.aim);
  });
  test("茂みにいる的には10下がる", () => expect(diff((b) => ground(b, 7, 3, "scrub"))).toBe(-10));
  test("的の手前の瓦礫は20下げる", () => expect(diff((b) => ground(b, 6, 3, "rubble"))).toBe(-20));
  test("一段高い所から撃つと10上がり、半分の遮蔽は効かない", () => {
    const up = (b: Battle) => void (b.height[idx(b, 3, 3)] = 1);
    expect(diff(up)).toBe(10);
    expect(
      diff((b) => {
        up(b);
        ground(b, 6, 3, "rubble");
      }),
    ).toBe(10);
  });
  test("低い所から見上げても命中は変わらない", () => expect(diff((b) => void (b.height[idx(b, 7, 3)] = 1))).toBe(0));
  test("遠くなるほど、武器ごとの幅で下がる", () => {
    const w = part("arm_rifle").weapon!;
    expect(diff((b) => void (b.units[1]!.x = 9))).toBe(-w.falloff * (6 - w.falloffFrom));
  });
  test("射程の外と、岩の陰の的は撃てない", () => {
    const { b, u, e } = duel();
    expect(canAttack(b, u, "armR", e)).toBe(true);
    ground(b, 5, 3, "rock");
    expect(canAttack(b, u, "armR", e)).toBe(false);
    ground(b, 5, 3, "plain");
    e.x = 3 + part("arm_rifle").weapon!.max + 1;
    expect(canAttack(b, u, "armR", e)).toBe(false);
  });
  test("難しさで敵の照準が変わり、一撃が重くなるのは厳しいだけ", () => {
    const [easy, normal, hard] = (["easy", "normal", "hard"] as const).map((d) => {
      const { b, u, e } = duel(d);
      return { aim: chance(b, e, u), hit: shotDamage(b, e, weaponAt(e, "armR")!), mine: shotDamage(b, u, weaponAt(u, "armR")!) };
    });
    expect([easy!.aim - normal!.aim, hard!.aim - normal!.aim]).toEqual([-12, 8]);
    expect([easy!.hit, normal!.hit, hard!.hit]).toEqual([3, 3, 4]);
    expect([easy!.mine, normal!.mine, hard!.mine]).toEqual([3, 3, 3]);
  });
  test("厳しい難しさでは、当たった弾が実際に1多く削る", () => {
    const worn = (d: Difficulty) => {
      for (let seed = 1; seed < 60; seed++) {
        const b = flat([SHELL], d, seed);
        const e = makeEnemy(b, "raider_rifle", 6, 3);
        const u = first(b);
        b.phase = "enemy";
        apply(b, { t: "attack", unit: e.id, weapon: "armR", target: u.id, slot: "core" });
        const lost = part("core_std").armor - u.parts.core!.hp;
        if (lost) return lost;
      }
      return 0;
    };
    expect(worn("hard") - worn("normal")).toBe(1);
  });
});

describe("撃つこと", () => {
  test("壊した部位から余った威力の半分が、胴へ抜ける", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 80 && seen.size < 2; seed++)
      for (const left of [1, 4]) {
        const b = flat([{ ...SHELL, armR: "arm_cannon" }], "normal", seed);
        const e = makeEnemy(b, "raider_rifle", 7, 3);
        e.parts.armR!.hp = left;
        apply(b, { t: "attack", unit: "a0", weapon: "armR", target: e.id, slot: "armR" });
        if (e.parts.armR!.hp > 0) continue;
        expect(part("core_raider").armor - e.parts.core!.hp).toBe(Math.floor((7 - left) / 2));
        seen.add(String(left));
      }
    expect(seen.size).toBe(2);
  });
  test("削りきれなかった部位から胴へは抜けない", () => {
    let hits = 0;
    for (let seed = 1; seed < 20; seed++) {
      const b = flat([SHELL], "normal", seed);
      const e = makeEnemy(b, "raider_rifle", 7, 3);
      apply(b, { t: "attack", unit: "a0", weapon: "armR", target: e.id, slot: "legs" });
      if (e.parts.legs!.hp === part("legs_raider").armor) continue;
      hits++;
      expect(e.parts.core!.hp).toBe(part("core_raider").armor);
    }
    expect(hits).toBeGreaterThan(3);
  });
  test("撃つと残りの行動が尽き、重砲は歩いた番と撃った次の番に撃てない", () => {
    const b = flat([{ ...SHELL, armR: "arm_cannon" }]);
    const u = first(b);
    const e = makeEnemy(b, "raider_rifle", 7, 3);
    u.moved = true;
    expect(canAttack(b, u, "armR", e)).toBe(false);
    u.moved = false;
    expect(apply(b, { t: "attack", unit: u.id, weapon: "armR", target: e.id, slot: "core" })).toBeNull();
    expect(u.ap).toBe(0);
    b.turn++;
    expect(reloading(b, u)).toBe(true);
    b.turn++;
    expect(reloading(b, u)).toBe(false);
  });
  test("構えると、見える所を通った敵を一度だけ撃ち、敵はそこで止まる", () => {
    let shot = 0;
    for (let seed = 1; seed < 12; seed++) {
      const b = flat([SHELL], "normal", seed);
      const u = first(b);
      const e = makeEnemy(b, "raider_rifle", 11, 3);
      expect(apply(b, { t: "overwatch", unit: u.id })).toBeNull();
      expect([u.overwatch, u.ap]).toEqual([true, 0]);
      b.phase = "enemy";
      const before = b.log.length;
      apply(b, { t: "move", unit: e.id, x: 8, y: 3 });
      expect(b.log.slice(before).filter((l) => l.text.includes("長銃")).length).toBe(1);
      expect(u.overwatch).toBe(false);
      apply(b, { t: "move", unit: e.id, x: 7, y: 3 });
      expect(b.log.slice(before).filter((l) => l.text.startsWith(`${u.name}の長銃`)).length).toBe(1);
      shot++;
    }
    expect(shot).toBeGreaterThan(5);
  });
  test("構えて撃つと、沈着でない乗り手は10下がる", () => {
    const b = flat([SHELL, SHELL]);
    expect(reactionChance(b, first(b), 60)).toBe(50);
    b.pilots.sendo!.traits.push("steady");
    expect(reactionChance(b, first(b), 60)).toBe(60);
  });
  test("構えていない殻は、通った敵を撃たない", () => {
    const b = flat();
    const e = makeEnemy(b, "raider_rifle", 11, 3);
    b.phase = "enemy";
    const before = b.log.length;
    apply(b, { t: "move", unit: e.id, x: 8, y: 3 });
    expect(b.log.length).toBe(before);
  });
  test("武器の腕をすべて失った殻は、隣へ体当たりだけができる", () => {
    const b = flat();
    const u = first(b);
    u.parts.armR!.hp = u.parts.armL!.hp = 0;
    expect(weapons(u).map((w) => w.w.name)).toEqual(["体当たり"]);
  });
});

describe("野盗の頭", () => {
  const gang = () => {
    const b = flat();
    const chief = makeEnemy(b, "raider_chief", 8, 3);
    const man = makeEnemy(b, "raider_rifle", 7, 3);
    return { b, chief, man };
  };
  test("旗の届く所の野盗は狙いがよくなり、旗を壊すと元へ戻る", () => {
    const { b, chief, man } = gang();
    const near = chance(b, man, first(b));
    chief.parts.back!.hp = 0;
    expect(near - chance(b, man, first(b))).toBe(CHIEF_AIM);
  });
  test("頭を倒すと残りの野盗は散り、撃たずに端へ逃げる", () => {
    for (let seed = 1; ; seed++) {
      expect(seed).toBeLessThan(30);
      const { b, chief, man } = gang();
      b.rng = { ...flat([SHELL], "normal", seed).rng };
      chief.parts.core!.hp = 1;
      chief.parts.armL!.hp = 0;
      apply(b, { t: "attack", unit: "a0", weapon: "armR", target: chief.id, slot: "core" });
      if (chief.state !== "down") continue;
      expect(man.routed).toBe(true);
      expect(isRaider(man)).toBe(true);
      const shots = b.log.filter((l) => l.text.startsWith(man.name)).length;
      b.phase = "enemy";
      man.ap = 2;
      planEnemy(b, man);
      expect(b.log.filter((l) => l.text.startsWith(`${man.name}の長銃`)).length).toBe(shots);
      expect(Math.min(man.x, 13 - man.x, man.y, 6 - man.y)).toBeLessThan(3);
      return;
    }
  });
});

describe("歩くこと", () => {
  const ways = (b: Battle) => {
    const u = first(b);
    return [...reachable(b, u).keys()].map((k) => [k % b.w, Math.floor(k / b.w)]);
  };
  for (const t of ["water", "rubble"] as const)
    test(`脚の壊れた殻も、隣の${t === "water" ? "浅瀬" : "瓦礫"}へ1升は入れる`, () => {
      const b = flat();
      const u = first(b);
      u.parts.legs!.hp = 0;
      ground(b, 2, 3, t);
      ground(b, 1, 3, t);
      expect(moveRange(b, u)).toBe(1);
      expect(ways(b)).toContainEqual([2, 3]);
      expect(ways(b)).not.toContainEqual([1, 3]);
      expect(apply(b, { t: "move", unit: u.id, x: 2, y: 3 })).toBeNull();
      expect([u.x, u.y, u.ap]).toEqual([2, 3, 1]);
      expect(apply(b, { t: "move", unit: u.id, x: 1, y: 3 })).toBeNull();
      expect(u.x).toBe(1);
    });
  test("脚の壊れた殻も一段は登れるが、二段は登れない", () => {
    const b = flat();
    first(b).parts.legs!.hp = 0;
    b.height[idx(b, 2, 3)] = 1;
    b.height[idx(b, 4, 3)] = 2;
    ground(b, 2, 3, "rubble");
    expect(ways(b)).toContainEqual([2, 3]);
    expect(ways(b)).not.toContainEqual([4, 3]);
  });
  test("脚の動く殻は、浅瀬と瓦礫に2、登りに1を余分に使う", () => {
    const b = flat();
    for (let y = 0; y < b.h; y++) ground(b, 4, y, "water");
    const cost = (x: number) => reachable(b, first(b)).get(idx(b, x, 3))?.cost;
    expect([cost(2), cost(4), cost(5), cost(6)]).toEqual([1, 2, 3, 4]);
    b.height[idx(b, 2, 3)] = 1;
    expect(cost(2)).toBe(2);
  });
  test("岩と敵は通れず、僚機は通り抜けられる", () => {
    const b = flat([SHELL, SHELL]);
    const wall = (t: Terrain) => {
      for (let y = 0; y < b.h; y++) if (y !== 3) ground(b, 2, y, t);
    };
    wall("rock");
    b.units[1]!.x = 2;
    b.units[1]!.y = 3;
    expect(ways(b)).toContainEqual([1, 3]);
    expect(ways(b)).not.toContainEqual([2, 3]);
    expect(pathTo(b, reachable(b, first(b)), 1, 3)).toHaveLength(3);
    b.units[1]!.side = "enemy";
    expect(ways(b)).not.toContainEqual([1, 3]);
  });
  test("荷が積載の半分を超えると歩みが1減り、ちょうど半分では減らない", () => {
    const b = flat();
    const u = first(b);
    const cap = capacity(b, u);
    expect(cap % 2).toBe(0);
    const fill = (w: number) => {
      u.cargo = [];
      for (let i = 0; load(u) < w; i++) {
        expect(i).toBeLessThan(40);
        u.cargo.push({ kind: "person", id: `p${i}`, name: "人" });
      }
      return moveRange(b, u);
    };
    const free = fill(0);
    expect(fill(cap / 2)).toBe(load(u) * 2 > cap ? free - 1 : free);
    expect(fill(cap / 2 + 1)).toBe(free - 1);
  });
});

describe("荷", () => {
  const harpoon = Object.values(PARTS).find((p) => p.weapon?.pull)!;
  test("銛は離れた荷を隣の升へ引き寄せ、行動を使い切る", () => {
    const b = flat([{ ...SHELL, [harpoon.slot]: harpoon.id }]);
    const u = first(b);
    const at = 3 + harpoon.weapon!.max;
    b.pickups = [{ id: "k", x: at, y: 3, label: "荷", items: [supply(3)] }];
    const slot = (["armR", "armL"] as const).find((s) => u.parts[s]!.def === harpoon.id)!;
    expect(apply(b, { t: "pull", unit: u.id, weapon: slot, pickup: "k" })).toBeNull();
    expect([b.pickups[0]!.x, b.pickups[0]!.y, u.ap]).toEqual([4, 3, 0]);
    u.ap = 2;
    expect(apply(b, { t: "pickup", unit: u.id, pickup: "k", take: [0] })).toBeNull();
    expect(u.cargo).toEqual([supply(3)]);
  });
  test("銛は届かない荷と、岩の向こうの荷を引けない", () => {
    const b = flat([{ ...SHELL, armL: harpoon.id }]);
    const far = 3 + harpoon.weapon!.max + 1;
    b.pickups = [
      { id: "far", x: far, y: 3, label: "荷", items: [supply(3)] },
      { id: "hid", x: 5, y: 3, label: "荷", items: [supply(3)] },
    ];
    ground(b, 4, 3, "rock");
    expect(apply(b, { t: "pull", unit: "a0", weapon: "armL", pickup: "far" })).toBe("届かない");
    expect(apply(b, { t: "pull", unit: "a0", weapon: "armL", pickup: "hid" })).toBe("届かない");
  });
  test("積載を超える荷は積めない", () => {
    const b = flat();
    b.pickups = [{ id: "k", x: 3, y: 3, label: "荷", items: Array.from({ length: 6 }, () => spare("core_std")) }];
    expect(apply(b, { t: "pickup", unit: "a0", pickup: "k", take: [0, 1, 2, 3, 4, 5] })).toBe("積みきれない");
  });
  test("倒れた殻は、残った部位と積んだ荷をその場に残し、乗り手は徒歩で出る", () => {
    for (let seed = 1; ; seed++) {
      expect(seed).toBeLessThan(30);
      const b = flat([SHELL], "normal", seed);
      const u = first(b);
      u.parts.core!.hp = 1;
      u.cargo = [supply(3)];
      const e = makeEnemy(b, "raider_rifle", 6, 3);
      b.phase = "enemy";
      apply(b, { t: "attack", unit: e.id, weapon: "armR", target: u.id, slot: "core" });
      if (u.state !== "down") continue;
      expect(b.pickups.flatMap((p) => p.items)).toContainEqual(supply(3));
      expect(b.units.some((x) => x.foot && x.pilotId === "sendo" && x.state === "active")).toBe(true);
      return;
    }
  });
});

describe("細かな決まり", () => {
  const armR = (b: Battle, slot: Slot = "core") => {
    const e = makeEnemy(b, "raider_rifle", 7, 3);
    return { e, at: (s: Slot = slot) => chance(b, first(b), e, s) };
  };
  test("的の手前の岩は命中を40下げ、斜めからなら射線が通る", () => {
    const b = flat();
    const { e, at } = armR(b);
    e.y = 5;
    const open = at();
    ground(b, 6, 5, "rock");
    expect(at() - open).toBe(-40);
  });
  test("胴より狙いにくい部位は、その分だけ命中が下がり、狙い手なら半分", () => {
    const b = flat();
    const { at } = armR(b);
    for (const s of ["legs", "armR", "armL"] as const) {
      const lost = at("core") - at(s);
      expect(lost).toBe(AIM_PENALTY[s]);
      expect(lost).toBeGreaterThan(0);
      b.pilots.sendo!.traits.push("marksman");
      expect(at("core") - at(s)).toBe(Math.floor(AIM_PENALTY[s] / 2));
      b.pilots.sendo!.traits.pop();
    }
  });
  test("間に高い所があると撃てず、撃つ側か的が同じ高さなら撃てる", () => {
    const b = flat();
    const { e } = armR(b);
    b.height[idx(b, 5, 3)] = 1;
    expect(canAttack(b, first(b), "armR", e)).toBe(false);
    b.height[idx(b, 3, 3)] = 1;
    expect(canAttack(b, first(b), "armR", e)).toBe(true);
  });
  test("重砲は隣の的を撃てない", () => {
    const b = flat([{ ...SHELL, armR: "arm_cannon" }]);
    const { e } = armR(b);
    e.x = 4;
    expect(canAttack(b, first(b), "armR", e)).toBe(false);
    e.x = 5;
    expect(canAttack(b, first(b), "armR", e)).toBe(true);
  });
  test("敵を倒した殻の数が増える", () => {
    for (let seed = 1; ; seed++) {
      expect(seed).toBeLessThan(30);
      const b = flat([SHELL], "normal", seed);
      const { e } = armR(b);
      e.parts.core!.hp = 1;
      apply(b, { t: "attack", unit: "a0", weapon: "armR", target: e.id, slot: "core" });
      if (e.state !== "down") continue;
      expect(first(b).kills).toBe(1);
      return;
    }
  });
  test("壊れた部位は、積載の力を失う", () => {
    const b = flat([{ ...SHELL, back: "back_pack" }]);
    const u = first(b);
    for (const s of ["back", "armL", "legs"] as const) {
      const cap = capacity(b, u);
      u.parts[s]!.hp = 0;
      expect(cap - capacity(b, u)).toBe(part(u.parts[s]!.def).carry);
    }
  });
  test("荷の重さは、物資が3つで1、人と乗り手が2、部位は部位の重さ", () => {
    expect([supply(1), supply(3), supply(4), supply(12)].map(cargoWeight)).toEqual([1, 1, 2, 4]);
    expect(cargoWeight({ kind: "person", id: "x", name: "人" })).toBe(2);
    expect(cargoWeight({ kind: "pilot", pilotId: "haru" })).toBe(2);
    expect(cargoWeight(spare("core_std"))).toBe(part("core_std").weight);
  });
  test("測潮器があると潮を遠くまで読め、壊れると元へ戻る", () => {
    const b = flat([{ ...SHELL, back: "back_gauge" }]);
    expect(tideSight(b)).toBe(3 + part("back_gauge").tideSight!);
    first(b).parts.back!.hp = 0;
    expect(tideSight(b)).toBe(3);
  });
  test("徒歩の乗り手は2升歩き、隣の僚機が背負える。背負うには積載が2要る", () => {
    const b = flat([SHELL, SHELL]);
    const [u, f] = [first(b), b.units[1]!];
    Object.assign(f, { foot: true, parts: {}, x: 3, y: 4 });
    expect(moveRange(b, f)).toBe(2);
    u.cargo = [supply(3 * (capacity(b, u) - 1))];
    expect(apply(b, { t: "carry", unit: u.id, target: f.id })).toBe("積みきれない");
    u.cargo = [supply(3 * (capacity(b, u) - 2))];
    expect(apply(b, { t: "carry", unit: u.id, target: f.id })).toBeNull();
    expect(f.state).toBe("carried");
  });
  test("荷は上下左右の隣からだけ拾え、離脱は離脱線の升からだけできる", () => {
    const b = flat();
    b.pickups = [{ id: "k", x: 4, y: 4, label: "荷", items: [supply(3)] }];
    expect(apply(b, { t: "pickup", unit: "a0", pickup: "k", take: [0] })).toBe("届かない");
    expect(apply(b, { t: "extract", unit: "a0" })).toBe("ここからは出られない");
    first(b).x = 0;
    expect(apply(b, { t: "extract", unit: "a0" })).toBeNull();
    expect(first(b).state).toBe("out");
  });
  test("敵を倒すと、敵ごとに決まった物資が落ちる", () => {
    for (const [id, def] of Object.entries(ENEMIES)) {
      const b = flat();
      downUnit(b, makeEnemy(b, id, 9, 3));
      const got = b.pickups.flatMap((p) => p.items);
      for (const d of def.drops ?? []) expect(got).toContainEqual(d);
    }
    expect(Object.values(ENEMIES).filter((e) => e.drops?.length).length).toBeGreaterThan(1);
  });
  test("野盗は、遠くても荷を積んだ殻を先に狙い、白化獣は近い殻を狙う", () => {
    const b = flat([SHELL, SHELL]);
    const [far, near] = [first(b), b.units[1]!];
    Object.assign(near, { x: 6, y: 3 });
    far.cargo = [supply(3)];
    expect(chooseAim(b, makeEnemy(b, "raider_rifle", 8, 3))).toBe(far.id);
    expect(chooseAim(b, makeEnemy(b, "beast", 9, 4))).toBe(near.id);
  });
  test("白化獣は、2回動いた後でも隣に着けば一度噛む", () => {
    const b = flat();
    first(b).x = 1;
    const a = makeEnemy(b, "beast", 9, 3);
    a.x = 1 + 2 * moveRange(b, a) + 1;
    expect(a.x).toBeLessThan(b.w);
    a.aim = first(b).id;
    b.phase = "enemy";
    planEnemy(b, a);
    expect(Math.abs(a.x - 1) + Math.abs(a.y - 3)).toBe(1);
    expect(b.log.filter((l) => l.text.startsWith(a.name) && l.text.includes("爪")).length).toBe(1);
  });
  test("運び屋は荷を担ぐと、荷を抱えたまま盤の端から逃げ去る", () => {
    const b = flat();
    first(b).x = 0;
    const p = makeEnemy(b, "raider_porter", 9, 3);
    p.cargo = [supply(3)];
    p.loot = "k";
    b.pickups = [{ id: "k", x: 8, y: 3, label: "荷", items: [spare("arm_rifle")] }];
    for (let i = 0; i < 6 && p.state === "active"; i++) {
      p.ap = 2;
      b.phase = "enemy";
      planEnemy(b, p);
    }
    expect(p.state).toBe("out");
    expect(p.cargo).toEqual([supply(3)]);
  });
});

describe("戦場の潮", () => {
  const wave = (f: (b: Battle) => void = () => {}) => {
    const b = flat([SHELL, SHELL]);
    b.tide.front = b.tide.front.map(() => 9);
    b.tide.start = 9;
    b.tide.delay = 0;
    b.tide.rate = 1;
    f(b);
    apply(b, { t: "endTurn" });
    return b;
  };
  test("番の終わりに呑まれた升の殻は乗り手ごと石になり、荷と人は戻らない", () => {
    const b = wave((x) => {
      Object.assign(x.units[1]!, { x: 8, y: 0 });
      x.pickups = [{ id: "k", x: 8, y: 5, label: "人", items: [{ kind: "person", id: "p", name: "ある人" }] }];
    });
    expect(b.units[1]!.state).toBe("stone");
    expect(b.pilots.haru!.alive).toBe(false);
    expect([b.pickups, b.peopleLost]).toEqual([[], ["ある人"]]);
    expect(first(b).state).toBe("active");
  });
  test("潮守は潮の中でも石にならず、潮の中を歩く。白化獣は入れない", () => {
    const b = flat();
    b.tide.front = b.tide.front.map(() => 9);
    const [k, r] = [makeEnemy(b, "keeper", 11, 3), makeEnemy(b, "raider_rifle", 7, 1)];
    expect(reachable(b, k).has(idx(b, 12, 3))).toBe(true);
    expect(reachable(b, r).has(idx(b, 9, 1))).toBe(false);
    apply(b, { t: "endTurn" });
    expect(k.state).toBe("active");
  });
  test("潮に呑まれた離脱線からは出られない", () => {
    const b = wave((x) => {
      x.extract[idx(x, 8, 0)] = true;
      x.extract[idx(x, 7, 0)] = true;
    });
    expect([b.extract[idx(b, 8, 0)], b.extract[idx(b, 7, 0)]]).toEqual([false, true]);
  });
  test("部品を重く積んだ殻の列と両隣だけ、潮が1列多く進む", () => {
    const [a, b] = [wave(), wave((x) => (first(x).cargo = [spare("core_raider")]))];
    expect(a.tide.front.map((f, y) => f - b.tide.front[y]!)).toEqual([0, 0, 1, 1, 1, 0, 0]);
  });
  test("角に招かれた列は、招かれた次の番の終わりに2列多く進む", () => {
    const call = (x: Battle) => (x.tide.pending = { rows: [1, 2], amount: 2, turn: x.turn });
    const [a, b] = [wave(), wave(call)];
    expect(b.tide.front).toEqual(a.tide.front);
    for (const x of [a, b]) apply(x, { t: "endTurn" });
    expect(a.tide.front.map((f, y) => f - b.tide.front[y]!)).toEqual([0, 2, 2, 0, 0, 0, 0]);
  });
  test("殻がすべて離脱したとき、背負われずに残った乗り手は戻らない", () => {
    const b = flat([SHELL, SHELL]);
    b.pickups = [{ id: "k", x: 9, y: 3, label: "落ちた乗り手", items: [{ kind: "pilot", pilotId: "haru" }] }];
    b.units[1]!.state = "down";
    first(b).x = 0;
    apply(b, { t: "extract", unit: "a0" });
    expect([b.phase, b.result, b.pilots.haru!.alive]).toEqual(["ended", "escaped", false]);
  });
});

describe("荷の匂いに寄る白化獣", () => {
  const laden = (weight: number) => {
    const b = flat([{ ...SHELL, legs: "legs_quad", back: "back_pack" }, SHELL]);
    const u = first(b);
    for (let i = 0; i < 40 && lureWeight(b) < weight; i++) u.cargo.push(supply(1));
    return { b, u };
  };
  test(`出ている殻の荷が重さ${LURE_AT}に届くと、番ごとに1体、${LURE_WARN}番後に潮の縁へ来る`, () => {
    const { b, u } = laden(LURE_AT);
    expect(lureWeight(b)).toBe(LURE_AT);
    apply(b, { t: "endTurn" });
    expect(b.incoming.map((r) => [r.turn, r.y, r.type])).toEqual([[b.turn + LURE_WARN, u.y, "beast_lured"]]);
    expect(incomingSoon(b).map((r) => r.in)).toEqual([LURE_WARN]);
    expect(says(b, "荷の匂い")).toBe(true);
    apply(b, { t: "endTurn" });
    expect(b.incoming.length).toBe(2);
    apply(b, { t: "endTurn" });
    const beasts = b.units.filter((x) => x.frameId === "beast_lured");
    expect(beasts.map((x) => [x.y, isStone(b, x.x, x.y)])).toEqual([[u.y, false]]);
    expect(ENEMIES.beast_lured!.drops ?? []).toEqual([]);
  });
  test("届かなければ来ない。人と乗り手は重さに数えない", () => {
    const { b, u } = laden(LURE_AT - 1);
    u.cargo.push({ kind: "person", id: "x", name: "人" }, { kind: "pilot", pilotId: "haru" });
    expect(lureWeight(b)).toBe(LURE_AT - 1);
    apply(b, { t: "endTurn" });
    expect(b.incoming).toEqual([]);
  });
  test("荷を積んだ殻が離脱すれば、その次の番からは寄らない", () => {
    const { b, u } = laden(LURE_AT);
    u.x = 0;
    apply(b, { t: "extract", unit: u.id });
    apply(b, { t: "endTurn" });
    expect(b.incoming).toEqual([]);
  });
  test("部品を重く積んだ殻だけが潮を引く", () => {
    const b = flat();
    first(b).cargo = [spare("core_raider")];
    expect(pulling(b, first(b))).toBe(true);
    first(b).cargo = [supply(30)];
    expect(pulling(b, first(b))).toBe(false);
  });
});

describe("白蛇を倒した所と、エダ", () => {
  const pass = () => {
    const c = newCampaign(1, "normal", 1);
    const b = startBattle(
      c,
      "pass",
      c.frames.map((f) => f.id),
    );
    const boss = b.units.find((u) => u.ai === "boss")!;
    boss.frenzy = true;
    boss.parts.core!.hp = 1;
    boss.parts.back!.hp = 0;
    return { b, boss };
  };
  const fell = (setup: (b: Battle, boss: Unit) => void) => {
    for (let seed = 1; ; seed++) {
      expect(seed).toBeLessThan(40);
      const { b, boss } = pass();
      b.units = b.units.filter((u) => u.side === "ally" || u === boss);
      b.rng = { ...flat([SHELL], "normal", seed).rng };
      const u = b.units.find((x) => weaponAt(x, "armR")?.name === "長銃")!;
      setup(b, boss);
      u.x = boss.x - 3;
      u.y = boss.y;
      for (let x = u.x; x <= boss.x; x++) ground(b, x, boss.y, "plain");
      const told = ejectSpot(b, boss);
      expect(apply(b, { t: "attack", unit: u.id, weapon: "armR", target: boss.id, slot: "core" })).toBeNull();
      if (boss.state !== "down") continue;
      return { b, boss, told, eda: b.pickups.find((p) => p.items.some((i) => i.kind === "person" && i.id === "eda"))! };
    }
  };
  const edge = (b: Battle, y: number) => Math.ceil(tideForecast(b, 1)[y]!) - 1;

  test("潮から離れて倒れれば、エダはその升に投げ出される", () => {
    const { b, boss, told, eda } = fell(() => {});
    expect([eda.x, eda.y]).toEqual([boss.x, boss.y]);
    expect(told).toEqual({ x: boss.x, y: boss.y });
    expect(says(b, "潮の外へ投げ出された")).toBe(true);
  });
  test("倒れた升が次に呑まれるなら、エダは隣の潮の外の升へ出て、番が変わっても残る", () => {
    const { b, boss, told, eda } = fell((bb, u) => {
      u.x = edge(bb, u.y) + 1;
    });
    expect(told).toEqual({ x: eda.x, y: eda.y });
    expect(eda.x).toBeLessThan(boss.x);
    expect(eda.x).toBeLessThan(tideForecast(b, 1)[eda.y]!);
    apply(b, { t: "endTurn" });
    expect(b.pickups.some((p) => p.id === eda.id)).toBe(true);
  });
  test("まわりまで潮に沈む所で倒れると、助けられないと先に分かり、その番に呑まれる", () => {
    const { b, told, eda } = fell((bb, u) => {
      u.x = edge(bb, u.y) + 3;
      for (const y of [u.y - 1, u.y, u.y + 1]) bb.tide.extra[y] = 0;
    });
    expect(told).toBeNull();
    expect(says(b, "潮の際で倒れた")).toBe(true);
    apply(b, { t: "endTurn" });
    expect(b.pickups.some((p) => p.id === eda.id)).toBe(false);
    expect(b.peopleLost).toContain("エダ");
  });
  test("白蛇が倒れると、次の番から潮が番ごとに4升多く進む", () => {
    const { b } = fell(() => {});
    const calm = structuredClone(b);
    delete calm.tide.flood;
    expect(tideForecast(calm, 1)).toEqual(tideForecast(b, 1));
    expect(tideForecast(calm, 2)[0]! - tideForecast(b, 2)[0]!).toBe(FLOOD_RATE);
    expect(FLOOD_RATE).toBe(4);
  });
});

describe("峠の潮守", () => {
  const camp = (f: (c: ReturnType<typeof newCampaign>) => void = () => {}) => {
    const c = newCampaign(1, "normal", 1);
    c.day = 12;
    f(c);
    return fieldMission(c, "pass");
  };
  const late = (m: MissionDef) => (m.reinforcements ?? []).filter((r) => r.type === "keeper").map((r) => r.turn);

  test("戦いの初めに潮守はいない。後から2体が来る", () => {
    const m = camp();
    expect(m.enemies.map((e) => e.type)).toEqual(["serpent"]);
    expect(late(m)).toEqual([5, 6]);
  });
  test("囮の灯を並べると、どちらも3番遅れる", () => {
    expect(late(camp((c) => (c.flags.pass_decoy = true)))).toEqual([8, 9]);
  });
  test("後から来る潮守は、予告した番と升に実際に現れる", () => {
    const c = newCampaign(1, "normal", 1);
    c.day = 12;
    const b = startBattle(
      c,
      "pass",
      c.frames.map((f) => f.id),
    );
    b.units = b.units.filter((u) => u.side === "ally");
    for (const u of b.units) u.x = 2;
    const due = b.incoming.map((r) => r.turn);
    const seen: number[] = [];
    for (let i = 0; i < 7; i++) {
      const soon = incomingSoon(b, 1).map((r) => r.at);
      const n = b.units.length;
      b.phase = "ally";
      apply(b, { t: "endTurn" });
      const born = b.units.slice(n);
      expect(born.map((u) => ({ x: u.x, y: u.y }))).toEqual(soon);
      for (const u of born) {
        seen.push(b.turn);
        u.state = "out";
      }
    }
    expect(seen).toEqual(due);
  });
});

test("どの戦場の増援も、置かれた升が通れる", () => {
  for (const m of Object.values(MISSIONS))
    for (const r of m.reinforcements ?? []) expect([m.id, "#GO".includes(m.map[r.y]![r.x]!)]).toEqual([m.id, false]);
});
