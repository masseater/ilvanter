# ブラウザでの通しと計測

ヘッドレスの Chromium で、ビルド済みのゲームを `node e2e/full.ts` が操作した結果。自動操作の各手順のあと実際の画面を組み直して描くので、画面の組み立てで起きる例外もここで拾う。

## 7つの方針で開始から終わりまで

| 方針 | 種 | 結末 | 日数 | 戦闘 | 経路 |
|---|---|---|---|---|---|
| 突撃 | 11 | 殻を連れて峠を越えた | 14 | 9 | start→quarry→elm→wreck→ambush→yard→night→ashinn→tower→bridge→saltpan→eve→pass→forest |
| 突撃 | 23 | 殻を連れて峠を越えた | 14 | 10 | start→quarry→elm→wreck→ambush→yard→night→ashinn→tower→bridge→saltpan→eve→pass→forest |
| 解体 | 11 | 殻を連れて峠を越えた | 14 | 9 | start→spring→marsh→wreck→shrine→lighthouse→night→ashinn→tower→bridge→tunnel→eve→pass→forest |
| 解体 | 23 | 殻を連れて峠を越えた | 14 | 7 | start→spring→elm→temple→shrine→lighthouse→night→ashinn→tower→bridge→saltpan→eve→pass→forest |
| 慎重 | 11 | 殻を失って峠を越えた | 16 | 7 | start→spring→marsh→temple→shrine→lighthouse→night→weir→procession→cliff→tunnel→eve→pass→forest |
| 慎重 | 23 | 殻を連れて峠を越えた | 16 | 7 | start→spring→marsh→temple→shrine→lighthouse→night→weir→procession→cliff→tunnel→eve→pass→forest |
| 強欲 | 11 | 殻を失って峠を越えた | 14 | 9 | start→quarry→elm→wreck→ambush→yard→night→ashinn→tower→bridge→saltpan→eve→pass→forest |
| 強欲 | 23 | 殻を失って峠を越えた | 14 | 9 | start→quarry→elm→wreck→ambush→yard→night→ashinn→tower→bridge→saltpan→eve→pass→forest |
| 読み | 11 | 殻を連れて峠を越えた | 14 | 9 | start→spring→marsh→wreck→shrine→lighthouse→night→ashinn→tower→bridge→tunnel→eve→pass→forest |
| 読み | 23 | 殻を連れて峠を越えた | 14 | 7 | start→spring→elm→temple→shrine→lighthouse→night→ashinn→tower→bridge→saltpan→eve→pass→forest |
| 避け | 11 | 殻を連れて峠を越えた | 14 | 9 | start→spring→marsh→wreck→shrine→lighthouse→night→ashinn→tower→bridge→tunnel→eve→pass→forest |
| 避け | 23 | 殻を連れて峠を越えた | 14 | 7 | start→spring→elm→temple→shrine→lighthouse→night→ashinn→tower→bridge→saltpan→eve→pass→forest |
| 角狙い | 11 | 殻を連れて峠を越えた | 14 | 9 | start→spring→marsh→wreck→shrine→lighthouse→night→ashinn→tower→bridge→tunnel→eve→pass→forest |
| 角狙い | 23 | 殻を連れて峠を越えた | 14 | 7 | start→spring→elm→temple→shrine→lighthouse→night→ashinn→tower→bridge→saltpan→eve→pass→forest |

## 記録と再開

母脚で記録し、ページを読み込み直してから記録を読んだ。遊んだ時間の計（読み込み後も進み続ける）を除いた状態の文字列 1483 文字を比べた。結果: **一致**。
戦闘の途中で記録し、同じく読み込み直した。戦闘の盤面、潮、各機の部位と積荷を含む 8022 文字の結果: **一致**。

## 描画の速さ

沼の戦闘画面（敵と潮と拾い物が最も多い場面の1つ）でマウスを動かし続けた直近 240 フレーム。1440×900。平均 16.7ms（60.0fps）、95パーセンタイル 16.8ms。

これはヘッドレスの Chromium での値で、人の手で遊んだ実機の計測ではない。実機での計測は未計測。

ここまで14回の通しと4回の読み込みを1つのページで続けた後の JS ヒープ使用量: 42.6MB。

## コンソール

エラーも警告も出なかった。
