import { part } from "../data/parts.ts";
import { node } from "../data/route.ts";
import { runAllyTurn, type AllyPolicy } from "./ai.ts";
import {
  assignPilot,
  buildFrame,
  canCobble,
  cobble,
  muster,
  dismantle,
  forgeCore,
  canTravel,
  deployable,
  holdCapacity,
  holdWeight,
  jettison,
  mount,
  partByUid,
  promoted,
  repair,
  repairCost,
  spareParts,
  type Campaign,
} from "./campaign.ts";
import {
  backToHub,
  deploy,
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
} from "./flow.ts";
import { consumption, daysUntilCaught, gatherYield } from "./campaign.ts";
import { int, seedRng } from "./rng.ts";
import { owedTraits, rankOptions } from "../data/roster.ts";
import type { Slot } from "./types.ts";

export type CampaignPolicy = {
  name: string;
  battle: AllyPolicy;
  lane: "north" | "south" | "mixed";
  refugees: number;
  mio: boolean;
  heart: "keep" | "drop";
  restAtSpring: boolean;
  lighten: boolean;
  sorties: number;
  forage: number;
  battleBy?: Record<string, AllyPolicy>;
  wander?: boolean;
  thrift?: boolean;
};

export const CAMPAIGN_POLICIES: CampaignPolicy[] = [
  {
    name: "突撃",
    battle: "assault",
    lane: "north",
    refugees: 2,
    mio: true,
    heart: "keep",
    restAtSpring: false,
    lighten: false,
    sorties: 1,
    forage: 1.2,
  },
  {
    name: "解体",
    battle: "dismantle",
    lane: "mixed",
    refugees: 0,
    mio: true,
    heart: "drop",
    restAtSpring: false,
    lighten: true,
    sorties: 2,
    forage: 2,
  },
  {
    name: "慎重",
    battle: "cautious",
    lane: "south",
    refugees: 0,
    mio: false,
    heart: "drop",
    restAtSpring: true,
    lighten: true,
    sorties: 0,
    forage: 2,
  },
  {
    name: "強欲",
    battle: "greedy",
    lane: "north",
    refugees: 2,
    mio: true,
    heart: "keep",
    restAtSpring: false,
    lighten: false,
    sorties: 3,
    forage: 1.2,
  },
  {
    name: "読み",
    battle: "tactician",
    lane: "mixed",
    refugees: 1,
    mio: true,
    heart: "drop",
    restAtSpring: false,
    lighten: true,
    sorties: 1,
    forage: 2,
  },
  {
    name: "避け",
    battle: "evasive",
    lane: "mixed",
    refugees: 1,
    mio: true,
    heart: "drop",
    restAtSpring: false,
    lighten: true,
    sorties: 1,
    forage: 2,
  },
  {
    name: "角狙い",
    battle: "horn",
    lane: "mixed",
    refugees: 1,
    mio: true,
    heart: "drop",
    restAtSpring: false,
    lighten: true,
    sorties: 1,
    forage: 2,
  },
];

