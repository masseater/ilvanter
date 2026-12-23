import { node } from "../data/route.ts";
import { scene } from "../data/scenes.ts";
import { planEnemy, chooseLoot } from "./ai.ts";
import { setEnemyPlanner, setLootPicker } from "./battle.ts";
import {
  canTravel,
  caught,
  deployable,
  finishBattle,
  gatherYield,
  GATHER_TIDE,
  passDays,
  startBattle,
  tidePerDay,
  travelDays,
  type Campaign,
} from "./campaign.ts";
import { advance, choose, proceed, sceneOps, setScenes, test, type Scene, type Shown } from "./story.ts";
import { EVENTS, type DeckEvent } from "../data/events.ts";
import type { SaveSlot } from "./save.ts";

setEnemyPlanner(planEnemy);
setLootPicker(chooseLoot);
const EVENT_BY_ID = new Map<string, Scene>(EVENTS.map((e) => [e.id, e]));
setScenes((id) => EVENT_BY_ID.get(id) ?? scene(id));

const spendsNight = (id: string) => sceneOps(id).some((o) => o.op === "do" && o.effect.set?.no_repair_tonight);

export function eventOpen(c: Campaign, e: DeckEvent): boolean {
  return (
    !c.flags[`seen_${e.id}`] &&
    !(c.flags.no_repair_tonight && spendsNight(e.id)) &&
    (e.span === "always" || test(c, { passed: false })) &&
    e.cast.every((id) => test(c, { alive: id })) &&
    test(c, e.when)
  );
}

export function pickEvent(c: Campaign): string | null {
  if (c.day <= 1 || Number(c.flags.ev_nights ?? 0) <= 0) return null;
  const ok = EVENTS.filter((e) => eventOpen(c, e));
  if (!ok.length) return null;
  const total = ok.reduce((a, e) => a + e.weight, 0);
  const seen = Object.keys(c.flags).filter((k) => k.startsWith("seen_ev_")).length;
  let r = ((((c.seed ^ (c.day * 2654435761) ^ (seen * 40503)) >>> 0) % 1000) / 1000) * total;
  for (const e of ok) {
    r -= e.weight;
    if (r < 0) return e.id;
  }
  return ok[ok.length - 1]!.id;
}

function toHub(c: Campaign) {
  const ev = pickEvent(c);
  if (ev) {
    c.flags.ev_nights = Number(c.flags.ev_nights) - 1;
    c.flags[`seen_${ev}`] = true;
    c.stage = { t: "scene", id: ev, pc: 0 };
  } else c.stage = { t: "hub" };
}

export function sortieOf(c: Campaign) {
  const s = node(c.node).sortie;
  if (!s || c.flags[`sortie_${c.node}`] || c.flags[`sortie_${s.mission}`]) return null;
  return s;
}

export const SORTIE_TIDE = 0.5;

export function sortie(c: Campaign) {
  const s = sortieOf(c);
  if (c.stage.t !== "hub" || !s || !deployable(c).length) return;
  c.flags[`sortie_${c.node}`] = true;
  c.flags[`sortie_${s.mission}`] = true;
  c.flags.sorties = Number(c.flags.sorties ?? 0) + 1;
  c.tide += tidePerDay(c) * SORTIE_TIDE;
  c.journal.push({ day: c.day, text: `半日を使って、${s.label.replace("を漁る", "")}へ寄り道した。` });
  if (gameOverCheck(c)) return;
  c.stage = { t: "deploy", mission: s.mission, after: null };
}

export function gather(c: Campaign): number {
  const got = gatherYield(c);
  if (c.stage.t !== "hub" || got <= 0) return 0;
  c.flags[`gathered_${c.node}`] = true;
  c.res.provisions += got;
  c.tide += tidePerDay(c) * GATHER_TIDE;
  c.journal.push({ day: c.day, text: `半日を使い、皆で辺りを歩いて糧を${got}集めた。` });
  gameOverCheck(c);
  return got;
}

