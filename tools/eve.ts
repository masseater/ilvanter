import { writeFileSync } from "node:fs";
import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { newCampaign, type Campaign } from "../src/core/campaign.ts";
import { setRecordEvents } from "../src/core/battle.ts";
import { sceneChoose, sceneStep } from "../src/core/flow.ts";
import { sceneOps } from "../src/core/story.ts";
import type { Difficulty } from "../src/core/types.ts";
import { pool } from "./pool.ts";

setRecordEvents(false);
const N = Number(process.argv[2] ?? 200);
const STEP = 25;
const PC = sceneOps("eve").findIndex((o) => o.op === "choice");
const NONE = "灯を早く消す";
const LEVELS: [Difficulty, string][] = [
  ["easy", "緩い"],
  ["normal", "普通"],
  ["hard", "厳しい"],
];
type Pair = { option: string; n: number; win: number; none: number; better: number; worse: number };
const jobs = LEVELS.flatMap(([d]) =>
  CAMPAIGN_POLICIES.flatMap((p) => Array.from({ length: Math.ceil(N / STEP) }, (_, k) => ({ d, p: p.name, from: k * STEP }))),
);
const rows = await pool(import.meta.url, jobs, (j) => {
  const p = CAMPAIGN_POLICIES.find((x) => x.name === j.p)!;
  const out = new Map<string, Pair>();
  for (let s = j.from; s < Math.min(N, j.from + STEP); s++) {
    const c = newCampaign(60000 + s, j.d, 1);
    let at: Campaign | null = null;
    autoplay(c, p, s, 4000, (cc) => {
      if (!at && cc.stage.t === "scene" && cc.stage.id === "eve" && cc.stage.pc === PC) at = structuredClone(cc);
    });
    if (!at) continue;
    const shown = sceneStep(structuredClone(at));
    if (shown.kind !== "choice") continue;
    const won = new Map<string, boolean>();
    for (const o of shown.options.filter((x) => x.enabled)) {
      const k = structuredClone(at) as Campaign;
      sceneStep(k);
      sceneChoose(k, o.index);
      const e = autoplay(k, p, s);
      won.set(o.label.split("（")[0]!, e.end === "demoEnd" && !e.flags.pass_failed);
    }
    const none = won.get(NONE)!;
    for (const [option, w] of won) {
      if (option === NONE) continue;
      const r = out.get(option) ?? { option, n: 0, win: 0, none: 0, better: 0, worse: 0 };
      r.n++;
      r.win += Number(w);
      r.none += Number(none);
      r.better += Number(w && !none);
      r.worse += Number(!w && none);
      out.set(option, r);
    }
  }
  return [...out.values()];
});
const lines: string[] = [];
for (const [d, name] of [...LEVELS, ["", "合計"] as const]) {
  const sum = new Map<string, Pair>();
  jobs.forEach((j, i) => {
    if (d && j.d !== d) return;
    for (const r of rows[i]!) {
      const t = sum.get(r.option) ?? { option: r.option, n: 0, win: 0, none: 0, better: 0, worse: 0 };
      for (const k of ["n", "win", "none", "better", "worse"] as const) t[k] += r[k];
      sum.set(r.option, t);
    }
  });
  for (const r of [...sum.values()].sort((a, b) => (b.win - b.none) / b.n - (a.win - a.none) / a.n)) {
    const diff = ((r.win - r.none) / r.n) * 100;
    const se = (Math.sqrt(r.better + r.worse - (r.better - r.worse) ** 2 / r.n) / r.n) * 100;
    lines.push(
      `| ${name} | ${r.option} | ${r.n} | ${Math.round((r.none / r.n) * 100)}% | ${Math.round((r.win / r.n) * 100)}% | ${diff >= 0 ? "+" : ""}${diff.toFixed(1)} ± ${(1.96 * se).toFixed(1)} |`,
    );
  }
}
const text = `# 峠の前夜の備え

前夜の同じ状態から、選べる備えをすべて1つずつ選んで続きを走らせ、「何もしない」と勝ちを比べた。方針は${CAMPAIGN_POLICIES.length}種、難しさごとに各${N}回。\`node tools/eve.ts ${N}\` で同じ表が出る。±は95%の幅で、0をまたぐ備えは効いたと言えない。

| 難しさ | 備え | 比べた夜 | 何もしない勝ち | 選んだ勝ち | 差（ポイント） |
|---|---|---|---|---|---|
${lines.join("\n")}
`;
if (process.argv[3] !== "-") writeFileSync("docs/evidence/eve.md", text);
console.log(text);
