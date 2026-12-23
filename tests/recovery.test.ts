import { describe, expect, test } from "vite-plus/test";
import { planEnemy } from "../src/core/ai.ts";
import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { CHIEF_ROAM, apply, createBattle, nextRing, setRecordEvents, tideForecast } from "../src/core/battle.ts";
import {
  BEAM_HOLD,
  canCobble,
  cobble,
  deployable,
  dismantle,
  finishBattle,
  holdCapacity,
  jettison,
  muster,
  newCampaign,
  scrapValue,
  shellsPossible,
  startBattle,
  type Campaign,
} from "../src/core/campaign.ts";
import { deploy } from "../src/core/flow.ts";
import { cheb } from "../src/core/grid.ts";
import { keepCamp, readSave, type KV } from "../src/core/save.ts";
import { advance, sceneFight, sceneOps } from "../src/core/story.ts";
import { EVENTS } from "../src/data/events.ts";
import { MISSIONS } from "../src/data/missions.ts";
import { part } from "../src/data/parts.ts";
import { PILOTS, START_FRAMES } from "../src/data/roster.ts";
import { SCENES } from "../src/data/scenes.ts";

setRecordEvents(false);

function memKV(): KV {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

function stripped(): Campaign {
  const c = newCampaign(3, "normal", 1);
  for (const p of [...c.parts]) jettison(c, { uid: p.uid });
  c.frames = [];
  return c;
}

function field(id: string, seed = 1) {
  const m = MISSIONS[id]!;
  const pilots = ["sendo", "haru", "mio", "tou"];
  const frames = [...START_FRAMES, ...START_FRAMES];
  return createBattle(
    m,
    m.allyStart.map((_, i) => ({
      id: `a${i}`,
      name: frames[i]!.name,
      pilotId: pilots[i]!,
      frameId: `f${i}`,
      parts: Object.fromEntries(Object.entries(frames[i]!.parts).map(([s, d]) => [s, { def: d!, hp: part(d!).armor }])),
    })),
    structuredClone(PILOTS),
    seed,
    "normal",
  );
}

describe("殻が尽きても渡りは立て直せる", () => {
  test("部位が一つも無くても、母脚の梁で出撃できる殻を組める", () => {
    const c = stripped();
    c.stage = { t: "deploy", mission: "outpost", after: { t: "hub" } } as Campaign["stage"];
    expect(deployable(c)).toHaveLength(0);
    expect(canCobble(c)).toBe(true);
    const hold = holdCapacity(c);
    expect(cobble(c)).not.toBeNull();
    expect(muster(c)).toBe(true);
    expect(holdCapacity(c)).toBe(hold - BEAM_HOLD);
    deploy(
      c,
      deployable(c).map((d) => d.frame.id),
    );
    expect(c.stage.t).toBe("battle");
  });

  test("乗り手が全員負傷していても、一人が怪我をおして乗る", () => {
    const c = newCampaign(3, "normal", 1);
    for (const p of Object.values(c.pilots)) p.injury = 2;
    c.stage = { t: "deploy", mission: "outpost", after: { t: "hub" } } as Campaign["stage"];
    expect(deployable(c)).toHaveLength(0);
    expect(muster(c)).toBe(true);
    expect(deployable(c)).toHaveLength(1);
    expect(c.flags.pushed).toBeTruthy();
  });

  test("梁の殻は元の殻より脆く、資材にも糧にもならず、足りている間は組めない", () => {
    const c = stripped();
    while (canCobble(c)) cobble(c);
    expect(shellsPossible(c)).toBe(2);
    expect(cobble(c)).toBeNull();
    const scrap = c.res.scrap;
    for (const p of c.parts) {
      expect(scrapValue(c, p.uid)).toBe(0);
      expect(part(p.def).salvageable).toBe(false);
    }
    for (const f of c.frames) f.slots = {};
    for (const p of [...c.parts]) dismantle(c, p.uid);
    expect(c.res.scrap).toBe(scrap);
    for (const f of START_FRAMES) {
      expect(part("core_beam").armor).toBeLessThan(part(f.parts.core!).armor);
      expect(part("legs_beam").armor).toBeLessThanOrEqual(part(f.parts.legs!).armor);
    }
  });

  test("どの方針と難しさでも、殻が無くて止まる通しは無い", () => {
    for (const d of ["normal", "hard"] as const)
      for (const p of CAMPAIGN_POLICIES)
        for (let s = 0; s < 6; s++) {
          const r = autoplay(newCampaign(900 + s, d, 1), p, s);
          expect(r.end, `${d} ${p.name} ${s} ${r.reason}`).not.toBe("stuck");
          expect(r.reason ?? "").not.toContain("一機も無い");
        }
  }, 60000);

  test("甲板に着くたびに、一つ前の場所の記録も残る", () => {
    const kv = memKV();
    const c = newCampaign(3, "normal", 1);
    c.stage = { t: "hub" } as Campaign["stage"];
    const first = c.node;
    keepCamp(kv, c);
    c.day = 9;
    keepCamp(kv, c);
    expect(readSave(kv, "camp")!.campaign.day).not.toBe(9);
    c.node = "marsh";
    keepCamp(kv, c);
    expect(readSave(kv, "camp")!.campaign.node).toBe("marsh");
    expect(readSave(kv, "camp0")!.campaign.node).toBe(first);
    const other = newCampaign(4, "normal", 1);
    other.stage = { t: "hub" } as Campaign["stage"];
    keepCamp(kv, other);
    expect(readSave(kv, "camp0")).toBeNull();
  });
});

describe("選べない選択肢は、本来の費用と理由を出す", () => {
  const poor = () => {
    const c = newCampaign(1, "normal", 1);
    c.res.scrap = 1;
    c.res.provisions = 1;
    return c;
  };
  const places = [...Object.keys(SCENES), ...EVENTS.map((e) => e.id)];

  test("費用は手持ちの量で切られず、理由は空にならない", () => {
    let closed = 0;
    for (const id of places) {
      const ops = sceneOps(id);
      ops.forEach((op, pc) => {
        if (op.op !== "choice") return;
        const c = poor();
        c.stage = { t: "scene", id, pc } as Campaign["stage"];
        const shown = advance(c);
        if (shown.kind !== "choice") return;
        shown.options.forEach((o, i) => {
          if (o.enabled) return;
          closed++;
          expect(o.why, `${id}@${pc} ${o.label}`).not.toBe("");
          const cond = op.options[i]!.if!;
          for (const x of "all" in cond ? cond.all : [cond]) {
            if ("scrap" in x) expect(o.fx.join(" "), `${id}@${pc} ${o.label}`).toContain(`資材−${x.scrap}`);
            if ("provisions" in x) expect(o.fx.join(" "), `${id}@${pc} ${o.label}`).toContain(`糧−${x.provisions}`);
          }
        });
      });
    }
    expect(closed).toBeGreaterThan(5);
  });

  test("湧き水で休む結果は、得る量と食べる量に分けて出る", () => {
    const c = newCampaign(1, "normal", 1);
    const pc = sceneOps("spring").findIndex((o) => o.op === "choice");
    c.stage = { t: "scene", id: "spring", pc } as Campaign["stage"];
    const shown = advance(c);
    if (shown.kind !== "choice") throw new Error("no choice");
    expect(shown.options.flatMap((o) => o.fx).join(" ")).toMatch(/糧.+（得る\d+、食べる\d+）/);
  });

  test("行路の札の戦いの有無は、場面の中身から決まる", () => {
    const kinds = Object.keys(SCENES).map((id) => sceneFight(id));
    expect(new Set(kinds)).toEqual(new Set(["must", "may", "none"]));
    expect(sceneFight("spring")).toBe("none");
  });
});

describe("敵は撃てるときに勝手に減らない", () => {
  test("荷を抱えた野盗も、狙った殻を撃てる間は逃げない", () => {
    const b = field("quarry");
    const r = b.units.find((u) => u.ai === "raider" && u.side === "enemy")!;
    const ally = b.units.find((u) => u.side === "ally" && !u.foot)!;
    b.units = [r, ally];
    b.pickups = [];
    r.cargo = [{ kind: "supply", what: "scrap", amount: 9 }];
    let spot: { x: number; y: number } | undefined;
    for (let y = 0; y < b.h && !spot; y++)
      for (let x = 0; x < b.w - 3; x++)
        if ([0, 1, 2].every((k) => b.terrain[y * b.w + x + k] === "plain")) {
          spot = { x, y };
          break;
        }
    Object.assign(r, { ...spot, ap: 2, moved: false, aim: ally.id });
    Object.assign(ally, { x: spot!.x + 2, y: spot!.y });
    b.phase = "enemy";
    planEnemy(b, r);
    expect(r.state).toBe("active");
    expect(b.log.some((l) => l.text.includes(r.name) && l.text.includes(ally.name))).toBe(true);
    expect(cheb(r.x, r.y, ally.x, ally.y)).toBeLessThanOrEqual(5);
  });

  test("頭は、潮が迫らない限り持ち場から離れない", () => {
    const at = Object.values(MISSIONS).filter((m) => m.enemies.some((e) => e.type === "raider_chief"));
    expect(at.length).toBeGreaterThan(0);
    for (const m of at) {
      const b = field(m.id);
      const chief = b.units.find((u) => u.ai === "chief")!;
      for (let t = 0; t < 6 && b.phase !== "ended" && chief.state === "active"; t++) {
        const dry = chief.x < tideForecast(b, 2)[chief.y]!;
        apply(b, { t: "endTurn" });
        if (dry && chief.state === "active") expect(cheb(chief.x, chief.y, chief.home!.x, chief.home!.y)).toBeLessThanOrEqual(CHIEF_ROAM);
      }
    }
  });
});

describe("峠の門を崩す道にも代償がある", () => {
  test("門を撃つと、白蛇は早めに角を鳴らし、次の番に角が撃てる", () => {
    const b = field("pass");
    const boss = b.units.find((u) => u.ai === "boss")!;
    b.turn = b.tide.lastCall + 2;
    expect(nextRing(b, boss)).toBeGreaterThan(b.turn);
    b.gateHit = b.turn;
    expect(nextRing(b, boss)).toBe(b.turn);
  });

  test("角を残して越えると、母脚の最後尾の人が呑まれる", () => {
    const run = (broken: boolean) => {
      const c = newCampaign(5, "normal", 1);
      const b = startBattle(
        c,
        "pass",
        deployable(c).map((d) => d.frame.id),
      );
      c.stage = { t: "battle", mission: "pass", after: { t: "hub" }, battle: b } as unknown as Campaign["stage"];
      for (const u of b.units) if (u.side === "ally") u.state = "out";
      if (broken) b.units.find((u) => u.ai === "boss")!.parts.back!.hp = 0;
      b.phase = "ended";
      b.result = "escaped" as typeof b.result;
      const before = c.res.people;
      finishBattle(c, b);
      return before - c.res.people;
    };
    expect(run(false) - run(true)).toBe(5);
  });
});

test("乗り手が全員負傷していても、動く殻があれば出撃前に梁の殻を組み続けない", () => {
  const c = newCampaign(1, "normal", 1);
  for (const p of Object.values(c.pilots)) p.injury = 2;
  c.stage = { t: "deploy", mission: "marsh", after: null } as Stage;
  expect(canCobble(c)).toBe(false);
  expect(muster(c)).toBe(true);
  expect(deployable(c).length).toBe(1);
});
