import { runAllyTurn, planEnemy, chooseLoot, type AllyPolicy } from "../src/core/ai.ts";
import { createBattle, setEnemyPlanner, setLootPicker } from "../src/core/battle.ts";
import { part } from "../src/data/parts.ts";
import { mission } from "../src/data/missions.ts";
import { PILOTS, START_FRAMES } from "../src/data/roster.ts";
setEnemyPlanner(planEnemy);
setLootPicker(chooseLoot);
const [mid = "outpost", pol = "dismantle", seed = "100"] = process.argv.slice(2);
const extra0 = [
  { id: "f3", name: "クグイ", parts: { core: "core_old", legs: "legs_raider", armR: "arm_rifle", armL: "arm_hook" } },
  { id: "f4", name: "ヒバリ", parts: { core: "core_std", legs: "legs_light", armR: "arm_scatter", armL: "arm_blade", back: "back_boost" } },
];
const frames = [...START_FRAMES, ...extra0];
const ids = ["sendo", "haru", "mio", "tou"];
const m = mission(mid);
const b = createBattle(
  m,
  frames.slice(0, m.allyStart.length).map((f, i) => ({
    id: `a${i}`,
    name: f.name,
    pilotId: ids[i]!,
    frameId: f.id,
    parts: Object.fromEntries(Object.entries(f.parts).map(([s, d]) => [s, { def: d!, hp: part(d!).armor }])),
  })),
  structuredClone(PILOTS),
  Number(seed),
  "normal",
);
let g = 0;
while (b.phase !== "ended" && g++ < 40) {
  runAllyTurn(b, pol as AllyPolicy);
  console.log(
    `-- T${b.turn} front ${b.tide.front.join(",")} | ` +
      b.units.map((u) => `${u.name}@${u.x},${u.y}:${u.state}:${u.parts.core?.hp}`).join(" "),
  );
}
for (const l of b.log) console.log(l.turn, l.text);
console.log(b.result);
