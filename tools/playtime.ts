import { writeFileSync } from "node:fs";
import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { newCampaign } from "../src/core/campaign.ts";
import { setRecordEvents } from "../src/core/battle.ts";

setRecordEvents(false);
const N = 100;
type Agg = {
  chars: number;
  lines: number;
  choices: number;
  actions: number;
  turns: number;
  battles: number;
  hub: number;
  days: number;
  done: number;
};
const rows: [string, Agg][] = [];
for (const p of CAMPAIGN_POLICIES) {
  const a: Agg = { chars: 0, lines: 0, choices: 0, actions: 0, turns: 0, battles: 0, hub: 0, days: 0, done: 0 };
  for (let s = 0; s < N; s++) {
    const r = autoplay(newCampaign(7000 + s, "normal", 1), p, s);
    a.chars += r.sceneChars;
    a.lines += r.sceneLines;
    a.choices += r.choices;
    a.actions += r.actions;
    a.turns += r.turns;
    a.battles += r.battles;
    a.hub += r.hubVisits;
    a.days += r.days;
    if (r.end === "demoEnd") a.done++;
  }
  for (const k of Object.keys(a) as (keyof Agg)[]) if (k !== "done") a[k] /= N;
  rows.push([p.name, a]);
}

const lo = { cpm: 600, line: 1, choice: 15, act: 7, turn: 5, hub: 90, route: 30 };
const hi = { cpm: 400, line: 2, choice: 40, act: 14, turn: 8, hub: 240, route: 75 };
const est = (a: Agg, k: typeof lo) =>
  ((a.chars / k.cpm) * 60 +
    a.lines * k.line +
    a.choices * k.choice +
    a.actions * k.act +
    a.turns * k.turn +
    a.hub * k.hub +
    a.days * k.route) /
  60;

const L: string[] = ["# 遊ぶ時間の見積もり", ""];
L.push(
  `${CAMPAIGN_POLICIES.length}つの自動方針で各${N}回、デモの始めから終わりまで（または敗北まで）を走らせ、人が画面で行う操作の数を数えた。\`node tools/playtime.ts\` で同じ表が出る。`,
  "",
);
L.push(
  "| 方針 | 会話の文字 | 会話の送り | 選択 | 戦闘の操作 | 戦闘の手番 | 戦闘 | 母脚 | 日数 | 少なめ | 多め |",
  "|---|---|---|---|---|---|---|---|---|---|---|",
);
let sumLo = 0;
let sumHi = 0;
for (const [name, a] of rows) {
  const l = est(a, lo);
  const h = est(a, hi);
  sumLo += l;
  sumHi += h;
  L.push(
    `| ${name} | ${a.chars.toFixed(0)} | ${a.lines.toFixed(0)} | ${a.choices.toFixed(1)} | ${a.actions.toFixed(0)} | ${a.turns.toFixed(0)} | ${a.battles.toFixed(1)} | ${a.hub.toFixed(1)} | ${a.days.toFixed(1)} | ${l.toFixed(0)}分 | ${h.toFixed(0)}分 |`,
  );
}
L.push("", "## 1操作あたりの時間の置き方", "");
L.push("| 操作 | 少なめ | 多め | 根拠 |", "|---|---|---|---|");
L.push(`| 会話を読む | 毎分${lo.cpm}字 | 毎分${hi.cpm}字 | 小説の黙読の速さとしてよく使われる幅 |`);
L.push(`| 会話を送る | ${lo.line}秒 | ${hi.line}秒 | 1行ごとのクリック |`);
L.push(`| 選択肢を選ぶ | ${lo.choice}秒 | ${hi.choice}秒 | 2〜3択を読み比べる時間 |`);
L.push(
  `| 戦闘の1操作（移動、射撃、拾う、背負う） | ${lo.act}秒 | ${hi.act}秒 | 機体を選ぶ、升を見る、命中率と結果の文を読む、演出（射撃1回で約1秒）を含む |`,
);
L.push(`| 戦闘の1手番の終わり | ${lo.turn}秒 | ${hi.turn}秒 | 敵の番と潮の演出。前哨の戦闘でブラウザから計ると、敵2体で約4.2秒 |`);
L.push(`| 母脚で整備と積荷 | ${lo.hub}秒 | ${hi.hub}秒 | 1回の寄港で部品の付け替え、修理、積荷の確認 |`);
L.push(`| 行路を選ぶ | ${lo.route}秒 | ${hi.route}秒 | 1日ぶん、地図と潮の差を見て行き先を選ぶ |`);
L.push("");
L.push(
  `自動操作は迷わず、やり直しもしない。人が遊ぶと、初見の戦闘で操作数が増え、負けた戦闘をやり直す。前哨の戦闘は案内を読みながら進むので、ほかの戦闘より長くかかる。`,
  "",
);
L.push(
  `${rows.length}方針の平均で、少なめ ${(sumLo / rows.length).toFixed(0)}分、多め ${(sumHi / rows.length).toFixed(0)}分。依頼の60〜90分に対し、初見で1〜2戦をやり直すと上の幅の中ほどから上に寄る。人が実際に遊んで計った時間は未計測。`,
);
writeFileSync("docs/evidence/playtime.md", L.join("\n") + "\n");
console.log(L.join("\n"));
