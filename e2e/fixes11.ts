import { PARTS } from "../src/data/parts.ts";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

const url = process.argv[2] ?? "http://localhost:4173/";
const out = process.argv[3] ?? "out/fixes11";
const doc = process.argv[4] ?? "docs/evidence/fixes11.md";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors: string[] = [];

type Unit = {
  id: string;
  side: string;
  ai?: string;
  state: string;
  foot?: boolean;
  frameId?: string;
  x: number;
  y: number;
  ap: number;
  cargo: unknown[];
  parts: Record<string, { def: string; hp: number }>;
};
type Field = { w: number; turn: number; phase: string; units: Unit[]; terrain: string[]; tide: { front: number[] }; pickups: unknown[] };
type Camp = { stage: { t: string; battle?: Field }; flags: Record<string, unknown>; cycle: number; frames: unknown[]; node: string };
type Ilv = {
  campaign(): Camp;
  stage(): string;
  tile(x: number, y: number): { x: number; y: number };
  playUntil(p: number, s: number, st: string, m?: string): string;
  continueUntil(p: number, s: number, st: string, m?: string): string;
  app: { forceSync(): void; toTitle(): void };
};
declare const window: { __ilv: Ilv };
type Page = import("playwright").Page;

const full = Object.fromEntries(Object.entries(PARTS).map(([k, p]) => [k, p.hp]));
const done: string[][] = [[], []];

