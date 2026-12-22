import { part } from "../data/parts.ts";
import type { PartState, Slot } from "../core/types.ts";
import { P, hash2 } from "./palette.ts";

export type FrameStyle = "ally" | "raider" | "white" | "beast";

const STYLE: Record<FrameStyle, { fill: string; stroke: string; shade: string; accent: string }> = {
  ally: { fill: "#f2ecda", stroke: P.ink, shade: "rgba(42,36,28,0.55)", accent: P.ochre },
  raider: { fill: "#e9cdbd", stroke: "#6e2519", shade: "rgba(110,37,25,0.55)", accent: P.red },
  white: { fill: "#dde5e4", stroke: "#33464d", shade: "rgba(51,70,77,0.5)", accent: "#33464d" },
  beast: { fill: "#f4f3ee", stroke: "#4d5d62", shade: "rgba(77,93,98,0.5)", accent: "#4d5d62" },
};

type Parts = Partial<Record<Slot, PartState>>;

function setLine(g: CanvasRenderingContext2D, w: number) {
  g.lineWidth = w;
  g.lineJoin = "round";
  g.lineCap = "round";
}

function body(
  g: CanvasRenderingContext2D,
  st: (typeof STYLE)[FrameStyle],
  broken: boolean,
  damaged: boolean,
  path: () => void,
  lw: number,
) {
  path();
  if (broken) {
    g.setLineDash([lw * 2, lw * 2]);
    g.strokeStyle = st.shade;
    g.stroke();
    g.setLineDash([]);
    return;
  }
  g.fillStyle = st.fill;
  g.fill();
  if (damaged) {
    g.save();
    path();
    g.clip();
    g.strokeStyle = st.shade;
    g.lineWidth = lw * 0.6;
    g.beginPath();
    for (let i = -6; i < 6; i++) {
      g.moveTo(i * lw * 3, -40);
      g.lineTo(i * lw * 3 + 40, 40);
    }
    g.stroke();
    g.restore();
    path();
  }
  g.strokeStyle = st.stroke;
  g.stroke();
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.beginPath();
  g.moveTo(x + w * 0.15, y);
  g.lineTo(x + w, y);
  g.lineTo(x + w, y + h);
  g.lineTo(x, y + h);
  g.lineTo(x, y + h * 0.2);
  g.closePath();
}

function state(p: PartState | undefined): { has: boolean; broken: boolean; damaged: boolean } {
  if (!p) return { has: false, broken: false, damaged: false };
  const max = part(p.def).armor;
  return { has: true, broken: p.hp <= 0, damaged: p.hp > 0 && p.hp < max * 0.5 };
}

