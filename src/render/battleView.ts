import type { Battle, Pickup, Snapshot, Terrain, Unit } from "../core/types.ts";
import { part } from "../data/parts.ts";
import { cargoWeight } from "../core/battle.ts";
import { drawFoot, drawFrame, styleFor } from "./frameArt.ts";
import { GOTHIC, MINCHO, P, hash2 } from "./palette.ts";
import { fillPaper, hatch, inkCircle, wobbleLine } from "./paper.ts";

export type Fx =
  | { k: "tracer"; x1: number; y1: number; x2: number; y2: number; hit: boolean; melee: boolean; t0: number; dur: number }
  | { k: "burst"; x: number; y: number; t0: number; dur: number; big: boolean }
  | { k: "text"; x: number; y: number; text: string; color: string; t0: number; dur: number; size: number }
  | { k: "splat"; x: number; y: number; t0: number; dur: number }
  | { k: "crack"; x: number; y: number; t0: number; dur: number }
  | { k: "ring"; x: number; y: number; t0: number; dur: number; color: string }
  | { k: "rows"; rows: number[]; t0: number; dur: number };

export type ViewModel = {
  b: Battle;
  snap: Snapshot;
  front: number[];
  forecast: number[][];
  selected?: string;
  reach?: Set<number>;
  enemyReach?: Set<number>;
  path?: { x: number; y: number }[];
  targets?: Set<string>;
  target?: string;
  hover?: { x: number; y: number };
  pos: Map<string, { x: number; y: number; facing: number }>;
  fx: Fx[];
  shake: number;
  pickHi?: Set<string>;
  gateHi?: Set<number>;
  hint?: { x: number; y: number };
  aims?: { from: string; to: string; strong: boolean }[];
  doomed?: Set<string>;
  incoming?: { x: number; y: number; in: number; name: string }[];
};

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export class BattleView {
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  ts = 56;
  ox = 0;
  oy = 0;
  dpr = 1;
  rot = false;
  panY = 0;
  panMax = 0;
  extra = 0;
  private panTarget = 0;
  private oy0 = 0;
  private avail = 0;
  private bw = 1;
  private bh = 1;
  private terrainCache: HTMLCanvasElement | null = null;
  private cacheKey = "";

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.g = canvas.getContext("2d")!;
  }

  resize(w: number, h: number) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  layout(b: Battle, w: number, h: number, top: number, bottom: number, side: number, rot = false) {
    this.rot = rot;
    this.bw = b.w;
    this.bh = b.h;
    const cols = rot ? b.h : b.w;
    const rows = rot ? b.w : b.h;
    const padX = side * 2 + 40;
    const padY = 30;
    if (rot) {
      const avail = h - top - bottom - padY;
      const fitW = Math.floor((w - 76) / cols);
      this.ts = Math.min(60, fitW, Math.max(30, Math.floor(avail / rows)));
      this.ox = Math.round(26 + (w - 76 - this.ts * cols) / 2);
      this.avail = avail;
      this.panMax = Math.max(0, this.ts * rows - avail);
      this.oy0 = this.panMax > 0 ? top + padY / 2 : Math.round(top + (h - top - bottom - this.ts * rows) / 2);
      this.setPan(this.panY);
      return;
    }
    this.panMax = 0;
    this.panY = 0;
    const ts = Math.floor(Math.min((w - padX) / cols, (h - top - bottom - padY) / rows));
    this.ts = Math.max(30, Math.min(76, ts));
    this.ox = Math.round((w - this.ts * cols) / 2);
    this.oy = Math.round(top + (h - top - bottom - this.ts * rows) / 2);
  }

  setPan(v: number) {
    this.panY = Math.min(this.panMax + this.extra, Math.max(0, v));
    this.panTarget = this.panY;
    this.oy = this.oy0 - this.panY;
  }

  follow(x: number) {
    if (!this.rot || this.panMax <= 0) return;
    const sy = (this.bw - x - 0.5) * this.ts;
    const m = this.ts * 1.6;
    let t = this.panTarget;
    if (sy - t < m) t = sy - m;
    if (sy - t > this.avail - m) t = sy - this.avail + m;
    this.panTarget = Math.min(this.panMax, Math.max(0, t));
  }

  reveal(x: number, y: number, limit: number) {
    if (!this.rot) return;
    const over = this.center(x, y).y + this.ts * 0.6 - limit;
    if (over <= 0) return;
    const want = this.panY + over;
    this.extra = Math.max(this.extra, want - this.panMax);
    this.panTarget = Math.min(this.panMax + this.extra, want);
  }

  focus(x: number) {
    if (!this.rot || this.panMax <= 0) return;
    const sy = (this.bw - x - 0.5) * this.ts;
    this.panTarget = Math.min(this.panMax, Math.max(0, sy - this.avail * 0.45));
  }

  tileAt(px: number, py: number): { x: number; y: number } | null {
    if (this.rot) {
      const ly = px - this.ox;
      const lx = this.bw * this.ts - (py - this.oy);
      return { x: Math.floor(lx / this.ts), y: Math.floor(ly / this.ts) };
    }
    const x = Math.floor((px - this.ox) / this.ts);
    const y = Math.floor((py - this.oy) / this.ts);
    return { x, y };
  }

  center(x: number, y: number) {
    if (this.rot) return { x: this.ox + (y + 0.5) * this.ts, y: this.oy + (this.bw - x - 0.5) * this.ts };
    return { x: this.ox + (x + 0.5) * this.ts, y: this.oy + (y + 0.5) * this.ts };
  }

  private upright(g: CanvasRenderingContext2D, x: number, y: number, fn: (x: number, y: number) => void) {
    if (!this.rot) return fn(x, y);
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 2);
    fn(0, 0);
    g.restore();
  }

  private buildTerrain(b: Battle, terrain: Terrain[]) {
    const key = `${this.ts}|${this.dpr}|${this.rot}|${terrain.join("")}|${b.w}x${b.h}`;
    if (key === this.cacheKey && this.terrainCache) return this.terrainCache;
    const ts = this.ts;
    const c = this.terrainCache ?? document.createElement("canvas");
    const pad = 34;
    c.width = Math.round((b.w * ts + pad * 2) * this.dpr);
    c.height = Math.round((b.h * ts + pad * 2) * this.dpr);
    const g = c.getContext("2d")!;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.translate(pad, pad);
    g.save();
    g.beginPath();
    g.rect(0, 0, b.w * ts, b.h * ts);
    g.clip();
    fillPaper(g, b.w * ts, b.h * ts);
    g.restore();

    g.strokeStyle = P.rule;
    g.lineWidth = 0.6;
    g.setLineDash([1.5, 4]);
    for (let x = 1; x < b.w; x++) {
      g.beginPath();
      g.moveTo(x * ts, 0);
      g.lineTo(x * ts, b.h * ts);
      g.stroke();
    }
    for (let y = 1; y < b.h; y++) {
      g.beginPath();
      g.moveTo(0, y * ts);
      g.lineTo(b.w * ts, y * ts);
      g.stroke();
    }
    g.setLineDash([]);

    for (let y = 0; y < b.h; y++)
      for (let x = 0; x < b.w; x++) {
        const t = terrain[y * b.w + x]!;
        this.drawTile(g, t, x, y, ts);
      }

    g.strokeStyle = P.ink2;
    g.lineWidth = 1.1;
    for (let y = 0; y < b.h; y++)
      for (let x = 0; x < b.w; x++) {
        const h = b.height[y * b.w + x]!;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= b.w || ny >= b.h) continue;
          const nh = b.height[ny * b.w + nx]!;
          if (nh >= h) continue;
          const x1 = (dx === 1 ? x + 1 : x) * ts;
          const y1 = (dy === 1 ? y + 1 : y) * ts;
          const x2 = dx === 0 ? x1 + ts : x1;
          const y2 = dy === 0 ? y1 + ts : y1;
          wobbleLine(g, x1, y1, x2, y2, x * 31 + y * 7 + dx * 3, 1.2);
          g.lineWidth = 0.8;
          for (let k = 0.08; k < 1; k += 0.14) {
            const px = x1 + (x2 - x1) * k;
            const py = y1 + (y2 - y1) * k;
            const l = ts * (0.12 + hash2(Math.round(k * 100), x + y * 17) * 0.06);
            g.beginPath();
            g.moveTo(px, py);
            g.lineTo(px - dx * l, py - dy * l);
            g.stroke();
          }
          g.lineWidth = 1.1;
        }
      }

    for (let y = 0; y < b.h; y++)
      for (let x = 0; x < b.w; x++) {
        if (!b.extract[y * b.w + x]) continue;
        g.fillStyle = "rgba(168,57,42,0.07)";
        g.fillRect(x * ts, y * ts, ts, ts);
        g.strokeStyle = P.red;
        g.lineWidth = 1.4;
        g.setLineDash([5, 4]);
        g.beginPath();
        g.moveTo((x + 1) * ts - 2, y * ts);
        g.lineTo((x + 1) * ts - 2, (y + 1) * ts);
        g.stroke();
        g.setLineDash([]);
        if (y % 2 === 0) {
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(x * ts + ts * 0.3, y * ts + ts * 0.8);
          g.lineTo(x * ts + ts * 0.3, y * ts + ts * 0.25);
          g.lineTo(x * ts + ts * 0.62, y * ts + ts * 0.36);
          g.lineTo(x * ts + ts * 0.3, y * ts + ts * 0.47);
          g.stroke();
        }
      }

    g.strokeStyle = P.ink;
    g.lineWidth = 1.6;
    g.strokeRect(0, 0, b.w * ts, b.h * ts);
    g.lineWidth = 0.7;
    g.strokeRect(-6, -6, b.w * ts + 12, b.h * ts + 12);
    g.fillStyle = P.ink2;
    g.font = `${Math.max(9, ts * 0.19)}px ${GOTHIC}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (let x = 0; x < b.w; x++) {
      this.upright(g, (x + 0.5) * ts, -16, (tx, ty) => g.fillText(LETTERS[x] ?? "", tx, ty));
      g.beginPath();
      g.moveTo(x * ts, -6);
      g.lineTo(x * ts, -10);
      g.stroke();
    }
    for (let y = 0; y < b.h; y++) this.upright(g, -18, (y + 0.5) * ts, (tx, ty) => g.fillText(String(y + 1), tx, ty));
    if (!this.rot) {
      g.textAlign = "left";
      g.font = `${Math.max(10, ts * 0.2)}px ${MINCHO}`;
      g.fillText("西 ← 母脚", 0, b.h * ts + 18);
      g.textAlign = "right";
      g.fillText("潮 → 東", b.w * ts, b.h * ts + 18);
    }
    this.terrainCache = c;
    this.cacheKey = key;
    return c;
  }

  private drawTile(g: CanvasRenderingContext2D, t: Terrain, x: number, y: number, ts: number) {
    const X = x * ts;
    const Y = y * ts;
    const r = (i: number) => hash2(x * 13 + i, y * 7 + i * 3, 11);
    switch (t) {
      case "scrub": {
        g.strokeStyle = P.olive;
        g.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
          const cx = X + ts * (0.2 + r(i) * 0.6);
          const cy = Y + ts * (0.25 + r(i + 9) * 0.55);
          const s = ts * 0.09;
          g.beginPath();
          g.moveTo(cx, cy + s);
          g.lineTo(cx, cy - s);
          g.moveTo(cx - s, cy - s * 0.6);
          g.quadraticCurveTo(cx - s * 0.6, cy + s * 0.4, cx, cy + s * 0.2);
          g.moveTo(cx + s, cy - s * 0.6);
          g.quadraticCurveTo(cx + s * 0.6, cy + s * 0.4, cx, cy + s * 0.2);
          g.stroke();
        }
        break;
      }
      case "rubble": {
        g.strokeStyle = P.ink2;
        g.lineWidth = 0.9;
        for (let i = 0; i < 6; i++) {
          const cx = X + ts * (0.12 + r(i) * 0.76);
          const cy = Y + ts * (0.12 + r(i + 5) * 0.76);
          const s = ts * (0.05 + r(i + 2) * 0.07);
          g.beginPath();
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2 + r(i + k) * 0.8;
            const px = cx + Math.cos(a) * s;
            const py = cy + Math.sin(a) * s;
            if (k === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
          }
          g.closePath();
          g.stroke();
        }
        break;
      }
      case "rock": {
        const pts: [number, number][] = [];
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const rr = ts * (0.36 + r(k) * 0.12);
          pts.push([X + ts / 2 + Math.cos(a) * rr, Y + ts / 2 + Math.sin(a) * rr]);
        }
        g.beginPath();
        pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
        g.closePath();
        g.fillStyle = P.paperDeep;
        g.fill();
        g.save();
        g.clip();
        g.strokeStyle = P.ink;
        g.lineWidth = 0.7;
        hatch(g, X, Y, ts, ts, ts * 0.09, Math.PI / 4);
        hatch(g, X, Y + ts * 0.45, ts, ts * 0.55, ts * 0.09, -Math.PI / 4);
        g.restore();
        g.beginPath();
        pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
        g.closePath();
        g.strokeStyle = P.ink;
        g.lineWidth = 1.6;
        g.stroke();
        break;
      }
      case "gate": {
        g.fillStyle = P.tide;
        g.fillRect(X + ts * 0.12, Y, ts * 0.76, ts);
        g.strokeStyle = P.tideEdge;
        g.lineWidth = 1.4;
        g.strokeRect(X + ts * 0.12, Y + 0.5, ts * 0.76, ts - 1);
        g.lineWidth = 0.8;
        for (let i = 0; i < 4; i++) {
          const yy = Y + ts * (0.18 + i * 0.22);
          g.beginPath();
          g.moveTo(X + ts * 0.12, yy);
          g.lineTo(X + ts * (0.4 + r(i) * 0.2), yy + ts * (r(i + 4) - 0.5) * 0.08);
          g.lineTo(X + ts * 0.88, yy);
          g.stroke();
        }
        break;
      }
      case "pillar": {
        g.fillStyle = P.tide;
        g.strokeStyle = P.tideEdge;
        g.lineWidth = 1.3;
        for (let i = 0; i < 3; i++) {
          const cx = X + ts * (0.3 + i * 0.2);
          const cy = Y + ts * (0.55 + (i % 2) * 0.1);
          const h = ts * (0.35 + r(i) * 0.2);
          g.beginPath();
          g.moveTo(cx - ts * 0.1, cy);
          g.lineTo(cx, cy - h);
          g.lineTo(cx + ts * 0.1, cy);
          g.lineTo(cx, cy + ts * 0.12);
          g.closePath();
          g.fill();
          g.stroke();
          g.beginPath();
          g.moveTo(cx, cy - h);
          g.lineTo(cx, cy + ts * 0.12);
          g.stroke();
        }
        break;
      }
      case "water":
      case "deep": {
        g.strokeStyle = t === "deep" ? P.deep : P.water;
        g.lineWidth = 0.9;
        const rows = t === "deep" ? 6 : 3;
        for (let i = 0; i < rows; i++) {
          const yy = Y + ts * ((i + 0.6) / (rows + 0.4));
          g.beginPath();
          for (let k = 0; k <= 8; k++) {
            const xx = X + (ts * k) / 8;
            const yo = Math.sin(k * 1.4 + i + x) * ts * 0.03;
            if (k === 0) g.moveTo(xx, yy + yo);
            else g.lineTo(xx, yy + yo);
          }
          g.stroke();
        }
        if (t === "deep") {
          g.fillStyle = "rgba(75,102,107,0.12)";
          g.fillRect(X, Y, ts, ts);
        }
        break;
      }
      case "deck": {
        g.fillStyle = "rgba(92,81,68,0.12)";
        g.fillRect(X, Y, ts, ts);
        g.strokeStyle = P.ink2;
        g.lineWidth = 0.8;
        for (let i = 1; i < 4; i++) {
          g.beginPath();
          g.moveTo(X + (ts * i) / 4, Y);
          g.lineTo(X + (ts * i) / 4, Y + ts);
          g.stroke();
        }
        break;
      }
      case "plain":
        if (r(1) > 0.82) {
          g.fillStyle = P.faint;
          g.beginPath();
          g.arc(X + ts * r(2), Y + ts * r(3), 1, 0, Math.PI * 2);
          g.fill();
        }
        break;
    }
  }

  draw(m: ViewModel, now: number) {
    const g = this.g;
    const { b, snap } = m;
    const ts = this.ts;
    const W = this.canvas.width / this.dpr;
    const H = this.canvas.height / this.dpr;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    fillPaper(g, W, H);
    if (this.panY !== this.panTarget) {
      const d = this.panTarget - this.panY;
      this.panY = Math.abs(d) < 0.5 ? this.panTarget : this.panY + d * 0.18;
      this.oy = this.oy0 - this.panY;
    }
    let sx = 0;
    let sy = 0;
    if (m.shake > 0) {
      sx = (Math.random() - 0.5) * m.shake;
      sy = (Math.random() - 0.5) * m.shake;
    }
    g.translate(sx, sy);
    const cache = this.buildTerrain(b, snap.terrain);
    if (this.rot) {
      g.fillStyle = P.ink2;
      g.textAlign = "center";
      g.textBaseline = "middle";
      const lx = this.ox + b.h * ts + 22;
      const label = (big: string, small: string, y: number, dir: 1 | -1) => {
        g.font = `bold 15px ${MINCHO}`;
        g.fillText(big, lx, y);
        g.font = `11px ${MINCHO}`;
        const chars = [...small];
        chars.forEach((ch, i) => g.fillText(ch, lx, y + dir * (20 + (dir > 0 ? i : chars.length - 1 - i) * 13)));
      };
      label("東", "潮が来る", this.oy + ts * 0.5, 1);
      if (b.extract.every((v, i) => !v || i % b.w === 0)) label("西", "母脚へ", this.oy + (b.w - 0.5) * ts, -1);
      if (this.panMax > 0) {
        const vh = this.avail;
        const th = Math.max(24, (vh * vh) / (vh + this.panMax));
        g.fillStyle = "rgba(92,81,68,0.35)";
        g.fillRect(W - 5, this.oy0 + ((vh - th) * this.panY) / this.panMax, 3, th);
        g.fillStyle = P.ink2;
      }
    }
    g.translate(this.ox, this.oy);
    if (this.rot) {
      g.translate(0, b.w * ts);
      g.rotate(-Math.PI / 2);
    }
    g.drawImage(cache, -34, -34, cache.width / this.dpr, cache.height / this.dpr);

    if (m.reach) {
      g.fillStyle = P.ochreWash;
      for (const k of m.reach) {
        const x = k % b.w;
        const y = Math.floor(k / b.w);
        g.fillRect(x * ts + 2, y * ts + 2, ts - 4, ts - 4);
      }
      g.strokeStyle = P.ochre;
      g.lineWidth = 1.2;
      g.setLineDash([2, 3]);
      for (const k of m.reach) {
        const x = k % b.w;
        const y = Math.floor(k / b.w);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          if (m.reach.has((y + dy) * b.w + x + dx) && x + dx >= 0 && x + dx < b.w) continue;
          g.beginPath();
          if (dx === 1) {
            g.moveTo((x + 1) * ts, y * ts);
            g.lineTo((x + 1) * ts, (y + 1) * ts);
          } else if (dx === -1) {
            g.moveTo(x * ts, y * ts);
            g.lineTo(x * ts, (y + 1) * ts);
          } else if (dy === 1) {
            g.moveTo(x * ts, (y + 1) * ts);
            g.lineTo((x + 1) * ts, (y + 1) * ts);
          } else {
            g.moveTo(x * ts, y * ts);
            g.lineTo((x + 1) * ts, y * ts);
          }
          g.stroke();
        }
      }
      g.setLineDash([]);
    }

    if (m.enemyReach) {
      g.fillStyle = "rgba(168,57,42,0.10)";
      for (const k of m.enemyReach) g.fillRect((k % b.w) * ts + 3, Math.floor(k / b.w) * ts + 3, ts - 6, ts - 6);
    }

    this.drawTide(m, now);

    for (const p of snap.pickups) this.drawPickup(p, now, m.pickHi?.has(p.id) ?? false);
    this.drawGate(m, now);

    if (m.path && m.path.length > 1) {
      g.strokeStyle = P.ink;
      g.lineWidth = 2;
      g.setLineDash([6, 5]);
      g.beginPath();
      m.path.forEach((p, i) => {
        const x = (p.x + 0.5) * ts;
        const y = (p.y + 0.5) * ts;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.stroke();
      g.setLineDash([]);
      const last = m.path[m.path.length - 1]!;
      const prev = m.path[m.path.length - 2]!;
      const a = Math.atan2(last.y - prev.y, last.x - prev.x);
      const lx = (last.x + 0.5) * ts;
      const ly = (last.y + 0.5) * ts;
      g.beginPath();
      g.moveTo(lx + Math.cos(a) * 8, ly + Math.sin(a) * 8);
      g.lineTo(lx + Math.cos(a + 2.5) * 9, ly + Math.sin(a + 2.5) * 9);
      g.lineTo(lx + Math.cos(a - 2.5) * 9, ly + Math.sin(a - 2.5) * 9);
      g.closePath();
      g.fillStyle = P.ink;
      g.fill();
      if (last.x >= (m.forecast[0]?.[last.y] ?? 99)) {
        g.fillStyle = P.red;
        g.font = `bold ${ts * 0.32}px ${MINCHO}`;
        g.textAlign = "center";
        this.upright(g, lx, ly, (tx, ty) => g.fillText("呑", tx, ty - ts * 0.35));
      }
    }

    if (m.aims?.length) this.drawAims(m);
    if (m.incoming?.length) this.drawIncoming(m, now);

    const order = [...snap.units].filter((u) => u.state === "active").sort((a, z) => a.y - z.y);
    for (const u of order) this.drawUnit(m, u, now);
    for (const u of order) if (m.doomed?.has(u.id)) this.drawDoomed(m, u, now);
    if (m.aims?.length) this.drawAimCounts(m);

    if (m.hover && m.hover.x >= 0 && m.hover.y >= 0 && m.hover.x < b.w && m.hover.y < b.h) {
      g.strokeStyle = P.ink;
      g.lineWidth = 1.3;
      const X = m.hover.x * ts;
      const Y = m.hover.y * ts;
      const c = ts * 0.22;
      g.beginPath();
      for (const [cx, cy, dx, dy] of [
        [X, Y, 1, 1],
        [X + ts, Y, -1, 1],
        [X, Y + ts, 1, -1],
        [X + ts, Y + ts, -1, -1],
      ] as const) {
        g.moveTo(cx + dx * c, cy);
        g.lineTo(cx, cy);
        g.lineTo(cx, cy + dy * c);
      }
      g.stroke();
    }

    if (m.hint) {
      const X = (m.hint.x + 0.5) * ts;
      const Y = (m.hint.y + 0.5) * ts;
      g.strokeStyle = P.ochre;
      g.lineWidth = 2;
      const r = ts * (0.55 + Math.sin(now * 4) * 0.05);
      inkCircle(g, X, Y, r, 3, 0.15);
    }

    this.drawFx(m, now);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  private drawTide(m: ViewModel, now: number) {
    const g = this.g;
    const { b } = m;
    const ts = this.ts;
    for (let k = m.forecast.length - 1; k >= 0; k--) {
      const f = m.forecast[k]!;
      g.strokeStyle = k === 0 ? P.tideHatch : "rgba(96,122,130,0.28)";
      g.lineWidth = 1;
      for (let y = 0; y < b.h; y++) {
        const from = Math.max(0, f[y]!);
        const to = Math.min(b.w, Math.ceil(k === 0 ? m.front[y]! : m.forecast[k - 1]![y]!));
        if (from >= to) continue;
        hatch(g, from * ts, y * ts, (to - from) * ts, ts, k === 0 ? 6 : 9, -Math.PI / 4);
        g.font = `700 ${Math.max(12, ts * 0.3)}px ${GOTHIC}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        for (let x = from; x < to; x++) {
          const cx = (x + 0.5) * ts;
          const cy = (y + 0.5) * ts;
          g.fillStyle = "rgba(241,235,218,0.9)";
          g.beginPath();
          g.arc(cx, cy, ts * 0.17, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = k === 0 ? "#33464d" : "rgba(51,70,77,0.75)";
          this.upright(g, cx, cy, (tx, ty) => g.fillText(String(k + 1), tx, ty + 1));
        }
      }
    }
    for (let y = 0; y < b.h; y++) {
      const fx = Math.max(0, m.front[y]!);
      if (fx >= b.w) continue;
      const X = fx * ts;
      g.fillStyle = P.tide;
      g.fillRect(X, y * ts, b.w * ts - X, ts);
      g.strokeStyle = "rgba(141,156,161,0.35)";
      g.lineWidth = 0.7;
      for (let i = 0; i < (b.w - fx) * 3; i++) {
        const px = X + hash2(i, y, 21) * (b.w * ts - X);
        const py = y * ts + hash2(i, y, 22) * ts;
        const a = hash2(i, y, 23) * Math.PI;
        const l = 3 + hash2(i, y, 24) * 7;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
        g.stroke();
      }
    }
    g.strokeStyle = P.tideEdge;
    g.lineWidth = 1.4;
    g.beginPath();
    for (let y = 0; y < b.h; y++) {
      const fx = m.front[y]!;
      if (fx >= b.w) continue;
      const X = fx * ts;
      for (let i = 0; i <= 6; i++) {
        const yy = y * ts + (ts * i) / 6;
        const needle = (hash2(i, y, Math.floor(fx * 3)) * 0.5 + 0.2) * ts * 0.28 * (1 + Math.sin(now * 2 + i + y) * 0.12);
        if (i === 0) g.moveTo(X, yy);
        g.lineTo(X - (i % 2 ? needle : 0), yy);
      }
    }
    g.stroke();
  }

  private drawGate(m: ViewModel, now: number) {
    const { b, snap } = m;
    if (!b.gate?.length) return;
    const g = this.g;
    const ts = this.ts;
    for (const i of b.gate) {
      if (snap.terrain[i] !== "gate") continue;
      const x = i % b.w;
      const y = Math.floor(i / b.w);
      const hp = b.pillarHp[i] ?? 0;
      const L = x * ts;
      const T = y * ts;
      if (m.gateHi?.has(i)) {
        g.strokeStyle = P.red;
        g.lineWidth = 2 + Math.sin(now * 5) * 0.6;
        g.setLineDash([5, 4]);
        g.strokeRect(L + 3, T + 3, ts - 6, ts - 6);
        g.setLineDash([]);
      }
      this.upright(g, L + ts / 2, T + ts / 2, (cx, cy) => {
        g.font = `700 ${Math.max(10, ts * 0.22)}px ${GOTHIC}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillStyle = P.ink2;
        g.fillText(String(hp), cx, cy);
      });
    }
  }

  private drawPickup(p: Pickup, now: number, hi: boolean) {
    const g = this.g;
    const ts = this.ts;
    const kinds = new Set(p.items.map((i) => i.kind));
    const weight = p.items.reduce((a, i) => a + cargoWeight(i), 0);
    const L = p.x * ts;
    const T = p.y * ts;
    const k = ts * 0.2;
    g.strokeStyle = kinds.has("person") ? P.red : P.ochre;
    g.lineWidth = 2;
    g.beginPath();
    for (const [cx, cy, dx, dy] of [
      [L + 3, T + 3, 1, 1],
      [L + ts - 3, T + 3, -1, 1],
      [L + 3, T + ts - 3, 1, -1],
      [L + ts - 3, T + ts - 3, -1, -1],
    ] as const) {
      g.moveTo(cx + dx * k, cy);
      g.lineTo(cx, cy);
      g.lineTo(cx, cy + dy * k);
    }
    g.stroke();
    const tag = `荷${weight}`;
    g.font = `700 ${Math.max(10, ts * 0.19)}px ${GOTHIC}`;
    const tw = g.measureText(tag).width + 6;
    const th = Math.max(13, ts * 0.25);
    const tagX = this.rot ? L + ts - th / 2 - 2 : L + ts - tw / 2 - 2;
    const tagY = this.rot ? T + ts - tw / 2 - 2 : T + ts - th / 2 - 1;
    this.upright(g, tagX, tagY, (tx, ty) => {
      g.fillStyle = kinds.has("person") ? P.red : P.ochre;
      g.fillRect(tx - tw / 2, ty - th / 2, tw, th);
      g.fillStyle = "#f6f1e2";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(tag, tx, ty + 0.5);
    });
    g.save();
    g.translate(L + ts * 0.5, T + ts * 0.5);
    if (this.rot) g.rotate(Math.PI / 2);
    g.translate(-ts * 0.08, this.rot ? ts * 0.13 : -ts * 0.13);
    g.scale(0.74, 0.74);
    const X = 0;
    const Y = 0;
    g.lineWidth = 1.5;
    if (kinds.has("person")) {
      g.strokeStyle = P.red;
      g.fillStyle = "#f2ecda";
      g.beginPath();
      g.arc(X, Y - ts * 0.12, ts * 0.09, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(X - ts * 0.14, Y + ts * 0.2);
      g.lineTo(X, Y - ts * 0.02);
      g.lineTo(X + ts * 0.14, Y + ts * 0.2);
      g.stroke();
      g.lineWidth = 1;
      inkCircle(g, X, Y, ts * (0.36 + Math.sin(now * 3) * 0.02), p.x * 3 + p.y, 0.1);
    } else if (kinds.has("relic")) {
      const isHeart = p.items.some((i) => i.kind === "relic" && i.id === "heart");
      if (isHeart) {
        const pulse = 1 + Math.sin(now * 5) * 0.06;
        g.fillStyle = P.redWash;
        g.strokeStyle = P.red;
        g.beginPath();
        g.arc(X, Y, ts * 0.22 * pulse, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + now * 0.3;
          g.beginPath();
          g.moveTo(X + Math.cos(a) * ts * 0.27, Y + Math.sin(a) * ts * 0.27);
          g.lineTo(X + Math.cos(a) * ts * 0.36, Y + Math.sin(a) * ts * 0.36);
          g.stroke();
        }
      } else {
        g.strokeStyle = P.ink;
        g.fillStyle = "#f6f1e2";
        g.fillRect(X - ts * 0.2, Y - ts * 0.14, ts * 0.4, ts * 0.28);
        g.strokeRect(X - ts * 0.2, Y - ts * 0.14, ts * 0.4, ts * 0.28);
        g.beginPath();
        g.moveTo(X - ts * 0.2, Y - ts * 0.14);
        g.lineTo(X, Y);
        g.lineTo(X + ts * 0.2, Y - ts * 0.14);
        g.stroke();
      }
    }
    const parts = p.items.filter((i) => i.kind === "part").length;
    const supplies = p.items.filter((i) => i.kind === "supply").length;
    if (parts) {
      g.strokeStyle = P.ink2;
      for (let i = 0; i < Math.min(5, parts + 2); i++) {
        const a = hash2(i, p.x * 9 + p.y) * Math.PI * 2;
        const d = ts * (0.1 + hash2(i, 4) * 0.22);
        const cx = X + Math.cos(a) * d;
        const cy = Y + Math.sin(a) * d;
        const s = ts * 0.08;
        g.beginPath();
        g.moveTo(cx - s, cy - s * 0.5);
        g.lineTo(cx + s, cy - s);
        g.lineTo(cx + s * 0.6, cy + s);
        g.lineTo(cx - s * 0.8, cy + s * 0.6);
        g.closePath();
        g.stroke();
      }
    }
    if (supplies) {
      g.strokeStyle = P.ink;
      g.fillStyle = "#e6dcc2";
      const s = ts * 0.17;
      g.fillRect(X - s, Y - s * 0.8, s * 2, s * 1.6);
      g.strokeRect(X - s, Y - s * 0.8, s * 2, s * 1.6);
      g.beginPath();
      g.moveTo(X - s * 0.3, Y - s * 0.8);
      g.lineTo(X - s * 0.3, Y + s * 0.8);
      g.moveTo(X + s * 0.3, Y - s * 0.8);
      g.lineTo(X + s * 0.3, Y + s * 0.8);
      g.stroke();
    }
    g.restore();
    if (hi) {
      g.strokeStyle = P.ochre;
      g.lineWidth = 2;
      inkCircle(g, L + ts * 0.5, T + ts * 0.5, ts * 0.44, p.x + p.y * 5, 0.2);
    }
  }

  private unitPos(m: ViewModel, id: string) {
    return m.pos.get(id) ?? m.snap.units.find((u) => u.id === id && u.state === "active");
  }

  private drawAims(m: ViewModel) {
    const g = this.g;
    const ts = this.ts;
    for (const a of m.aims ?? []) {
      const f = this.unitPos(m, a.from);
      const t = this.unitPos(m, a.to);
      if (!f || !t) continue;
      const x1 = (f.x + 0.5) * ts;
      const y1 = (f.y + 0.5) * ts;
      const x2 = (t.x + 0.5) * ts;
      const y2 = (t.y + 0.5) * ts;
      const d = Math.hypot(x2 - x1, y2 - y1);
      if (d < 1) continue;
      const ux = (x2 - x1) / d;
      const uy = (y2 - y1) / d;
      const sx = x1 + ux * ts * 0.45;
      const sy = y1 + uy * ts * 0.45;
      const ex = x2 - ux * ts * 0.5;
      const ey = y2 - uy * ts * 0.5;
      const mx = (sx + ex) / 2 - uy * Math.min(ts * 0.6, d * 0.12);
      const my = (sy + ey) / 2 + ux * Math.min(ts * 0.6, d * 0.12);
      g.save();
      g.strokeStyle = a.strong ? P.red : "rgba(168,57,42,0.55)";
      g.lineWidth = a.strong ? 2.2 : 1.4;
      g.setLineDash(a.strong ? [] : [5, 4]);
      g.beginPath();
      g.moveTo(sx, sy);
      g.quadraticCurveTo(mx, my, ex, ey);
      g.stroke();
      g.setLineDash([]);
      const ang = Math.atan2(ey - my, ex - mx);
      g.fillStyle = g.strokeStyle;
      g.beginPath();
      g.moveTo(ex + Math.cos(ang) * 6, ey + Math.sin(ang) * 6);
      g.lineTo(ex + Math.cos(ang + 2.6) * 7, ey + Math.sin(ang + 2.6) * 7);
      g.lineTo(ex + Math.cos(ang - 2.6) * 7, ey + Math.sin(ang - 2.6) * 7);
      g.closePath();
      g.fill();
      g.restore();
    }
  }

  private drawAimCounts(m: ViewModel) {
    const g = this.g;
    const ts = this.ts;
    const count = new Map<string, number>();
    for (const a of m.aims ?? []) count.set(a.to, (count.get(a.to) ?? 0) + 1);
    for (const [id, n] of count) {
      const p = this.unitPos(m, id);
      if (!p) continue;
      const X = (p.x + 0.5) * ts;
      const Y = (p.y + 0.5) * ts;
      this.upright(g, X, Y, (tx, ty) => {
        const bx = tx + ts * 0.3;
        const by = ty - ts * 0.36;
        g.fillStyle = P.red;
        g.fillRect(bx - 11, by - 8, 22, 16);
        g.fillStyle = "#f3ecd9";
        g.font = `bold 11px ${MINCHO}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(`狙${n}`, bx, by + 0.5);
      });
    }
  }

  private drawUnit(m: ViewModel, u: Unit, now: number) {
    const g = this.g;
    const ts = this.ts;
    const pos = m.pos.get(u.id) ?? { x: u.x, y: u.y, facing: u.facing };
    const X = (pos.x + 0.5) * ts;
    const Y = (pos.y + 0.5) * ts;
    const R = ts * 0.47;
    if (m.targets?.has(u.id)) {
      g.strokeStyle = P.red;
      g.lineWidth = 2;
      const c = ts * 0.2;
      const o = ts * 0.46 + Math.sin(now * 5) * 1.5;
      g.beginPath();
      for (const [dx, dy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        g.moveTo(X + dx * o, Y + dy * o - dy * c);
        g.lineTo(X + dx * o, Y + dy * o);
        g.lineTo(X + dx * o - dx * c, Y + dy * o);
      }
      g.stroke();
    }
    if (m.selected === u.id || m.target === u.id) {
      g.strokeStyle = m.target === u.id ? P.red : P.ochre;
      g.lineWidth = 2.2;
      inkCircle(g, X, Y, ts * 0.5, u.id.length * 7, 0.2);
    }
    if (u.foot) {
      drawFoot(g, X, Y, R, now);
      return;
    }
    const face = Math.round(pos.facing / (Math.PI / 2)) * (Math.PI / 2);
    if (u.side === "enemy") {
      g.save();
      g.fillStyle = u.ai === "raider" ? "rgba(168,57,42,0.14)" : "rgba(86,103,109,0.16)";
      g.strokeStyle = u.ai === "raider" ? "rgba(168,57,42,0.55)" : "rgba(86,103,109,0.6)";
      g.lineWidth = 1;
      g.setLineDash([3, 3]);
      g.beginPath();
      g.arc(X, Y, ts * (u.ai === "boss" ? 0.62 : 0.44), 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.restore();
    }
    if (u.ai === "boss") {
      g.save();
      g.strokeStyle = "rgba(86,103,109,0.7)";
      g.lineWidth = 1.2;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + now * 0.15;
        const r1 = ts * 0.66;
        const r2 = ts * (0.74 + hash2(i, 3) * 0.1);
        g.beginPath();
        g.moveTo(X + Math.cos(a) * r1, Y + Math.sin(a) * r1);
        g.lineTo(X + Math.cos(a) * r2, Y + Math.sin(a) * r2);
        g.stroke();
      }
      g.restore();
    }
    drawFrame(g, u.parts, styleFor(u.side, u.ai), X, Y, u.ai === "boss" ? R * 1.3 : R, face, now);
    this.upright(g, X, Y, (X, Y) => this.drawUnitMarks(u, X, Y));
  }

  private drawIncoming(m: ViewModel, now: number) {
    const g = this.g;
    const ts = this.ts;
    for (const r of m.incoming ?? []) {
      const X = (r.x + 0.5) * ts;
      const Y = (r.y + 0.5) * ts;
      g.save();
      g.strokeStyle = P.red;
      g.lineWidth = r.in === 1 ? 2 : 1.3;
      g.setLineDash([4, 3]);
      g.lineDashOffset = -now * 12;
      g.beginPath();
      g.arc(X, Y, ts * 0.42, 0, Math.PI * 2);
      g.stroke();
      g.restore();
      g.fillStyle = P.red;
      g.font = `bold ${Math.max(11, ts * 0.26)}px ${MINCHO}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      this.upright(g, X, Y, (tx, ty) => g.fillText(r.in === 1 ? "次に来" : "来", tx, ty));
    }
  }

  private drawDoomed(m: ViewModel, u: Unit, now: number) {
    const g = this.g;
    const ts = this.ts;
    const pos = m.pos.get(u.id) ?? { x: u.x, y: u.y };
    const X = (pos.x + 0.5) * ts;
    const Y = (pos.y + 0.5) * ts;
    const pulse = 0.5 + Math.sin(now * 6) * 0.5;
    g.save();
    g.strokeStyle = P.red;
    g.lineWidth = 2 + pulse * 1.5;
    g.strokeRect(pos.x * ts + 2, pos.y * ts + 2, ts - 4, ts - 4);
    g.restore();
    this.upright(g, X, Y, (tx, ty) => {
      const r = Math.max(9, ts * 0.22);
      const cx = tx + ts * 0.32;
      const cy = ty - ts * 0.32;
      g.fillStyle = P.red;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#f1ebda";
      g.font = `bold ${r * 1.2}px ${MINCHO}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("呑", cx, cy + 1);
    });
  }

  private drawUnitMarks(u: Unit, X: number, Y: number) {
    const g = this.g;
    const ts = this.ts;
    const core = u.parts.core;
    if (core) {
      const max = coreMax(u);
      const w = ts * 0.7;
      const bx = X - w / 2;
      const by = Y + ts * 0.36;
      g.fillStyle = "rgba(232,225,204,0.9)";
      g.fillRect(bx - 1, by - 1, w + 2, 6);
      g.fillStyle = u.side === "ally" ? P.ink : P.red;
      g.fillRect(bx, by, (w * Math.max(0, core.hp)) / max, 4);
      g.strokeStyle = P.ink2;
      g.lineWidth = 0.6;
      g.strokeRect(bx - 1, by - 1, w + 2, 6);
    }
    if (u.side === "ally") {
      for (let i = 0; i < 2; i++) {
        g.fillStyle = i < u.ap ? P.ochre : "transparent";
        g.strokeStyle = P.ink2;
        g.lineWidth = 0.8;
        const px = X - ts * 0.42 + i * 8;
        const py = Y - ts * 0.46;
        g.beginPath();
        g.rect(px, py, 6, 6);
        g.fill();
        g.stroke();
      }
    }
    if (u.cargo.length) {
      g.fillStyle = u.side === "ally" ? P.ink : P.red;
      g.font = `bold ${Math.max(9, ts * 0.2)}px ${GOTHIC}`;
      g.textAlign = "right";
      g.textBaseline = "top";
      g.fillText(`積${u.cargo.reduce((s, x) => s + cargoWeight(x), 0)}`, X + ts * 0.48, Y - ts * 0.5);
    }
    if (u.overwatch) {
      g.strokeStyle = u.side === "ally" ? P.ink : P.red;
      g.lineWidth = 1.2;
      g.beginPath();
      g.ellipse(X + ts * 0.34, Y - ts * 0.3, ts * 0.1, ts * 0.06, 0, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.arc(X + ts * 0.34, Y - ts * 0.3, ts * 0.025, 0, Math.PI * 2);
      g.stroke();
    }
  }

  private drawFx(m: ViewModel, now: number) {
    const g = this.g;
    const ts = this.ts;
    for (const f of m.fx) {
      const t = (now - f.t0) / f.dur;
      if (t < 0 || t > 1) continue;
      switch (f.k) {
        case "tracer": {
          const x1 = (f.x1 + 0.5) * ts;
          const y1 = (f.y1 + 0.5) * ts;
          const x2 = (f.x2 + 0.5) * ts;
          const y2 = (f.y2 + 0.5) * ts;
          if (f.melee) {
            g.strokeStyle = P.ink;
            g.lineWidth = 3 * (1 - t);
            const a = Math.atan2(y2 - y1, x2 - x1);
            g.beginPath();
            g.arc(x2, y2, ts * 0.45, a + Math.PI * 0.4 - t * 1.6, a + Math.PI * 0.4 - t * 1.6 + 1.6);
            g.stroke();
          } else {
            const head = Math.min(1, t * 2.2);
            const tail = Math.max(0, t * 2.2 - 0.6);
            g.strokeStyle = P.ink;
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(x1 + (x2 - x1) * tail, y1 + (y2 - y1) * tail);
            g.lineTo(x1 + (x2 - x1) * head, y1 + (y2 - y1) * head);
            g.stroke();
          }
          break;
        }
        case "burst": {
          const x = (f.x + 0.5) * ts;
          const y = (f.y + 0.5) * ts;
          g.strokeStyle = P.red;
          g.lineWidth = f.big ? 2.4 : 1.6;
          const n = f.big ? 14 : 9;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + hash2(i, 3) * 0.4;
            const r1 = ts * (0.12 + t * 0.35);
            const r2 = r1 + ts * (f.big ? 0.25 : 0.15) * (1 - t);
            g.beginPath();
            g.moveTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
            g.lineTo(x + Math.cos(a) * r2, y + Math.sin(a) * r2);
            g.stroke();
          }
          break;
        }
        case "text": {
          g.globalAlpha = Math.min(1, (1 - t) * 2);
          g.font = `bold ${f.size}px ${MINCHO}`;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.lineWidth = 4;
          g.strokeStyle = P.paper;
          this.upright(g, (f.x + 0.5) * ts, (f.y + 0.5) * ts, (x, y0) => {
            const y = y0 - ts * 0.4 - t * ts * 0.5;
            g.strokeText(f.text, x, y);
            g.fillStyle = f.color;
            g.fillText(f.text, x, y);
          });
          g.globalAlpha = 1;
          break;
        }
        case "splat": {
          const x = (f.x + 0.5) * ts;
          const y = (f.y + 0.5) * ts;
          g.fillStyle = `rgba(42,36,28,${0.6 * (1 - t)})`;
          for (let i = 0; i < 12; i++) {
            const a = hash2(i, 8) * Math.PI * 2;
            const d = ts * (0.2 + hash2(i, 9) * 0.5) * Math.min(1, t * 3);
            g.beginPath();
            g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, ts * 0.04 * (1 + hash2(i, 2)), 0, Math.PI * 2);
            g.fill();
          }
          break;
        }
        case "crack": {
          const x = (f.x + 0.5) * ts;
          const y = (f.y + 0.5) * ts;
          g.fillStyle = `rgba(248,247,242,${Math.min(1, t * 2)})`;
          g.fillRect(x - ts / 2, y - ts / 2, ts, ts);
          g.strokeStyle = P.tideEdge;
          g.lineWidth = 1;
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI * 2;
            g.beginPath();
            g.moveTo(x, y);
            g.lineTo(x + Math.cos(a) * ts * 0.45 * Math.min(1, t * 2), y + Math.sin(a) * ts * 0.45 * Math.min(1, t * 2));
            g.stroke();
          }
          break;
        }
        case "ring": {
          const x = (f.x + 0.5) * ts;
          const y = (f.y + 0.5) * ts;
          g.strokeStyle = f.color;
          g.globalAlpha = 1 - t;
          g.lineWidth = 2;
          inkCircle(g, x, y, ts * (0.3 + t * 0.4), 5, 0.1);
          g.globalAlpha = 1;
          break;
        }
        case "rows": {
          g.strokeStyle = P.red;
          g.lineWidth = 2;
          g.globalAlpha = 1 - t * 0.6;
          for (const r of f.rows) {
            const y = (r + 0.5) * ts;
            const x0 = Math.min(m.b.w, m.front[r]!) * ts;
            g.beginPath();
            for (let i = 0; i < 5; i++) {
              const xx = x0 - ts * 0.3 - i * ts * 0.35 - t * ts;
              g.moveTo(xx, y - 6);
              g.lineTo(xx - 8, y);
              g.lineTo(xx, y + 6);
            }
            g.stroke();
          }
          g.globalAlpha = 1;
          break;
        }
      }
    }
  }
}

function coreMax(u: Unit) {
  const c = u.parts.core;
  return c ? part(c.def).armor : 1;
}
