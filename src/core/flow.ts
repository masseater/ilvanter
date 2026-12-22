import { node } from "../data/route.ts";
import { scene } from "../data/scenes.ts";
import { mission } from "../data/missions.ts";
import { planEnemy } from "./ai.ts";
import { setEnemyPlanner, setMissionLookup } from "./battle.ts";
import { canTravel, caught, deployable, finishBattle, passDays, startBattle, travelDays, type Campaign } from "./campaign.ts";
import { advance, choose, proceed, setScenes, type Shown } from "./story.ts";

setEnemyPlanner(planEnemy);
setMissionLookup(mission);
setScenes(scene);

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
    else c.stage = { t: "hub" };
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
  if (!ok.length) {
    c.stage = { t: "gameOver", reason: "出せる殻が、もう一機も無い。" };
    return;
  }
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
  const notes = passDays(c, travelDays(c, to));
  c.node = to;
  c.visited.push(to);
  if (gameOverCheck(c)) return notes;
  const n = node(to);
  c.stage = n.scene ? { t: "scene", id: n.scene, pc: 0 } : { t: "hub" };
  return notes;
}

export function rest(c: Campaign): string[] {
  if (c.stage.t !== "hub") return [];
  const notes = passDays(c, 1);
  c.journal.push({ day: c.day, text: "一日休んだ。" });
  gameOverCheck(c);
  return notes;
}
