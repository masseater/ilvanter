import type { Cond, Scene } from "../core/story.ts";

const N = "narr";

export type DeckEvent = Scene & { when: Cond; weight: number };

export const EVENTS: DeckEvent[] = [
  {
    id: "ev_fever",
    bg: "camp",
    when: { day: 2 },
    weight: 3,
    steps: [
      { s: N, t: "夜、甲板の幕の中で、子どもが咳をしている。" },
      { s: "sayo", t: "ナナが熱を出した。薬湯を煮るなら、糧を三つ使う。" },
      { s: "jin", t: "潮の風を吸った子は、たいてい三日で治る。……たいていはな。" },
      {
        choice: [
          {
            label: "薬湯を煮る（糧−3）",
            if: { provisions: 3 },
            then: [
              { do: { give: { provisions: -3 }, set: { nana_cared: true }, journal: "熱を出したナナに薬湯を煮た。" } },
              { s: "sayo", t: "……ありがとう。母親が、先導の殻に頭を下げてた。" },
            ],
          },
          {
            label: "朝まで様子を見る",
            then: [
              { do: { set: { nana_waited: true }, journal: "熱を出したナナを、朝まで様子見にした。" } },
              { s: N, t: "咳は朝まで続いた。" },
              { s: "sayo", t: "熱は下がった。……でも母親は、次の集落で降りると言ってる。" },
              { do: { give: { people: -2 } } },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_stash",
    bg: "camp",
    when: { all: [{ alive: "haru" }, { visited: "quarry" }] },
    weight: 4,
    steps: [
      { s: "jin", t: "ハル。ツグミの背嚢の底に、何を隠してる。" },
      { s: "haru", t: "……谷で拾った長銃の腕。壊れてるけど、継げばまだ撃てるよ。" },
      { s: "jin", t: "腕一本で潮が寄るかは知らん。だが重さは重さだ。" },
      {
        choice: [
          {
            label: "積んでおく（長銃の腕を予備に）",
            then: [
              { do: { part: { def: "arm_rifle", hp: 2 }, journal: "ハルが拾った長銃の腕を積んだ。" } },
              { s: "haru", t: "やった。直したら、あたしが使う。" },
            ],
          },
          {
            label: "その場でばらす（資材＋3）",
            then: [
              { do: { give: { scrap: 3 }, xp: { pilot: "haru", n: 1 }, journal: "ハルの隠した腕をばらして資材にした。" } },
              { s: "haru", t: "……分かった。拾う目はあるって、褒めてくれていいからね。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_shift",
    bg: "camp",
    when: { all: [{ heavy: 0.8 }, { spare: true }] },
    weight: 6,
    steps: [
      { s: N, t: "坂を下るたび、母脚の背で積荷が軋む。" },
      { s: "jin", t: "積みすぎだ。縄が保たん。今夜のうちに何か下ろすか、甲板員を徹夜させて積み直すか。" },
      {
        choice: [
          {
            label: "一番重い予備の部品を谷へ落とす",
            then: [
              { do: { dropHeaviest: true, journal: "積荷が崩れかけ、重い部品を谷へ落とした。" } },
              { s: "jin", t: "脚が軽くなった。……惜しいがな。" },
            ],
          },
          {
            label: "徹夜で積み直す（糧−2、今夜の整備は無し）",
            then: [
              { do: { give: { provisions: -2 }, set: { no_repair_tonight: true }, journal: "徹夜で積荷を積み直した。" } },
              { s: "jin", t: "朝までかかる。殻の継ぎは明日だ。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_allnight",
    bg: "camp",
    when: { all: [{ damaged: true }, { scrap: 4 }] },
    weight: 3,
    steps: [
      { s: "jin", t: "先導。資材を四つくれるなら、今夜のうちに全部の殻の傷を継いでおく。壊れきった部位は、資材を積んでも戻らんがな。" },
      { s: "jin", t: "くれないなら、いつも通り少しずつ直す。歳だからな、徹夜は高くつく。" },
      {
        choice: [
          {
            label: "資材4で全機の傷を継いでもらう（壊れた部位は戻らない）",
            if: { scrap: 4 },
            then: [
              { do: { give: { scrap: -4 }, repairAll: true, journal: "ジンが徹夜で全機を継いだ。" } },
              { s: "jin", t: "明日の朝には、傷はふさがってる。壊れた部位は甲板で直すか、替えを付けろ。" },
            ],
          },
          { label: "いつも通りでいい", then: [{ s: "jin", t: "賢明だ。資材は腹の足しにはならんが、殻の足しにはなる。" }] },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_bell",
    bg: "camp",
    when: { all: [{ flag: "knows_pressure" }, { spare: true }] },
    weight: 8,
    steps: [
      { s: N, t: "潮見の鐘が、風もないのに鳴った。" },
      { s: "jin", t: "鐘の振り子が東へ引かれてる。甲板の殻に、潮が手を伸ばしてる。" },
      { s: "sayo", t: "予備の殻が多いほど、潮は近づく。……今夜、一つ下ろすなら、今だ。" },
      {
        choice: [
          {
            label: "一番重い予備をばらして資材にする",
            then: [
              { do: { scrapHeaviest: true, journal: "鐘が鳴った夜、予備の部品をばらした。" } },
              { s: N, t: "振り子が、少しだけ戻った。" },
            ],
          },
          { label: "積んだまま進む", then: [{ do: { set: { bell_ignored: true } } }, { s: "jin", t: "決めたなら急げ。潮は待たん。" }] },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_trader",
    bg: "camp",
    when: { day: 3 },
    weight: 3,
    steps: [
      { s: N, t: "灯りを見て、一人の流れ者が母脚の脚元に立った。" },
      { s: "juu", t: "渡りの旦那がた。糧と殻の端材、交換しませんか。こっちは西から来た。潮の来ない所の麦だ。" },
      {
        choice: [
          {
            label: "資材6を糧8と替える",
            if: { scrap: 6 },
            then: [
              { do: { give: { scrap: -6, provisions: 8 }, journal: "流れ者のジュウと資材を糧に替えた。" } },
              { s: "juu", t: "毎度。殻の端材は西で高く売れる。……潮が寄るから、だそうで。" },
            ],
          },
          {
            label: "糧6を資材5と替える",
            if: { provisions: 10 },
            then: [
              { do: { give: { provisions: -6, scrap: 5 }, journal: "流れ者のジュウと糧を資材に替えた。" } },
              { s: "juu", t: "腹が減っては殻も歩かん。お大事に。" },
            ],
          },
          {
            label: "追い返す",
            then: [{ do: { set: { juu_refused: true } } }, { s: "juu", t: "そうですか。西でまた会いましょう。……会えればね。" }],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_tou",
    bg: "camp",
    when: { all: [{ flag: "took_refugees" }, { alive: "tou" }] },
    weight: 6,
    steps: [
      { s: "tou", t: "先導。おれ、ジンさんの手伝いをするか、殻の乗り方を覚えるか、決めたくて。" },
      { s: "jin", t: "手は器用だ。甲板に一人増えれば、毎晩の継ぎが早くなる。" },
      { s: "haru", t: "乗るなら、あたしが教えるよ。乗り手は足りてないんだから。" },
      {
        choice: [
          {
            label: "甲板でジンを手伝わせる（毎晩の整備＋1）",
            then: [
              { do: { crew: 1, set: { tou_crew: true }, journal: "トウが甲板員になった。" } },
              { s: "tou", t: "はい。……殻の中より、こっちの方が落ち着きます。" },
            ],
          },
          {
            label: "乗り手として鍛える（トウの経験＋4）",
            then: [
              { do: { xp: { pilot: "tou", n: 4 }, set: { tou_pilot: true }, journal: "トウを乗り手として鍛えることにした。" } },
              { s: "tou", t: "……やります。村のみんなの分も。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_roku",
    bg: "camp",
    when: { flag: "saved_roku" },
    weight: 5,
    steps: [
      { s: "roku", t: "先導。前哨では工具箱を置いてきた。それでも鑢と鏨だけは懐に入れてある。" },
      { s: "roku", t: "借りは返す。ばらした殻の端材を集めるか、甲板で夜番をするか。好きに使ってくれ。" },
      {
        choice: [
          {
            label: "端材を集めさせる（資材＋5）",
            then: [
              { do: { give: { scrap: 5 }, journal: "ロクが端材を集めてきた。" } },
              { s: "roku", t: "腕は落ちてねえ。……前哨の分も、取り返す。" },
            ],
          },
          {
            label: "甲板員にする（毎晩の整備＋1）",
            then: [
              { do: { crew: 1, set: { roku_crew: true }, journal: "ロクが甲板員に加わった。" } },
              { s: "jin", t: "工具の持ち方が分かってる奴は久しぶりだ。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_map",
    bg: "camp",
    when: { all: [{ flag: "mio_joined" }, { not: { visited: "night" } }] },
    weight: 6,
    steps: [
      { s: "mio", t: "地図、見せて。……この崖の旧道、二日って書いてあるけど、脚を一本ずつ吊れば一日で越えられる。" },
      { s: "jin", t: "吊るには縄がいる。資材が三つだ。" },
      {
        choice: [
          {
            label: "資材3で縄を編む（崖の旧道が1日になる）",
            if: { scrap: 3 },
            then: [
              { do: { give: { scrap: -3 }, set: { cliff_short: true }, journal: "ミオの案で、崖を一日で越える縄を編んだ。" } },
              { s: "mio", t: "これで道が二本になった。橋か、崖か。" },
            ],
          },
          { label: "今はいい", then: [{ s: "mio", t: "ふうん。じゃあ、橋を渡るつもり？ あそこ、野盗の縄張りだよ。" }] },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_bird",
    bg: "camp",
    when: { day: 2 },
    weight: 2,
    steps: [
      { s: N, t: "母脚の手すりに、白い石の鳥が止まっていた。羽を広げたまま、潮の方を向いて。" },
      { s: "haru", t: "見て。潮に触れたのに、落ちないで止まってる。……連れて行っちゃだめかな。" },
      { s: "jin", t: "石だ。重さは指一本ぶんもない。……だが、潮のものだ。" },
      {
        choice: [
          {
            label: "連れて行く",
            then: [
              { do: { set: { stone_bird: true }, journal: "白い石の鳥を甲板に置いた。" } },
              { s: "haru", t: "名前、つけていい？ ……シロ。そのまんまだけど。" },
            ],
          },
          { label: "谷へ返す", then: [{ do: { set: { stone_bird_returned: true } } }, { s: N, t: "石の鳥は音もなく落ちていった。" }] },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_ration",
    bg: "camp",
    when: { all: [{ visited: "night" }, { not: { provisions: 20 } }] },
    weight: 7,
    steps: [
      { s: "sayo", t: "帳面を見て。糧はこれだけ。峠の向こうまで、皆を食べさせられるかは怪しい。" },
      { s: "sayo", t: "配る量を減らせば保つ。……減らした分、皆は弱る。" },
      {
        choice: [
          {
            label: "配給を減らす（糧の減りが遅くなる）",
            then: [
              { do: { set: { ration: true }, journal: "糧の配給を減らした。" } },
              { s: "sayo", t: "分かった。わたしから先に減らす。" },
            ],
          },
          { label: "減らさない", then: [{ s: "sayo", t: "……なら、どこかで糧を拾ってきて。殻より先に。" }] },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_whitehand",
    bg: "camp",
    when: { all: [{ visited: "night" }, { alive: "haru" }, { flag: "rescuer_nana", is: "haru" }] },
    weight: 5,
    steps: [
      { s: N, t: "焚き火の向こうで、ハルが手袋を外さずに食べている。" },
      { s: "sayo", t: "ハル、手を見せて。……指先が白い。潮に触れたのね。" },
      { s: "haru", t: "窪地で、落ちた子を拾ったとき。痛くないよ。まだ動く。" },
      { s: "jin", t: "塩湯で洗えば止まる。糧を煮詰めて湯を作る。放っておけば、指から石になる。" },
      {
        choice: [
          {
            label: "塩湯で洗う（糧−4）",
            if: { provisions: 4 },
            then: [
              { do: { give: { provisions: -4 }, set: { haru_cured: true }, journal: "ハルの白くなった指を塩湯で洗った。" } },
              { s: "haru", t: "……あったかい。ありがとう。" },
            ],
          },
          {
            label: "峠を越えるまで待たせる",
            then: [
              { do: { set: { haru_white: true }, journal: "ハルの白い指を、峠の向こうまで待たせることにした。" } },
              { s: "haru", t: "大丈夫。殻の操縦桿は握れるから。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_leavers",
    bg: "camp",
    when: { any: [{ visited: "ashinn" }, { visited: "weir" }] },
    weight: 5,
    steps: [
      { s: N, t: "夜明け前、甲板の端で何人かが荷をまとめている。" },
      { s: "sayo", t: "四人。峠は越えられないって。ここに残って、潮が来る前に南へ逃げるそうよ。" },
      { s: "jin", t: "四人減れば、糧は保つ。四人残れば、峠の向こうで畑を耕す手になる。" },
      {
        choice: [
          {
            label: "行かせる（人−4。糧を3持たせる）",
            then: [
              {
                do: {
                  give: { people: -4, provisions: -3 },
                  set: { let_leavers: true },
                  journal: "峠を怖れた四人を、糧を持たせて降ろした。",
                },
              },
              { s: "sayo", t: "……元気で。潮より先に、南へ。" },
            ],
          },
          {
            label: "引き止める（配給を戻す。糧−5）",
            if: { provisions: 5 },
            then: [
              { do: { give: { provisions: -5 }, set: { kept_leavers: true }, journal: "降りようとした四人を引き止め、配給を戻した。" } },
              { s: "sayo", t: "糧の箱を開けて見せたら、黙って荷をほどいたわ。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_serpent",
    bg: "camp",
    when: { all: [{ day: 9 }, { not: { flag: "heard_serpent" } }] },
    weight: 4,
    steps: [
      { s: "jin", t: "眠れんのか。……白蛇の話をしてやろう。前の渡りが峠で見たものだ。" },
      { s: "jin", t: "白蛇は角で潮を呼ぶ。角を折れば、潮はしばらく呼ばれない。だが角は頭の上だ。脚を止めんと届かん。" },
      {
        choice: [
          {
            label: "先導に最後まで聞かせる（先導の経験＋2。甲板員も聞き入り、今夜は部位が直らない）",
            then: [
              {
                do: {
                  xp: { pilot: "sendo", n: 2 },
                  set: { heard_serpent: true, no_repair_tonight: true },
                  journal: "ジンから白蛇の話を聞いた。",
                },
              },
              { s: "jin", t: "脚から崩せ。角はそれからだ。……覚えたか。" },
            ],
          },
          { label: "眠らせる", then: [{ do: { set: { heard_serpent: true } } }, { s: "jin", t: "そうだな。明日も歩く。" }] },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_sou",
    bg: "camp",
    when: { all: [{ alive: "sou" }, { day: 4 }] },
    weight: 2,
    steps: [
      { s: "sou", t: "先導。……俺の殻は、まだ組まれてない。乗る殻が無い乗り手は、ただの重さだ。" },
      { s: "jin", t: "胴と脚が揃えば、甲板で組める。拾ってこい。" },
      { s: "sou", t: "次の戦場で胴を見つけたら、俺が担ぐ。それくらいはさせてくれ。" },
      { do: { set: { sou_waiting: true } } },
      { end: "hub" },
    ],
  },
];
