import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");

const url = process.argv[2] ?? "http://localhost:4173/";
const out = process.argv[3] ?? "docs/evidence";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors: string[] = [];
page.on("console", (m: { type(): string; text(): string }) => {
  if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`);
});
page.on("pageerror", (e: Error) => errors.push(`pageerror: ${e.message}`));
const call = (expr: string) => page.evaluate(expr);
const state = async () => String(await call(`window.__ilv.encoded()`)).replace(/"playMs":[0-9.]+/, "");
await page.goto(url);
await page.waitForTimeout(2000);

const lines: string[] = ["# ブラウザでの通しと計測", ""];
lines.push(
  "ヘッドレスの Chromium で、ビルド済みのゲームを `node e2e/full.ts` が操作した結果。自動操作の各手順のあと実際の画面を組み直して描くので、画面の組み立てで起きる例外もここで拾う。",
  "",
);
lines.push("## 7つの方針で開始から終わりまで", "", "| 方針 | 種 | 結末 | 日数 | 戦闘 | 経路 |", "|---|---|---|---|---|---|");
const names = ["突撃", "解体", "慎重", "強欲", "読み", "避け", "角狙い"];
for (let p = 0; p < names.length; p++)
  for (const seed of [11, 23]) {
    const r = (await call(`window.__ilv.autoplay(${p}, ${seed}, true)`)) as {
      end: string;
      reason?: string;
      days: number;
      battles: number;
      path: string[];
      shellless: boolean;
    };
    lines.push(
      `| ${names[p]} | ${seed} | ${r.end === "demoEnd" ? (r.shellless ? "殻を失って峠を越えた" : "殻を連れて峠を越えた") : r.end === "gameOver" ? `敗北（${r.reason}）` : `行き詰まり（${r.reason}）`} | ${r.days} | ${r.battles} | ${r.path.join("→")} |`,
    );
    await page.waitForTimeout(200);
  }

lines.push("", "## 記録と再開", "");
await call(`window.__ilv.playUntil(4, 31, "hub")`);
await page.waitForTimeout(500);
await call(`window.__ilv.app.save("1")`);
const before = await state();
await page.reload();
await page.waitForTimeout(2000);
await call(`window.__ilv.app.load("1")`);
await page.waitForTimeout(500);
const after = await state();
lines.push(
  `母脚で記録し、ページを読み込み直してから記録を読んだ。遊んだ時間の計（読み込み後も進み続ける）を除いた状態の文字列 ${before.length} 文字を比べた。結果: **${before === after ? "一致" : "不一致"}**。`,
);
await call(`window.__ilv.playUntil(4, 31, "battle", "quarry")`);
await page.waitForTimeout(800);
await call(`window.__ilv.app.save("2")`);
const b2 = await state();
await page.reload();
await page.waitForTimeout(2000);
await call(`window.__ilv.app.load("2")`);
await page.waitForTimeout(500);
const a2 = await state();
lines.push(
  `戦闘の途中で記録し、同じく読み込み直した。戦闘の盤面、潮、各機の部位と積荷を含む ${b2.length} 文字の結果: **${b2 === a2 ? "一致" : "不一致"}**。`,
  "",
);

lines.push("## 描画の速さ", "");
await call(`window.__ilv.playUntil(3, 31, "battle", "marsh")`);
await page.waitForTimeout(1500);
const vp = page.viewportSize()!;
for (let i = 0; i < 40; i++) {
  await page.mouse.move(400 + ((i * 37) % 700), 220 + ((i * 53) % 450));
  await page.waitForTimeout(100);
}
const ft = (await call(`window.__ilv.frameTimes()`)) as number[];
const sorted = [...ft].sort((a, b) => a - b);
const avg = ft.reduce((a, b) => a + b, 0) / ft.length;
const p95 = sorted[Math.floor(sorted.length * 0.95)]!;
lines.push(
  `沼の戦闘画面（敵と潮と拾い物が最も多い場面の1つ）でマウスを動かし続けた直近 ${ft.length} フレーム。${vp.width}×${vp.height}。平均 ${avg.toFixed(1)}ms（${(1000 / avg).toFixed(1)}fps）、95パーセンタイル ${p95.toFixed(1)}ms。`,
);
lines.push("", "これはヘッドレスの Chromium での値で、人の手で遊んだ実機の計測ではない。実機での計測は未計測。", "");
const mem = (await call(`performance.memory ? performance.memory.usedJSHeapSize : null`)) as number | null;
lines.push(
  `ここまで${names.length * 2}回の通しと4回の読み込みを1つのページで続けた後の JS ヒープ使用量: ${mem ? (mem / 1048576).toFixed(1) + "MB" : "取得できず"}。`,
  "",
);

lines.push("## コンソール", "", errors.length ? "```\n" + errors.join("\n") + "\n```" : "エラーも警告も出なかった。");
writeFileSync(`${out}/browser.md`, lines.join("\n") + "\n");
console.log(lines.join("\n"));
await browser.close();
