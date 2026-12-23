import { readFileSync, statSync } from "node:fs";
import { describe, expect, test } from "vite-plus/test";
import { hotLevel, markOffset, pickVariant } from "../src/audio/audio.ts";
import { MUSIC, SPRITE } from "../src/audio/tracks.ts";
import { MISSIONS } from "../src/data/missions.ts";

const file = (name: string) => new URL(`../src/audio/files/${name}.mp3`, import.meta.url);

describe("音", () => {
  test("どの曲もファイルがあり、1曲の転送量が3.5MBに収まる", () => {
    for (const [mood, t] of Object.entries(MUSIC)) {
      const size = t.files.reduce((n, f) => n + statSync(file(f)).size, 0);
      expect(size, mood).toBeGreaterThan(100_000);
      expect(size, mood).toBeLessThan(3_500_000);
      expect(t.length, mood).toBeGreaterThan(45);
    }
  });

  test("戦闘の曲は敵の数で厚みが変わる2層になっている", () => {
    expect(MUSIC.battle.files).toHaveLength(2);
    expect(MUSIC.boss.files).toHaveLength(2);
    expect(hotLevel(0)).toBe(0);
    expect(hotLevel(0.5)).toBeGreaterThan(hotLevel(0.25));
    expect(hotLevel(3)).toBe(1);
  });

  test("効果音の切り出しは重ならず、よく鳴るものは複数の変種を持つ", () => {
    const cuts = Object.values(SPRITE.at)
      .flat()
      .sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < cuts.length; i++) expect(cuts[i]![0]).toBeGreaterThan(cuts[i - 1]![0] + cuts[i - 1]![1] + 0.05);
    for (const k of ["shot", "hit", "step", "melee"] as const) expect(SPRITE.at[k].length).toBeGreaterThanOrEqual(4);
    expect(readFileSync(file("sfx")).length).toBeLessThan(1_500_000);
  });

  test("同じ変種を続けて鳴らさない", () => {
    for (let last = 0; last < 5; last++) {
      const seen = new Set<number>();
      for (let r = 0; r < 1; r += 0.01) seen.add(pickVariant(5, last, r));
      expect(seen.has(last)).toBe(false);
      expect(seen.size).toBe(4);
    }
    expect(pickVariant(1, 0, 0.5)).toBe(0);
  });

  test("復号の遅れを印の位置から測る", () => {
    const data = new Float32Array(48000);
    data[Math.round((SPRITE.mark + 0.025) * 48000)] = 0.8;
    expect(markOffset(data, 48000)).toBeCloseTo(0.025, 3);
    expect(markOffset(new Float32Array(48000), 48000)).toBe(0);
  });

  test("戦場が指す曲はすべてある", () => {
    for (const m of Object.values(MISSIONS)) expect(Object.keys(MUSIC)).toContain(m.music);
  });
});
