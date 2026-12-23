import { runAllyTurn, onlyFootLeft, retreatOnFoot, ALLY_POLICIES } from "../src/core/ai.ts";
import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import {
  aimedAt,
  apply,
  arrivalSpot,
  breakNote,
  canAttack,
  chooseAim,
  ejectSpot,
  gateMendTurn,
  gateTargets,
  gateWeapons,
  hitDamage,
  hitInfo,
  incomingSoon,
  intentOf,
  load,
  lureWeight,
  nextRing,
  onExtract,
  pathTo,
  pickupsNear,
  pullRows,
  pulling,
  reachable,
  reactionChance,
  setRecordEvents,
  silent,
  stoneNextTurn,
  stride,
  targetableSlots,
  threatReach,
  tideForecast,
  tidePlanNote,
  tideSight,
  weapons,
  type Command,
} from "../src/core/battle.ts";
import {
  assignPilot,
  battlePress,
  buildFrame,
  canCobble,
  canTravel,
  cobble,
  consumption,
  daysUntilCaught,
  decoyWorks,
  deployable,
  dismantle,
  echoNotes,
  echoOf,
  forgeCore,
  frameStats,
  gateHp,
  gatherYield,
  holdCapacity,
  holdWeight,
  jettison,
  leavingEnds,
  leavingWay,
  mount,
  muster,
  partByUid,
  newCampaign,
  passDanger,
  passNotes,
  pursuers,
  repair,
  repairCost,
  scrapValue,
  shellsNeeded,
  shellsPossible,
  sortieWarning,
  startBattle,
  tidePerDay,
  tidePress,
  trailWarning,
  travelDays,
  type Campaign,
  type Echo,
} from "../src/core/campaign.ts";
import {
  backToHub,
  deploy,
  doomed,
  endBattle,
  gather,
  leaveResult,
  openRoute,
  rest,
  sceneChoose,
  sceneNext,
  sceneStep,
  sortie,
  sortieOf,
  travel,
} from "../src/core/flow.ts";
import { hashString, int, next, seedRng, type RngState } from "../src/core/rng.ts";
import { SLOTS, type Battle, type Difficulty, type Unit } from "../src/core/types.ts";
import { MISSIONS } from "../src/data/missions.ts";
import { part } from "../src/data/parts.ts";
import { owedTraits, rankOptions } from "../src/data/roster.ts";
import { node } from "../src/data/route.ts";

setRecordEvents(false);

export type Mark = { at: string; hash: string; said: string };
export type Trace = { name: string; marks: Mark[] };

const ARMS = ["arm_rivet", "arm_rifle", "arm_scatter", "arm_cannon", "arm_longrifle", "arm_harpoon", "arm_blade", "arm_shield", "arm_hook"];
const BACKS = ["back_pack", "back_gauge", "back_boost"];
const LEVELS: Difficulty[] = ["easy", "normal", "hard"];
const pick = <T>(r: RngState, list: readonly T[]): T => list[int(r, list.length)]!;
const chance = (r: RngState, p: number) => next(r) < p;
const digest = (v: unknown) => hashString(typeof v === "string" ? v : (JSON.stringify(v) ?? "")).toString(36);

function sight(b: Battle): unknown {
  const live = b.units.filter((u) => u.state === "active");
  const facing = live.flatMap((a) =>
    live
      .filter((t) => t.side !== a.side)
      .flatMap((t) =>
        weapons(a).flatMap((w) =>
          targetableSlots(b, t).map((s) => {
            const h = hitInfo(b, a, w.slot, t, s);
            return [h, canAttack(b, a, w.slot, t), hitDamage(b, a, w.w, t, s), reactionChance(b, a, h.chance), breakNote(t, s, !!b.gate)];
          }),
        ),
      ),
  );
  const units = live.map((u) => {
    const reach = reachable(b, u);
    const far = [...reach.keys()].at(-1)!;
    return [
      [...reach],
      pathTo(b, reach, far % b.w, Math.floor(far / b.w)),
      stride(b, u),
      threatReach(b, u),
      silent(b, u),
      chooseAim(b, u),
      intentOf(b, u)?.id,
      aimedAt(b, u).map((x) => x.id),
      pulling(b, u),
      stoneNextTurn(b, u.x, u.y),
      nextRing(b, u),
      u.ai === "boss" ? ejectSpot(b, u) : null,
      weapons(u).map((w) => gateTargets(b, u, w.slot)),
    ];
  });
  return [
    facing,
    units,
    [1, 2, 3].map((n) => tideForecast(b, n)),
    tideSight(b),
    incomingSoon(b, 3),
    b.incoming.map((r) => arrivalSpot(b, r)),
    gateMendTurn(b),
    lureWeight(b),
    pullRows(b),
    pursuers(b),
    leavingEnds(b) && leavingWay(b),
  ];
}

