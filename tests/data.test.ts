import { describe, expect, test } from "vite-plus/test";
import { MISSIONS } from "../src/data/missions.ts";
import { cargoWeight } from "../src/core/battle.ts";
import { IMPASSABLE } from "../src/core/grid.ts";

const TERRAIN: Record<string, keyof typeof IMPASSABLE> = {
  ".": "plain",
  ",": "scrub",
  ":": "rubble",
  "#": "rock",
  P: "pillar",
  "~": "water",
  "=": "deck",
  w: "deep",
};

describe("戦場のデータ", () => {
  for (const m of Object.values(MISSIONS)) {
    test(`${m.name}：駒と荷は通れる升に重ならずに置かれている`, () => {
      const used = new Set<string>();
      const spots = [
        ...m.allyStart.map((p) => ({ ...p, what: "味方" })),
        ...m.enemies.map((p) => ({ ...p, what: "敵" })),
        ...m.pickups.map((p) => ({ ...p, what: p.label })),
      ];
      for (const p of spots) {
        const ch = m.map[p.y]?.[p.x];
        expect(ch, `${p.what} (${p.x},${p.y}) は盤の外`).toBeDefined();
        expect(IMPASSABLE[TERRAIN[ch!]!], `${p.what} (${p.x},${p.y}) は通れない升`).toBe(false);
        const k = `${p.x},${p.y}`;
        expect(used.has(k), `${p.what} (${p.x},${p.y}) が重なっている`).toBe(false);
        used.add(k);
      }
    });
    if (m.id !== "pass")
      test(`${m.name}：落ちている荷だけで、出せる殻の積載の目安の4分の3を超える`, () => {
        const w = m.pickups.reduce((a, p) => a + p.items.reduce((s, i) => s + cargoWeight(i), 0), 0);
        expect(w).toBeGreaterThanOrEqual(m.allyStart.length * 7.5 * 0.75);
      });
  }
});
