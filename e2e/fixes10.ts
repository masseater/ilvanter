import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

const url = process.argv[2] ?? "http://localhost:4173/";
const out = process.argv[3] ?? "out/fixes10";
const doc = process.argv[4] ?? "docs/evidence/fixes10.md";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors: string[] = [];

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
const done: string[][] = [[], []];
const rowFor = (rows: string[]) => (what: string, how: string, ok: boolean) =>
  rows.push(`| ${what} | ${how} | **${ok ? "確かめた" : "食い違い"}** |`);

async function check(mobile: boolean) {
  const row = rowFor(done[mobile ? 1 : 0]!);
  const tag = mobile ? "mobile" : "desk";
  const who = mobile ? "スマホ縦（指）" : "デスクトップ（マウス）";
  const { page, ctx, press } = await open(mobile);
  const text = async (sel: string) => (await page.locator(sel).first().innerText()).replace(/\s+/g, " ");

  for (const [mission, flag, turns] of [
    ["weir", "weir_shut", 2],
    ["tunnel", "tunnel_sealed", -1],
    ["marsh", "marsh_reeds", -1],
  ] as const) {
    let seed = 0;
    for (; seed < 30; seed++) {
      const got = await until(page, 1 + (seed % 3), seed, "deploy", mission);
      if (got === "deploy") break;
    }
    const saved = await page.evaluate(() => JSON.stringify(window.__ilv.campaign()));
    const play = async (on: boolean) => {
      await setup(page, `const o = JSON.parse(${JSON.stringify(saved)}); Object.assign(c, o); c.flags.${flag} = ${on};`);
      await page.waitForTimeout(300);
      const note = /潮の動き出しは[^。]*。?/.exec(await text(".brief"))?.[0] ?? "";
      if (on) await shoot(page, `${mission}-${tag}`);
      await press(page.locator(".deploy-go button").first());
      await page.waitForFunction(() => window.__ilv.stage() === "battle");
      await page.waitForTimeout(2600);
      let turn = 99;
      for (let t = 1; t < 9; t++) {
        const before = (await page.evaluate(
          () => (window.__ilv.campaign().stage as { battle: { tide: { front: number[] } } }).battle.tide.front,
        )) as number[];
        await setup(
          page,
          `for (const u of c.stage.battle.units) if (u.side === "ally" && u.state === "active") { u.x = 0; u.ap = 0; for (const p of Object.values(u.parts)) p.hp += 30; }`,
        );
        await page.waitForTimeout(200);
        await press(page.locator("button:visible", { hasText: "番を終える" }).first());
        await page.waitForFunction(
          (n) => {
            const b = (window.__ilv.campaign().stage as unknown as { battle?: { turn: number; phase: string } }).battle;
            return !b || (b.turn > n && b.phase === "ally");
          },
          t,
          { timeout: 40000 },
        );
        await page.waitForTimeout(500);
        const after = (await page.evaluate(
          () => (window.__ilv.campaign().stage as { battle: { tide: { front: number[] } } }).battle.tide.front,
        )) as number[];
        if (after.some((f, y) => f < before[y]!)) {
          turn = t;
          break;
        }
      }
      return { note, turn };
    };
    const off = await play(false);
    const on = await play(true);
    const said = Number(/第(\d+)番の終わり/.exec(on.note)?.[1]);
    row(
      `${{ weir: "白瀬の堰で水門を閉じる", tunnel: "隧道の東口を崩す", marsh: "沼の葦原を回る" }[mission]}と、潮の動き出しが${Math.abs(turns)}番${turns > 0 ? "遅れる" : "早まる"}（${who}）`,
      `出撃前の画面「${on.note}」。番を終え続けると、選ばないときは第${off.turn}番、選んだときは第${on.turn}番の終わりに潮が動いた`,
      on.turn - off.turn === turns && said === on.turn,
    );
  }

  const later = async () => {
    await press(page.locator(".rank-later"));
    await page.waitForTimeout(400);
  };
  const pickAll = async () => {
    const got: string[] = [];
    await press(page.locator(".tabs-v button", { hasText: "乗り手" }));
    await page.waitForTimeout(400);
    for (let i = 0; i < 4 && (await page.locator("button:visible", { hasText: "技を選ぶ" }).count()); i++) {
      await press(page.locator("button:visible", { hasText: "技を選ぶ" }).first());
      await page.waitForTimeout(400);
      if (!i) await shoot(page, `rank-${tag}`);
      for (; await page.locator(".rank-opt").count();) {
        got.push((await page.locator(".rank-opt").first().innerText()).split("\n")[0]!);
        await press(page.locator(".rank-opt").first());
        await page.waitForTimeout(400);
      }
    }
    return got;
  };
  await until(page, 4, 3, "hub");
  const only = `for (const p of Object.values(c.pilots)) if (p.id !== "haru") { p.rank = 1; p.xp = 0; p.traits = p.traits.slice(0, 1); }`;
  await setup(page, `${only} Object.assign(c.pilots.haru, { rank: 2, xp: 5, traits: ["scavenger"] });`);
  await page.waitForTimeout(500);
  if (await page.locator(".rank-later").count()) await later();
  await setup(page, `Object.assign(c.pilots.haru, { rank: 3, xp: 12 });`);
  await page.waitForTimeout(500);
  if (await page.locator(".rank-later").count()) await later();
  const picked = await pickAll();
  row(
    `昇格を続けて後回しにしても、技を二つとも選べる（${who}）`,
    `位2と位3で［後で選ぶ］を押し、乗り手の頁で「${picked.join("」「")}」を選んだ`,
    picked.length === 2,
  );

  await setup(page, `Object.assign(c.pilots.haru, { rank: 3, xp: 12, traits: ["scavenger", "swift"] }); c.pendingRank = [];`);
  await page.waitForTimeout(600);
  if (await page.locator(".rank-later").count()) await later();
  await press(page.locator(".tabs-v button", { hasText: "乗り手" }));
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForTimeout(1500);
  await press(page.locator("button:visible", { hasText: "続きから" }).first());
  await page.waitForTimeout(1200);
  if ((await page.evaluate(() => window.__ilv.stage())) === "title") {
    await press(page.locator(".slot button, .save-row button, button:visible", { hasText: /自動|再開|読み込む/ }).first());
    await page.waitForTimeout(1200);
  }
  const back = await page.evaluate(() => window.__ilv.campaign()?.pilots.haru!.traits.length);
  if (await page.locator(".rank-later").count()) await later();
  const again = await pickAll();
  row(
    `技を失った記録を読み直すと、失った技を選べる（${who}）`,
    `位3で技が${back}つの記録を［続きから］で開き、「${again.join("」「")}」を選んだ`,
    back === 2 && again.length === 1,
  );

  for (let s = 0; s < 40; s++) if ((await until(page, 1 + (s % 3), s, "deploy", "tower")) === "deploy") break;
  await page.waitForTimeout(500);
  const goal = await text(".objective");
  await shoot(page, `tower-${tag}`);
  row(`見張り塔の目的が、画面の向きに頼らず場所を言う（${who}）`, goal, goal.includes("朱の破線") && !/北の端|上の/.test(goal));

  let end = "";
  for (let s = 1; s < 60 && !end; s++) {
    await until(page, 2 + (s % 2), s, "demoEnd");
    const c = await page.evaluate(() => window.__ilv.campaign());
    if (c.stage.t === "demoEnd" && !c.flags.pass_failed && !c.flags.horn_broken) end = `種${s}`;
  }
  await page.waitForTimeout(900);
  await press(page.getByText("二周目を始める"));
  await page.waitForTimeout(1200);
  await page.evaluate(() =>
    (window.__ilv as unknown as { continueUntil(p: number, s: number, t: string): string }).continueUntil(2, 1, "route"),
  );
  await page.waitForTimeout(700);
  await shoot(page, `route2-${tag}`);
  await setup(page, `c.back = JSON.stringify(c.stage); c.stage = { t: "scene", id: "ev_serpent", pc: 3 };`);
  await page.waitForTimeout(900);
  const told = await page.locator("body").innerText();
  const shots = /重砲なら(.)発/.exec(told.replace(/\s+/g, ""))?.[1];
  await shoot(page, `serpent-${tag}`);
  await setup(page, `c.stage = JSON.parse(c.back); delete c.back;`);
  await page.evaluate(() =>
    (window.__ilv as unknown as { continueUntil(p: number, s: number, t: string, m: string): string }).continueUntil(
      2,
      1,
      "battle",
      "pass",
    ),
  );
  await page.waitForTimeout(1500);
  const gate = await page.evaluate(() => {
    const st = window.__ilv.campaign().stage as { battle?: { gate?: number[]; pillarHp: number[] } };
    return st.battle?.gate ? st.battle.pillarHp[st.battle.gate[0]!]! : -1;
  });
  await shoot(page, `gate2-${tag}`);
  row(
    `2周目に進み、ジンの話の発数で門が崩れる（${who}）`,
    `1周目（${end}）を門の側で越え、［二周目を始める］を押した。話は「重砲なら${shots}発」、峠の門の耐久は${gate}、重砲の威力は7`,
    shots === "二" && gate === 10,
  );
  await ctx.close();
}
await Promise.all([check(false), check(true)]);
const rows = done.flat();

