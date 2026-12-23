import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { drift, traces, type Kept } from "../tools/trace-lib.ts";

test("決まった種の戦いと渡りが、記録した経過と一手も違わない（わざと規則を変えたら node tools/trace.ts で記録し直す）", () => {
  const kept = JSON.parse(readFileSync(join(import.meta.dirname, "trace.json"), "utf8")) as Kept;
  expect(drift(traces(), kept).slice(0, 5)).toEqual([]);
}, 60_000);
