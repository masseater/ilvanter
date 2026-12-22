import type { Scene } from "../core/story.ts";

const N = "narr";

const list: Scene[] = [
  {
    id: "opening",
    bg: "outpost",
    steps: [
      { s: N, t: "東の海から、白潮が来る。" },
      { s: N, t: "触れたものを白い石に変えながら、潮はゆっくりと陸を西へ這い上がる。" },
      { s: N, t: "人は町を背負って歩き、潮より先へ逃げ続けてきた。" },
      { s: N, t: "七番渡り。母脚ヨナの背に暮らす、三十八人の町。" },
      { s: "haru", t: "先導、聞こえる？ 潮見の鐘が鳴ってる。予定より七日も早い。" },
      { s: "jin", t: "母脚はもう脚を上げた。西の端まで下がってこい。待てるのは潮が何列か進むまでだ。" },
      { s: "haru", t: "作業小屋にロクが残ってる。……拾っていけるよね？" },
      { battle: "outpost" },
      {
        if: { flag: "saved_roku" },
        then: [
          { s: "roku", t: "……すまねえ。殻の腕の中で死ぬところだった。" },
          { s: "haru", t: "重かったよ。次は自分で走って。" },
        ],
        else: [
          { s: "haru", t: "ロクは……。" },
          { s: "jin", t: "数えるのは後だ。歩け。" },
          { do: { set: { lost_roku: true }, journal: "前哨の作業員ロクを置いてきた。" } },
        ],
      },
      { s: "sayo", t: "前哨はもう取り戻せない。西へ渡る。いつも通り、積めるものだけ積んで。" },
      { s: "jin", t: "先導、甲板へ来い。殻の継ぎ方を見せる。" },
      { do: { journal: "白潮が早く来た。七番渡りは東の縁を発った。" } },
      { end: "hub" },
    ],
  },
  {
    id: "opening2",
    bg: "outpost",
    steps: [
      { s: N, t: "東の海から、白潮が来る。" },
      { s: N, t: "七番渡りは、また同じ朝を迎えた。" },
      { s: "haru", t: "先導、潮見の鐘が……。なんだろ、前にもこの朝を見た気がする。" },
      { s: "jin", t: "母脚は脚を上げた。下がってこい。……それと先導、南の旧道を覚えてるか。昔の渡りが使った道だ。" },
      { battle: "outpost" },
      {
        if: { flag: "saved_roku" },
        then: [{ s: "roku", t: "……助かった。今度は間に合ったな。" }],
        else: [{ s: "haru", t: "ロク……。" }, { do: { set: { lost_roku: true } } }],
      },
      { s: "sayo", t: "西へ渡る。積めるものだけ積んで。" },
      { do: { set: { knows_oldroad: true }, journal: "二度目の朝。南の旧道のことを思い出した。" } },
      { end: "hub" },
    ],
  },
  {
    id: "quarry",
    bg: "quarry",
    steps: [
      { s: "jin", t: "枯れ谷の採掘場に、古い胴が埋まってると聞いた。胴があれば、もう一機組める。" },
      { s: "haru", t: "野盗が先に来てる。旗が見えるよ。" },
      { s: "jin", t: "胴は重い。誰が担ぐか、先に決めておけ。" },
      { battle: "quarry" },
      { if: { flag: "done_quarry" }, then: [{ s: "jin", t: "持ち帰ったものは甲板で見る。胴と脚が揃えば、新しい殻が立つ。" }] },
      { end: "hub" },
    ],
  },
  {
    id: "spring",
    bg: "spring",
    steps: [
      { s: "sayo", t: "湧き水だ。樽を満たせる。" },
      { do: { give: { provisions: 10 }, journal: "湧き水で糧を積み増した。" } },
      { s: "sayo", t: "子どもたちを水に浸からせてやりたい。……一日、休めるか？" },
      {
        choice: [
          {
            label: "一日休む（潮が1日分近づく。負傷が癒え、糧＋4）",
            then: [
              { do: { days: 1, give: { provisions: 4 }, set: { rested_spring: true } } },
              { s: "sayo", t: "ありがとう。皆、久しぶりに笑ってた。" },
            ],
          },
          { label: "すぐに発つ", then: [{ s: "sayo", t: "……そうね。潮は待たない。" }] },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "oldroad",
    bg: "quarry",
    steps: [
      { s: "jin", t: "旧道だ。昔の渡りの祠がある。……白い足跡が新しい。" },
      { s: "haru", t: "潮守？ こんなところまで。" },
      { battle: "oldroad" },
      {
        if: { flag: "got_letter" },
        then: [
          { s: "sayo", t: "この手紙……妹の字だ。" },
          { s: N, t: "『姉さんへ。潮は殻を追う。殻を運ぶ限り、潮は渡りを追い続ける。峠で待つ。――エダ』" },
          { s: "sayo", t: "エダは十年前、潮に置いてきた。……生きているはずがない。" },
          { do: { set: { knows_pressure: true }, journal: "旧道の祠で、エダの手紙を見つけた。" } },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "elm",
    bg: "village",
    steps: [
      { s: "elder", t: "渡りの方か。……頼みがある。子と年寄りを、西へ連れて行ってくれまいか。" },
      { s: "elder", t: "我らは残る。潮が来るまで、ここで掘る。掘った殻を売らねば、冬は越せん。" },
      { s: "sayo", t: "八人。糧の減りが、一日に一つ増える。" },
      {
        choice: [
          {
            label: "連れて行く（人＋8、糧の消費が増える）",
            then: [
              { do: { give: { people: 8 }, join: "tou", set: { took_refugees: true }, journal: "ニレの集落の八人を乗せた。" } },
              { s: "tou", t: "トウです。殻の継ぎ方なら、少し分かります。……乗せてください。" },
            ],
          },
          {
            label: "断り、糧を分ける（糧−6）",
            then: [
              { do: { give: { provisions: -6 }, set: { refused_refugees: true }, journal: "ニレの集落に糧を分け、人は乗せなかった。" } },
              { s: "elder", t: "……恩に着る。" },
            ],
          },
          {
            label: "断る",
            then: [
              { do: { set: { refused_refugees: true, cold: true }, journal: "ニレの集落の頼みを断った。" } },
              { s: "elder", t: "そうか。渡りも楽ではないな。" },
            ],
          },
        ],
      },
      { s: "mio", t: "あんたたち、西へ行くんだろ。あたしの殻、脚がいかれてる。" },
      { s: "mio", t: "直してくれたら、峠まで道案内する。斥候は得意なんだ。" },
      {
        choice: [
          {
            label: "資材6で直す（ミオと機体が加わる）",
            if: { scrap: 6 },
            then: [
              {
                do: {
                  give: { scrap: -6 },
                  join: "mio",
                  frame: {
                    name: "ヒバリ",
                    parts: { core: "core_std", legs: "legs_light", armR: "arm_rifle", armL: "arm_hook", back: "back_boost" },
                    pilot: "mio",
                  },
                  set: { mio_joined: true },
                  journal: "斥候のミオが加わった。",
                },
              },
              { s: "mio", t: "話が早い。よろしく、先導。" },
            ],
          },
          { label: "断る", then: [{ s: "mio", t: "ふうん。じゃ、峠で会えたらね。" }] },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "marsh",
    bg: "marsh",
    steps: [
      { s: "haru", t: "沼に白化獣が溜まってる。潮に追われてきたんだ。" },
      { s: "jin", t: "獣は潮の縁から湧く。長居するな。沈んだ箱は糧のはずだ。" },
      { battle: "marsh" },
      { end: "hub" },
    ],
  },
  {
    id: "ambush",
    bg: "road",
    steps: [
      { s: "haru", t: "切り通しの上に野盗。荷車に積んであるの、あれ……殻の心臓じゃない？" },
      { s: "jin", t: "まだ脈がある。母脚に繋げば、もっと積める。……重いぞ。積載6だ。" },
      { battle: "ambush" },
      { end: "hub" },
    ],
  },
  {
    id: "shrine",
    bg: "quarry",
    steps: [
      { s: "jin", t: "祠の床の下で、殻の心臓が脈打ってる。母脚に繋げば、もっと積めるようになる。" },
      { s: "haru", t: "野盗も嗅ぎつけてる。……重砲持ちがいるよ。" },
      { battle: "heart" },
      { end: "hub" },
    ],
  },
  {
    id: "night",
    bg: "camp",
    steps: [
      { s: N, t: "その夜、潮が跳ねた。" },
      { if: { relic: "heart" }, then: [{ do: { tide: 1.5 } }], else: [{ do: { tide: 0.8 } }] },
      { s: "sayo", t: "東の空が白い。……潮が、一晩で二日分進んだ。" },
      {
        if: { flag: "took_refugees" },
        then: [{ s: "tou", t: "村が……みんな、まだ掘ってたのに。" }],
        else: [{ s: "haru", t: "ニレの集落、もう見えない。" }],
      },
      { s: "jin", t: "潮は殻を追う。古い殻が多いほど、潮はそこへ寄る。……昔の渡りの記録にあった。迷信だと思ってた。" },
      {
        if: { relic: "heart" },
        then: [
          { s: "jin", t: "心臓だ。あれを積んでから、潮の足が速い。" },
          { s: "sayo", t: "捨てるか、積むか。決めるのは先導だ。" },
          {
            choice: [
              {
                label: "心臓を積んだまま行く（積める量は多いが、潮が速い）",
                then: [
                  { do: { set: { heart_kept: true }, journal: "潮を呼ぶと知りながら、殻の心臓を積んだ。" } },
                  { s: "jin", t: "分かった。脚は軽くなる。その分、急げ。" },
                ],
              },
              {
                label: "心臓を谷へ捨てる（潮は遅くなるが、積める量が減る）",
                then: [
                  { do: { drop: "heart", set: { heart_dropped: true }, journal: "殻の心臓を谷に捨てた。" } },
                  { s: "haru", t: "……もったいない。でも、正しいと思う。" },
                ],
              },
            ],
          },
        ],
        else: [{ s: "jin", t: "心臓は野盗が持っていった。それでも、これだ。" }],
      },
      { s: "sayo", t: "甲板の殻も同じこと。持ち帰るほど、潮は近づく。……これからは、それを数えて歩く。" },
      { do: { set: { knows_pressure: true } } },
      { end: "hub" },
    ],
  },
  {
    id: "bridge",
    bg: "river",
    steps: [
      { s: "mio", t: "白瀬川の鉄橋。渡りきれば峠は目の前だよ。" },
      { s: "jin", t: "橋は潮が触れた所から崩れる。立ち止まるな。" },
      { battle: "bridge" },
      { end: "hub" },
    ],
  },
  {
    id: "cliff",
    bg: "cliff",
    steps: [
      { s: "sayo", t: "崖の旧道は狭い。母脚の脚を一本ずつ運ぶしかない。" },
      { s: "jin", t: "二日かかる。その間、潮は休まない。" },
      { s: N, t: "母脚は崖にしがみつくように歩いた。" },
      { do: { journal: "崖の旧道を二日かけて越えた。" } },
      { end: "hub" },
    ],
  },
  {
    id: "pass",
    bg: "pass",
    steps: [
      { s: N, t: "塩の峠。白い岩の間から、白い殻機が降りてくる。" },
      { s: "eda", t: "七番渡り。……まだ殻を背負って歩いているのね。" },
      { s: "sayo", t: "……エダ？" },
      { s: "eda", t: "姉さん。潮はあなたたちを追ってるんじゃない。あなたたちが運んでいるものを追ってるの。" },
      { s: "eda", t: "置いていきなさい。全部。" },
      {
        if: { flag: "got_letter" },
        then: [
          {
            choice: [
              {
                label: "手紙を読み上げる",
                then: [
                  { s: "sayo", t: "『峠で待つ』。あなたが書いたのよ、エダ。" },
                  { s: "eda", t: "……読んだのね。なら、角は一度だけ鳴らす。それで越えられなければ、それまで。" },
                  { do: { set: { eda_hesitates: true } } },
                ],
              },
              { label: "黙って構える", then: [] },
            ],
          },
        ],
      },
      { s: "jin", t: "あの角だ。あれが鳴ると、潮が寄ってくる。折れば止まるはずだ。" },
      { battle: "pass" },
      {
        if: { flag: "saved_eda" },
        then: [
          { s: "sayo", t: "……生きてた。" },
          { s: "eda", t: "石の中でも、夢は見る。……峠の向こうの森で、潮守が待ってる。" },
          { s: "eda", t: "姉さん。わたしを運んだ分、潮はまた近づくわよ。" },
          { do: { journal: "白蛇の乗り手エダを連れ帰った。" } },
        ],
        else: [
          {
            if: { flag: "serpent_down" },
            then: [
              { s: "haru", t: "白い殻の乗り手……潮に残ったまま。" },
              { s: "sayo", t: "……あれは、妹だった。" },
              { do: { journal: "白蛇の乗り手を峠に残した。" } },
            ],
            else: [
              { s: N, t: "背後で、角の音が遠ざかっていく。" },
              { s: "eda", t: "また会う。殻を捨てる気になったら。" },
              { do: { journal: "白蛇を振り切って峠を越えた。" } },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "demo_end",
    bg: "forest",
    steps: [
      { s: N, t: "七番渡りは、塩の森の縁に着いた。" },
      { s: N, t: "白い木々の間に、石になった人影が立っている。どれも西を向いていた。" },
      {
        if: { flag: "saved_eda" },
        then: [
          { s: "eda", t: "ここが潮守の森。石になった人たちは、眠っているだけ。" },
          { s: "eda", t: "起こせるのよ。殻と引き換えなら。" },
        ],
        else: [{ s: "haru", t: "……ねえ、あの石。今、こっちを向かなかった？" }],
      },
      { s: "sayo", t: "数えて。人を。糧を。殻を。……ここからが本当の渡りよ。" },
      { s: N, t: "第一章　渡り　了" },
      { end: "demoEnd" },
    ],
  },
];

export const SCENES: Record<string, Scene> = Object.fromEntries(list.map((s) => [s.id, s]));

export function scene(id: string): Scene {
  const s = SCENES[id];
  if (!s) throw new Error(`scene ${id}`);
  return s;
}
