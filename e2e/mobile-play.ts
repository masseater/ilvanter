import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

const url = process.argv[2] ?? "http://localhost:4173/";
const policy = Number(process.argv[3] ?? 4);
const seed = Number(process.argv[4] ?? 11);
const out = process.argv[5] ?? "out/mobile-play";
const desk = !!process.env.DESK;
const deviceName = desk ? "デスクトップ 1440×900（マウス）" : (process.env.DEV ?? "iPhone 15");
const T = desk ? "click" : "tap";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = desk
  ? await browser.newContext({ viewport: { width: 1440, height: 900 } })
  : await browser.newContext({ ...devices[deviceName], deviceScaleFactor: 1 });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const errors: string[] = [];
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`);
});
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
type W = { __ilv: Record<string, (...a: unknown[]) => unknown> };
const ev = <T>(f: string, ...args: unknown[]) =>
  page.evaluate(([f, a]) => (window as unknown as W).__ilv[f as string]!(...(a as unknown[])) as T, [f, args] as const);
const stage = () => ev<string>("stage");
const wait = (ms: number) => page.waitForTimeout(ms);
const tapAt = async (x: number, y: number) => {
  if (desk) {
    await page.mouse.move(x, y);
    await page.waitForTimeout(60);
    await page.mouse.click(x, y);
  } else await page.touchscreen.tap(x, y);
  await wait(220);
};
const swipe = async (x: number, y1: number, y2: number) => {
  const tp = (y: number) => [{ x, y, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: tp(y1) });
  for (let k = 1; k <= 8; k++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: tp(y1 + ((y2 - y1) * k) / 8) });
    await wait(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await wait(250);
};
const tapText = async (sel: string, text: string) => {
  const el = page.locator(sel, { hasText: text }).first();
  if (!(await el.count()) || !(await el.isVisible()) || (await el.isDisabled())) return false;
  await el[T]();
  await wait(250);
  return true;
};

const log: string[] = [];
const stats = {
  taps: 0,
  battles: 0,
  gateShots: 0,
  lowerTargets: 0,
  lowerNoFire: 0,
  passThrough: 0,
  steps: 0,
  walkOnCargo: 0,
  doomConfirms: 0,
  cobbled: 0,
  missions: [] as string[],
};

const view = async () =>
  desk
    ? page.evaluate(() => ({ top: 0, bottom: innerHeight, mid: innerWidth / 2 }))
    : page.evaluate(() => {
        const top = document.querySelector(".bt-top")?.getBoundingClientRect().bottom ?? 0;
        const acts = document.querySelector(".bt-actions")?.getBoundingClientRect().top ?? innerHeight;
        const left = document.querySelector(".bt-leftcol")?.getBoundingClientRect().top ?? innerHeight;
        const sheet = document.querySelector(".bt-right.on")?.getBoundingClientRect().top ?? innerHeight;
        return { top: top + 12, bottom: Math.min(acts, left, sheet) - 12, mid: innerWidth / 2 };
      });
const tile = async (x: number, y: number) => {
  for (let i = 0; i < 6; i++) {
    const p = await ev<{ x: number; y: number }>("tile", x, y);
    const v = await view();
    if (p.y >= v.top && p.y <= v.bottom) return p;
    const target = (v.top + v.bottom) / 2;
    await swipe(v.mid, target, target - (p.y - target));
  }
  return ev<{ x: number; y: number }>("tile", x, y);
};
const tapTile = async (x: number, y: number) => {
  const p = await tile(x, y);
  stats.taps++;
  await tapAt(p.x, p.y);
};
const idle = async () => {
  for (let i = 0; i < 300; i++) {
    const busy = await page.evaluate(() => document.querySelectorAll(".bt-actions button").length === 0);
    const st = await stage();
    if (!busy || st !== "battle") return;
    await wait(200);
  }
};
type Cmd = {
  t: string;
  unit: string;
  x?: number;
  y?: number;
  ux: number;
  uy: number;
  tx?: number;
  ty?: number;
  row?: number;
  weapon?: string;
  target?: string;
  px?: number;
  py?: number;
  take?: number[];
  leave?: number[];
  tab?: number;
  index?: number;
};
type B = {
  units: { id: string; x: number; y: number; ap: number; state: string; side: string }[];
  log: unknown[];
  w: number;
  turn: number;
  phase: string;
};
const battle = () => ev<B | null>("battle");
const act = (label: string) => tapText(".bt-actions button", label);

async function battleLoop() {
  const b0 = await battle();
  if (!b0) return;
  stats.battles++;
  await idle();
  let guard = 0;
  while ((await stage()) === "battle" && guard++ < 400) {
    const end = page.locator(".bt-dialog.end button.primary");
    if (await end.count()) {
      await end.first()[T]();
      await wait(600);
      return;
    }
    const b = await battle();
    if (!b) return;
    if (b.phase !== "ally") {
      await idle();
      continue;
    }
    const retreat = page.locator(".bt-actions button", { hasText: "退く" });
    if (await retreat.count()) {
      await retreat.first()[T]();
      await wait(800);
      await idle();
      continue;
    }
    const cmd = await ev<Cmd | null>("plan", policy);
    if (!cmd) {
      await wait(200);
      continue;
    }
    stats.steps++;
    const before = JSON.stringify((await battle())?.units.map((u) => [u.id, u.x, u.y, u.ap, u.state]));
    if (cmd.t === "endTurn") {
      await act("番を終える");
      await confirmEnd();
      await wait(400);
      await idle();
      continue;
    }
    await tapTile(cmd.ux, cmd.uy);
    if (cmd.t === "move") {
      const between = b.units.some(
        (o) => o.state === "active" && o.id !== cmd.unit && Math.abs(o.x - cmd.ux) + Math.abs(o.y - cmd.uy) === 1,
      );
      await tapTile(cmd.x!, cmd.y!);
      const walkOver = async () => {
        const w = page.locator(".bt-dialog.pickup.open button", { hasText: "拾わずにこの升へ歩く" });
        if (!(await w.count())) return false;
        await w.first()[T]();
        stats.walkOnCargo++;
        return true;
      };
      if (!(await walkOver()) && !desk) {
        await tapTile(cmd.x!, cmd.y!);
        await walkOver();
      }
      await wait(400);
      await idle();
      const after = (await battle())?.units.find((u) => u.id === cmd.unit);
      if (between && after && (after.x !== cmd.ux || after.y !== cmd.uy)) stats.passThrough++;
    } else if (cmd.t === "attack") {
      const logBefore = (await battle())!.log.length;
      const lower =
        (await ev<{ y: number }>("tile", cmd.tx!, cmd.ty!)).y > (await view()).top + ((await view()).bottom - (await view()).top) / 2;
      await tapTile(cmd.tx!, cmd.ty!);
      const logAfter = (await battle())!.log.length;
      if (lower) {
        stats.lowerTargets++;
        if (logAfter === logBefore) stats.lowerNoFire++;
        else log.push(`盤の下の敵を押しただけで撃った（${cmd.tx},${cmd.ty}）`);
      }
      const chips = page.locator(".bt-right .tabs .chip");
      if ((await chips.count()) > 1) {
        const names: Record<string, string> = { armR: "右腕", armL: "左腕" };
        await tapText(".bt-right .tabs .chip", names[cmd.weapon!] ?? "");
      }
      const row = page.locator(".aim-rows li").nth(cmd.row ?? 0);
      if (await row.count()) {
        await row[T]();
        stats.taps++;
      }
      await wait(500);
      await idle();
    } else if (cmd.t === "pickup") {
      await act("拾う");
      await wait(200);
      const dlg = page.locator(".bt-dialog.pickup.open");
      if (await dlg.count()) {
        const tabs = dlg.locator(".tabs .chip");
        if ((await tabs.count()) > 1) {
          await tabs.nth(cmd.tab ?? 0)[T]();
          await wait(150);
        }
        const lists = dlg.locator("ul.cargo-list");
        const sync = async (list: ReturnType<typeof dlg.locator>, want: number[], mark: string) => {
          const n = await list.locator("li").count();
          for (let i = 0; i < n; i++) {
            const on = ((await list.locator("li").nth(i).getAttribute("class")) ?? "").split(" ").includes(mark);
            if (on !== want.includes(i)) {
              await list.locator("li").nth(i)[T]();
              await wait(120);
            }
          }
        };
        await sync(lists.first(), cmd.take ?? [], "on");
        if ((await lists.count()) > 1) await sync(dlg.locator(".leave-box ul.cargo-list"), cmd.leave ?? [], "leave");
        const go = dlg.locator("button.primary");
        if (await go.isDisabled()) await dlg.locator("button", { hasText: "やめる" })[T]();
        else await go[T]();
        await wait(300);
      }
      await idle();
    } else if (cmd.t === "extract") await act("離脱");
    else if (cmd.t === "overwatch") await act("構える");
    else if (cmd.t === "carry") await act("背負う");
    else if (cmd.t === "breakGate") {
      await act("門を撃つ");
      await tapTile(cmd.x!, cmd.y!);
      await wait(400);
      stats.gateShots++;
      await idle();
    } else if (cmd.t === "pull") {
      await act("銛で引く");
      await tapTile(cmd.px!, cmd.py!);
      await wait(400);
      await idle();
    } else if (cmd.t === "mend") {
      await act("継ぐ");
      await tapTile(cmd.tx!, cmd.ty!);
      const names: Record<string, string> = { core: "胴", legs: "脚", armL: "左腕", armR: "右腕", back: "背" };
      const li = page.locator(".bt-dialog.mend li", { hasText: names[(cmd as { slot?: string }).slot ?? ""] ?? "" });
      if (await li.count()) await li.first()[T]();
      await wait(300);
      const back = page.locator(".bt-dialog.open button", { hasText: "戻る" });
      if (await back.count()) await back.first()[T]();
    } else if (cmd.t === "drop") {
      await act("荷を置く");
      const li = page.locator(".bt-dialog li").nth(cmd.index ?? 0);
      if (await li.count()) await li[T]();
      await wait(300);
    } else {
      log.push(`未対応の操作 ${cmd.t}`);
      await act("番を終える");
    }
    await wait(120);
    const after = JSON.stringify((await battle())?.units.map((u) => [u.id, u.x, u.y, u.ap, u.state]));
    if (after === before && (await stage()) === "battle") {
      log.push(`指の操作で変化が無かった: ${JSON.stringify(cmd)}`);
      await page.screenshot({ path: `${out}/stuck-${stats.steps}.png` });
      const dlg = page.locator(".bt-dialog.open button", { hasText: /やめる|戻る/ });
      if (await dlg.count()) await dlg.first()[T]();
      await act("番を終える");
      await confirmEnd();
      await wait(300);
      await idle();
    }
  }
}

async function confirmEnd() {
  const doom = page.locator(".bt-dialog.confirm-doom button", { hasText: "それでも終える" });
  if ((await doom.count()) && (await doom.first().isVisible())) {
    stats.doomConfirms++;
    await doom.first()[T]();
    return;
  }
  const confirm = page.locator(".bt-dialog.confirm-end button.primary");
  if ((await confirm.count()) && (await confirm.first().isVisible())) await confirm.first()[T]();
}

await page.goto(`${url}?seed=${seed}`);
await wait(2500);
await page.getByText("初めから")[T]();
await wait(1200);
let shots = 0;
const snap = async (name: string) => {
  if (shots < 40) await page.screenshot({ path: `${out}/${String(++shots).padStart(2, "0")}-${name}.png` });
};
const t0 = Date.now();
for (let i = 0; i < 3000; i++) {
  const st = await stage();
  if (st === "demoEnd" || st === "gameOver") break;
  if (Date.now() - t0 > 90 * 60 * 1000) {
    log.push("90分で打ち切り");
    break;
  }
  if (st === "scene") {
    const ch = page.locator(".choice");
    if ((await ch.count()) && (await page.locator(".choices-box.open").count())) {
      const k = await ev<number>("choice", policy, seed);
      await ch.nth(Math.max(0, k))[T]();
      stats.taps++;
    } else {
      await tapAt(200, 330);
      stats.taps++;
    }
    await wait(120);
    continue;
  }
  if (st === "deploy") {
    stats.missions.push(String((await ev<{ stage: { mission: string } }>("campaign")).stage.mission));
    await snap(`deploy-${stats.missions.at(-1)}`);
    if (await tapText(".beam-box button", "母脚の梁で殻を組む")) {
      stats.cobbled++;
      await wait(500);
      await snap("cobbled");
    }
    await tapText("button", "出撃");
    await wait(2500);
    continue;
  }
  if (st === "battle") {
    await battleLoop();
    continue;
  }
  if (st === "result") {
    await snap("result");
    await tapText("button", "続ける");
    await wait(500);
    continue;
  }
  if (st === "hub") {
    const rank = page.locator(".rank-opt");
    if (await rank.count()) {
      await rank.first()[T]();
      await wait(400);
      continue;
    }
    for (let k = 0; k < 6; k++) {
      const fix = page.locator(".hub-main button.mini:not([disabled])", { hasText: "直す" });
      if (!(await fix.count())) break;
      await fix.first()[T]();
      await wait(200);
    }
    if (await page.locator(".beam-box").count()) await snap("beam-hub");
    if (await tapText(".beam-box button", "母脚の梁で殻を組む")) {
      stats.cobbled++;
      await wait(400);
      continue;
    }
    const plan = await ev<string>("hubPlan", policy);
    const label = { rest: "一日休む", gather: "糧を集める", sortie: "寄り道" }[plan as "rest"];
    if (label && (await tapText(".hub-foot button", label))) {
      await wait(500);
      continue;
    }
    await tapText(".hub-foot button", "行路を開く");
    await wait(600);
    continue;
  }
  if (st === "route") {
    const to = await ev<string | null>("nextRoute", policy, seed);
    if (!to) {
      await tapText("button", "甲板へ戻る");
      continue;
    }
    type R = { x: number; y: number; top: number; bottom: number };
    let p = await ev<R>("route", to);
    for (let k = 0; k < 8 && (p.y < p.top + 20 || p.y > p.bottom - 20); k++) {
      const mid = (p.top + p.bottom) / 2;
      const d = Math.max(-200, Math.min(200, mid - p.y));
      await swipe(60, mid, mid + d);
      p = await ev<R>("route", to);
    }
    await tapAt(p.x, p.y);
    stats.taps++;
    if (!(await tapText(".route-side button.primary", "向かう"))) await tapText(".route-side button.primary", "それでも向かう");
    await wait(600);
    continue;
  }
  await wait(300);
}
const final = await stage();
const c = await ev<{ day: number; visited: string[]; flags: Record<string, unknown>; res: { people: number } }>("campaign");
await snap(final);
const result = {
  device: deviceName,
  policy,
  seed,
  final,
  day: c.day,
  path: c.visited,
  stats,
  log,
  errors,
  minutes: Math.round((Date.now() - t0) / 600) / 100,
};
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, null, 1));
await browser.close();
if (errors.length || final !== "demoEnd") process.exit(1);
