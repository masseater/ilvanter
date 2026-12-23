import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

type Fault = [promise: string, file: string, find: string, put: string];

const C = "src/core/campaign.ts";
const B = "src/core/battle.ts";
const S = "src/core/story.ts";
const F = "src/core/flow.ts";
const R = "src/data/roster.ts";

const FAULTS: Fault[] = [
  ["寺：一晩休むと負傷が癒える", S, "for (const p of hurt) p.injury = 0;", ""],
  ["崖：縄があると日数が減る", C, `n.id === "cliff" && c.flags.cliff_short`, `n.id === "cliff" && c.flags.never`],
  ["配給：糧の減りが下がる", C, "return c.flags.ration ? Math.min(", "return c.flags.never ? Math.min("],
  [
    "配給：人が半端でも必ず下がる",
    C,
    "Math.min(Math.ceil(c.res.people / (eaters + 3)), Math.max(1, full - 1))",
    "Math.ceil(c.res.people / (eaters + 3))",
  ],
  ["盾：胴への弾を受ける", B, "if (arm && next(b.rng) < SHIELD_CATCH)", "if (arm && next(b.rng) < 0)"],
  ["盾：受ける割合", B, "next(b.rng) < SHIELD_CATCH", "next(b.rng) < SHIELD_CATCH * 2"],
  ["盾：壊れたら受けない", B, "intact(u, s) && !!part(u.parts[s]!.def).shield", "!!u.parts[s] && !!part(u.parts[s]!.def).shield"],

  ["堰：水門を閉じると潮が遅れる", C, `lag: TERMS.weirDelay`, "lag: 0"],
  ["堰：遅れが潮の寄せに消される", B, "const lag = m.tide.lag ?? 0;", "const lag = cols > 0 ? 0 : (m.tide.lag ?? 0);"],
  ["堰：遅れる番の数", C, `lag: TERMS.weirDelay`, "lag: TERMS.weirDelay - 1"],
  ["隧道：崩すと潮が早まる", C, "lag: -TERMS.tunnelHaste", "lag: 0"],
  ["葦原：回ると潮が早まる", C, "lag: -TERMS.marshHaste", "lag: 0"],
  ["早まりの余地を寄せが食う", B, "Math.max(1 + haste,", "Math.max(1,"],
  ["潮の文に書く番", B, "第${plan.first}番の終わり", "第${plan.first + 1}番の終わり"],
  ["潮の文に書く理由", C, `cause: "水門を閉じた"`, `cause: "潮が満ちた"`],
  ["堰：流れるのは上流の樽だけ", C, `pickups.filter((p) => p.id !== "upstream")`, "pickups.slice(1)"],
  ["隧道：獣の増援が来ない", C, `(reinforcements ?? []).filter((r) => r.type !== "beast")`, "reinforcements"],
  ["葦原：大きな獣が一頭減る", C, `enemies = enemies.filter((e) => e.type !== "beast");`, "enemies = [...enemies];"],
  [
    "窪地：心臓を積むと潮守が増える",
    C,
    `missionId === "hollow" && c.relics.includes("heart")`,
    `missionId === "hollow" && c.relics.includes("never")`,
  ],
  ["峠：道を聞くと潮守が減る", C, "if (c.flags.pass_scouted && passLate(c) === 0)", "if (c.flags.never)"],
  ["峠：遅れて着いても道を聞けば減る", C, "passLate(c) - (c.flags.pass_scouted ? TERMS.scoutKeepers : 0)", "passLate(c)"],
  ["峠：見取り図で潮守が減る", C, `if (c.relics.includes("chart")) enemies =`, `if (c.relics.includes("never")) enemies =`],
  ["峠：遅れると潮守が増える", C, "Math.min(TERMS.lateKeepers, c.day - PASS_GATHER_DAY)", "Math.min(0, c.day - PASS_GATHER_DAY)"],
  ["峠：手紙でエダの角が一度だけになる", C, "b.ringLimit = TERMS.edaRings", "b.ringLimit = 9"],
  ["角に招かれた潮で人が減る", C, "c.res.people -= toll;", ""],
  ["残した獣で潮が近づく", C, "c.tide += pu.beasts * PURSUIT_TIDE;", ""],
  [
    "残した獣の潮の日数の表示",
    C,
    "潮が${tideDays(c, pu.beasts * PURSUIT_TIDE)}日ぶん",
    "潮が${(pu.beasts * PURSUIT_TIDE).toFixed(1)}日ぶん",
  ],
  ["残した白蛇で潮が近づく", C, "c.tide += PURSUIT_BOSS;", ""],
  ["残した野盗が糧を盗む", C, "c.res.provisions -= food;", ""],
  ["配給：夜の整備が下がる", C, "(c.flags.ration ? TERMS.rationToll : 0)", "0"],
  ["甲板員：夜の整備が上がる", C, "CREW_REPAIR + Number(c.flags.crew ?? 0)", "CREW_REPAIR"],
  [
    "整備できない夜",
    C,
    "if (c.flags.no_repair_tonight) delete c.flags.no_repair_tonight;\n    else {",
    "delete c.flags.no_repair_tonight;\n    {",
  ],
  ["整備できない夜は一晩だけ", C, "if (c.flags.no_repair_tonight) delete c.flags.no_repair_tonight;", "if (c.flags.no_repair_tonight) ;"],
  ["整備できない夜の出来事は続かない", F, "!(c.flags.no_repair_tonight && spendsNight(e.id)) &&", ""],
  ["日が経つと負傷が治る", C, "if (p.injury > 0) p.injury--;", ""],
  [
    "昇格：後で選んでも残る",
    R,
    "base.traits.length + p.rank - base.rank - p.traits.length",
    "Math.min(1, base.traits.length + p.rank - base.rank - p.traits.length)",
  ],
  ["昇格：飛ばした位の技から選ぶ", R, "tiers.find((ts) => !ts.some((t) => learned.includes(t))) ?? tiers.at(-1)", "tiers.at(-1)"],
  [
    "昇格：一度に二つ上がる",
    C,
    "while (p.rank < MAX_RANK && p.xp >= XP_RANK[p.rank]!) p.rank++;",
    "if (p.rank < MAX_RANK && p.xp >= XP_RANK[p.rank]!) p.rank++;",
  ],
  ["効果：資源", S, "c.res[k] = Math.max(0, c.res[k] + v);", ""],
  ["効果：乗り手が加わる", S, "if (e.join && PILOTS[e.join]", "if (!e.join && PILOTS[e.join!]"],
  ["効果：殻が加わる", S, "if (e.frame) {", "if (!e.frame) {} else if (c.day < 0) {"],
  ["効果：遺物を降ろす", S, "if (e.drop) jettison(c, { relic: e.drop });", ""],
  ["効果：潮が近づく", S, "if (e.tide) c.tide += e.tide;", ""],
  ["効果：半日", S, "if (e.halfDay) c.tide += tidePerDay(c) * 0.5;", ""],
  ["効果：脚が傷む", S, "legs.hp = Math.max(1, legs.hp - e.wearLegs);", "legs.hp = legs.hp;"],
  ["支え：脚が無いのに選べる", S, `"soundLegs" in`, `"noLegs" in`],
  ["効果：潮までの余り", S, "if (e.tideMargin !== undefined)", "if (e.tideMargin === -1)"],
  ["効果：日が経つ", S, "if (e.days) notes.push(...passDays(c, e.days));", ""],
  ["効果：部位", S, "if (e.part) addPart(c, e.part.def, e.part.hp);", ""],
  ["効果：甲板員", S, "if (e.crew) c.flags.crew", "if (!e.crew) c.flags.never"],
  ["効果：すべて直す", S, "if (e.repairAll) {", "if (c.day < 0) {"],
  ["効果：壊れた部位も直す", S, `(p.hp > 0 || e.repairAll === "broken")`, "p.hp > 0"],
  [
    "効果：予備を資材に",
    S,
    "notes.push(`${part(heavy.def).name}を資材${dismantle(c, heavy.uid)}に変えた`)",
    "notes.push(`${part(heavy.def).name}を資材0に変えた`)",
  ],
  ["効果：予備を降ろす", S, "jettison(c, { uid: heavy.uid });", ""],
  ["効果：一番重いものを選ぶ", S, "part(b.def).weight - part(a.def).weight", "part(a.def).weight - part(b.def).weight"],
  ["効果：経験", S, "if (p) gainXp(p, e.xp.n);", ""],
  ["効果：命中", S, "if (p) p.aim += e.aim.n;", ""],
  ["効果：遺物を積む", S, "if (e.relic && !c.relics.includes(e.relic)) c.relics.push(e.relic);", ""],
  ["効果：予備が傷む", S, "for (const sp of worn) sp.hp = Math.max(1, sp.hp - e.wearSpares);", ""],
  ["効果：予備を糧に換える", S, "c.res.provisions += spares.length * e.sellSpares;", ""],
  ["効果：救った人の記録", S, "if (e.rescue) rescue(", "if (e.rescue && c.day < 0) rescue("],
  ["効果：旗", S, "if (e.set) Object.assign(c.flags, e.set);", ""],
  ["鉄背：潮を引く", C, "c.parts.reduce((a, p) => a + (part(p.def).tidePull ?? 0), 0)", "0"],
  ["遺物：潮を引く", C, "c.relics.reduce((a, r) => a + (RELICS[r]?.pull ?? 0), 0)", "0"],
  ["遺物：積める量", C, "return hull + c.relics.reduce((a, r) => a + (RELICS[r]?.hold ?? 0), 0);", "return hull;"],
  ["重すぎると一日余計にかかる", C, "return base + (overloaded(c) ? 1 : 0);", "return base;"],
  ["休む：一日", F, "const notes = passDays(c, 1);", "const notes: string[] = [];"],
  ["集める：糧が入る", F, "c.res.provisions += got;", ""],
  ["集める：潮が半日ぶん近づく", F, "c.tide += tidePerDay(c) * GATHER_TIDE;", ""],
  ["集める：一度だけ", F, "c.flags[`gathered_${c.node}`] = true;", ""],
  ["寄り道：半日", F, "c.tide += tidePerDay(c) * SORTIE_TIDE;", ""],
  ["寄り道：一度だけ", F, "c.flags[`sortie_${c.node}`] = true;\n  c.flags[`sortie_${s.mission}`] = true;", ""],
  ["梁：積める量が減る", C, "HOLD_BASE - Number(c.flags.cobbled ?? 0) * BEAM_HOLD", "HOLD_BASE"],
  ["梁：今夜は直らない", C, "c.flags.no_repair_tonight = true;", ""],
  ["鋳る：資材が減る", C, "c.res.scrap -= FORGE_COST;", ""],
  ["直す：資材が減る", C, "c.res.scrap -= cost;", ""],
  ["解く：資材が増える", C, "c.res.scrap += v;", ""],
  ["持ち帰った物資が入る", C, "c.res[cg.what] += cg.amount;", ""],
  ["持ち帰った部位が入る", C, "keep.add(addPart(c, cg.def, cg.hp).uid);", ";"],
  ["持ち帰った遺物が入る", C, "if (!c.relics.includes(cg.id)) c.relics.push(cg.id);", ""],
  ["連れ帰った人が増える", C, `if (cg.id !== "eda" && cg.id !== "nana") c.res.people += 1;`, ""],
  ["二周目：角が固くなる", C, "if (c.flags.echo_horn) u.parts.back", "if (c.flags.never) u.parts.back"],
  ["二周目：門が厚くなる", C, 'if (missionId === "pass") b.gateHp = gateHp(c);', ""],
  [
    "二周目：立て直した門も厚い",
    B,
    'setTerrain(b, i, "gate");\n    b.pillarHp[i] = b.gateHp ?? GATE_HP;',
    'setTerrain(b, i, "gate");\n    b.pillarHp[i] = GATE_HP;',
  ],
  ["二周目：門の発数の台詞", S, "gateHp(c)", "6"],
  ["二周目：ソウの殻", C, 'f.pilot = "sou";', ""],
  ["二周目：オト", C, `c.flags.echo_oto = true;`, ""],
  ["二周目：ニレ", C, `c.flags.echo_elm = true;`, ""],
  ["二周目：南の旧道", C, "if (n.secret && c.cycle < 2) return false;", "if (n.secret) return false;"],
  ["結び方が次の周へ渡る", C, "horn: !!c.flags.horn_broken", "horn: false"],
  ["崖の日数の台詞", F, "c.flags.trip_days = days;", "c.flags.trip_days = 2;"],
  ["技：導き", B, `b.pilots[o.pilotId]?.traits.includes("lead") &&`, "false &&"],
  ["技：拾い屋", B, `if (pilot?.traits.includes("scavenger")) c +=`, "if (false) c +="],
  ["技：早足", B, `if (pilot?.traits.includes("swift")) mp +=`, "if (false) mp +="],
  ["技：狙い手", B, `if (pen && pilot?.traits.includes("marksman"))`, "if (false)"],
  ["技：沈着", B, `traits.includes("steady") ? 0 : REACTION_PENALTY`, `traits.includes("steady") ? REACTION_PENALTY : REACTION_PENALTY`],
  ["技：継ぎ手", B, `!pilot?.traits.includes("mender") || `, "true || "],
  ["技：頑丈", C, `(p.traits.includes("sturdy") ? TRAIT_VALUE.sturdy : 0)`, "0"],
  [
    "行路の地名の重なり",
    "src/render/mapLabels.ts",
    "export function placeLabels(",
    "export const placeLabels = (p: { x: number }[], _s: unknown) => p.map(() => 0);\nexport function oldLabels(",
  ],
];

