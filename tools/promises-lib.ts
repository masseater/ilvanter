import { CAMPAIGN_POLICIES, autoplay, type CampaignPolicy } from "../src/core/autoplay.ts";
import { setRecordEvents } from "../src/core/battle.ts";
import {
  beamFrame,
  consumption,
  crewRepair,
  daysUntilCaught,
  deployable,
  echoOf,
  holdCapacity,
  mountedUids,
  newCampaign,
  overloaded,
  spareParts,
  tidePerDay,
  type Campaign,
  type Echo,
} from "../src/core/campaign.ts";
import { eventOpen, sceneChoose, sceneStep } from "../src/core/flow.ts";
import { dryRun, sceneOps, test, type Effect, type Op } from "../src/core/story.ts";
import type { Difficulty } from "../src/core/types.ts";
import { EVENTS } from "../src/data/events.ts";
import { part } from "../src/data/parts.ts";
import { SCENES } from "../src/data/scenes.ts";

const NEAR: Record<Difficulty, number> = { easy: 3.5, normal: 2, hard: 1.5 };
export const near = (c: Campaign) => daysUntilCaught(c) < NEAR[c.difficulty];
const LEVELS: Difficulty[] = ["easy", "normal", "hard"];

const WANDERERS: CampaignPolicy[] = [
  { ...CAMPAIGN_POLICIES[0]!, name: "気まま・北", wander: true, lane: "north" },
  { ...CAMPAIGN_POLICIES[4]!, name: "気まま・南", wander: true, lane: "south", lighten: false },
  { ...CAMPAIGN_POLICIES[3]!, name: "気まま・寄り道", wander: true, lane: "mixed", sorties: 3 },
  { ...CAMPAIGN_POLICIES[1]!, name: "気まま・節約", wander: true, lane: "north", heart: "keep", thrift: true },
  { ...CAMPAIGN_POLICIES[4]!, name: "気まま・南の節約", wander: true, lane: "south", thrift: true },
];

export type States = {
  choices: Map<string, Campaign[]>;
  deploys: Map<string, Campaign[]>;
  routes: Campaign[];
  hubs: Campaign[];
  returns: Map<string, Campaign[]>;
};

function signature(c: Campaign): string {
  const pilots = Object.values(c.pilots);
  return [
    c.difficulty,
    c.cycle,
    near(c),
    !!c.flags.ration,
    !!c.flags.no_repair_tonight,
    !!c.flags.pass_scouted,
    c.relics.includes("heart"),
    c.relics.includes("chart"),
    pilots.some((p) => p.alive && p.injury > 0),
    pilots.filter((p) => p.alive && p.rank >= 3).length > 1,
    overloaded(c),
    spareParts(c).length > 0,
  ].join();
}

export function collectStates(seeds: number, perSignature = 1): States {
  setRecordEvents(false);
  const out: States = { choices: new Map(), deploys: new Map(), routes: [], hubs: [], returns: new Map() };
  const seen = new Map<string, number>();
  const room = (key: string, c: Campaign) => {
    const k = `${key}|${signature(c)}`;
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    return n < perSignature;
  };
  const push = (m: Map<string, Campaign[]>, k: string, c: Campaign) => void (m.get(k) ?? m.set(k, []).get(k)!).push(c);
  const atChoice = (c0: Campaign) => {
    const c = structuredClone(c0);
    for (let guard = 0; guard < 80; guard++) {
      const shown = sceneStep(c);
      const st = c.stage;
      if (st.t !== "scene") return;
      if (shown.kind === "choice") {
        const key = `${st.id}@${st.pc}`;
        if (room(key, c)) push(out.choices, key, c);
        return;
      }
      if (shown.kind !== "say") return;
      st.pc++;
    }
  };
  const watch = (c: Campaign, p: CampaignPolicy, s: number) => {
    let last = "";
    let prev = "";
    autoplay(c, p, s, 4000, (cc) => {
      const st = cc.stage;
      const at = st.t === "scene" ? `${st.id}@${st.pc}` : st.t;
      if (st.t === "scene" && at !== last) {
        const op = sceneOps(st.id)[st.pc];
        if (st.pc === 0 || (op && op.op !== "say" && op.op !== "end") || prev === "result") atChoice(cc);
        if (prev === "result" && room(`back ${st.id}`, cc)) push(out.returns, st.id, structuredClone(cc));
        if (st.pc === 0 && st.id.startsWith("ev_"))
          for (const e of EVENTS) if (e.id !== st.id && eventOpen(cc, e)) atChoice({ ...cc, stage: { t: "scene", id: e.id, pc: 0 } });
      }
      if (st.t === "deploy" && room(`deploy ${st.mission}`, cc)) push(out.deploys, st.mission, structuredClone(cc));
      if (st.t === "route" && room(`route ${cc.node}`, cc)) out.routes.push(structuredClone(cc));
      if (st.t === "hub" && room("hub", cc)) out.hubs.push(structuredClone(cc));
      last = at;
      prev = st.t;
    });
  };
  for (const level of LEVELS)
    for (const p of [...CAMPAIGN_POLICIES, ...WANDERERS])
      for (let s = 0; s < seeds; s++) {
        let echo: Echo | null = null;
        for (const cycle of [1, 2]) {
          const c = newCampaign(9000 + s, level, cycle, echo);
          watch(c, p, s);
          echo = echoOf(c);
        }
      }
  for (const [key, list] of [...out.choices])
    if (key.startsWith("night@"))
      for (const c of list) {
        const kept = structuredClone(c);
        sceneChoose(kept, 0);
        for (const w of [1, 3]) watch(structuredClone(kept), WANDERERS[w]!, w);
      }
  return out;
}

