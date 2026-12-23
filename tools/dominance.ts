import { writeFileSync } from "node:fs";
import { runAllyTurn, planEnemy, chooseLoot, ALLY_POLICIES, type AllyPolicy } from "../src/core/ai.ts";
import { createBattle, setEnemyPlanner, setLootPicker, setRecordEvents, type AllyInput } from "../src/core/battle.ts";
import { part } from "../src/data/parts.ts";
import { MISSIONS } from "../src/data/missions.ts";
import { PILOTS, START_FRAMES } from "../src/data/roster.ts";
import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { echoOf, newCampaign, pursuers, PURSUIT_TIDE, PURSUIT_FOOD, type Echo } from "../src/core/campaign.ts";
import type { Pilot, Slot } from "../src/core/types.ts";
import { pool } from "./pool.ts";

setEnemyPlanner(planEnemy);
setLootPicker(chooseLoot);
setRecordEvents(false);

const NAME: Record<AllyPolicy, string> = {
  assault: "突撃",
  dismantle: "解体",
  cautious: "慎重",
  greedy: "強欲",
  tactician: "読み",
  evasive: "避け",
  horn: "角狙い",
};
const extra = [
  { id: "f3", name: "クグイ", parts: { core: "core_old", legs: "legs_raider", armR: "arm_rifle", armL: "arm_hook" } },
  { id: "f4", name: "ヒバリ", parts: { core: "core_std", legs: "legs_light", armR: "arm_scatter", armL: "arm_blade", back: "back_boost" } },
];
const frames = [...START_FRAMES, ...extra];
const pilotIds = ["sendo", "haru", "mio", "tou"];
const allies = (n: number): AllyInput[] =>
  frames.slice(0, n).map((f, i) => ({
    id: `a${i}`,
    name: f.name,
    pilotId: pilotIds[i]!,
    frameId: f.id,
    parts: Object.fromEntries(Object.entries(f.parts).map(([s, d]) => [s, { def: d, hp: part(d!).armor }])) as Partial<
      Record<Slot, { def: string; hp: number }>
    >,
  }));
const pilots: Record<string, Pilot> = structuredClone(PILOTS);
const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;
const se = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, xs.length - 1) / xs.length);
};
const pairedClear = (a: number[], b: number[]) => {
  const d = a.map((x, i) => x - b[i]!);
  return mean(d) > 1.96 * se(d);
};
const ci = (k: number, n: number) => {
  const p = k / n;
  const h = 1.96 * Math.sqrt((p * (1 - p)) / n);
  return `${Math.round(Math.max(0, p - h) * 100)}〜${Math.round(Math.min(1, p + h) * 100)}%`;
};
const N = Number(process.argv[2] ?? 200);
const C = Number(process.argv[3] ?? 200);
const S = Number(process.argv[4] ?? 100);

type Job =
  | { k: "fight"; mission: string; a: AllyPolicy }
  | { k: "base"; p: number; cycle: number }
  | { k: "swap"; mission: string; a: AllyPolicy; p: number; cycle: number; seeds: number[]; echo: (Echo | null)[] }
  | { k: "run"; p: number };

function fight(mid: string, p: AllyPolicy) {
  const m = MISSIONS[mid]!;
  const r = { per: [] as number[], esc: 0, lost: 0, loot: 0, left: 0, quiet: 0, enemyTurns: 0, firstQuiet: 0, firstTurns: 0 };
  for (let s = 0; s < N; s++) {
    const b = createBattle(m, allies(m.allyStart.length), pilots, 100 + s, "normal");
    let g = 0;
    while (b.phase !== "ended" && g++ < 60) {
      runAllyTurn(b, p);
      if (g === 1 && (b.phase as string) !== "ended") {
        r.firstTurns++;
        if ((b.stats.quietTurns ?? 0) > 0) r.firstQuiet++;
      }
    }
    r.quiet += b.stats.quietTurns ?? 0;
    r.enemyTurns += b.stats.enemyTurns ?? 0;
    const e = b.result === "escaped" ? 1 : 0;
    const l = b.units.filter((u) => u.side === "ally" && (u.state === "down" || u.state === "stone")).length;
    const o = b.units.filter((u) => u.side === "ally" && u.state === "out").reduce((a, u) => a + u.cargo.length, 0);
    const pu = pursuers(b);
    r.esc += e;
    r.lost += l;
    r.loot += o;
    r.left += pu.beasts + pu.raiders;
    r.per.push(o - 2 * l - 4 * (1 - e) - 0.5 * (pu.beasts + pu.raiders));
  }
  return r;
}

