import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

const url = process.argv[2] ?? "http://localhost:4173/";
const out = process.argv[3] ?? "out/fixes12";
const doc = process.argv[4] ?? "docs/evidence/fixes12.md";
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
  const toPass = async (page: Page, stage: string) => {
    for (let s = 1; s < 40; s++) if ((await until(page, 0, s, stage, "pass")) === stage) return;
  };
  const inView = async (page: Page, l: import("playwright").Locator) => {
    const box = await l.boundingBox();
    const size = page.viewportSize()!;
    return !!box && box.y >= 0 && box.y + box.height <= size.height;
  };

  {
    const { page, ctx } = await open();
    await until(page, 0, 1, "hub");
    await setup(page, `c.node = "eve"; c.day = 12; c.tide = 10.9; c.res.provisions = 0; c.stage = { t: "route" };`);
    if (mobile) {
      const p = await page.evaluate(() => (window.__ilv as unknown as { route(id: string): { x: number; y: number } }).route("pass"));
      await page.touchscreen.tap(p.x, p.y);
    } else await press(page.locator(".route-opts li").first());
    await page.waitForTimeout(500);
    const said = await body(page);
    await shoot(page, "route");
    row(
      "行路で、峠を角を折らずに抜けると終わる近さを知らせる",
      "潮を峠の手前へ寄せ、行路で塩の峠を選んだ",
      said.includes("白蛇の角を折らずに峠を抜けると、潮に追いつかれて渡りが終わる"),
    );
    await ctx.close();
  }

  {
    const { page, ctx } = await open();
    await toPass(page, "deploy");
    await setup(page, `c.tide = 12 - 0.35; c.flags.trailing_raiders = 7;`);
    const said = await body(page);
    const warn = page.locator(".brief .ends");
    await warn.scrollIntoViewIfNeeded();
    await shoot(page, "deploy");
    row(
      "出撃の前に、角を折らずに抜けると渡りが終わると知らせる",
      `峠の出撃画面で「${(await warn.innerText()).trim()}」`,
      said.includes("渡りが終わる"),
    );
    row(
      "手前で残した野盗の先回りを、出撃の前に知らせる",
      `野盗7人を残した渡りの出撃画面で「${/手前で残した野盗[^。]*。[^。]*。/.exec(said)?.[0] ?? "出ない"}」`,
      said.includes("1人が後ろの岩陰から出てくる") && /第3番に長銃|第3番に野盗/.test(said),
    );
    await press(page.locator("button:visible", { hasText: "出撃" }).last());
    await page.waitForTimeout(4200);
    await setup(
      page,
      `const u = b.units.find((q) => q.side === "ally" && !q.foot); for (const o of b.units) if (o !== u && o.side === "ally") o.state = "out";
       for (const i of b.gate) { b.terrain[i] = "rubble"; b.pillarHp[i] = 0; } b.rev = (b.rev ?? 0) + 1; b.pickups = [];
       Object.assign(u, { x: 0, y: 4, ap: 2, moved: false });`,
    );
    await tile(page, 0, 4);
    const bar = await page.evaluate(() => {
      const top = document.querySelector(".bt-top")!.getBoundingClientRect();
      return [...document.querySelectorAll(".bt-top > *")]
        .filter((e) => getComputedStyle(e).display !== "none")
        .every((e) => {
          const q = e.getBoundingClientRect();
          return q.top >= top.top - 1 && q.bottom <= top.bottom + 1 && q.right <= innerWidth;
        });
    });
    const top = await page
      .locator(".bt-tide .ends:visible")
      .innerText()
      .catch(() => "");
    await press(page.locator(".act:visible", { hasText: "離脱" }));
    await page.waitForTimeout(400);
    const ask = (await page.locator(".bt-dialog").innerText()).replace(/\s+/g, " ");
    await shoot(page, "leave");
    await press(page.locator(".bt-dialog button", { hasText: "残って戦う" }));
    await page.waitForTimeout(400);
    const stayed = (await field(page)).phase === "ally";
    row(
      "門を抜ける前に、渡りが終わると確かめる",
      `上の帯に「${top.trim()}」（帯から${bar ? "はみ出さない" : "はみ出す"}）。［離脱］を押すと「${ask.slice(0, 90)}…」。［残って戦う］で戦いは${stayed ? "続いた" : "終わった"}`,
      bar && top.includes("渡りが終わる") && ask.includes("白蛇の角を折れば間に合う") && stayed,
    );
    await press(page.locator(".act:visible", { hasText: "離脱" }));
    await page.waitForTimeout(400);
    await press(page.locator(".bt-dialog button", { hasText: "それでも帰る" }));
    await page.waitForTimeout(1800);
    const end = await page.locator(".bt-dialog h3").innerText();
    const next = await page.locator(".bt-dialog button").innerText();
    await press(page.locator(".bt-dialog button"));
    await page.waitForTimeout(700);
    const result = await body(page);
    const title = await page.locator(".result h1").innerText();
    await shoot(page, "result");
    row(
      "終わる戦いの結果を「帰還」と言わず、使えない甲板も案内しない",
      `戦場の板は「${end}」［${next}］、結果の題は「${title}」。梁で殻を組む案内は${result.includes("梁から殻を組める") ? "出た" : "出ない"}`,
      !end.includes("母脚へ戻った") && next !== "甲板へ" && title === "潮に追いつかれた" && !result.includes("梁から殻を組める"),
    );
    await ctx.close();
  }

  {
    const { page, ctx } = await open();
    await until(page, 0, 1, "hub");
    await setup(
      page,
      `c.node = "eve"; c.tide = 4; c.day = 11; c.flags.pass_scouted = true; if (!c.relics.includes("chart")) c.relics.push("chart"); c.stage = { t: "scene", id: "eve", pc: 3 };`,
    );
    const decoy = page.locator("button:visible, li:visible").filter({ hasText: "囮の灯" }).last();
    const off = (await decoy.innerText()).replace(/\s+/g, " ");
    await shoot(page, "eve");
    await press(page.locator("button:visible, li:visible").filter({ hasText: "早く休ませる" }).last());
    await page.waitForTimeout(600);
    const flag = await page.evaluate(() => window.__ilv.campaign().flags);
    await page.evaluate(() => window.__ilv.continueUntil(0, 1, "deploy", "pass"));
    await page.waitForTimeout(900);
    const said = await body(page);
    row(
      "囮の灯は、遅らせる潮守がいない夜には選べず、休みはいつでも選べて峠で効く",
      `道を知り見取り図もある夜の囮は「${off.slice(0, 80)}」。休ませると、出撃画面に「${/前夜によく休んだ[^。]*。[^。]*。/.exec(said)?.[0] ?? "出ない"}」`,
      off.includes("後から来る潮守がいない") && !flag.pass_decoy && flag.pass_rested === true && said.includes("峠では殻の歩みが＋1"),
    );
    await ctx.close();
  }

  {
    const { page, ctx } = await open();
    await toPass(page, "battle");
    await page.waitForTimeout(4200);
    const ready = `const boss = b.units.find((u) => u.ai === "boss"); const u = b.units.find((q) => q.side === "ally" && !q.foot);
       for (const o of b.units) if (o !== u && o.side === "ally") { o.x = 15; o.y = o.id.length % 3; }
       for (let i = 6; i <= 12; i++) { b.terrain[4 * b.w + i] = "plain"; b.height[4 * b.w + i] = 0; } b.rev = (b.rev ?? 0) + 1; b.pickups = [];
       Object.assign(boss, { x: 8, y: 4, raised: b.turn }); boss.parts.back.hp = 1;
       Object.assign(u, { x: 11, y: 4, ap: 2, moved: false }); u.parts.armR = { def: "arm_rifle", hp: 4 };
       if (!b.units.some((q) => q.ai === "keeper")) { const k = structuredClone(boss); Object.assign(k, { id: "kk", name: "潮守", ai: "keeper", frameId: "keeper", x: 13, y: 1 }); delete k.parts.back; b.units.push(k); }`;
    await setup(page, ready);
    await tile(page, 11, 4);
    await tile(page, 8, 4);
    const first = page.locator(".aim-rows li").first();
    const text = (await first.innerText()).replace(/\s+/g, " ");
    const seen = await inView(page, first);
    await shoot(page, "horn-row");
    row(
      "角を撃てる番は、角の行が先頭で、画面の中にある",
      `白蛇を押した板の先頭は「${text.slice(0, 70)}」。${seen ? "画面の中" : "画面の外"}`,
      text.includes("背") && seen,
    );
    for (let i = 0; i < 12; i++) {
      const boss = (await field(page)).units.find((u) => u.ai === "boss")!;
      if (boss.parts.back!.hp <= 0) break;
      if (!(await first.count())) {
        await setup(page, ready);
        await tile(page, 11, 4);
        await tile(page, 8, 4);
      }
      await press(first);
      await page.waitForTimeout(1500);
    }
    await page.waitForTimeout(1200);
    const b = await field(page);
    const gone = !b.units.some((u) => u.ai === "keeper" && u.state === "active");
    const log = (
      await page
        .locator(".bt-log")
        .innerText()
        .catch(() => "")
    ).replace(/\s+/g, " ");
    await shoot(page, "horn-broken");
    row(
      "角を折ると、門が崩れ、潮守が去り、白蛇がよろける",
      `先頭の行を押して角を折った。潮守は${gone ? "去った" : "残った"}。記録に「${/角を折られた白蛇[^。]*。[^。]*。/.exec(log)?.[0] ?? "出ない"}」`,
      gone && !b.terrain.includes("gate") && b.units.find((u) => u.ai === "boss")!.parts.back!.hp <= 0,
    );
    await ctx.close();
  }
}

await Promise.all([check(false), check(true)]);
const rows = done.flat();
writeFileSync(
  doc,
  `# 12回目の直しの画面確認

\`node e2e/fixes12.ts\` がブラウザで状況を作り、画面の部品と盤の升を実際に押して確かめた結果。峠には自動方針で着き、潮の近さ、殻と敵の位置、角の残りは画面の外から書き換えている。

| 確かめたこと | やり方 | 結果 |
|---|---|---|
${rows.join("\n")}

コンソールのエラーと警告: ${errors.length}件

## 画面

![帰る前の確認](../images/f12-leave.webp)

![スマホで角を狙う板](../images/f12-horn.webp)

![峠の前夜](../images/f12-eve.webp)
`,
);
console.log(rows.join("\n"), errors);
await browser.close();
if (errors.length || rows.some((r) => r.includes("食い違い"))) process.exitCode = 1;
