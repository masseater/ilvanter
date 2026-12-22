import type { Battle, Terrain } from "./types.ts";

export const DIRS4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

export const idx = (b: { w: number }, x: number, y: number) => y * b.w + x;
export const inside = (b: { w: number; h: number }, x: number, y: number) => x >= 0 && y >= 0 && x < b.w && y < b.h;
export const cheb = (ax: number, ay: number, bx: number, by: number) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
export const manh = (ax: number, ay: number, bx: number, by: number) => Math.abs(ax - bx) + Math.abs(ay - by);

export const BLOCKS: Record<Terrain, boolean> = {
  plain: false,
  scrub: false,
  rubble: false,
  rock: true,
  pillar: true,
  water: false,
  deck: false,
  deep: false,
  gate: true,
};
export const IMPASSABLE: Record<Terrain, boolean> = {
  plain: false,
  scrub: false,
  rubble: false,
  rock: true,
  pillar: true,
  water: false,
  deck: false,
  deep: true,
  gate: true,
};
export const COST: Record<Terrain, number> = { plain: 1, scrub: 1, rubble: 2, rock: 99, pillar: 99, water: 2, deck: 1, deep: 99, gate: 2 };
export const COVER: Record<Terrain, number> = { plain: 0, scrub: 1, rubble: 1, rock: 2, pillar: 2, water: 0, deck: 0, deep: 0, gate: 2 };

export function terrainAt(b: Battle, x: number, y: number): Terrain {
  return b.terrain[idx(b, x, y)]!;
}

export function isStone(b: Battle, x: number, y: number): boolean {
  return x >= b.tide.front[y]!;
}

export function lineCells(ax: number, ay: number, bx: number, by: number): { x: number; y: number }[] {
  const cells: { x: number; y: number }[] = [];
  const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 3;
  let lx = ax;
  let ly = ay;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = Math.round(ax + (bx - ax) * t);
    const y = Math.round(ay + (by - ay) * t);
    if ((x !== lx || y !== ly) && !(x === bx && y === by) && !(x === ax && y === ay)) {
      cells.push({ x, y });
    }
    lx = x;
    ly = y;
  }
  return cells;
}

export function lineOfSight(b: Battle, ax: number, ay: number, bx: number, by: number): boolean {
  const top = Math.max(b.height[idx(b, ax, ay)]!, b.height[idx(b, bx, by)]!);
  for (const c of lineCells(ax, ay, bx, by)) {
    const t = terrainAt(b, c.x, c.y);
    if (BLOCKS[t]) return false;
    if (b.height[idx(b, c.x, c.y)]! > top) return false;
  }
  return true;
}