export function chooseIndex(
  c: Campaign,
  p: CampaignPolicy,
  labels: { label: string; enabled: boolean }[],
  rng: ReturnType<typeof seedRng>,
): number {
  const find = (word: string) => labels.findIndex((o) => o.enabled && o.label.includes(word));
  const pick = (...words: string[]) => {
    for (const w of words) {
      const i = find(w);
      if (i >= 0) return i;
    }
    return labels.findIndex((o) => o.enabled);
  };
  const enabled = labels.map((l, i) => ({ l, i })).filter((o) => o.l.enabled);
  if (p.wander) return enabled[int(rng, enabled.length)]!.i;
  const st = c.stage;
  const id = st.t === "scene" ? st.id : "";
  if (id === "elm" && labels.some((l) => l.label.includes("連れて")))
    return [pick("断る"), pick("糧を分ける", "断る"), pick("連れて行く")][p.refugees] ?? 0;
  if (id === "elm") return p.mio ? pick("直す", "断る") : pick("断る");
  if (id === "night") return p.heart === "keep" && daysUntilCaught(c) >= 2 ? pick("積んだまま") : pick("捨てていく");
  if (id === "cliff" && labels.some((l) => l.label.includes("支える")))
    return p.lighten ? pick("予備の部位", "組み直す") : p.battle === "cautious" ? pick("組み直す") : pick("支える");
  if (id === "cliff" && labels.some((l) => l.label.includes("縄で")))
    return p.forage >= 2 && daysUntilCaught(c) >= 2.5 ? pick("縄で") : pick("見送");
  if (id === "marsh") return p.battle === "cautious" || p.battle === "evasive" ? pick("葦原") : pick("浅瀬");
  if (id === "weir") return p.battle === "cautious" || p.battle === "dismantle" ? pick("閉じる") : pick("開けた");
  if (id === "tunnel") return p.battle === "cautious" || p.battle === "tactician" || p.battle === "horn" ? pick("崩して") : pick("崩さず");
  if (id === "spring") return p.restAtSpring ? pick("休む") : pick("発つ");
  if (id === "pass") return pick("読み上げる");
  if (id === "ashinn" && labels.some((l) => l.label.includes("糧に換える")))
    return p.lighten ? pick("予備の部位", "資材を", "何も") : pick("何も");
  if (id === "ashinn") return p.heart === "keep" ? pick("殻ごと") : pick("クヌギだけ");
  if (id === "lighthouse") return p.lighten ? pick("オト") : pick("測潮器", "オト");
  if (id === "procession") return p.heart === "keep" ? pick("三人") : pick("地図");
  if (id === "wreck") return p.battle === "cautious" ? pick("関わらず") : p.lighten ? pick("部位だけ") : pick("追い払い");
  if (id === "temple") return p.heart === "keep" ? pick("種の箱") : p.battle === "cautious" ? pick("休む", "断って") : pick("断って");
  if (id === "saltpan")
    return p.battle === "cautious" ? pick("塩湯", "道を聞く", "何も") : p.lighten ? pick("道を聞く", "塩漬け") : pick("塩漬け", "道を聞く");
  if (id === "eve" && labels.some((l) => l.label.includes("斥候") || l.label.includes("夜通し")))
    return p.battle === "cautious"
      ? pick("休ませる", "夜通し", "斥候", "灯を")
      : p.battle === "tactician" || p.battle === "horn"
        ? pick("斥候", "夜通し", "灯を")
        : pick("夜通し", "斥候", "灯を");
  if (id === "eve") return p.heart === "keep" ? pick("積んだまま") : pick("置いていく", "寝かせて", "積んだまま");
  if (id === "ev_shift") return p.lighten ? pick("下ろす") : pick("積み直す", "下ろす");
  if (id === "ev_bell") return p.lighten ? pick("ばらして") : pick("積んだまま");
  if (id === "ev_stash") return p.lighten ? pick("ばらす") : pick("積んでおく");
  return enabled[int(rng, enabled.length)]!.i;
}

export function hubChoice(c: Campaign, p: CampaignPolicy): "rest" | "gather" | "sortie" | "route" {
  if (p.restAtSpring && c.pilots.sendo && Object.values(c.pilots).some((x) => x.alive && x.injury > 1) && c.day < 4) return "rest";
  if (c.res.provisions < consumption(c) * 3 && gatherYield(c) > consumption(c) && daysUntilCaught(c) - 0.5 >= p.forage) return "gather";
  if (sortieOf(c) && deployable(c).length && Number(c.flags.sorties ?? 0) < p.sorties && daysUntilCaught(c) >= 3) return "sortie";
  return "route";
}

const SLOT_ORDER: Slot[] = ["armR", "armL", "back"];

