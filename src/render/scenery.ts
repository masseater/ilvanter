import { P, MINCHO, hash2 } from "./palette.ts";
import { fillPaper } from "./paper.ts";

type G = CanvasRenderingContext2D;

function noise1(x: number, seed: number) {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash2(i, seed, 3);
  const b = hash2(i + 1, seed, 3);
  const s = f * f * (3 - 2 * f);
  return a + (b - a) * s;
}

function ridgeY(x: number, base: number, amp: number, seed: number, scale: number) {
  return base - (noise1(x / scale, seed) * 0.65 + noise1(x / (scale * 0.37), seed + 9) * 0.35) * amp;
}

function ridge(
  g: G,
  w: number,
  h: number,
  base: number,
  amp: number,
  seed: number,
  scale: number,
  fill: string,
  ink: string,
  hach: number,
) {
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= w; x += 6) g.lineTo(x, ridgeY(x, base, amp, seed, scale));
  g.lineTo(w, h);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = 1.3;
  g.beginPath();
  for (let x = 0; x <= w; x += 6) {
    const y = ridgeY(x, base, amp, seed, scale);
    if (x === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
  if (hach > 0) {
    g.lineWidth = 0.7;
    for (let x = 3; x < w; x += hach) {
      const y = ridgeY(x, base, amp, seed, scale);
      const y2 = ridgeY(x + 6, base, amp, seed, scale);
      const slope = y2 - y;
      if (slope < -0.4 || hash2(x, seed) < 0.35) continue;
      const len = 6 + Math.min(18, slope * 5) + hash2(x, seed, 1) * 6;
      g.beginPath();
      g.moveTo(x, y + 2);
      g.lineTo(x + slope * 0.4, y + 2 + len);
      g.stroke();
    }
  }
}

function sky(g: G, w: number, horizon: number, dark = false) {
  g.strokeStyle = dark ? "rgba(42,36,28,0.12)" : "rgba(92,81,68,0.11)";
  g.lineWidth = 0.7;
  for (let y = 28; y < horizon - 20; y += 26) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.stroke();
  }
}

function tideBand(g: G, w: number, horizon: number, reach: number, t: number) {
  const x0 = w * (1 - reach);
  g.save();
  g.beginPath();
  g.moveTo(x0, horizon + 4);
  for (let x = x0; x <= w; x += 8) g.lineTo(x, horizon - 6 - Math.sin(x * 0.05 + t) * 2 - ((x - x0) / (w - x0 + 1)) * 30);
  g.lineTo(w, horizon + 60);
  g.lineTo(x0 + 30, horizon + 60);
  g.closePath();
  g.fillStyle = P.tide;
  g.fill();
  g.strokeStyle = P.tideEdge;
  g.lineWidth = 1;
  g.stroke();
  g.clip();
  g.strokeStyle = "rgba(141,156,161,0.45)";
  for (let i = 0; i < 90; i++) {
    const x = x0 + hash2(i, 4) * (w - x0);
    const y = horizon - 30 + hash2(i, 5) * 90;
    const a = hash2(i, 6) * Math.PI;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9);
    g.stroke();
  }
  g.restore();
}

