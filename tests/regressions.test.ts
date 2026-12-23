import { describe, expect, test } from "vite-plus/test";
import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { planEnemy, retreatOnFoot } from "../src/core/ai.ts";
import {
  GATE_HP,
  aimOf,
  apply,
  canAttack,
  createBattle,
  downUnit,
  moveRange,
  pressTide,
  setRecordEvents,
  tideForecast,
  tidePlan,
  weapons,
  weaponAt,
  hitDamage,
  nextRing,
  stride,
  FRENZY_STRIDE,
  targetableSlots,
} from "../src/core/battle.ts";
import { ECHO_GATE_HP, echoNotes, fieldMission, frameStats, newCampaign, startBattle, type Campaign } from "../src/core/campaign.ts";
import { autosaveSlots, doomed, endBattle, leaveResult, rest } from "../src/core/flow.ts";
import { readSave, writeSave, type KV } from "../src/core/save.ts";
import { MISSIONS } from "../src/data/missions.ts";
import { part } from "../src/data/parts.ts";
import { PILOTS, START_FRAMES } from "../src/data/roster.ts";
import type { Battle, Difficulty, MissionDef } from "../src/core/types.ts";

const PILOT_IDS = ["sendo", "haru", "mio", "tou"];

function battleOf(m: MissionDef, seed: number, difficulty: Difficulty = "normal"): Battle {
  const frames = [...START_FRAMES, ...START_FRAMES];
  return createBattle(
    m,
    m.allyStart.map((_, i) => ({
      id: `a${i}`,
      name: frames[i]!.name,
      pilotId: PILOT_IDS[i]!,
      frameId: `f${i}`,
      parts: Object.fromEntries(Object.entries(frames[i]!.parts).map(([s, d]) => [s, { def: d!, hp: part(d!).armor }])),
    })),
    structuredClone(PILOTS),
    seed,
    difficulty,
  );
}

function inTide(b: Battle, front: number[]) {
  return [...b.units.filter((u) => u.state === "active" && u.ai !== "keeper" && u.ai !== "boss"), ...b.pickups].filter(
    (o) => o.x >= front[o.y]!,
  );
}

describe("潮の寄せで戦場が始まる前に壊れない", () => {
  for (const m of Object.values(MISSIONS))
    test(`${m.name}：どれだけ寄せても、置かれた駒と荷は2番目の終わりまで潮に呑まれない`, () => {
      for (const cols of [0, 1, 2, 3, 4]) {
        const b = battleOf(m, 1);
        pressTide(b, tidePlan(m, cols));
        expect(inTide(b, b.tide.front).map((o) => `${cols}:${o.x},${o.y}`)).toEqual([]);
        expect(inTide(b, tideForecast(b, 2)).map((o) => `${cols}:${o.x},${o.y}`)).toEqual([]);
      }
    });

  test("全ての方針の通しで、どの戦場も開始時に潮の中の敵や荷が無く、増援は潮の外に出る", () => {
    setRecordEvents(true);
    const bad: string[] = [];
    for (const p of CAMPAIGN_POLICIES)
      for (let s = 0; s < 6; s++) {
        let prev: Battle | null = null;
        autoplay(newCampaign(500 + s, "normal", 1), p, s, 4000, (c) => {
          if (prev) {
            for (const e of prev.events)
              if (e.t === "spawn") {
                const u = e.snap.units.find((x) => x.id === e.unit)!;
                if (u.x >= e.snap.front[u.y]!) bad.push(`${p.name}#${s} ${prev.mission} 増援 ${u.x},${u.y}`);
              }
            prev = null;
          }
          if (c.stage.t !== "battle") return;
          const b = c.stage.battle;
          for (const o of inTide(b, b.tide.front)) bad.push(`${p.name}#${s} ${b.mission} 開始 ${o.x},${o.y}`);
          prev = b;
        });
      }
    setRecordEvents(false);
    expect(bad).toEqual([]);
  });
});

