export type RngState = { s: number };

export function seedRng(seed: number): RngState {
  return { s: (seed >>> 0) ^ 0x9e3779b9 || 1 };
}

export function next(r: RngState): number {
  let s = r.s;
  s ^= s << 13;
  s >>>= 0;
  s ^= s >>> 17;
  s ^= s << 5;
  s >>>= 0;
  r.s = s || 1;
  return s / 4294967296;
}

export function roll(r: RngState, percent: number): boolean {
  return next(r) * 100 < percent;
}

export function int(r: RngState, n: number): number {
  return Math.floor(next(r) * n);
}

export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
