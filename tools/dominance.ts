import { writeFileSync } from "node:fs";
import { runAllyTurn, planEnemy, ALLY_POLICIES, type AllyPolicy } from "../src/core/ai.ts";
import { createBattle, setEnemyPlanner, setMissionLookup, setRecordEvents, type AllyInput } from "../src/core/battle.ts";
import { part } from "../src/data/parts.ts";
import { MISSIONS, mission } from "../src/data/missions.ts";
import { PILOTS, START_FRAMES } from "../src/data/roster.ts";
import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { newCampaign, pursuers, PURSUIT_TIDE, PURSUIT_FOOD } from "../src/core/campaign.ts";
import type { Pilot, Slot } from "../src/core/types.ts";

setEnemyPlanner(planEnemy);
setMissionLookup(mission);
setRecordEvents(false);

const NAME: Record<AllyPolicy, string> = { assault: "突撃", dismantle: "解体", cautious: "慎重", greedy: "強欲", tactician: "読み" };
const extra = [
  { id: "f3", name: "クグイ", parts: { core: "core_old", legs: "legs_raider", armR: "arm_rifle", armL: "arm_hook" } },
  { id: "f4", name: "ヒバリ", parts: { core: "core_std", legs: "legs_light", armR: "arm_scatter", armL: "arm_blade", back: "back_boost" } },
];
const frames = [...START_FRAMES, ...extra];
const pilotIds = ["sendo", "haru", "mio", "tou"];
const allies = (n: number): AllyInput[] =>
  frames.slice(0, n).map((f, i) => ({
    id: `a${i}`,
    name: f.name,
    pilotId: pilotIds[i]!,
    frameId: f.id,
    parts: Object.fromEntries(Object.entries(f.parts).map(([s, d]) => [s, { def: d, hp: part(d!).armor }])) as Partial<
      Record<Slot, { def: string; hp: number }>
    >,
  }));
const pilots: Record<string, Pilot> = structuredClone(PILOTS);
const N = Number(process.argv[2] ?? 200);
const C = Number(process.argv[3] ?? 200);

const lines: string[] = [];
lines.push(`# 単一の必勝戦法がないことの集計`, "");
lines.push(
  `戦闘ごとに5つの自動方針を各${N}回、全体の通しを各${C}回走らせた。種は固定で、\`node tools/dominance.ts ${N} ${C}\` で同じ表が出る。`,
  "",
);
lines.push(
  `戦闘の価値は「持ち帰った荷 − 2 × 失った機体 − 4 × 帰還できなかった割合 − 0.5 × 戦場に残した敵」で測る。荷は人、部品、物資を含む。残した白化獣は1体につき潮を${PURSUIT_TIDE}日、残した野盗は1人につき糧を${PURSUIT_FOOD}奪う。`,
  "",
);
lines.push(`| 戦場 | ${ALLY_POLICIES.map((p) => NAME[p]).join(" | ")} | 最善 |`, `|---|${ALLY_POLICIES.map(() => "---").join("|")}|---|`);
const best: Record<string, number> = {};
const worst: Record<string, number> = {};
for (const m of Object.values(MISSIONS)) {
  const vals: number[] = [];
  const cells: string[] = [];
  for (const p of ALLY_POLICIES) {
    let esc = 0,
      lost = 0,
      loot = 0,
      left = 0;
    for (let s = 0; s < N; s++) {
      const b = createBattle(m, allies(m.allyStart.length), pilots, 100 + s, "normal");
      let g = 0;
      while (b.phase !== "ended" && g++ < 60) runAllyTurn(b, p);
      if (b.result === "escaped") esc++;
      lost += b.units.filter((u) => u.side === "ally" && (u.state === "down" || u.state === "stone")).length;
      loot += b.units.filter((u) => u.side === "ally" && u.state === "out").reduce((a, u) => a + u.cargo.length, 0);
      const pu = pursuers(b);
      left += pu.beasts + pu.raiders;
    }
    const v = loot / N - (2 * lost) / N - 4 * (1 - esc / N) - (0.5 * left) / N;
    vals.push(v);
    cells.push(
      `${v.toFixed(2)}（帰還${((esc / N) * 100).toFixed(0)}% 荷${(loot / N).toFixed(1)} 損${(lost / N).toFixed(2)} 残${(left / N).toFixed(1)}）`,
    );
  }
  const bi = vals.indexOf(Math.max(...vals));
  const wi = vals.indexOf(Math.min(...vals));
  best[ALLY_POLICIES[bi]!] = (best[ALLY_POLICIES[bi]!] ?? 0) + 1;
  worst[ALLY_POLICIES[wi]!] = (worst[ALLY_POLICIES[wi]!] ?? 0) + 1;
  lines.push(`| ${m.name} | ${cells.join(" | ")} | ${NAME[ALLY_POLICIES[bi]!]} |`);
}
lines.push(
  "",
  `最善になった回数: ${ALLY_POLICIES.map((p) => `${NAME[p]} ${best[p] ?? 0}`).join("、")}。最悪になった回数: ${ALLY_POLICIES.map((p) => `${NAME[p]} ${worst[p] ?? 0}`).join("、")}。`,
  "",
);

lines.push(`## 通しの結果（${C}回ずつ）`, "");
lines.push(
  "勝ちは「殻を連れて塩の峠を越え、森の縁に着く」こと。峠で殻を一機も連れ帰れなかった通しは、終幕に着いても「殻を失った渡り」という別の結末になるので負けに数える。",
  "",
);
lines.push(
  `| 方針 | 勝ち | 殻を失って越えた | 潮などで途中で終わった | 平均日数 | 守った人 | 失った乗り手 | 主な敗因 |`,
  `|---|---|---|---|---|---|---|---|`,
);
for (const p of CAMPAIGN_POLICIES) {
  let ends = 0,
    shellless = 0,
    days = 0,
    people = 0,
    lost = 0;
  const why: Record<string, number> = {};
  for (let s = 0; s < C; s++) {
    const r = autoplay(newCampaign(5000 + s, "normal", 1), p, s);
    if (r.end === "demoEnd" && !r.flags.pass_failed) ends++;
    else if (r.end === "demoEnd") {
      shellless++;
      why["峠で殻を全て失った"] = (why["峠で殻を全て失った"] ?? 0) + 1;
    } else {
      const k = `${(r.reason ?? r.end).slice(0, 14)}（${r.path[r.path.length - 1]}）`;
      why[k] = (why[k] ?? 0) + 1;
    }
    days += r.days;
    people += r.people;
    lost += r.lostPilots.length;
  }
  const top =
    Object.entries(why)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([k, v]) => `${k} ${v}`)
      .join("、") || "—";
  lines.push(
    `| ${p.name} | ${((ends / C) * 100).toFixed(0)}% | ${((shellless / C) * 100).toFixed(0)}% | ${(((C - ends - shellless) / C) * 100).toFixed(0)}% | ${(days / C).toFixed(1)} | ${(people / C).toFixed(1)} | ${(lost / C).toFixed(2)} | ${top} |`,
  );
}
const out = lines.join("\n") + "\n";
writeFileSync("docs/evidence/dominance.md", out);
console.log(out);
