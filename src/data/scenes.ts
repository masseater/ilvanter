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
      { s: N, t: "七番渡り。母脚ヨナの背に暮らす、{people}人の町。" },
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
      { s: N, t: "振り返ると、前哨の見張り塔が白く固まっていくところだった。" },
      { s: "haru", t: "塔の鐘、まだ揺れてる。……石になっても、揺れるんだね。" },
      { s: "sayo", t: "前哨はもう取り戻せない。西へ渡る。いつも通り、積めるものだけ積んで。" },
      { s: "sayo", t: "糧も資材も、前哨から持ち出せた分しかない。人は……数え直す。" },
      { s: "jin", t: "先導、甲板へ来い。殻の継ぎ方を見せる。壊れた腕は外して、使える腕に替えられる。" },
      { s: "jin", t: "ソウの殻はまだ組めておらん。胴と脚が手に入れば、甲板で一機立つ。" },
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
      {
        if: { flag: "echo_sou" },
        then: [
          { s: "jin", t: "倉の奥に、組みかけの殻が一機ある。胴も脚も継いである。……誰が組んだ。俺の継ぎ方だ。" },
          { s: "sou", t: "乗る。今度は、峠で置いていかれる側にはならない。" },
          { do: { journal: "前哨の倉に、組みかけの殻が残っていた。ソウが乗った。" } },
        ],
      },
      { battle: "outpost" },
      {
        if: { flag: "saved_roku" },
        then: [{ s: "roku", t: "……助かった。今度は間に合ったな。" }],
        else: [{ s: "haru", t: "ロク……。" }, { do: { set: { lost_roku: true } } }],
      },
      {
        if: { flag: "echo_oto" },
        then: [
          { s: "oto", t: "渡りか。……おかしなものだ。この朝の潮の縁は、もう帳面に書いてある。" },
          { s: "oto", t: "灯台で待つ気になれなかった。前にも、お前さんたちに拾われた気がしてな。乗せてくれ。" },
          {
            do: {
              give: { people: 1 },
              rescue: "潮見のオト",
              set: { knows_pressure: true, took_oto: true },
              journal: "潮見のオトが、灯台ではなく前哨で待っていた。潮の速さの内訳が分かる。",
            },
          },
        ],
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
      { s: "haru", t: "野盗が先に来てる。背嚢だけ背負った運び屋がいる。……胴を担いで逃げる気だ。" },
      {
        s: "jin",
        t: "運び屋は撃ち返さん。だが胴を抱えたら盤の端へ走る。担がれる前に落とせ。胴は重い。こっちが誰で担ぐかも、先に決めておけ。",
      },
      { battle: "quarry" },
      {
        if: { all: [{ alive: "sou" }, { hasPart: "core_old" }] },
        then: [{ s: "sou", t: "胴が手に入ったなら、俺の殻が組める。……組めるよな、ジン。" }],
        else: [
          {
            if: { alive: "sou" },
            then: [{ s: "sou", t: "胴は野盗の荷車か。……俺の殻は、また先だな。" }],
          },
        ],
      },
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
      { s: "sayo", t: "子どもたちを水に浸からせてやりたい。……{do:days}日、休めるか？" },
      {
        choice: [
          {
            label: "{do:days}日休む（負傷が癒え、湧き水で糧が増える）",
            then: [
              { do: { days: 1, give: { provisions: 9 }, set: { rested_spring: true } } },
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
      { s: "sayo", t: "{do:people}人。乗せれば、糧は一日に{eat:0}つずつ減っていく。" },
      {
        if: { flag: "echo_elm" },
        then: [
          { s: "elder", t: "……妙だな。お前さんらの顔を、前にも見送った気がする。子らが、もう荷をまとめておる。" },
          { s: "tou", t: "干し芋と麦、運べるだけ持ちました。自分たちの分は自分たちで運びます。" },
        ],
      },
      {
        choice: [
          {
            label: "連れて行く",
            then: [
              { if: { flag: "echo_elm" }, then: [{ do: { give: { provisions: 10 } } }] },
              {
                do: {
                  give: { people: 8 },
                  join: "tou",
                  set: { took_refugees: true },
                  rescue: "ニレの集落の人々（{#do:people}人）",
                  journal: "ニレの集落の{do:people}人を乗せた。",
                },
              },
              { s: "tou", t: "トウです。殻の継ぎ方なら、少し分かります。……乗せてください。" },
            ],
          },
          {
            label: "断り、糧を分ける",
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
            label: "資材で脚を直す",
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
      {
        if: { alive: "haru" },
        then: [
          { s: "haru", t: "獣って、潮から逃げてるの？ それとも潮と一緒に来てるの？" },
          { s: "jin", t: "どっちもだ。潮に追われ、潮の匂いを運ぶ。倒し損ねた獣は、こっちの居所を潮に教える。" },
        ],
        else: [{ s: "jin", t: "獣は潮に追われ、潮の匂いを運ぶ。倒し損ねた獣は、こっちの居所を潮に教える。" }],
      },
      { s: N, t: "沼の東には葦原が広がり、西へまっすぐ浅瀬が続いている。" },
      {
        choice: [
          {
            label: "浅瀬をまっすぐ渡る（獣が皆こちらへ寄ってくる）",
            then: [{ do: { set: { marsh_reeds: false } } }],
          },
          {
            label: "葦原を回り込む（大きな獣を{foes:marsh.beast}頭やり過ごせる。潮が{term:marshHaste}番早く来る）",
            then: [{ do: { set: { marsh_reeds: true } } }, { s: "jin", t: "葦は足を取る。潮の縁から目を離すな。" }],
          },
        ],
      },
      { battle: "marsh" },
      { s: "haru", t: "獣の体、触ると冷たい。石になりかけてるみたい。" },
      { s: "jin", t: "持ち帰るなよ。あれは殻じゃない。潮の欠片だ。" },
      { end: "hub" },
    ],
  },
  {
    id: "ambush",
    bg: "road",
    steps: [
      {
        if: { alive: "haru" },
        then: [{ s: "haru", t: "切り通しの上に野盗。荷車に積んであるの、あれ……殻の心臓じゃない？" }],
        else: [{ s: N, t: "切り通しの上に野盗。荷車の上で、殻の心臓がまだ脈を打っている。" }],
      },
      { s: "jin", t: "まだ脈がある。母脚に繋げば、もっと積める。……重いぞ。積載{relic:heart}だ。" },
      { s: "sayo", t: "野盗も渡りの成れの果てよ。荷を奪われた渡りは、奪う側に回る。" },
      { s: "haru", t: "両側の尾根に長銃。……でも、あれは懐に入られたら撃てないはず。" },
      { battle: "ambush" },
      {
        if: { relic: "heart" },
        then: [
          { s: "jin", t: "繋いだ。母脚の背骨が、久しぶりに鳴ってる。" },
          {
            if: { alive: "haru" },
            then: [
              { s: "haru", t: "甲板が広くなった気がする。……もっと拾えるね。" },
              { s: "jin", t: "拾えるな。拾えるだけ、重くなる。" },
            ],
            else: [{ s: "jin", t: "甲板は広くなった。拾えるだけ、重くなるがな。" }],
          },
        ],
        else: [
          { s: "haru", t: "心臓、持ち帰れなかった。" },
          { s: "sayo", t: "命があれば、次がある。" },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "shrine",
    bg: "quarry",
    steps: [
      { s: "jin", t: "祠の床の下で、殻の心臓が脈打ってる。母脚に繋げば、もっと積めるようになる。" },
      { s: "haru", t: "野盗も嗅ぎつけてる。……重砲持ちがいるよ。" },
      { s: "jin", t: "重砲は一発ごとに構え直す。撃った後の隙に詰めろ。" },
      { battle: "heart" },
      {
        if: { relic: "heart" },
        then: [
          { s: "jin", t: "祠の主がこれを守ってた理由が分かる。……殻の心臓は、潮の底の音を覚えてる。" },
          { s: "sayo", t: "気味の悪いことを言わないで。積めるものは積む。それが渡りよ。" },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "yard",
    bg: "road",
    steps: [
      { s: "jin", t: "操車場の西の倉に、母脚の替えの関節が眠ってる。古い渡りが置いていったものだ。" },
      { s: "jin", t: "あれを継げば、甲板にもう少し積める。……ただし重いぞ。担げば足が鈍る。" },
      { s: "haru", t: "倉の前に重砲。線路の上の貨車が、ちょうどいい壁になりそう。" },
      { s: "jin", t: "北の線路に運び屋もいる。あいつは関節を狙ってる。担がれたら、倉まで来た意味が無い。" },
      { battle: "yard" },
      {
        if: { relic: "joint" },
        then: [
          { s: "jin", t: "継いだ。母脚の右の三番脚が、やっと真っ直ぐ伸びる。甲板に積める量が増えたぞ。" },
          { do: { journal: "操車場から母脚の替えの関節を持ち帰り、積める量が増えた。" } },
        ],
        else: [{ s: "jin", t: "関節は倉に置いたままか。……まあいい。命の方が軽くて済む。" }],
      },
      {
        if: { flag: "saved_yui" },
        then: [{ s: "haru", t: "信号小屋の子、ユイっていうんだって。旗の振り方なら誰にも負けないって。" }],
      },
      { end: "hub" },
    ],
  },
  {
    id: "lighthouse",
    bg: "spring",
    steps: [
      { s: N, t: "干潟を見下ろす崖の上に、潮見の灯台が立っていた。灯は消え、窓に帳面が積み上がっている。" },
      {
        if: { flag: "took_oto" },
        then: [
          { s: "oto", t: "わしの灯台だ。……空っぽだと、こんなに小さいか。" },
          { s: "oto", t: "測潮器は置いてきた。わしはもう母脚の上で測る。持っていけ。" },
          {
            choice: [
              {
                label: "測潮器を外して積む（背に付ければ{#sight:back_gauge}番先の潮が見える）",
                then: [{ do: { part: { def: "back_gauge", hp: 3 }, journal: "空の灯台から、オトの測潮器を外して積んだ。" } }],
              },
              { label: "置いていく", then: [{ s: "oto", t: "そうか。灯台にも、目は残しておくか。" }] },
            ],
          },
        ],
        else: [
          { s: "oto", t: "渡りか。……五十年、潮の縁を測ってきた。今年の潮は、去年より速い。" },
          { s: "oto", t: "妙なことがある。殻を運ぶ渡りが通った年ほど、潮が速い。偶然か、そうでないか。" },
          { s: "jin", t: "……爺さん、その帳面を見せてくれ。" },
          { s: "sayo", t: "灯台を離れる気はないの？ 西へ行けば、まだ測るものはあるわ。" },
          {
            choice: [
              {
                label: "潮見のオトを乗せる（母脚の画面に潮の速さの内訳が出る）",
                then: [
                  {
                    do: {
                      give: { people: 1 },
                      rescue: "潮見のオト",
                      set: { knows_pressure: true, took_oto: true },
                      journal: "潮見のオトを乗せた。潮の速さの内訳が分かるようになった。",
                    },
                  },
                  { s: "oto", t: "帳面ごと連れて行け。潮の速さは、積んだ殻の重さで決まる。それを確かめに行く。" },
                ],
              },
              {
                label: "測潮器を譲ってもらう（背に付ければ{#sight:back_gauge}番先の潮が見える）",
                if: { provisions: 6 },
                then: [
                  { do: { give: { provisions: -6 }, part: { def: "back_gauge", hp: 3 }, journal: "潮見の灯台で、測潮器を糧と換えた。" } },
                  { s: "oto", t: "わしの目の代わりだ。大事に使え。" },
                ],
              },
              { label: "礼を言って発つ", then: [{ s: "oto", t: "潮は待たん。行け。" }] },
            ],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "night",
    bg: "camp",
    steps: [
      { s: N, t: "その夜、潮が跳ねた。" },
      {
        if: { all: [{ relic: "heart" }, { margin: 2.5 }] },
        then: [{ do: { tide: 1.5 } }, { s: "sayo", t: "東の空が白い。……潮が、一晩で{#done:tide}日分進んだ。" }],
        else: [
          {
            if: { all: [{ not: { relic: "heart" } }, { margin: 1.8 }] },
            then: [{ do: { tide: 0.8 } }, { s: "sayo", t: "東の空が白い。……潮が、一晩で{#done:tide}日分進んだ。" }],
            else: [
              { do: { tideMargin: 1 } },
              { s: "sayo", t: "東の空が白い。……潮が、母脚の最後尾から{done:tideMargin}日のところまで寄せた。" },
            ],
          },
        ],
      },
      { s: "jin", t: "最後尾が叩かれた！ 樽も工具も、子どもまで窪地に落ちてる。潮守が上がってくるぞ！" },
      { battle: "hollow" },
      {
        if: { flag: "saved_nana" },
        then: [{ s: "sayo", t: "ナナは無事。……膝をすりむいただけ。" }],
        else: [
          { s: "sayo", t: "ナナが……戻らなかった。" },
          { do: { give: { people: -1 }, set: { lost_nana: true }, journal: "跳ねた潮の夜、甲板の子ナナを窪地に置いてきた。" } },
        ],
      },
      { s: "haru", t: "潮守、荷にも人にも見向きしなかった。まっすぐ殻に来た。" },
      {
        if: { flag: "took_refugees" },
        then: [{ s: "tou", t: "村が……みんな、まだ掘ってたのに。" }],
        else: [
          {
            if: { visited: "elm" },
            then: [{ s: "haru", t: "ニレの集落、もう見えない。" }],
            else: [{ s: "haru", t: "東の灯、ひとつも残ってない。寄らなかった集落も、今ごろは白い。" }],
          },
        ],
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
                  { s: "jin", t: "分かった。積める量は増えるが、潮も速くなる。急げ。" },
                ],
              },
              {
                label: "心臓を窪地に捨てていく（潮は遅くなるが、積める量が減る）",
                then: [
                  { do: { drop: "heart", set: { heart_dropped: true }, journal: "殻の心臓を窪地に捨てた。" } },
                  { s: "haru", t: "……もったいない。でも、正しいと思う。" },
                ],
              },
            ],
          },
        ],
        else: [{ s: "jin", t: "殻の心臓を積んでいなくても、これだ。" }],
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
      {
        if: { alive: "mio" },
        then: [{ s: "mio", t: "白瀬川の鉄橋。渡りきれば峠は目の前だよ。" }],
        else: [{ s: "haru", t: "白瀬川の鉄橋。渡りきれば、峠はすぐそこ。" }],
      },
      { s: "jin", t: "橋は潮が触れた所から崩れる。立ち止まるな。" },
      {
        if: { alive: "mio" },
        then: [{ s: "mio", t: "向こう岸に野盗の見張り。橋の上は遮るものが無い。撃たれる前に渡るか、撃ち合ってから渡るか。" }],
        else: [{ s: "haru", t: "向こう岸に野盗の見張りがいる。橋の上には隠れるところが無いよ。" }],
      },
      { battle: "bridge" },
      { s: N, t: "背後で、鉄橋が白い粉になって川へ落ちた。" },
      {
        if: { alive: "mio" },
        then: [{ s: "mio", t: "これで、もう戻れない。……戻るつもりなんて無いけどさ。" }],
        else: [{ s: "haru", t: "もう戻れないね。……戻る場所も、もう無いけど。" }],
      },
      { end: "hub" },
    ],
  },
  {
    id: "cliff",
    bg: "cliff",
    steps: [
      { s: "sayo", t: "崖の旧道は狭い。母脚の脚を一本ずつ運ぶしかない。" },
      {
        if: { flag: "cliff_short" },
        then: [
          { s: "mio", t: "縄はできてる。脚を一本ずつ吊って、{term:cliffShort}日で越える。" },
          { s: "jin", t: "吊るのは俺の仕事だ。落としたら、母脚ごと谷底だがな。" },
        ],
        else: [
          { s: "jin", t: "{route:cliff}日かかる。その間、潮は休まない。" },
          { s: N, t: "一日目の昼、母脚の三本目の脚が、崩れた路肩を踏み抜いた。脚が宙に浮いたまま、母脚は傾いて止まった。" },
          { s: "jin", t: "下ろすまで母脚は進めん。殻で支えるか、荷を落として軽くするか、路肩を組み直すかだ。" },
          {
            choice: [
              {
                label: "殻で母脚の脚を支える（母脚は止まらないが、殻の脚が削れる）",
                then: [
                  { do: { wearLegs: 3, journal: "崖の旧道で、殻の脚で母脚を支えた。" } },
                  { s: "jin", t: "持ちこたえた。殻の膝は甲板で継げ。継ぐ前に戦えば、脚から折れるぞ。" },
                ],
              },
              {
                label: "予備の部位を谷へ落として軽くする（いちばん重い予備を捨てる）",
                if: { spare: true },
                then: [
                  { do: { dropHeaviest: true, journal: "崖の旧道で、予備の部位を谷へ落とした。" } },
                  { s: "sayo", t: "軽くなった。……落とした音が、まだ聞こえない。" },
                ],
              },
              {
                label: "止まって路肩を組み直す（半日かかる）",
                then: [
                  { do: { halfDay: true, journal: "崖の旧道で、半日かけて路肩を組み直した。" } },
                  { s: "sayo", t: "半日。帳面の潮の欄を、一つ書き換えないと。" },
                ],
              },
            ],
          },
          { s: N, t: "二日目。崖の下の線路に、古い列車が横倒しになっている。荷台に糧の箱が見え、縄を下ろせば届きそうだ。" },
          {
            choice: [
              {
                label: "縄で糧の箱を引き上げる（半日かかる）",
                then: [
                  { do: { halfDay: true, give: { provisions: 8 }, journal: "崖の下の列車から、縄で糧の箱を引き上げた。" } },
                  { s: "sayo", t: "{done:provisions}つ。峠の向こうで、これが効いてくる。" },
                ],
              },
              {
                label: "見送って進む",
                then: [{ s: "jin", t: "荷台の殻まで欲しいなら、殻で下りて漁るしかない。甲板から出られる。" }],
              },
            ],
          },
        ],
      },
      { s: N, t: "母脚は崖にしがみつくように歩いた。" },
      {
        if: { flag: "cliff_short" },
        then: [{ do: { journal: "崖の旧道を、脚を吊って{term:cliffShort}日で越えた。" } }],
        else: [{ do: { journal: "崖の旧道を{route:cliff}日かけて越えた。" } }],
      },
      { end: "hub" },
    ],
  },
  {
    id: "ashinn",
    bg: "village",
    steps: [
      { s: N, t: "灰の宿場。三年前に潮に呑まれた五番渡りの生き残りが、街道の脇に宿を開いている。" },
      { s: "matsu", t: "渡りかい。荷を見せな。殻の部位なら、糧と換えてやるよ。" },
      { s: "jin", t: "足元を見やがる。……だが、甲板が軽くなれば潮は遅れる。窪地で見ただろう。" },
      { s: "sayo", t: "糧は峠の向こうまで持たせたい。部位は、組めば殻になる。どちらも惜しい。" },
      {
        choice: [
          {
            label: "予備の部位をすべて糧に換える（部位ごとに糧＋{#do:sellSpares}。甲板が軽くなる）",
            if: { spare: true },
            then: [
              { do: { sellSpares: 4, journal: "灰の宿場で、予備の部位をすべて糧に換えた。" } },
              { s: "matsu", t: "いい目利きだね。重いものは、重く思う人が持てばいい。" },
            ],
          },
          {
            label: "資材を塩漬けの糧に換える",
            if: { scrap: 10 },
            then: [
              { do: { give: { scrap: -10, provisions: 12 }, journal: "灰の宿場で、資材を糧に換えた。" } },
              { s: "matsu", t: "資材は冬の薪にもなる。ありがたくもらうよ。" },
            ],
          },
          { label: "何も換えない", then: [{ s: "matsu", t: "峠の向こうで後悔しなさんな。" }] },
        ],
      },
      { s: "matsu", t: "裏の小屋に、五番渡りの最後の乗り手がいる。殻ごと連れて行ってくれって、毎日言ってるよ。" },
      { s: "kunugi", t: "クヌギだ。殻の名は鉄背。足は遅いが、荷はよく担ぐ。" },
      { s: "jin", t: "重い殻は潮を呼ぶ。……分かってて言ってるな。" },
      { s: "kunugi", t: "分かってる。五番渡りが呑まれたのも、それだ。それでも、こいつを置いていけば俺の渡りは終わる。" },
      {
        choice: [
          {
            label: "殻ごと迎える（クヌギと鉄背が加わる。殻が重く、潮が速まる）",
            then: [
              {
                do: {
                  join: "kunugi",
                  frame: {
                    name: "鉄背",
                    parts: { core: "core_old", legs: "legs_quad", armR: "arm_cannon", armL: "arm_shield" },
                    pilot: "kunugi",
                  },
                  set: { kunugi_shell: true },
                  journal: "五番渡りの乗り手クヌギを、殻の鉄背ごと迎えた。",
                },
              },
              { s: "kunugi", t: "恩に着る。鉄背は、もう二度と置いていかせない。" },
            ],
          },
          {
            label: "クヌギだけ乗せる（乗り手が加わる。殻は宿場に置いていく）",
            then: [
              { do: { join: "kunugi", set: { kunugi_alone: true }, journal: "クヌギだけを乗せ、殻の鉄背は宿場に置いてきた。" } },
              { s: N, t: "クヌギは鉄背の胴を一度だけ叩き、振り返らずに母脚の梯子を上った。" },
              { s: "kunugi", t: "……そうだな。それが、正しいんだろう。" },
            ],
          },
          {
            label: "断る",
            then: [{ do: { set: { left_kunugi: true } } }, { s: "kunugi", t: "なら、俺はここで潮を待つ。鉄背と一緒にな。" }],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "weir",
    bg: "river",
    steps: [
      { s: "haru", t: "川だ。堰の上なら渡れる。北と南に浅瀬もある。" },
      { s: "jin", t: "母脚は下流の渡し場で拾う。南西の筏まで行け。そこからしか乗れんぞ。" },
      { s: "haru", t: "渡し場に野盗がいる。筏を押さえて、渡し賃を取ってるみたい。" },
      { s: "sayo", t: "堰守の小屋に、まだ灯りがある。誰か残ってる。" },
      { s: N, t: "堰の水門は半ば開いている。閉じれば川の潮はしばらく止まるが、上流に浮かぶ糧の樽は流れてしまう。" },
      {
        choice: [
          {
            label: "水門を閉じる（戦場の潮が{term:weirDelay}番遅れて動く。上流の糧の樽は流される）",
            then: [{ do: { set: { weir_shut: true } } }, { s: "sayo", t: "樽は諦める。堰守さえ連れて帰れればいい。" }],
          },
          { label: "開けたまま渡る", then: [{ do: { set: { weir_shut: false } } }] },
        ],
      },
      { battle: "weir" },
      {
        if: { flag: "saved_kaya" },
        then: [
          { s: "kaya", t: "堰を守って三十年になる。……西へ行くのは、初めてだ。" },
          { s: "haru", t: "ようこそ、母脚へ。甲板は揺れるから、手すりを離さないでね。" },
        ],
        else: [{ s: "sayo", t: "堰守の小屋の灯りが、白く消えた。" }],
      },
      { end: "hub" },
    ],
  },
  {
    id: "tower",
    bg: "pass",
    steps: [
      { s: "haru", t: "尾根に古い見張り塔。野盗が籠もってる。塔の上には長銃。" },
      { s: "jin", t: "あの塔からは峠の中が見下ろせる。守りの位置が分かれば、白蛇の前で迷わずに済む。" },
      { s: "sayo", t: "塔を落としたら、帰りは北の尾根道よ。西の端じゃない。上り坂だから、荷を積みすぎないで。" },
      { battle: "tower" },
      {
        if: { relic: "chart" },
        then: [
          {
            s: "jin",
            t: "見取り図だ。峠の西の口に潮守が{term:chartKeepers}機、岩陰に伏せてる。……裏の岩棚から回れば、そいつとは顔を合わせずに済む。",
          },
          { do: { journal: "見張り塔で峠の見取り図を手に入れた。" } },
        ],
        else: [{ s: "haru", t: "見取り図は取れなかった。峠の中は、行ってみるしかないね。" }],
      },
      { end: "hub" },
    ],
  },
  {
    id: "procession",
    bg: "road",
    steps: [
      { s: N, t: "街道の脇に、石になった人の列が続いていた。老いも若きも、皆が西を向いている。" },
      { s: "sayo", t: "前の渡りよ。母脚が潮に追いつかれて、歩いて逃げた人たち。" },
      { s: "haru", t: "この子、何か握ってる。……紙だ。峠の絵が描いてある。" },
      { s: "jin", t: "石は重い。だが、潮の底では石になった者も眠っているだけだ、という古い話もある。" },
      {
        choice: [
          {
            label: "三人だけ甲板に載せる（半日かかる）",
            then: [
              {
                do: {
                  relic: "sleepers",
                  halfDay: true,
                  give: { provisions: -2 },
                  set: { carried_sleepers: true },
                  journal: "石の行列から三人を甲板に載せた。",
                },
              },
              { s: "sayo", t: "重くなるわ。……でも、ここに置いていくよりはいい。" },
              { s: "haru", t: "この子も一緒だよ。地図は、この子に持たせたままにする。" },
            ],
          },
          {
            label: "地図だけを借りていく",
            then: [
              { do: { relic: "chart", set: { took_chart: true }, journal: "石の行列の子から、峠の見取り図を借りた。" } },
              { s: "haru", t: "ごめんね。借りていくね。……返しに来るから。" },
            ],
          },
          {
            label: "手を合わせて先へ進む",
            then: [
              { do: { set: { prayed_procession: true } } },
              { s: "jin", t: "渡りは前にしか進めん。……だが、この列のことは帳面に書いておく。" },
            ],
          },
        ],
      },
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
                  { s: "eda", t: "……読んだのね。なら、角は{term:edaRings}度だけ鳴らす。それで越えられなければ、それまで。" },
                  { do: { set: { eda_hesitates: true } } },
                ],
              },
              { label: "黙って構える", then: [] },
            ],
          },
        ],
      },
      {
        if: { relic: "chart" },
        then: [{ s: "jin", t: "見取り図のとおりだ。西の口の岩陰の潮守は、裏の岩棚から回って避けた。" }],
      },
      {
        s: "jin",
        t: "あの角だ。あれが鳴ると、潮が寄ってくる。折れば止まるはずだ。……ふだんは胴の陰に畳んでいる。鳴らした次の番だけ持ち上がる。",
      },
      { s: "jin", t: "西の口も見ろ。塩が門になって塞いでいる。角が鳴るたびに立ち直るなら、角を折るか、門を砕いて駆け抜けるかだ。" },
      {
        s: "jin",
        t: "門を砕けば、あいつは怒って角を鳴らす。角を残したまま抜ければ、招かれた潮が母脚の最後尾に届く。……{term:hornToll}人は持っていかれる。",
      },
      { s: "haru", t: "人なら、門の隙間を抜けられる。……殻は無理ね。" },
      {
        if: { flag: "echo_horn" },
        then: [
          {
            if: { alive: "haru" },
            then: [{ s: "haru", t: "白蛇の背中、角の付け根に塩で継いだ跡がある。……あたしたち、前にあれを折った？" }],
            else: [{ s: N, t: "白蛇の背の角の付け根に、塩で継いだ跡がある。" }],
          },
          { s: "jin", t: "継いだ角は固い。折るなら前より手間だ。そのぶん門のほうが脆く見える。" },
        ],
        else: [
          {
            if: { flag: "echo_gate" },
            then: [
              { s: N, t: "西の口の塩の門は、前に見たときより厚く盛られている。" },
              { s: "jin", t: "門から抜けた渡りを、あいつは覚えてる。今度は門が固い。角を狙え。" },
            ],
            else: [{ s: "haru", t: "白蛇の殻、塩が厚くかぶってる。角が立ってるうちは、撃っても塩が削れるだけかも。" }],
          },
        ],
      },
      { s: "sayo", t: "先導。……あれに乗っているのが本当にエダなら、連れて帰りたい。でも、皆の命と引き換えにはしない。" },
      { battle: "pass" },
      {
        if: { not: { flag: "escaped_pass" } },
        then: [
          { s: N, t: "殻は一機も峠の西へ戻らなかった。" },
          { s: N, t: "母脚は白蛇の角の音を背に、石になりかけた斜面を這うように越えた。最後尾の幕が、白く固まって剥がれ落ちた。" },
          { s: "sayo", t: "……{do:people}人。数えたくない数を、数えた。" },
          { s: "jin", t: "殻のいない渡りは、ただの歩く町だ。次に潮守が来たら、守るものが無い。" },
          {
            do: {
              give: { people: -10 },
              set: { pass_failed: true },
              journal: "塩の峠で殻を一機も連れ帰れず、最後尾の{do:people}人が潮に呑まれた。",
            },
          },
        ],
      },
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
              {
                if: { alive: "haru" },
                then: [{ s: "haru", t: "白い殻の乗り手……潮に残ったまま。" }],
                else: [{ s: N, t: "白い殻の乗り手は、潮の中に残ったままだった。" }],
              },
              { s: "sayo", t: "……あれは、妹だった。" },
              { do: { journal: "白蛇の乗り手を峠に残した。" } },
            ],
            else: [
              {
                if: { flag: "horn_broken" },
                then: [{ s: N, t: "角を折られた白蛇が、背後で低く鳴いた。潮はもう、その声に寄ってこない。" }],
                else: [
                  { s: N, t: "背後で、角の音が遠ざかっていく。" },
                  {
                    if: { flag: "horn_toll" },
                    then: [{ s: "sayo", t: "最後尾の{term:hornToll}人が……幕ごと、白く固まってた。角の音が届いたのよ。" }],
                  },
                ],
              },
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
    id: "wreck",
    bg: "road",
    steps: [
      { s: N, t: "街道の脇に、母脚が一基倒れていた。六本の脚のうち三本が折れ、甲板が地面に着いている。" },
      { s: "sayo", t: "六番渡り……。去年、わたしたちより先に発った渡りよ。" },
      { s: "haru", t: "甲板にまだ人がいる。野盗が脚から部位を剥がしてる。旗を背負ったのが頭だ。" },
      { s: "jin", t: "頭のそばの野盗は、声に押されて狙いがよくなる。頭を倒せば、残りは散る。" },
      { s: "jin", t: "倒れた母脚は部位の山だ。だが、乗っていた人まで背負えば、糧が保たん。" },
      {
        choice: [
          {
            label: "野盗を追い払い、残った人を連れ出す（戦闘）",
            then: [
              { do: { set: { helped_wreck: true } } },
              { battle: "wreck" },
              {
                if: { any: [{ flag: "saved_fumi" }, { flag: "saved_kuro" }] },
                then: [
                  { s: "sayo", t: "六番渡りの人を甲板に上げた。……一年、あの甲板で待ってたって。" },
                  {
                    do: {
                      give: { people: 3 },
                      rescue: "六番渡りに残っていた人々（{#do:people}人）",
                      journal: "倒れた六番渡りから、残っていた人を連れ出した。",
                    },
                  },
                ],
                else: [{ s: "haru", t: "甲板の窓が、白く曇っていった。" }],
              },
            ],
          },
          {
            label: "夜を待って部位だけを剥がす（戦わない。胴と脚を得る。人は置いていく。潮が近づく）",
            then: [
              {
                do: {
                  part: { def: "core_std", hp: 6 },
                  tide: 0.5,
                  set: { stripped_wreck: true },
                  journal: "倒れた六番渡りから、夜のうちに胴を剥がした。甲板の人は置いていった。",
                },
              },
              { do: { part: { def: "legs_std", hp: 5 } } },
              { s: "sayo", t: "……あの人たち、窓からこっちを見てた。" },
              { s: "jin", t: "見てたさ。俺たちも、いつかああなる。だから剥がす。" },
            ],
          },
          {
            label: "関わらずに先へ進む",
            then: [{ do: { set: { passed_wreck: true } } }, { s: "haru", t: "……ごめんなさい。" }],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "temple",
    bg: "cliff",
    steps: [
      { s: N, t: "崖の上に、白い布をはためかせた寺がある。僧たちが東の潮に向かって経を上げている。" },
      { s: "sui", t: "潮は罰ではない。森を眠らせる冬だ。冬の後のために、わしらは種を守ってきた。" },
      { s: "sui", t: "種を西へ運んでくれる渡りを待っていた。重いぞ。百年ぶんの種だ。" },
      { s: "jin", t: "種じゃ腹は膨れん。だが、峠の向こうで畑を作るなら……。" },
      {
        choice: [
          {
            label: "種の箱を積む",
            then: [
              { do: { relic: "seeds", set: { carried_seeds: true }, journal: "潮を拝む寺から、種の箱を預かった。" } },
              { s: "sui", t: "ありがとう。芽が出たら、一粒でいい、この崖に返してくれ。" },
            ],
          },
          {
            label: "寺で一晩休む",
            then: [
              { do: { heal: true, tide: 0.5, set: { rested_temple: true }, journal: "潮を拝む寺で一晩休んだ。" } },
              { s: "sayo", t: "経の声を聞きながら眠ったの、初めて。" },
            ],
          },
          {
            label: "断って先へ進む",
            then: [{ do: { set: { left_seeds: true } } }, { s: "sui", t: "そうか。次の渡りを待とう。……潮より先に来てくれればいいが。" }],
          },
        ],
      },
      { end: "hub" },
    ],
  },
  {
    id: "saltpan",
    bg: "village",
    steps: [
      { s: N, t: "塩田の村。白く平らな田に潮の塩が薄く積もり、人々が木の掻き板で塩を寄せている。" },
      { s: "yachi", t: "潮の塩は人を石にする。だが煮詰めて固めれば、肉を腐らせない。わしらはそれで食ってきた。" },
      { s: "sayo", t: "峠の道を知ってる？　西の口までの。" },
      { s: "yachi", t: "知っているとも。潮守は潮より先に峠へ集まる。着くのが遅い渡りほど、西の口で待つ番人が多い。" },
      { s: "yachi", t: "どこに立つかも知っている。……だが、ただでは教えん。" },
      {
        choice: [
          {
            label: "糧を分けて峠の道を聞く（峠の潮守が{#term:scoutKeepers}体減る）",
            if: { all: [{ provisions: 8 }, { not: { flag: "pass_scouted" } }] },
            why: "峠の道はもう知っている",
            then: [
              {
                do: { give: { provisions: -8 }, set: { pass_scouted: true }, journal: "塩田の村で糧を分け、峠の番人の立つ場所を聞いた。" },
              },
              {
                s: "yachi",
                t: "潮守は東の尾根からも降りてくる。降り口を外して入れば、{term:scoutKeepers}体はやり過ごせる。遅れて集まった分も、同じ道で外せる。",
              },
            ],
          },
          {
            label: "塩漬けの糧を買う",
            if: { scrap: 6 },
            then: [
              { do: { give: { scrap: -6, provisions: 14 }, journal: "塩田の村で、資材と塩漬けの糧を換えた。" } },
              { s: "jin", t: "しょっぱいが、腐らん。峠の向こうまで保つ。" },
            ],
          },
          {
            label: "塩湯で乗り手の傷を癒やす（半日かかる）",
            then: [
              { do: { heal: true, halfDay: true, set: { salt_bath: true }, journal: "塩田の村の塩湯で、乗り手の傷を癒やした。" } },
              { s: N, t: "湯気の中で、乗り手たちの傷が塩に洗われていった。半日、誰も口をきかなかった。" },
            ],
          },
          {
            label: "何も頼まずに発つ",
            then: [{ s: "yachi", t: "そうか。急ぐ渡りを止めはせん。" }],
          },
        ],
      },
      { s: "yachi", t: "峠を越えたら、森の石の人影に挨拶してくれ。わしの娘もあそこにいる。" },
      { end: "hub" },
    ],
  },
  {
    id: "tunnel",
    bg: "cliff",
    steps: [
      { s: "sayo", t: "崖の下に古い隧道がある。坑夫が掘った道よ。抜ければ峠の麓まですぐ。" },
      { s: "jin", t: "中で何かが息をしてる。白化獣が巣にしたな。母脚は崖の上を回る。殻だけで抜けろ。" },
      { s: "haru", t: "奥から、石を叩く音がする。……誰か閉じ込められてる。" },
      { s: N, t: "隧道の東口の天井は、ひびだらけだ。崩せば後ろからは何も入ってこないが、崩れた音で潮の縁が揺れる。" },
      {
        choice: [
          {
            label: "東口を崩して塞ぐ（獣の増援が来ない。潮が{term:tunnelHaste}番早く動く）",
            then: [{ do: { set: { tunnel_sealed: true } } }, { s: "jin", t: "退き道は前だけだ。迷うなよ。" }],
          },
          { label: "崩さずに入る", then: [{ do: { set: { tunnel_sealed: false } } }] },
        ],
      },
      { battle: "tunnel" },
      {
        if: { flag: "saved_gen" },
        then: [
          { s: "gen", t: "三日、叩き続けた。誰も来ないと思ってた。" },
          { s: "jin", t: "坑夫か。継ぎ目を見る目があるなら、甲板で働け。" },
          { do: { crew: 1, journal: "隧道から坑夫のゲンを助け出し、甲板員にした。" } },
        ],
        else: [{ s: "haru", t: "石を叩く音が、止んだ。" }],
      },
      { end: "hub" },
    ],
  },
  {
    id: "eve",
    bg: "camp",
    steps: [
      { s: N, t: "峠の麓。白い岩の壁が、夜空を半分隠している。" },
      { s: "sayo", t: "明日、峠を越える。白蛇がいる。潮守もいる。" },
      { s: "jin", t: "今夜できることは一つだけだ。何をする。" },
      {
        choice: [
          {
            label: "夜のうちに斥候を出す（峠の潮守が{#term:scoutKeepers}体減る）",
            if: { not: { flag: "pass_scouted" } },
            why: "峠の道はもう知っている",
            then: [
              { do: { set: { pass_scouted: true }, tide: 0.3, journal: "峠の前夜、斥候を出して番人の位置を確かめた。" } },
              {
                s: "haru",
                t: "戻った。潮守は東の尾根から降りてくる。日が経てば、西の口にも集まる。……道は覚えた。{term:scoutKeepers}体は、顔を合わせずに済む。",
              },
            ],
          },
          {
            label: "ジンに夜通し殻を直させる（すべての部位が直る）",
            then: [
              { do: { repairAll: true, journal: "峠の前夜、ジンが夜通し殻を直した。" } },
              { s: "jin", t: "……朝までには間に合わせる。手元を照らしてくれ。" },
            ],
          },
          {
            label: "皆を休ませる（全員の負傷が治る）",
            then: [{ do: { heal: true, journal: "峠の前夜、皆を早く休ませた。" } }, { s: "sayo", t: "久しぶりに、皆が眠ってる。" }],
          },
        ],
      },
      {
        if: { any: [{ relic: "heart" }, { relic: "sleepers" }] },
        then: [
          { s: "jin", t: "峠は上り坂だ。重い荷は命取りになる。積んでいるものを、麓の祠に預けていくか。" },
          {
            choice: [
              {
                label: "殻の心臓を祠に置いていく",
                if: { relic: "heart" },
                then: [
                  { do: { drop: "heart", set: { left_heart_eve: true }, journal: "殻の心臓を、峠の麓の祠に置いた。" } },
                  { s: "sayo", t: "脈が、遠ざかっていく。……いつか取りに戻るわ。" },
                ],
              },
              {
                label: "眠る人々を祠に寝かせていく",
                if: { relic: "sleepers" },
                then: [
                  { do: { drop: "sleepers", set: { left_sleepers_eve: true }, journal: "石の行列の三人を、峠の麓の祠に寝かせた。" } },
                  { s: "haru", t: "ここなら、潮が来ても峠が守ってくれるよね。" },
                ],
              },
              { label: "すべて積んだまま峠に挑む", then: [{ s: "jin", t: "そうか。なら脚を一本でも多く残せ。" }] },
            ],
          },
        ],
      },
      {
        if: { alive: "haru" },
        then: [
          { s: "haru", t: "峠を越えたら、何が見える？" },
          { s: "sayo", t: "森。……塩の森。石になった木の森よ。" },
        ],
        else: [{ s: "sayo", t: "峠の向こうは森。……塩の森。石になった木の森よ。" }],
      },
      { end: "hub" },
    ],
  },
  {
    id: "demo_end",
    bg: "forest",
    steps: [
      {
        if: { flag: "pass_failed" },
        then: [{ s: N, t: "七番渡りは、殻を一機も連れずに塩の森の縁に着いた。甲板の格納は、空の架台だけが鳴っていた。" }],
        else: [{ s: N, t: "七番渡りは、塩の森の縁に着いた。" }],
      },
      { s: N, t: "白い木々の間に、石になった人影が立っている。どれも西を向いていた。" },
      {
        if: { flag: "saved_eda" },
        then: [
          { s: "eda", t: "ここが塩の森。石になった人たちは、眠っているだけ。" },
          { s: "eda", t: "起こせるのよ。殻と引き換えなら。" },
        ],
        else: [{ s: "haru", t: "……ねえ、あの石。今、こっちを向かなかった？" }],
      },
      {
        if: { flag: "stone_bird" },
        then: [
          { s: N, t: "甲板の石の鳥が、かすかに羽を震わせた。森の石の人影と、同じ方角を向いて。" },
          { s: "haru", t: "シロ……？ いま、動いた？" },
        ],
      },
      {
        if: { flag: "took_refugees" },
        then: [{ s: "tou", t: "ニレのみんなを、ここまで連れてこられた。……次は、残った人たちを迎えに行けますか。" }],
        else: [
          {
            if: { visited: "elm" },
            then: [{ s: "sayo", t: "ニレの集落は、もう地図に無い。……覚えておいて。わたしたちが選んだことよ。" }],
            else: [{ s: "sayo", t: "東の集落は、もう地図に無い。寄らずに過ぎたことも、選んだうちに入るのよ。" }],
          },
        ],
      },
      {
        if: { relic: "sleepers" },
        then: [
          { s: N, t: "甲板に寝かせた三人の石の人影が、森の人影と同じ方角へ、わずかに首を傾けていた。" },
          { s: "haru", t: "地図を握ってた子……指が、ほどけてる。" },
        ],
        else: [
          {
            if: { flag: "left_sleepers_eve" },
            then: [{ s: "haru", t: "峠の祠の三人……潮が引いたら、迎えに行こうね。" }],
          },
        ],
      },
      {
        if: { flag: "told_hope" },
        then: [{ s: N, t: "子どもたちが、白い木の幹を叩いて回っている。木だ、木だ、と言い合いながら。石の音しかしないのに。" }],
        else: [
          {
            if: { flag: "told_truth" },
            then: [{ s: N, t: "一番小さい子が、石の木の根もとにしゃがみこんだ。ほんとに石だ、と言って、それから長いこと見上げていた。" }],
          },
        ],
      },
      {
        if: { flag: "answered_eighth" },
        then: [{ s: N, t: "八番渡りから歩いてきた{gave:ev_lights.people}人が、森の縁で東を振り返った。灯はもう、どこにも無い。" }],
        else: [
          {
            if: { flag: "dark_eighth" },
            then: [{ s: "jin", t: "八番の灯は、あれきりだ。……ここに着いたのが七番だけなら、それも覚えておけ。" }],
          },
        ],
      },
      {
        if: { flag: "names_carved" },
        then: [{ s: N, t: "サヨが、甲板の手すりの名前を指でなぞっている。十一の名前の下に、新しい傷が増えていた。" }],
      },
      {
        if: { relic: "seeds" },
        then: [
          { s: "jin", t: "寺の種の箱は無事だ。この森が石でも、土はある。……春に一粒、蒔いてみるか。" },
          {
            if: { flag: "sprout" },
            then: [{ s: N, t: "甲板の隅の鉢の芽は、峠の風で葉を一枚落としていた。残った一枚は、まだ緑だった。" }],
          },
        ],
      },
      {
        if: { all: [{ flag: "kunugi_shell" }, { not: { flag: "fell_pass_鉄背" } }] },
        then: [{ s: "kunugi", t: "鉄背も、ここまで来た。五番渡りが見られなかった森だ。" }],
        else: [
          {
            if: { flag: "kunugi_alone" },
            then: [{ s: "kunugi", t: "鉄背は宿場で潮を待ってる。……いつか、拾いに戻る。" }],
            else: [
              {
                if: { flag: "kunugi_shell" },
                then: [{ s: "kunugi", t: "鉄背は峠で膝をついた。……部位は拾ってある。森で、また組む。" }],
              },
            ],
          },
        ],
      },
      {
        if: { lostPilot: true },
        then: [
          { s: "jin", t: "石になった乗り手の名は、渡りの帳面に書いておく。……この森の石の中に、いつか同じ顔を探すことになるかもしれん。" },
        ],
      },
      { s: "jin", t: "潮が殻を追うなら、この森の石の人影は何を追ってここまで来た。……調べる価値はある。" },
      {
        if: { flag: "pass_failed" },
        then: [
          {
            if: { flag: "ledger_shells" },
            then: [{ s: "sayo", t: "帳面の、あなたの字。「殻を数えた」。……今夜は、書くことが無いわね。" }],
          },
          { s: "sayo", t: "数えて。人を。糧を。……殻は、もう数えるものが無い。" },
          { s: N, t: "第一章　渡り　了　――　殻を失った渡り" },
        ],
        else: [
          {
            if: { flag: "ledger_people" },
            then: [{ s: "sayo", t: "帳面のあなたの字の下に、今夜の数を書いた。人は、ちゃんと数えられたわ。" }],
            else: [
              {
                if: { any: [{ flag: "ledger_shells" }, { flag: "ledger_tide" }] },
                then: [{ s: "sayo", t: "帳面のあなたの字の下に、今夜は人の数を書いた。……森では、そっちを数える番よ。" }],
              },
            ],
          },
          { s: "sayo", t: "数えて。人を。糧を。殻を。……ここからが本当の渡りよ。" },
          { s: N, t: "第一章　渡り　了" },
        ],
      },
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
