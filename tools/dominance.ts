import { writeFileSync } from "node:fs";
import { runAllyTurn, planEnemy, ALLY_POLICIES, type AllyPolicy } from "../src/core/ai.ts";
import { createBattle, setEnemyPlanner, setMissionLookup, setRecordEvents, type AllyInput } from "../src/core/battle.ts";
import { part } from "../src/data/parts.ts";
import { MISSIONS, mission } from "../src/data/missions.ts";
import { PILOTS, START_FRAMES } from "../src/data/roster.ts";
import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { echoOf, newCampaign, pursuers, PURSUIT_TIDE, PURSUIT_FOOD, type Echo } from "../src/core/campaign.ts";
import type { Pilot, Slot } from "../src/core/types.ts";

setEnemyPlanner(planEnemy);
setMissionLookup(mission);
setRecordEvents(false);

const NAME: Record<AllyPolicy, string> = {
  assault: "突撃",
  dismantle: "解体",
  cautious: "慎重",
  greedy: "強欲",
  tactician: "読み",
  evasive: "避け",
};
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
const S = Number(process.argv[4] ?? 100);

const lines: string[] = [];
lines.push(`# 単一の必勝戦法がないことの集計`, "");
lines.push(
  `戦闘ごとに${ALLY_POLICIES.length}つの自動方針を各${N}回、全体の通しを各${C}回、戦場ごとの差し替えを各${S}回走らせた。種は固定で、\`node tools/dominance.ts ${N} ${C} ${S}\` で同じ表が出る。`,
  "",
  "避けは、読みと同じ判断に「狙われた殻は、狙った敵の届く範囲の外か離脱の升へ逃げ、離脱の升にいれば離脱する」を足した方針で、敵の狙いの予告を最大限に使う。6回目の評価が指摘した抜け道（狙われた殻を離脱させると敵の番が丸ごと空になる）を突く方針として足した。",
  "",
);
lines.push("## 戦闘の中だけで見た価値", "");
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
  "この表は戦闘の中で持ち帰った荷の数しか見ない。拾える物を全部拾う強欲が多くの戦場で上に来るが、積んだ荷は戦場の潮を引き寄せ、重さは次の戦場と旅の糧に響く。その先まで含めた良し悪しは次の表で測る。",
  "",
);

lines.push("## 敵の番が空になる割合", "");
lines.push(
  `敵が一発も撃たずに終わった敵の番の割合。白化獣だけの番も数える。17戦場×各${N}回。`,
  "",
  `| 方針 | ${ALLY_POLICIES.map((p) => NAME[p]).join(" | ")} |`,
  `|---|${ALLY_POLICIES.map(() => "---").join("|")}|`,
);
{
  const all: string[] = [];
  const first: string[] = [];
  for (const p of ALLY_POLICIES) {
    let q = 0,
      t = 0,
      f = 0,
      n = 0;
    for (const m of Object.values(MISSIONS))
      for (let s = 0; s < N; s++) {
        const b = createBattle(m, allies(m.allyStart.length), pilots, 100 + s, "normal");
        runAllyTurn(b, p);
        if (b.phase !== "ended") {
          n++;
          if ((b.stats.quietTurns ?? 0) > 0) f++;
        }
        let g = 0;
        while (b.phase !== "ended" && g++ < 60) runAllyTurn(b, p);
        q += b.stats.quietTurns ?? 0;
        t += b.stats.enemyTurns ?? 0;
      }
    all.push(`${Math.round((q / t) * 100)}%`);
    first.push(`${Math.round((f / n) * 100)}%`);
  }
  lines.push(`| 全ての敵の番 | ${all.join(" | ")} |`, `| 最初の敵の番 | ${first.join(" | ")} |`, "");
}
lines.push(
  "PR 7 時点の main（5eaa5f7）に避けの方針と同じ数え方だけを足して60回ずつ測ると、避けは全ての敵の番の46%、最初の敵の番の65%が空だった（他の方針は27〜32%、12〜31%）。狙いを失った敵が次の殻へ狙いを移して撃つようにし、白化獣が二度駆けて噛むようにした後は、上の表のとおり避けでも敵の番の大半で撃たれる。",
  "",
);

