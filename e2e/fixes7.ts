import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

const url = process.argv[2] ?? "http://localhost:4173/";
const out = process.argv[3] ?? "out/fixes7";
const doc = process.argv[4] ?? "docs/evidence/fixes7.md";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors: string[] = [];
const rows: string[] = [];
type W = { __ilv: Record<string, (...a: unknown[]) => unknown> };
type U = {
  id: string;
  name: string;
  side: string;
  state: string;
  x: number;
  y: number;
  ap: number;
  moved: boolean;
  foot?: boolean;
  ai?: string;
  raised?: number;
  parts: Record<string, { def: string; hp: number }>;
};
type B = { w: number; h: number; turn: number; units: U[]; terrain: string[]; pickups: { x: number; y: number }[] };

async function shoot(page: import("playwright").Page, path: string) {
  await page.waitForFunction(() => !document.querySelector(".bt-banner.on"), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.screenshot({ path });
}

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
  const sync = () => page.evaluate(() => ((window as unknown as W).__ilv.app as unknown as { forceSync(): void }).forceSync());
  return { page, ctx, ev, sync };
}

const reachDeploy = async (ev: <T>(f: string, ...a: unknown[]) => Promise<T>, policy: number, mission: string) => {
  for (let seed = 1; seed <= 40; seed++) {
    const st = await ev<string>("playUntil", policy, seed, "deploy", mission);
    if (st === "deploy") return seed;
  }
  return null;
};

{
  const { page, ctx, ev } = await open(false);
  const seen: string[] = [];
  for (const [policies, name] of [
    [[2, 4], "東口を崩す方針"],
    [[1, 3, 5, 0], "崩さずに入る方針"],
  ] as const) {
    let seed: number | null = null;
    let policy = -1;
    for (const p of policies) {
      seed = await reachDeploy(ev, p, "tunnel");
      policy = p;
      if (seed !== null) break;
    }
    if (seed === null) {
      seen.push(`${name}: 隧道に着く種が無かった`);
      continue;
    }
    await page.waitForTimeout(800);
    const sealed = await page.evaluate(
      () => !!((window as unknown as W).__ilv.campaign!() as { flags: Record<string, unknown> }).flags.tunnel_sealed,
    );
    const text =
      (await page.locator(".deploy-screen").innerText()).split("\n").find((l) => l.startsWith("後から来るもの")) ?? "後から来るもの：無し";
    await shoot(page, `${out}/tunnel-${policy}.png`);
    seen.push(`${name}（方針${policy}、種${seed}、東口を崩した: ${sealed ? "はい" : "いいえ"}）${text}`);
  }
  const ok = seen.length === 2 && !seen[0]!.includes("白化獣") && seen[1]!.includes("白化獣");
  rows.push(
    `| 隧道の東口を崩すと獣の増援が来ない | 出撃画面の「後から来るもの」を読んだ。${seen.join("　／　")} | **${ok ? "確かめた" : "食い違い"}** |`,
  );
  await ctx.close();
}

