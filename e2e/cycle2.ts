import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

const url = process.argv[2] ?? "http://localhost:4173/";
const out = process.argv[3] ?? "out/cycle2";
const doc = process.argv[4] ?? "docs/evidence/cycle2.md";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors: string[] = [];
const lines = [
  "# 終幕から二周目へ続ける",
  "",
  "ヘッドレスの Chromium で `node e2e/cycle2.ts` が、1周目を自動方針で終幕まで進め、終幕の画面で［二周目を始める］を押し、そのまま2周目を慎重の方針で進めて画面と状態を確かめた結果。終わり方ごとに別のページで行う。",
  "",
  "| 1周目の終わり方 | 方針と種 | 終幕の「次の朝に変わること」 | 2周目で確かめたこと | 結果 |",
  "|---|---|---|---|---|",
];

type End = "horn" | "gate" | "shellless";
const NAME: Record<End, string> = { horn: "角を折って越えた", gate: "門を崩して越えた", shellless: "殻を失って越えた" };
const wanted: End[] = ["horn", "gate", "shellless"];

for (const end of wanted) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") errors.push(`${end} ${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`${end} pageerror: ${e.message}`));
  await page.goto(url);
  await page.waitForTimeout(1500);
  let found: { p: number; s: number } | null = null;
  for (let s = 1; s < 60 && !found; s++)
    for (const p of [1, 4, 2, 3, 0, 5]) {
      const r = (await page.evaluate(`(() => {
        window.__ilv.playUntil(${p}, ${s}, "demoEnd");
        const c = window.__ilv.campaign();
        return { t: c.stage.t, failed: !!c.flags.pass_failed, horn: !!c.flags.horn_broken };
      })()`)) as { t: string; failed: boolean; horn: boolean };
      if (r.t !== "demoEnd") continue;
      const got: End = r.failed ? "shellless" : r.horn ? "horn" : "gate";
      if (got === end) {
        found = { p, s };
        break;
      }
    }
  if (!found) {
    lines.push(`| ${NAME[end]} | 見つからなかった | — | — | **未確認** |`);
    await page.close();
    continue;
  }
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/${end}-1-end.png` });
  const notes = await page.locator(".next-morning li").allInnerTexts();
  await page.getByText("二周目を始める").click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${end}-2-opening.png` });
  const head = (await page.evaluate(
    `(() => { const c = window.__ilv.campaign(); return { cycle: c.cycle, flags: Object.keys(c.flags).filter((k) => k.startsWith("echo_")) }; })()`,
  )) as {
    cycle: number;
    flags: string[];
  };
  const checks: string[] = [`周回 ${head.cycle}、旗 ${head.flags.join("・") || "なし"}`];
  let ok = head.cycle === 2 && head.flags.length > 0;
  const text = async () => page.evaluate(`document.body.innerText`) as Promise<string>;
  let said = "";
  for (let i = 0; i < 60 && (await page.evaluate(`window.__ilv.stage()`)) === "scene"; i++) {
    said += await text();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(120);
  }
  if (end === "shellless") {
    const sou = /ソウ/.test(said);
    await page.evaluate(`window.__ilv.continueUntil(2, ${found.s}, "deploy")`);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${out}/${end}-3-deploy.png` });
    const deploy = await text();
    const frame = (await page.evaluate(
      `(() => { const c = window.__ilv.campaign(); const f = c.frames.find((x) => x.pilot === "sou"); return f ? f.name : null; })()`,
    )) as string | null;
    const shown = !!frame && deploy.includes(frame);
    checks.push(`冒頭の会話にソウ ${sou ? "あり" : "なし"}、最初の出撃画面にソウの殻（${frame ?? "無し"}） ${shown ? "あり" : "なし"}`);
    ok &&= sou && shown;
  } else {
    await page.evaluate(`window.__ilv.continueUntil(2, ${found.s}, "battle", "pass")`);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `${out}/${end}-3-pass.png` });
    const b = (await page.evaluate(
      `(() => { const b = window.__ilv.battle(); if (!b) return null; const boss = b.units.find((u) => u.ai === "boss"); return { horn: boss.parts.back.def, hp: boss.parts.back.hp, gate: b.gate.map((i) => b.pillarHp[i]) }; })()`,
    )) as {
      horn: string;
      hp: number;
      gate: number[];
    } | null;
    if (!b) {
      checks.push("峠に着かなかった");
      ok = false;
    } else if (end === "horn") {
      checks.push(`峠の白蛇の角 ${b.horn}（耐久${b.hp}）、門 ${b.gate.join("・")}`);
      ok &&= b.horn === "back_horn_mended";
    } else {
      checks.push(`峠の白蛇の角 ${b.horn}（耐久${b.hp}）、門 ${b.gate.join("・")}`);
      ok &&= b.gate.every((h) => h === 10);
    }
  }
  lines.push(
    `| ${NAME[end]} | 方針${found.p}・種${found.s} | ${notes.join("<br>")} | ${checks.join("<br>")} | **${ok ? "確かめた" : "食い違い"}** |`,
  );
  await page.close();
}
lines.push(
  "",
  "![殻を失って越えた周の終幕。次の朝に変わることが並ぶ](../images/c1-end-shellless.webp)",
  "",
  "![その次の周の最初の出撃。ソウの乗るクグイが出せる](../images/c2-deploy-sou.webp)",
  "",
  "画像は出力先の shellless-1-end.png と shellless-3-deploy.png を WebP にしたもの。",
);
lines.push("", "## コンソール", "", errors.length ? "```\n" + errors.join("\n") + "\n```" : "エラーも警告も出なかった。", "");
writeFileSync(doc, lines.join("\n"));
console.log(lines.join("\n"));
await browser.close();
