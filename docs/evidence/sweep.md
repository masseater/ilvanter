# 仕組みを無作為に壊す検査

戦いと渡りの規則のコードを構文木で読み、比較の境目、かつ・または、もしの条件、数、文のどれかを1か所だけ機械で壊して、テストを走らせた。壊せる所は2621か所あり、そこから無作為に120か所を選んだ。100か所でテストが落ち、20か所は通った。

| 所 | 働き | 元 | 壊し方 |
|---|---|---|---|
| src/core/battle.ts:309 | salvageWeight | `&&` | `\|\|` |
| src/core/battle.ts:798 | apply | `b.phase === "ally" && u.side !== "ally"` | `false` |
| src/core/ai.ts:600 | bossAbilities | `b.pillarHp[idx(b, c.x, c.y)] = 6;` | `;` |
| src/core/flow.ts:150 | leaveResult | `st.t !== "result"` | `false` |
| src/core/ai.ts:592 | bossAbilities | `&&` | `\|\|` |
| src/core/story.ts:165 | test | `>` | `>=` |
| src/core/battle.ts:290 | canAttack | `\|\|` | `&&` |
| src/core/battle.ts:351 | log | `>` | `>=` |
| src/core/battle.ts:440 | gateMendTurn | `!broken.length` | `false` |
| src/core/battle.ts:292 | canAttack | `!w` | `false` |
| src/core/battle.ts:262 | hitInfo | `0` | `1` |
| src/core/story.ts:538 | advance | `!op` | `false` |
| src/core/battle.ts:1048 | checkEnd | `&&` | `\|\|` |
| src/core/battle.ts:1092 | endAllyPhase | `u.state !== "active"` | `false` |
| src/core/campaign.ts:254 | tidePressure | `0` | `1` |
| src/core/battle.ts:351 | log | `200` | `201` |
| src/core/battle.ts:824 | apply | `!t \|\| !canAttack(b, u, c.weapon, t)` | `false` |
| src/core/campaign.ts:470 | deployable | `\|\|` | `&&` |
| src/core/campaign.ts:806 | dismantle | `0` | `1` |
| src/core/battle.ts:1214 | createBattle | `0` | `1` |

この回の前に、別の場所で3回（各120か所、種2〜4）壊し、通った所のうち遊ぶ人が気づきうるもの（降ろした乗り手、もう無い部位への射撃、持ち替え、倒す数の知らせ、選択の結果の文など）にはテストを足した。上の表のうち、撃てない相手、柱の耐久と置き場所、出撃に数える乗り手、潮を引く荷の重さも、この回の後に [tests/corners.test.ts](https://github.com/masseater/ilvanter/blob/main/tests/corners.test.ts) へ足した。残りは、値が変わっても遊びに出ない所（記録の長さ、起きない状態の守り、狙いの点数の端数）と見た。

作り直すときは `node tools/sweep.ts 120 5 docs/evidence/sweep.md`。
