import { writeFileSync } from "node:fs";
import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { FRENZY_STRIDE, PROVOKED_EVERY, RING_EVERY, SALT_DMG, setRecordEvents } from "../src/core/battle.ts";
import { TERMS, newCampaign } from "../src/core/campaign.ts";
import type { Battle } from "../src/core/types.ts";
import "../src/core/flow.ts";
import { pool } from "./pool.ts";

setRecordEvents(false);
const runs = Number(process.argv[2] ?? 100);
const rows: string[] = [
  "| 方針 | 峠に着いた | 勝ち | 角を折った | 角を折った番（平均） | 白蛇が狂った後に失った殻（平均） | 門を撃ち崩した | 白蛇を倒した | 殻を連れて越えた回のうち角 | 門 |",
  "|---|---|---|---|---|---|---|---|---|---|",
];
const cells = await pool(import.meta.url, [...CAMPAIGN_POLICIES.keys()], (pi) => {
  const p = CAMPAIGN_POLICIES[pi]!;
  let win = 0;
  let reached = 0;
  let horn = 0;
  let breach = 0;
  let winHorn = 0;
  let winBreach = 0;
  let hornTurn = 0;
  let frenzyLost = 0;
  let killed = 0;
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
    if (b && hornBroken) {
      const at = b.log.find((l) => l.text.includes("角を折られた白蛇がよろけた"));
      if (at) {
        hornTurn += at.turn;
        frenzyLost += b.log.filter(
          (l) => l.turn >= at.turn && l.text.endsWith("が倒れた。") && b.units.some((u) => u.side === "ally" && l.text.startsWith(u.name)),
        ).length;
      }
    }
    if (b?.units.some((u) => u.ai === "boss" && u.state !== "active")) killed++;
  }
  const pc = (n: number) => `${Math.round((n / runs) * 100)}%`;
  return `| ${p.name} | ${pc(reached)} | ${pc(win)} | ${pc(horn)} | ${horn ? (hornTurn / horn).toFixed(1) : "—"} | ${horn ? (frenzyLost / horn).toFixed(2) : "—"} | ${pc(breach)} | ${pc(killed)} | ${win ? Math.round((winHorn / win) * 100) : 0}% | ${win ? Math.round((winBreach / win) * 100) : 0}% |`;
});
rows.push(...cells);
const out = `# 塩の峠の越え方

${CAMPAIGN_POLICIES.length}つの自動方針で各${runs}回、デモの始めから終わりまでを走らせ、塩の峠での越え方を数えた。\`node tools/pass-report.ts ${runs}\` で同じ表が出る。

西の口は白蛇の角が立てる塩の門で閉じていて、殻は門を撃ち崩すか、白蛇の背の角を折らないと西の端に着けない。徒歩の乗り手は門の隙間を抜けられる。

角はふだん胴の陰にあって撃てない。白蛇は${RING_EVERY}番ごとに角を鳴らして潮を呼び、崩れた門があれば4番ごとに角を鳴らして立ち直らせる。角を鳴らした次の番だけ角が持ち上がり、そこを撃てる。門を撃たれた番は、前に鳴らしてから${PROVOKED_EVERY}番たっていれば鳴らすので、門を叩くと角を撃つ機会も早まる。角が立っている間、白蛇の他の部位への傷は${SALT_DMG}しか通らない。角を折ると門はすべて崩れ、潮も招かれず、いる潮守も後から来る潮守も去る。白蛇は次の敵の番だけよろけて動けず、その後は狂って歩みが${FRENZY_STRIDE}伸び、荷を積んだ殻へ這い寄る。脚を折れば元に戻る。角を残したまま越えると、招かれた潮が母脚の最後尾に届き${TERMS.hornToll}人が呑まれる。

勝ちは「殻を連れて峠を越え、森の縁に着く」こと。

${rows.join("\n")}

自動方針のうち、角を狙うのは部位を狙う解体と読みと角狙いで、角狙いは角が持ち上がる升へ先に回って角を撃つ。ほかの方針は門を撃つ。素通りして勝つ道は無い。「白蛇が狂った後に失った殻」は、角を折った番から戦いの終わりまでに倒れた殻の数。
`;
writeFileSync("docs/evidence/pass.md", out);
console.log(rows.join("\n"));