export function drawFrame(
  g: CanvasRenderingContext2D,
  parts: Parts,
  style: FrameStyle,
  cx: number,
  cy: number,
  R: number,
  facing: number,
  t = 0,
) {
  const st = STYLE[style];
  const lw = Math.max(1, R * 0.07);
  g.save();
  g.translate(cx, cy);
  g.rotate(facing);
  setLine(g, lw);

  if (style === "beast") {
    drawBeast(g, parts, st, R, lw, t);
    g.restore();
    return;
  }
  if (parts.core && part(parts.core.def).id === "core_serpent") {
    drawSerpent(g, parts, st, R, lw, t);
    g.restore();
    return;
  }

  const legs = parts.legs;
  const ls = state(legs);
  if (ls.has) {
    const d = part(legs!.def).id;
    const feet: [number, number, number, number][] =
      d === "legs_quad"
        ? [
            [0.45, -0.62, 0.42, 0.26],
            [0.45, 0.36, 0.42, 0.26],
            [-0.85, -0.62, 0.42, 0.26],
            [-0.85, 0.36, 0.42, 0.26],
          ]
        : d === "legs_serpent"
          ? [-0.9, -0.5, -0.1, 0.3].flatMap((x) => [
              [x, -0.72, 0.26, 0.2] as [number, number, number, number],
              [x, 0.52, 0.26, 0.2] as [number, number, number, number],
            ])
          : d === "legs_light"
            ? [
                [-0.25, -0.52, 0.62, 0.2],
                [-0.38, 0.32, 0.62, 0.2],
              ]
            : [
                [-0.3, -0.56, 0.72, 0.26],
                [-0.42, 0.3, 0.72, 0.26],
              ];
    for (const [x, y, w, h] of feet) body(g, st, ls.broken, ls.damaged, () => rr(g, x * R, y * R, w * R, h * R), lw);
  }

  const back = parts.back;
  const bs = state(back);
  if (bs.has) {
    const d = part(back!.def);
    if (d.tideCall) {
      body(
        g,
        st,
        bs.broken,
        bs.damaged,
        () => {
          g.beginPath();
          g.moveTo(-0.3 * R, -0.12 * R);
          g.lineTo(-1.25 * R, -0.62 * R);
          g.lineTo(-1.05 * R, -0.2 * R);
          g.lineTo(-1.4 * R, 0);
          g.lineTo(-1.05 * R, 0.2 * R);
          g.lineTo(-1.25 * R, 0.62 * R);
          g.lineTo(-0.3 * R, 0.12 * R);
          g.closePath();
        },
        lw,
      );
      if (!bs.broken) {
        g.strokeStyle = P.red;
        g.lineWidth = lw * 0.8;
        g.beginPath();
        g.moveTo(-0.5 * R, 0);
        g.lineTo(-1.25 * R, 0);
        g.stroke();
        setLine(g, lw);
      }
    } else if (d.mp) {
      body(g, st, bs.broken, bs.damaged, () => rr(g, -0.95 * R, -0.36 * R, 0.4 * R, 0.24 * R), lw);
      body(g, st, bs.broken, bs.damaged, () => rr(g, -0.95 * R, 0.12 * R, 0.4 * R, 0.24 * R), lw);
    } else if (d.id === "back_banner") {
      body(g, st, bs.broken, bs.damaged, () => rr(g, -0.7 * R, -0.12 * R, 0.24 * R, 0.24 * R), lw);
      if (!bs.broken) {
        g.beginPath();
        g.moveTo(-0.58 * R, 0);
        g.lineTo(-1.5 * R, -0.1 * R);
        g.stroke();
        g.fillStyle = P.red;
        g.beginPath();
        const wave = Math.sin(t * 3) * 0.06 * R;
        g.moveTo(-1.5 * R, -0.1 * R);
        g.lineTo(-1.1 * R, -0.08 * R + wave);
        g.lineTo(-1.32 * R, -0.5 * R + wave);
        g.closePath();
        g.fill();
        g.stroke();
      }
    } else if (d.tideSight) {
      body(g, st, bs.broken, bs.damaged, () => rr(g, -0.85 * R, -0.25 * R, 0.4 * R, 0.5 * R), lw);
      if (!bs.broken) {
        g.beginPath();
        g.moveTo(-0.65 * R, 0);
        g.lineTo(-1.05 * R, -0.45 * R);
        g.stroke();
        g.beginPath();
        g.arc(-1.05 * R, -0.45 * R, 0.08 * R, 0, Math.PI * 2);
        g.stroke();
      }
    } else {
      body(g, st, bs.broken, bs.damaged, () => rr(g, -0.95 * R, -0.34 * R, 0.5 * R, 0.68 * R), lw);
      if (!bs.broken) {
        g.beginPath();
        g.moveTo(-0.95 * R, 0);
        g.lineTo(-0.45 * R, 0);
        g.stroke();
      }
    }
  }

  for (const side of ["armL", "armR"] as Slot[]) {
    const p = parts[side];
    const s = state(p);
    if (!s.has) continue;
    const sy = side === "armL" ? -1 : 1;
    const d = part(p!.def);
    const y0 = sy * 0.62 * R;
    body(g, st, s.broken, s.damaged, () => rr(g, -0.22 * R, y0 - 0.16 * R, 0.42 * R, 0.32 * R), lw);
    if (s.broken) continue;
    const w = d.weapon;
    if (d.shield) {
      body(
        g,
        st,
        false,
        s.damaged,
        () => {
          g.beginPath();
          g.moveTo(0.25 * R, y0 - sy * 0.5 * R);
          g.quadraticCurveTo(0.85 * R, y0 + sy * 0.05 * R, 0.25 * R, y0 + sy * 0.45 * R);
          g.lineTo(0.12 * R, y0 + sy * 0.4 * R);
          g.quadraticCurveTo(0.6 * R, y0, 0.12 * R, y0 - sy * 0.45 * R);
          g.closePath();
        },
        lw,
      );
    } else if (w?.melee && d.id === "arm_serpentL") {
      g.strokeStyle = st.stroke;
      for (let i = 0; i < 5; i++) {
        const x = -0.2 * R - i * 0.28 * R;
        const yy = y0 + Math.sin(t * 2 + i) * 0.08 * R + sy * i * 0.1 * R;
        body(g, st, false, s.damaged, () => rr(g, x - 0.12 * R, yy - 0.12 * R, 0.24 * R, 0.24 * R), lw);
      }
    } else if (w?.melee && w.max >= 2) {
      g.strokeStyle = st.stroke;
      g.beginPath();
      g.moveTo(0.1 * R, y0);
      g.lineTo(1.45 * R, y0 - sy * 0.05 * R);
      g.stroke();
      g.beginPath();
      g.moveTo(1.45 * R, y0 - sy * 0.05 * R);
      g.lineTo(1.25 * R, y0 - sy * 0.15 * R);
      g.lineTo(1.25 * R, y0 + sy * 0.05 * R);
      g.closePath();
      g.fillStyle = st.stroke;
      g.fill();
    } else if (w?.melee && d.id === "arm_hook") {
      g.strokeStyle = st.stroke;
      g.beginPath();
      g.moveTo(0.15 * R, y0);
      g.lineTo(0.6 * R, y0);
      g.arc(0.6 * R, y0 - sy * 0.15 * R, 0.15 * R, (Math.PI / 2) * sy, (-Math.PI / 2) * sy, sy < 0);
      g.stroke();
    } else if (w?.melee) {
      g.strokeStyle = st.stroke;
      g.beginPath();
      g.moveTo(0.15 * R, y0);
      g.quadraticCurveTo(0.8 * R, y0 - sy * 0.05 * R, 1.15 * R, y0 - sy * 0.22 * R);
      g.stroke();
      g.lineWidth = lw * 0.5;
      g.beginPath();
      g.moveTo(0.2 * R, y0 + sy * 0.06 * R);
      g.quadraticCurveTo(0.8 * R, y0 + sy * 0.02 * R, 1.12 * R, y0 - sy * 0.15 * R);
      g.stroke();
      setLine(g, lw);
    } else if (w) {
      const sniper = w.min >= 3;
      const len = sniper ? 1.7 : w.heavy ? 1.35 : w.pull ? 1.05 : w.max >= 6 ? 1.15 : 0.8;
      const thick = sniper ? 0.08 : w.heavy ? 0.2 : w.max <= 3 ? 0.18 : 0.1;
      body(g, st, false, false, () => rr(g, 0.15 * R, y0 - thick * R * 0.5, len * R, thick * R), lw);
      if (w.max <= 3 && !w.pull) {
        g.beginPath();
        g.moveTo((0.15 + len) * R, y0 - thick * R);
        g.lineTo((0.15 + len) * R, y0 + thick * R);
        g.stroke();
      }
      if (w.pull) {
        g.beginPath();
        g.moveTo((0.15 + len) * R, y0);
        g.lineTo((0.35 + len) * R, y0);
        g.moveTo((0.25 + len) * R, y0 - 0.1 * R);
        g.lineTo((0.38 + len) * R, y0);
        g.lineTo((0.25 + len) * R, y0 + 0.1 * R);
        g.stroke();
      }
    }
  }

  const core = parts.core;
  const cs = state(core);
  if (cs.has) {
    const big = part(core!.def).id === "core_serpent" ? 1.2 : 1;
    const shape = () => {
      g.beginPath();
      const n = 6;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.PI / 6;
        const rx = 0.58 * R * big * (i === 0 || i === 5 ? 1.1 : 1);
        const x = Math.cos(a) * rx;
        const y = Math.sin(a) * 0.5 * R * big;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
    };
    body(g, st, cs.broken, cs.damaged, shape, lw);
    if (!cs.broken) {
      g.strokeStyle = st.stroke;
      g.lineWidth = lw * 0.7;
      g.beginPath();
      g.moveTo(0.1 * R, -0.22 * R);
      g.lineTo(0.38 * R, 0);
      g.lineTo(0.1 * R, 0.22 * R);
      g.stroke();
      g.fillStyle = st.shade;
      g.beginPath();
      g.moveTo(-0.45 * R * big, -0.28 * R * big);
      g.lineTo(-0.2 * R, -0.42 * R * big);
      g.lineTo(-0.2 * R, 0.42 * R * big);
      g.lineTo(-0.45 * R * big, 0.28 * R * big);
      g.closePath();
      g.fill();
    }
  }
  g.restore();
}