{
  const { page, ctx, ev, sync } = await open(false);
  let seed = 0;
  for (seed = 1; seed <= 40; seed++) if ((await ev<string>("playUntil", 6, seed, "battle", "pass")) === "battle") break;
  await page.waitForTimeout(4000);
  const setup = (await page.evaluate(() => {
    const b = (window as unknown as W).__ilv.battle!() as B;
    const boss = b.units.find((u) => u.ai === "boss");
    const ranged = ["arm_rifle", "arm_longrifle", "arm_scatter", "arm_cannon"];
    const ally =
      b.units.find(
        (u) =>
          u.side === "ally" && u.state === "active" && !u.foot && Object.values(u.parts).some((p) => ranged.includes(p.def) && p.hp > 0),
      ) ?? b.units.find((u) => u.side === "ally" && u.state === "active" && !u.foot);
    if (!boss || !ally) return null;
    if (!Object.values(ally.parts).some((p) => ranged.includes(p.def) && p.hp > 0)) ally.parts.armR = { def: "arm_rifle", hp: 4 };
    const free = (x: number, y: number) =>
      x >= 0 &&
      y >= 0 &&
      x < b.w &&
      y < b.h &&
      !["rock", "pillar", "gate", "deep"].includes(b.terrain[y * b.w + x]!) &&
      !b.units.some((o) => o.state === "active" && o.x === x && o.y === y) &&
      !b.pickups.some((p) => p.x === x && p.y === y);
    for (const [dx, dy] of [
      [-3, 0],
      [3, 0],
      [-3, 1],
      [-3, -1],
      [-4, 0],
      [0, 3],
      [0, -3],
    ] as const)
      if (free(boss.x + dx, boss.y + dy)) {
        ally.x = boss.x + dx;
        ally.y = boss.y + dy;
        ally.ap = 2;
        ally.moved = false;
        return { ax: ally.x, ay: ally.y, bx: boss.x, by: boss.y, turn: b.turn };
      }
    return null;
  })) as { ax: number; ay: number; bx: number; by: number; turn: number } | null;
  let hiddenText = "";
  let raisedText = "";
  if (setup) {
    const panel = async () => {
      await sync();
      await page.waitForTimeout(500);
      const a = await ev<{ x: number; y: number }>("tile", setup.ax, setup.ay);
      await page.mouse.click(a.x, a.y);
      await page.waitForTimeout(400);
      const t = await ev<{ x: number; y: number }>("tile", setup.bx, setup.by);
      await page.mouse.click(t.x, t.y);
      await page.waitForTimeout(700);
      const el = page.locator(".sheet.target");
      return (await el.count()) ? await el.first().innerText() : "";
    };
    hiddenText = await panel();
    await shoot(page, `${out}/horn-hidden.png`);
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      const b = (window as unknown as W).__ilv.battle!() as B;
      const boss = b.units.find((u) => u.ai === "boss")!;
      boss.raised = b.turn;
    });
    raisedText = await panel();
    await shoot(page, `${out}/horn-raised.png`);
  }
  const hidden = hiddenText.includes("角は胴の陰にあって撃てない") && !/背　/.test(hiddenText);
  const salt = hiddenText.includes("塩の殻が受ける");
  const raised = /背　/.test(raisedText);
  rows.push(
    `| 峠の角は白蛇が鳴らした次の番だけ撃てる | 角狙いの方針で峠まで進め（種${seed}）、長銃の殻を白蛇から3升に置いて白蛇を押した。第${setup?.turn ?? "?"}番の狙いの板：背（角）の行が${hidden ? "無く、「角は胴の陰にあって撃てない」が出た" : "あった"}。胴と脚の行に「塩の殻が受ける」が${salt ? "出た" : "出ない"}。角を持ち上げた状態にすると背の行が${raised ? "出た" : "出ない"} | **${hidden && salt && raised ? "確かめた" : "食い違い"}** |`,
  );
  await ctx.close();
}

const doomCheck = async (mobile: boolean) => {
  const { page, ctx, ev, sync } = await open(mobile);
  let seed = 0;
  for (seed = 1; seed <= 40; seed++) if ((await ev<string>("playUntil", 0, seed, "battle", "quarry")) === "battle") break;
  await page.waitForTimeout(1500);
  const spot = (await page.evaluate(() => {
    const w = window as unknown as W;
    const b = w.__ilv.battle!() as B;
    const ally = b.units.find((u) => u.side === "ally" && u.state === "active" && !u.foot)!;
    for (let x = b.w - 1; x >= 0; x--)
      for (let y = 0; y < b.h; y++) {
        if (["rock", "pillar", "gate", "deep"].includes(b.terrain[y * b.w + x]!)) continue;
        if (b.units.some((o) => o.state === "active" && o.x === x && o.y === y)) continue;
        if (!w.__ilv.stoneNext!(x, y)) continue;
        if (w.__ilv.stoneNext!(ally.x, ally.y)) return { x: ally.x, y: ally.y, name: ally.name };
        ally.x = x;
        ally.y = y;
        return { x, y, name: ally.name };
      }
    return null;
  })) as { x: number; y: number; name: string } | null;
  let title = "";
  let focused = false;
  if (spot) {
    await sync();
    await page.waitForTimeout(500);
    const btn = page.locator(".bt-actions button", { hasText: "番を終える" }).first();
    if (mobile) await btn.tap();
    else await btn.click();
    await page.waitForTimeout(600);
    const dlg = page.locator(".bt-dialog.confirm-doom");
    if ((await dlg.count()) && (await dlg.first().isVisible())) {
      title = await dlg.locator("h3").first().innerText();
      await shoot(page, `${out}/doom-${mobile ? "mobile" : "desktop"}.png`);
      const back = dlg.locator("button", { hasText: "戻る" }).first();
      if (mobile) await back.tap();
      else await back.click();
      await page.waitForTimeout(500);
      focused = (await page.locator(".sheet h3", { hasText: spot.name }).count()) > 0;
    }
  }
  const turn = await page.evaluate(() => ((window as unknown as W).__ilv.battle!() as B).turn);
  rows.push(
    `| 潮に呑まれる升で番を終えると止まる（${mobile ? "iPhone 15、指" : "デスクトップ、マウス"}） | 枯れ谷の遺構（種${seed}）で殻を、この番の終わりに潮の来る升（${spot ? `${spot.x},${spot.y}` : "無し"}）に置いて［番を終える］を押した。確認の題「${title || "出ない"}」。［戻る］の後、${spot?.name ?? ""}の板が${focused ? "開いた" : "開かない"}。番は${turn}のまま | **${title.includes("潮に呑まれる") && focused && turn === 1 ? "確かめた" : "食い違い"}** |`,
  );
  await ctx.close();
};
await doomCheck(false);
await doomCheck(true);