function commands(b: Battle, u: Unit, r: RngState): Command[] {
  const unit = u.id;
  const out: Command[] = [];
  const foes = b.units.filter((t) => t.side === "enemy" && t.state === "active");
  const kin = b.units.filter((t) => t.side === "ally" && t !== u);
  for (const w of weapons(u))
    for (const t of foes)
      if (canAttack(b, u, w.slot, t)) out.push({ t: "attack", unit, weapon: w.slot, target: t.id, slot: pick(r, targetableSlots(b, t)) });
  const tiles = [...reachable(b, u).keys()];
  for (let i = 0; i < 2; i++) {
    const k = pick(r, tiles);
    out.push({ t: "move", unit, x: k % b.w, y: Math.floor(k / b.w) });
  }
  const goal = pick(r, [...b.pickups, ...foes, { x: 0, y: u.y }]);
  const near = tiles.sort(
    (p, q) => Math.hypot((p % b.w) - goal.x, Math.floor(p / b.w) - goal.y) - Math.hypot((q % b.w) - goal.x, Math.floor(q / b.w) - goal.y),
  )[0]!;
  out.push({ t: "move", unit, x: near % b.w, y: Math.floor(near / b.w) });
  for (const p of pickupsNear(b, u)) {
    const take = p.items.map((_, i) => i).filter(() => chance(r, 0.7));
    out.push({ t: "pickup", unit, pickup: p.id, take, ...(chance(r, 0.3) && u.cargo.length ? { leave: [0] } : {}) });
  }
  if (b.pickups.length)
    for (const w of weapons(u)) if (w.w.pull) out.push({ t: "pull", unit, weapon: w.slot, pickup: pick(r, b.pickups).id });
  for (const w of gateWeapons(b, u)) out.push({ t: "breakGate", unit, weapon: w.slot, ...pick(r, gateTargets(b, u, w.slot)) });
  if (kin.length) {
    const t = pick(r, kin).id;
    out.push({ t: "mend", unit, target: t, slot: pick(r, SLOTS) }, { t: "carry", unit, target: t });
  }
  out.push({ t: "overwatch", unit });
  if (u.cargo.length) out.push({ t: "drop", unit, index: int(r, u.cargo.length + 1) });
  if (onExtract(b, u) ? chance(r, 0.5) : chance(r, 0.05)) out.push({ t: "extract", unit });
  return out;
}

const mark = (b: Battle, heard: string[]): Mark => {
  const { events: _events, log, ...state } = b;
  const said = log.at(-1)?.text ?? "";
  return { at: `第${b.turn}番`, hash: digest([digest(state), digest(log), digest(sight(b)), heard]), said };
};

