import { writeFileSync } from "node:fs";
import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { newCampaign } from "../src/core/campaign.ts";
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
const jobs = LEVELS.flatMap(([d]) => CAMPAIGN_POLICIES.map((_, p) => ({ d, p })));
const done = await pool(import.meta.url, jobs, ({ d, p }) => {
  const t = { win: 0, shellless: 0, days: 0, why: {} as Record<string, number> };
  for (let s = 0; s < N; s++) {
    const r = autoplay(newCampaign(5000 + s, d, 1), CAMPAIGN_POLICIES[p]!, s);
    if (r.end === "demoEnd" && !r.flags.pass_failed) t.win++;
    else if (r.end === "demoEnd") t.shellless++;
    else {
      const k = (r.reason ?? r.end).replace(/。.*/, "");
      t.why[k] = (t.why[k] ?? 0) + 1;
    }
    t.days += r.days;
  }
  return t;
});
const lines = [
  "# 難しさごとの通し",
  "",
  `難しさ3つ × 自動方針${CAMPAIGN_POLICIES.length}つを各${N}回、全体の通しで走らせた。種は dominance.ts の通しと同じ（5000＋回数）。\`node tools/difficulty.ts ${N}\` で同じ表が出る。勝ちの数え方は[単一の必勝戦法がないことの集計](dominance.md)と同じ。`,
  "",
  `| 難しさ | ${CAMPAIGN_POLICIES.map((p) => p.name).join(" | ")} |`,
  `|---|${CAMPAIGN_POLICIES.map(() => "---").join("|")}|`,
];
const detail: string[] = [];
for (const [d, name] of LEVELS) {
  const cells: string[] = [];
  for (const [pi, p] of CAMPAIGN_POLICIES.entries()) {
    const { win, shellless, days, why } = done[jobs.findIndex((j) => j.d === d && j.p === pi)]!;
    cells.push(`${((win / N) * 100).toFixed(0)}%（殻を失って越えた${((shellless / N) * 100).toFixed(0)}%）`);
    const top = Object.entries(why)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([k, v]) => `${k} ${v}`)
      .join("、");
    detail.push(`| ${name} | ${p.name} | ${(days / N).toFixed(1)} | ${top || "—"} |`);
  }
  lines.push(`| ${name} | ${cells.join(" | ")} |`);
}
lines.push("", "| 難しさ | 方針 | 平均日数 | 途中で終わった主な理由 |", "|---|---|---|---|", ...detail);
const out = lines.join("\n") + "\n";
writeFileSync("docs/evidence/difficulty.md", out);
console.log(out);