{
  const { page, ctx, ev, sync } = await open(false);
  await ev("playUntil", 4, 31, "hub");
  await page.evaluate(() => {
    const c = (window as unknown as W).__ilv.campaign!() as { stage: unknown; res: { people: number } };
    c.stage = { t: "scene", id: "elm", pc: 0 };
  });
  await sync();
  await page.waitForTimeout(800);
  let sayo = "";
  for (let i = 0; i < 12; i++) {
    if (await page.locator(".choices-box.open").count()) break;
    const txt = await page.locator("body").innerText();
    const m = txt.match(/[一二三四五六七八九十]+人。乗せれば[^\n]*/);
    if (m) sayo = m[0];
    await page.mouse.click(720, 700);
    await page.waitForTimeout(900);
  }
  await page.waitForTimeout(600);
  const fx = await page.locator(".choice").allInnerTexts();
  const people = await page.evaluate(() => ((window as unknown as W).__ilv.campaign!() as { res: { people: number } }).res.people);
  await shoot(page, `${out}/elm-choice.png`);
  const ok = !!sayo && fx.length >= 2 && fx[0]!.includes("人＋8") && fx[0]!.includes("糧の減り");
  rows.push(
    `| サヨの数と選択肢の結果が仕組みと合う | ニレの集落の場面を人${people}人の状態で開いた。サヨ「${sayo || "見えない"}」。選択肢：${fx.map((t) => t.replace(/\n/g, " ")).join("　／　")} | **${ok ? "確かめた" : "食い違い"}** |`,
  );
  await ctx.close();
}

{
  const { page, ctx, ev } = await open(false);
  const got: string[] = [];
  for (const [policy, mission] of [
    [0, "quarry"],
    [0, "wreck"],
    [0, "ambush"],
    [0, "yard"],
    [2, "tower"],
    [0, "mine"],
  ] as const) {
    const seed = await reachDeploy(ev, policy, mission);
    if (seed === null) {
      got.push(`${mission}: 着かない`);
      continue;
    }
    await page.waitForTimeout(800);
    const seenEnemies = (await page.locator(".deploy-screen").innerText()).split("\n").find((l) => l.startsWith("見えている敵")) ?? "";
    await shoot(page, `${out}/north-${mission}.png`);
    got.push(`${mission}（種${seed}）${seenEnemies.replace("見えている敵：", "")}`);
  }
  rows.push(
    `| 北の道の相手と盤の形 | 各戦場の出撃画面を開いて、見えている敵を読んだ。${got.join("　／　")} | **画面で確認（判断の変化は数値の表で測る）** |`,
  );
  await ctx.close();
}

const lines = [
  "# 7回目の評価の指摘を画面で確かめる",
  "",
  "ヘッドレスの Chromium で `node e2e/fixes7.ts` が、指摘された場面を作って押した結果。",
  "",
  "| 指摘 | 操作と見えたもの | 結果 |",
  "|---|---|---|",
  ...rows,
  "",
  "![角が胴の陰にある番の狙いの板。背の行が無く、胴と脚に塩の殻の注記が出る](../images/f7-horn-hidden.webp)",
  "",
  "![潮に呑まれる升に殻を置いて番を終えようとしたところ（スマホ）](../images/f7-doom-mobile.webp)",
  "",
  "![ニレの集落の選択肢。選んだときに変わる数が下に出る](../images/f7-elm-choice.webp)",
  "",
  "![切り通しの出撃画面。両側の尾根に狙撃手、西の口に頭](../images/f7-north-ambush.webp)",
  "",
  "画像は出力先の horn-hidden.png、doom-mobile.png、elm-choice.png、north-ambush.png を WebP にしたもの。",
  "",
  "## コンソール",
  "",
  errors.length ? "```\n" + errors.join("\n") + "\n```" : "エラーも警告も出なかった。",
  "",
];
writeFileSync(doc, lines.join("\n"));
console.log(lines.join("\n"));
await browser.close();