writeFileSync(
  doc,
  `# 10回目の直しの画面確認

\`node e2e/fixes10.ts\` がブラウザで状況を作り、画面の部品を実際に押して確かめた結果。戦場には自動方針で着き、潮の動き出しは［番を終える］を押し続けて読んだ。殻が潮から逃れるよう左端へ置くこと、位と技の書き換え、白蛇の話を始めることだけは、画面の外から状態を書き換えている。

| 確かめたこと | やり方 | 結果 |
|---|---|---|
${rows.join("\n")}

コンソールのエラーと警告: ${errors.length}件

## 画面

![水門を閉じた堰の出撃前。寄せる潮と、遅れる番を分けて書く](../images/f10-weir-mobile.webp)

![技を失った記録でも、位2の候補から選べる](../images/f10-rank-mobile.webp)

![スマホの見張り塔。目的の文は朱の破線で場所を言う](../images/f10-tower-mobile.webp)

![2周目の行路。地名が印にも他の地名にも重ならない](../images/f10-route.webp)

![門が厚くなった2周目の、ジンの話](../images/f10-serpent.webp)

## 釣り合い

前の版（658e4d2）と同じ種で、方針ごとに200回ずつ通した。勝ちの差は−2〜＋2点で、必勝の方針は無い。

| 難しさ | 版 | 突撃 | 解体 | 慎重 | 強欲 | 読み | 避け | 角狙い |
|---|---|---|---|---|---|---|---|---|
| 緩い | 前 | 81% | 91% | 77% | 50% | 79% | 95% | 57% |
| 緩い | 今 | 81% | 91% | 77% | 50% | 79% | 95% | 56% |
| 普通 | 前 | 67% | 78% | 61% | 40% | 72% | 86% | 50% |
| 普通 | 今 | 67% | 80% | 59% | 40% | 71% | 85% | 48% |
| 厳しい | 前 | 25% | 53% | 21% | 11% | 56% | 71% | 36% |
| 厳しい | 今 | 25% | 55% | 20% | 11% | 58% | 71% | 34% |
`,
);
console.log(rows.join("\n"), errors);
await browser.close();
if (errors.length || rows.some((r) => r.includes("食い違い"))) process.exit(1);
