import type { Pilot, PilotTrait, Slot } from "../core/types.ts";
import { REACTION_PENALTY, TRAIT_VALUE } from "./rules.ts";

export const TRAITS: Record<PilotTrait, { name: string; desc: string }> = {
  lead: { name: "導き", desc: `${TRAIT_VALUE.leadRange}升以内の僚機の命中＋${TRAIT_VALUE.lead}。` },
  scavenger: { name: "拾い屋", desc: `積載＋${TRAIT_VALUE.scavenger}。` },
  swift: { name: "早足", desc: `移動＋${TRAIT_VALUE.swift}。` },
  mender: { name: "継ぎ手", desc: `隣の僚機の、壊れていない部位を${TRAIT_VALUE.mender}直せる。` },
  sturdy: { name: "頑丈", desc: `殻を失ったときの負傷が${TRAIT_VALUE.sturdy}日早く治る。` },
  marksman: { name: "狙い手", desc: "部位を狙うときの減り幅が半分。" },
  steady: { name: "沈着", desc: `構えて撃つときに命中が下がらない（ほかの者は−${REACTION_PENALTY}）。` },
};

export const PILOTS: Record<string, Pilot> = {
  sendo: { id: "sendo", name: "先導", aim: 5, traits: ["lead"], xp: 0, rank: 1, injury: 0, alive: true, avatar: true },
  haru: { id: "haru", name: "ハル", aim: 0, traits: ["scavenger"], xp: 0, rank: 1, injury: 0, alive: true },
  mio: { id: "mio", name: "ミオ", aim: 10, traits: ["swift"], xp: 0, rank: 1, injury: 0, alive: true },
  tou: { id: "tou", name: "トウ", aim: -5, traits: ["mender"], xp: 0, rank: 1, injury: 0, alive: true },
  sou: { id: "sou", name: "ソウ", aim: 0, traits: ["sturdy"], xp: 0, rank: 1, injury: 0, alive: true },
  kunugi: { id: "kunugi", name: "クヌギ", aim: 5, traits: ["steady"], xp: 0, rank: 2, injury: 0, alive: true },
};

export const RANK_TRAITS: PilotTrait[][] = [
  ["marksman", "steady"],
  ["swift", "scavenger"],
];

const TRAIT_POOL: PilotTrait[] = ["marksman", "steady", "swift", "scavenger", "sturdy"];

export function owedTraits(p: Pilot): number {
  const base = PILOTS[p.id];
  return base ? Math.max(0, base.traits.length + p.rank - base.rank - p.traits.length) : 0;
}

export function rankOptions(p: Pilot): PilotTrait[] {
  const base = PILOTS[p.id];
  const learned = p.traits.filter((t) => !base?.traits.includes(t));
  const tiers = RANK_TRAITS.slice((base?.rank ?? 1) - 1, Math.max(1, p.rank - 1));
  const tier = tiers.find((ts) => !ts.some((t) => learned.includes(t))) ?? tiers.at(-1) ?? [];
  const first = tier.filter((t) => !p.traits.includes(t));
  for (const t of TRAIT_POOL) if (first.length < 2 && !p.traits.includes(t) && !first.includes(t)) first.push(t);
  return first;
}

export type FrameTemplate = { id: string; name: string; parts: Partial<Record<Slot, string>> };

export const START_FRAMES: FrameTemplate[] = [
  { id: "nagi", name: "ナギ", parts: { core: "core_std", legs: "legs_std", armR: "arm_rifle", armL: "arm_blade", back: "back_pack" } },
  { id: "tsugumi", name: "ツグミ", parts: { core: "core_std", legs: "legs_light", armR: "arm_scatter", armL: "arm_shield" } },
];

export const SPEAKERS: Record<string, { name: string; mark: string }> = {
  sendo: { name: "先導", mark: "先" },
  haru: { name: "ハル", mark: "春" },
  jin: { name: "ジン", mark: "仁" },
  sayo: { name: "サヨ", mark: "小" },
  mio: { name: "ミオ", mark: "澪" },
  tou: { name: "トウ", mark: "灯" },
  sou: { name: "ソウ", mark: "草" },
  roku: { name: "ロク", mark: "六" },
  eda: { name: "エダ", mark: "枝" },
  elder: { name: "ニレの長", mark: "楡" },
  juu: { name: "ジュウ", mark: "拾" },
  kunugi: { name: "クヌギ", mark: "椚" },
  matsu: { name: "宿場のマツ", mark: "松" },
  kaya: { name: "堰守のカヤ", mark: "萱" },
  oto: { name: "潮見のオト", mark: "音" },
  yachi: { name: "塩守のヤチ", mark: "塩" },
  sui: { name: "寺守のスイ", mark: "翠" },
  gen: { name: "坑夫のゲン", mark: "玄" },
  voice: { name: "", mark: "" },
};