const root = join(import.meta.dirname, "..");
const hintFaults = (): Fault[] => {
  const text = readFileSync(join(root, "src/data/route.ts"), "utf8");
  return [...text.matchAll(/sortie: \{[^}]*?hint: "([^"]+)"/g)].map((m) => [
    `寄り道：案内「${m[1]!.slice(0, 12)}」に無い荷`,
    "src/data/route.ts",
    m[0],
    m[0].replace(m[1]!, `重砲の腕がある。${m[1]!}`),
  ]);
};

const args = process.argv.slice(2);
const lanes = Number(args[0] ?? 4);
const only = args[1];
const out = args[2];
const list = [...FAULTS, ...hintFaults()].filter((f) => !only || new RegExp(only).test(f[0]));

const run = (cwd: string, files: string[]) =>
  new Promise<{ ok: boolean; text: string }>((done) => {
    const p = spawn("vp", ["test", "run", "--bail", "1", ...files], { cwd, env: { ...process.env, NO_COLOR: "1" } });
    let text = "";
    p.stdout.on("data", (d) => (text += d));
    p.stderr.on("data", (d) => (text += d));
    p.on("close", (code) => done({ ok: code === 0, text }));
  });

const rows: { promise: string; how: string; caught: string }[] = [];
const queue = list.map((f, i) => ({ f, i }));

