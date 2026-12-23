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
const AI = "src/core/ai.ts";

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
  ["峠：見取り図で潮守が減る", C, `if (c.relics.includes("chart")) reinforcements =`, `if (c.relics.includes("never")) reinforcements =`],
  ["峠：遅れると潮守が増える", C, "Math.min(TERMS.lateKeepers, c.day - PASS_GATHER_DAY)", "Math.min(0, c.day - PASS_GATHER_DAY)"],
  ["峠：手紙でエダの角が一度だけになる", C, "b.ringLimit = TERMS.edaRings", "b.ringLimit = 9"],
  ["角に招かれた潮で人が減る", C, "c.res.people -= toll;", ""],
  ["残した獣で潮が近づく", C, "p.beasts * PURSUIT_TIDE + (p.boss", "0 + (p.boss"],
  [
    "残した獣の潮の日数の表示",
    C,
    "潮が${tideDays(c, pu.beasts * PURSUIT_TIDE)}日ぶん",
    "潮が${(pu.beasts * PURSUIT_TIDE).toFixed(1)}日ぶん",
  ],
  ["残した白蛇で潮が近づく", C, "(p.boss ? PURSUIT_BOSS : 0)", "0"],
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
  ["頭を倒すと野盗が散る", B, `if (downed && t.ai === "chief") rout(b);`, ""],
  ["茂みの的に当たりにくい", B, `label: "茂み", value: -10`, `label: "茂み", value: 0`],
  ["高所から当たりやすい", B, `label: "高所", value: 10`, `label: "高所", value: 0`],
  ["高所から半分の遮蔽が効かない", B, "cover = Math.max(0, cover - 1);", ""],
  ["半分の遮蔽", B, `label: "半遮蔽", value: -20`, `label: "半遮蔽", value: 0`],
  ["遠い的に当たりにくい", B, "-w.falloff * (d - w.falloffFrom)", "0"],
  ["構えると、通った敵を撃つ", B, "if (!shared && triggerOverwatch(b, u)) break;", ""],
  ["構えは一度だけ", B, `w.overwatch = false;\n        emit(b, { t: "overwatch"`, `emit(b, { t: "overwatch"`],
  ["銛が荷を引き寄せる", B, "pk.x = nx;", ""],
  ["荷が半分を超えると鈍る", B, "if (laden(b, u)) mp -= 1;", ""],
  ["あふれた傷が胴へ抜ける", B, "overflow = Math.floor((dmg - before) / 2);", "overflow = 0;"],
  ["厳しい：敵の一撃が重い", B, `a.side === "enemy" && b.difficulty === "hard" ? 1 : 0`, "0"],
  ["難しさで敵の照準が変わる", B, `b.difficulty === "easy" ? -12 : b.difficulty === "hard" ? 8 : 0`, "0"],
  ["重砲は撃った次の番に撃てない", B, "b.turn - a.fired < 2", "b.turn - a.fired < 1"],
  ["脚の壊れた殻も隣へ1升進める", B, "cur === start ? Math.min(full, Math.max(1, mp)) : full", "full"],
  ["最初の1升だけが安い", B, "cur === start ? Math.min(full, Math.max(1, mp)) : full", "Math.min(full, Math.max(1, mp))"],
  ["荷の匂いに白化獣が寄る", B, "  lure(b);\n", ""],
  ["荷の匂いのしきい値", B, "if (lureWeight(b) < LURE_AT) return;", "if (lureWeight(b) < LURE_AT - 1) return;"],
  ["荷の匂いに人を数えない", B, `c.kind === "person" || c.kind === "pilot" ? 0 : cargoWeight(c)`, "cargoWeight(c)"],
  ["エダが潮の外へ投げ出される", B, "const at = spot ?? u;", "const at = u;"],
  ["エダの行き先は次の潮の外", B, "c.x < front[c.y]! &&", ""],
  ["白蛇を倒すと潮が流れ込む", B, "b.tide.flood = b.turn + 1;", ""],
  ["潮が追いつくと終わる", F, "if (caught(c)) {", "if (false) {"],
  ["糧が尽きると人が降りる", C, "c.res.people = Math.max(0, c.res.people - leave);", ""],
  ["倒した数で経験が増える", C, "2 + u.kills +", "2 +"],
  ["回収した部位は壊れて戻る", C, "      inst.hp = 0;\n", ""],
  ["盗まれた関節の台詞", C, "c.flags[`robbed_${it.id}`] = true;", ";"],
  ["呑まれた集落を知らせる", C, "if (n.settlement) notes.push(`${n.label}が潮に呑まれた。`);", ""],
  ["呑まれた集落を覚える", C, "c.flags[`swallowed_${n.id}`] = true;", ""],
  ["次の周の告知：角", C, "  if (e.horn)\n", "  if (!e.horn)\n"],
  ["次の周の告知：ソウ", C, "if (e.shellless) out.push(", "if (false) out.push("],
  ["次の周の告知：ニレ", C, `if (e.rescued.some((n) => n.startsWith("ニレの集落"))) out.push(`, "if (false) out.push("],
  ["次の周の告知：旧道", C, "if (cycle < 2) out.push(", "if (false) out.push("],
  ["峠に残した殻", C, "c.flags[`left_${u.frameId}`] = true;", ""],
  ["峠で倒れた殻の名", C, "c.flags[`fell_pass_${u.name}`] = true;", ""],
  ["前夜：囮の灯で潮守が遅れる", C, "turn: r.turn + TERMS.decoyDelay", "turn: r.turn"],
  ["前夜：囮の灯は遅らせる相手がいる夜だけ", S, "return decoyWorks(c);", "return true;"],
  ["前夜：休むと峠で歩みが伸びる", B, "mp += REST_STRIDE;", ";"],
  ["前夜：休みは峠だけで効く", C, `if (missionId === "pass" && c.flags.pass_rested) b.rested`, "if (c.flags.pass_rested) b.rested"],
  ["荷の匂い：一番重い殻の列に寄る", B, ".sort((a, z) => load(z) - load(a))[0];", ".sort((a, z) => load(a) - load(z))[0];"],
  ["峠：見取り図で消えるのは西の潮守", C, "(r) => r.x >= m.map[0]!.length - 1", "(r) => r.x < m.map[0]!.length - 1"],
  ["峠：門の立て直しは4番ごと", AI, "b.turn - Math.max(0, b.tide.lastWall) < 4", "b.turn - Math.max(0, b.tide.lastWall) < 3"],
  ["峠：殻のいる升には門が立ち直らない", B, "if (unitAt(b, x, y) || b.pickups.some((p) => p.x === x && p.y === y)) continue;", ""],
  [
    "白蛇：脚を折ると歩みが鈍る",
    B,
    "if (!legs || legs.hp <= 0) return 1;",
    "if (!legs || legs.hp <= 0) return u.frenzy ? 1 + FRENZY_STRIDE : 1;",
  ],
  ["重砲：動いた番に門を撃てない", B, "u.foot || (w.heavy && (u.moved || reloading(b, u)))", "u.foot || (w.heavy && reloading(b, u))"],
  ["野盗の頭：声の届く距離", B, "CHIEF_RANGE = 3", "CHIEF_RANGE = 4"],
  ["野盗の頭：持ち場から2升まで", B, "CHIEF_ROAM = 2", "CHIEF_ROAM = 3"],
  ["継ぎ手：壊れた部位は継げない", B, `if (!p || p.hp <= 0) return "壊れた部位は継げない";`, `if (!p) return "壊れた部位は継げない";`],
  [
    "峠を越えた判定：徒歩だけなら殻は越えていない",
    C,
    `if (b.units.some((u) => u.side === "ally" && !u.foot && u.state === "out")) c.flags[`,
    `if (b.units.some((u) => u.side === "ally" && u.state === "out")) c.flags[`,
  ],
  ["角を折ると潮守が去る", B, 'if (horn && destroyed.includes("back")) dismissKeepers(b);', ""],
  ["角を折られた番、白蛇はよろける", B, "t.reeling = b.turn;", ";"],
  ["角の行が先頭に来る", B, "return open.sort((x, y) => calls(y) - calls(x));", "return open;"],
  ["残した野盗が峠へ先回りする", C, "reinforcements = [...(reinforcements ?? []), ...ambush];", ""],
  ["先回りは残した数で決まる", C, "raidersPerAmbush: 6", "raidersPerAmbush: 5"],
  ["隧道を抜けると門が弱る", C, "(c.flags.escaped_tunnel ? TERMS.tunnelWedge : 0)", "0"],
  ["いま帰ると終わる知らせ", C, "gap - near <= 1e-9", "gap - near <= 0.1"],
  ["出撃前の終わりの知らせ", C, "if (boss && swallows(gap, PURSUIT_BOSS))", "if (false)"],
  ["前夜：外せる梁が尽きる", S, "!!idlePilot(c) && beamsLeft(c)", "!!idlePilot(c)"],
  ["峠の後は梁で組まない", C, "  if (passed(c)) return false;\n", ""],
  ["峠の後に戦いの選択が出ない", F, `(e.span === "always" || test(c, { passed: false })) &&`, ""],
  ["次の周のボタン", S, "Math.max(1, meta.cycle ?? 1) + 1", "2"],
  ["負傷が日ごとに癒える", C, "if (p.injury > 0) p.injury--;", ""],
  ["甲板員が毎晩直す", C, "Math.min(part(p.def).armor, p.hp + crewRepair(c))", "p.hp"],
  ["潮が日ごとに近づく", C, "    c.tide += tidePerDay(c);\n", ""],
  ["積みすぎると一日余計", C, "base + (overloaded(c) ? 1 : 0)", "base"],
  ["徒歩の乗り手が殻から出る", B, "if (u.pilotId) spawnFoot(b, u.pilotId, u.x, u.y);", ""],
  ["先導を失うと終わる", F, "if (leader && !leader.alive) {", "if (false) {"],
  ["壊れた脚の歩みは1", B, "if (!legs || legs.hp <= 0) return 1;", "if (!legs) return 1;"],
  ["徒歩の歩みは2", B, "if (u.foot) return 2;", "if (u.foot) return 3;"],
  ["壊れた部位は積載に入らない", B, "if (p && p.hp > 0) c += part(p.def).carry ?? 0;", "if (p) c += part(p.def).carry ?? 0;"],
  [
    "壊れた腕は撃てない",
    B,
    "    if (p && p.hp > 0) {\n      const w = part(p.def).weapon;",
    "    if (p) {\n      const w = part(p.def).weapon;",
  ],
  ["全遮蔽", B, `label: "全遮蔽", value: -40`, `label: "全遮蔽", value: -20`],
  ["部位を狙うと命中が下がる", B, "if (pen) parts.push(", "if (false) parts.push("],
  ["測潮器で潮の予告が伸びる", B, "SIGHT_BASE + Math.max(0, ...seen)", "SIGHT_BASE"],
  ["物資の重さ", B, "Math.ceil(c.amount / 3)", "1"],
  ["人の重さ", B, '    case "pilot":\n      return 2;', '    case "pilot":\n      return 1;'],
  ["潮守は潮の中を歩く", B, `u.ai === "keeper" || u.ai === "boss";\n`, `u.ai === "boss";\n`],
  ["潮に呑まれた殻の乗り手は死ぬ", B, "        if (p) p.alive = false;", ""],
  ["潮に呑まれた荷の人は戻らない", B, "(b.peopleLost ??= []).push(it.name);", ";"],
  ["潮に呑まれた荷は消える", B, "b.pickups = b.pickups.filter((p) => !isStone(b, p.x, p.y));", ""],
  ["離脱線も潮に呑まれる", B, "if (isStone(b, x, y)) b.extract[i] = false;", ""],
  ["角に招かれた列が進む", B, "t.extra[r] = t.extra[r]! + t.pending.amount;", ";"],
  ["部品を積んだ殻が潮を引く", B, "t.extra[y] = t.extra[y]! + pull[y]!;", ";"],
  ["離脱線の外からは出られない", B, `if (!onExtract(b, u)) return "ここからは出られない";`, ""],
  ["斜めの荷は拾えない", B, "Math.abs(ax - bx) + Math.abs(ay - by) <= 1", "Math.max(Math.abs(ax - bx), Math.abs(ay - by)) <= 1"],
  ["積みきれない荷は拾えない", B, `if (load(u) - off + add > capacity(b, u)) return "積みきれない";`, ""],
  ["背負うと積載を使う", B, `if (load(u) + 2 > capacity(b, u)) return "積みきれない";`, ""],
  [
    "戦場に残した乗り手は戻らない",
    B,
    "          pl.alive = false;\n          log(b, `${pl.name}は戦場に残された。`",
    "          log(b, `${pl.name}は戦場に残された。`",
  ],
  ["野盗は荷を積んだ殻を先に狙う", B, "near && greedy && t.cargo.length ? -100 - load(t) : 0", "0"],
  ["倒した敵の落とす物資", B, "[...wreck, ...(def?.drops ?? [])]", "[...wreck]"],
  ["倒した数を数える", B, "a.kills++;", "a.kills += 0;"],
  ["二段の段差は登れない", B, "if (Math.abs(dh) > 1) continue;", ""],
  ["間の高台が射線を切る", "src/core/grid.ts", "if (b.height[idx(b, c.x, c.y)]! > top) return false;", ""],
  ["射程の近すぎる的は撃てない", B, "d >= w.min &&", ""],
  ["運び屋は荷を担いで逃げる", "src/core/ai.ts", `(u.ai === "porter" && load(u) >= 1) ||`, ""],
  ["白化獣は二度駆けて噛む", "src/core/ai.ts", `if (!struck && u.ai === "beast"`, `if (false && u.ai === "beast"`],
  ["負傷した乗り手は出られない", C, "if (!p || !p.alive || p.injury > 0) continue;", "if (!p || !p.alive) continue;"],
  ["徒歩で帰った乗り手は負傷する", C, "        p.injury = injuryDays(p);\n        brought", "        brought"],
  ["背負われて帰った乗り手は負傷する", C, "              p.injury = injuryDays(p);\n", ""],
  ["難しさで潮の速さが変わる", C, `c.difficulty === "easy" ? 0.55 : c.difficulty === "hard" ? 0.74 : 0.68`, "0.68"],
  ["厳しい：糧の減り", C, `c.difficulty === "hard" ? 9 : 10`, "10"],
  ["糧と資材も積荷になる", C, "Math.ceil(c.res.provisions / 10) + Math.ceil(c.res.scrap / 10)", "0"],
  ["予備の部位が潮を呼ぶ", C, "shellWeight(c) / WEIGHT_PER_TIDE", "0"],
  ["場所ごとの糧の集まり", C, "FORAGE[node(c.node).kind] ?? 0.2", "0.2"],
  ["倒れた殻の壊れた部位の直し賃", C, "Math.ceil(miss / 2)", "Math.ceil(miss / 4)"],
  ["死んだ乗り手は殻から降りる", C, "for (const f of c.frames) if (f.pilot === id) f.pilot = null;", ""],
  ["峠に残した予備の殻", C, "c.flags.pass_reserve = true;", ";"],
  ["集めるのに半日かかる", F, "c.tide += tidePerDay(c) * GATHER_TIDE;", ""],
  ["甲板の出来事は一度だけ", F, "c.flags[`seen_${ev}`] = true;", ""],
  ["死んだ乗り手は話さない", S, "if (c.pilots[op.s] && !c.pilots[op.s]!.alive) {", "if (false) {"],
  [
    "行路の地名の重なり",
    "src/render/mapLabels.ts",
    "export function placeLabels(",
    "export const placeLabels = (p: { x: number }[], _s: unknown) => p.map(() => 0);\nexport function oldLabels(",
  ],
  [
    "降ろす：背負った乗り手は隣に立つ",
    B,
    `if (it.kind === "pilot") {\n        const spot`,
    `if (it.kind !== "pilot") {\n        const spot`,
  ],
  ["撃つ：もう無い部位は撃てない", B, `if (!intact(t, c.slot)) return "その部位はもう無い";`, ""],
  ["拾う：行動が無ければ拾えない", B, `case "pickup": {\n      if (u.ap < 1) return "行動が残っていない";`, `case "pickup": {`],
  ["峠：崩れた後の門をもう一度崩れたと言わない", B, "if (!cells.length) return;", ""],
  [
    "白蛇：塩の柱を立てたことを知らせる",
    "src/core/ai.ts",
    `b.log.push({ turn: b.turn, text: "白蛇が塩の柱を立てた。", tone: "warn" });`,
    "",
  ],
  ["結果の文：癒えた人の名を出す", S, "if (hurt.length) notes.push(", "if (false) notes.push("],
  ["結果の文：覆いを剥がした部位が無ければ出さない", S, "if (worn.length) notes.push(`予備", "if (true) notes.push(`予備"],
  ["結果の文：脚を減らした殻が無ければ出さない", S, "if (worn.length) notes.push(`殻", "if (true) notes.push(`殻"],
  ["結果の文：照準の増減を出す", S, "if (was && p.aim !== was.aim)", "if (false)"],
  ["条件：残り2の予備は無事と数える", S, ": p.hp > 1));", ": p.hp > 2));"],
  ["終わり：乗り手が一人も残らない", "src/core/flow.ts", "if (!Object.values(c.pilots).some((p) => p.alive)) {", "if (false) {"],
  ["荷の匂い：離脱した殻は数えない", B, `!u.foot && u.cargo.length)`, `!u.foot || u.cargo.length)`],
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

const NAMED = readdirSync(join(root, "tests"))
  .filter((f) => f.endsWith(".test.ts") && f !== "trace.test.ts")
  .map((f) => `tests/${f}`);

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
    let { ok, text } = await run(dir, ["tests/pass.test.ts", "tests/corners.test.ts", "tests/field.test.ts", "tests/voyage.test.ts"]);
    if (ok) ({ ok, text } = await run(dir, ["tests/choices.test.ts"]));
    if (ok) ({ ok, text } = await run(dir, NAMED));
    if (!ok && !/FAIL\s+tests\//.test(text)) ({ ok, text } = await run(dir, NAMED));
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