export function drawWalker(g: G, x: number, y: number, s: number, t: number, detail = true) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.lineJoin = "round";
  g.lineCap = "round";
  const legs = [-150, -70, 60, 140];
  legs.forEach((lx, i) => {
    const ph = t * 0.6 + i * 1.7;
    const lift = Math.max(0, Math.sin(ph)) * 10;
    const kx = lx + Math.cos(ph) * 8;
    g.strokeStyle = P.ink;
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(lx * 0.8, -20);
    g.lineTo(kx + (lx < 0 ? -28 : 28), 60 - lift);
    g.lineTo(kx, 150 - lift);
    g.stroke();
    g.lineWidth = 3;
    g.strokeStyle = P.paper;
    g.beginPath();
    g.moveTo(lx * 0.8, -20);
    g.lineTo(kx + (lx < 0 ? -28 : 28), 60 - lift);
    g.stroke();
    g.strokeStyle = P.ink;
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(kx, 152 - lift, 14, 4, 0, 0, Math.PI * 2);
    g.stroke();
  });
  g.fillStyle = "#e2d9bf";
  g.strokeStyle = P.ink;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(-210, -40);
  g.lineTo(-180, -10);
  g.lineTo(190, -10);
  g.lineTo(230, -46);
  g.lineTo(200, -60);
  g.lineTo(-190, -62);
  g.closePath();
  g.fill();
  g.stroke();
  g.lineWidth = 0.8;
  for (let i = -200; i < 210; i += 9) {
    g.beginPath();
    g.moveTo(i, -14);
    g.lineTo(i + 8, -30);
    g.stroke();
  }
  if (detail) {
    g.lineWidth = 1.6;
    g.fillStyle = "#ede6d1";
    const huts = [
      [-170, 34, 30],
      [-130, 46, 40],
      [-80, 30, 28],
      [-40, 52, 34],
      [10, 40, 46],
      [70, 34, 30],
      [110, 58, 36],
      [160, 28, 26],
    ] as const;
    for (const [hx, hh, hw] of huts) {
      g.beginPath();
      g.rect(hx, -62 - hh, hw, hh);
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(hx - 4, -62 - hh);
      g.lineTo(hx + hw / 2, -62 - hh - 14);
      g.lineTo(hx + hw + 4, -62 - hh);
      g.stroke();
      g.beginPath();
      g.rect(hx + hw * 0.35, -62 - hh * 0.55, hw * 0.25, hh * 0.3);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(130, -120);
    g.lineTo(130, -190);
    g.stroke();
    g.fillStyle = P.red;
    g.beginPath();
    g.moveTo(130, -190);
    g.lineTo(160 + Math.sin(t * 2) * 4, -182);
    g.lineTo(130, -172);
    g.closePath();
    g.fill();
    for (let i = 0; i < 3; i++) {
      const sx = -100 + i * 90;
      g.strokeStyle = "rgba(92,81,68,0.35)";
      g.lineWidth = 1.2;
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const yy = -120 - k * 14 - ((t * 12) % 14);
        const xx = sx + Math.sin(k + t + i) * 6;
        if (k === 0) g.moveTo(xx, yy);
        else g.lineTo(xx, yy);
      }
      g.stroke();
    }
  }
  g.restore();
}

function hut(g: G, x: number, y: number, w: number, h: number) {
  g.fillStyle = "#e9e1ca";
  g.strokeStyle = P.ink;
  g.lineWidth = 1.4;
  g.beginPath();
  g.rect(x, y - h, w, h);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(x - 5, y - h);
  g.lineTo(x + w / 2, y - h - h * 0.6);
  g.lineTo(x + w + 5, y - h);
  g.closePath();
  g.fill();
  g.stroke();
}

function tree(g: G, x: number, y: number, s: number, white = false) {
  g.strokeStyle = white ? P.tideEdge : P.ink;
  g.lineWidth = 2 * s;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x, y - 60 * s);
  g.stroke();
  g.lineWidth = 1.1 * s;
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + (hash2(i, x | 0) - 0.5) * 2.2;
    const l = (24 + hash2(i, 2) * 26) * s;
    const by = y - (34 + hash2(i, 3) * 26) * s;
    g.beginPath();
    g.moveTo(x, by);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5, by + Math.sin(a) * l * 0.3, x + Math.cos(a) * l, by + Math.sin(a) * l);
    g.stroke();
  }
  if (!white) {
    g.fillStyle = "rgba(111,119,66,0.18)";
    g.beginPath();
    g.ellipse(x, y - 70 * s, 40 * s, 26 * s, 0, 0, Math.PI * 2);
    g.fill();
  }
}

