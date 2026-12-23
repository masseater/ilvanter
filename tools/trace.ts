import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { summary, traces } from "./trace-lib.ts";

writeFileSync(join(import.meta.dirname, "../tests/trace.json"), `${JSON.stringify(summary(traces()), null, 1)}\n`);
