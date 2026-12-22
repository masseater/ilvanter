import { describe, expect, test } from "vite-plus/test";
import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { retreatOnFoot } from "../src/core/ai.ts";
import { createBattle, downUnit, pressTide, setRecordEvents, tideForecast, tidePlan } from "../src/core/battle.ts";
import { newCampaign, type Campaign } from "../src/core/campaign.ts";
import { autosaveSlots, doomed, endBattle, leaveResult } from "../src/core/flow.ts";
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

  test("5つの方針の通しで、どの戦場も開始時に潮の中の敵や荷が無く、増援は潮の外に出る", () => {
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
        if (st.t === "battle" && cc.stats.battles >= 2) {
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