describe("［退く］は先導を戻り口まで歩かせる", () => {
  for (const m of Object.values(MISSIONS))
    test(`${m.name}：出撃した位置で全機が倒れても、［退く］で先導が離脱する`, () => {
      setRecordEvents(false);
      for (let seed = 0; seed < 12; seed++) {
        const b = battleOf(m, seed);
        for (const u of b.units.filter((x) => x.side === "ally")) downUnit(b, u);
        retreatOnFoot(b);
        expect(b.result, `${m.id}#${seed}`).not.toBe("leaderLost");
        expect(b.pilots.sendo!.alive, `${m.id}#${seed}`).toBe(true);
      }
    });
});

function memKV(): KV {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

describe("負けた後に再開できる", () => {
  test("先導が呑まれて負けた戦いは自動記録に残らず、出撃前の記録から同じ戦いをやり直せる", () => {
    setRecordEvents(false);
    const kv = memKV();
    let lost: Campaign | null = null;
    const c = newCampaign(31, "normal", 1);
    try {
      autoplay(c, CAMPAIGN_POLICIES[0]!, 31, 4000, (cc) => {
        for (const slot of autosaveSlots(cc)) writeSave(kv, slot, cc);
        const st = cc.stage;
        if (st.t === "battle" && cc.stats.battles >= 2 && st.battle.units.some((u) => u.pilotId === "sendo" && u.state === "active")) {
          const b = st.battle;
          const leader = b.units.find((u) => u.pilotId === "sendo" && u.state === "active")!;
          leader.state = "stone";
          b.pilots.sendo!.alive = false;
          b.result = "leaderLost";
          b.phase = "ended";
          lost = cc;
          throw new Error("lost");
        }
      });
    } catch (e) {
      if (!lost) throw e;
    }
    const k = lost! as Campaign;
    expect(doomed(k)).toBe(true);
    expect(autosaveSlots(k)).toEqual([]);
    endBattle(k);
    expect(autosaveSlots(k)).toEqual([]);
    leaveResult(k);
    expect(k.stage.t).toBe("gameOver");
    const auto = readSave(kv, "auto")!.campaign;
    expect(doomed(auto)).toBe(false);
    const sortie = readSave(kv, "sortie")!.campaign;
    expect(sortie.stage.t).toBe("deploy");
    expect(sortie.seed).toBe(k.seed);
  });
});

describe("塩の峠は素通りできない", () => {
  const m = MISSIONS.pass!;
  const reachExit = (b: Battle, u: Battle["units"][number]) => {
    const seen = new Set<number>([u.y * b.w + u.x]);
    const open = [[u.x, u.y]];
    while (open.length) {
      const [x, y] = open.pop()!;
      if (b.extract[y! * b.w + x!]) return true;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x! + dx;
        const ny = y! + dy;
        const i = ny * b.w + nx;
        if (nx < 0 || ny < 0 || nx >= b.w || ny >= b.h || seen.has(i)) continue;
        const t = b.terrain[i]!;
        if (t === "rock" || t === "pillar" || t === "deep" || (t === "gate" && !u.foot)) continue;
        seen.add(i);
        open.push([nx, ny]);
      }
    }
    return false;
  };

  test("門が立っている間、殻は西の端に着けず、徒歩の者は着ける", () => {
    const b = battleOf(m, 1);
    const shell = b.units.find((u) => u.side === "ally")!;
    expect(reachExit(b, shell)).toBe(false);
    downUnit(b, shell);
    const foot = b.units.find((u) => u.foot)!;
    expect(reachExit(b, foot)).toBe(true);
  });

  test("角を折れば門はすべて崩れ、殻が西の端に着ける", () => {
    const b = battleOf(m, 1);
    const shell = b.units.find((u) => u.side === "ally" && !u.foot)!;
    const boss = b.units.find((u) => u.ai === "boss")!;
    boss.parts.back!.hp = 1;
    boss.raised = b.turn;
    shell.x = boss.x + 3;
    shell.y = boss.y;
    const w = (["armR", "armL"] as const).find(
      (s) => shell.parts[s] && part(shell.parts[s]!.def).weapon && !part(shell.parts[s]!.def).weapon!.melee,
    )!;
    for (let i = 0; i < 20 && boss.parts.back!.hp > 0; i++) {
      shell.ap = 2;
      apply(b, { t: "attack", unit: shell.id, weapon: w, target: boss.id, slot: "back" });
    }
    expect(boss.parts.back!.hp).toBe(0);
    expect(b.terrain.includes("gate")).toBe(false);
    expect(reachExit(b, shell)).toBe(true);
  });

  test("全ての方針の通しで、角を折って越える回と門を崩して越える回の両方がある", () => {
    setRecordEvents(false);
    let horn = 0;
    let breach = 0;
    for (const p of CAMPAIGN_POLICIES)
      for (let s = 0; s < 8; s++) {
        let pass: Battle | null = null;
        const c = newCampaign(800 + s, "normal", 1);
        autoplay(c, p, s, 4000, (cc) => {
          if (cc.stage.t === "battle" && cc.stage.mission === "pass") pass = cc.stage.battle;
        });
        const b = pass as Battle | null;
        if (!b || c.flags.pass_failed || c.stage.t !== "demoEnd") continue;
        if (b.units.some((u) => u.ai === "boss" && u.parts.back && u.parts.back.hp <= 0)) horn++;
        else if (b.log.some((l) => l.text.includes("塩の門を崩した"))) breach++;
      }
    expect(horn).toBeGreaterThan(0);
    expect(breach).toBeGreaterThan(0);
  });

  test("角は、白蛇が鳴らした次の番だけ撃てる", () => {
    const b = battleOf(m, 2);
    const boss = b.units.find((u) => u.ai === "boss")!;
    expect(targetableSlots(b, boss)).not.toContain("back");
    expect(nextRing(b, boss)).toBe(2);
    apply(b, { t: "endTurn" });
    expect(targetableSlots(b, boss)).not.toContain("back");
    apply(b, { t: "endTurn" });
    expect(b.turn).toBe(3);
    expect(targetableSlots(b, boss)).toContain("back");
    apply(b, { t: "endTurn" });
    expect(targetableSlots(b, boss)).not.toContain("back");
  });

  test("角を折るまで白蛇の殻には傷が1しか通らず、折ると狂って傷が通る", () => {
    const b = battleOf(m, 3);
    const boss = b.units.find((u) => u.ai === "boss")!;
    const shell = b.units.find((u) => u.side === "ally" && !u.foot)!;
    const rifle = weaponAt(shell, "armR")!;
    expect(hitDamage(b, shell, rifle, boss, "core")).toBe(1);
    const calm = moveRange(b, boss);
    expect(stride(b, boss)).toBe(calm);
    boss.raised = b.turn;
    boss.parts.back!.hp = 1;
    shell.x = boss.x + 3;
    shell.y = boss.y;
    for (let i = 0; i < 20 && boss.parts.back!.hp > 0; i++) {
      shell.ap = 2;
      apply(b, { t: "attack", unit: shell.id, weapon: "armR", target: boss.id, slot: "back" });
    }
    expect(boss.frenzy).toBe(true);
    expect(hitDamage(b, shell, rifle, boss, "core")).toBe(rifle.dmg);
    expect(stride(b, boss)).toBe(calm + FRENZY_STRIDE);
    expect(moveRange(b, boss)).toBe(calm + FRENZY_STRIDE);
    boss.parts.legs!.hp = 0;
    expect(moveRange(b, boss)).toBeLessThanOrEqual(calm);
  });

  test("エダの手紙を読み上げると、角は一度しか鳴らない", () => {
    const c = newCampaign(5, "normal", 2);
    c.flags.eda_hesitates = true;
    c.stage = { t: "deploy", mission: "pass", after: null };
    const b = startBattle(
      c,
      "pass",
      c.frames.map((f) => f.id),
    );
    for (let t = 0; t < 14 && b.phase !== "ended"; t++) apply(b, { t: "endTurn" });
    expect(b.log.filter((l) => l.text.startsWith("白蛇が角を鳴らし")).length).toBe(1);
  });

  test("角を鳴らした番、白蛇は撃たない", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const b = battleOf(m, seed);
      for (let t = 0; t < 12 && b.phase !== "ended"; t++) apply(b, { t: "endTurn" });
      const rang = new Set(b.log.filter((l) => l.text.startsWith("白蛇が角を鳴らし")).map((l) => l.turn));
      expect(rang.size).toBeGreaterThan(0);
      const shotOnRing = b.log.filter((l) => rang.has(l.turn) && /^白蛇の(塩弾|尾)/.test(l.text));
      expect(shotOnRing).toEqual([]);
    }
  });
});