export function autoHub(c: Campaign, p: CampaignPolicy) {
  for (const pl of promoted(c)) while (owedTraits(pl)) pl.traits.push(rankOptions(pl)[0]!);
  const needCore = c.frames.some((f) => !partByUid(c, f.slots.core) || partByUid(c, f.slots.core)!.hp <= 0);
  for (const sp of spareParts(c)) {
    const d = part(sp.def);
    if ((d.slot === "core" || d.slot === "legs") && (needCore || c.frames.length < Object.values(c.pilots).filter((x) => x.alive).length))
      continue;
    if (c.res.scrap < 12 || p.lighten) dismantle(c, sp.uid);
  }
  for (const f of c.frames)
    for (const s of ["core", "legs", "armR", "armL", "back"] as Slot[]) {
      const uid = f.slots[s];
      const inst = partByUid(c, uid);
      if (uid && inst && inst.hp < part(inst.def).armor * 0.5 && repairCost(c, uid) > 0 && !p.thrift) repair(c, uid);
    }
  for (const sp of spareParts(c)) if (part(sp.def).slot === "core" && sp.hp <= 0) repair(c, sp.uid);
  const coreless = c.frames.filter((f) => !partByUid(c, f.slots.core) || partByUid(c, f.slots.core)!.hp <= 0).length;
  const spareCores = spareParts(c).filter((x) => part(x.def).slot === "core" && x.hp > 0).length;
  for (let i = spareCores; i < coreless && !p.thrift; i++) if (!forgeCore(c)) break;
  for (let i = 0; i < 3; i++) if (!buildFrame(c)) break;
  for (const f of c.frames) {
    for (const s of ["core", "legs"] as Slot[]) {
      const cur = partByUid(c, f.slots[s]);
      if (!cur || cur.hp <= 0) {
        const cand = spareParts(c)
          .filter((x) => part(x.def).slot === s && x.hp > 0)
          .sort((a, b) => b.hp - a.hp)[0];
        if (cand) mount(c, f.id, s, cand.uid);
      }
    }
    for (const s of SLOT_ORDER) {
      if (f.slots[s]) continue;
      const cand = spareParts(c)
        .filter((x) => {
          const d = part(x.def);
          return (d.slot === s || ((s === "armL" || s === "armR") && (d.slot === "armL" || d.slot === "armR"))) && x.hp > 0;
        })
        .sort((a, b) => (part(b.def).weapon ? 1 : 0) - (part(a.def).weapon ? 1 : 0))[0];
      if (cand) mount(c, f.id, s, cand.uid);
    }
  }
  while (canCobble(c)) if (!cobble(c)) break;
  const free = Object.values(c.pilots).filter((x) => x.alive && !c.frames.some((f) => f.pilot === x.id));
  for (const f of c.frames) {
    if (f.pilot && c.pilots[f.pilot]?.alive) continue;
    const pl = free.shift();
    if (pl) assignPilot(c, f.id, pl.id);
  }
  for (const f of c.frames) {
    const pl = f.pilot ? c.pilots[f.pilot] : undefined;
    if (pl && pl.injury > 0) {
      const sub = free.find((x) => x.injury === 0);
      if (sub) {
        assignPilot(c, f.id, sub.id);
        free.splice(free.indexOf(sub), 1);
      }
    }
  }
  if (p.lighten || daysUntilCaught(c) < 3) {
    let guard = 0;
    while (holdWeight(c) > holdCapacity(c) && guard++ < 20) {
      const worst = spareParts(c).sort((a, b) => part(a.def).value / part(a.def).weight - part(b.def).value / part(b.def).weight)[0];
      if (!worst) break;
      jettison(c, { uid: worst.uid });
    }
  }
}

export function pickRoute(c: Campaign, p: CampaignPolicy, rng: ReturnType<typeof seedRng>): string | null {
  const opts = node(c.node).next.filter((n) => canTravel(c, n));
  if (!opts.length) return null;
  if (opts.length === 1) return opts[0]!;
  const sorted = [...opts].sort((a, b) => node(a).y - node(b).y);
  if (p.lane === "north") return sorted[0]!;
  if (p.lane === "south") return sorted[sorted.length - 1]!;
  return sorted[int(rng, sorted.length)]!;
}

