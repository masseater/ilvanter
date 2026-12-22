import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { newCampaign } from "../src/core/campaign.ts";
import { setRecordEvents } from "../src/core/battle.ts";

setRecordEvents(false);
const N = Number(process.argv[2] ?? 20);
const cycle = Number(process.argv[3] ?? 1);
for (const p of CAMPAIGN_POLICIES) {
  let ends = 0;
  const reasons: Record<string, number> = {};
  let days = 0,
    acts = 0,
    lost = 0,
    battles = 0;
  for (let s = 0; s < N; s++) {
    const c = newCampaign(1000 + s, "normal", cycle);
    const r = autoplay(c, p, s);
    if (r.end === "demoEnd") ends++;
    else {
      const k = (r.reason ?? r.end).slice(0, 6) + "@" + r.path[r.path.length - 1];
      reasons[k] = (reasons[k] ?? 0) + 1;
    }
    days += r.days;
    acts += r.actions;
    lost += r.lostPilots.length;
    battles += r.battles;
  }
  console.log(
    `${p.name}: 完走${ends}/${N} 日数${(days / N).toFixed(1)} 戦闘${(battles / N).toFixed(1)} 操作${(acts / N).toFixed(0)} 喪失${(lost / N).toFixed(2)}`,
    JSON.stringify(reasons),
  );
}
