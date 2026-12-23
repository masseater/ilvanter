import { describe, expect, test } from "vite-plus/test";
import { planEnemy } from "../src/core/ai.ts";
import {
  CHIEF_AIM,
  CHIEF_RANGE,
  CHIEF_ROAM,
  FRENZY_STRIDE,
  GATE_HP,
  LURE_AT,
  apply,
  breakNote,
  capacity,
  chooseAim,
  gateMendTurn,
  hitInfo,
  makeEnemy,
  mendGate,
  moveRange,
  reels,
  setRecordEvents,
  silent,
  stride,
  targetableSlots,
} from "../src/core/battle.ts";
import {
  PURSUIT_BOSS,
  PURSUIT_TIDE,
  TERMS,
  decoyWorks,
  fieldMission,
  finishBattle,
  gateHp,
  leavingEnds,
  leavingWay,
  newCampaign,
  passDanger,
  passNotes,
  passed,
  pursuers,
  sortieWarning,
  startBattle,
  tidePerDay,
  consumption,
  trailWarning,
  type Campaign,
} from "../src/core/campaign.ts";
import { doomed, endBattle, leaveResult, sceneStep } from "../src/core/flow.ts";
import { outcome, sceneOps, test as holds } from "../src/core/story.ts";
import type { Battle, Unit } from "../src/core/types.ts";
import { node } from "../src/data/route.ts";
import { part } from "../src/data/parts.ts";

setRecordEvents(false);

const camp = (f: (c: Campaign) => void = () => {}, at = "pass") => {
  const c = newCampaign(5, "normal", 1);
  c.day = 12;
  c.node = at;
  c.tide = node(at).x - 5;
  f(c);
  return c;
};
const fight = (c: Campaign, mission = "pass") => {
  const b = startBattle(
    c,
    mission,
    c.frames.map((f) => f.id),
  );
  c.stage = { t: "battle", mission, after: null, battle: b };
  return b;
};
const bossOf = (b: Battle) => b.units.find((u) => u.ai === "boss")!;
const shellsOf = (b: Battle) => b.units.filter((u) => u.side === "ally" && !u.foot);
const breakHorn = (b: Battle) => {
  const boss = bossOf(b);
  const shell = shellsOf(b)[0]!;
  boss.raised = b.turn;
  boss.parts.back!.hp = 1;
  Object.assign(shell, { x: boss.x + 3, y: boss.y });
  for (let i = 0; i < 60 && boss.parts.back!.hp > 0; i++) {
    shell.ap = 2;
    shell.fired = undefined;
    apply(b, { t: "attack", unit: shell.id, weapon: "armR", target: boss.id, slot: "back" });
  }
  expect(boss.parts.back!.hp).toBe(0);
  return boss;
};
const leaveAll = (b: Battle) => {
  for (const u of b.units) if (u.side === "ally" && u.state === "active") u.state = "out";
  b.phase = "ended";
  b.result = "escaped";
};