function brawl(mission: string, seed: number): Trace {
  const r = seedRng(Math.imul(seed + 1, 0x9e3779b1) ^ hashString(mission));
  const c = newCampaign(seed * 97 + 5, LEVELS[seed % 3]!, 1 + (seed % 2), { rescued: [], horn: chance(r, 0.5), shellless: chance(r, 0.3) });
  for (const f of [
    "tunnel_sealed",
    "marsh_reeds",
    "weir_shut",
    "pass_scouted",
    "pass_decoy",
    "pass_rested",
    "eda_hesitates",
    "escaped_tunnel",
  ])
    if (chance(r, 0.4)) c.flags[f] = true;
  c.flags.trailing_raiders = int(r, 15);
  for (const k of ["chart", "heart", "sleepers"]) if (chance(r, 0.3)) c.relics.push(k);
  c.day = 4 + int(r, 12);
  c.node = mission === "pass" ? "pass" : "bridge";
  c.tide = node(c.node).x - 0.2 - next(r) * 4;
  for (const p of Object.values(c.pilots))
    for (let i = 0; i < 2; i++) p.traits.push(pick(r, ["lead", "scavenger", "swift", "marksman", "steady", "mender"] as const));
  for (const f of c.frames)
    for (const slot of ["armR", "armL", "back"] as const) {
      const p = partByUid(c, f.slots[slot]);
      const def = pick(r, slot === "back" ? BACKS : ARMS);
      if (p && chance(r, 0.6)) Object.assign(p, { def, hp: part(def).armor });
    }
  const b = startBattle(
    c,
    mission,
    c.frames.map((f) => f.id),
  );
  const marks = [
    mark(b, [
      tidePlanNote(battlePress(c, mission)) ?? "",
      sortieWarning(c, mission) ?? "",
      trailWarning(c, mission) ?? "",
      ...passNotes(c),
    ]),
  ];
  while (b.phase !== "ended" && b.turn < 16) {
    const heard: string[] = [];
    for (const u of b.units)
      for (let i = 0; i < 6 && u.side === "ally" && u.state === "active" && u.ap > 0 && b.phase === "ally"; i++) {
        const cmd = pick(r, commands(b, u, r));
        heard.push(`${cmd.t}:${apply(b, cmd)}`);
      }
    if (b.phase === "ally" && onlyFootLeft(b) && chance(r, 0.5)) retreatOnFoot(b);
    if (b.phase === "ally") apply(b, { t: "endTurn" });
    marks.push(mark(b, heard));
  }
  c.stage = { t: "battle", mission, after: null, battle: b };
  if (b.phase === "ended") {
    const end = doomed(c);
    endBattle(c);
    marks.push({ at: "結果", hash: digest([c, end]), said: c.stage.t === "result" ? (c.stage.report.pursuit ?? []).join("。") : "" });
  }
  return { name: `乱戦 ${MISSIONS[mission]!.name} ${seed}`, marks };
}

const ledger = (c: Campaign): unknown => [
  holdWeight(c),
  holdCapacity(c),
  tidePerDay(c),
  consumption(c),
  daysUntilCaught(c),
  tidePress(c),
  gatherYield(c),
  node(c.node).next.map((n) => [canTravel(c, n), travelDays(c, n)]),
  deployable(c).map((d) => [d.frame.id, d.pilot.id]),
  c.parts.map((p) => [repairCost(c, p.uid), scrapValue(c, p.uid)]),
  c.frames.map((f) => frameStats(c, f)),
  [shellsPossible(c), shellsNeeded(c), canCobble(c), gateHp(c), decoyWorks(c), passDanger(c, 1)],
  passNotes(c),
  sortieOf(c),
];

function tinker(c: Campaign, r: RngState): unknown {
  const p = c.parts.length ? pick(r, c.parts) : undefined;
  const f = c.frames.length ? pick(r, c.frames) : undefined;
  for (const pl of Object.values(c.pilots)) if (owedTraits(pl) > 0 && chance(r, 0.5)) pl.traits.push(pick(r, rankOptions(pl)));
  switch (int(r, 12)) {
    case 0:
      return p && repair(c, p.uid);
    case 1:
      return p && dismantle(c, p.uid);
    case 2:
      return f && mount(c, f.id, pick(r, SLOTS), p?.uid ?? null);
    case 3:
      return forgeCore(c);
    case 4:
      return buildFrame(c);
    case 5:
      return cobble(c);
    case 6:
      return jettison(c, pick(r, [{ uid: p?.uid }, { provisions: 3 }, { scrap: 4 }, { relic: c.relics[0] }]));
    case 7:
      return f && assignPilot(c, f.id, chance(r, 0.2) ? null : pick(r, Object.keys(c.pilots)));
    case 8:
      return gather(c);
    case 9:
      return rest(c);
    case 10:
      return sortie(c);
    default:
      return f && mount(c, f.id, pick(r, SLOTS), null);
  }
}

