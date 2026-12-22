import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

const url = process.argv[2] ?? "http://localhost:4173/";
const out = process.argv[3] ?? "out/mobile";
const scale = Number(process.argv[4] ?? 1);
const deviceName = process.env.DEV ?? "iPhone 15";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices[deviceName], deviceScaleFactor: scale });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const errors: string[] = [];
const fails: string[] = [];
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`);
});
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
type W = { __ilv: Record<string, (...a: unknown[]) => unknown> };
const ev = <T>(f: string, ...args: unknown[]) =>
  page.evaluate(([f, a]) => (window as unknown as W).__ilv[f as string]!(...(a as unknown[])) as T, [f, args] as const);
const check = (ok: boolean, what: string) => {
  if (!ok) fails.push(what);
};
const shot = (name: string) => page.screenshot({ path: `${out}/${name}.png` });
const noOverflow = async (where: string) => {
  const o = await page.evaluate(() => {
    const vw = window.innerWidth;
    const wide = [...document.querySelectorAll<HTMLElement>("#ui *")].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.right > vw + 1 && getComputedStyle(e).position !== "fixed";
    });
    return { sw: document.documentElement.scrollWidth, vw, wide: wide.slice(0, 3).map((e) => e.className || e.tagName) };
  });
  check(o.sw <= o.vw && o.wide.length === 0, `${where}: 横にはみ出す ${JSON.stringify(o)}`);
};
const tapAt = (x: number, y: number) => page.touchscreen.tap(x, y);
const swipe = async (x: number, y1: number, y2: number) => {
  const tp = (y: number) => [{ x, y, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: tp(y1) });
  for (let k = 1; k <= 8; k++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: tp(y1 + ((y2 - y1) * k) / 8) });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};
type U = { id: string; x: number; y: number; side: string; state: string; ap: number };
const units = async () => ((await ev<{ units: U[] } | null>("battle"))?.units ?? []) as U[];
const tapTile = async (x: number, y: number) => {
  const p = await ev<{ x: number; y: number }>("tile", x, y);
  await tapAt(p.x, p.y);
  await page.waitForTimeout(200);
};
const idle = async () => {
  for (let i = 0; i < 150; i++) {
    const busy = await page.evaluate(() => document.querySelectorAll(".bt-actions button").length === 0);
    if (!busy) return;
    await page.waitForTimeout(200);
  }
};
const stage = () => ev<string>("stage");

await page.goto(url);
await page.waitForTimeout(2500);
await noOverflow("表題");
await shot("01-title");
await page.getByText("初めから").tap();
await page.waitForTimeout(1200);
await shot("02-scene");
for (let i = 0; i < 60 && (await stage()) === "scene"; i++) {
  const choice = page.locator(".choice").first();
  if (await choice.count()) await choice.tap();
  else await tapAt(200, 300);
  await page.waitForTimeout(140);
}
await page.waitForTimeout(600);
check((await stage()) === "deploy", `会話を押して進めると出撃前に着く（実際は ${await stage()}）`);
await noOverflow("出撃前");
await shot("03-deploy");
await page.getByText("出撃", { exact: true }).tap();
await page.waitForTimeout(3500);
await idle();
await noOverflow("戦場");
await shot("04-battle");

const before = await units();
const a1 = before.find((u) => u.side === "ally" && u.state === "active")!;
await tapTile(a1.x, a1.y);
const bt = await ev<{ w: number; terrain: string[] }>("battle");
const free = (x: number, y: number) => bt.terrain[y * bt.w + x] === "plain" && !before.some((u) => u.x === x && u.y === y);
const dest = [
  [-2, 0],
  [-2, 1],
  [-2, -1],
  [-1, 1],
  [-1, -1],
  [-3, 0],
]
  .map(([dx, dy]) => ({ x: a1.x + dx!, y: a1.y + dy! }))
  .find((p) => free(p.x, p.y))!;
await tapTile(dest.x, dest.y);
await shot("05-preview");
check((await units()).find((u) => u.id === a1.id)!.x === a1.x, "1度目の押下では歩かない");
await tapTile(dest.x, dest.y);
await page.waitForTimeout(1500);
await idle();
const moved = (await units()).find((u) => u.id === a1.id)!;
check(moved.x !== a1.x || moved.y !== a1.y, `同じ升を2度押すと歩く（${a1.x},${a1.y} → ${moved.x},${moved.y}）`);
await shot("06-moved");

if ((await ev<number>("panMax")) > 0) {
  const t0 = await ev<{ x: number; y: number }>("tile", 0, 4);
  await swipe(200, 420, 260);
  await page.waitForTimeout(300);
  const t1 = await ev<{ x: number; y: number }>("tile", 0, 4);
  check(t1.y < t0.y, `盤を上へなぞると西側が見える（${t0.y} → ${t1.y}）`);
  await shot("07-panned");
  await swipe(200, 260, 520);
  await page.waitForTimeout(300);
}

await page.locator(".bt-left").tap();
await page.waitForTimeout(300);
await shot("08-sheet-open");
await page.locator(".bt-left").tap();
await page.waitForTimeout(200);

const turn0 = (await ev<{ turn: number }>("battle")).turn;
await page.getByText("番を終える").tap();
await page.waitForTimeout(300);
const confirm = page.locator(".bt-dialog button.primary");
if (await confirm.count()) await confirm.first().tap();
await page.waitForTimeout(400);
for (let i = 0; i < 6; i++) {
  await tapAt(200, 400);
  await page.waitForTimeout(150);
}
await idle();
check((await ev<{ turn: number }>("battle")).turn === turn0 + 1, "番を終えると相手の番を経て次の番に戻る");
await shot("09-next-turn");

const jump = async (st: string, mission?: string, policy = 4) => {
  await ev("playUntil", policy, 11, st, mission);
  await page.waitForTimeout(900);
  const dlg = page.locator(".rank-dlg button");
  if (await dlg.count()) await dlg.first().tap();
  await page.waitForTimeout(300);
};
await jump("hub");
await noOverflow("甲板");
await shot("10-hub");
for (const [tab, name] of [
  ["積荷", "11-hub-hold"],
  ["乗り手", "12-hub-crew"],
  ["日誌", "13-hub-journal"],
] as const) {
  await page.locator(".tabs-v button", { hasText: tab }).tap();
  await page.waitForTimeout(300);
  await noOverflow(`甲板 ${tab}`);
  await shot(name);
}
await page.getByText("記録・設定").tap();
await page.waitForTimeout(400);
await noOverflow("記録・設定");
await shot("14-menu");
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
await jump("route");
await noOverflow("行路");
await shot("15-route");
const opt = await page.evaluate(() => {
  const w = window as unknown as W & { __ilv: { campaign: () => { node: string } } };
  return w.__ilv.campaign().node;
});
check(!!opt, "行路で今の場所が分かる");
await jump("battle", "pass");
await idle();
await noOverflow("峠");
await shot("16-battle-pass");
await jump("result");
await noOverflow("戦いの結果");
await shot("17-result");
await jump("demoEnd");
await noOverflow("第一章の終わり");
await shot("18-demoend");

await page.setViewportSize({ width: 852, height: 393 });
await page.waitForTimeout(500);
check(await page.locator("#rotate").isVisible(), "横持ちでは縦に持つよう伝える");
await shot("19-landscape");

console.log(JSON.stringify({ device: deviceName, errors, fails }, null, 1));
await browser.close();
if (errors.length || fails.length) process.exit(1);