describe("いま帰れば渡りが終わることを、帰る前に知らせる", () => {
  for (const gap of [0.05, 0.3, 0.4, 0.45, 0.55, 0.65, 0.75, 2])
    for (const keepers of [0, 1, 3])
      for (const horn of [true, false])
        test(`潮まで${gap}、潮守${keepers}体、角が${horn ? "立つ" : "折れた"}：知らせと結果が一致する`, () => {
          const c = camp((x) => (x.tide = node("pass").x - gap));
          const b = fight(c);
          for (let i = 0; i < keepers; i++) makeEnemy(b, "keeper", 8, 1 + i * 2);
          if (!horn) bossOf(b).parts.back!.hp = 0;
          const said = leavingEnds(b);
          expect(said).toBe(gap - keepers * PURSUIT_TIDE - (horn ? PURSUIT_BOSS : 0) <= 1e-9);
          leaveAll(b);
          expect(leavingEnds(b)).toBe(said);
          expect(doomed(c)).toBe(said);
          endBattle(c);
          expect(doomed(c)).toBe(said);
          leaveResult(c);
          expect(c.stage.t).toBe(said ? "gameOver" : "hub");
        });

  test("助かる手を名指しし、そのとおりにすれば終わらない", () => {
    const make = (gap: number, keepers: number) => {
      const b = fight(camp((x) => (x.tide = node("pass").x - gap)));
      for (let i = 0; i < keepers; i++) makeEnemy(b, "keeper", 8, 1 + i * 2);
      return b;
    };
    const horn = make(0.35, 2);
    expect(leavingWay(horn)).toBe("白蛇の角を折れば間に合う");
    bossOf(horn).parts.back!.hp = 0;
    expect(leavingEnds(horn)).toBe(false);

    const both = make(0.25, 3);
    expect(leavingWay(both)).toBe("白蛇の角を折り、白化獣や潮守をあと1体倒せば間に合う");
    bossOf(both).parts.back!.hp = 0;
    expect(leavingEnds(both)).toBe(true);
    both.units.find((u) => u.ai === "keeper")!.state = "down";
    expect(leavingEnds(both)).toBe(false);

    const few = make(0.25, 3);
    bossOf(few).parts.back!.hp = 0;
    expect(leavingWay(few)).toBe("白化獣や潮守をあと1体倒せば間に合う");
  });

  test("倒す数は、多すぎも少なすぎもしない", () => {
    for (const gap of [0.05, 0.1, 0.15, 0.25, 0.4, 0.45, 0.55])
      for (let keepers = 0; keepers <= 6; keepers++) {
        const b = fight(camp((x) => (x.tide = node("pass").x - gap)));
        for (const e of b.units) if (e.side === "enemy" && e.ai !== "boss") e.state = "down";
        for (let i = 0; i < keepers; i++) makeEnemy(b, "keeper", 8, 1 + i);
        if (!leavingEnds(b)) continue;
        const way = leavingWay(b);
        if (way.includes("角を折")) bossOf(b).parts.back!.hp = 0;
        const n = Number(/あと(\d+)体/.exec(way)?.[1] ?? 0);
        const left = b.units.filter((u) => u.ai === "keeper" && u.state === "active");
        for (const u of left.slice(0, Math.max(0, n - 1))) u.state = "down";
        if (n > 0) expect([gap, keepers, way, leavingEnds(b)]).toEqual([gap, keepers, way, true]);
        if (n > 0) left[n - 1]!.state = "down";
        expect([gap, keepers, way, leavingEnds(b)]).toEqual([gap, keepers, way, false]);
      }
  });

  test("出撃の前に、角を折らずに抜けると終わる近さなら知らせる", () => {
    const at = (gap: number, f?: (c: Campaign) => void) =>
      sortieWarning(
        camp((c) => {
          c.tide = node("pass").x - gap;
          f?.(c);
        }),
        "pass",
      );
    expect(at(PURSUIT_BOSS)).toContain("白蛇の角を折らずに抜けると");
    expect(at(PURSUIT_BOSS)).toContain("渡りが終わる");
    expect(at(PURSUIT_BOSS + 0.05)).toContain("さらに白化獣や潮守を1体残して帰ると");
    expect(at(PURSUIT_BOSS + 0.15)).toContain("さらに白化獣や潮守を2体残して帰ると");
    expect(at(PURSUIT_BOSS + 0.25)).toBeNull();
    expect(at(3)).toBeNull();
  });

  test("獣だけの戦場でも、残して帰れる数を超えると終わるなら知らせる", () => {
    const warn = (gap: number) =>
      sortieWarning(
        camp((c) => (c.tide = node("tunnel").x - gap), "tunnel"),
        "tunnel",
      );
    expect(warn(0.15)).toContain("白化獣や潮守を2体残して帰ると");
    expect(warn(0.15)).not.toContain("白蛇");
    expect(warn(5)).toBeNull();
  });

  test("行路では、着いた時の潮が角の分より近い時だけ峠の危険を知らせる", () => {
    const c = camp((x) => (x.tide = 0), "eve");
    const edge = node("pass").x - PURSUIT_BOSS - tidePerDay(c);
    c.tide = edge + 0.01;
    expect(passDanger(c, 1)).toBe(true);
    c.tide = edge - 0.01;
    expect(passDanger(c, 1)).toBe(false);
  });
});

