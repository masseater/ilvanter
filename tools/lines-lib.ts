import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { setRecordEvents } from "../src/core/battle.ts";
import { echoOf, newCampaign, type Campaign } from "../src/core/campaign.ts";
import { eventOpen } from "../src/core/flow.ts";
import { passed } from "../src/core/campaign.ts";
import { applyEffect, fill, sceneOps, setScenes, test, type Effect, type Op } from "../src/core/story.ts";
import { EVENTS, type DeckEvent } from "../src/data/events.ts";
import { PILOTS } from "../src/data/roster.ts";
import { scene } from "../src/data/scenes.ts";
import { node } from "../src/data/route.ts";

export type Problem = { rule: string; scene: string; pc: number; text: string; state: string };

const MORTAL = Object.keys(PILOTS).filter((id) => id !== "sendo");
const PERSONS: Record<string, string> = {
  ロク: "作業員ロク",
  ユイ: "信号番のユイ",
  ゲン: "坑夫のゲン",
  カヤ: "堰守のカヤ",
  ヨシ: "沼守りのヨシ",
  イサ: "見張りのイサ",
  ナツ: "車掌の娘ナツ",
  テツ: "迷子のテツ",
  オト: "潮見のオト",
};

const MOURN = /……|いない|死|呑まれ|石に|石だ|失っ|置いてき|残して|残した|戻らな|帰らな|眠れ|弔|名前を|名を/;
const LIGHTEN: (keyof Effect)[] = ["drop", "dropHeaviest", "scrapHeaviest", "sellSpares"];
const VALLEY = new Set(["quarry", "cliff", "tunnel", "tower", "eve", "pass"]);
const ASKS = /[？?]$|……$/;
const ANSWERS = /^(どっちも|そう|ああ|いや|うん|ええ|拾えるな|分かった|それでいい|……あれは|あれは|違う)/;

type Ctx = { lightened: boolean; label?: boolean; event?: boolean; chosen?: boolean };
type Claim = { re: RegExp; why: string; ok: (c: Campaign, ctx: Ctx) => boolean };
const passDone = passed;
const CLAIMS: Claim[] = [
  {
    re: /峠|白蛇|門の前|番人|角の音/,
    why: "峠を越えた後の夜に、これからの峠の話をする",
    ok: (c, x) => !x.event || !passDone(c),
  },
  { re: /峠の前に|峠を越える前|峠はまだ|明日、峠|峠を越えたら/, why: "峠より前の言葉が、峠の後に出る", ok: (c) => !passDone(c) },
  { re: /峠を越えた(?!ら)|峠の向こうに着/, why: "峠の後の言葉が、峠より前に出る", ok: (c) => passDone(c) },
  { re: /谷へ|谷に|谷底/, why: "谷の無い場所で谷と言う", ok: (c) => VALLEY.has(c.node) || /谷|崖/.test(node(c.node).label) },
  { re: /軽くなる|軽くなった/, why: "何も降ろしていないのに軽くなると言う", ok: (_c, x) => x.lightened || !!x.label },
  {
    re: /ニレ.*(もう見えない|地図に無い)/,
    why: "潮がまだ届いていない集落を、呑まれたと言う",
    ok: (c) => passDone(c) || c.tide >= node("elm").x,
  },
  {
    re: /母脚の(替えの)?関節|関節は(持ち帰れ|倉)/,
    why: "手元に無い関節を、ある前提で話す",
    ok: (c, x) => c.relics.includes("joint") || c.node === "yard" || !x.event,
  },
  { re: /心臓を積んで(?!い)|心臓が鳴|心臓の音/, why: "心臓を積んでいないのに積んでいる前提で話す", ok: (c) => c.relics.includes("heart") },
];

function summary(c: Campaign): string {
  const dead = Object.values(c.pilots)
    .filter((p) => !p.alive)
    .map((p) => p.name);
  return `${c.day}日目 ${node(c.node).label}${dead.length ? ` 倒れた乗り手:${dead.join("・")}` : ""}${c.relics.includes("heart") ? " 心臓あり" : ""}${passDone(c) ? " 峠の後" : ""}`;
}

const joinCache = new Map<string, Set<string>>();
function joins(id: string): Set<string> {
  let out = joinCache.get(id);
  if (!out) {
    out = new Set();
    for (const op of sceneOps(id)) if (op.op === "do" && op.effect.join) out.add(op.effect.join);
    joinCache.set(id, out);
  }
  return out;
}

