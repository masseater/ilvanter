import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

const url = process.argv[2] ?? "http://localhost:4173/";
const out = process.argv[3] ?? "out/play";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors: string[] = [];
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`);
});
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
type W = { __ilv: Record<string, (...a: unknown[]) => unknown> };
const ev = <T>(f: string, ...args: unknown[]) =>
  page.evaluate(([f, a]) => (window as unknown as W).__ilv[f as string]!(...(a as unknown[])) as T, [f, args] as const);
const clickTile = async (x: number, y: number) => {
  const p = await ev<{ x: number; y: number }>("tile", x, y);
  await page.mouse.move(p.x, p.y);
  await page.waitForTimeout(80);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(150);
};
const idle = async () => {
  for (let i = 0; i < 100; i++) {
    const busy = await page.evaluate(() => document.querySelectorAll(".bt-actions button").length === 0);
    if (!busy) return;
    await page.waitForTimeout(200);
  }
};
await page.goto(url);
await page.waitForTimeout(2000);
await page.getByText("初めから").click();
for (let i = 0; i < 30; i++) {
  const st = await ev<string>("stage");
  if (st !== "scene") break;
  await page.keyboard.press("Enter");
  await page.waitForTimeout(60);
}
await page.waitForTimeout(500);
await page.keyboard.press("Enter");
await page.waitForTimeout(3500);
await idle();
type U = { id: string; x: number; y: number; side: string; state: string; ap: number };
const units = async () => ((await ev<{ units: U[] }>("battle"))?.units ?? []) as U[];
let us = await units();
const a1 = us.find((u) => u.side === "ally")!;
await clickTile(a1.x, a1.y);
await clickTile(8, 3);
await page.waitForTimeout(1500);
await idle();
await page.screenshot({ path: `${out}/p1-moved.png` });
await page.keyboard.press("KeyG");
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/p2-pickup.png` });
await page.keyboard.press("Enter");
await page.waitForTimeout(800);
await idle();
const a2 = (await units()).filter((u) => u.side === "ally")[1]!;
await clickTile(a2.x, a2.y);
await page.keyboard.press("KeyF");
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/p3-target.png` });
await page.keyboard.press("Digit1");
await page.waitForTimeout(1500);
await idle();
const t0 = Date.now();
await page.keyboard.press("KeyE");
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/p4-enemy.png` });
await idle();
console.log("enemyPhaseMs", Date.now() - t0);
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/p5-turn2.png` });
const b = await ev<{ turn: number; log: { text: string }[] }>("battle");
console.log(
  "turn",
  b.turn,
  b.log.slice(-8).map((l) => l.text),
);
console.log("fps", await ev("fps"));
console.log(JSON.stringify(errors, null, 1));
await browser.close();