function drawSerpent(g: CanvasRenderingContext2D, parts: Parts, st: (typeof STYLE)[FrameStyle], R: number, lw: number, t: number) {
  const cs = state(parts.core);
  const ls = state(parts.legs);
  const bs = state(parts.back);
  const tail = state(parts.armL);
  const fang = state(parts.armR);
  const segs = 5;
  const pts: [number, number, number][] = [];
  for (let i = 0; i < segs; i++) {
    const x = (0.75 - i * 0.42) * R;
    const y = Math.sin(t * 1.4 - i * 0.9) * 0.14 * R * (0.3 + i / segs);
    const r = R * (i === 0 ? 0.36 : 0.34 - i * 0.03);
    pts.push([x, y, r]);
  }
  if (ls.has) {
    g.strokeStyle = ls.broken ? st.shade : st.stroke;
    g.lineWidth = lw * 0.8;
    if (ls.broken) g.setLineDash([lw * 2, lw * 2]);
    for (let i = 1; i < segs; i++) {
      const [x, y, r] = pts[i]!;
      for (const side of [-1, 1]) {
        const step = Math.sin(t * 5 + i * 1.7 + side) * 0.06 * R;
        g.beginPath();
        g.moveTo(x, y + side * r * 0.8);
        g.lineTo(x + 0.06 * R + step, y + side * (r + 0.2 * R));
        g.lineTo(x - 0.04 * R + step, y + side * (r + 0.36 * R));
        g.stroke();
      }
    }
    g.setLineDash([]);
  }
  if (tail.has) {
    const [x, y, r] = pts[segs - 1]!;
    body(
      g,
      st,
      tail.broken,
      tail.damaged,
      () => {
        g.beginPath();
        g.moveTo(x - r * 0.4, y - r * 0.6);
        g.lineTo(x - 0.75 * R, y + Math.sin(t * 2) * 0.15 * R);
        g.lineTo(x - r * 0.4, y + r * 0.6);
        g.closePath();
      },
      lw,
    );
  }
  for (let i = segs - 1; i >= 0; i--) {
    const [x, y, r] = pts[i]!;
    body(
      g,
      st,
      cs.broken,
      cs.damaged,
      () => {
        g.beginPath();
        const n = 6;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + Math.PI / 6;
          const px = x + Math.cos(a) * r * (i === 0 ? 1.25 : 0.9);
          const py = y + Math.sin(a) * r;
          if (k === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
      },
      lw,
    );
  }
  if (fang.has) {
    const [x, y, r] = pts[0]!;
    g.strokeStyle = fang.broken ? st.shade : st.stroke;
    g.lineWidth = lw * 1.1;
    if (fang.broken) g.setLineDash([lw * 2, lw * 2]);
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(x + r * 0.9, y + side * r * 0.45);
      g.lineTo(x + r * 1.7, y + side * r * 0.2);
      g.stroke();
    }
    g.setLineDash([]);
  }
  if (bs.has) {
    const [x, y] = pts[1]!;
    body(
      g,
      st,
      bs.broken,
      bs.damaged,
      () => {
        g.beginPath();
        g.moveTo(x + 0.08 * R, y - 0.1 * R);
        g.quadraticCurveTo(x - 0.1 * R, y - 0.55 * R, x - 0.42 * R, y - 0.72 * R);
        g.quadraticCurveTo(x - 0.16 * R, y - 0.42 * R, x - 0.1 * R, y + 0.06 * R);
        g.closePath();
      },
      lw,
    );
    if (!bs.broken) {
      g.strokeStyle = P.red;
      g.lineWidth = lw * 0.8;
      g.beginPath();
      g.arc(x, y - 0.02 * R, 0.09 * R, 0, Math.PI * 2);
      g.stroke();
    }
  }
}

