import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

const url = process.argv[2] ?? "http://localhost:4173/";
const doc = process.argv[3] ?? "docs/evidence/audio-check.md";
type Status = { state: string; mood: string; playing: string | null; layers: number; sprite: boolean; shift: number; position: number };
type Sound = {
  ctx: AudioContext | null;
  master: GainNode;
  status(): Status;
  setMood(m: string): void;
  setIntensity(v: number): void;
  play(s: string): void;
};
declare const window: { __ilv: { audio: Sound }; __tap?: { an: AnalyserNode; buf: Float32Array } };
type Page = import("playwright").Page;

const browser = await chromium.launch({ args: ["--autoplay-policy=user-gesture-required"] });
const errors: string[] = [];
const rows: string[] = [];
let failed = 0;
const row = (who: string, what: string, how: string, ok: boolean) => {
  if (!ok) failed++;
  rows.push(`| ${who} | ${what} | ${how} | **${ok ? "確かめた" : "食い違い"}** |`);
  console.log(ok ? "✓" : "✗", who, what, how);
};
const status = (page: Page) => page.evaluate(() => window.__ilv.audio.status());
const level = (page: Page, ms = 1500) =>
  page.evaluate(async (span) => {
    const a = window.__ilv.audio;
    if (!window.__tap) {
      const an = a.ctx!.createAnalyser();
      an.fftSize = 8192;
      a.master.connect(an);
      window.__tap = { an, buf: new Float32Array(8192) };
    }
    const { an, buf } = window.__tap;
    await new Promise((r) => setTimeout(r, 60));
    an.getFloatTimeDomainData(buf as Float32Array<ArrayBuffer>);
    await new Promise((r) => setTimeout(r, 200));
    let sum = 0;
    let n = 0;
    let peak = 0;
    const end = performance.now() + span;
    while (performance.now() < end) {
      an.getFloatTimeDomainData(buf as Float32Array<ArrayBuffer>);
      for (const v of buf) {
        sum += v * v;
        peak = Math.max(peak, Math.abs(v));
      }
      n += buf.length;
      await new Promise((r) => setTimeout(r, 150));
    }
    const db = (x: number) => (x > 0 ? Math.round(200 * Math.log10(x)) / 10 : -Infinity);
    return { rms: db(Math.sqrt(sum / n)), peak: db(peak) };
  }, ms);
const waitPlaying = (page: Page, mood: string) =>
  page.waitForFunction((m) => window.__ilv.audio.status().playing === m && window.__ilv.audio.status().sprite, mood, { timeout: 60_000 });