function reachedBy(pi: number, cycle: number) {
  const p = CAMPAIGN_POLICIES[pi]!;
  const reached: Record<string, number[]> = {};
  const echoes: (Echo | null)[] = [];
  for (let s = 0; s < S; s++) {
    let echo: Echo | null = null;
    if (cycle === 2) {
      const c1 = newCampaign(7000 + s, "normal", 1);
      autoplay(c1, p, s);
      echo = echoOf(c1);
    }
    echoes.push(echo);
    autoplay(newCampaign(7000 + s, "normal", cycle, echo), p, s, 4000, (cc) => {
      if (cc.stage.t !== "battle") return;
      const list = (reached[cc.stage.mission] ??= []);
      if (list[list.length - 1] !== s) list.push(s);
    });
  }
  return { reached, echo: echoes };
}

function swapped(j: Extract<Job, { k: "swap" }>) {
  const r = { per: [] as number[], win: 0, people: 0 };
  for (const s of j.seeds) {
    const e = autoplay(
      newCampaign(7000 + s, "normal", j.cycle, j.echo[s]!),
      { ...CAMPAIGN_POLICIES[j.p]!, battleBy: { [j.mission]: j.a } },
      s,
    );
    const w = e.end === "demoEnd" && !e.flags.pass_failed ? 1 : 0;
    r.win += w;
    r.people += e.people;
    r.per.push(w + e.people / 1000);
  }
  return r;
}

function whole(pi: number) {
  const r = { ends: 0, shellless: 0, days: 0, people: 0, lost: 0, why: {} as Record<string, number> };
  for (let s = 0; s < C; s++) {
    const e = autoplay(newCampaign(5000 + s, "normal", 1), CAMPAIGN_POLICIES[pi]!, s);
    if (e.end === "demoEnd" && !e.flags.pass_failed) r.ends++;
    else {
      const k = e.end === "demoEnd" ? "峠で殻を全て失った" : `${(e.reason ?? e.end).slice(0, 14)}（${e.path[e.path.length - 1]}）`;
      if (e.end === "demoEnd") r.shellless++;
      r.why[k] = (r.why[k] ?? 0) + 1;
    }
    r.days += e.days;
    r.people += e.people;
    r.lost += e.lostPilots.length;
  }
  return r;
}

const work = (j: Job): unknown =>
  j.k === "fight" ? fight(j.mission, j.a) : j.k === "base" ? reachedBy(j.p, j.cycle) : j.k === "swap" ? swapped(j) : whole(j.p);

const fields = Object.values(MISSIONS);
const firstJobs: Job[] = [
  ...CAMPAIGN_POLICIES.map((_, p) => ({ k: "run" as const, p })),
  ...CAMPAIGN_POLICIES.flatMap((_, p) => [1, 2].map((cycle) => ({ k: "base" as const, p, cycle }))),
  ...fields.flatMap((m) => ALLY_POLICIES.map((a) => ({ k: "fight" as const, mission: m.id, a }))),
];
const done = await pool(import.meta.url, firstJobs, work);
const got = <T>(f: (j: Job) => boolean) => done.filter((_, i) => f(firstJobs[i]!)) as T[];

