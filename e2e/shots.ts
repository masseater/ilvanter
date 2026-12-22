import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright") as typeof import("playwright");
import { mkdirSync } from "node:fs";

const url = process.argv[2] ?? "http://localhost:4173/";
const out = process.argv[3] ?? "out/shots";
const scale = Number(process.argv[4] ?? 1);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: scale });
const errors: string[] = [];
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`);
});
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
await page.goto(url);
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/01-title.png` });
await page.getByText("初めから").click();
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/02-narration.png` });
for (let i = 0; i < 5; i++) {
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(250);
}
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/03-dialogue.png` });
for (let i = 0; i < 6; i++) {
  await page.keyboard.press("Enter");
  await page.waitForTimeout(120);
}
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/04-deploy.png` });
await page.keyboard.press("Enter");
await page.waitForTimeout(3500);
await page.screenshot({ path: `${out}/05-battle.png` });
const stage = async (s: string, mission?: string, policy = 4) =>
  page.evaluate(
    ([a, b, p]) =>
      (window as unknown as { __ilv: { playUntil: (p: number, s: number, st: string, m?: string) => string } }).__ilv.playUntil(
        p as number,
        11,
        a as string,
        b as string | undefined,
      ),
    [s, mission, policy] as const,
  );
await stage("hub");
await page.waitForTimeout(800);
if (await page.locator(".rank-dlg button").count()) await page.locator(".rank-dlg button").first().click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/06-hub.png` });
await stage("route");
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/07-route.png` });
await stage("battle", "ambush", 3);
await page.waitForTimeout(3000);
await page.screenshot({ path: `${out}/08-battle-ambush.png` });
await stage("battle", "pass");
await page.waitForTimeout(3000);
await page.screenshot({ path: `${out}/09-battle-pass.png` });
await stage("result");
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/10-result.png` });
await stage("demoEnd");
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/11-demoend.png` });
console.log(JSON.stringify(errors, null, 1));
await browser.close();