export function gameOverCheck(c: Campaign): boolean {
  if (caught(c)) {
    c.stage = { t: "gameOver", reason: "潮が母脚に追いついた。七番渡りは白い石になった。" };
    return true;
  }
  const leader = c.pilots.sendo;
  if (leader && !leader.alive) {
    c.stage = { t: "gameOver", reason: "先導が潮に呑まれた。導き手を失った渡りは、歩みを止めた。" };
    return true;
  }
  if (!Object.values(c.pilots).some((p) => p.alive)) {
    c.stage = { t: "gameOver", reason: "殻に乗る者が、もう誰もいない。" };
    return true;
  }
  return false;
}

export function sceneStep(c: Campaign): Shown {
  const shown = advance(c);
  const st = c.stage;
  if (st.t !== "scene") return shown;
  if (shown.kind === "battle") c.stage = { t: "deploy", mission: shown.mission, after: `${st.id}@${st.pc + 1}` };
  else if (shown.kind === "end") {
    if (shown.to === "demoEnd") c.stage = { t: "demoEnd" };
    else if (shown.to === "route") c.stage = { t: "route" };
    else toHub(c);
  }
  return shown;
}

export function sceneNext(c: Campaign) {
  proceed(c);
}

export function sceneChoose(c: Campaign, i: number) {
  choose(c, i);
}

export function deploy(c: Campaign, frames: string[]) {
  const st = c.stage;
  if (st.t !== "deploy") return;
  const ok = deployable(c).map((d) => d.frame.id);
  const chosen = frames.filter((f) => ok.includes(f));
  if (!chosen.length) return;
  const battle = startBattle(c, st.mission, chosen);
  c.stage = { t: "battle", mission: st.mission, after: st.after, battle };
}

export function endBattle(c: Campaign) {
  const st = c.stage;
  if (st.t !== "battle" || st.battle.phase !== "ended") return;
  const report = finishBattle(c, st.battle);
  c.stage = { t: "result", report, after: st.after };
}

export function leaveResult(c: Campaign) {
  const st = c.stage;
  if (st.t !== "result") return;
  if (gameOverCheck(c)) return;
  if (st.after) {
    const [id, pc] = st.after.split("@");
    c.stage = { t: "scene", id: id!, pc: Number(pc) };
  } else c.stage = { t: "hub" };
}

export function retryBattle(c: Campaign) {
  const st = c.stage;
  if (st.t !== "battle") return;
  c.stage = { t: "deploy", mission: st.mission, after: st.after };
}

export function openRoute(c: Campaign) {
  if (c.stage.t === "hub") c.stage = { t: "route" };
}

export function backToHub(c: Campaign) {
  if (c.stage.t === "route") c.stage = { t: "hub" };
}

export function travel(c: Campaign, to: string): string[] {
  if (c.stage.t !== "route" || !canTravel(c, to)) return [];
  const days = travelDays(c, to);
  const notes = passDays(c, days);
  c.flags.ev_nights = days;
  c.flags.trip_days = days;
  c.node = to;
  c.visited.push(to);
  if (gameOverCheck(c)) return notes;
  const n = node(to);
  if (n.scene) c.stage = { t: "scene", id: n.scene, pc: 0 };
  else toHub(c);
  return notes;
}

export function rest(c: Campaign): string[] {
  if (c.stage.t !== "hub") return [];
  const notes = passDays(c, 1);
  c.journal.push({ day: c.day, text: "一日休んだ。" });
  if (gameOverCheck(c)) return notes;
  c.flags.ev_nights = 1;
  toHub(c);
  return notes;
}

export function doomed(c: Campaign): boolean {
  const st = c.stage;
  if (st.t === "gameOver") return true;
  if (st.t === "battle" ? st.battle.phase !== "ended" : st.t !== "result") return false;
  const k = structuredClone(c);
  endBattle(k);
  leaveResult(k);
  return k.stage.t === "gameOver";
}

export function autosaveSlots(c: Campaign): SaveSlot[] {
  if (doomed(c)) return [];
  return c.stage.t === "deploy" ? ["auto", "sortie"] : ["auto"];
}
