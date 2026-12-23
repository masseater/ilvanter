import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

const url = process.argv[2] ?? "http://localhost:4173/";
const out = process.argv[3] ?? "out/fixes9";
const doc = process.argv[4] ?? "docs/evidence/fixes9.md";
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
  day: number;
  tide: number;
  relics: string[];
  pilots: Record<string, { rank: number; xp: number; traits: string[]; alive: boolean }>;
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
const setup = (page: Page, f: string) =>
  page.evaluate((src) => {
    const c = window.__ilv.campaign();
    new Function("c", src)(c);
    window.__ilv.app.forceSync();
  }, f);
const row = (what: string, how: string, ok: boolean) => rows.push(`| ${what} | ${how} | **${ok ? "確かめた" : "食い違い"}** |`);
const PASS_WORDS = /峠の前|峠を越える前|峠を越えるまで|峠の向こうまで|峠は越えられない|石ころの下|白蛇の話/;

for (const mobile of [false, true]) {
  const tag = mobile ? "mobile" : "desk";
  const who = mobile ? "スマホ縦（指）" : "デスクトップ（マウス）";
  const { page, ctx, press } = await open(mobile);
  const next = async () => {
    if (mobile) await page.touchscreen.tap(200, 330);
    else await page.mouse.click(700, 300);
    await page.waitForTimeout(140);
  };
  const toChoice = async () => {
    for (let i = 0; i < 80 && !(await page.locator(".choices-box.open").count()); i++) await next();
    await page.waitForTimeout(400);
  };
  const closeRank = async () => {
    while (await page.locator(".rank-opt").count()) {
      await press(page.locator(".rank-opt").first());
      await page.waitForTimeout(400);
    }
  };
  const tideSpeed = async () => {
    await closeRank();
    await press(page.locator(".tabs-v button", { hasText: "積荷" }));
    await page.waitForTimeout(400);
    const t = await page.locator(".hold .note").innerText();
    return Number(/1日に([\d.]+)進む/.exec(t)?.[1]);
  };

  await until(page, 4, 3, "hub");
  await setup(page, `c.flags.knows_pressure = true; c.pendingRank = [];`);
  await page.waitForTimeout(500);
  const slow = await tideSpeed();
  await setup(page, `c.node = "ashinn"; c.stage = { t: "scene", id: "ashinn", pc: 0 };`);
  await page.waitForTimeout(700);
  await toChoice();
  await press(page.locator(".choice", { hasText: "何も換えない" }));
  await page.waitForTimeout(400);
  await toChoice();
  const offer = (await page.locator(".choice", { hasText: "殻ごと迎える" }).innerText()).replace(/\s+/g, " ");
  await shoot(page, `iron-choice-${tag}`);
  await press(page.locator(".choice", { hasText: "殻ごと迎える" }));
  for (let i = 0; i < 40 && (await page.evaluate(() => window.__ilv.stage())) === "scene"; i++) await next();
  await setup(page, `c.stage = { t: "hub" }; c.pendingRank = [];`);
  await page.waitForTimeout(500);
  const fast = await tideSpeed();
  await shoot(page, `iron-hold-${tag}`);
  row(
    `灰の宿場で鉄背を迎えると潮が速まり、量が選択肢に出る（${who}）`,
    `選択肢「${offer}」を押した。積荷の頁の潮は1日に${slow}から${fast}へ`,
    fast > slow && offer.includes((fast - slow).toFixed(2)) && offer.includes("潮の速さ"),
  );

  await press(page.locator(".tabs-v button", { hasText: "乗り手" }));
  await page.waitForTimeout(400);
  const crew = (await page.locator(".crew").innerText()).replace(/\s+/g, " ");
  await shoot(page, `crew-${tag}`);
  row(`乗り手の頁に沈着の効き目が数で出る（${who}）`, /沈着：[^　。]*。?/.exec(crew)?.[0] ?? "無し", /沈着：.*−10/.test(crew));

  await until(page, 4, 3, "battle", "pass");
  await setup(page, `const b = c.stage.battle; b.tide.flood = b.turn + 1;`);
  await page.waitForTimeout(3500);
  await shoot(page, `flood-${tag}`);
  const tideLine = (await page.locator(".bt-tide").innerText()).replace(/\s+/g, " ");
  row(`白蛇が倒れた後の潮の流れ込みが戦場の上に出る（${who}）`, tideLine, tideLine.includes("なだれ込む"));

  const seen: string[] = [];
  const bad: string[] = [];
  await setup(
    page,
    `c.flags.escaped_pass = true; c.node = "pass"; c.tide = 0; c.day = 14; c.res.provisions = 15; c.res.people = 30; c.pendingRank = []; c.stage = { t: "hub" }; for (const k of Object.keys(c.flags)) if (k.startsWith("seen_ev_")) delete c.flags[k];`,
  );
  for (let n = 0; n < 14; n++) {
    await setup(page, `c.tide = 0; c.res.provisions = 15; c.pendingRank = [];`);
    await page.waitForTimeout(250);
    await press(page.locator(".hub-foot button", { hasText: "一日休む" }));
    await page.waitForTimeout(300);
    for (let i = 0; i < 90; i++) {
      const st = await page.evaluate(() => window.__ilv.campaign().stage);
      if (st.t !== "scene") break;
      const id = String((st as unknown as { id: string }).id);
      if (!seen.includes(id)) seen.push(id);
      const text = await page.locator("body").innerText();
      if (PASS_WORDS.test(text)) bad.push(`${id}: ${PASS_WORDS.exec(text)![0]}`);
      const ch = page.locator(".choices-box.open .choice:not(:disabled)");
      if (await ch.count()) await press(ch.last());
      else await next();
    }
  }
  row(
    `峠を越えた後の夜に、峠の前の話が出ない（${who}）`,
    `峠を越えた状態で14夜休み、起きた出来事は${seen.join("、")}。峠の前の言葉: ${bad.join("、") || "無し"}`,
    seen.length > 3 && !bad.length && !seen.some((x) => ["ev_cold", "ev_leavers", "ev_ration"].includes(x)),
  );

  await until(page, 4, 3, "deploy", "marsh");
  if ((await page.evaluate(() => window.__ilv.stage())) !== "deploy") await until(page, 2, 3, "deploy");
  await page.waitForTimeout(500);
  await shoot(page, `deploy-${tag}`);
  const legend = await page.locator(".legend-line").innerText();
  row(`出撃前の地図の向きが戦場の盤と同じ（${who}）`, legend.replace(/\s+/g, " "), legend.includes(mobile ? "上の白" : "右の白"));
  await press(page.locator(".deploy-go button"));
  await page.waitForTimeout(3800);
  await shoot(page, `cargo-${tag}`);
  await ctx.close();
}

writeFileSync(
  doc,
  `# 9回目の直しの画面確認

\`node e2e/fixes9.ts\` がブラウザで状況を作り、画面の部品を実際に押して確かめた結果。場面の始まり、峠を越えた状態、白蛇が倒れた後の潮だけは、画面の外から状態を書き換えて作っている。通しでの確認は[ブラウザ試験](browser.md)にある。

| 確かめたこと | やり方 | 結果 |
|---|---|---|
${rows.join("\n")}

コンソールのエラーと警告: ${errors.length}件
`,
);
console.log(rows.join("\n"), errors);
await browser.close();
if (errors.length || rows.some((r) => r.includes("食い違い"))) process.exit(1);
