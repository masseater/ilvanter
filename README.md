# イルヴァンタ

迫る白い潮から歩く町「母脚」を西へ逃がしながら、戦場ごとに何を持ち帰り何を置いていくかを決める、ターン制の部位破壊タクティクス。製品版はクリアまで約20時間の想定で、このリポジトリはその冒頭（序章と第1章）にあたるデモ版。

**遊ぶ：[masseater.github.io/ilvanter](https://masseater.github.io/ilvanter/)**

![戦闘画面](docs/images/08-battle-ambush.webp)

## 資料

- [概要](docs/overview.md)、[主な場面](docs/screens.md)、[構想](docs/concept.md)
- 設計書：[世界と人物](docs/design/world.md)、[繰り返しと規則](docs/design/loop.md)、[章立て](docs/design/chapters.md)、[規模と増やし方](docs/design/scale.md)
- [デモ版の中身](docs/demo.md)、[曲と効果音](docs/sound.md)
- [合格条件と証拠](docs/evidence/index.md)、[弱い点](docs/weaknesses.md)
- [判断の記録](DECISIONS.md)、[素材の出所](CREDITS.md)

## 動かす

```sh
pnpm install
pnpm dev          # 開発サーバー
pnpm test         # 決定性、記録と再開、全方針×30種の通し、戦場の配置、台詞の食い違いと数字
node tools/dominance.ts   # 必勝戦法がないことの集計 → docs/evidence/dominance.md
node tools/playtime.ts    # 遊ぶ時間の見積もり → docs/evidence/playtime.md
node tools/difficulty.ts  # 難しさごとの通し → docs/evidence/difficulty.md
node tools/pass-report.ts # 峠の越え方 → docs/evidence/pass.md
node tools/shellless.ts 200 docs/evidence/shellless.md # 殻が尽きた渡りの立て直し
node tools/lines.ts       # 台詞の食い違いと数字の機械検査 → docs/evidence/lines.md
pnpm build && pnpm exec vp preview --port 4173 &
node e2e/audio.ts         # 曲と効果音の再生、音量、転送量 → docs/evidence/audio-check.md
node e2e/full.ts          # ブラウザでの通しと計測 → docs/evidence/browser.md
node e2e/mobile.ts http://localhost:4173/ out/mobile   # スマートフォンを真似た指の操作の通し（DEV="Pixel 7" などで端末を変える）
node e2e/mobile-play.ts http://localhost:4173/ 0 2 out/play   # 表題から終幕まで指だけで遊ぶ（DESK=1 でデスクトップのマウス）
node e2e/cycle2.ts        # 終幕から二周目へ続けて確かめる → docs/evidence/cycle2.md
node e2e/fixes.ts         # 6回目の評価の指摘を画面で確かめる → docs/evidence/fixes.md
node e2e/fixes7.ts        # 7回目の評価の指摘を画面で確かめる → docs/evidence/fixes7.md
node e2e/fixes8.ts        # 8回目の評価の指摘を画面で確かめる → docs/evidence/fixes8.md
node e2e/fixes11.ts       # 11回目の評価の指摘を画面で確かめる → docs/evidence/fixes11.md
node e2e/fixes12.ts       # 12回目の評価の指摘を画面で確かめる → docs/evidence/fixes12.md
node tools/lanes.ts 200    # 道×戦い方×難しさ×周の勝ち → docs/evidence/lanes.md
node tools/eve.ts 200      # 峠の前夜の備えの効き目 → docs/evidence/eve.md
node tools/trace.ts        # 規則を変えた後に、通しの経過の記録 tests/trace.json を取り直す
node tools/sweep.ts 120 5 docs/evidence/sweep.md   # 仕組みを無作為に壊し、テストが落ちるかを数える
node tools/mutate.ts 4 "" docs/evidence/mutations.md   # 仕組みを1か所ずつ壊し、テストが落ちることを確かめる
```

main への push で GitHub Pages に公開される（`.github/workflows/publish.yml`）。

## ライセンス

MIT。書体は SIL Open Font License 1.1。