async function check(mobile: boolean) {
  const rows = done[mobile ? 1 : 0]!;
  const tag = mobile ? "mobile" : "desk";
  const who = mobile ? "スマホ縦（指）" : "デスクトップ（マウス）";
  const row = (what: string, how: string, ok: boolean) => rows.push(`| ${what}（${who}） | ${how} | **${ok ? "確かめた" : "食い違い"}** |`);
  const open = async () => {
    const ctx = await browser.newContext(
      mobile ? { ...devices["iPhone 15"] } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
    );
    const page = await ctx.newPage();
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`);
    });
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    await page.goto(url);
    await page.waitForTimeout(1500);
    return { page, ctx };
  };
  const press = (l: import("playwright").Locator) => (mobile ? l.tap() : l.click());
  const shoot = async (page: Page, name: string) => {
    await page.waitForFunction(() => !document.querySelector(".bt-banner.on"), null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/${name}-${tag}.png` });
  };
  const until = (page: Page, p: number, s: number, st: string, m?: string) =>
    page.evaluate(([a, b, c, d]) => window.__ilv.playUntil(a, b, c, d), [p, s, st, m] as const);
  const setup = async (page: Page, src: string) => {
    await page.evaluate((f) => {
      const c = window.__ilv.campaign();
      new Function("c", "b", f)(c, c.stage.battle);
      window.__ilv.app.forceSync();
    }, src);
    await page.waitForTimeout(600);
  };
  const tile = async (page: Page, x: number, y: number) => {
    const p = await page.evaluate(([a, b]) => window.__ilv.tile(a, b), [x, y] as const);
    await (mobile ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y));
    await page.waitForTimeout(700);
  };
  const field = (page: Page) => page.evaluate(() => window.__ilv.campaign().stage.battle!);
  const body = async (page: Page) => (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const read = async (page: Page) => {
    if (mobile) {
      const t = page.locator(".legend-toggle:visible");
      if (await t.count()) await press(t.first());
      await page.waitForTimeout(300);
    }
    return body(page);
  };
  const endTurn = async (page: Page) => {
    const n = (await field(page)).turn;
    await press(page.locator("button:visible", { hasText: "番を終える" }).first());
    await page.waitForTimeout(400);
    const sure = page.locator(".bt-dialog button:visible", { hasText: /番を終える|それでも終える/ });
    if (await sure.count()) await press(sure.last());
    await page.waitForFunction(
      (t) => {
        const b = window.__ilv.campaign().stage.battle;
        return !b || (b.turn > t && b.phase === "ally");
      },
      n,
      { timeout: 40000 },
    );
    await page.waitForTimeout(700);
  };
  const clear = `for (const u of b.units) if (u.side === "enemy" && u.ai !== "boss") u.state = "out"; b.incoming = [];`;

  {
    const { page, ctx } = await open();
    await until(page, 0, 1, "battle", "outpost");
    await page.waitForTimeout(3200);
    for (const ground of ["rubble", "water"]) {
      await setup(
        page,
        `${clear} const u = b.units.find((x) => x.side === "ally"); for (const o of b.units) if (o !== u && o.side === "ally") { o.x = 0; o.y = 0; }
         Object.assign(u, { x: 5, y: 4, ap: 2, moved: false }); u.parts.legs.hp = 0; b.pickups = [];
         for (const [x, y] of [[5, 4], [4, 4], [3, 4]]) { b.terrain[y * b.w + x] = "plain"; b.height[y * b.w + x] = 0; }
         b.terrain[4 * b.w + 4] = "${ground}"; b.rev = (b.rev ?? 0) + 1;`,
      );
      await tile(page, 5, 4);
      await tile(page, 4, 4);
      if (mobile) await tile(page, 4, 4);
      await page.waitForTimeout(900);
      const u = (await field(page)).units.find((x) => x.side === "ally")!;
      if (ground === "rubble") await shoot(page, "broken-legs");
      row(
        `脚の壊れた殻が、隣の${ground === "rubble" ? "瓦礫" : "浅瀬"}へ1升進める`,
        `脚を0にした殻を選び、隣の升を押した。位置は（5,4）から（${u.x},${u.y}）`,
        u.x === 4 && u.y === 4,
      );
    }

    await setup(
      page,
      `${clear} const u = b.units.find((x) => x.side === "ally"); u.parts.legs.hp = 8; u.x = 1; u.ap = 2;
       u.cargo = [{ kind: "supply", what: "scrap", amount: 18 }];`,
    );
    const seen = (await read(page)).includes("荷の匂い 重さ6");
    await shoot(page, "lure");
    await endTurn(page);
    await endTurn(page);
    await endTurn(page);
    const beasts = (await field(page)).units.filter((x) => x.frameId === "beast_lured").length;
    row(
      "荷の匂いに白化獣が寄る",
      `重さ6の荷を積み、番を3つ終えた。上の帯の知らせは${seen ? "出た" : "出ない"}、寄ってきた白化獣は${beasts}体`,
      seen && beasts >= 1,
    );
    await ctx.close();
  }

  {
    const { page, ctx } = await open();
    for (let s = 1; s < 40; s++) if ((await until(page, 5, s, "battle", "pass")) === "battle") break;
    await page.waitForTimeout(4200);
    const lines: string[] = [];
    const want = [
      ["潮から離れた升", "const x = 9;", "この升に投げ出される"],
      [
        "次に潮に呑まれる升",
        "const x = Math.ceil(b.tide.front[4]) - 1; b.tide.delay = 0; b.tide.acc = 0; b.tide.rate = 1;",
        "潮の外の升へ投げ出される",
      ],
      [
        "まわりごと潮に沈む升",
        "b.tide.delay = 0; b.tide.rate = 6; const x = Math.ceil(b.tide.front[4]) - 1;",
        "エダはまわりの潮に呑まれて助けられない",
      ],
    ] as const;
    let ok = true;
    for (const [name, where, say] of want) {
      await setup(
        page,
        `${clear} ${where} const boss = b.units.find((u) => u.ai === "boss"); const u = b.units.find((q) => q.side === "ally" && !q.foot);
         for (const o of b.units) if (o !== u && o !== boss) { if (o.side === "ally") { o.x = 2; o.y = 8; } }
         for (let i = x - 4; i <= x; i++) { b.terrain[4 * b.w + i] = "plain"; b.height[4 * b.w + i] = 0; }
         b.pickups = []; boss.state = "active"; boss.frenzy = true; boss.x = x; boss.y = 4; b.rev = (b.rev ?? 0) + 1;
         Object.assign(u, { state: "active", x: x - 3, y: 4, ap: 2, moved: false }); u.parts.armR = { def: "arm_rifle", hp: 4 };`,
      );
      const b = await field(page);
      const boss = b.units.find((u) => u.ai === "boss")!;
      const u = b.units.find((q) => q.side === "ally" && !q.foot)!;
      await tile(page, u.x, u.y);
      await tile(page, boss.x, boss.y);
      const panel = page.locator(".sheet.target");
      const text = (await panel.count()) ? (await panel.first().innerText()).replace(/\s+/g, " ") : "";
      const got = text.includes(say);
      ok &&= got;
      lines.push(`${name}では「${got ? say : "出ない"}」`);
      if (say.startsWith("エダは")) await shoot(page, "eda-lost");
      if (say.startsWith("この升")) await shoot(page, "eda-safe");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
    }
    row("白蛇の胴を狙う板が、倒した後のエダの行き先を言う", lines.join("。"), ok);
    await ctx.close();
  }

  {
    const { page, ctx } = await open();
    for (let s = 1; s < 40; s++) if ((await until(page, 5, s, "hub")) && (await page.evaluate(() => window.__ilv.stage())) === "hub") break;
    await setup(
      page,
      `c.node = "eve"; c.tide = 4; c.day = 12; c.flags.pass_scouted = true; for (const p of Object.values(c.pilots)) p.injury = 0;
       for (const id of Object.keys(c.pilots)) if (!c.frames.some((f) => f.pilot === id)) delete c.pilots[id];
       const full = ${JSON.stringify(full)}; for (const p of c.parts) p.hp = full[p.def]; c.stage = { t: "scene", id: "eve", pc: 3 };`,
    );
    await page.waitForTimeout(700);
    const options = page.locator("button:visible, li:visible").filter({ hasText: "囮の灯" });
    const text = await body(page);
    const off = (text.match(/選べない/g) ?? []).length;
    await shoot(page, "eve");
    await press(options.last());
    await page.waitForTimeout(600);
    await page.evaluate(() => window.__ilv.continueUntil(5, 1, "deploy", "pass"));
    await page.waitForTimeout(900);
    const later = /後から来るもの[：:](第\d+番に潮守)/.exec(await body(page))?.[1] ?? "";
    await shoot(page, "decoy");
    row(
      "峠の前夜に、いつでも選べる備えがある",
      `道を知り、傷も負傷も余る乗り手も無い夜に「囮の灯」を選んだ（ほかの備えは${off}つが選べない）。道を知っているので潮守は1体減り、出撃前の画面は、灯が無ければ第6番に来るもう1体を「${later}」とした`,
      later === "第9番に潮守",
    );
    await ctx.close();
  }

  {
    const { page, ctx } = await open();
    for (let s = 1; s < 40; s++) {
      await until(page, 5, s, "demoEnd");
      if ((await page.evaluate(() => window.__ilv.stage())) === "demoEnd") break;
    }
    await page.waitForTimeout(900);
    const labels: string[] = [];
    for (const name of ["二周目を始める", "三周目を始める", "四周目を始める"]) {
      const b = page.locator("button:visible", { hasText: "周目を始める" }).first();
      labels.push((await b.innerText()).trim());
      if (name !== "二周目を始める") await shoot(page, name === "三周目を始める" ? "cycle3" : "cycle4");
      await press(b);
      await page.waitForTimeout(900);
      const cycle = await page.evaluate(() => window.__ilv.campaign().cycle);
      labels.push(String(cycle));
      if (name === "四周目を始める") break;
      await setup(page, `c.flags.escaped_pass = true; c.node = "forest"; c.stage = { t: "demoEnd" };`);
      await page.waitForTimeout(700);
    }
    await page.evaluate(() => window.__ilv.app.toTitle());
    await page.waitForTimeout(1200);
    const title = await body(page);
    row(
      "終えた周の次の数でボタンが呼ばれる",
      `終幕のボタンと、押した後の周の数は「${labels.join("」「")}」。表題には「${/.周目を始める/.exec(title)?.[0]}」`,
      labels.join() === "二周目を始める,2,三周目を始める,3,四周目を始める,4" && title.includes("四周目を始める"),
    );
    await ctx.close();
  }

  {
    const { page, ctx } = await open();
    for (let s = 1; s < 40; s++) if ((await until(page, 5, s, "battle", "pass")) === "battle") break;
    await page.evaluate(() => window.__ilv.continueUntil(5, 1, "hub"));
    await setup(page, `for (const f of c.frames) f.slots = {}; c.parts = [];`);
    const past = await body(page);
    await shoot(page, "after-pass");
    await setup(page, `delete c.flags.escaped_pass; delete c.flags.pass_failed;`);
    const before = await body(page);
    row(
      "峠を越えた後の甲板は、殻を組む案内を出さない",
      `殻も部位も無い甲板で、峠の後は「母脚の梁で殻を組む」が${past.includes("母脚の梁で殻を組む") ? "出た" : "出ない"}。同じ甲板を峠の前にすると${before.includes("母脚の梁で殻を組む") ? "出る" : "出ない"}`,
      !past.includes("母脚の梁で殻を組む") && before.includes("母脚の梁で殻を組む"),
    );
    await ctx.close();
  }
}

await Promise.all([check(false), check(true)]);
const rows = done.flat();
writeFileSync(
  doc,
  `# 11回目の直しの画面確認

\`node e2e/fixes11.ts\` がブラウザで状況を作り、画面の部品と盤の升を実際に押して確かめた結果。戦場と甲板には自動方針で着き、殻の位置、地面、荷、潮の速さ、周の終わりは画面の外から書き換えている。

| 確かめたこと | やり方 | 結果 |
|---|---|---|
${rows.join("\n")}

コンソールのエラーと警告: ${errors.length}件

## 画面

![白蛇を狙う板。この升で倒すと助けられないと出る](../images/f11-eda.webp)

![峠の前夜の備え](../images/f11-eve.webp)

![荷の匂いの知らせ](../images/f11-lure.webp)
`,
);
console.log(rows.join("\n"), errors);
await browser.close();