describe("残した野盗は峠へ先回りする", () => {
  const per = TERMS.raidersPerAmbush;
  const ambush = (n: number, f?: (c: Campaign) => void) => {
    const c = camp((x) => {
      x.flags.trailing_raiders = n;
      f?.(x);
    });
    return { c, late: (fieldMission(c, "pass").reinforcements ?? []).filter((r) => r.type === "raider_rifle") };
  };
  test("6人ごとに1人、多くて2人が、後ろの岩陰から出てくる", () => {
    expect(per).toBe(6);
    expect([0, per - 1, per, 2 * per - 1, 2 * per, 5 * per].map((n) => ambush(n).late.length)).toEqual([0, 0, 1, 1, 2, 2]);
    expect(ambush(2 * per).late.map((r) => [r.turn, r.x])).toEqual([
      [3, 0],
      [4, 0],
    ]);
    expect(passNotes(ambush(per).c).join()).toContain("1人が後ろの岩陰から出てくる");
    expect(passNotes(ambush(per - 1).c).join()).not.toContain("岩陰から出てくる");
  });
  test("囮の灯は野盗を遅らせない", () => {
    expect(ambush(per, (c) => (c.flags.pass_decoy = true)).late.map((r) => r.turn)).toEqual([3]);
  });
  const leaveRaiders = (at: string, mission: string) => {
    const c = camp(() => {}, at);
    const b = fight(c, mission);
    const n = pursuers(b).raiders;
    leaveAll(b);
    return { c, n, report: finishBattle(c, b) };
  };
  test("塔と鉄橋で残した数が積もり、結果に合わせた数が出る", () => {
    const { c, n, report } = leaveRaiders("bridge", "bridge");
    expect(n).toBeGreaterThan(0);
    expect(c.flags.trailing_raiders).toBe(n);
    expect(report.pursuit!.join()).toContain(`合わせて${n}人`);
    c.node = "tower";
    const again = fight(c, "tower");
    const more = pursuers(again).raiders;
    leaveAll(again);
    finishBattle(c, again);
    expect(c.flags.trailing_raiders).toBe(n + more);
  });
  test("遠い戦場と、峠を越えた後の戦場で残した数は積もらない", () => {
    expect(leaveRaiders("yard", "yard").c.flags.trailing_raiders).toBeUndefined();
    const c = camp((x) => (x.flags.escaped_pass = true), "bridge");
    expect(trailWarning(c, "bridge")).toBeNull();
  });
  test("出撃の前に、先回りする戦場だけで知らせる", () => {
    expect(trailWarning(camp(undefined, "tower"), "tower")).toContain("峠で待ち伏せる");
    expect(trailWarning(camp(undefined, "yard"), "yard")).toBeNull();
    expect(trailWarning(camp(undefined, "pass"), "pass")).toBeNull();
  });
});

describe("塩の峠の門", () => {
  test("隧道を殻で抜けると、門の耐久が1減って始まる", () => {
    const [plain, wedge] = [camp(), camp((c) => (c.flags.escaped_tunnel = true))];
    expect([gateHp(plain), gateHp(wedge)]).toEqual([GATE_HP, GATE_HP - 1]);
    const b = fight(wedge);
    expect(b.gate!.every((i) => b.pillarHp[i] === GATE_HP - 1)).toBe(true);
    expect(passNotes(wedge).join()).toContain(`${GATE_HP}ではなく${GATE_HP - 1}`);
    expect(passNotes(plain).join()).not.toContain("楔");
  });
  const open = (b: Battle) => {
    const i = b.gate![0]!;
    b.terrain[i] = "rubble";
    b.pillarHp[i] = 0;
    return i;
  };
  test("崩れた門は、前に立ててから4番後に立ち直り、その前の番には立たない", () => {
    const b = fight(camp());
    for (const u of shellsOf(b)) for (const p of Object.values(u.parts)) p!.hp = 999;
    b.tide.lastWall = 3;
    b.turn = 4;
    b.tide.lastCall = 4;
    const i = open(b);
    expect(gateMendTurn(b)).toBe(7);
    const stood: number[] = [];
    while (b.turn < 8) {
      const t = b.turn;
      b.phase = "enemy";
      bossOf(b).ap = 2;
      planEnemy(b, bossOf(b));
      if (b.terrain[i] === "gate") stood.push(t);
      b.turn++;
    }
    expect(stood[0]).toBe(7);
  });
  test("殻のいる升と荷のある升には、門が立ち直らない", () => {
    const b = fight(camp());
    const i = open(b);
    const at = { x: i % b.w, y: Math.floor(i / b.w) };
    const shell = shellsOf(b)[0]!;
    Object.assign(shell, at);
    expect(mendGate(b)).toEqual([]);
    expect(b.terrain[i]).toBe("rubble");
    Object.assign(shell, { x: 15, y: 1 });
    b.pickups.push({ id: "k", ...at, label: "荷", items: [] });
    expect(mendGate(b)).toEqual([]);
    b.pickups.pop();
    expect(mendGate(b)).toEqual([at]);
  });
  test("重砲は、歩いた番と撃った次の番には門を撃てない", () => {
    const b = fight(camp());
    const u = shellsOf(b)[0]!;
    u.parts.armR = { def: "arm_cannon", hp: 5 };
    const i = b.gate!.find((k) => Math.floor(k / b.w) === 4) ?? b.gate![0]!;
    const cmd = { t: "breakGate", unit: u.id, weapon: "armR", x: i % b.w, y: Math.floor(i / b.w) } as const;
    Object.assign(u, { x: (i % b.w) + 3, y: cmd.y, ap: 2, moved: true });
    b.units = b.units.filter((x) => x === u || x.ai === "boss");
    bossOf(b).x = 15;
    bossOf(b).y = 0;
    const hp = b.pillarHp[i];
    expect(apply(b, cmd)).not.toBeNull();
    expect(b.pillarHp[i]).toBe(hp);
    u.moved = false;
    u.fired = b.turn - 1;
    expect(apply(b, cmd)).not.toBeNull();
    u.fired = undefined;
    expect(apply(b, cmd)).toBeNull();
    expect(b.pillarHp[i]!).toBeLessThan(hp!);
  });
});

