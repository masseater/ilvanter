import { expect, test } from "vite-plus/test";
import { consumption, newCampaign } from "../src/core/campaign.ts";
import "../src/core/flow.ts";
import { advance, sceneOps } from "../src/core/story.ts";
import { EVENTS } from "../src/data/events.ts";
import { SCENES } from "../src/data/scenes.ts";
import { checkLines } from "../tools/lines-lib.ts";
import { costProblems, numberProblems } from "../tools/numbers-lib.ts";

test("台詞の食い違いが無い（全場面と全出来事を、乗り手の生死と峠の前後で辿る）", () => {
  const r = checkLines(3);
  expect(r.problems.map((p) => `${p.rule}: ${p.scene}@${p.pc} ${p.text} (${p.state})`)).toEqual([]);
  expect(Object.keys(SCENES).filter((k) => !r.coverage.scenes.has(k))).toEqual([]);
  expect(EVENTS.map((e) => e.id).filter((k) => !r.coverage.events.has(k))).toEqual([]);
}, 120000);

test("台詞と選択肢の数字は、仕組みから差し込んだものか、物語の数だけ", () => {
  expect(numberProblems().map((p) => `${p.where}: ${p.text}（残った数字: ${p.rest}）`)).toEqual([]);
});

test("選べる条件の糧と資材は、選んだときに払う量と同じ", () => {
  expect(costProblems().map((p) => `${p.where}: ${p.text}（${p.rest}）`)).toEqual([]);
});

test("ニレの集落：サヨの数と選択肢の結果は、乗せた後の糧の減りと一致する", () => {
  const c = newCampaign(1, "normal", 1);
  c.stage = { t: "scene", id: "elm", pc: 0 };
  const ops = sceneOps("elm");
  const sayo = ops.findIndex((o) => o.op === "say" && o.s === "sayo");
  c.stage.pc = sayo;
  const said = advance(c);
  const after = structuredClone(c);
  after.res.people += 8;
  expect(said.kind === "say" && said.t).toBe(`八人。乗せれば、糧は一日に${"〇一二三四五六七八九"[consumption(after)]}つずつ減っていく。`);
  c.stage.pc = ops.findIndex((o) => o.op === "choice");
  const ch = advance(c);
  if (ch.kind !== "choice") throw new Error("no choice");
  expect(ch.options[0]!.fx).toContain("人＋8");
  expect(ch.options[0]!.fx).toContain(`糧の減り 一日${consumption(c)}→${consumption(after)}`);
  expect(ch.options[1]!.fx).toEqual(["糧−6"]);
});