describe("野営の出来事は夜ごとに起きる", () => {
  test("休んだ夜にも出来事が起きうる", () => {
    let fired = 0;
    for (let s = 0; s < 20; s++) {
      const c = newCampaign(500 + s, "normal", 1);
      c.day = 6;
      c.stage = { t: "hub" };
      rest(c);
      const st = c.stage as Campaign["stage"];
      if (st.t === "scene" && st.id.startsWith("ev_")) fired++;
    }
    expect(fired).toBeGreaterThan(0);
  });
});

describe("僚機の升を通って歩ける", () => {
  test("最短の道が僚機の升を通るとき、行き先まで歩き、行動は1つだけ減る", () => {
    for (const m of Object.values(MISSIONS)) {
      const b = battleOf(m, 3);
      const [a, c] = b.units.filter((u) => u.side === "ally" && u.state === "active");
      if (!a || !c) continue;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = a.x + dx;
        const ny = a.y + dy;
        const fx = a.x + 2 * dx;
        const fy = a.y + 2 * dy;
        if (fx < 0 || fy < 0 || fx >= b.w || fy >= b.h) continue;
        const probe = structuredClone(b);
        const pa = probe.units.find((u) => u.id === a.id)!;
        const pc = probe.units.find((u) => u.id === c.id)!;
        pc.x = nx;
        pc.y = ny;
        const before = pa.ap;
        const err = apply(probe, { t: "move", unit: pa.id, x: fx, y: fy });
        if (err) continue;
        expect([m.id, pa.x, pa.y, pa.ap]).toEqual([m.id, fx, fy, before - 1]);
        return;
      }
    }
    throw new Error("試せる配置が無かった");
  });
});

