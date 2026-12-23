import { ROUTE, type RouteNode } from "../data/route.ts";

export type MapPoint = { x: number; y: number; w: number };
type Box = { l: number; r: number; t: number; b: number };

export const MARK_R = 20;
const LABEL_H = 19;
const OFFSETS = [36, 54, 72, 90];

const labelBox = (p: MapPoint, dy: number): Box => ({
  l: p.x - p.w / 2,
  r: p.x + p.w / 2,
  t: p.y + dy - LABEL_H / 2,
  b: p.y + dy + LABEL_H / 2,
});
const markBox = (p: MapPoint): Box => ({ l: p.x - MARK_R, r: p.x + MARK_R, t: p.y - MARK_R, b: p.y + MARK_R });

export function overlap(a: Box, b: Box): number {
  return Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
}

export function collisions(points: MapPoint[], dys: number[]): number {
  let sum = 0;
  points.forEach((p, i) => {
    const box = labelBox(p, dys[i]!);
    points.forEach((q, j) => {
      if (i !== j) sum += overlap(box, markBox(q));
      if (i < j) sum += overlap(box, labelBox(q, dys[j]!));
    });
  });
  return sum;
}

export function placeLabels(points: MapPoint[], first: (i: number) => 1 | -1): number[] {
  const dys = points.map((_, i) => first(i) * OFFSETS[0]!);
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    points.forEach((p, i) => {
      const cost = (dy: number) => {
        const box = labelBox(p, dy);
        let c = Math.abs(dy) * 0.01 + (Math.sign(dy) === first(i) ? 0 : 0.1);
        points.forEach((q, j) => {
          if (i !== j) c += overlap(box, markBox(q)) + overlap(box, labelBox(q, dys[j]!));
        });
        return c;
      };
      const best = OFFSETS.flatMap((o) => [o, -o]).reduce((a, dy) => (cost(dy) < cost(a) - 1e-6 ? dy : a), dys[i]!);
      if (best !== dys[i]) {
        dys[i] = best;
        moved = true;
      }
    });
    if (!moved) break;
  }
  return dys;
}

const X0 = -2.2;
export const X1 = Math.max(...ROUTE.map((n) => n.x)) + 0.4;
export const UNIT = 92;

export function wideX(w: number, t: number): number {
  const left = 40;
  const right = w - 350;
  return right - ((right - left) * (t - X0)) / (X1 - X0);
}

export function widePos(w: number, h: number, n: RouteNode) {
  const top = 160;
  return { x: wideX(w, n.x), y: top + (h - 90 - top) * n.y };
}

export const narrowX = (w: number, n: RouteNode) => 58 + (w - 116) * n.y;
export const labelSide = (n: RouteNode, narrow: boolean): 1 | -1 => (!narrow && n.x % 2 === 1 ? -1 : 1);
