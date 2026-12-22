import { runAllyTurn, planEnemy, chooseLoot, ALLY_POLICIES } from "../src/core/ai.ts";
import { createBattle, setEnemyPlanner, setLootPicker, type AllyInput } from "../src/core/battle.ts";
import { part } from "../src/data/parts.ts";
import { MISSIONS } from "../src/data/missions.ts";
import { PILOTS, START_FRAMES } from "../src/data/roster.ts";
import type { Pilot, Slot } from "../src/core/types.ts";

setEnemyPlanner(planEnemy);
setLootPicker(chooseLoot);

const extra = [
  { id: "f3", name: "クグイ", parts: { core: "core_old", legs: "legs_raider", armR: "arm_rifle", armL: "arm_hook" } },
  { id: "f4", name: "ヒバリ", parts: { core: "core_std", legs: "legs_light", armR: "arm_scatter", armL: "arm_blade", back: "back_boost" } },
];
const frames = [...START_FRAMES, ...extra];
const pilotIds = ["sendo", "haru", "mio", "tou"];
function allies(n: number): AllyInput[] {
  return frames.slice(0, n).map((f, i) => ({
    id: `a${i}`,
    name: f.name,
    pilotId: pilotIds[i]!,
    frameId: f.id,
    parts: Object.fromEntries(Object.entries(f.parts).map(([s, d]) => [s, { def: d, hp: part(d!).armor }])) as Partial<
      Record<Slot, { def: string; hp: number }>
    >,
  }));
}
const pilots: Record<string, Pilot> = structuredClone(PILOTS);
const N = Number(process.argv[2] ?? 60);
const only = process.argv[3]?.split(",");
for (const m of Object.values(MISSIONS).filter((x) => !only || only.includes(x.id))) {
  const row: string[] = [];
  for (const p of ALLY_POLICIES) {
    let esc = 0,
      lost = 0,
      loot = 0,
      turns = 0,
      acts = 0;
    for (let s = 0; s < N; s++) {
      const b = createBattle(m, allies(m.allyStart.length), pilots, 100 + s, "normal");
      let g = 0;
      while (b.phase !== "ended" && g++ < 60) runAllyTurn(b, p);
      const out = b.units.filter((u) => u.side === "ally" && u.state === "out");
      if (b.result === "escaped") esc++;
      lost += b.units.filter((u) => u.side === "ally" && (u.state === "down" || u.state === "stone")).length;
      loot += out.reduce((a, u) => a + u.cargo.length, 0);
      turns += b.turn;
      acts += b.stats.actions;
      if (g >= 60) console.log("STUCK", m.id, p, s);
    }
    row.push(
      `${p}: 帰還${((esc / N) * 100).toFixed(0)}% 損失${(lost / N).toFixed(2)} 荷${(loot / N).toFixed(1)} T${(turns / N).toFixed(1)} 操作${(acts / N).toFixed(0)}`,
    );
  }
  console.log(`\n${m.id}\n  ${row.join("\n  ")}`);
}