function wander(seed: number): Trace {
  const r = seedRng(Math.imul(seed + 7, 0x85ebca6b));
  const cycle = 1 + (seed % 2);
  const echo: Echo | null =
    cycle > 1
      ? { rescued: chance(r, 0.5) ? ["潮見のオト", "ニレの集落の人々（8人）"] : [], horn: chance(r, 0.5), shellless: chance(r, 0.5) }
      : null;
  const c = newCampaign(seed + 9000, LEVELS[seed % 3]!, cycle, echo);
  const marks: Mark[] = [];
  let heard: unknown[] = echo ? echoNotes(echo, cycle) : [];
  let day = c.day;
  const seal = () => {
    marks.push({
      at: `${c.day}日目 ${node(c.node).label}`,
      hash: digest([digest(c), digest(ledger(c)), digest(heard)]),
      said: c.journal.at(-1)?.text ?? "",
    });
    heard = [];
  };
  for (let i = 0; i < 900 && c.stage.t !== "demoEnd" && c.stage.t !== "gameOver"; i++) {
    const st = c.stage;
    if (st.t === "scene") {
      const s = sceneStep(c);
      heard.push(s);
      if (s.kind === "say") sceneNext(c);
      else if (s.kind === "choice")
        sceneChoose(
          c,
          pick(
            r,
            s.options.filter((o) => o.enabled),
          ).index,
        );
    } else if (st.t === "hub") {
      for (let k = int(r, 5); k > 0 && c.stage.t === "hub"; k--) heard.push(tinker(c, r));
      if (c.stage.t === "hub") openRoute(c);
    } else if (st.t === "route") {
      const open = node(c.node).next.filter((n) => canTravel(c, n));
      if (!open.length) backToHub(c);
      else if (chance(r, 0.1)) backToHub(c);
      else heard.push(travel(c, pick(r, open)));
    } else if (st.t === "deploy") {
      heard.push(muster(c), sortieWarning(c, st.mission), trailWarning(c, st.mission));
      if (!deployable(c).length) cobble(c);
      deploy(
        c,
        deployable(c).map((d) => d.frame.id),
      );
      if (c.stage.t === "deploy") break;
    } else if (st.t === "battle") {
      const policy = pick(r, ALLY_POLICIES);
      for (let g = 0; g < 80 && st.battle.phase !== "ended"; g++) runAllyTurn(st.battle, policy);
      heard.push(doomed(c));
      endBattle(c);
    } else if (st.t === "result") leaveResult(c);
    if (c.day !== day) {
      day = c.day;
      seal();
    }
  }
  seal();
  marks.push({ at: "終わり", hash: digest([c.stage, echoNotes(echoOf(c), cycle)]), said: c.stage.t });
  return { name: `気ままな渡り ${seed}`, marks };
}

function voyage(p: number, seed: number): Trace {
  const c = newCampaign(seed + 400, LEVELS[seed % 3]!, 1);
  const marks: Mark[] = [];
  let day = c.day;
  autoplay(c, CAMPAIGN_POLICIES[p]!, seed, 4000, (k) => {
    if (k.day === day) return;
    day = k.day;
    marks.push({ at: `${k.day}日目 ${node(k.node).label}`, hash: digest(k), said: k.journal.at(-1)?.text ?? "" });
  });
  marks.push({ at: "終わり", hash: digest(c), said: c.stage.t });
  return { name: `${CAMPAIGN_POLICIES[p]!.name}の渡り ${seed}`, marks };
}

export function traces(): Trace[] {
  const seeds = (n: number) => Array.from({ length: n }, (_, i) => i);
  return [
    ...Object.keys(MISSIONS).flatMap((m) => seeds(m === "pass" ? 24 : 6).map((s) => brawl(m, s))),
    ...seeds(48).map(wander),
    ...CAMPAIGN_POLICIES.flatMap((_, p) => seeds(3).map((s) => voyage(p, s))),
  ];
}

export type Kept = Record<string, string>;
export const summary = (list: Trace[]): Kept => Object.fromEntries(list.map((t) => [t.name, t.marks.map((m) => m.hash).join(" ")]));

export function drift(list: Trace[], kept: Kept): string[] {
  const out: string[] = [];
  for (const t of list) {
    const old = kept[t.name]?.split(" ") ?? [];
    const i = t.marks.findIndex((m, k) => m.hash !== old[k]);
    if (i >= 0) out.push(`${t.name}：${t.marks[i]!.at}から違う（今の言葉「${t.marks[i]!.said}」）`);
    else if (old.length !== t.marks.length) out.push(`${t.name}：長さが違う`);
  }
  for (const name of Object.keys(kept)) if (!list.some((t) => t.name === name)) out.push(`${name}：無くなった`);
  return out;
}