const COUNTS = [
  "people",
  "provisions",
  "scrap",
  "day",
  "tide",
  "xp",
  "aim",
  "hurt",
  "shells",
  "shellArmor",
  "spares",
  "spareArmor",
  "crew",
] as const;
type Count = (typeof COUNTS)[number];
type Seen = Record<Count, number> & { has: string[]; eat: number; mend: number; hold: number; rate: number };

const BOOKS = /^(chose_|seen_|swallowed_|ev_nights|crew$|dropped_)/;

export function look(c: Campaign): Seen {
  const pilots = Object.values(c.pilots);
  const on = mountedUids(c);
  const spare = spareParts(c);
  return {
    ...c.res,
    day: c.day,
    tide: c.tide,
    xp: pilots.reduce((a, p) => a + p.xp, 0),
    aim: pilots.reduce((a, p) => a + p.aim, 0),
    hurt: pilots.filter((p) => p.alive && p.injury > 0).length,
    shells: c.frames.length,
    shellArmor: c.parts.filter((p) => on.has(p.uid)).reduce((a, p) => a + p.hp, 0),
    spares: spare.length,
    spareArmor: spare.reduce((a, p) => a + p.hp, 0),
    crew: Number(c.flags.crew ?? 0),
    has: [
      ...Object.keys(c.pilots).map((id) => `乗り手:${id}`),
      ...c.relics.map((r) => `遺物:${r}`),
      ...Object.entries(c.flags)
        .filter(([k, v]) => v && !BOOKS.test(k))
        .map(([k]) => `旗:${k}`),
      ...(c.rescued ?? []).map((n) => `救出:${n.replace(/（.*/, "")}`),
    ],
    eat: consumption(c),
    mend: crewRepair(c),
    hold: holdCapacity(c),
    rate: tidePerDay(c),
  };
}

type Amount = number | ((a: Campaign, b: Campaign) => number);
export type Promise_ = Partial<Record<Count, Amount>> & {
  gain?: string[] | ((a: Campaign) => string[]);
  lose?: string[];
  also?: (a: Campaign, b: Campaign) => string | null;
};

const beamed = (a: Campaign) => {
  const c = structuredClone(a);
  beamFrame(c);
  return c;
};
const half = (a: Campaign) => tidePerDay(a) * 0.5;
const pay = (k: "provisions" | "people" | "scrap", n: number) => (a: Campaign) => -Math.min(a.res[k], n);
const armor = (def: string) => part(def).armor;
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const mountedParts = (c: Campaign) => c.parts.filter((p) => mountedUids(c).has(p.uid));
const allWorn = (a: Campaign) =>
  sum(
    mountedParts(a)
      .filter((p) => p.hp > 0)
      .map((p) => armor(p.def) - p.hp),
  );
const allBroken = (a: Campaign) => sum(mountedParts(a).map((p) => armor(p.def) - p.hp));
const healAll = (a: Campaign) => -look(a).hurt;
const heaviest = (a: Campaign, sellable = false) => {
  const list = spareParts(a).filter((p) => !sellable || part(p.def).value > 0);
  return list.sort((x, y) => part(y.def).weight - part(x.def).weight)[0]!;
};
const dropOne = { spares: -1, spareArmor: (a: Campaign) => -heaviest(a).hp };
const lighter = (a: Campaign, b: Campaign) => (tidePerDay(b) < tidePerDay(a) ? null : "潮が遅くならない");
const eatsLess = (a: Campaign, b: Campaign) =>
  consumption(b) < consumption(a) || consumption(a) <= 1 ? null : `糧の減りが${consumption(a)}→${consumption(b)}で遅くならない`;
