import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { setRecordEvents } from "../src/core/battle.ts";
import { newCampaign } from "../src/core/campaign.ts";
import type { Battle } from "../src/core/types.ts";
import "../src/core/flow.ts";

setRecordEvents(false);
const runs = Number(process.argv[2] ?? 100);
const rows: string[] = [
  "| 方針 | 峠に着いた | 勝ち | 角を折った | 門を撃ち崩した | 殻を連れて越えた回のうち角 | 門 |",
  "|---|---|---|---|---|---|---|",
];
for (const p of CAMPAIGN_POLICIES) {
  let win = 0;
  let reached = 0;
  let horn = 0;
  let breach = 0;
  let winHorn = 0;
  let winBreach = 0;
  for (let s = 0; s < runs; s++) {
    const c = newCampaign(9000 + s, "normal", 1);
    let pass: Battle | null = null;
    const r = autoplay(c, p, s, 4000, (cc) => {
      if (cc.stage.t === "battle" && cc.stage.mission === "pass") pass = cc.stage.battle;
    });
    const b = pass as Battle | null;
    const hornBroken = !!b?.units.some((u) => u.ai === "boss" && u.parts.back && u.parts.back.hp <= 0);
    const breached = !!b && !hornBroken && b.log.some((l) => l.text.includes("塩の門を崩した"));
    const won = r.end === "demoEnd" && !c.flags.pass_failed;
    if (b) reached++;
    if (won) win++;
    if (hornBroken) horn++;
    if (breached) breach++;
    if (won && hornBroken) winHorn++;
    if (won && breached) winBreach++;
  }
  const pc = (n: number) => `${Math.round((n / runs) * 100)}%`;
  rows.push(
    `| ${p.name} | ${pc(reached)} | ${pc(win)} | ${pc(horn)} | ${pc(breach)} | ${win ? Math.round((winHorn / win) * 100) : 0}% | ${win ? Math.round((winBreach / win) * 100) : 0}% |`,
  );
}
console.log(rows.join("\n"));