async function lane() {
  const dir = mkdtempSync(join(tmpdir(), "mutate-"));
  for (const n of readdirSync(root))
    if (!["node_modules", ".git", "dist", "docs", "public"].includes(n)) cpSync(join(root, n), join(dir, n), { recursive: true });
    else if (n !== ".git" && n !== "dist") symlinkSync(join(root, n), join(dir, n));
  for (let job = queue.shift(); job; job = queue.shift()) {
    const [promise, file, find, put] = job.f;
    const path = join(dir, file);
    const whole = readFileSync(path, "utf8");
    if (whole.split(find).length < 2) {
      rows[job.i] = { promise, how: file, caught: "壊す場所が見つからない" };
      console.log(`？ ${promise}`);
      continue;
    }
    writeFileSync(
      path,
      whole.replace(find, () => put),
    );
    let { ok, text } = await run(dir, ["tests/choices.test.ts"]);
    if (ok) ({ ok, text } = await run(dir, []));
    writeFileSync(path, whole);
    const fail = /FAIL\s+(tests\/\S+)(?: > )?(.*)/.exec(text);
    rows[job.i] = { promise, how: file, caught: ok ? "" : fail ? `${fail[2] || "読み込みに失敗"}（${fail[1]}）` : "実行に失敗" };
    console.log(`${ok ? "×通った" : "○落ちた"} ${promise}${ok ? "" : ` ← ${rows[job.i]!.caught}`}`);
  }
  rmSync(dir, { recursive: true });
}

await Promise.all(Array.from({ length: lanes }, lane));
const missed = rows.filter((r) => !/tests\//.test(r.caught) || r.caught.startsWith("読み込み"));
console.log(`壊した${rows.length}件のうち落ちた${rows.length - missed.length}件、確かめられない${missed.length}件`);
if (out)
  writeFileSync(
    out,
    `# 仕組みを壊す検査\n\n約束ごとに仕組みの側を1か所壊し、テストを走らせた。通れば残りのテストもすべて走らせる。${rows.length}件のうち${rows.length - missed.length}件でテストが落ちた。\n\n| 壊した約束 | 壊した場所 | 最初に落ちたテスト |\n|---|---|---|\n${rows
      .map((r) => `| ${r.promise} | ${r.how} | ${r.caught || "通ってしまった"} |`)
      .join("\n")}\n\n作り直すときは \`node tools/mutate.ts 4 "" docs/evidence/mutations.md\`。\n`,
  );
if (missed.length) process.exitCode = 1;
