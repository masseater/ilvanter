import { audio } from "../../audio/audio.ts";
import {
  BEAM_HOLD,
  canCobble,
  canTravel,
  cobble,
  consumption,
  muster,
  shellsNeeded,
  shellsPossible,
  echoOf,
  echoNotes,
  crewRepair,
  fmtDays,
  deployable,
  frameStats,
  operable,
  holdCapacity,
  holdWeight,
  partByUid,
  passDanger,
  passNotes,
  sortieWarning,
  trailWarning,
  tidePerDay,
  battlePress,
  fieldMission,
  travelDays,
  type Campaign,
  type FrameBuild,
} from "../../core/campaign.ts";
import { backToHub, deploy, doomed, leaveResult, travel } from "../../core/flow.ts";
import { cycleLabel, nextCycle, sceneFight } from "../../core/story.ts";
import { readHead, readSave, sameRun, type SaveSlot } from "../../core/save.ts";
import type { MissionDef } from "../../core/types.ts";
import { tidePlanNote } from "../../core/battle.ts";
import { mission } from "../../data/missions.ts";
import { ENEMIES, part } from "../../data/parts.ts";
import { ROUTE, node, type RouteNode } from "../../data/route.ts";
import { UNIT, X1, labelSide, narrowX, placeLabels, widePos, wideX } from "../../render/mapLabels.ts";
import { MINCHO, GOTHIC, P, hash2 } from "../../render/palette.ts";
import { fillPaper, hatch, inkCircle } from "../../render/paper.ts";
import { drawScenery } from "../../render/scenery.ts";
import type { App, Screen } from "../app.ts";
import { h, seal } from "../dom.ts";
import { frameCanvas, statusStrip } from "./hub.ts";

const KIND_MARK: Record<RouteNode["kind"], string> = {
  camp: "営",
  ruin: "跡",
  water: "水",
  village: "村",
  battle: "戦",
  hazard: "崖",
  end: "森",
};

function arrivalMargin(c: Campaign, to: string) {
  const days = travelDays(c, to);
  const tideAfter = c.tide + days * tidePerDay(c);
  return { days, margin: (node(to).x - tideAfter) / tidePerDay(c) };
}

function aheadMargin(c: Campaign, to: string): number | null {
  const n = node(to);
  const rate = tidePerDay(c);
  const first = travelDays(c, to);
  const outs = n.next.filter((x) => !node(x).secret || c.cycle >= 2);
  if (!outs.length) return null;
  return Math.max(...outs.map((x) => (node(x).x - c.tide) / rate - first - (node(x).days ?? 1)));
}

function routeTags(c: Campaign, id: string): string {
  const n = node(id);
  const tags = [{ must: "戦いあり", may: "戦うか選べる", none: "戦いなし" }[sceneFight(n.scene)]];
  if (n.sortie) tags.push("寄り道あり");
  const ahead = aheadMargin(c, id);
  if (ahead !== null) tags.push(ahead < 0 ? "その先で潮に追いつかれる" : `その先、潮まで最大${fmtDays(ahead)}日`);
  return tags.join("　");
}