export type AutoResult = {
  end: "demoEnd" | "gameOver" | "stuck";
  reason?: string;
  days: number;
  battles: number;
  actions: number;
  steps: number;
  lostPilots: string[];
  people: number;
  flags: Record<string, unknown>;
  path: string[];
  uiOps: number;
  sceneLines: number;
  sceneChars: number;
  choices: number;
  hubVisits: number;
  turns: number;
};

export function autoplay(c: Campaign, p: CampaignPolicy, seed: number, maxSteps = 4000, onStep?: (c: Campaign) => void): AutoResult {
  const rng = seedRng(seed);
  let steps = 0;
  let uiOps = 0;
  let sceneLines = 0;
  let sceneChars = 0;
  let choices = 0;
  let hubVisits = 0;
  while (steps++ < maxSteps) {
    onStep?.(c);
    const st = c.stage;
    if (st.t === "demoEnd" || st.t === "gameOver") break;
    switch (st.t) {
      case "scene": {
        const shown = sceneStep(c);
        if (shown.kind === "say") {
          sceneNext(c);
          sceneLines++;
          sceneChars += shown.t.length;
          uiOps++;
        } else if (shown.kind === "choice") {
          sceneChoose(c, chooseIndex(c, p, shown.options, rng));
          choices++;
          uiOps++;
        }
        break;
      }
      case "hub": {
        hubVisits++;
        autoHub(c, p);
        uiOps += 6;
        const act = hubChoice(c, p);
        if (act === "rest") rest(c);
        else if (act === "gather") gather(c);
        else if (act === "sortie") sortie(c);
        else openRoute(c);
        uiOps++;
        break;
      }
      case "route": {
        const to = pickRoute(c, p, rng);
        if (!to) {
          backToHub(c);
          break;
        }
        travel(c, to);
        uiOps += 2;
        break;
      }
      case "deploy": {
        autoHub(c, p);
        if (!muster(c)) cobble(c);
        deploy(
          c,
          deployable(c).map((d) => d.frame.id),
        );
        uiOps += 3;
        if (c.stage.t === "deploy")
          return {
            end: "stuck",
            reason: "出撃できる機体が無い",
            days: c.day,
            battles: c.stats.battles,
            actions: c.stats.actions,
            steps,
            lostPilots: [],
            people: c.res.people,
            flags: c.flags,
            path: c.visited,
            uiOps,
            sceneLines,
            sceneChars,
            choices,
            hubVisits,
            turns: c.stats.turns,
          };
        break;
      }
      case "battle": {
        let g = 0;
        const ally = p.battleBy?.[st.mission] ?? p.battle;
        while (st.battle.phase !== "ended" && g++ < 80) runAllyTurn(st.battle, ally);
        if (st.battle.phase !== "ended")
          return {
            end: "stuck",
            reason: `戦闘が終わらない ${st.mission}`,
            days: c.day,
            battles: c.stats.battles,
            actions: c.stats.actions,
            steps,
            lostPilots: [],
            people: c.res.people,
            flags: c.flags,
            path: c.visited,
            uiOps,
            sceneLines,
            sceneChars,
            choices,
            hubVisits,
            turns: c.stats.turns,
          };
        st.battle.events = [];
        endBattle(c);
        break;
      }
      case "result":
        leaveResult(c);
        uiOps++;
        break;
    }
  }
  const st = c.stage;
  return {
    end: st.t === "demoEnd" ? "demoEnd" : st.t === "gameOver" ? "gameOver" : "stuck",
    reason: st.t === "gameOver" ? st.reason : undefined,
    days: c.day,
    battles: c.stats.battles,
    actions: c.stats.actions,
    steps,
    lostPilots: Object.values(c.pilots)
      .filter((x) => !x.alive)
      .map((x) => x.name),
    people: c.res.people,
    flags: c.flags,
    path: c.visited,
    uiOps,
    sceneLines,
    sceneChars,
    choices,
    hubVisits,
    turns: c.stats.turns,
  };
}
