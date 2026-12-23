import { writeFileSync } from "node:fs";
import { CAMPAIGN_POLICIES } from "../src/core/autoplay.ts";
import { EVENTS } from "../src/data/events.ts";
import { SCENES } from "../src/data/scenes.ts";
import { checkLines } from "./lines-lib.ts";
import { STORY_WORDS, allSaid, costProblems, numberProblems } from "./numbers-lib.ts";

const seeds = Number(process.argv[2] ?? 12);
const r = checkLines(seeds);
const by = new Map<string, number>();
for (const p of r.problems) by.set(p.rule, (by.get(p.rule) ?? 0) + 1);
const scenes = Object.keys(SCENES);
const events = EVENTS.map((e) => e.id);
const lines = [
  "# 台詞の食い違いと数字の機械検査",
  "",
  `\`node tools/lines.ts ${seeds}\` の出力。${CAMPAIGN_POLICIES.length}方針×${seeds}種×1周目と2周目の自動試行で、場面の始まりと戦闘の直後、出来事が起こり得る夜の状態を集め、席に着いた乗り手をひとりずつ倒した変種と、まれな遺物（種、眠る石の子）を持たせた変種も作る。各状態から場面の全選択肢を辿り、台詞ごとに次の規則を当てる。同じ検査は \`tests/lines.test.ts\` が毎回のテストで回す。`,
  "",
  "| 規則 | 見つかった数 |",
  "|---|---|",
  ...[
    "話し手が倒れて前の台詞が飛んだのに、受け答えが残る",
    "まだ乗っていない乗り手が話す",
    "倒れた乗り手を生きている前提で話す",
    "連れていない人を、いる前提で話す",
    "峠を越えた後の夜に、これからの峠の話をする",
    "峠より前の言葉が、峠の後に出る",
    "峠の後の言葉が、峠より前に出る",
    "谷の無い場所で谷と言う",
    "何も降ろしていないのに軽くなると言う",
    "心臓を積んでいないのに積んでいる前提で話す",
    "数字の差し込みが解けない",
    "選んだ結果が何も変えない",
    "選べる選択肢が一つも無い",
    "潮がまだ届いていない集落を、呑まれたと言う",
    "手元に無い関節を、ある前提で話す",
  ].map((k) => `| ${k} | ${by.get(k) ?? 0} |`),
  "",
  "PR 7 時点の main（5eaa5f7）に同じ検査をかけると23件見つかった。内訳は、峠を越えた後の夜に峠の話をする11件（ev_gather、ev_ledger、ev_serpent、ev_tidebook、ev_stonemap、ev_whitehand）、話し手が倒れて受け答えが残る6件（marsh、ambush、eve、pass）、谷の無い場所の谷3件（ev_bird、ev_shift、窪地の心臓）、峠より前の言葉が後に出る2件（ev_ledger、終幕）、降ろしていないのに軽くなる1件（窪地）。6回目の評価が目で見つけた4件（沼の問いかけ、窪地の心臓、鳥、帳面）はすべてこの中にある。",
  "",
  "7回目の評価は、サヨの「八人。糧の減りが、一日に一つ増える」が仕組み（10人につき糧1）と合わないことを見つけた。上の規則は人や物の有無しか見ていなかった。そこで数字と仕組みの一致を次の2つで調べる。",
  "",
  `- 台詞、選択肢、記録、救った人の名に残る数字は、仕組みから差し込んだもの（\`{do:people}\` のように、すぐ後の効果、場所の日数、部位の性能、戦場の約束の値から入る）か、物語の数として一覧に載せたもの（${STORY_WORDS.length}語。七番渡り、十年前など）だけを許す。差し込みは上の辿りの全状態で解けることも確かめる。全${allSaid().length}文を調べ、残った数字は${numberProblems().length}件。`,
  `- 選べる条件の糧と資材が、選んだときに払う量と同じか。食い違いは${costProblems().length}件。`,
  "- 選択肢の結果（人、糧、資材、糧の減り、積荷、潮までの日数、経験、整備、装甲）は手で書かず、その場の状態を写して選んだ先を走らせた差から作る。",
  "",
  `手で書いた仕組みの数は、差し込み（今は${allSaid().filter((x) => x.text.includes("{")).length}文）と選択肢の結果の自動生成に置き換えた。その途中で、サヨの糧の減り、流れ者の交換の条件（糧10が要るのに6しか払わない）、「半日かかる」と書いて潮を0.4進める2か所（普通の半日分は0.34）の食い違いが見つかり、直した。`,
  "",
  `調べた状態は ${r.coverage.states} 通り、場面は ${scenes.filter((k) => r.coverage.scenes.has(k)).length}/${scenes.length}、夜の出来事は ${events.filter((k) => r.coverage.events.has(k)).length}/${events.length}。`,
  "",
  ...(r.problems.length
    ? [
        "## 見つかったもの",
        "",
        "| 規則 | 場面 | 台詞 | 状態 |",
        "|---|---|---|---|",
        ...r.problems.map((p) => `| ${p.rule} | ${p.scene}@${p.pc} | ${p.text} | ${p.state} |`),
      ]
    : ["食い違いは見つからなかった。"]),
  "",
];
writeFileSync("docs/evidence/lines.md", lines.join("\n"));
console.log(r.problems.length, "problems", r.coverage.states, "states");
