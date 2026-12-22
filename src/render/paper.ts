import { P, hash2 } from "./palette.ts";

let paperTile: HTMLCanvasElement | null = null;

export function paperTexture(): HTMLCanvasElement {
  if (paperTile) return paperTile;
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 384;
  const g = c.getContext("2d")!;
  g.fillStyle = P.paper;
  g.fillRect(0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height);
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      const n = hash2(x, y, 7) - 0.5;
      const fiber = Math.sin((x + hash2(y, 3) * 40) * 0.09) * Math.sin(y * 0.013 + x * 0.002) * 3;
      const i = (y * c.width + x) * 4;
      const d = n * 9 + fiber;
      img.data[i] = img.data[i]! + d;
      img.data[i + 1] = img.data[i + 1]! + d;
      img.data[i + 2] = img.data[i + 2]! + d * 0.8;
    }
  }
  g.putImageData(img, 0, 0);
  g.globalAlpha = 0.08;
  g.strokeStyle = P.ink2;
  for (let i = 0; i < 70; i++) {
    const x = hash2(i, 1) * c.width;
    const y = hash2(i, 2) * c.height;
    const l = 4 + hash2(i, 3) * 14;
    const a = hash2(i, 4) * Math.PI;
    g.lineWidth = 0.6;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 2, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  g.globalAlpha = 1;
  paperTile = c;
  return c;
}

export function paperDataUrl(): string {
  return paperTexture().toDataURL("image/png");
}

export function fillPaper(g: CanvasRenderingContext2D, w: number, h: number) {
  const pat = g.createPattern(paperTexture(), "repeat");
  if (pat) {
    g.fillStyle = pat;
    g.fillRect(0, 0, w, h);
  }
}

export function wobbleLine(g: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, seed: number, amp = 0.8) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const n = Math.max(2, Math.floor(len / 6));
  const nx = -(y2 - y1) / (len || 1);
  const ny = (x2 - x1) / (len || 1);
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const o = (hash2(i, seed) - 0.5) * amp * 2;
    const x = x1 + (x2 - x1) * t + nx * o;
    const y = y1 + (y2 - y1) * t + ny * o;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
}

export function inkCircle(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, seed: number, overshoot = 0.25) {
  g.beginPath();
  const start = hash2(seed, 9) * Math.PI * 2;
  const total = Math.PI * 2 * (1 + overshoot);
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const a = start + (total * i) / n;
    const rr = r * (1 + (hash2(i, seed) - 0.5) * 0.06 + (i / n) * 0.05);
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
}

export function hatch(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, gap: number, angle = Math.PI / 4) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const d = Math.hypot(w, h);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  g.beginPath();
  for (let t = -d; t <= d; t += gap) {
    g.moveTo(cx + ca * -d - sa * t, cy + sa * -d + ca * t);
    g.lineTo(cx + ca * d - sa * t, cy + sa * d + ca * t);
  }
  g.stroke();
  g.restore();
}