const legsWear = (a: Campaign) => {
  const legs = new Set(a.frames.map((f) => f.slots.legs));
  return -sum(a.parts.filter((p) => legs.has(p.uid)).map((p) => Math.min(3, Math.max(0, p.hp - 1))));
};
const sellable = (a: Campaign) => spareParts(a).filter((p) => part(p.def).value > 0);

export const PROMISES: Record<string, Record<string, Promise_>> = {
  spring: {
    "{do:days}日休む": {
      day: 1,
      tide: (a) => tidePerDay(a),
      provisions: (a, b) => 9 - Math.min(a.res.provisions, consumption(b)),
      hurt: healAll,
      shellArmor: (a) => sum(mountedParts(a).map((p) => Math.min(armor(p.def) - p.hp, a.flags.no_repair_tonight ? 0 : crewRepair(a)))),
    },
    すぐに発つ: {},
  },
  elm: {
    連れて行く: {
      people: 8,
      aim: -5,
      provisions: (a) => (a.flags.echo_elm ? 10 : 0),
      gain: ["乗り手:tou", "旗:took_refugees", "救出:ニレの集落の人々"],
    },
    "断り、糧を分ける": { provisions: -6 },
    "断る#0": {},
    資材で脚を直す: {
      scrap: -6,
      aim: 10,
      shells: 1,
      shellArmor: armor("core_std") + armor("legs_light") + armor("arm_rifle") + armor("arm_hook") + armor("back_boost"),
      gain: ["乗り手:mio", "旗:mio_joined"],
      also: (_a, b) => (b.frames.some((f) => f.pilot === "mio") ? null : "ミオの殻に乗り手がいない"),
    },
    "断る#1": {},
  },
  marsh: { 浅瀬をまっすぐ渡る: { lose: ["旗:marsh_reeds"] }, 葦原を回り込む: { gain: ["旗:marsh_reeds"] } },
  lighthouse: {
    測潮器を外して積む: { spares: 1, spareArmor: 3, also: (a, b) => got(a, b, "back_gauge") },
    置いていく: {},
    潮見のオトを乗せる: { people: 1, gain: ["旗:knows_pressure", "旗:took_oto", "救出:潮見のオト"] },
    測潮器を譲ってもらう: { provisions: -6, spares: 1, spareArmor: 3, also: (a, b) => got(a, b, "back_gauge") },
    礼を言って発つ: {},
  },
  night: {
    心臓を積んだまま行く: {},
    心臓を窪地に捨てていく: {
      lose: ["遺物:heart"],
      also: (a, b) => (holdCapacity(b) < holdCapacity(a) ? lighter(a, b) : "積める量が減らない"),
    },
  },
  cliff: {
    殻で母脚の脚を支える: { shellArmor: legsWear, also: (a) => (legsWear(a) < 0 ? null : "殻の脚が削れない") },
    予備の部位を谷へ落として軽くする: dropOne,
    止まって路肩を組み直す: { tide: half },
    縄で糧の箱を引き上げる: { tide: half, provisions: 8 },
    見送って進む: {},
  },
  ashinn: {
    売れる予備の部位をすべて糧に換える: {
      provisions: (a) => sellable(a).length * 4,
      spares: (a) => -sellable(a).length,
      spareArmor: (a) => -sum(sellable(a).map((p) => p.hp)),
      also: lighter,
    },
    資材を塩漬けの糧に換える: { scrap: -6, provisions: 7 },
    何も換えない: {},
    殻ごと迎える: {
      aim: 5,
      shells: 1,
      shellArmor: armor("core_iron") + armor("legs_quad") + armor("arm_cannon") + armor("arm_shield"),
      gain: ["乗り手:kunugi", "旗:kunugi_shell"],
      also: (a, b) => (Math.abs(tidePerDay(b) - tidePerDay(a) - part("core_iron").tidePull!) < 1e-9 ? null : "潮が書いた分だけ速まらない"),
    },
    クヌギだけ乗せる: { aim: 5, gain: ["乗り手:kunugi", "旗:kunugi_alone"] },
    断る: {},
  },
  weir: { 水門を閉じる: { gain: ["旗:weir_shut"] }, 開けたまま渡る: { lose: ["旗:weir_shut"] } },
  procession: {
    三人だけ甲板に載せる: { tide: half, provisions: pay("provisions", 2), gain: ["遺物:sleepers"] },
    地図だけを借りていく: { gain: ["遺物:chart"] },
    手を合わせて先へ進む: {},
  },
  pass: { 手紙を読み上げる: { gain: ["旗:eda_hesitates"] }, 黙って構える: {} },
  wreck: {
    "野盗を追い払い、残った人を連れ出す": {},
    夜を待って部位だけを剥がす: {
      tide: 0.5,
      spares: 2,
      spareArmor: 11,
      also: (a, b) => got(a, b, "core_std") ?? got(a, b, "legs_std"),
    },
    関わらずに先へ進む: {},
  },
  temple: {
    種の箱を積む: { gain: ["遺物:seeds"] },
    寺で一晩休む: { tide: 0.5, hurt: healAll, shellArmor: allWorn },
    断って先へ進む: {},
  },
  saltpan: {
    糧を分けて峠の道を聞く: { provisions: -8, gain: ["旗:pass_scouted"] },
    塩漬けの糧を買う: { scrap: -6, provisions: 14 },
    塩湯で乗り手の傷を癒やす: { tide: half, hurt: healAll, also: (a) => (look(a).hurt ? null : "癒やす傷が無い") },
    何も頼まずに発つ: {},
  },
  tunnel: { 東口を崩して塞ぐ: { gain: ["旗:tunnel_sealed"] }, 崩さずに入る: { lose: ["旗:tunnel_sealed"] } },
  eve: {
    夜のうちに斥候を出す: { tide: 0.3, gain: ["旗:pass_scouted"] },
    ジンに夜通し殻を直させる: { shellArmor: allBroken, also: (a) => (allBroken(a) > 0 ? null : "直す傷が無い") },
    皆を休ませる: { hurt: healAll, also: (a) => (look(a).hurt ? null : "治す負傷が無い") },
    母脚の梁で殻をもう一機組む: {
      gain: ["旗:cobbled", "旗:no_repair_tonight"],
      shells: (a) => beamed(a).frames.length - a.frames.length,
      shellArmor: (a) => look(beamed(a)).shellArmor - look(a).shellArmor,
      spares: (a) => look(beamed(a)).spares - look(a).spares,
      spareArmor: (a) => look(beamed(a)).spareArmor - look(a).spareArmor,
      also: (a, b) =>
        deployable(b).length !== deployable(a).length + 1
          ? "出せる殻が一機増えない"
          : holdCapacity(b) >= holdCapacity(a)
            ? "積める量が減らない"
            : null,
    },
    谷へ囮の灯を並べる: { gain: ["旗:pass_decoy"] },
    灯を早く消す: {},
    殻の心臓を祠に置いていく: { lose: ["遺物:heart"], also: lighter },
    眠る人々を祠に寝かせていく: { lose: ["遺物:sleepers"], gain: ["旗:left_sleepers_eve"] },
    すべて積んだまま峠に挑む: {},
  },
  ev_fever: { 薬湯を煮る: { provisions: -3 }, 朝まで様子を見る: { people: pay("people", 2) } },
  ev_stash: {
    積んでおく: { spares: 1, spareArmor: 2, also: (a, b) => got(a, b, "arm_rifle") },
    その場でばらす: { scrap: 3 },
  },
  ev_shift: {
    一番重い予備の部品を道端へ下ろす: dropOne,
    徹夜で積み直す: { provisions: pay("provisions", 2), gain: ["旗:no_repair_tonight"], also: spent },
  },
  ev_allnight: { 資材で全機の傷を継いでもらう: { scrap: -4, shellArmor: allWorn }, いつも通りでいい: {} },
  ev_bell: {
    一番重い予備をばらして資材にする: {
      spares: -1,
      spareArmor: (a) => -heaviest(a, true).hp,
      scrap: (a) => {
        const p = heaviest(a, true);
        return Math.max(1, Math.round((part(p.def).value * (1 + p.hp / armor(p.def))) / 2));
      },
      also: lighter,
    },
    積んだまま進む: {},
  },
  ev_trader: { 資材を糧と替える: { scrap: -6, provisions: 8 }, 糧を資材と替える: { provisions: -6, scrap: 5 }, 追い返す: {} },
  ev_tou: {
    甲板でジンを手伝わせる: { crew: 1, also: mendsMore },
    乗り手として鍛える: { xp: 4, also: (a, b) => (b.pilots.tou!.xp - a.pilots.tou!.xp === 4 ? null : "トウが学ばない") },
  },
  ev_roku: { 端材を集めさせる: { scrap: 5 }, 甲板員にする: { crew: 1, also: mendsMore } },
  ev_map: { 縄を編む: { scrap: -3, gain: ["旗:cliff_short"] }, 今はいい: {} },
  ev_bird: { 連れて行く: { gain: ["旗:stone_bird"] }, 手すりから放す: {} },
  ev_ration: {
    配給を減らす: {
      gain: ["旗:ration"],
      also: (a, b) => eatsLess(a, b) ?? (crewRepair(a) - crewRepair(b) === 1 ? null : "毎晩の整備が落ちない"),
    },
    減らさない: {},
  },
  ev_whitehand: {
    塩湯で洗う: { provisions: -4 },
    峠を越えるまで待たせる: { aim: -5, gain: ["旗:haru_white"] },
  },
  ev_leavers: {
    行かせる: { people: pay("people", 4), provisions: pay("provisions", 3) },
    引き止める: { provisions: -5 },
  },
  ev_serpent: {
    乗り手たちに最後まで聞かせる: {
      xp: 2,
      gain: ["旗:heard_serpent", "旗:no_repair_tonight"],
      also: (a, b) => {
        const low = Math.min(
          ...Object.values(a.pilots)
            .filter((p) => p.alive && p.rank < 3)
            .map((p) => p.xp),
        );
        const who = Object.keys(b.pilots).find((id) => b.pilots[id]!.xp > a.pilots[id]!.xp);
        return who && a.pilots[who]!.xp === low ? spent(a, b) : "経験のいちばん浅い者が学ばない";
      },
    },
    眠らせる: { gain: ["旗:heard_serpent"] },
  },
  ev_lights: {
    灯を振り返す: { people: 3, provisions: -4, gain: ["旗:answered_eighth", "救出:八番渡りから歩いてきた人々"] },
    灯を消す: { gain: ["旗:dark_eighth"] },
  },
  ev_drill: {
    撃たせる: { scrap: -2, xp: 2, also: (a, b) => (b.pilots.haru!.xp > a.pilots.haru!.xp ? null : "ハルが学ばない") },
    資材を残す: {},
  },
  ev_names: { 手すりに刻ませる: { gain: ["旗:names_carved"] }, 渡りの帳面に書かせる: {} },
  ev_joint: {
    今夜ばらして洗う: { scrap: -3, gain: ["旗:no_repair_tonight"], also: spent },
    そのまま歩かせる: { tide: 0.3 },
  },
  ev_forest: {
    "「石になった木の森だ」と言う": { gain: ["旗:told_truth"] },
    "「木がたくさんある森だ」と言う": { gain: ["旗:told_hope"] },
  },
  ev_cold: {
    予備の部位の覆いを剥がして幕にする: { spareArmor: (a) => -spareParts(a).filter((p) => p.hp > 1).length },
    糧を炊いて温める: { provisions: -3 },
    何もしない: { people: pay("people", 2) },
  },
  ev_ledger: {
    "「人を数えた」と書く": { gain: ["旗:ledger_people"] },
    "「殻を数えた」と書く": { gain: ["旗:ledger_shells"] },
    "「潮を数えた」と書く": { gain: ["旗:ledger_tide"] },
  },
  ev_gather: { 一番重い予備の部品を斜面へ落とす: dropOne, 荷はそのままで進む: {} },
  ev_sprout: { 鉢に移して水をやる: { provisions: -2, gain: ["旗:sprout"] }, 箱を乾かして閉じる: {} },
  ev_tidebook: { 皆に話す: {}, 峠を越えるまで伏せておく: { gain: ["旗:hid_tidebook"] } },
  ev_stonemap: {
    一晩かけて写させる: { gain: ["旗:pass_scouted", "旗:no_repair_tonight"], also: spent },
    写さずにおく: {},
  },
};