function drawBeast(g: CanvasRenderingContext2D, parts: Parts, st: (typeof STYLE)[FrameStyle], R: number, lw: number, t: number) {
  const cs = state(parts.core);
  const claws = state(parts.armL);
  const legs = state(parts.legs);
  if (legs.has && !legs.broken) {
    g.strokeStyle = st.stroke;
    for (const [x, y] of [
      [0.3, -0.55],
      [0.3, 0.55],
      [-0.4, -0.5],
      [-0.4, 0.5],
    ] as const) {
      g.beginPath();
      g.moveTo(x * 0.5 * R, y * 0.5 * R);
      g.lineTo(x * R + Math.sin(t * 6 + x * 9) * 0.05 * R, y * R);
      g.stroke();
    }
  }
  body(
    g,
    st,
    cs.broken,
    cs.damaged,
    () => {
      g.beginPath();
      const n = 14;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const spike = i % 2 === 0 ? 1 : 0.72;
        const r = R * 0.55 * spike * (1 + hash2(i, 5) * 0.15);
        const x = Math.cos(a) * r * 1.15;
        const y = Math.sin(a) * r * 0.85;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
    },
    lw,
  );
  if (claws.has && !claws.broken) {
    g.strokeStyle = st.stroke;
    for (const k of [-1, 0, 1]) {
      g.beginPath();
      g.moveTo(0.5 * R, k * 0.15 * R);
      g.lineTo(0.95 * R, k * 0.28 * R);
      g.stroke();
    }
  }
  g.fillStyle = P.red;
  g.beginPath();
  g.arc(0.3 * R, -0.12 * R, 0.06 * R, 0, Math.PI * 2);
  g.arc(0.3 * R, 0.12 * R, 0.06 * R, 0, Math.PI * 2);
  g.fill();
}

export function drawFoot(g: CanvasRenderingContext2D, cx: number, cy: number, R: number, t: number) {
  g.save();
  g.translate(cx, cy);
  setLine(g, Math.max(1, R * 0.08));
  g.strokeStyle = P.ink;
  g.fillStyle = "#f2ecda";
  const bob = Math.sin(t * 8) * R * 0.04;
  g.beginPath();
  g.arc(0, -R * 0.42 + bob, R * 0.16, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(-R * 0.22, R * 0.3);
  g.lineTo(0, -R * 0.22 + bob);
  g.lineTo(R * 0.22, R * 0.3);
  g.closePath();
  g.fill();
  g.stroke();
  g.strokeStyle = P.ochre;
  g.beginPath();
  g.arc(0, 0, R * 0.62, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

export function styleFor(side: "ally" | "enemy", ai?: string): FrameStyle {
  if (side === "ally") return "ally";
  if (ai === "beast") return "beast";
  if (ai === "keeper" || ai === "boss") return "white";
  return "raider";
}