function figure(g: G, x: number, y: number, s: number, stone: boolean) {
  g.fillStyle = stone ? P.tide : P.ink;
  g.strokeStyle = stone ? P.tideEdge : P.ink;
  g.lineWidth = 1.2;
  g.beginPath();
  g.arc(x, y - 30 * s, 5 * s, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(x - 7 * s, y);
  g.lineTo(x - 5 * s, y - 24 * s);
  g.lineTo(x + 5 * s, y - 24 * s);
  g.lineTo(x + 7 * s, y);
  g.closePath();
  g.fill();
  g.stroke();
}

function reeds(g: G, x0: number, x1: number, y: number, seed: number) {
  g.strokeStyle = P.olive;
  g.lineWidth = 1;
  for (let x = x0; x < x1; x += 5) {
    const h = 10 + hash2(x, seed) * 22;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + 2, y - h * 0.6, x + hash2(x, seed, 1) * 8 - 2, y - h);
    g.stroke();
  }
}

function water(g: G, x0: number, x1: number, y0: number, y1: number, seed: number) {
  g.fillStyle = "rgba(111,143,146,0.12)";
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.strokeStyle = P.water;
  g.lineWidth = 0.9;
  for (let y = y0 + 6; y < y1; y += 9) {
    g.beginPath();
    for (let x = x0; x < x1; x += 10) {
      const yy = y + Math.sin(x * 0.04 + y + seed) * 1.5;
      if (hash2(x, y, seed) < 0.3) g.moveTo(x, yy);
      else g.lineTo(x, yy);
    }
    g.stroke();
  }
}