describe("二周目は前の渡りで変わる", () => {
  const passBattle = (c: Campaign) => {
    const chosen = c.frames.filter((f) => f.pilot).map((f) => f.id);
    return startBattle(c, "pass", chosen);
  };
  const boss = (b: Battle) => b.units.find((u) => u.ai === "boss")!;
  test("前の周で角を折ったなら、白蛇の角は継いだ角になって固い", () => {
    const b = passBattle(newCampaign(5, "normal", 2, { rescued: [], horn: true, shellless: false }));
    expect(boss(b).parts.back).toMatchObject({ def: "back_horn_mended", hp: part("back_horn_mended").armor });
    expect(part("back_horn_mended").armor).toBeGreaterThan(part("back_horn").armor);
    expect(b.gate!.every((i) => b.pillarHp[i] === GATE_HP)).toBe(true);
  });
  test("前の周で門から抜けたなら、門が厚い", () => {
    const b = passBattle(newCampaign(5, "normal", 2, { rescued: [], horn: false, shellless: false }));
    expect(boss(b).parts.back!.def).toBe("back_horn");
    expect(b.gate!.every((i) => b.pillarHp[i] === ECHO_GATE_HP)).toBe(true);
  });
  test("一周目は前の周の記録を使わない", () => {
    const c = newCampaign(5, "normal", 1, { rescued: ["潮見のオト"], horn: true, shellless: false });
    expect([c.flags.echo_horn, c.flags.echo_oto]).toEqual([undefined, undefined]);
  });
  test("前の周で救った潮見のオトは、前哨で待っていて最初から乗る", () => {
    let a: Campaign | null = null;
    let n: Campaign | null = null;
    const ca = newCampaign(5, "normal", 2, { rescued: ["潮見のオト"], horn: false, shellless: false });
    const cn = newCampaign(5, "normal", 2, { rescued: [], horn: false, shellless: false });
    for (const [c, set] of [
      [ca, (x: Campaign) => (a = x)],
      [cn, (x: Campaign) => (n = x)],
    ] as const) {
      try {
        autoplay(c, CAMPAIGN_POLICIES[4]!, 5, 4000, (cc) => {
          if (cc.stage.t === "hub") throw new Error("hub");
        });
      } catch {}
      set(c);
    }
    expect(a!.rescued ?? []).toContain("潮見のオト");
    expect(a!.flags.knows_pressure).toBe(true);
    expect(n!.rescued ?? []).not.toContain("潮見のオト");
    expect(a!.res.people).toBe(n!.res.people + 1);
  });
});