function got(a: Campaign, b: Campaign, def: string): string | null {
  const n = (c: Campaign) => spareParts(c).filter((p) => p.def === def).length;
  return n(b) > n(a) ? null : `${part(def).name}が予備に入らない`;
}
function mendsMore(a: Campaign, b: Campaign): string | null {
  return crewRepair(b) - crewRepair(a) === 1 ? null : "毎晩の整備が増えない";
}
function spent(a: Campaign, _b: Campaign): string | null {
  return a.flags.no_repair_tonight ? "今夜はもう直らないので、代償が消える" : null;
}

export type Entry = { scene: string; pc: number; index: number; label: string; key: string; promise: Promise_ | undefined };

export function entries(): Entry[] {
  const out: Entry[] = [];
  for (const id of [...Object.keys(SCENES), ...EVENTS.map((e) => e.id)]) {
    const seen: Record<string, number> = {};
    sceneOps(id).forEach((op, pc) => {
      if (op.op !== "choice") return;
      op.options.forEach((o, index) => {
        const table = PROMISES[id] ?? {};
        const keys = Object.keys(table).filter((k) => o.label.startsWith(k.replace(/#\d+$/, "")));
        const n = (seen[o.label] = (seen[o.label] ?? -1) + 1);
        const key = keys.find((k) => !/#\d+$/.test(k)) ?? keys.find((k) => k.endsWith(`#${n}`)) ?? "";
        out.push({ scene: id, pc, index, label: o.label, key, promise: table[key] });
      });
    });
  }
  return out;
}

export function breaches(e: Entry, a: Campaign): string[] {
  const ops = sceneOps(e.scene);
  const b = dryRun(a, ops, e.pc, e.index);
  const p = e.promise!;
  const [x, y] = [look(a), look(b)];
  const out: string[] = [];
  for (const k of COUNTS) {
    const want = p[k] ?? 0;
    const n = typeof want === "function" ? want(a, b) : want;
    if (Math.abs(y[k] - x[k] - n) > 1e-6) out.push(`${k}: 約束${n} 実際${y[k] - x[k]}`);
  }
  const gain = typeof p.gain === "function" ? p.gain(a) : (p.gain ?? []);
  for (const g of gain) if (!y.has.includes(g)) out.push(`${g} が残らない`);
  for (const g of p.lose ?? []) if (y.has.includes(g)) out.push(`${g} が消えない`);
  for (const g of y.has) if (!x.has.includes(g) && !gain.includes(g)) out.push(`書いていない ${g} が付く`);
  for (const g of x.has) if (!y.has.includes(g) && !(p.lose ?? []).includes(g)) out.push(`書いていない ${g} が消える`);
  const also = p.also?.(a, b);
  if (also) out.push(also);
  return out;
}

export const openTo = (e: Entry, c: Campaign) => {
  const op = sceneOps(e.scene)[e.pc] as Extract<Op, { op: "choice" }>;
  const cond = op.options[e.index]!.if;
  return !cond || test(c, cond);
};

export const say = (c: Campaign) =>
  `${c.difficulty}/${c.cycle}周目/${c.day}日目/潮まで${daysUntilCaught(c).toFixed(1)}日/糧${c.res.provisions}/人${c.res.people}`;

function branchOps(e: Entry): { effect: Effect }[] {
  const ops = sceneOps(e.scene);
  const op = ops[e.pc] as Extract<Op, { op: "choice" }>;
  const from = op.options[e.index]!.to;
  const to = op.options[e.index + 1]?.to ?? (ops[op.options[0]!.to === from ? from : op.options[1]!.to - 1] as { to: number }).to;
  const list = ops.slice(from, to);
  const fight = list.findIndex((o) => o.op === "battle");
  return (fight < 0 ? list : list.slice(0, fight)).filter((o): o is Extract<Op, { op: "do" }> => o.op === "do");
}

export type Break = { name: string; apply: () => () => void };

export function dataBreaks(e: Entry): Break[] {
  const out: Break[] = [];
  for (const o of branchOps(e)) {
    const whole = o.effect;
    const without = (name: string, effect: Effect) =>
      out.push({
        name: `${e.scene}「${e.label}」の${name}を抜く`,
        apply: () => {
          o.effect = effect;
          return () => void (o.effect = whole);
        },
      });
    for (const k of Object.keys(whole) as (keyof Effect)[]) {
      if (k === "journal") continue;
      if (k === "set" || k === "give")
        for (const s of Object.keys(whole[k]!)) {
          const v = (whole[k] as Record<string, unknown>)[s];
          if (v === false) continue;
          without(`${k}.${s}`, { ...whole, [k]: Object.fromEntries(Object.entries(whole[k]!).filter(([n]) => n !== s)) });
        }
      else without(k, Object.fromEntries(Object.entries(whole).filter(([n]) => n !== k)) as Effect);
    }
  }
  return out;
}