lines.push("## 戦場ごとの最善を通しの結果で測る", "");
lines.push(
  `通しの方針を一つ決め、その戦場の戦闘だけを各方針に差し替えて最後まで走らせ、勝ちの割合を比べる。差し替える前の戦闘は同じ種で同じ展開になるので、違いはその戦場の戦い方だけから来る。土台の方針は、${S}回の通しでその戦場に最も多く着いたものを選ぶ（南の旧道は2周目にしか出ないので、そこに着く数が多い2周目も土台の候補に入れる）。勝ちの割合が同じなら守った人の数で比べる。`,
  "",
  `| 戦場 | 土台 | 着いた回数 | ${ALLY_POLICIES.map((p) => NAME[p]).join(" | ")} | 最善 |`,
  `|---|---|---|${ALLY_POLICIES.map(() => "---").join("|")}|---|`,
);
{
  type Base = { p: (typeof CAMPAIGN_POLICIES)[number]; cycle: number; reached: Map<string, number[]>; echo: (Echo | null)[] };
  const bases: Base[] = [];
  for (const p of CAMPAIGN_POLICIES)
    for (const cycle of [1, 2]) {
      const base: Base = { p, cycle, reached: new Map(), echo: [] };
      for (let s = 0; s < S; s++) {
        let echo: Echo | null = null;
        if (cycle === 2) {
          const c1 = newCampaign(7000 + s, "normal", 1);
          autoplay(c1, p, s);
          echo = echoOf(c1);
        }
        base.echo.push(echo);
        const c = newCampaign(7000 + s, "normal", cycle, echo);
        autoplay(c, p, s, 4000, (cc) => {
          if (cc.stage.t !== "battle") return;
          const list = base.reached.get(cc.stage.mission) ?? [];
          if (list[list.length - 1] !== s) list.push(s);
          base.reached.set(cc.stage.mission, list);
        });
      }
      bases.push(base);
    }
  const cbest: Record<string, number> = {};
  for (const m of Object.values(MISSIONS)) {
    const top = [...bases].sort((a, b) => (b.reached.get(m.id)?.length ?? 0) - (a.reached.get(m.id)?.length ?? 0))[0]!;
    const seeds = top.reached.get(m.id) ?? [];
    if (seeds.length < 10) {
      lines.push(`| ${m.name} | — | ${seeds.length} | ${ALLY_POLICIES.map(() => "—").join(" | ")} | 着く通しが少なく測れない |`);
      continue;
    }
    const score: number[] = [];
    const cells: string[] = [];
    for (const a of ALLY_POLICIES) {
      let win = 0,
        people = 0;
      for (const s of seeds) {
        const c = newCampaign(7000 + s, "normal", top.cycle, top.echo[s]!);
        const r = autoplay(c, { ...top.p, battleBy: { [m.id]: a } }, s);
        if (r.end === "demoEnd" && !r.flags.pass_failed) win++;
        people += r.people;
      }
      score.push(win / seeds.length + people / seeds.length / 1000);
      cells.push(`${Math.round((win / seeds.length) * 100)}%（人${(people / seeds.length).toFixed(1)}）`);
    }
    const bi = score.indexOf(Math.max(...score));
    cbest[ALLY_POLICIES[bi]!] = (cbest[ALLY_POLICIES[bi]!] ?? 0) + 1;
    lines.push(
      `| ${m.name} | ${top.p.name}${top.cycle === 2 ? "（2周目）" : ""} | ${seeds.length} | ${cells.join(" | ")} | ${NAME[ALLY_POLICIES[bi]!]} |`,
    );
  }
  lines.push("", `最善になった回数: ${ALLY_POLICIES.map((p) => `${NAME[p]} ${cbest[p] ?? 0}`).join("、")}。`, "");
}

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
