import type { Campaign, Echo } from "./campaign.ts";
import { hashString } from "./rng.ts";
import { node } from "../data/route.ts";

export type SaveSlot = "auto" | "sortie" | "camp" | "camp0" | "1" | "2" | "3";
export const SAVE_SLOTS: SaveSlot[] = ["auto", "1", "2", "3"];

export type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

export type SaveHead = { slot: SaveSlot; at: number; day: number; place: string; stage: string; playMs: number; cycle: number };

const key = (s: SaveSlot) => `ilvanter.save.${s}`;

export function encode(c: Campaign): string {
  const copy = structuredClone(c);
  if (copy.stage.t === "battle") copy.stage.battle.events = [];
  return JSON.stringify(copy);
}

export function decode(text: string): Campaign {
  return JSON.parse(text) as Campaign;
}

function stageLabel(c: Campaign): string {
  switch (c.stage.t) {
    case "scene":
      return "語り";
    case "hub":
      return "母脚の甲板";
    case "route":
      return "行路";
    case "deploy":
      return "出撃前";
    case "battle":
      return `戦い ${c.stage.battle.turn}番目`;
    case "result":
      return "帰還";
    case "demoEnd":
      return "第一章 了";
    case "gameOver":
      return "終わり";
  }
}

export function writeSave(kv: KV, slot: SaveSlot, c: Campaign) {
  const body = encode(c);
  const head: SaveHead = {
    slot,
    at: Date.now(),
    day: c.day,
    place: node(c.node).label,
    stage: stageLabel(c),
    playMs: c.stats.playMs,
    cycle: c.cycle,
  };
  kv.setItem(key(slot), JSON.stringify({ v: 1, sum: hashString(body), head, body }));
}

export function readSave(kv: KV, slot: SaveSlot): { head: SaveHead; campaign: Campaign } | null {
  const raw = kv.getItem(key(slot));
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as { v: number; sum: number; head: SaveHead; body: string };
    if (o.v !== 1 || hashString(o.body) !== o.sum) return null;
    return { head: o.head, campaign: decode(o.body) };
  } catch {
    return null;
  }
}

export const sameRun = (a: Campaign, b: Campaign) => a.seed === b.seed && a.cycle === b.cycle && a.difficulty === b.difficulty;

export function keepCamp(kv: KV, c: Campaign) {
  if (c.stage.t !== "hub") return;
  const last = readSave(kv, "camp")?.campaign;
  if (last && sameRun(last, c)) {
    if (last.node === c.node) return;
    kv.setItem(key("camp0"), kv.getItem(key("camp"))!);
  } else kv.removeItem(key("camp0"));
  writeSave(kv, "camp", c);
}

export function readHead(kv: KV, slot: SaveSlot): SaveHead | "broken" | null {
  const raw = kv.getItem(key(slot));
  if (!raw) return null;
  const r = readSave(kv, slot);
  return r ? r.head : "broken";
}

export function deleteSave(kv: KV, slot: SaveSlot) {
  kv.removeItem(key(slot));
}

export type Meta = { cleared: number; cycle?: number; bestDays: number | null; endings: string[]; seenHints: string[]; echo?: Echo };

export function readMeta(kv: KV): Meta {
  try {
    const raw = kv.getItem("ilvanter.meta");
    if (raw) return { cleared: 0, bestDays: null, endings: [], seenHints: [], ...(JSON.parse(raw) as Partial<Meta>) };
  } catch {}
  return { cleared: 0, bestDays: null, endings: [], seenHints: [] };
}

export function writeMeta(kv: KV, m: Meta) {
  kv.setItem("ilvanter.meta", JSON.stringify(m));
}
