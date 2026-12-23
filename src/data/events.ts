import type { Cond, Scene } from "../core/story.ts";

const N = "narr";

export type DeckEvent = Scene & { span: "beforePass" | "always"; cast: string[]; when: Cond; weight: number };

export const EVENTS: DeckEvent[] = [
  {
    id: "ev_fever",
    bg: "camp",
    span: "always",
    cast: [],
    when: { all: [{ day: 2 }, { not: { flag: "lost_nana" } }] },
    weight: 3,
    steps: [
      { s: N, t: "夜、甲板の幕の中で、子どもが咳をしている。" },
      { s: "sayo", t: "ナナが熱を出した。薬湯を煮るなら、糧を{do:provisions}つ使う。" },
      { s: "jin", t: "潮の風を吸った子は、たいてい三日で治る。……たいていはな。" },
      {
        choice: [
          {
            label: "薬湯を煮る",
            if: { provisions: 3 },
            then: [
              { do: { give: { provisions: -3 }, journal: "熱を出したナナに薬湯を煮た。" } },
              { s: "sayo", t: "……ありがとう。母親が、先導の殻に頭を下げてた。" },
            ],
          },
          {
            label: "朝まで様子を見る",
            then: [
              { do: { journal: "熱を出したナナを、朝まで様子見にした。隣の幕の親子が降りた。" } },
              { s: N, t: "咳は朝まで続いた。" },
              { s: "sayo", t: "熱は下がった。……でも、隣の幕の親子は明け方に降りたわ。次に熱を出すのは、うちの子かもしれないって。" },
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
    span: "beforePass",
    cast: ["haru"],
    when: { flag: "escaped_quarry" },
    weight: 4,
    steps: [
      { s: "jin", t: "ハル。寝床の底に、何を隠してる。" },
      { s: "haru", t: "……遺構の瓦礫に埋まってた長銃の腕。皆が荷を運んでる間に、こっそり掘り出したの。壊れてるけど、継げばまだ撃てるよ。" },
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
            label: "その場でばらす",
            then: [
              { do: { give: { scrap: 3 }, journal: "ハルの隠した腕をばらして資材にした。" } },
              { s: "haru", t: "……分かった。拾う目はあるって、褒めてくれてもいいのに。" },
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
    span: "beforePass",
    cast: [],
    when: { all: [{ heavy: 0.8 }, { spare: true }] },
    weight: 6,
    steps: [
      { s: N, t: "坂を下るたび、母脚の背で積荷が軋む。" },
      { s: "jin", t: "積みすぎだ。縄が保たん。今夜のうちに何か下ろすか、甲板員を徹夜させて積み直すか。" },
      {
        choice: [
          {
            label: "一番重い予備の部品を道端へ下ろす",
            then: [
              { do: { dropHeaviest: true, journal: "積荷が崩れかけ、重い部品を道端へ下ろした。" } },
              { s: "jin", t: "脚が軽くなった。……惜しいがな。" },
            ],
          },
          {
            label: "徹夜で積み直す（今夜の整備は無し）",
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
    span: "beforePass",
    cast: [],
    when: { all: [{ damaged: true }, { scrap: 4 }] },
    weight: 3,
    steps: [
      {
        s: "jin",
        t: "先導。資材を{do:scrap}つくれるなら、今夜のうちに全部の殻の傷を継いでおく。壊れきった部位までは、一晩じゃ手が回らん。",
      },
      { s: "jin", t: "くれないなら、いつも通り少しずつ直す。歳だからな、徹夜は高くつく。" },
      {
        choice: [
          {
            label: "資材で全機の傷を継いでもらう（壊れきった部位は直らない）",
            if: { scrap: 4 },
            then: [
              { do: { give: { scrap: -4 }, repairAll: "worn", journal: "ジンが徹夜で全機を継いだ。" } },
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
    span: "beforePass",
    cast: [],
    when: { all: [{ flag: "knows_pressure" }, { spare: "value" }] },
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
          { label: "積んだまま進む", then: [{ s: "jin", t: "決めたなら急げ。潮は待たん。" }] },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_trader",
    bg: "camp",
    span: "beforePass",
    cast: [],
    when: { day: 3 },
    weight: 3,
    steps: [
      { s: N, t: "灯りを見て、一人の流れ者が母脚の脚元に立った。" },
      { s: "juu", t: "渡りの旦那がた。糧と殻の端材、交換しませんか。こっちは西から来た。潮の来ない所の麦だ。" },
      {
        choice: [
          {
            label: "資材を糧と替える",
            if: { scrap: 6 },
            then: [
              { do: { give: { scrap: -6, provisions: 8 }, journal: "流れ者のジュウと資材を糧に替えた。" } },
              { s: "juu", t: "毎度。殻の端材は西で高く売れる。……潮が寄るから、だそうで。" },
            ],
          },
          {
            label: "糧を資材と替える",
            if: { provisions: 6 },
            then: [
              { do: { give: { provisions: -6, scrap: 5 }, journal: "流れ者のジュウと糧を資材に替えた。" } },
              { s: "juu", t: "腹が減っては殻も歩かん。お大事に。" },
            ],
          },
          {
            label: "追い返す",
            then: [{ s: "juu", t: "そうですか。西でまた会いましょう。……会えればね。" }],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_tou",
    bg: "camp",
    span: "beforePass",
    cast: ["tou", "haru"],
    when: { flag: "took_refugees" },
    weight: 6,
    steps: [
      { s: "tou", t: "先導。おれ、ジンさんの手伝いをするか、殻の乗り方を覚えるか、決めたくて。" },
      { s: "jin", t: "手は器用だ。甲板に一人増えれば、毎晩の継ぎが早くなる。" },
      { s: "haru", t: "乗るなら、あたしが教えるよ。乗り手は足りてないんだから。" },
      {
        choice: [
          {
            label: "甲板でジンを手伝わせる",
            then: [
              { do: { crew: 1, journal: "トウが甲板員になった。" } },
              { s: "tou", t: "はい。……殻の中より、こっちの方が落ち着きます。" },
            ],
          },
          {
            label: "乗り手として鍛える",
            if: { canGrow: "tou" },
            then: [
              { do: { xp: { pilot: "tou", n: 4 }, journal: "トウを乗り手として鍛えることにした。" } },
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
    span: "beforePass",
    cast: [],
    when: { flag: "saved_roku" },
    weight: 5,
    steps: [
      {
        if: { flag: "took_toolbox" },
        then: [{ s: "roku", t: "先導。前哨の作業小屋の工具箱、拾ってきてくれたんだな。あれがあれば、まだ働ける。" }],
        else: [{ s: "roku", t: "先導。前哨では工具箱を置いてきた。それでも鑢と鏨だけは懐に入れてある。" }],
      },
      { s: "roku", t: "借りは返す。ばらした殻の端材を集めるか、甲板で夜番をするか。好きに使ってくれ。" },
      {
        choice: [
          {
            label: "端材を集めさせる",
            then: [
              { do: { give: { scrap: 5 }, journal: "ロクが端材を集めてきた。" } },
              { s: "roku", t: "腕は落ちてねえ。……前哨の分も、取り返す。" },
            ],
          },
          {
            label: "甲板員にする",
            then: [{ do: { crew: 1, journal: "ロクが甲板員に加わった。" } }, { s: "jin", t: "工具の持ち方が分かってる奴は久しぶりだ。" }],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_map",
    bg: "camp",
    span: "beforePass",
    cast: ["mio"],
    when: { all: [{ flag: "mio_joined" }, { not: { visited: "night" } }] },
    weight: 6,
    steps: [
      {
        s: "mio",
        t: "地図、見せて。……この崖の旧道、{route:cliff}日って書いてあるけど、脚を一本ずつ吊れば{term:cliffShort}日で越えられる。",
      },
      { s: "jin", t: "吊るには縄がいる。資材が{do:scrap}つだ。" },
      {
        choice: [
          {
            label: "縄を編む（崖の旧道が{#term:cliffShort}日になる）",
            if: { scrap: 3 },
            then: [
              {
                do: { give: { scrap: -3 }, set: { cliff_short: true }, journal: "ミオの案で、崖を{term:cliffShort}日で越える縄を編んだ。" },
              },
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
    span: "always",
    cast: ["haru"],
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
          {
            label: "手すりから放す",
            then: [{ s: N, t: "石の鳥は手すりを離れ、音もなく地面に落ちた。" }],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_ration",
    bg: "camp",
    span: "beforePass",
    cast: [],
    when: { all: [{ visited: "night" }, { not: { provisions: 20 } }] },
    weight: 7,
    steps: [
      { s: "sayo", t: "帳面を見て。糧はこれだけ。峠の向こうまで、皆を食べさせられるかは怪しい。" },
      { s: "sayo", t: "配る量を減らせば保つ。……減らした分、甲板の手は鈍る。" },
      {
        choice: [
          {
            label: "配給を減らす（糧の減りが遅くなる。甲板員の手が鈍り、毎晩の整備が{#term:rationToll}落ちる）",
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
    span: "beforePass",
    cast: ["haru"],
    when: { all: [{ visited: "night" }, { flag: "rescuer_nana", is: "haru" }] },
    weight: 5,
    steps: [
      { s: N, t: "焚き火の向こうで、ハルが手袋を外さずに食べている。" },
      { s: "sayo", t: "ハル、手を見せて。……指先が白い。潮に触れたのね。" },
      { s: "haru", t: "窪地で、落ちた子を拾ったとき。痛くないよ。まだ動く。" },
      { s: "jin", t: "塩湯で洗えば止まる。糧を煮詰めて湯を作る。放っておけば、白いのは引き金の指まで広がる。" },
      {
        choice: [
          {
            label: "塩湯で洗う",
            if: { provisions: 4 },
            then: [
              { do: { give: { provisions: -4 }, journal: "ハルの白くなった指を塩湯で洗った。" } },
              { s: "haru", t: "……あったかい。ありがとう。" },
            ],
          },
          {
            label: "峠を越えるまで待たせる（ハルの照準が{#do:aim}下がる）",
            then: [
              {
                do: {
                  aim: { pilot: "haru", n: -5 },
                  set: { haru_white: true },
                  journal: "ハルの白い指を、峠の向こうまで待たせることにした。",
                },
              },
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
    span: "beforePass",
    cast: [],
    when: { any: [{ visited: "ashinn" }, { visited: "weir" }] },
    weight: 5,
    steps: [
      { s: N, t: "夜明け前、甲板の端で何人かが荷をまとめている。" },
      { s: "sayo", t: "{do:people}人。峠は越えられないって。ここに残って、潮が来る前に南へ逃げるそうよ。" },
      { s: "jin", t: "{do:people}人減れば、糧は保つ。{do:people}人残れば、峠の向こうで畑を耕す手になる。" },
      {
        choice: [
          {
            label: "行かせる（糧を持たせる）",
            then: [
              {
                do: {
                  give: { people: -4, provisions: -3 },
                  journal: "峠を怖れた{do:people}人を、糧を持たせて降ろした。",
                },
              },
              { s: "sayo", t: "……元気で。潮より先に、南へ。" },
            ],
          },
          {
            label: "引き止める（糧の箱を開けて見せる）",
            if: { provisions: 5 },
            then: [
              { do: { give: { provisions: -5 }, journal: "糧の箱を開けて見せ、降りようとした人々を引き止めた。" } },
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
    span: "beforePass",
    cast: [],
    when: { all: [{ day: 9 }, { not: { flag: "heard_serpent" } }] },
    weight: 4,
    steps: [
      { s: "jin", t: "眠れんのか。……白蛇の話をしてやろう。前の渡りが峠で見たものだ。" },
      {
        s: "jin",
        t: "白蛇は角で潮を呼ぶ。西の口の塩の門も、あの角が立てている。角を折れば門は崩れ、潮も呼ばれない。だが角はふだん胴の陰に畳まれている。潮を呼んだ次の番だけ、角が持ち上がる。撃てるのはそのときだけだ。",
      },
      {
        s: "jin",
        t: "角が立っている間、白蛇の殻は塩をかぶって、何を当ててもほとんど通らん。角を折れば塩は剥がれる。……そのかわり、あいつは狂って、荷を積んだ殻へ這ってくる。",
      },
      { s: "jin", t: "殻が少ないなら門を撃て。重砲なら{shots:arm_cannon}発で崩れる。崩れた門は、白蛇が角を鳴らすまで崩れたままだ。" },
      {
        choice: [
          {
            label: "乗り手たちに最後まで聞かせる（経験のいちばん浅い乗り手が学ぶ。甲板員も聞き入り、今夜は部位が直らない）",
            if: { canGrow: "junior" },
            then: [
              {
                do: {
                  xp: { pilot: "junior", n: 2 },
                  set: { heard_serpent: true, no_repair_tonight: true },
                  journal: "ジンから白蛇の話を聞いた。",
                },
              },
              { s: "jin", t: "角が遠けりゃ門だ。門が固けりゃ角だ。……覚えたか。" },
            ],
          },
          { label: "眠らせる", then: [{ do: { set: { heard_serpent: true } } }, { s: "jin", t: "そうだな。明日も歩く。" }] },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_lights",
    bg: "camp",
    span: "beforePass",
    cast: [],
    when: { day: 5 },
    weight: 3,
    steps: [
      { s: N, t: "夜の見張り台から、東の地平に灯が{do:people}つ見えた。潮の白の、すぐ手前で揺れている。" },
      { s: "jin", t: "八番渡りだ。来年発つはずだった連中だ。潮が早く来て、俺たちと一緒に縁を追われた。……脚の遅い母脚でな。" },
      { s: "sayo", t: "灯を振り返せば、あの人たちはこっちへ歩いてくる。糧を分けることになる。" },
      { s: "jin", t: "振り返さなければ、向こうは西に何も無いと思う。それで潮の前に座り込む者もいる。" },
      {
        choice: [
          {
            label: "灯を振り返す",
            if: { provisions: 4 },
            then: [
              {
                do: {
                  give: { people: 3, provisions: -4 },
                  rescue: "八番渡りから歩いてきた人々（{#do:people}人）",
                  set: { answered_eighth: true },
                  journal: "八番渡りの灯に灯を振り返した。明け方、{do:people}人が歩いて追いついた。",
                },
              },
              { s: N, t: "明け方、{done:people}人が歩いて追いついた。八番の母脚は、夜のうちに潮に膝をついたという。" },
              { s: "sayo", t: "{done:people}人分の寝床なら、なんとかする。……灯を見ていてくれて、よかった。" },
            ],
          },
          {
            label: "灯を消す",
            then: [
              { do: { set: { dark_eighth: true }, journal: "八番渡りの灯に応えず、こちらの灯を消した。" } },
              { s: N, t: "向こうの灯は、夜明け前にひとつずつ消えた。" },
              { s: "jin", t: "……覚えておけ。次に灯を消されるのは、俺たちかもしれん。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_drill",
    bg: "camp",
    span: "beforePass",
    cast: ["haru"],
    when: { all: [{ day: 6 }, { canGrow: "haru" }] },
    weight: 3,
    steps: [
      { s: N, t: "昼の歩みの合間、ハルが甲板の塩の柱に、炭で丸を描いている。" },
      { s: "haru", t: "先導。撃つ練習、させて。本番で外したら、殻がひとつ減るんだよ。" },
      { s: "jin", t: "弾は資材から削り出す。撃てば撃っただけ、継ぎの材が減る。" },
      { s: "haru", t: "外して殻をなくすほうが、ずっと高いと思うけど。" },
      {
        choice: [
          {
            label: "撃たせる",
            if: { scrap: 2 },
            then: [
              {
                do: {
                  give: { scrap: -2 },
                  xp: { pilot: "haru", n: 2 },
                  journal: "ハルに資材を削って撃つ練習をさせた。",
                },
              },
              { s: N, t: "乾いた音が十二回。柱の丸は、三つ目から真ん中が白く抜けた。" },
              { s: "haru", t: "見てた？ 三つ目から入った。……殻の上でも、こうだといいな。" },
            ],
          },
          {
            label: "資材を残す",
            then: [
              { s: "haru", t: "……分かった。描いた丸だけ、残しとく。毎朝見て、頭の中で撃つ。" },
              { s: "jin", t: "それでいい。頭の中の弾は、重さが無い。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_names",
    bg: "camp",
    span: "beforePass",
    cast: [],
    when: { day: 7 },
    weight: 2,
    steps: [
      { s: N, t: "甲板の手すりに、誰かが小刀で名前を刻んでいる。東の縁に置いてきた人の名前だった。" },
      { s: "sayo", t: "やめさせる？ 手すりが削れるし、見るたびに皆が黙る。" },
      { s: "sayo", t: "でも、名前を残す場所は、この母脚のほかに無いのよ。" },
      {
        choice: [
          {
            label: "手すりに刻ませる",
            then: [
              { do: { set: { names_carved: true }, journal: "甲板の手すりに、縁に残した人の名を刻むのを許した。" } },
              { s: N, t: "その夜のうちに、手すりの名前は十一になった。誰も、自分の名を刻む場所は空けなかった。" },
              { s: "sayo", t: "峠の向こうで、誰かが読むわ。……読む人が残っていればね。" },
            ],
          },
          {
            label: "渡りの帳面に書かせる",
            then: [
              { do: { journal: "縁に残した人の名を、渡りの帳面の最後の頁に書かせた。" } },
              { s: "sayo", t: "最後の頁を空けておく。……紙は軽いから、母脚の重さにならない。" },
              { s: "jin", t: "帳面は濡れれば消える。手すりは潮をかぶっても残る。どっちがいいかは、知らん。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_joint",
    bg: "camp",
    span: "beforePass",
    cast: [],
    when: { all: [{ day: 8 }, { heavy: 0.5 }] },
    weight: 4,
    steps: [
      { s: N, t: "歩みのたびに、母脚の左の後脚が、長く低く鳴る。甲板にいる誰もが、その音を数えはじめていた。" },
      { s: "jin", t: "継ぎ目が塩を噛んでる。今夜ばらして洗えば黙る。洗わなければ、そのうち鳴らなくなって、止まる。" },
      { s: "jin", t: "ばらすなら、甲板の手は全部そっちに回す。殻の継ぎは明日だ。" },
      {
        choice: [
          {
            label: "今夜ばらして洗う（今夜は部位が直らない）",
            if: { scrap: 3 },
            then: [
              {
                do: {
                  give: { scrap: -3 },
                  set: { no_repair_tonight: true },
                  journal: "母脚の左の後脚をばらし、継ぎ目の塩を洗った。",
                },
              },
              { s: N, t: "夜明けまで、甲板に灯が点いていた。洗い桶の水は、三度とも白く濁った。" },
              { s: "jin", t: "……よし。今日は、いい音で歩く。" },
            ],
          },
          {
            label: "そのまま歩かせる",
            then: [
              { do: { tide: 0.3, journal: "鳴る後脚を、そのまま歩かせた。" } },
              { s: "jin", t: "鳴るうちは歩く。鳴らなくなったら、そこが止まる場所だ。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_forest",
    bg: "camp",
    span: "always",
    cast: [],
    when: { day: 10 },
    weight: 3,
    steps: [
      { s: N, t: "格納の架台の下に、子どもたちが集まっている。殻の脚の陰は、昼でも涼しい。" },
      { s: "sayo", t: "先導。この子たちが、塩の森ってどんなところか聞きたいって。……わたしは、うまく言えなかった。" },
      { s: N, t: "前の渡りの話では、森の木は根から葉の先まで石になっている。見た者は、ほとんど帰ってこなかった。" },
      {
        choice: [
          {
            label: "「石になった木の森だ」と言う",
            then: [
              { do: { set: { told_truth: true }, journal: "子どもたちに、塩の森は石になった木の森だと話した。" } },
              { s: N, t: "子どもたちは黙った。しばらくして、一番小さい子が言った。じゃあ、最初に見るのは、ぼくらだね。" },
            ],
          },
          {
            label: "「木がたくさんある森だ」と言う",
            then: [
              { do: { set: { told_hope: true }, journal: "子どもたちに、塩の森には木がたくさんあると話した。" } },
              { s: N, t: "子どもたちは、木の色を思い出そうとして言い合いになった。緑だったか、茶色だったか。" },
              { s: "sayo", t: "……嘘じゃないわね。木はあるもの。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_cold",
    bg: "camp",
    span: "beforePass",
    cast: [],
    when: { all: [{ day: 12 }, { reached: "tower" }] },
    weight: 3,
    steps: [
      { s: N, t: "峠が近づいて、夜の風が変わった。塩の粒が混じって、頬に当たると痛い。" },
      { s: "sayo", t: "寝床の幕が足りない。外側で寝ている人たちが、朝まで震えてた。" },
      { s: "jin", t: "予備の部位の覆いを剥がせば、幕になる。覆いの無い部位は、塩をかぶって脆くなる。" },
      {
        choice: [
          {
            label: "予備の部位の覆いを剥がして幕にする",
            if: { spare: "sound" },
            then: [
              { do: { wearSpares: 1, journal: "予備の部位の覆いを剥がし、寝床の幕にした。" } },
              { s: N, t: "その夜、甲板の外側に、継ぎはぎの幕が三枚張られた。" },
              { s: "sayo", t: "……殻の匂いがする幕ね。でも、温かい。" },
            ],
          },
          {
            label: "糧を炊いて温める",
            if: { provisions: 3 },
            then: [
              { do: { give: { provisions: -3 }, journal: "糧を炊いて、寒い夜をしのいだ。" } },
              { s: N, t: "大鍋の湯気が、甲板の端まで流れていった。" },
            ],
          },
          {
            label: "何もしない",
            then: [
              { do: { give: { people: -2 }, journal: "寒い夜に何もせず、明け方に{do:people}人が母脚を降りた。" } },
              { s: "sayo", t: "{done:people}人、明け方に降りた。この先の峠は越えられないって。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_ledger",
    bg: "camp",
    span: "beforePass",
    cast: [],
    when: { day: 11 },
    weight: 3,
    steps: [
      { s: N, t: "サヨが、灯の下で渡りの帳面を開いている。頁の端は塩で固くなっていた。" },
      { s: "sayo", t: "先導。毎晩、一行だけ書いてる。今日、何を数えたか。" },
      { s: "sayo", t: "今夜はあなたが書いて。峠の前に、先導の字を一つ残しておきたいの。" },
      {
        choice: [
          {
            label: "「人を数えた」と書く",
            then: [
              { do: { set: { ledger_people: true }, journal: "渡りの帳面に「人を数えた」と書いた。" } },
              { s: "sayo", t: "……そう。じゃあ、明日の朝も数えて。一人も間違えないように。" },
            ],
          },
          {
            label: "「殻を数えた」と書く",
            then: [
              { do: { set: { ledger_shells: true }, journal: "渡りの帳面に「殻を数えた」と書いた。" } },
              { s: "sayo", t: "殻が無ければ、人は峠で止まる。……分かってる。分かってて、少し寂しいだけ。" },
            ],
          },
          {
            label: "「潮を数えた」と書く",
            then: [
              { do: { set: { ledger_tide: true }, journal: "渡りの帳面に「潮を数えた」と書いた。" } },
              { s: "jin", t: "正直な字だ。毎晩、皆が一番数えてるのはそれだからな。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_gather",
    bg: "camp",
    span: "beforePass",
    cast: [],
    when: { all: [{ day: 13 }, { reached: "bridge" }] },
    weight: 5,
    steps: [
      { s: N, t: "峠の方角の白い岩肌に、昨日まで無かった影がいくつも立っている。" },
      {
        if: { flag: "mio_joined" },
        then: [{ s: "mio", t: "潮守だよ。峠に集まってきてる。……この遅れなら、門の前の番人は{term:lateKeepers}体増える。" }],
        else: [{ s: "jin", t: "潮守だ。峠に集まってきている。……この遅れなら、門の前の番人は{term:lateKeepers}体増える。" }],
      },
      { s: "jin", t: "急ぐなら荷を軽くしろ。母脚が軽ければ、潮は寄りにくい。" },
      {
        choice: [
          {
            label: "一番重い予備の部品を斜面へ落とす",
            if: { spare: true },
            then: [
              {
                do: {
                  dropHeaviest: true,
                  journal: "峠に潮守が集まりだしたのを見て、一番重い予備を落とした。",
                },
              },
              { s: N, t: "部品は白い斜面で一度跳ねて、見えなくなった。" },
              { s: "jin", t: "惜しいと思うなら、峠で取り返せ。" },
            ],
          },
          {
            label: "荷はそのままで進む",
            then: [{ s: "jin", t: "なら峠では、門の前の番人から片づけろ。殻が門に着く前にな。" }],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_sprout",
    bg: "camp",
    span: "beforePass",
    cast: [],
    when: { relic: "seeds" },
    weight: 4,
    steps: [
      { s: N, t: "朝、寺の種の箱の隙間から、薄い緑がのぞいていた。夜露が箱の底に溜まったらしい。" },
      { s: "jin", t: "一粒、芽を出しやがった。百年眠ってた種がな。" },
      { s: "sayo", t: "このままだと、箱の中で枯れる。鉢に移して水をやれば、峠まで保つかもしれない。" },
      { s: "jin", t: "水は糧と同じ樽から汲む。芽一本に、糧{do:provisions}つ分の水を吸わせることになる。" },
      {
        choice: [
          {
            label: "鉢に移して水をやる",
            if: { provisions: 2 },
            then: [
              { do: { give: { provisions: -2 }, set: { sprout: true }, journal: "寺の種が一粒芽を出し、鉢に移して水をやった。" } },
              { s: N, t: "鉢は甲板の、一番風の当たらない隅に置かれた。子どもたちが代わる代わる覗きに来た。" },
            ],
          },
          {
            label: "箱を乾かして閉じる",
            then: [{ do: { journal: "芽を出した種の箱を乾かして閉じた。" } }, { s: "jin", t: "眠らせておけ。起きるのは、土の上でいい。" }],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_tidebook",
    bg: "camp",
    span: "beforePass",
    cast: [],
    when: { visited: "lighthouse" },
    weight: 4,
    steps: [
      { s: N, t: "ジンが、潮見の帳面から写した数字を、灯の下で並べ直している。" },
      { s: "jin", t: "五十年ぶんの潮の速さと、その年に通った渡りの殻の数だ。……並べると、同じ形になる。" },
      { s: "jin", t: "殻を多く運んだ年ほど、潮が速い。母脚が重いと潮が寄るのは、甲板の誰もが知ってる。だが、これは年ごとの話だ。" },
      { s: "jin", t: "皆に話せば、殻を降ろせと言う者が出る。殻を降ろせば、峠は越えられん。" },
      {
        choice: [
          {
            label: "皆に話す",
            then: [
              { do: { journal: "潮見の帳面の数字を、甲板の皆に話した。" } },
              { s: N, t: "甲板は長いこと静かだった。それから、誰かが小さく言った。それでも殻が無ければ、峠で死ぬ。" },
              { s: "sayo", t: "知ったうえで選ぶほうがいい。……わたしはそう思う。" },
            ],
          },
          {
            label: "峠を越えるまで伏せておく",
            then: [
              { do: { set: { hid_tidebook: true }, journal: "潮見の帳面の数字を、峠を越えるまで伏せておくことにした。" } },
              { s: "jin", t: "分かった。帳面は俺の寝床の下だ。……峠の向こうで、もう一度並べ直す。" },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_stonemap",
    bg: "camp",
    span: "beforePass",
    cast: ["haru"],
    when: { all: [{ relic: "sleepers" }, { not: { flag: "pass_scouted" } }] },
    weight: 4,
    steps: [
      { s: N, t: "ハルが、甲板に寝かせた石の子の指の間から覗く紙を、灯で照らしている。" },
      { s: "haru", t: "これ、峠の絵だよ。西の口に門が描いてある。門の前に、丸がふたつ。" },
      { s: "jin", t: "番人の立つ場所だ。前の渡りは、それを知ってて峠に向かった。……そして、ここで石になった。" },
      { s: "haru", t: "写していい？ 一晩かかるけど。灯を点けっぱなしにする。" },
      {
        choice: [
          {
            label: "一晩かけて写させる（今夜は部位が直らない。峠の番人の位置が分かる）",
            then: [
              {
                do: {
                  set: { pass_scouted: true, no_repair_tonight: true },
                  journal: "石の子が握っていた峠の絵を、ハルが一晩かけて写した。",
                },
              },
              { s: N, t: "夜明けに、写しの端に小さな字が足されていた。ありがとう、と。" },
              { s: "haru", t: "……返す相手、いないけどさ。書いておきたかったんだ。" },
            ],
          },
          {
            label: "写さずにおく",
            then: [{ s: "haru", t: "……うん。これは、この子が握って持っていくものだもんね。" }],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ev_sou",
    bg: "camp",
    span: "beforePass",
    cast: ["sou"],
    when: { all: [{ day: 4 }, { not: { seated: "sou" } }] },
    weight: 2,
    steps: [
      { s: "sou", t: "先導。……俺の乗る殻が無い。乗る殻が無い乗り手は、ただの重さだ。" },
      { s: "jin", t: "胴と脚が揃えば、甲板で組める。拾ってこい。" },
      { s: "sou", t: "次の戦場で胴を見つけたら、真っ先に知らせてくれ。組むのは俺も手伝う。" },
      { end: "hub" },
    ],
  },
];
