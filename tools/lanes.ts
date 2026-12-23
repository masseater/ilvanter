import { writeFileSync } from "node:fs";
import { ALLY_POLICIES, type AllyPolicy } from "../src/core/ai.ts";
import { CAMPAIGN_POLICIES, autoplay, type CampaignPolicy } from "../src/core/autoplay.ts";
import { deployable, echoOf, newCampaign, type Echo } from "../src/core/campaign.ts";
import { setRecordEvents } from "../src/core/battle.ts";
import type { Difficulty } from "../src/core/types.ts";
import { pool } from "./pool.ts";

setRecordEvents(false);
const N = Number(process.argv[2] ?? 200);
const LEVELS: [Difficulty, string][] = [
  ["easy", "緩い"],
  ["normal", "普通"],
  ["hard", "厳しい"],
];
const LANES: [CampaignPolicy["lane"], string][] = [
  ["north", "北"],
  ["south", "南"],
];
const NAME: Record<AllyPolicy, string> = {
  assault: "突撃",
  dismantle: "解体",
  cautious: "慎重",
  greedy: "強欲",
  tactician: "読み",
  evasive: "避け",
  horn: "角狙い",
};
const base = CAMPAIGN_POLICIES.find((p) => p.name === "読み")!;
const only = process.argv[3] ?? "";
const STEP = 25;
type Job = { d: Difficulty; cycle: number; lane: CampaignPolicy["lane"]; a: AllyPolicy; from: number };
const jobs: Job[] = LEVELS.filter(([d]) => !only || only.includes(d)).flatMap(([d]) =>
  [1, 2].flatMap((cycle) =>
    LANES.flatMap(([lane]) =>
      ALLY_POLICIES.flatMap((a) => Array.from({ length: Math.ceil(N / STEP) }, (_, k) => ({ d, cycle, lane, a, from: k * STEP }))),
    ),
  ),
);
const zero = () => ({ n: 0, win: 0, shellless: 0, tide: 0, people: 0, reached: 0, day: 0, shells: 0 });
const rows = await pool(import.meta.url, jobs, (j) => {
  const r = zero();
  const p: CampaignPolicy = { ...base, battle: j.a, lane: j.lane };
  for (let s = j.from; s < Math.min(N, j.from + STEP); s++) {
    let echo: Echo | null = null;
    if (j.cycle === 2) {
      const first = newCampaign(3000 + s, j.d, 1);
      autoplay(first, p, s);
      echo = echoOf(first);
    }
    const c = newCampaign(3000 + s, j.d, j.cycle, echo);
    let seen = false;
    const e = autoplay(c, p, s, 4000, (cc) => {
      if (seen || cc.stage.t !== "deploy" || cc.stage.mission !== "pass") return;
      seen = true;
      r.reached++;
      r.day += cc.day;
      r.shells += deployable(cc).length;
    });
    r.n++;
    r.people += e.people;
    if (e.end === "demoEnd") r[e.flags.pass_failed ? "shellless" : "win"]++;
    else if (e.reason?.includes("追いついた")) r.tide++;
  }
  return r;
});
const cell = (d: Difficulty, cycle: number, lane: string, a: AllyPolicy) => {
  const t = zero();
  jobs.forEach((j, i) => {
    if (j.d === d && j.cycle === cycle && j.lane === lane && j.a === a)
      for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += rows[i]![k];
  });
  return t;
};
const pc = (a: number, n: number) => Math.round((a / Math.max(1, n)) * 100);
const lines = [`| 難しさと周 | ${ALLY_POLICIES.map((a) => NAME[a]).join(" | ")} |`, `|---|${ALLY_POLICIES.map(() => "---").join("|")}|`];
const detail = [
  "| 難しさと周 | 道 | 戦い方 | 勝ち | 殻を失って越えた | 潮 | 残った人 | 峠に着いた日 | 峠に出せる殻 |",
  "|---|---|---|---|---|---|---|---|---|",
];
const top: string[] = [];
const floor = new Map<string, number>();
for (const [d, name] of LEVELS.filter(([d]) => !only || only.includes(d)))
  for (const cycle of [1, 2]) {
    const all = LANES.flatMap(([lane, ln]) => ALLY_POLICIES.map((a) => ({ lane, ln, a, t: cell(d, cycle, lane, a) })));
    const head = `${name} ${cycle}周目`;
    lines.push(
      `| ${head} | ${ALLY_POLICIES.map((a) =>
        LANES.map(([lane]) => all.find((x) => x.a === a && x.lane === lane)!.t)
          .map((t) => pc(t.win, t.n))
          .join(" / "),
      ).join(" | ")} |`,
    );
    const best = [...all].sort((a, b) => b.t.win - a.t.win).slice(0, 3);
    top.push(`| ${head} | ${best.map((x) => `${x.ln}＋${NAME[x.a]} ${pc(x.t.win, x.t.n)}%`).join(" | ")} |`);
    for (const x of all) {
      const key = `${x.ln}＋${NAME[x.a]}`;
      floor.set(key, Math.min(floor.get(key) ?? 100, pc(x.t.win, x.t.n)));
      detail.push(
        `| ${head} | ${x.ln} | ${NAME[x.a]} | ${pc(x.t.win, x.t.n)}% | ${pc(x.t.shellless, x.t.n)}% | ${pc(x.t.tide, x.t.n)}% | ${(x.t.people / x.t.n).toFixed(1)} | ${(x.t.day / Math.max(1, x.t.reached)).toFixed(1)} | ${(x.t.shells / Math.max(1, x.t.reached)).toFixed(2)} |`,
      );
    }
  }
const worst = [...floor].sort((a, b) => b[1] - a[1]).slice(0, 4);
const out = `# 道と戦い方の組み合わせ

旅の途中の選択を「読み」の方針にそろえ、戦い方と道だけを変えて、難しさと周ごとに各${N}回、渡りを始めから終わりまで走らせた。\`node tools/lanes.ts ${N}\` で同じ表が出る。北は分かれ道で必ず地図の上側、南は必ず下側を選ぶ。2周目は、同じ組み合わせの1周目の記録を引き継ぐ。勝ちは、殻を連れて塩の峠を越えて森の縁に着くこと。

## 勝ちの割合（北 / 南、%）

${lines.join("\n")}

## 条件ごとの上位3つ

| 難しさと周 | 1位 | 2位 | 3位 |
|---|---|---|---|
${top.join("\n")}

## 一番悪い条件での勝ち

どの難しさでも、どの周でも勝てる組み合わせがあれば、この数が高くなる。上から${worst.map(([k, v]) => `${k} ${v}%`).join("、")}。

## 内訳

${detail.join("\n")}
`;
if (process.argv[4] !== "-") writeFileSync("docs/evidence/lanes.md", out);
console.log(out);
