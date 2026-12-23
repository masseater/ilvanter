import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

const url = process.argv[2] ?? "http://localhost:4173/";
const out = process.argv[3] ?? "out/fixes8";
const doc = process.argv[4] ?? "docs/evidence/fixes8.md";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors: string[] = [];
const rows: string[] = [];
type Page = import("playwright").Page;
type Camp = {
  stage: Record<string, unknown> & { t: string };
  frames: { slots: Record<string, string> }[];
  parts: { uid: string; def: string; hp: number }[];
  res: Record<string, number>;
  node: string;
  flags: Record<string, unknown>;
};
type Ilv = {
  campaign(): Camp;
  stage(): string;
  playUntil(p: number, s: number, st: string, m?: string): string;
  app: { forceSync(): void };
};
declare const window: { __ilv: Ilv };

async function open(mobile: boolean) {
  const ctx = mobile
    ? await browser.newContext({ ...devices["iPhone 15"] })
    : await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(url);
  await page.waitForTimeout(1500);
  return { page, ctx, press: (l: import("playwright").Locator) => (mobile ? l.tap() : l.click()) };
}
const shoot = async (page: Page, name: string) => {
  await page.waitForFunction(() => !document.querySelector(".bt-banner.on"), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${name}.png` });
};
const until = (page: Page, policy: number, seed: number, st: string, m?: string) =>
  page.evaluate(([p, s, t, id]) => window.__ilv.playUntil(p, s, t, id), [policy, seed, st, m] as const);
const strip = (page: Page) =>
  page.evaluate(() => {
    const c = window.__ilv.campaign();
    c.parts = [];
    for (const f of c.frames) f.slots = {};
    window.__ilv.app.forceSync();
  });
const row = (what: string, how: string, ok: boolean) => rows.push(`| ${what} | ${how} | **${ok ? "確かめた" : "食い違い"}** |`);

for (const mobile of [false, true]) {
  const tag = mobile ? "mobile" : "desk";
  const who = mobile ? "スマホ縦（指）" : "デスクトップ（マウス）";
  const { page, ctx, press } = await open(mobile);

  await until(page, 4, 3, "deploy", "marsh");
  if ((await page.evaluate(() => window.__ilv.stage())) !== "deploy") await until(page, 2, 3, "deploy", "marsh");
  await strip(page);
  await page.waitForTimeout(500);
  await shoot(page, `no-shell-${tag}`);
  const beam = page.locator(".beam-box button");
  const shown = await beam.count();
  await press(beam.first());
  await page.waitForTimeout(500);
  await shoot(page, `cobbled-${tag}`);
  await press(page.locator(".deploy-go button"));
  await page.waitForTimeout(3500);
  const st = await page.evaluate(() => window.__ilv.stage());
  await shoot(page, `cobbled-battle-${tag}`);
  row(
    `殻と部位がすべて無くなっても出撃できる（${who}）`,
    `沼の出撃前で殻と部位をすべて消し、「母脚の梁で殻を組む」を押してから［出撃］を押した。着いた画面: ${st}`,
    shown > 0 && st === "battle",
  );

  await until(page, 4, 3, "hub");
  await strip(page);
  await page.waitForTimeout(500);
  while (await page.locator(".rank-opt").count()) {
    await press(page.locator(".rank-opt").first());
    await page.waitForTimeout(400);
  }
  await shoot(page, `beam-hub-${tag}`);
  await press(page.locator(".hub-foot button", { hasText: "行路を開く" }));
  await page.waitForTimeout(700);
  const warn = (await page.locator("body").innerText()).split("\n").filter((l) => l.includes("組める殻は"));
  await shoot(page, `route-warn-${tag}`);
  row(`組める殻が無いと行路で知らせる（${who}）`, `殻を消した甲板から行路を開いた。表示: ${warn[0] ?? "無し"}`, warn.length > 0);

  await page.evaluate(() => {
    const c = window.__ilv.campaign();
    c.res.scrap = 1;
    c.node = "saltpan";
    c.stage = { t: "scene", id: "saltpan", pc: 0 };
    window.__ilv.app.forceSync();
  });
  await page.waitForTimeout(800);
  for (let i = 0; i < 60 && !(await page.locator(".choices-box.open").count()); i++) {
    if (mobile) await page.touchscreen.tap(200, 330);
    else await page.mouse.click(700, 300);
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(400);
  const off = (await page.locator(".choice:disabled").allInnerTexts()).map((t) => t.replace(/\s+/g, " "));
  await shoot(page, `cost-${tag}`);
  row(
    `選べない選択肢に本来の費用と理由が出る（${who}）`,
    `資材1で塩田の村の選択肢を開いた。${off.map((t) => `「${t}」`).join("")}`,
    off.some((t) => t.includes("資材−6") && t.includes("資材が6要る")),
  );
  await ctx.close();
}

writeFileSync(
  doc,
  `# 8回目の直しの画面確認

\`node e2e/fixes8.ts\` がブラウザで状況を作り、画面の部品を実際に押して確かめた結果。殻と部位を消す所と資材を1にする所だけは、画面の外から状態を書き換えている。

| 確かめたこと | やり方 | 結果 |
|---|---|---|
${rows.join("\n")}

コンソールのエラーと警告: ${errors.length}件
`,
);
console.log(rows.join("\n"), errors);
await browser.close();
if (errors.length || rows.some((r) => r.includes("食い違い"))) process.exit(1);
