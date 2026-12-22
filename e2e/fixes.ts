import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

const url = process.argv[2] ?? "http://localhost:4173/";
const out = process.argv[3] ?? "out/fixes";
const doc = process.argv[4] ?? "docs/evidence/fixes.md";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors: string[] = [];
const rows: string[] = [];
type W = { __ilv: Record<string, (...a: unknown[]) => unknown> };

async function open(mobile: boolean) {
  const ctx = mobile
    ? await browser.newContext({ ...devices["iPhone 15"] })
    : await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(url);
  await page.waitForTimeout(1500);
  const ev = <T>(f: string, ...args: unknown[]) =>
    page.evaluate(([f, a]) => (window as unknown as W).__ilv[f as string]!(...(a as unknown[])) as T, [f, args] as const);
  return { page, ctx, ev };
}

{
  const { page, ctx, ev } = await open(false);
  await ev("playUntil", 4, 31, "battle", "quarry");
  await page.waitForTimeout(1500);
  const setup = (await page.evaluate(() => {
    const b = (window as unknown as W).__ilv.battle!() as {
      w: number;
      h: number;
      units: { id: string; side: string; state: string; x: number; y: number; ap: number; moved: boolean; foot?: boolean }[];
      pickups: { x: number; y: number; items: unknown[] }[];
      terrain: string[];
    };
    const u = b.units.find((x) => x.side === "ally" && x.state === "active" && !x.foot)!;
    const busy = (x: number, y: number) =>
      b.units.some((o) => o.state === "active" && o.x === x && o.y === y) || b.pickups.some((p) => p.x === x && p.y === y);
    for (const p of b.pickups)
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const x = p.x + dx;
        const y = p.y + dy;
        if (x < 0 || y < 0 || x >= b.w || y >= b.h) continue;
        const t = b.terrain[y * b.w + x];
        if (t === "rock" || t === "wall" || t === "pit" || t === "water" || busy(x, y)) continue;
        if (b.units.some((o) => o.state === "active" && o.x === p.x && o.y === p.y)) continue;
        u.x = x;
        u.y = y;
        u.ap = 2;
        u.moved = false;
        return { u: u.id, ux: x, uy: y, px: p.x, py: p.y };
      }
    return null;
  })) as { u: string; ux: number; uy: number; px: number; py: number } | null;
  if (!setup) rows.push("| 隣の荷の升へ歩く（デスクトップ） | 置ける升が無かった | **未確認** |");
  else {
    await page.evaluate(() => ((window as unknown as W).__ilv.app as unknown as { forceSync(): void }).forceSync());
    await page.waitForTimeout(600);
    const at = async (x: number, y: number) => ev<{ x: number; y: number }>("tile", x, y);
    const a = await at(setup.ux, setup.uy);
    await page.mouse.click(a.x, a.y);
    await page.waitForTimeout(400);
    const p = await at(setup.px, setup.py);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/pickup-walk-dialog.png` });
    const walk = page.locator("button", { hasText: "拾わずにこの升へ歩く" });
    const offered = (await walk.count()) > 0;
    if (offered) await walk.first().click();
    await page.waitForTimeout(1500);
    const pos = (await page.evaluate((id) => {
      const b = (window as unknown as W).__ilv.battle!() as { units: { id: string; x: number; y: number }[] };
      const u = b.units.find((x) => x.id === id)!;
      return [u.x, u.y];
    }, setup.u)) as number[];
    const ok = offered && pos[0] === setup.px && pos[1] === setup.py;
    rows.push(
      `| 隣の荷の升へ歩く（デスクトップ） | 荷の隣（${setup.ux},${setup.uy}）の殻を選び、荷の升（${setup.px},${setup.py}）を押す。拾う画面に［拾わずにこの升へ歩く］が${offered ? "出た" : "出ない"}。押した後の殻の位置（${pos.join(",")}） | **${ok ? "確かめた" : "食い違い"}** |`,
    );
  }
  await ctx.close();
}

{
  const { page, ctx, ev } = await open(true);
  const cdp = await ctx.newCDPSession(page);
  const swipe = async (x: number, y1: number, y2: number) => {
    const tp = (y: number) => [{ x, y, id: 1 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: tp(y1) });
    for (let k = 1; k <= 8; k++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: tp(y1 + ((y2 - y1) * k) / 8) });
      await page.waitForTimeout(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(300);
  };
  const view = () =>
    page.evaluate(() => {
      const top = document.querySelector(".bt-top")?.getBoundingClientRect().bottom ?? 0;
      const acts = Math.min(
        document.querySelector(".bt-actions")?.getBoundingClientRect().top ?? innerHeight,
        document.querySelector(".bt-leftcol")?.getBoundingClientRect().top ?? innerHeight,
        document.querySelector(".bt-right.on")?.getBoundingClientRect().top ?? innerHeight,
      );
      return { top, bottom: acts, mid: innerWidth / 2 };
    });
  const gateSeen = () =>
    page.evaluate(() => {
      const b = (window as unknown as W).__ilv.battle!() as { gate: number[]; w: number };
      const top = document.querySelector(".bt-top")?.getBoundingClientRect().bottom ?? 0;
      const acts = Math.min(
        document.querySelector(".bt-actions")?.getBoundingClientRect().top ?? innerHeight,
        document.querySelector(".bt-leftcol")?.getBoundingClientRect().top ?? innerHeight,
        document.querySelector(".bt-right.on")?.getBoundingClientRect().top ?? innerHeight,
      );
      const pts = b.gate.map((i) => (window as unknown as W).__ilv.tile!(i % b.w, Math.floor(i / b.w)) as { x: number; y: number });
      return pts.filter((p) => p.y >= top && p.y <= acts && p.x >= 0 && p.x <= innerWidth).length;
    }) as Promise<number>;
  await ev("playUntil", 2, 31, "battle", "pass");
  await page.waitForTimeout(2500);
  const set = (await page.evaluate(() => {
    const b = (window as unknown as W).__ilv.battle!() as {
      w: number;
      units: {
        id: string;
        side: string;
        state: string;
        x: number;
        y: number;
        ap: number;
        moved: boolean;
        foot?: boolean;
        parts: Record<string, { def: string }>;
      }[];
      gate: number[];
    };
    const u = b.units.find(
      (x) => x.side === "ally" && x.state === "active" && !x.foot && Object.values(x.parts).some((p) => p.def === "arm_rifle"),
    )!;
    const rows = b.gate.map((i) => Math.floor(i / b.w));
    for (const y of rows) {
      if (b.units.some((o) => o.state === "active" && o.x === 8 && o.y === y)) continue;
      u.x = 8;
      u.y = y;
      u.ap = 2;
      u.moved = false;
      return { x: 8, y, n: b.gate.length };
    }
    return null;
  })) as { x: number; y: number; n: number } | null;
  await page.evaluate(() => ((window as unknown as W).__ilv.app as unknown as { forceSync(): void }).forceSync());
  await page.waitForTimeout(600);
  let can = false;
  let seenBefore = 0;
  let seenAfter = 0;
  if (set) {
    for (let i = 0; i < 6; i++) {
      const p = await ev<{ x: number; y: number }>("tile", set.x, set.y);
      const v = await view();
      if (p.y >= v.top + 20 && p.y <= v.bottom - 20) {
        await page.touchscreen.tap(p.x, p.y);
        await page.waitForTimeout(400);
        break;
      }
      const target = (v.top + v.bottom) / 2;
      await swipe(v.mid, target, target - (p.y - target));
    }
    const v = await view();
    for (let i = 0; i < 4; i++) await swipe(v.mid, v.top + 40, v.bottom - 40);
    seenBefore = await gateSeen();
    await page.screenshot({ path: `${out}/mobile-gate-before.png` });
    const btn = page.locator(".bt-actions button", { hasText: "門を撃つ" });
    can = (await btn.count()) > 0 && (await btn.first().isVisible()) && !(await btn.first().isDisabled());
    if (can) await btn.first().tap();
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/mobile-gate.png` });
    seenAfter = await gateSeen();
  }
  rows.push(
    `| スマホの門の構え（iPhone 15） | 峠で長銃の殻を門から7列の所に置いて選び、盤を東の端まで送った（門の升は ${seenBefore}/${set?.n ?? 0} が画面内）。［門を撃つ］を押した直後、指で送らずに画面に見える門の升 ${seenAfter}/${set?.n ?? 0}${can ? "" : "（門を撃つが押せなかった）"} | **${can && seenAfter === set?.n ? "確かめた" : "食い違い"}** |`,
  );
  await ctx.close();
}

const lines = [
  "# 6回目の評価の指摘を画面で確かめる",
  "",
  "ヘッドレスの Chromium で `node e2e/fixes.ts` が、指摘された場面を作って押した結果。",
  "",
  "| 指摘 | 操作と見えたもの | 結果 |",
  "|---|---|---|",
  ...rows,
  "",
  "![隣の荷の升を押したところ。拾う板に［拾わずにこの升へ歩く］が出る](../images/f1-pickup-walk.webp)",
  "",
  "![スマホで［門を撃つ］を押した直後。盤が門の列まで送られている](../images/f2-mobile-gate.webp)",
  "",
  "画像は出力先の pickup-walk-dialog.png と mobile-gate.png を WebP にしたもの。",
  "",
  "## コンソール",
  "",
  errors.length ? "```\n" + errors.join("\n") + "\n```" : "エラーも警告も出なかった。",
  "",
];
writeFileSync(doc, lines.join("\n"));
console.log(lines.join("\n"));
await browser.close();
