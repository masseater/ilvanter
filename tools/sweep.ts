import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseSync } from "vite-plus";

type Node = { type: string; start: number; end: number } & Record<string, unknown>;
type Fault = { file: string; line: number; owner: string; from: string; to: string; start: number; end: number };

const root = join(import.meta.dirname, "..");
const FILES = ["battle", "campaign", "story", "flow", "ai"].map((f) => `src/core/${f}.ts`);
const RULES_IN_AI = /^(planEnemy|planOne|bossAbilities|ring|crawl|flee|retreatOnFoot|onlyFootLeft|enemy\w*|act\w*)$/;
const FLIP: Record<string, string> = { "<": "<=", "<=": "<", ">": ">=", ">=": ">", "===": "!==", "!==": "===", "&&": "||", "||": "&&" };
const MUTE = new Set(["log", "emit"]);

const isNode = (v: unknown): v is Node => !!v && typeof v === "object" && typeof (v as Node).type === "string";
const nameOf = (n: Node): string | undefined => (n.id as { name?: string } | null)?.name;
const calls = (n: Node): string | undefined => {
  const e = n.type === "ExpressionStatement" ? (n.expression as Node) : n;
  return e.type === "CallExpression" ? (e.callee as { name?: string }).name : undefined;
};

function faults(file: string): Fault[] {
  const text = readFileSync(join(root, file), "utf8");
  const out: Fault[] = [];
  const add = (owner: string, n: { start: number; end: number }, to: string) =>
    out.push({
      file,
      line: text.slice(0, n.start).split("\n").length,
      owner,
      from: text.slice(n.start, n.end),
      to,
      start: n.start,
      end: n.end,
    });
  const visit = (n: Node, owner: string) => {
    if (n.type.startsWith("TS") && !/^TS(As|NonNull|Satisfies)/.test(n.type)) return;
    if (MUTE.has(calls(n) ?? "")) return;
    const here = n.type === "FunctionDeclaration" || n.type === "VariableDeclarator" ? ((owner || nameOf(n)) ?? "") : owner;
    if (n.type === "BinaryExpression" || n.type === "LogicalExpression") {
      const [l, r] = [n.left as Node, n.right as Node];
      const put = FLIP[n.operator as string];
      if (put) {
        const at = text.indexOf(n.operator as string, l.end);
        if (at < r.start) add(here, { start: at, end: at + (n.operator as string).length }, put);
      }
    }
    if (n.type === "IfStatement") add(here, n.test as Node, "false");
    if (n.type === "Literal" && typeof n.value === "number") add(here, n, String(n.value + 1));
    if (n.type === "ExpressionStatement" && here) add(here, n, ";");
    for (const v of Object.values(n)) for (const c of Array.isArray(v) ? v : [v]) if (isNode(c)) visit(c, here);
  };
  visit(parseSync(file, text).program as unknown as Node, "");
  return file.endsWith("ai.ts") ? out.filter((f) => RULES_IN_AI.test(f.owner)) : out;
}

const [count, seed, out] = [Number(process.argv[2] ?? 120), Number(process.argv[3] ?? 1), process.argv[4]];
const mix = (n: number) => Math.imul((n ^ (seed * 0x9e3779b1)) >>> 0, 0x85ebca6b) >>> 0;
const every = FILES.flatMap(faults);
const picked = every
  .map((f, i) => ({ f, k: mix(Math.imul(i + 1, 0xc2b2ae35)) }))
  .sort((a, b) => a.k - b.k)
  .slice(0, count)
  .map((x) => x.f);

const TRACE = ["tests/trace.test.ts"];
const QUICK = ["pass", "corners", "field", "regressions", "voyage", "recovery", "core", "data"].map((t) => `tests/${t}.test.ts`);
const SLOW = ["choices", "promises", "lines"].map((t) => `tests/${t}.test.ts`);
const run = (cwd: string, files: string[]) =>
  new Promise<boolean>((done) => {
    const p = spawn("vp", ["test", "run", "--bail", "1", ...files], {
      cwd,
      env: { ...process.env, NO_COLOR: "1" },
      stdio: "ignore",
      detached: true,
    });
    const stop = setTimeout(() => process.kill(-p.pid!, "SIGKILL"), 150_000);
    p.on("close", (code) => {
      clearTimeout(stop);
      done(code === 0);
    });
  });

const passed: Fault[] = [];
const queue = [...picked];
async function lane() {
  const dir = mkdtempSync(join(tmpdir(), "sweep-"));
  for (const n of readdirSync(root))
    if (!["node_modules", ".git", "dist", "docs", "public"].includes(n)) cpSync(join(root, n), join(dir, n), { recursive: true });
    else if (n !== ".git" && n !== "dist") symlinkSync(join(root, n), join(dir, n));
  for (let f = queue.shift(); f; f = queue.shift()) {
    const path = join(dir, f.file);
    const whole = readFileSync(path, "utf8");
    writeFileSync(path, whole.slice(0, f.start) + f.to + whole.slice(f.end));
    if ((await run(dir, TRACE)) && (await run(dir, QUICK)) && (await run(dir, SLOW))) {
      passed.push(f);
      console.log(`×通った ${f.file}:${f.line} ${f.owner}　${f.from.replace(/\s+/g, " ").slice(0, 110)} → ${f.to}`);
    }
    writeFileSync(path, whole);
  }
  rmSync(dir, { recursive: true });
}
await Promise.all(Array.from({ length: 4 }, lane));
console.log(`壊せる所${every.length}のうち${picked.length}か所を壊し、${passed.length}か所が通った`);
if (out)
  writeFileSync(
    out,
    `# 仕組みを無作為に壊す検査\n\n戦いと渡りの規則のコードを構文木で読み、比較の境目、かつ・または、もしの条件、数、文のどれかを1か所だけ機械で壊して、テストを走らせた。壊せる所は${every.length}か所あり、そこから無作為に${picked.length}か所を選んだ。${picked.length - passed.length}か所でテストが落ち、${passed.length}か所は通った。\n\n| 所 | 働き | 元 | 壊し方 |\n|---|---|---|---|\n${passed
      .map(
        (f) =>
          `| ${f.file}:${f.line} | ${f.owner} | \`${f.from.replace(/\s+/g, " ").replaceAll("|", "\\|").slice(0, 90)}\` | \`${f.to.replaceAll("|", "\\|")}\` |`,
      )
      .join("\n")}\n\n作り直すときは \`node tools/sweep.ts ${count} ${seed} docs/evidence/sweep.md\`。\n`,
  );