export function drawScenery(g: G, w: number, h: number, bg: string, t: number) {
  fillPaper(g, w, h);
  const hz = h * 0.56;
  const night = bg === "camp";
  if (night) {
    g.fillStyle = "rgba(42,36,28,0.55)";
    g.fillRect(0, 0, w, h);
  }
  sky(g, w, hz, night);
  const seed = [...bg].reduce((a, c) => a + c.charCodeAt(0), 0);
  ridge(g, w, h, hz - 30, 70, seed, 260, night ? "#5a5140" : P.paperDeep, P.ink2, 9);
  const reach =
    {
      outpost: 0.42,
      quarry: 0.3,
      spring: 0.25,
      village: 0.24,
      marsh: 0.33,
      road: 0.3,
      camp: 0.36,
      river: 0.4,
      cliff: 0.42,
      pass: 0.48,
      forest: 0.6,
    }[bg] ?? 0.3;
  tideBand(g, w, hz, reach, t * 0.4);
  ridge(g, w, h, hz + 40, 46, seed + 3, 180, night ? "#4b4335" : "#e1d8bf", P.ink, 7);

  switch (bg) {
    case "outpost": {
      hut(g, w * 0.62, hz + 40, 60, 40);
      hut(g, w * 0.7, hz + 46, 44, 30);
      g.strokeStyle = P.ink;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(w * 0.53, hz + 36);
      g.lineTo(w * 0.55, hz - 80);
      g.lineTo(w * 0.57, hz + 36);
      g.moveTo(w * 0.535, hz - 20);
      g.lineTo(w * 0.565, hz - 20);
      g.stroke();
      const sw = Math.sin(t * 3) * 0.3;
      g.save();
      g.translate(w * 0.55, hz - 78);
      g.rotate(sw);
      g.fillStyle = P.ochre;
      g.beginPath();
      g.moveTo(-9, 0);
      g.quadraticCurveTo(-10, 18, -12, 22);
      g.lineTo(12, 22);
      g.quadraticCurveTo(10, 18, 9, 0);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
      drawWalker(g, w * 0.2, hz + 10, 0.55, t);
      break;
    }
    case "quarry": {
      g.strokeStyle = P.ink;
      g.lineWidth = 1.2;
      for (let i = 0; i < 5; i++) {
        const y = hz + 20 + i * 22;
        g.beginPath();
        g.moveTo(w * 0.35 + i * 30, y);
        g.lineTo(w * 0.8 - i * 26, y);
        g.lineTo(w * 0.8 - i * 26 - 10, y + 22);
        g.stroke();
      }
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(w * 0.42, h);
      g.lineTo(w * 0.46, hz - 70);
      g.lineTo(w * 0.62, hz - 58);
      g.moveTo(w * 0.62, hz - 58);
      g.lineTo(w * 0.62, hz - 10 + Math.sin(t) * 3);
      g.stroke();
      g.fillStyle = P.red;
      g.fillRect(w * 0.73, hz - 30, 18, 10);
      g.beginPath();
      g.moveTo(w * 0.73, hz - 30);
      g.lineTo(w * 0.73, hz + 30);
      g.stroke();
      break;
    }
    case "spring": {
      water(g, w * 0.25, w * 0.75, hz + 50, hz + 120, 2);
      reeds(g, w * 0.22, w * 0.36, hz + 60, 3);
      reeds(g, w * 0.64, w * 0.8, hz + 64, 4);
      for (let i = 0; i < 3; i++) {
        const r = ((t * 14 + i * 20) % 60) + 4;
        g.strokeStyle = `rgba(111,143,146,${1 - r / 64})`;
        g.beginPath();
        g.ellipse(w * 0.5, hz + 84, r, r * 0.3, 0, 0, Math.PI * 2);
        g.stroke();
      }
      break;
    }
    case "village": {
      tree(g, w * 0.32, hz + 70, 2.6);
      hut(g, w * 0.5, hz + 70, 54, 36);
      hut(g, w * 0.6, hz + 60, 40, 28);
      hut(g, w * 0.68, hz + 74, 60, 34);
      for (let i = 0; i < 7; i++) figure(g, w * 0.42 + i * 16, hz + 110, 0.9, false);
      break;
    }
    case "marsh": {
      water(g, 0, w, hz + 50, h, 5);
      reeds(g, 0, w * 0.4, hz + 80, 6);
      reeds(g, w * 0.55, w, hz + 96, 7);
      reeds(g, w * 0.2, w * 0.7, hz + 150, 8);
      break;
    }
    case "road": {
      g.strokeStyle = P.ink;
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(w * 0.1, h);
      g.quadraticCurveTo(w * 0.45, hz + 60, w * 0.52, hz + 20);
      g.moveTo(w * 0.36, h);
      g.quadraticCurveTo(w * 0.55, hz + 60, w * 0.56, hz + 20);
      g.stroke();
      for (const fx of [0.3, 0.68, 0.74]) {
        g.beginPath();
        g.moveTo(w * fx, hz + 10);
        g.lineTo(w * fx, hz - 40);
        g.stroke();
        g.fillStyle = P.red;
        g.beginPath();
        g.moveTo(w * fx, hz - 40);
        g.lineTo(w * fx + 20 + Math.sin(t * 3 + fx * 9) * 3, hz - 34);
        g.lineTo(w * fx, hz - 28);
        g.fill();
      }
      break;
    }
    case "camp": {
      drawWalker(g, w * 0.5, hz + 30, 0.7, 0, true);
      const fx = w * 0.3;
      const fy = hz + 140;
      for (let i = 0; i < 5; i++) {
        const fl = 14 + Math.sin(t * 9 + i * 2) * 5;
        g.fillStyle = i % 2 ? P.ochre : P.red;
        g.beginPath();
        g.moveTo(fx - 8 + i * 4, fy);
        g.quadraticCurveTo(fx - 6 + i * 4, fy - fl, fx - 2 + i * 4, fy - fl * 1.3);
        g.quadraticCurveTo(fx + i * 4, fy - fl * 0.5, fx + 2 + i * 4, fy);
        g.fill();
      }
      for (let i = 0; i < 6; i++) figure(g, fx - 60 + i * 24 + (i > 2 ? 40 : 0), fy + 10, 1, false);
      break;
    }
    case "river": {
      water(g, 0, w, hz + 70, hz + 150, 9);
      g.strokeStyle = P.ink;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(w * 0.1, hz + 70);
      g.lineTo(w * 0.42, hz + 76);
      g.moveTo(w * 0.52, hz + 80);
      g.lineTo(w * 0.9, hz + 70);
      for (let x = 0.14; x < 0.9; x += 0.08) {
        if (x > 0.4 && x < 0.54) continue;
        g.moveTo(w * x, hz + 74);
        g.lineTo(w * x, hz + 140);
      }
      g.stroke();
      break;
    }
    case "cliff": {
      g.fillStyle = P.paperDeep;
      g.strokeStyle = P.ink;
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(w * 0.55, h);
      g.lineTo(w * 0.6, hz - 10);
      g.lineTo(w, hz - 30);
      g.lineTo(w, h);
      g.closePath();
      g.fill();
      g.stroke();
      g.lineWidth = 0.7;
      for (let y = hz; y < h; y += 7) {
        g.beginPath();
        g.moveTo(w * 0.6 - (y - hz) * 0.05, y);
        g.lineTo(w * 0.6 - (y - hz) * 0.05 + 40 + hash2(y, 1) * 40, y + 4);
        g.stroke();
      }
      break;
    }
    case "pass": {
      for (let i = 0; i < 6; i++) {
        const px = w * (0.15 + i * 0.14);
        const ph = 80 + hash2(i, 9) * 90;
        g.fillStyle = P.tide;
        g.strokeStyle = P.tideEdge;
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(px - 26, hz + 60);
        g.lineTo(px, hz + 60 - ph);
        g.lineTo(px + 22, hz + 60);
        g.closePath();
        g.fill();
        g.stroke();
        g.beginPath();
        g.moveTo(px, hz + 60 - ph);
        g.lineTo(px - 4, hz + 60);
        g.stroke();
      }
      break;
    }
    case "forest": {
      for (let i = 0; i < 11; i++) tree(g, w * (0.05 + i * 0.09), hz + 90 + (i % 3) * 14, 1.6 + hash2(i, 2) * 0.8, true);
      for (let i = 0; i < 7; i++) figure(g, w * (0.12 + i * 0.12), hz + 130 + (i % 2) * 10, 1.2, true);
      break;
    }
  }
  if (night) {
    g.fillStyle = "rgba(20,16,12,0.18)";
    g.fillRect(0, 0, w, h);
  }
}