const lines: string[] = [];
lines.push(`# 単一の必勝戦法がないことの集計`, "");
lines.push(
  `戦闘ごとに${ALLY_POLICIES.length}つの自動方針を各${N}回、全体の通しを各${C}回、戦場ごとの差し替えを各${S}回走らせた。種は固定で、\`node tools/dominance.ts ${N} ${C} ${S}\` で同じ表が出る。`,
  "",
  "避けは、読みと同じ判断に「狙われた殻は、狙った敵の届く範囲の外か離脱の升へ逃げ、離脱の升にいれば離脱する」を足した方針で、敵の狙いの予告を最大限に使う。6回目の評価が指摘した抜け道（狙われた殻を離脱させると敵の番が丸ごと空になる）を突く方針として足した。",
  "",
  "角狙いは、読みと同じ判断の前に「白蛇の角が持ち上がっていれば角を撃ち、そうでなければ角を撃てる升へ先に回る」を足した方針で、7回目の評価が指摘した「峠は第1番に角を2発撃てば決まる」を突く方針として足した。白蛇のいない戦場では読みと同じ動きになる。",
  "",
  "最善は、平均がいちばん高い方針と2番目の方針の差が、同じ種どうしの差の95%信頼区間（差の平均 ± 1.96 × 標準誤差）でゼロを含まないときだけ書く。含むときは「差なし」と書き、最善の数には入れない。",
  "",
);
lines.push("## 戦闘の中だけで見た価値", "");
lines.push(
  `戦闘の価値は「持ち帰った荷 − 2 × 失った機体 − 4 × 帰還できなかった割合 − 0.5 × 戦場に残した敵」で測る。荷は人、部品、物資を含む。残した白化獣は1体につき潮を${PURSUIT_TIDE}日、残した野盗は1人につき糧を${PURSUIT_FOOD}奪う。`,
  "",
);
lines.push(`| 戦場 | ${ALLY_POLICIES.map((p) => NAME[p]).join(" | ")} | 最善 |`, `|---|${ALLY_POLICIES.map(() => "---").join("|")}|---|`);
const best: Record<string, number> = {};
const worst: Record<string, number> = {};
let ties = 0;
for (const m of Object.values(MISSIONS)) {
  const runs: number[][] = [];
  const cells: string[] = [];
  for (const p of ALLY_POLICIES) {
    const { per, esc, lost, loot, left } = got<ReturnType<typeof fight>>((j) => j.k === "fight" && j.mission === m.id && j.a === p)[0]!;
    runs.push(per);
    const v = mean(per);
    cells.push(
      `${v.toFixed(2)}±${(1.96 * se(per)).toFixed(2)}（帰還${((esc / N) * 100).toFixed(0)}% 荷${(loot / N).toFixed(1)} 損${(lost / N).toFixed(2)} 残${(left / N).toFixed(1)}）`,
    );
  }
  const order = runs.map((r, i) => ({ i, v: mean(r) })).sort((a, b) => b.v - a.v);
  const bi = order[0]!.i;
  const wi = order[order.length - 1]!.i;
  const clear = pairedClear(runs[bi]!, runs[order[1]!.i]!);
  if (clear) best[ALLY_POLICIES[bi]!] = (best[ALLY_POLICIES[bi]!] ?? 0) + 1;
  else ties++;
  if (pairedClear(runs[order[order.length - 2]!.i]!, runs[wi]!)) worst[ALLY_POLICIES[wi]!] = (worst[ALLY_POLICIES[wi]!] ?? 0) + 1;
  lines.push(`| ${m.name} | ${cells.join(" | ")} | ${clear ? NAME[ALLY_POLICIES[bi]!] : `差なし（上は${NAME[ALLY_POLICIES[bi]!]}）`} |`);
}
lines.push(
  "",
  `±は平均の95%信頼区間の半幅。2番目との差がはっきりした最善: ${ALLY_POLICIES.map((p) => `${NAME[p]} ${best[p] ?? 0}`).join("、")}、差なし ${ties}。下から2番目との差がはっきりした最悪: ${ALLY_POLICIES.map((p) => `${NAME[p]} ${worst[p] ?? 0}`).join("、")}。`,
  "",
  "この表は戦闘の中で持ち帰った荷の数しか見ない。拾える物を全部拾う強欲は、荷の匂いに寄る白化獣と、荷に引かれる潮で戦闘の中でも損を負い、重さは次の戦場と旅の糧にも響く。その先まで含めた良し悪しは次の表で測る。",
  "",
);

lines.push("## 敵の番が空になる割合", "");
lines.push(
  `敵が一発も撃たずに終わった敵の番の割合。白化獣だけの番も数える。17戦場×各${N}回。`,
  "",
  `| 方針 | ${ALLY_POLICIES.map((p) => NAME[p]).join(" | ")} |`,
  `|---|${ALLY_POLICIES.map(() => "---").join("|")}|`,
);
{
  const all: string[] = [];
  const first: string[] = [];
  for (const p of ALLY_POLICIES) {
    let q = 0,
      t = 0,
      f = 0,
      n = 0;
    for (const r of got<ReturnType<typeof fight>>((j) => j.k === "fight" && j.a === p)) {
      q += r.quiet;
      t += r.enemyTurns;
      f += r.firstQuiet;
      n += r.firstTurns;
    }
    all.push(`${Math.round((q / t) * 100)}%`);
    first.push(`${Math.round((f / n) * 100)}%`);
  }
  lines.push(`| 全ての敵の番 | ${all.join(" | ")} |`, `| 最初の敵の番 | ${first.join(" | ")} |`, "");
}
lines.push(
  "PR 7 時点の main（5eaa5f7）に避けの方針と同じ数え方だけを足して60回ずつ測ると、避けは全ての敵の番の46%、最初の敵の番の65%が空だった（他の方針は27〜32%、12〜31%）。狙いを失った敵が次の殻へ狙いを移して撃つようにし、白化獣が二度駆けて噛むようにした後は、上の表のとおり避けでも敵の番の大半で撃たれる。",
  "",
);