for (const mobile of [false, true]) {
  const who = mobile ? "スマホ縦（iPhone 15 の真似、指）" : "デスクトップ（マウス）";
  const ctx = mobile
    ? await browser.newContext({ ...devices["iPhone 15"] })
    : await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`error: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  const sizes = new Map<string, number>();
  let other = 0;
  page.on("requestfinished", (r) => {
    void r.sizes().then(
      (s) => {
        const name = new URL(r.url()).pathname.split("/").pop()!;
        const key = name.replace(/-[\w-]{8}\.mp3$/, "");
        if (name.endsWith(".mp3")) sizes.set(key, Math.max(sizes.get(key) ?? 0, s.responseBodySize));
        else other += s.responseBodySize;
      },
      () => {},
    );
  });
  const cdp = await ctx.newCDPSession(page);
  if (mobile) {
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 85,
      downloadThroughput: (9_000_000 / 8) | 0,
      uploadThroughput: 375_000,
    });
  }
  const press = (l: import("playwright").Locator) => (mobile ? l.tap() : l.click());
  const t0 = Date.now();
  await page.goto(url);
  const item = page.locator(".title-item", { hasText: "設定" });
  await item.waitFor();
  const shown = Date.now() - t0;
  const before = await status(page);
  row(who, "触る前は鳴らない", `状態は ${before.state}、表題が出るまで ${shown} ms`, before.state === "locked");
  const t1 = Date.now();
  await press(item);
  await waitPlaying(page, "title");
  const wait = Date.now() - t1;
  const s = await status(page);
  row(
    who,
    "最初に触ると曲が始まる",
    `${mobile ? "4G 相当（9 Mbps、85 ms）で" : ""}触ってから ${wait} ms、状態は ${s.state}`,
    s.state === "running",
  );
  await page.waitForTimeout(2500);
  const normal = await level(page);
  row(who, "曲が実際に波形として出る", `実効 ${normal.rms} dB、ピーク ${normal.peak} dBFS`, normal.rms > -60 && normal.peak < 0);
  const slider = (name: string) =>
    page.locator(".settings label, .settings .range, .settings .row").filter({ hasText: name }).locator("input[type=range]").first();
  const set = async (name: string, v: string) => {
    await slider(name).fill(v);
    await page.waitForTimeout(500);
  };
  const max = await slider("曲").getAttribute("max");
  await set("曲", "0");
  const mute = await level(page);
  row(who, "設定の［曲］を0にすると曲が消える", mute.rms === -Infinity ? "無音" : `実効 ${mute.rms} dB`, mute.rms < -80);
  await page.evaluate(() => window.__ilv.audio.play("cannon"));
  const boom = await level(page, 700);
  row(who, "曲を消しても効果音は鳴る", `砲の実効 ${boom.rms} dB、ピーク ${boom.peak} dBFS`, boom.peak > -30);
  await page.waitForTimeout(2000);
  await set("効果音", "0");
  await page.evaluate(() => window.__ilv.audio.play("cannon"));
  const quiet = await level(page, 700);
  row(who, "設定の［効果音］を0にすると効果音が消える", quiet.rms === -Infinity ? "無音" : `実効 ${quiet.rms} dB`, quiet.rms < -80);
  await set("曲", max!);
  await set("効果音", max!);
  const loud: string[] = [];
  let ok = true;
  for (const m of ["scene", "hub", "route", "battle", "tension", "boss", "end", "over"]) {
    await page.evaluate((mood) => {
      window.__ilv.audio.setIntensity(1);
      window.__ilv.audio.setMood(mood);
    }, m);
    await waitPlaying(page, m);
    await page.waitForTimeout(1500);
    const l = await level(page, 1500);
    ok &&= l.rms > -60 && l.peak < 0;
    loud.push(`${m} ${l.rms}/${l.peak}`);
  }
  row(who, "残り8曲もすべて鳴り、音量を最大にしても歪まない", `実効/ピーク（dB）: ${loud.join("、")}`, ok);
  await page.evaluate(() => {
    window.__ilv.audio.setMood("battle");
    window.__ilv.audio.setIntensity(1);
  });
  await waitPlaying(page, "battle");
  await page.waitForTimeout(18000);
  const full = await level(page, 2500);
  await page.evaluate(() => window.__ilv.audio.setIntensity(0));
  await page.waitForTimeout(4000);
  const thin = await level(page, 2500);
  const two = await status(page);
  row(
    who,
    "戦闘の曲は敵が減ると薄くなる",
    `${two.layers}層、実効 ${full.rms} → ${thin.rms} dB`,
    two.layers === 2 && thin.rms < full.rms - 2,
  );
  await page.waitForTimeout(500);
  const music = [...sizes].filter(([k]) => k !== "sfx");
  row(
    who,
    "転送量",
    `音以外 ${(other / 1e6).toFixed(1)} MB、効果音 ${((sizes.get("sfx") ?? 0) / 1e6).toFixed(2)} MB、曲は場面に入るときに ${music.map(([k, v]) => `${k} ${(v / 1e6).toFixed(1)}`).join("、")} MB`,
    sizes.size >= 12,
  );
  await ctx.close();
}
await browser.close();
row("両方", "コンソールのエラー", `${errors.length} 件`, errors.length === 0);
mkdirSync(doc.replace(/\/[^/]+$/, ""), { recursive: true });
writeFileSync(
  doc,
  `# 曲と効果音の確認\n\n\`node e2e/audio.ts ${url}\` が書き出した。音の波形は Web Audio の出口で測った。\n\n| 端末 | 項目 | 結果 | 判定 |\n| --- | --- | --- | --- |\n${rows.join("\n")}\n\n音そのものは人の耳で聴いていない。スマートフォンは Chromium に iPhone 15 を真似させたもので、実機の Safari では確かめていない。\n`,
);
console.log(errors.slice(0, 5));
process.exit(failed ? 1 : 0);