describe("角を折る見返り", () => {
  test("角が折れると、いる潮守は去り、後から来る潮守も来ない。野盗は来る", () => {
    const b = fight(camp((c) => (c.flags.trailing_raiders = TERMS.raidersPerAmbush)));
    const keeper = makeEnemy(b, "keeper", 12, 1);
    breakHorn(b);
    expect(keeper.state).toBe("out");
    expect(b.incoming.map((r) => r.type)).toEqual(["raider_rifle"]);
    expect(pursuers(b).beasts).toBe(0);
  });
  test("角が残っているうちは、潮守は去らない", () => {
    const b = fight(camp());
    const keeper = makeEnemy(b, "keeper", 12, 1);
    const boss = bossOf(b);
    boss.raised = b.turn;
    boss.parts.back!.hp = 6;
    const shell = shellsOf(b)[0]!;
    Object.assign(shell, { x: boss.x + 3, y: boss.y });
    for (let i = 0; i < 20 && boss.parts.back!.hp === 6; i++) {
      shell.ap = 2;
      apply(b, { t: "attack", unit: shell.id, weapon: "armR", target: boss.id, slot: "back" });
    }
    expect(keeper.state).toBe("active");
    expect(b.incoming.filter((r) => r.type === "keeper").length).toBe(2);
  });
  test("折られた番の敵の番、白蛇は動かず撃たず、狙いも消える。次の番からは動く", () => {
    const b = fight(camp());
    const boss = breakHorn(b);
    expect([reels(b, boss), silent(b, boss), boss.aim, chooseAim(b, boss)]).toEqual([true, true, undefined, undefined]);
    const at = [boss.x, boss.y];
    const shots = () => b.log.filter((l) => l.text.startsWith("白蛇の")).length;
    const n = shots();
    b.phase = "enemy";
    boss.ap = 2;
    planEnemy(b, boss);
    expect([boss.x, boss.y]).toEqual(at);
    expect(shots()).toBe(n);
    b.turn++;
    expect(reels(b, boss)).toBe(false);
    boss.aim = chooseAim(b, boss);
    boss.ap = 2;
    planEnemy(b, boss);
    expect([boss.x, boss.y].join() !== at.join() || shots() > n).toBe(true);
  });
  test("角の壊した時の説明が、起きることを言う", () => {
    const t = breakNote(bossOf(fight(camp())), "back", true);
    for (const w of ["潮は招かれず", "塩の門が崩れ", "潮守は去る", "よろけて動けない"]) expect(t).toContain(w);
  });
  test("撃てる番は、角の行が的の一覧の先頭に来る", () => {
    const b = fight(camp());
    const boss = bossOf(b);
    boss.raised = b.turn;
    expect(targetableSlots(b, boss)[0]).toBe("back");
    expect(new Set(targetableSlots(b, boss)).size).toBe(5);
    const chief = makeEnemy(b, "raider_chief", 12, 1);
    expect(targetableSlots(b, chief)[0]).toBe("core");
  });
  test("狂った白蛇の脚を折ると、速まった歩みが元より鈍る", () => {
    const b = fight(camp());
    const boss = bossOf(b);
    const calm = moveRange(b, boss);
    boss.frenzy = true;
    expect(stride(b, boss)).toBe(calm + FRENZY_STRIDE);
    boss.parts.legs!.hp = 0;
    expect([moveRange(b, boss), stride(b, boss)]).toEqual([1, 1]);
  });
});