describe("狙いの予告に抜け道が無い", () => {
  const enemyTurn = (b: Battle, id: string) => {
    b.events = [];
    b.phase = "enemy";
    const u = b.units.find((x) => x.id === id)!;
    u.ap = 2;
    u.moved = false;
    return u;
  };
  const shot = (b: Battle, id: string) => b.events.some((e) => e.t === "shot" && e.unit === id);
  test("狙った殻が離脱しても、撃てる所に別の殻がいれば、敵は狙いを移してその番に撃つ", () => {
    setRecordEvents(true);
    let cases = 0;
    const silent: string[] = [];
    for (const m of Object.values(MISSIONS))
      for (let s = 1; s <= 4; s++) {
        const b = battleOf(m, s);
        for (const e of b.units.filter((u) => u.side === "enemy" && u.state === "active")) {
          const t = aimOf(b, e);
          const ws = weapons(e).filter((w) => !w.w.melee && !w.w.heavy);
          if (!t || !ws.length) continue;
          const o = b.units.find(
            (u) => u.side === "ally" && u.state === "active" && !u.foot && u !== t && ws.some((w) => canAttack(b, e, w.slot, u)),
          );
          if (!o) continue;
          const probe = structuredClone(b);
          for (const u of probe.units) if (u.side === "ally" && u.id !== o.id) u.state = "out";
          const pe = enemyTurn(probe, e.id);
          planEnemy(probe, pe);
          cases++;
          if (!shot(probe, pe.id)) silent.push(`${m.id}#${s} ${e.name}`);
        }
      }
    setRecordEvents(false);
    expect(cases).toBeGreaterThan(5);
    expect(silent).toEqual([]);
  });

  test("白化獣は二度駆けて噛む。歩ける距離より一升以上遠い殻にも、その番に牙が届く", () => {
    setRecordEvents(true);
    let bites = 0;
    for (const m of Object.values(MISSIONS))
      for (let s = 1; s <= 3; s++) {
        const b = battleOf(m, s);
        for (const e of b.units.filter((u) => u.side === "enemy" && u.ai === "beast" && u.state === "active")) {
          const mp = moveRange(b, e);
          for (const t of b.units.filter((u) => u.side === "ally" && u.state === "active" && !u.foot)) {
            const d = Math.abs(t.x - e.x) + Math.abs(t.y - e.y);
            if (d < mp + 2 || d > mp * 2) continue;
            const probe = structuredClone(b);
            for (const u of probe.units) if (u.side === "ally" && u.id !== t.id) u.state = "out";
            const pe = enemyTurn(probe, e.id);
            pe.aim = t.id;
            planEnemy(probe, pe);
            if (shot(probe, pe.id)) bites++;
          }
        }
      }
    setRecordEvents(false);
    expect(bites).toBeGreaterThan(0);
  });

  test("重砲は撃った次の敵の番に撃てない", () => {
    const m = MISSIONS.yard!;
    const b = battleOf(m, 1);
    const cannon = b.units.find((u) => u.side === "enemy" && weapons(u).some((w) => w.w.heavy))!;
    const heavy = weapons(cannon).find((w) => w.w.heavy)!;
    const t = b.units.find((u) => u.side === "ally")!;
    t.x = cannon.x - 3;
    t.y = cannon.y;
    const ready = canAttack(b, cannon, heavy.slot, t);
    cannon.fired = b.turn;
    expect(canAttack(b, cannon, heavy.slot, t)).toBe(false);
    b.turn += 1;
    expect(canAttack(b, cannon, heavy.slot, t)).toBe(false);
    b.turn += 1;
    expect(canAttack(b, cannon, heavy.slot, t)).toBe(ready);
  });
});

