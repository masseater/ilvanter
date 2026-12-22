import { runAllyTurn, planEnemy, chooseLoot, ALLY_POLICIES } from "../src/core/ai.ts";
import { createBattle, setEnemyPlanner, setLootPicker, setRecordEvents, type AllyInput } from "../src/core/battle.ts";
import { part } from "../src/data/parts.ts";
import { mission } from "../src/data/missions.ts";
import { PILOTS, START_FRAMES } from "../src/data/roster.ts";
import type { Slot } from "../src/core/types.ts";

setEnemyPlanner(planEnemy);
setLootPicker(chooseLoot);
setRecordEvents(false);
const extra = [
  { id: "f3", name: "クグイ", parts: { core: "core_old", legs: "legs_raider", armR: "arm_rifle", armL: "arm_hook" } },
  { id: "f4", name: "ヒバリ", parts: { core: "core_std", legs: "legs_light", armR: "arm_scatter", armL: "arm_blade", back: "back_boost" } },
];
const frames = [...START_FRAMES, ...extra];
const ids = ["sendo", "haru", "mio", "tou"];
const [mid = "pass", nStr = "100", shellsStr = "4"] = process.argv.slice(2);
const N = Number(nStr);
const shells = Number(shellsStr);
const m = mission(mid);
for (const p of ALLY_POLICIES) {
  const r = { esc: 0, out: 0, horn: 0, down: 0, turns: 0, lost: 0, frenzy: 0, loot: 0, enemyOut: 0 };
  for (let s = 0; s < N; s++) {
    const allies: AllyInput[] = frames.slice(0, Math.min(shells, m.allyStart.length)).map((f, i) => ({
      id: `a${i}`,
      name: f.name,
      pilotId: ids[i]!,
      frameId: f.id,
      parts: Object.fromEntries(Object.entries(f.parts).map(([sl, d]) => [sl, { def: d!, hp: part(d!).armor }])) as Partial<
        Record<Slot, { def: string; hp: number }>
      >,
    }));
    const b = createBattle(m, allies, structuredClone(PILOTS), 500 + s, "normal");
    let g = 0;
    while (b.phase !== "ended" && g++ < 60) runAllyTurn(b, p);
    const out = b.units.filter((u) => u.side === "ally" && !u.foot && u.state === "out");
    if (out.length) r.esc++;
    r.out += out.length;
    r.loot += out.reduce((a, u) => a + u.cargo.length, 0);
    r.lost += b.units.filter((u) => u.side === "ally" && !u.foot && u.state !== "out").length;
    const boss = b.units.find((u) => u.ai === "boss");
    if (boss && boss.parts.back && boss.parts.back.hp <= 0) r.horn++;
    if (boss?.state === "down") r.down++;
    if (boss?.frenzy) r.frenzy++;
    r.enemyOut += b.units.filter((u) => u.side === "enemy" && u.state === "out").length;
    r.turns += b.turn;
  }
  const pc = (x: number) => `${Math.round((x / N) * 100)}%`;
  console.log(
    `${p.padEnd(10)} 殻を連れて抜けた${pc(r.esc)} 抜けた殻${(r.out / N).toFixed(2)} 失った殻${(r.lost / N).toFixed(2)} 荷${(r.loot / N).toFixed(1)} 角${pc(r.horn)} 狂い${pc(r.frenzy)} 倒した${pc(r.down)} 逃げた敵${(r.enemyOut / N).toFixed(2)} 番${(r.turns / N).toFixed(1)}`,
  );
}