const personCache = new Map<string, Set<string>>();
function persons(id: string): Set<string> {
  let out = personCache.get(id);
  if (!out) {
    out = new Set();
    for (const op of sceneOps(id))
      if (op.op === "do" && op.effect.rescue) for (const k of Object.keys(PERSONS)) if (op.effect.rescue.includes(k)) out.add(k);
    personCache.set(id, out);
  }
  return out;
}

function checkSay(
  scene: string,
  pc: number,
  s: string,
  t: string,
  c: Campaign,
  ctx: Ctx,
  prev: { s: string; t: string } | null,
  out: Problem[],
) {
  const st = summary(c);
  if (prev && s !== prev.s && s !== "narr" && s !== "choice" && (ASKS.test(prev.t) || ANSWERS.test(t)))
    out.push({ rule: "話し手が倒れて前の台詞が飛んだのに、受け答えが残る", scene, pc, text: `（飛んだ）${prev.t}　→　${t}`, state: st });
  if (PILOTS[s] && !c.pilots[s] && !joins(scene).has(s)) out.push({ rule: "まだ乗っていない乗り手が話す", scene, pc, text: t, state: st });
  for (const p of Object.values(c.pilots))
    if (!p.alive && t.includes(p.name) && !MOURN.test(t))
      out.push({ rule: "倒れた乗り手を生きている前提で話す", scene, pc, text: t, state: st });
  const here = persons(scene);
  for (const [k, full] of Object.entries(PERSONS)) {
    if (!t.includes(k) || here.has(k) || MOURN.test(t)) continue;
    if (!(c.rescued ?? []).includes(full)) out.push({ rule: "連れていない人を、いる前提で話す", scene, pc, text: t, state: st });
  }
  for (const cl of CLAIMS) if (cl.re.test(t) && !cl.ok(c, ctx)) out.push({ rule: cl.why, scene, pc, text: t, state: st });
}

const CLAIMED: (keyof Effect)[] = [
  "give",
  "join",
  "drop",
  "heal",
  "part",
  "crew",
  "repairAll",
  "scrapHeaviest",
  "dropHeaviest",
  "xp",
  "aim",
  "relic",
  "sellSpares",
  "wearSpares",
];

const bare = (c: Campaign) => JSON.stringify({ ...c, journal: [], stage: null });

export function idleEffects(c: Campaign, e: Effect): string[] {
  const claimed = CLAIMED.filter((k) => e[k] !== undefined && !(k === "give" && Object.values(e.give!).every((n) => n <= 0)));
  const idle = claimed.filter((k) => {
    const v = structuredClone(c);
    applyEffect(v, { [k]: e[k] } as Effect);
    return bare(v) === bare(c);
  });
  return idle.length === claimed.length ? idle : [];
}

function filled(scene: string, pc: number, t: string, c: Campaign, ops: Op[], out: Problem[]): string {
  try {
    return fill(c, t, { ops, pc });
  } catch (e) {
    out.push({ rule: "数字の差し込みが解けない", scene, pc, text: `${t}（${(e as Error).message}）`, state: summary(c) });
    return t;
  }
}

function walk(scene: string, c0: Campaign, pc0: number, out: Problem[]) {
  const ops: Op[] = sceneOps(scene);
  const stack: { c: Campaign; pc: number; prev: { s: string; t: string } | null; ctx: Ctx }[] = [
    { c: structuredClone(c0), pc: pc0, prev: null, ctx: { lightened: false, event: scene.startsWith("ev_") } },
  ];
  let budget = 0;
  while (stack.length && budget++ < 2000) {
    const cur = stack.pop()!;
    const c = cur.c;
    const ctx = cur.ctx;
    let pc = cur.pc;
    let prev = cur.prev;
    for (let guard = 0; guard < 400; guard++) {
      const op = ops[pc];
      if (!op || op.op === "battle" || op.op === "end") break;
      if (op.op === "say") {
        const t = filled(scene, pc, op.t, c, ops, out);
        if (c.pilots[op.s] && !c.pilots[op.s]!.alive) prev = { s: op.s, t };
        else {
          checkSay(scene, pc, op.s, t, c, ctx, prev, out);
          prev = null;
        }
        pc++;
      } else if (op.op === "choice") {
        if (!op.options.some((o) => !o.if || test(c, o.if)))
          out.push({ rule: "選べる選択肢が一つも無い", scene, pc, text: op.options.map((o) => o.label).join(" / "), state: summary(c) });
        for (const o of op.options) {
          if (o.if && !test(c, o.if)) continue;
          checkSay(scene, pc, "choice", filled(scene, pc, o.label, c, ops, out), c, { ...ctx, label: true }, null, out);
          stack.push({ c: structuredClone(c), pc: o.to, prev: null, ctx: { ...ctx, chosen: true } });
        }
        break;
      } else if (op.op === "jumpUnless") {
        pc = test(c, op.cond) ? pc + 1 : op.to;
        prev = null;
      } else if (op.op === "jump") {
        pc = op.to;
        prev = null;
      } else {
        if (ctx.chosen)
          for (const k of idleEffects(c, op.effect) as (keyof Effect)[])
            out.push({ rule: "選んだ結果が何も変えない", scene, pc, text: `${k}: ${JSON.stringify(op.effect[k])}`, state: summary(c) });
        if (LIGHTEN.some((k) => op.effect[k])) ctx.lightened = true;
        applyEffect(c, op.effect);
        pc++;
      }
    }
  }
}