describe("積んだ殻の部品は戦場の潮を引く", () => {
  test("部品を重さ6以上積んだ殻の列と上下の列だけ、潮の予告が一列早く寄る", () => {
    const b = battleOf(MISSIONS.outpost!, 1);
    const u = b.units.find((x) => x.side === "ally" && x.state === "active")!;
    const before = tideForecast(b, 2);
    u.cargo.push({ kind: "part", def: "core_std", hp: 1 }, { kind: "part", def: "legs_std", hp: 1 });
    const after = tideForecast(b, 2);
    for (let y = 0; y < b.h; y++) {
      if (Math.abs(y - u.y) <= 1) expect(after[y]).toBeLessThan(before[y]!);
      else expect(after[y]).toBe(before[y]);
    }
  });
});

describe("どの終わり方でも二周目が変わる", () => {
  const ends = {
    角を折って越えた: { rescued: [], horn: true, shellless: false },
    門を崩して越えた: { rescued: [], horn: false, shellless: false },
    殻を失って越えた: { rescued: [], horn: false, shellless: true },
  };
  for (const [name, e] of Object.entries(ends))
    test(`${name}周の次の朝に、遊び方の変わる違いが一つ以上あり、終幕に名指しで出る`, () => {
      expect(echoNotes(e, 2).length).toBeGreaterThan(0);
      const c = newCampaign(5, "normal", 2, e);
      const flags = Object.keys(c.flags).filter((k) => k.startsWith("echo_"));
      expect(flags.length).toBeGreaterThan(0);
    });
  test("殻を失った周の次は、ソウの乗る殻が最初の朝から動かせる", () => {
    const c = newCampaign(5, "normal", 2, ends.殻を失って越えた);
    const f = c.frames.find((x) => x.pilot === "sou");
    expect(f).toBeDefined();
    expect(frameStats(c, f!).mp).toBeGreaterThan(1);
    expect(c.pilots.sou?.alive).toBe(true);
  });
});

describe("自動方針は台詞を変えても選ぶ手を見失わない", () => {
  test("心臓を捨てる方針は、窪地の夜に心臓を積んでいれば捨てる", () => {
    let checked = 0;
    for (const p of CAMPAIGN_POLICIES.filter((x) => x.heart === "drop"))
      for (let s = 0; s < 4; s++) {
        const c = newCampaign(800 + s, "normal", 1);
        let had = false;
        autoplay(c, p, s, 4000, (cc) => {
          if (cc.stage.t === "scene" && cc.stage.id === "night" && cc.relics.includes("heart")) had = true;
        });
        if (!had) continue;
        checked++;
        expect([p.name, s, !!c.flags.dropped_heart]).toEqual([p.name, s, true]);
      }
    expect(checked).toBeGreaterThan(0);
  });
});