export function routeScreen(app: App): Screen {
  const c = app.c!;
  let sel: string | null = null;
  let hoverNode: string | null = null;
  let side: HTMLElement;
  let topEl: HTMLElement;
  const NX0 = Math.min(c.tide, node(c.node).x) - 0.55;
  let scrollY = -1;
  const mapBox = () => {
    const top = topEl ? topEl.getBoundingClientRect().bottom : 120;
    const bottom = side ? side.getBoundingClientRect().top : app.h - 150;
    return { top, bottom };
  };
  const maxScroll = () => {
    const { top, bottom } = mapBox();
    return Math.max(0, UNIT * (X1 - NX0) + 40 - (bottom - top));
  };
  const clampScroll = (v: number) => Math.min(maxScroll(), Math.max(0, v));
  const tideX = (t: number) => {
    if (app.narrow) {
      if (scrollY < 0) scrollY = clampScroll(UNIT * (node(c.node).x - NX0) - 90);
      return mapBox().top + 30 + UNIT * (t - NX0) - scrollY;
    }
    return wideX(app.w, t);
  };
  const pos = (n: RouteNode) => {
    if (app.narrow) return { x: narrowX(app.w, n), y: tideX(n.x) };
    return widePos(app.w, app.h, n);
  };
  const options = () => node(c.node).next.filter((n) => canTravel(c, n));

  const short = shellsPossible(c) < shellsNeeded(c);
  const shortNote = () =>
    short ? [h("p", { class: "warn" }, `組める殻は${shellsPossible(c)}機。甲板へ戻れば、母脚の梁から殻を組める。`)] : [];
  const renderSide = () => {
    const id = sel ?? hoverNode;
    const opts = options();
    if (!id && app.narrow) {
      side.replaceChildren(
        h("p", { class: "muted" }, "黄の輪の場所を押すと、日数と潮の差が出る。上の白は潮、斜線は明日の潮。"),
        ...shortNote(),
        h(
          "button",
          {
            class: "btn",
            onclick: () => {
              backToHub(c);
              app.sync();
            },
          },
          "甲板へ戻る",
        ),
      );
      return;
    }
    if (!id) {
      side.replaceChildren(
        h("h2", null, "行路"),
        h("p", { class: "muted" }, "西へ。次に向かう場所を地図から選ぶ。"),
        h(
          "ul",
          { class: "route-opts" },
          opts.map((o) => {
            const n = node(o);
            const { days, margin } = arrivalMargin(c, o);
            return h(
              "li",
              {
                onclick: () => {
                  sel = o;
                  audio.play("click");
                  renderSide();
                },
              },
              h("b", null, n.label),
              h("small", null, margin < 0 ? `${days}日　着く前に潮に追いつかれる` : `${days}日　着いた時、潮まであと${fmtDays(margin)}日`),
              h("small", { class: "tags" }, routeTags(c, o)),
            );
          }),
        ),
        ...shortNote(),
        h(
          "button",
          {
            class: "btn",
            onclick: () => {
              backToHub(c);
              app.sync();
            },
          },
          "甲板へ戻る",
        ),
      );
      return;
    }
    const n = node(id);
    const reachable = opts.includes(id);
    const { days, margin } = arrivalMargin(c, id);
    const fight = sceneFight(n.scene);
    const eats = days * consumption(c);
    side.replaceChildren(
      ...[
        h("p", { class: "kicker" }, KIND_MARK[n.kind]),
        h("h2", null, n.label),
        h("p", null, n.hint),
        reachable
          ? h(
              "dl",
              null,
              h("dt", null, "かかる日数"),
              h("dd", null, `${days}日${holdWeight(c) > holdCapacity(c) ? "（重すぎて1日余計）" : ""}`),
              h("dt", null, "糧"),
              h(
                "dd",
                null,
                `${c.res.provisions} → ${Math.max(0, c.res.provisions - eats)}${eats > c.res.provisions ? `（${eats}要る。足りず、人が降りる）` : ""}`,
              ),
              h("dt", null, "着いた時の潮"),
              h("dd", { class: margin <= 1 ? "bad" : "" }, margin < 0 ? "追いつかれる" : `あと${fmtDays(margin)}日`),
              h("dt", null, "その先"),
              h("dd", null, routeTags(c, id)),
            )
          : h("p", { class: "muted" }, id === c.node ? "今いる場所" : c.visited.includes(id) ? "通ってきた場所" : "ここからは行けない"),
        n.id === "pass" && reachable && margin >= 0 && passDanger(c, days)
          ? h("p", { class: "bad ends" }, "着いた時の潮が近い。白蛇の角を折らずに峠を抜けると、潮に追いつかれて渡りが終わる。")
          : null,
        fight !== "none" && reachable ? h("p", { class: "note" }, fight === "must" ? "戦いがある。" : "戦うか、避けるかを選べる。") : null,
        ...(fight !== "none" && reachable ? shortNote() : []),
        reachable
          ? h(
              "button",
              {
                class: "btn primary",
                onclick: () => {
                  audio.play("step");
                  const notes = travel(c, id);
                  for (const t of notes) app.toast(t, "warn");
                  app.sync();
                },
              },
              margin < 0 ? "それでも向かう" : "向かう",
            )
          : null,
        h(
          "button",
          {
            class: "btn",
            onclick: () => {
              sel = null;
              renderSide();
            },
          },
          "戻る",
        ),
      ].filter((x): x is NonNullable<typeof x> => !!x),
    );
  };

  const hitNode = (x: number, y: number) => {
    for (const n of ROUTE) {
      if (n.secret && c.cycle < 2) continue;
      const p = pos(n);
      if (Math.hypot(p.x - x, p.y - y) < (app.narrow ? 30 : 26)) return n.id;
    }
    return null;
  };

  return {
    mood: "route",
    mount(_app, el) {
      el.className = "route-screen";
      topEl = h("header", { class: "hub-top" }, statusStrip(c));
      side = h("aside", { class: "route-side" });
      const hit = h("div", { class: "route-hit" });
      hit.addEventListener("pointermove", (e) => {
        const id = hitNode(e.clientX, e.clientY);
        if (id !== hoverNode) {
          hoverNode = id;
          hit.style.cursor = id ? "pointer" : "default";
          if (!sel) renderSide();
        }
      });
      let drag: { y: number; s: number; moved: boolean } | null = null;
      const pick = (e: PointerEvent) => {
        const id = hitNode(e.clientX, e.clientY);
        if (id) {
          sel = id;
          audio.play("click");
          renderSide();
        }
      };
      hit.addEventListener("pointerdown", (e) => {
        if (!app.narrow) return pick(e);
        drag = { y: e.clientY, s: scrollY, moved: false };
        hit.setPointerCapture(e.pointerId);
      });
      hit.addEventListener("pointermove", (e) => {
        if (!drag) return;
        if (Math.abs(e.clientY - drag.y) > 8) drag.moved = true;
        if (drag.moved) scrollY = clampScroll(drag.s - (e.clientY - drag.y));
      });
      const up = (e: PointerEvent) => {
        if (drag && !drag.moved) pick(e);
        drag = null;
      };
      hit.addEventListener("pointerup", up);
      hit.addEventListener("pointercancel", () => (drag = null));
      hit.addEventListener("wheel", (e) => {
        if (app.narrow) scrollY = clampScroll(scrollY + e.deltaY);
      });
      el.append(hit, topEl, side);
      renderSide();
      app.debugRoute = (id) => ({ ...pos(node(id)), ...mapBox() });
    },
    frame(now) {
      const g = app.ctx2d();
      fillPaper(g, app.w, app.h);
      g.strokeStyle = "rgba(92,81,68,0.13)";
      g.lineWidth = 0.7;
      for (let k = 0; k < 26; k++) {
        g.beginPath();
        for (let x = 0; x <= app.w; x += 16) {
          const y = 120 + k * 30 + Math.sin(x * 0.006 + k * 0.7) * 18 + hash2(Math.floor(x / 160), k) * 10;
          if (x === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      }
      g.save();
      if (app.narrow) {
        const { top, bottom } = mapBox();
        g.beginPath();
        g.rect(0, top, app.w, bottom - top);
        g.clip();
      }
      const tx = tideX(c.tide);
      const nextTx = tideX(c.tide + tidePerDay(c));
      g.save();
      g.fillStyle = P.tide;
      g.beginPath();
      if (app.narrow) {
        g.moveTo(0, 0);
        for (let x = 0; x <= app.w; x += 12) g.lineTo(x, tx + Math.sin(x * 0.03 + now * 0.5) * 5 + hash2(x, 1) * 8);
        g.lineTo(app.w, 0);
      } else {
        g.moveTo(app.w, 0);
        for (let y = 0; y <= app.h; y += 12) g.lineTo(tx + Math.sin(y * 0.03 + now * 0.5) * 5 + hash2(y, 1) * 8, y);
        g.lineTo(app.w, app.h);
      }
      g.closePath();
      g.fill();
      g.strokeStyle = P.tideEdge;
      g.lineWidth = 1.5;
      g.stroke();
      g.strokeStyle = P.tideHatch;
      g.lineWidth = 1;
      if (app.narrow) hatch(g, 0, tx, app.w, nextTx - tx, 8, -Math.PI / 4);
      else hatch(g, nextTx, 100, tx - nextTx, app.h - 100, 8, -Math.PI / 4);
      g.restore();
      g.fillStyle = P.ink2;
      g.font = `13px ${GOTHIC}`;
      g.textAlign = "left";
      if (!app.narrow) g.fillText("潮　斜線は明日の潮", Math.min(app.w - 500, nextTx - 150), 108);

      const opts = options();
      for (const n of ROUTE) {
        if (n.secret && c.cycle < 2) continue;
        const a = pos(n);
        for (const to of n.next) {
          const tn = node(to);
          if (tn.secret && c.cycle < 2) continue;
          const z = pos(tn);
          const travelled = c.visited.includes(n.id) && c.visited.includes(to) && c.visited.indexOf(to) === c.visited.indexOf(n.id) + 1;
          g.strokeStyle = travelled ? P.red : n.id === c.node && opts.includes(to) ? P.ink : P.faint;
          g.lineWidth = travelled ? 2.4 : 1.4;
          g.setLineDash(travelled ? [] : [6, 6]);
          g.beginPath();
          g.moveTo(a.x, a.y);
          if (app.narrow) {
            const my = (a.y + z.y) / 2;
            g.bezierCurveTo(a.x, my, z.x, my, z.x, z.y);
          } else {
            const mx = (a.x + z.x) / 2;
            g.bezierCurveTo(mx, a.y, mx, z.y, z.x, z.y);
          }
          g.stroke();
        }
      }
      g.setLineDash([]);
      const shown = ROUTE.filter((n) => !n.secret || c.cycle >= 2);
      g.font = `bold 14px ${MINCHO}`;
      const dys = placeLabels(
        shown.map((n) => ({ ...pos(n), w: g.measureText(n.label).width + 10 })),
        (i) => labelSide(shown[i]!, app.narrow),
      );
      for (const n of shown) {
        const p = pos(n);
        const swallowed = !!c.flags[`swallowed_${n.id}`];
        const here = n.id === c.node;
        const can = opts.includes(n.id);
        const focus = n.id === sel || n.id === hoverNode;
        g.fillStyle = swallowed ? P.tide : "#efe8d4";
        g.strokeStyle = swallowed ? P.tideEdge : can ? P.ink : P.ink2;
        g.lineWidth = can || here ? 2 : 1.2;
        g.beginPath();
        g.arc(p.x, p.y, 19, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        if (can) {
          g.strokeStyle = P.ochre;
          g.lineWidth = 1.6;
          inkCircle(g, p.x, p.y, 25 + Math.sin(now * 3) * 1.5, n.x * 7, 0.15);
        }
        if (focus) {
          g.strokeStyle = P.ink;
          g.lineWidth = 1;
          inkCircle(g, p.x, p.y, 31, 3, 0.1);
        }
        g.fillStyle = here ? P.red : swallowed ? P.tideEdge : P.ink;
        g.font = `bold 17px ${MINCHO}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(KIND_MARK[n.kind], p.x, p.y + 1);
        if (here) {
          g.strokeStyle = P.red;
          g.lineWidth = 2.5;
          g.strokeRect(p.x - 24, p.y - 24, 48, 48);
        }
      }
      shown.forEach((n, i) => {
        const p = pos(n);
        const swallowed = !!c.flags[`swallowed_${n.id}`];
        const focus = n.id === sel || n.id === hoverNode;
        g.font = `${focus ? "bold " : ""}14px ${MINCHO}`;
        const lw = g.measureText(n.label).width + 10;
        const ly = p.y + dys[i]!;
        g.fillStyle = "rgba(232,225,204,0.92)";
        g.fillRect(p.x - lw / 2, ly - 9, lw, 19);
        g.fillStyle = swallowed ? P.tideEdge : P.ink;
        g.fillText(n.label, p.x, ly);
      });
      g.textBaseline = "alphabetic";
      g.fillStyle = P.ink2;
      g.font = `14px ${MINCHO}`;
      g.textAlign = "left";
      if (app.narrow) {
        const { top, bottom } = mapBox();
        const ms = maxScroll();
        if (ms > 0) {
          const vh = bottom - top;
          const th = Math.max(30, (vh * vh) / (vh + ms));
          g.fillStyle = "rgba(92,81,68,0.35)";
          g.fillRect(app.w - 5, top + ((vh - th) * scrollY) / ms, 3, th);
        }
      } else g.fillText("← 西　塩の森", 24, app.h - 24);
      g.restore();
    },
    key(_e, a) {
      if (a === "cancel") {
        if (sel) {
          sel = null;
          renderSide();
        } else {
          backToHub(c);
          app.sync();
        }
        return true;
      }
      return false;
    },
  };
}

function edgeName(m: MissionDef, r: { x: number; y: number }, rot: boolean): string {
  const w = m.map[0]!.length;
  const hh = m.map.length;
  if (r.x <= 0) return rot ? "下の端" : "西の端";
  if (r.x >= w - 1) return rot ? "上の端" : "東の端";
  if (r.y <= 0) return rot ? "左の端" : "北の端";
  if (r.y >= hh - 1) return rot ? "右の端" : "南の端";
  return "盤の中";
}

function drawMissionPreview(cv: HTMLCanvasElement, m: MissionDef, maxW: number, shift: number, rot: boolean) {
  const w = m.map[0]!.length;
  const hh = m.map.length;
  const ts = Math.floor(rot ? Math.min(maxW / hh, 380 / w) : Math.min(maxW / w, 260 / hh));
  const [cw, ch] = rot ? [hh * ts, w * ts] : [w * ts, hh * ts];
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = cw * dpr;
  cv.height = ch * dpr;
  cv.style.width = `${cw}px`;
  cv.style.height = `${ch}px`;
  const g = cv.getContext("2d")!;
  g.scale(dpr, dpr);
  if (rot) {
    g.translate(0, w * ts);
    g.rotate(-Math.PI / 2);
  }
  fillPaper(g, w * ts, hh * ts);
  for (let y = 0; y < hh; y++)
    for (let x = 0; x < w; x++) {
      const ch = m.map[y]![x]!;
      const X = x * ts;
      const Y = y * ts;
      if (ch === "#") {
        g.fillStyle = P.ink2;
        g.fillRect(X + ts * 0.2, Y + ts * 0.2, ts * 0.6, ts * 0.6);
      } else if (ch === ":") {
        g.fillStyle = P.faint;
        g.fillRect(X + ts * 0.3, Y + ts * 0.3, ts * 0.4, ts * 0.4);
      } else if (ch === ",") {
        g.fillStyle = P.olive;
        g.fillRect(X + ts * 0.42, Y + ts * 0.3, ts * 0.16, ts * 0.4);
      } else if (ch === "~" || ch === "w") {
        g.fillStyle = ch === "w" ? P.deep : P.water;
        g.globalAlpha = 0.5;
        g.fillRect(X, Y, ts, ts);
        g.globalAlpha = 1;
      } else if (ch === "P") {
        g.fillStyle = P.tideEdge;
        g.fillRect(X + ts * 0.25, Y + ts * 0.15, ts * 0.5, ts * 0.7);
      } else if (ch === "G") {
        g.fillStyle = P.tide;
        g.fillRect(X + ts * 0.1, Y, ts * 0.8, ts);
        g.strokeStyle = P.tideEdge;
        g.strokeRect(X + ts * 0.1, Y, ts * 0.8, ts);
      } else if (ch === "=") {
        g.fillStyle = "rgba(92,81,68,0.3)";
        g.fillRect(X, Y, ts, ts);
      }
    }
  const start = m.tide.start - shift;
  g.fillStyle = P.tide;
  for (let y = 0; y < hh; y++) {
    const fx = Math.min(w, start);
    g.fillRect(fx * ts, y * ts, (w - fx) * ts, ts);
  }
  g.strokeStyle = P.red;
  g.setLineDash([3, 3]);
  const exit = m.extract === "west" ? Array.from({ length: hh }, (_, y) => ({ x: 0, y })) : m.extract;
  const isExit = (x: number, y: number) => exit.some((e) => e.x === x && e.y === y);
  for (const e of exit) {
    const [l, u] = [e.x * ts + 1, e.y * ts + 1];
    const [rt, d] = [(e.x + 1) * ts - 1, (e.y + 1) * ts - 1];
    g.fillStyle = "rgba(168,50,40,0.1)";
    g.fillRect(e.x * ts, e.y * ts, ts, ts);
    g.beginPath();
    for (const [dx, dy, x1, y1, x2, y2] of [
      [-1, 0, l, u, l, d],
      [1, 0, rt, u, rt, d],
      [0, -1, l, u, rt, u],
      [0, 1, l, d, rt, d],
    ] as const)
      if (!isExit(e.x + dx, e.y + dy)) {
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
      }
    g.stroke();
  }
  g.setLineDash([]);
  for (const a of m.allyStart) {
    g.fillStyle = P.ink;
    g.beginPath();
    g.arc((a.x + 0.5) * ts, (a.y + 0.5) * ts, ts * 0.3, 0, Math.PI * 2);
    g.fill();
  }
  for (const e of m.enemies) {
    g.strokeStyle = P.red;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo((e.x + 0.2) * ts, (e.y + 0.2) * ts);
    g.lineTo((e.x + 0.8) * ts, (e.y + 0.8) * ts);
    g.moveTo((e.x + 0.8) * ts, (e.y + 0.2) * ts);
    g.lineTo((e.x + 0.2) * ts, (e.y + 0.8) * ts);
    g.stroke();
  }
  g.setLineDash([2, 2]);
  for (const r of m.reinforcements ?? []) {
    g.strokeStyle = P.red;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc((Math.min(w - 1, r.x) + 0.5) * ts, (r.y + 0.5) * ts, ts * 0.34, 0, Math.PI * 2);
    g.stroke();
  }
  g.setLineDash([]);
  for (const p of m.pickups) {
    g.strokeStyle = P.ochre;
    g.lineWidth = 2;
    g.strokeRect((p.x + 0.2) * ts, (p.y + 0.2) * ts, ts * 0.6, ts * 0.6);
  }
  g.strokeStyle = P.ink;
  g.lineWidth = 1.2;
  g.strokeRect(0, 0, w * ts, hh * ts);
}

export function deployScreen(app: App): Screen {
  const c = app.c!;
  if (c.stage.t !== "deploy") throw new Error("not deploy");
  const mid = c.stage.mission;
  const m = mission(mid);
  const limit = m.allyStart.length;
  const ready = muster(c);
  const avail = deployable(c);
  const chosen = new Set(avail.slice(0, limit).map((d) => d.frame.id));
  let list: HTMLElement;
  let go: HTMLButtonElement;
  const deployStats = (f: (typeof c.frames)[number]) => {
    const st = frameStats(c, f);
    const core = partByUid(c, f.slots.core);
    const coreMax = core ? part(core.def).armor : 0;
    const warn: string[] = [];
    if (!st.weapons.length) warn.push("腕の武器が無い。体当たりしかできない");
    if (core && core.hp <= coreMax * 0.4) warn.push("胴が危うい");
    return h(
      "span",
      { class: "st" },
      `胴${core?.hp ?? 0}/${coreMax}　歩み${operable(c, f) ? st.mp : "—"}　積載${st.carry}　${st.weapons.join("・") || "武器なし"}`,
      warn.length ? h("em", { class: "red" }, warn.join("。")) : null,
    );
  };
  const render = () => {
    list.replaceChildren(
      ...c.frames.map((f) => {
        const d = avail.find((x) => x.frame.id === f.id);
        const on = chosen.has(f.id);
        const why = d
          ? ""
          : !operable(c, f)
            ? "胴か脚が無い、または胴が壊れている"
            : !f.pilot
              ? "乗り手がいない"
              : c.pilots[f.pilot] && c.pilots[f.pilot]!.injury > 0
                ? `${c.pilots[f.pilot]!.name}は負傷している`
                : "乗り手がいない";
        return h(
          "button",
          {
            class: `deploy-card ${on ? "on" : ""}`,
            disabled: !d,
            onclick: () => {
              if (on) chosen.delete(f.id);
              else if (chosen.size < limit) chosen.add(f.id);
              else {
                audio.play("deny");
                app.toast(`出せるのは${limit}機まで`, "warn");
                return;
              }
              audio.play("click");
              render();
            },
          },
          frameCanvas(c, f, 88),
          h("span", { class: "nm" }, h("b", null, f.name), h("small", null, d ? d.pilot.name : why), d ? deployStats(f) : null),
          h("span", { class: "mark" }, on ? "出る" : ""),
        );
      }),
    );
    go.disabled = chosen.size === 0;
  };
  const field = fieldMission(c, mid);
  const enemyCount = new Map<string, number>();
  for (const e of field.enemies) enemyCount.set(e.type, (enemyCount.get(e.type) ?? 0) + 1);
  const press = battlePress(c, mid);
  const pressNote = tidePlanNote(press);
  const endNote = sortieWarning(c, mid);
  const trailing = trailWarning(c, mid);
  const westExit = m.extract === "west";
  return {
    mood: "hub",
    mount(_app, el) {
      el.className = "deploy-screen";
      const cv = document.createElement("canvas");
      drawMissionPreview(cv, field, Math.min(420, app.w - 32), press.shift, app.narrow);
      list = h("div", { class: "deploy-list" });
      go = h(
        "button",
        {
          class: "btn primary big",
          onclick: () => {
            audio.play("seal");
            deploy(c, [...chosen]);
            app.sync();
          },
        },
        "出撃",
      );
      el.append(
        h(
          "section",
          { class: "brief" },
          h("p", { class: "kicker" }, m.place),
          h("h1", null, m.name),
          m.intro ? h("p", { class: "intro" }, m.intro) : null,
          h("p", { class: "objective" }, seal("的", "red"), m.objective),
          h("div", { class: "preview" }, cv),
          h(
            "p",
            { class: "legend-line" },
            h("span", null, "● 出る位置"),
            h("span", { class: "red" }, "× 敵"),
            field.reinforcements?.length ? h("span", { class: "red" }, "◌ 後から来る") : null,
            h("span", { class: "ochre" }, "□ 荷"),
            h("span", { class: "red" }, westExit ? `${app.narrow ? "下端" : "左端"}の破線　離脱` : "朱の破線　離脱"),
            h("span", null, `${app.narrow ? "上" : "右"}の白　潮`),
            m.map.some((r) => r.includes("G")) ? h("span", null, `${app.narrow ? "下" : "左"}の白い列　塩の門`) : null,
          ),
          h(
            "p",
            { class: "muted" },
            "見えている敵：",
            [...enemyCount.entries()].map(([k, n]) => `${ENEMIES[k]?.name ?? k}×${n}`).join("、"),
          ),
          field.reinforcements?.length
            ? h(
                "p",
                { class: "muted" },
                "後から来るもの：",
                field.reinforcements
                  .map((r) => `第${r.turn}番に${ENEMIES[r.type]?.name ?? r.type}（${edgeName(field, r, app.narrow)}）`)
                  .join("、"),
              )
            : null,
          ...(mid === "pass" ? passNotes(c).map((t) => h("p", { class: t.includes("遅れた。") ? "red" : "muted" }, t)) : []),
          pressNote ? h("p", { class: "red" }, pressNote) : null,
          trailing ? h("p", { class: "muted" }, trailing) : null,
          endNote ? h("p", { class: "red ends" }, endNote) : null,
        ),
        h(
          "section",
          { class: "deploy-pick" },
          h("h2", null, `出す殻　${limit}機まで`),
          ready
            ? null
            : h(
                "div",
                { class: "beam-box" },
                h("p", { class: "warn" }, "出せる殻が一機も無い。"),
                h("p", null, `ジンが母脚の梁を外し、間に合わせの殻を組む。母脚に積める量が${BEAM_HOLD}減る。`),
                h(
                  "button",
                  {
                    class: "btn primary",
                    disabled: !canCobble(c),
                    onclick: () => {
                      cobble(c);
                      audio.play("mend");
                      app.forceSync();
                    },
                  },
                  "母脚の梁で殻を組む",
                ),
              ),
          c.flags.pushed
            ? h("p", { class: "warn" }, `動ける乗り手がいない。${c.pilots[String(c.flags.pushed)]!.name}が怪我をおして乗る。`)
            : null,
          list,
          h("div", { class: "deploy-go" }, go),
          h("p", { class: "muted" }, `出さなかった殻は母脚で待つ。戦いで壊れた部位は、甲板員が1日に${crewRepair(c)}ずつ直す。`),
        ),
        h("button", { class: "corner-menu", onclick: () => app.openMenu() }, "記録・設定"),
      );
      render();
    },
    frame(now) {
      const g = app.ctx2d();
      drawScenery(g, app.w, app.h, "road", now * 0.3);
      g.fillStyle = "rgba(232,225,204,0.86)";
      g.fillRect(0, 0, app.w, app.h);
    },
    key(_e, a) {
      if (a === "confirm" && !go.disabled) {
        go.click();
        return true;
      }
      return false;
    },
  };
}

export function resultScreen(app: App): Screen {
  const c = app.c!;
  if (c.stage.t !== "result") throw new Error("not result");
  const r = c.stage.report;
  const m = mission(r.mission);
  const over = doomed(c);
  const next = () => {
    audio.play("click");
    leaveResult(c);
    app.sync();
  };
  return {
    mood: r.result === "escaped" && !over ? "hub" : "over",
    mount(_app, el) {
      el.className = "result-screen";
      el.append(
        h(
          "section",
          { class: "panel result" },
          h("p", { class: "kicker" }, `${m.name}　${r.turns}番`),
          h(
            "h1",
            null,
            r.result === "escaped" ? (over ? "潮に追いつかれた" : "帰還") : r.result === "leaderLost" ? "先導を失った" : "誰も戻らなかった",
          ),
          h(
            "div",
            { class: "cols" },
            h(
              "div",
              null,
              h("h3", null, "持ち帰ったもの"),
              r.brought.length
                ? h(
                    "ul",
                    { class: "plain" },
                    r.brought.map((x) => h("li", null, x)),
                  )
                : h("p", { class: "muted" }, "なし"),
              r.recovered?.length
                ? h(
                    "p",
                    { class: "muted recovered" },
                    `回収班が倒れた殻から${r.recovered.join("、")}を引き揚げた。どれも壊れて戻る。付けておけば甲板員が1日に${crewRepair(c)}ずつ継ぐ。資材を払えば今すぐ直る。`,
                  )
                : null,
            ),
            h(
              "div",
              null,
              h("h3", null, "失ったもの"),
              r.lost.length || r.pilotsLost.length
                ? h(
                    "ul",
                    { class: "plain lost" },
                    r.pilotsLost.map((x) => h("li", { class: "red" }, `${x}（乗り手）`)),
                    r.lost.map((x) => h("li", null, x)),
                  )
                : h("p", { class: "muted" }, "なし"),
            ),
          ),
          r.pursuit?.length
            ? h(
                "div",
                { class: "pursuit" },
                h("h3", null, "残してきたもの"),
                h(
                  "ul",
                  { class: "plain lost" },
                  r.pursuit.map((x) => h("li", null, x)),
                ),
              )
            : null,
          !over && shellsPossible(c) < shellsNeeded(c)
            ? h(
                "p",
                { class: "warn" },
                `組める殻が${shellsPossible(c) ? `あと${shellsPossible(c)}機しか` : "一機も"}無い。甲板の「格納」で、母脚の梁から殻を組める。`,
              )
            : null,
          h("h3", null, "乗り手"),
          h(
            "ul",
            { class: "plain xp" },
            r.xp.map((x) =>
              h(
                "li",
                null,
                `${c.pilots[x.pilot]?.name ?? x.pilot}　${x.gain ? `経験＋${x.gain}` : "位はこれ以上上がらない"}`,
                x.rankUp ? h("b", { class: "ochre" }, "　位が上がった") : null,
              ),
            ),
          ),
          h("div", { class: "dlg-actions" }, h("button", { class: "btn primary", onclick: next }, "続ける")),
        ),
      );
    },
    frame(now) {
      const g = app.ctx2d();
      drawScenery(g, app.w, app.h, "camp", now * 0.4);
      g.fillStyle = "rgba(232,225,204,0.7)";
      g.fillRect(0, 0, app.w, app.h);
    },
    key(_e, a) {
      if (a === "confirm") {
        next();
        return true;
      }
      return false;
    },
  };
}

function fmtPlay(ms: number) {
  const m = Math.round(ms / 60000);
  return `${Math.floor(m / 60)}時間${m % 60}分`;
}

export function demoEndScreen(app: App): Screen {
  const c = app.c!;
  if (!c.flags.cleared_recorded) {
    c.flags.cleared_recorded = true;
    app.meta.cleared++;
    app.meta.cycle = c.cycle;
    app.meta.echo = echoOf(c);
    app.meta.bestDays = app.meta.bestDays === null ? c.day : Math.min(app.meta.bestDays, c.day);
    const ending = c.flags.pass_failed ? "shellless" : c.flags.saved_eda ? "eda" : c.flags.serpent_down ? "serpent" : "escape";
    if (!app.meta.endings.includes(ending)) app.meta.endings.push(ending);
    app.persistMeta();
  }
  const saved = [...(c.rescued ?? [])];
  if (c.relics.includes("sleepers")) saved.push("石の行列の三人（眠ったまま）");
  const savedCount = (c.rescued ?? []).reduce((a, n) => a + (Number(/（(\d+)人）/.exec(n)?.[1]) || 1), 0);
  const fell = (f: FrameBuild) => !!c.flags[`left_${f.id}`];
  const gone = (f: FrameBuild) => fell(f) && !partByUid(c, f.slots.core);
  const lostPilots = Object.values(c.pilots)
    .filter((p) => !p.alive)
    .map((p) => p.name);
  return {
    mood: "end",
    mount(_app, el) {
      el.className = "end-screen";
      el.append(
        h(
          "section",
          { class: "end-card" },
          h("p", { class: "kicker" }, "第一章　渡り"),
          h("h1", null, "了", c.flags.pass_failed ? h("span", { class: "sub" }, "殻を失った渡り") : null),
          c.flags.pass_failed
            ? h(
                "p",
                { class: "reason" },
                c.frames.some((f) => operable(c, f))
                  ? "塩の峠に降りた殻は一機も自分の脚で戻らなかった。母脚にあるのは、置いてきた殻と、後から組み直した殻だけだ。"
                  : "塩の峠で殻を一機も連れ帰れなかった。母脚は越えたが、守る殻の無い渡りになった。",
              )
            : null,
          h(
            "dl",
            null,
            h("dt", null, "かかった日数"),
            h("dd", null, `${c.day}日`),
            h("dt", null, "母脚に残った人"),
            h("dd", null, `${c.res.people}人`),
            h("dt", null, "殻"),
            h(
              "dd",
              null,
              c.frames
                .filter((f) => !gone(f))
                .map((f) => (fell(f) ? `${f.name}（峠で倒れ、部位だけ引き揚げた）` : operable(c, f) ? f.name : `${f.name}（動かない）`))
                .join("、") || "なし",
            ),
            c.frames.some(gone) ? h("dt", null, "峠に残した殻") : null,
            c.frames.some(gone)
              ? h(
                  "dd",
                  null,
                  c.frames
                    .filter(gone)
                    .map((f) => f.name)
                    .join("、"),
                )
              : null,
            h("dt", null, savedCount ? `救って連れてきた人（${savedCount}人）` : "救って連れてきた人"),
            h("dd", { class: "saved" }, saved.join("、") || "なし"),
            h("dt", null, "失った乗り手"),
            h("dd", null, lostPilots.join("、") || "なし"),
            h("dt", null, "殻の心臓"),
            h(
              "dd",
              null,
              c.relics.includes("heart") ? "積んだまま森へ着いた" : c.flags.dropped_heart ? "途中で置いてきた" : "手に入れていない",
            ),
            h("dt", null, "遊んだ時間"),
            h("dd", null, fmtPlay(c.stats.playMs)),
          ),
          h(
            "p",
            { class: "teaser" },
            "製品版の第二章「塩の森」では、石になった人々を起こすか、殻を守るかを選び続けることになる。母脚の上に町を組み直し、渡りの終わりを探す。",
          ),
          h("h2", { class: "next-head" }, "次の朝に変わること"),
          h(
            "ul",
            { class: "next-morning" },
            echoNotes(echoOf(c), c.cycle).map((t) => h("li", null, t)),
          ),
          h(
            "div",
            { class: "dlg-actions" },
            h("button", { class: "btn", onclick: () => app.toTitle() }, "表題へ"),
            h(
              "button",
              {
                class: "btn primary",
                onclick: () => {
                  app.newGame(nextCycle(c));
                },
              },
              cycleLabel(nextCycle(c)),
            ),
          ),
        ),
      );
    },
    frame(now) {
      drawScenery(app.ctx2d(), app.w, app.h, "forest", now * 0.4);
    },
  };
}

export function gameOverScreen(app: App): Screen {
  const c = app.c!;
  const reason = c.stage.t === "gameOver" ? c.stage.reason : "";
  const auto = readHead(app.kv, "auto");
  const sortie = readSave(app.kv, "sortie");
  const retry =
    sortie && sameRun(sortie.campaign, c) && sortie.campaign.stage.t === "deploy"
      ? { day: sortie.campaign.day, name: mission(sortie.campaign.stage.mission).name }
      : null;
  const camps = (["camp", "camp0"] as SaveSlot[]).flatMap((slot) => {
    const r = readSave(app.kv, slot);
    return r && sameRun(r.campaign, c) ? [{ slot, day: r.campaign.day, name: node(r.campaign.node).label }] : [];
  });
  return {
    mood: "over",
    mount(_app, el) {
      el.className = "end-screen over";
      el.append(
        h(
          "section",
          { class: "end-card" },
          h("p", { class: "kicker" }, `${c.day}日目　${node(c.node).label}`),
          h("h1", null, "渡りの終わり"),
          h("p", { class: "reason" }, reason),
          h(
            "div",
            { class: "dlg-actions" },
            h("button", { class: "btn", onclick: () => app.toTitle() }, "表題へ"),
            retry
              ? h(
                  "button",
                  { class: "btn primary", onclick: () => app.load("sortie") },
                  `「${retry.name}」の出撃前から（${retry.day}日目）`,
                )
              : null,
            auto && auto !== "broken"
              ? h(
                  "button",
                  { class: retry ? "btn" : "btn primary", onclick: () => app.load("auto") },
                  `最後の自動記録から（${auto.day}日目　${auto.stage}）`,
                )
              : null,
            camps.map((k) =>
              h("button", { class: "btn", onclick: () => app.load(k.slot) }, `「${k.name}」に着いた日の甲板から（${k.day}日目）`),
            ),
            h("button", { class: "btn", onclick: () => app.newGame(c.cycle) }, "最初から"),
          ),
        ),
      );
    },
    frame(now) {
      const g = app.ctx2d();
      drawScenery(g, app.w, app.h, "pass", now * 0.2);
      g.fillStyle = "rgba(248,247,242,0.55)";
      g.fillRect(0, 0, app.w, app.h);
    },
  };
}