describe("峠の前夜の備え", () => {
  const tonight = (f: (c: Campaign) => void = () => {}) => {
    const c = camp((x) => {
      x.stage = { t: "scene", id: "eve", pc: sceneOps("eve").findIndex((o) => o.op === "choice") };
      f(x);
    }, "eve");
    const s = sceneStep(c);
    if (s.kind !== "choice") throw new Error("no choice");
    return { c, of: (w: string) => s.options.find((o) => o.label.includes(w))! };
  };
  const keepers = (c: Campaign) => fieldMission(c, "pass").reinforcements!.filter((r) => r.type === "keeper").length;
  test("囮の灯は、遅らせる潮守がいる夜だけ選べ、いない夜は理由が出る", () => {
    for (const scouted of [true, false])
      for (const chart of [true, false])
        for (const day of [11, 12, 13, 14]) {
          const { c, of } = tonight((x) => {
            x.day = day;
            x.flags.pass_scouted = scouted;
            if (chart) x.relics.push("chart");
          });
          const later = structuredClone(c);
          later.day += node("pass").days ?? 1;
          expect(of("囮の灯").enabled).toBe(keepers(later) > 0);
          expect(decoyWorks(c)).toBe(keepers(later) > 0);
          if (!keepers(later)) expect(of("囮の灯").why).toBe("後から来る潮守がいない");
        }
    const none = tonight((x) => {
      x.day = 11;
      x.flags.pass_scouted = true;
      x.relics.push("chart");
    });
    expect(none.of("囮の灯").enabled).toBe(false);
    expect(none.of("早く休ませる").enabled).toBe(true);
  });
  test("よく休むと、峠の殻の歩みが1増える。徒歩と敵、ほかの戦場は変わらない", () => {
    const [b, r] = [fight(camp()), fight(camp((c) => (c.flags.pass_rested = true)))];
    const [u, v] = [shellsOf(b)[0]!, shellsOf(r)[0]!];
    expect(moveRange(r, v) - moveRange(b, u)).toBe(1);
    expect(moveRange(r, bossOf(r))).toBe(moveRange(b, bossOf(b)));
    v.parts.legs!.hp = 0;
    expect(moveRange(r, v)).toBe(1);
    expect(moveRange(r, { ...v, foot: true } as Unit)).toBe(2);
    const other = fight(
      camp((c) => (c.flags.pass_rested = true), "tunnel"),
      "tunnel",
    );
    expect(other.rested).toBeUndefined();
  });
  test("見取り図で消えるのは、西の岩陰から出る潮守", () => {
    const at = (c: Campaign) => fieldMission(c, "pass").reinforcements!.map((r) => r.x);
    const west = at(camp()).filter((x) => x < 9);
    expect(west.length).toBe(1);
    const left = at(camp((c) => c.relics.push("chart")));
    expect(left).toEqual(at(camp()).filter((x) => x >= 9));
    expect(left.length).toBe(1);
  });
});

describe("峠を越えた扱い", () => {
  const cross = (walk: boolean) => {
    const c = camp();
    const b = fight(c);
    if (walk) for (const u of b.units) if (u.side === "ally") u.foot = true;
    leaveAll(b);
    finishBattle(c, b);
    return c;
  };
  test("殻が抜けた時だけ殻が越えた扱いになり、徒歩だけなら殻を失った扱いになる", () => {
    expect(cross(false).flags.escaped_pass).toBe(true);
    const c = cross(true);
    expect(c.flags.escaped_pass).toBeUndefined();
    expect(c.flags.horn_toll).toBeUndefined();
    expect(passed(cross(false))).toBe(true);
  });
});