export function drawTitleArt(g: G, w: number, h: number, t: number) {
  fillPaper(g, w, h);
  g.strokeStyle = "rgba(92,81,68,0.16)";
  g.lineWidth = 0.8;
  const cx = w * 0.62;
  const cy = h * 0.55;
  for (let k = 1; k < 18; k++) {
    g.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.06) {
      const r = k * 34 + (noise1(a * 3 + k, 5) - 0.5) * 40 + Math.sin(a * 2 + k) * 8;
      const x = cx + Math.cos(a) * r * 1.3;
      const y = cy + Math.sin(a) * r * 0.8;
      if (a === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  const tall = h > w * 1.2;
  const front = w * ((tall ? 0.97 : 0.86) - ((t * 0.004) % 0.08));
  g.save();
  g.beginPath();
  g.moveTo(w, 0);
  for (let y = 0; y <= h; y += 10) g.lineTo(front - noise1(y / 60, 3) * (tall ? 50 : 90) - Math.sin(y * 0.02 + t * 0.3) * 6, y);
  g.lineTo(w, h);
  g.closePath();
  g.fillStyle = P.tide;
  g.fill();
  g.strokeStyle = P.tideEdge;
  g.lineWidth = 1.4;
  g.stroke();
  g.clip();
  g.strokeStyle = "rgba(141,156,161,0.4)";
  g.lineWidth = 0.8;
  for (let i = 0; i < 260; i++) {
    const x = w * 0.6 + hash2(i, 1) * w * 0.4;
    const y = hash2(i, 2) * h;
    const a = hash2(i, 3) * Math.PI;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * 10, y + Math.sin(a) * 10);
    g.stroke();
  }
  g.restore();
  if (tall) drawWalker(g, w * 0.48, h * 0.3, Math.min(0.6, w / 720), t);
  else drawWalker(g, w * 0.7, h * 0.66, Math.min(0.95, w / 1600), t);
  g.strokeStyle = P.red;
  g.lineWidth = 1.2;
  g.setLineDash([6, 5]);
  g.beginPath();
  g.moveTo(w * 0.04, h * 0.9);
  g.lineTo(w * 0.04, h * 0.1);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = P.ink2;
  g.font = `14px ${MINCHO}`;
  g.fillText("西", w * 0.04 - 7, h * 0.08);
}
