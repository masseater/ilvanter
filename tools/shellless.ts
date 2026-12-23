import { writeFileSync } from "node:fs";
import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { setRecordEvents } from "../src/core/battle.ts";
import { jettison, newCampaign, type Campaign } from "../src/core/campaign.ts";
import type { Difficulty } from "../src/core/types.ts";
import { pool } from "./pool.ts";

setRecordEvents(false);
const N = Number(process.argv[2] ?? 200);
const ALL: [Difficulty, string][] = [
  ["easy", "緩い"],
  ["normal", "普通"],
  ["hard", "厳しい"],
];
const LEVELS = ALL.filter(([d]) => !process.argv[4] || d === process.argv[4]);
type Job = { d: number; p: number; from: number; to: number; scuttle: boolean };
const STEP = 25;
const jobs: Job[] = LEVELS.flatMap((_, d) =>
  CAMPAIGN_POLICIES.flatMap((_p, p) =>
    Array.from({ length: Math.ceil(N / STEP) }, (_x, k) =>
      [false, true].map((scuttle) => ({ d, p, from: k * STEP, to: Math.min(N, (k + 1) * STEP), scuttle })),
    ).flat(),
  ),
);

function throwAway(c: Campaign) {
  if (c.stage.t !== "hub" || c.flags.scuttled || c.stats.battles < 3) return;
  c.flags.scuttled = true;
  for (const f of c.frames) f.slots = {};
  for (const p of [...c.parts]) jettison(c, { uid: p.uid });
}
const zero = () => ({ n: 0, win: 0, shellless: 0, none: 0, tide: 0, leader: 0, thin: 0, cobbled: 0, thinWin: 0 });
const rows = await pool(import.meta.url, jobs, (j) => {
  const r = zero();
  for (let s = j.from; s < j.to; s++) {
    const c = newCampaign(5000 + s, LEVELS[j.d]![0], 1);
    const field = new Map<number, number>();
    const a = autoplay(c, CAMPAIGN_POLICIES[j.p]!, s, 4000, (cc) => {
      if (j.scuttle) throwAway(cc);
      if (cc.stage.t === "battle") field.set(cc.stats.battles, cc.stage.battle.units.filter((u) => u.side === "ally" && !u.foot).length);
    });
    const win = a.end === "demoEnd" && !a.flags.pass_failed;
    r.n++;
    if (win) r.win++;
    else if (a.end === "demoEnd") r.shellless++;
    else if (a.reason?.includes("一機も無い")) r.none++;
    else if (a.reason?.includes("追いついた")) r.tide++;
    else r.leader++;
    const solo = [...field.values()].filter((n) => n <= 1).length;
    if (solo >= 3) {
      r.thin++;
      if (win) r.thinWin++;
    }
    if (Number(c.flags.cobbled ?? 0) > 0) r.cobbled++;
  }
  return r;
});
const pc = (a: number, n: number) => `${Math.round((a / Math.max(1, n)) * 100)}%`;
const lines = [
  "| 難しさ | 方針 | 勝ち | 殻を失って越えた | 殻が無くて終わった | 潮 | 先導 | 1機だけの出撃が3回以上 | そのうち勝ち | 母脚の梁で組んだ | わざと殻を捨てたときの勝ち |",
  "|---|---|---|---|---|---|---|---|---|---|---|",
];
LEVELS.forEach(([, name], d) => {
  const all = zero();
  let dumped = 0;
  CAMPAIGN_POLICIES.forEach((p, pi) => {
    const t = zero();
    jobs.forEach((j, i) => {
      if (j.d === d && j.p === pi && !j.scuttle) for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += rows[i]![k];
    });
    for (const k of Object.keys(t) as (keyof typeof t)[]) all[k] += t[k];
    const sc = jobs.reduce((a, j, i) => a + (j.d === d && j.p === pi && j.scuttle ? rows[i]!.win : 0), 0);
    dumped += sc;
    lines.push(
      `| ${name} | ${p.name} | ${pc(t.win, t.n)} | ${pc(t.shellless, t.n)} | ${t.none} | ${t.tide} | ${t.leader} | ${pc(t.thin, t.n)} | ${pc(t.thinWin, t.thin)} | ${pc(t.cobbled, t.n)} | ${pc(sc, t.n)} |`,
    );
  });
  lines.push(
    `| ${name} | 計${all.n}回 | ${pc(all.win, all.n)} | ${pc(all.shellless, all.n)} | ${all.none} | ${all.tide} | ${all.leader} | ${pc(all.thin, all.n)} | ${pc(all.thinWin, all.thin)} | ${pc(all.cobbled, all.n)} | ${pc(dumped, all.n)} |`,
  );
});
console.log(lines.join("\n"));
const head = `# 殻が尽きた渡りの立て直し

自動方針${CAMPAIGN_POLICIES.length}つを難しさごとに各${N}回、全体の通しで走らせた。\`node tools/shellless.ts ${N} docs/evidence/shellless.md\` で同じ表が出る。

「殻が無くて終わった」は、出撃の画面で出せる殻が一機も無く渡りが終わった回数。「母脚の梁で組んだ」は、足りない殻を母脚の梁で組んだ通しの割合。「わざと殻を捨てたとき」は、三つ目の戦いの後の甲板で殻と部位をすべて捨て、梁の殻に替えた通しの勝ちで、これが元の勝ちより低ければ、殻を捨てて得をする抜け道は無い。

`;
if (process.argv[3] && process.argv[3] !== "-") writeFileSync(process.argv[3], head + lines.join("\n") + "\n");
