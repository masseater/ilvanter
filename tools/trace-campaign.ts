import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { newCampaign, partByUid, operable } from "../src/core/campaign.ts";
import { setRecordEvents } from "../src/core/battle.ts";
setRecordEvents(false);
const p = CAMPAIGN_POLICIES[Number(process.argv[2] ?? 0)]!;
const c = newCampaign(1000 + Number(process.argv[3] ?? 0), "normal", 1);
let last = "";
const r = autoplay(c, p, 0, 4000, (c) => {
  const key = c.stage.t + (c.stage.t === "scene" ? c.stage.id : "") + c.node;
  if (key === last) return;
  last = key;
  if (c.stage.t === "deploy" || c.stage.t === "hub" || c.stage.t === "result") {
    console.log(`D${c.day} ${c.node} ${c.stage.t} tide=${c.tide.toFixed(2)} scrap=${c.res.scrap} prov=${c.res.provisions}`);
    for (const f of c.frames)
      console.log(
        `   ${f.name} pilot=${f.pilot}(${f.pilot ? c.pilots[f.pilot]?.injury : "-"}) op=${operable(c, f)} ` +
          Object.entries(f.slots)
            .map(([s, u]) => `${s}:${partByUid(c, u)?.def}/${partByUid(c, u)?.hp}`)
            .join(" "),
      );
    if (c.stage.t === "result") console.log("   report", JSON.stringify(c.stage.report));
  }
});
console.log(r.end, r.reason);
