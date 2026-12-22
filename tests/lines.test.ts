import { expect, test } from "vite-plus/test";
import { EVENTS } from "../src/data/events.ts";
import { SCENES } from "../src/data/scenes.ts";
import { checkLines } from "../tools/lines-lib.ts";

test("台詞の食い違いが無い（全場面と全出来事を、乗り手の生死と峠の前後で辿る）", () => {
  const r = checkLines(3);
  expect(r.problems.map((p) => `${p.rule}: ${p.scene}@${p.pc} ${p.text} (${p.state})`)).toEqual([]);
  expect(Object.keys(SCENES).filter((k) => !r.coverage.scenes.has(k))).toEqual([]);
  expect(EVENTS.map((e) => e.id).filter((k) => !r.coverage.events.has(k))).toEqual([]);
}, 120000);