describe("野盗の頭と荷と継ぎ手の決まり", () => {
  const yard = () => {
    const b = fight(
      camp(() => {}, "yard"),
      "yard",
    );
    b.units = shellsOf(b);
    b.terrain.fill("plain");
    b.height.fill(0);
    return b;
  };
  test("頭の声は3升先の野盗まで届き、4升先には届かない", () => {
    const aim = (d: number) => {
      const b = yard();
      const u = shellsOf(b)[0]!;
      const man = makeEnemy(b, "raider_rifle", 5, 3);
      Object.assign(u, { x: 2, y: 3 });
      const chief = makeEnemy(b, "raider_chief", 5 + d, 3);
      const near = hitInfo(b, man, "armR", u, "core").chance;
      chief.state = "down";
      return near - hitInfo(b, man, "armR", u, "core").chance;
    };
    expect(CHIEF_RANGE).toBe(3);
    expect([1, 2, 3, 4, 5].map(aim)).toEqual([CHIEF_AIM, CHIEF_AIM, CHIEF_AIM, 0, 0]);
  });
  test("頭は、狙う殻が遠くても持ち場から2升までしか出ず、2升までは出る", () => {
    const b = yard();
    const chief = makeEnemy(b, "raider_chief", 9, 4);
    chief.home = { x: 9, y: 4 };
    const u = shellsOf(b)[0]!;
    b.units = [chief, u];
    b.pickups = [];
    Object.assign(u, { x: 0, y: 4 });
    let far = 0;
    for (let t = 0; t < 5; t++) {
      b.phase = "enemy";
      Object.assign(chief, { ap: 2, moved: false, aim: u.id });
      planEnemy(b, chief);
      far = Math.max(far, Math.abs(chief.x - 9), Math.abs(chief.y - 4));
    }
    expect(CHIEF_ROAM).toBe(2);
    expect(far).toBe(2);
  });
  test("荷の匂いは、一番重く積んだ殻の列へ寄る", () => {
    for (const heavy of [0, 1]) {
      const b = yard();
      const two = shellsOf(b).slice(0, 2);
      b.units = two;
      two.forEach((u, i) => {
        Object.assign(u, { x: 1, y: 2 + i * 3 });
        u.cargo = [{ kind: "supply", what: "scrap", amount: (i === heavy ? LURE_AT : 1) * 3 }];
      });
      apply(b, { t: "endTurn" });
      expect(b.incoming.filter((r) => r.type === "beast_lured").map((r) => r.y)).toEqual([two[heavy]!.y]);
    }
  });
  test("継ぎ手は傷んだ部位を継ぐが、壊れた部位は継げない", () => {
    const b = yard();
    const [u, t] = shellsOf(b) as [Unit, Unit];
    b.pilots[u.pilotId!]!.traits = ["mender"];
    Object.assign(u, { x: 3, y: 3, ap: 2 });
    Object.assign(t, { x: 4, y: 3 });
    const cmd = { t: "mend", unit: u.id, target: t.id, slot: "legs" } as const;
    t.parts.legs!.hp = 0;
    expect(apply(b, cmd)).toBe("壊れた部位は継げない");
    expect([t.parts.legs!.hp, u.ap]).toEqual([0, 2]);
    t.parts.legs!.hp = 1;
    expect(apply(b, cmd)).toBeNull();
    expect(t.parts.legs!.hp).toBe(Math.min(4, part(t.parts.legs!.def).armor));
    expect(capacity(b, t)).toBeGreaterThan(0);
  });
});

describe("場面の条件の境目と、結果の内訳", () => {
  test("日、資材、糧は、ちょうどの値から条件を満たす", () => {
    const c = camp((x) => {
      x.day = 9;
      x.res.scrap = 6;
      x.res.provisions = 8;
    });
    expect([8, 9, 10].map((day) => holds(c, { day }))).toEqual([true, true, false]);
    expect([5, 6, 7].map((scrap) => holds(c, { scrap }))).toEqual([true, true, false]);
    expect([7, 8, 9].map((provisions) => holds(c, { provisions }))).toEqual([true, true, false]);
  });
  test("糧が尽きた結果には、食べた量を作った内訳を出さない", () => {
    const a = camp((x) => (x.res.provisions = 3));
    const spent = (left: number) => {
      const b = structuredClone(a);
      b.day++;
      b.res.provisions = left;
      return outcome(a, b).join();
    };
    expect(spent(0)).toContain("糧−3");
    expect(spent(0)).not.toContain("得る");
    expect(spent(3)).toContain(`糧±0（得る${consumption(a)}、食べる${consumption(a)}）`);
  });
});