export type Coverage = { states: number; scenes: Set<string>; events: Set<string> };

export function checkLines(seeds = 6, extra: DeckEvent[] = []): { problems: Problem[]; coverage: Coverage } {
  setRecordEvents(false);
  const deck = [...EVENTS, ...extra];
  if (extra.length) setScenes((id) => deck.find((e) => e.id === id) ?? scene(id));
  const found: Problem[] = [];
  const cov: Coverage = { states: 0, scenes: new Set(), events: new Set() };
  const seen = new Set<string>();
  const visit = (id: string, c: Campaign, pc: number) => {
    const alive = Object.values(c.pilots)
      .filter((p) => p.alive)
      .map((p) => p.id)
      .join(",");
    const key = `${id}@${pc}|${alive}|${c.relics.join(",")}|${passDone(c)}|${(c.rescued ?? []).join(",")}|${c.node}`;
    if (seen.has(key)) return;
    seen.add(key);
    cov.states++;
    (id.startsWith("ev_") ? cov.events : cov.scenes).add(id);
    walk(id, c, pc, found);
  };
  const variants = (c: Campaign): Campaign[] => {
    const out = [c];
    if (c.stats.battles < 1) return out;
    for (const id of MORTAL) {
      if (!c.pilots[id]?.alive || !c.frames.some((f) => f.pilot === id)) continue;
      const v = structuredClone(c);
      v.pilots[id]!.alive = false;
      out.push(v);
    }
    return out;
  };
  const open = (c: Campaign, e: DeckEvent) => eventOpen({ ...c, flags: { ...c.flags, [`seen_${e.id}`]: false } }, e);
  const RARE = ["seeds", "sleepers"];
  const withRelics = (c: Campaign): Campaign[] => {
    const missing = RARE.filter((r) => !c.relics.includes(r));
    if (!missing.length) return [c];
    const v = structuredClone(c);
    v.relics.push(...missing);
    return [c, v];
  };
  for (const p of CAMPAIGN_POLICIES)
    for (let s = 0; s < seeds; s++) {
      let echo = null;
      for (const cycle of [1, 2]) {
        const c = newCampaign(3000 + s, "normal", cycle, echo);
        let prevStage = "";
        autoplay(c, p, s, 4000, (cc) => {
          const st = cc.stage;
          if (st.t === "scene" && (st.pc === 0 || prevStage === "result")) {
            const ev = deck.find((e) => e.id === st.id);
            for (const v of variants(cc)) if (!ev || st.pc > 0 || open(v, ev)) visit(st.id, v, st.pc);
            if (st.pc === 0 && ev)
              for (const e of deck)
                if (e.id !== st.id && (passDone(cc) || !cc.flags[`seen_${e.id}`]))
                  for (const v of variants(cc).flatMap(withRelics)) if (open(v, e)) visit(e.id, v, 0);
          }
          prevStage = st.t;
        });
        echo = echoOf(c);
      }
    }
  const uniq = new Map<string, Problem>();
  for (const p of found) {
    const k = `${p.rule}|${p.scene}|${p.pc}|${p.text}`;
    if (!uniq.has(k)) uniq.set(k, p);
  }
  return { problems: [...uniq.values()], coverage: cov };
}