lines.push("## 戦場ごとの最善を通しの結果で測る", "");
lines.push(
  `通しの方針を一つ決め、その戦場の戦闘だけを各方針に差し替えて最後まで走らせ、勝ちの割合を比べる。差し替える前の戦闘は同じ種で同じ展開になるので、違いはその戦場の戦い方だけから来る。土台の方針は、${S}回の通しでその戦場に最も多く着いたものを選ぶ（南の旧道は2周目にしか出ないので、そこに着く数が多い2周目も土台の候補に入れる）。勝ちの割合が同じなら守った人の数で比べる。`,
  "",
  `| 戦場 | 土台 | 着いた回数 | ${ALLY_POLICIES.map((p) => NAME[p]).join(" | ")} | 最善 |`,
  `|---|---|---|${ALLY_POLICIES.map(() => "---").join("|")}|---|`,
);
{
  const bases = CAMPAIGN_POLICIES.flatMap((p, pi) =>
    [1, 2].map((cycle) => ({
      p,
      pi,
      cycle,
      ...got<ReturnType<typeof reachedBy>>((j) => j.k === "base" && j.p === pi && j.cycle === cycle)[0]!,
    })),
  );
  const topOf = (id: string) => [...bases].sort((a, b) => (b.reached[id]?.length ?? 0) - (a.reached[id]?.length ?? 0))[0]!;
  const swaps: Job[] = fields.flatMap((m) => {
    const top = topOf(m.id);
    const seeds = top.reached[m.id] ?? [];
    return seeds.length < 10
      ? []
      : ALLY_POLICIES.map((a) => ({ k: "swap" as const, mission: m.id, a, p: top.pi, cycle: top.cycle, seeds, echo: top.echo }));
  });
  const swapDone = (await pool(import.meta.url, swaps, work)) as ReturnType<typeof swapped>[];
  const cbest: Record<string, number> = {};
  let cties = 0;
  for (const m of Object.values(MISSIONS)) {
    const top = topOf(m.id);
    const seeds = top.reached[m.id] ?? [];
    if (seeds.length < 10) {
      lines.push(`| ${m.name} | — | ${seeds.length} | ${ALLY_POLICIES.map(() => "—").join(" | ")} | 着く通しが少なく測れない |`);
      continue;
    }
    const runs: number[][] = [];
    const cells: string[] = [];
    for (const a of ALLY_POLICIES) {
      const { per, win, people } = swapDone[swaps.findIndex((j) => j.k === "swap" && j.mission === m.id && j.a === a)]!;
      runs.push(per);
      cells.push(`${Math.round((win / seeds.length) * 100)}%（人${(people / seeds.length).toFixed(1)}）`);
    }
    const order = runs.map((r, i) => ({ i, v: mean(r) })).sort((a, b) => b.v - a.v);
    const bi = order[0]!.i;
    const clear = pairedClear(runs[bi]!, runs[order[1]!.i]!);
    if (clear) cbest[ALLY_POLICIES[bi]!] = (cbest[ALLY_POLICIES[bi]!] ?? 0) + 1;
    else cties++;
    lines.push(
      `| ${m.name} | ${top.p.name}${top.cycle === 2 ? "（2周目）" : ""} | ${seeds.length} | ${cells.join(" | ")} | ${clear ? NAME[ALLY_POLICIES[bi]!] : `差なし（上は${NAME[ALLY_POLICIES[bi]!]}）`} |`,
    );
  }
  lines.push(
    "",
    `2番目との差がはっきりした最善: ${ALLY_POLICIES.map((p) => `${NAME[p]} ${cbest[p] ?? 0}`).join("、")}、差なし ${cties}。`,
    "",
  );
}

lines.push(`## 通しの結果（${C}回ずつ）`, "");
lines.push(
  "勝ちは「殻を連れて塩の峠を越え、森の縁に着く」こと。峠で殻を一機も連れ帰れなかった通しは、終幕に着いても「殻を失った渡り」という別の結末になるので負けに数える。",
  "",
);
lines.push(
  `| 方針 | 勝ち | 勝ちの95%信頼区間 | 殻を失って越えた | 潮などで途中で終わった | 平均日数 | 守った人 | 失った乗り手 | 主な敗因 |`,
  `|---|---|---|---|---|---|---|---|---|`,
);
for (const [pi, p] of CAMPAIGN_POLICIES.entries()) {
  const { ends, shellless, days, people, lost, why } = got<ReturnType<typeof whole>>((j) => j.k === "run" && j.p === pi)[0]!;
  const top =
    Object.entries(why)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([k, v]) => `${k} ${v}`)
      .join("、") || "—";
  lines.push(
    `| ${p.name} | ${((ends / C) * 100).toFixed(0)}% | ${ci(ends, C)} | ${((shellless / C) * 100).toFixed(0)}% | ${(((C - ends - shellless) / C) * 100).toFixed(0)}% | ${(days / C).toFixed(1)} | ${(people / C).toFixed(1)} | ${(lost / C).toFixed(2)} | ${top} |`,
  );
}
const out = lines.join("\n") + "\n";
writeFileSync("docs/evidence/dominance.md", out);
console.log(out);