describe("選んだことは戦場で約束どおりに効く", () => {
  const run = (c: Campaign, mid: string, turns = 9) => {
    c.stage = { t: "deploy", mission: mid, after: null };
    const b = startBattle(
      c,
      mid,
      c.frames.map((f) => f.id),
    );
    const seen = new Set(b.units.filter((u) => u.side === "enemy").map((u) => u.id));
    const spawned: string[] = [];
    for (let t = 0; t < turns && b.phase !== "ended"; t++) {
      for (const u of b.units)
        if (u.side === "ally" && u.state === "active") {
          u.x = 0;
          for (const p of Object.values(u.parts)) if (p) p.hp = Math.max(p.hp, 1) + 20;
        }
      apply(b, { t: "endTurn" });
      for (const u of b.units)
        if (u.side === "enemy" && !seen.has(u.id)) {
          seen.add(u.id);
          spawned.push(u.frameId!);
        }
    }
    return { b, spawned };
  };
  const camp = (flags: Record<string, boolean> = {}, relics: string[] = [], day = 5) => {
    const c = newCampaign(11, "normal", 1);
    Object.assign(c.flags, flags);
    c.relics.push(...relics);
    c.day = day;
    c.tide = -50;
    return c;
  };
  const kinds = (b: Battle) => b.units.filter((u) => u.side === "enemy").map((u) => u.frameId);
  const moves = (flags: Record<string, boolean>, mission: string) => {
    for (let turns = 1; turns < 12; turns++) {
      const { b } = run(camp(flags), mission, turns);
      if (b.tide.front.some((f) => f < b.w)) return turns;
    }
    return 99;
  };

  test("隧道の東口を崩すと、獣の増援は来ず、潮が一番早く動く", () => {
    const open = run(camp({ tunnel_sealed: false }), "tunnel");
    const sealed = run(camp({ tunnel_sealed: true }), "tunnel");
    expect(open.spawned).toContain("beast");
    expect(sealed.spawned).not.toContain("beast");
    expect(moves({ tunnel_sealed: true }, "tunnel")).toBe(moves({ tunnel_sealed: false }, "tunnel") - 1);
  });

  test("沼の葦原を回ると大きな獣を一頭やり過ごし、潮が一番早く来る", () => {
    const flat = run(camp({ marsh_reeds: false }), "marsh", 1);
    const reeds = run(camp({ marsh_reeds: true }), "marsh", 1);
    expect(kinds(flat.b).filter((k) => k === "beast").length - kinds(reeds.b).filter((k) => k === "beast").length).toBe(1);
    expect(moves({ marsh_reeds: true }, "marsh")).toBe(moves({ marsh_reeds: false }, "marsh") - 1);
  });

  test("堰の水門を閉じると潮が二番遅れ、流されるのは上流の糧の樽だけ", () => {
    const open = run(camp({ weir_shut: false }), "weir", 1);
    const shut = run(camp({ weir_shut: true }), "weir", 1);
    expect(moves({ weir_shut: true }, "weir")).toBe(moves({ weir_shut: false }, "weir") + 2);
    const labels = (b: Battle) => b.pickups.map((p) => p.label);
    expect(labels(open.b).filter((l) => !labels(shut.b).includes(l))).toEqual(["流れ着いた糧の樽"]);
  });

  test("窪地で心臓を積んだままだと、潮守が一機増える", () => {
    const light = run(camp(), "hollow", 1);
    const heavy = run(camp({}, ["heart"]), "hollow", 1);
    expect(kinds(heavy.b).filter((k) => k === "keeper").length - kinds(light.b).filter((k) => k === "keeper").length).toBe(1);
  });

  for (const day of [12, 15])
    test(`峠の道を聞くか斥候を出すと、潮守が1体減る（${day}日目に着く）`, () => {
      const count = (r: { b: Battle }) => kinds(r.b).filter((k) => k === "keeper").length;
      const base = run(camp({}, [], day), "pass", 7);
      const scouted = run(camp({ pass_scouted: true }, [], day), "pass", 7);
      expect(count(base) - count(scouted)).toBe(1);
    });

  test("峠の見取り図があると、西の口の岩陰の潮守がいない", () => {
    const base = run(camp(), "pass", 1);
    const chart = run(camp({}, ["chart"]), "pass", 1);
    expect(kinds(base.b).filter((k) => k === "keeper").length - kinds(chart.b).filter((k) => k === "keeper").length).toBe(1);
  });

  test("二周目の角と門は、終幕で知らせた耐久になる", () => {
    const horn = run(camp({ echo_horn: true }), "pass", 1);
    const gate = run(camp({ echo_gate: true }), "pass", 1);
    expect(horn.b.units.find((u) => u.ai === "boss")!.parts.back!.hp).toBe(part("back_horn_mended").armor);
    expect(gate.b.pillarHp[gate.b.gate![0]!]).toBe(ECHO_GATE_HP);
  });

  for (const m of Object.values(MISSIONS))
    test(`${m.name}：増援は選んだ後の戦場の一覧から出る`, () => {
      const c = camp({ tunnel_sealed: true, marsh_reeds: true, weir_shut: true, pass_scouted: true }, ["heart", "chart"]);
      const r = run(c, m.id, 12);
      const listed = new Set(fieldMission(c, m.id).reinforcements?.map((x) => x.type) ?? []);
      for (const k of r.spawned) expect(listed.has(k)).toBe(true);
    });
});
