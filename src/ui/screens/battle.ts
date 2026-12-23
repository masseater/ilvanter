import {
  TERMS,
  leavingEnds,
  leavingWay,
  pursuers,
  tideDays,
  trails,
  sparePull,
  PURSUIT_BOSS,
  PURSUIT_FOOD,
  PURSUIT_TIDE,
} from "../../core/campaign.ts";
import { audio } from "../../audio/audio.ts";
import {
  adjacentOrSame,
  aimedAt,
  chooseAim,
  intentOf,
  pulling,
  PULL_AT,
  LURE_AT,
  LURE_WARN,
  lureWeight,
  ejectSpot,
  salvageWeight,
  silent,
  reels,
  threatReach,
  apply,
  canAttack,
  shotDamage,
  SHIELD_CATCH,
  FLOOD_RATE,
  breakNote,
  reactionPenalty,
  shieldArm,
  tideSight,
  capacity,
  cargoLabel,
  cargoWeight,
  hitInfo,
  weaponAt,
  load,
  moveRange,
  onExtract,
  pathTo,
  pickupsNear,
  reachable,
  setRecordEvents,
  snapshot,
  targetableSlots,
  tideForecast,
  stoneNextTurn,
  incomingSoon,
  hornHidden,
  nextRing,
  saltArmored,
  SALT_DMG,
  CHIEF_AIM,
  CHIEF_RANGE,
  FRENZY_STRIDE,
  weapons,
  type Command,
  type Reach,
  gateClosed,
  gateMendTurn,
  gateTargets,
  gateWeapons,
} from "../../core/battle.ts";
import { endBattle } from "../../core/flow.ts";
import { onlyFootLeft, retreatOnFoot } from "../../core/ai.ts";
import { cheb, idx, inside, lineOfSight, terrainAt } from "../../core/grid.ts";
import {
  SLOTS,
  SLOT_NAME,
  type Battle,
  type BattleEventSnap,
  type Cargo,
  type Pickup,
  type Slot,
  type Snapshot,
  type Unit,
} from "../../core/types.ts";
import { mission } from "../../data/missions.ts";
import { ENEMIES, part } from "../../data/parts.ts";
import { SPEAKERS, TRAITS } from "../../data/roster.ts";
import { BattleView, type Fx, type ViewModel } from "../../render/battleView.ts";
import { P } from "../../render/palette.ts";
import type { App, Screen } from "../app.ts";
import { h, meter, seal } from "../dom.ts";
import { keyLabel, type Action } from "../settings.ts";

const TERRAIN_INFO: Record<string, string> = {
  plain: "平地",
  scrub: "茂み　命中−10、半遮蔽",
  rubble: "瓦礫　半遮蔽、移動2",
  rock: "岩　全遮蔽、通れない",
  pillar: "塩柱　全遮蔽、通れない",
  water: "浅瀬　移動2",
  deck: "橋板",
  deep: "深み　通れない",
};

type Mode =
  | { k: "idle" }
  | { k: "target"; target: string; weapon: Slot; row: number }
  | { k: "pull" }
  | { k: "gate" }
  | { k: "mend" }
  | { k: "dialog" };

type Anim = { ev: BattleEventSnap; t0: number; dur: number; prev: Snapshot; hitDone: boolean };

export function battleScreen(app: App): Screen {
  const c = app.c!;
  if (c.stage.t !== "battle") throw new Error("not battle");
  const b: Battle = c.stage.battle;
  const m = mission(b.mission);
  b.events.length = 0;
  const view = new BattleView(app.canvas);
  let disp: Snapshot = snapshot(b);
  let front = [...disp.front];
  let forecast: number[][] = [];
  const queue: BattleEventSnap[] = [];
  let anim: Anim | null = null;
  let fx: Fx[] = [];
  let shake = 0;
  let selected: string | undefined;
  let mode: Mode = { k: "idle" };
  let hover: { x: number; y: number } | null = null;
  let reach: Reach | null = null;
  let banner: { text: string; sub: string; t0: number } | null = null;
  let lastTurnSaved = -1;
  let now = 0;
  const shownHints = new Set<string>();
  let endShown = false;
  let pendingMove: { x: number; y: number } | null = null;
  let legendOpen = false;
  let sheetOpen = false;

  let top: HTMLElement;
  let left: HTMLElement;
  let leftcol: HTMLElement;
  let root: HTMLElement;
  let right: HTMLElement;
  let actions: HTMLElement;
  let hintEl: HTMLElement;
  let tip: HTMLElement;
  let dialog: HTMLElement;
  let bannerEl: HTMLElement;
  let logEl: HTMLElement;

  const unit = (id?: string) => (id ? b.units.find((u) => u.id === id) : undefined);
  const busy = () => anim !== null || queue.length > 0 || b.phase !== "ally";
  const westExit = b.extract.every((v, i) => !v || i % b.w === 0);
  const nearestExit = (u: { x: number; y: number }) => {
    let best = { x: 0, y: u.y };
    let d = Infinity;
    b.extract.forEach((v, i) => {
      const x = i % b.w;
      const y = Math.floor(i / b.w);
      const dd = Math.abs(x - u.x) + Math.abs(y - u.y);
      if (v && dd < d) {
        d = dd;
        best = { x, y };
      }
    });
    return best;
  };
  const activeAllies = () => b.units.filter((u) => u.side === "ally" && u.state === "active");
  const doomedAllies = () => activeAllies().filter((u) => stoneNextTurn(b, u.x, u.y));
  const doomNote = (u: Unit) =>
    stoneNextTurn(b, u.x, u.y)
      ? h(
          "p",
          { class: "aim-note warn doom" },
          u.ap > 0
            ? `この升はこの番の終わりに潮に呑まれる。動かずに番を終えると、${u.foot ? "" : "殻も"}${b.pilots[u.pilotId ?? ""]?.name ?? u.name}も石になる`
            : `行動が尽きた。この番の終わりに、この升ごと潮に呑まれる`,
        )
      : null;
  const pilotName = (u: Unit) => (u.pilotId ? (b.pilots[u.pilotId]?.name ?? "") : "");

  const refreshForecast = () => {
    forecast = Array.from({ length: tideSight(b) }, (_, k) => tideForecast(b, k + 1));
  };

  const refreshReach = () => {
    const u = unit(selected);
    reach = u && u.ap >= 1 && mode.k === "idle" && !busy() ? reachable(b, u) : null;
  };

  let undoSnap: string | null = null;
  let undoUnit: string | null = null;
  const run = (cmd: Command) => {
    const before = cmd.t === "move" ? JSON.stringify({ ...b, events: [] }) : null;
    const err = apply(b, cmd);
    if (err) {
      audio.play("deny");
      app.toast(err, "warn");
      return false;
    }
    undoSnap = before && b.events.every((ev) => ev.t === "move") ? before : null;
    undoUnit = undoSnap && cmd.t === "move" ? cmd.unit : null;
    app.clearToasts("warn");
    queue.push(...b.events.splice(0));
    mode = { k: "idle" };
    reach = null;
    closeDialog();
    refreshUi();
    return true;
  };

  const undoMove = () => {
    if (!undoSnap || busy()) return;
    const prev = JSON.parse(undoSnap) as typeof b;
    for (const k of Object.keys(b) as (keyof typeof b)[]) delete b[k];
    Object.assign(b, prev);
    undoSnap = null;
    queue.length = 0;
    anim = null;
    disp = snapshot(b);
    front = [...disp.front];
    audio.play("click");
    mode = { k: "idle" };
    refreshForecast();
    refreshReach();
    refreshUi();
  };

  const selectUnit = (id: string | undefined) => {
    selected = id;
    mode = { k: "idle" };
    if (id) audio.play("click");
    const su = id ? b.units.find((u) => u.id === id) : undefined;
    if (su) view.follow(su.x);
    refreshReach();
    refreshUi();
  };

  const cycleUnit = (dir: 1 | -1) => {
    const list = activeAllies();
    if (!list.length) return;
    const withAp = list.filter((u) => u.ap > 0);
    const pool = withAp.length ? withAp : list;
    const i = pool.findIndex((u) => u.id === selected);
    const next = pool[(i + dir + pool.length) % pool.length];
    selectUnit(next?.id);
  };

  const shotValue = (u: Unit, t: Unit, ws: Slot, s: Slot) => {
    const w = weaponAt(u, ws);
    const p = t.parts[s];
    if (!w || !p || p.hp <= 0) return -1;
    const pc = hitInfo(b, u, ws, t, s).chance / 100;
    const coreHp = t.parts.core?.hp ?? 99;
    const kill = s === "core" ? w.dmg >= coreHp : w.dmg >= p.hp;
    return pc * (Math.min(w.dmg, p.hp) + (kill ? (s === "core" ? 8 : 3) : 0));
  };

  const bestShot = (u: Unit, t: Unit) => {
    let best: { weapon: Slot; row: number; v: number } | null = null;
    for (const w of weapons(u)) {
      if (!canAttack(b, u, w.slot, t)) continue;
      targetableSlots(b, t).forEach((s, row) => {
        const v = shotValue(u, t, w.slot, s);
        if (!best || v > best.v) best = { weapon: w.slot, row, v };
      });
    }
    return best as { weapon: Slot; row: number; v: number } | null;
  };

  const attackables = (u: Unit) =>
    b.units
      .filter((t) => t.side === "enemy" && t.state === "active" && weapons(u).some((w) => canAttack(b, u, w.slot, t)))
      .sort((x, y) => (bestShot(u, y)?.v ?? 0) - (bestShot(u, x)?.v ?? 0));

  const startTarget = (t: Unit) => {
    const u = unit(selected);
    if (!u) return;
    const ws = weapons(u).filter((w) => canAttack(b, u, w.slot, t));
    if (!ws.length) return;
    const best = bestShot(u, t);
    const keep = mode.k === "target" && mode.target === t.id ? ws.find((w) => mode.k === "target" && w.slot === mode.weapon) : undefined;
    const weapon = keep?.slot ?? best?.weapon ?? ws[0]!.slot;
    const slots = targetableSlots(b, t);
    let row = 0;
    let bv = -1;
    slots.forEach((s, i) => {
      const v = shotValue(u, t, weapon, s);
      if (v > bv) {
        bv = v;
        row = i;
      }
    });
    mode = { k: "target", target: t.id, weapon, row };
    audio.play("click");
    refreshReach();
    refreshUi();
  };

  const fireAt = (slot: Slot) => {
    if (mode.k !== "target") return;
    run({ t: "attack", unit: selected!, weapon: mode.weapon, target: mode.target, slot });
  };

  const pullTargets = (u: Unit) => {
    const w = weapons(u).find((x) => x.w.pull);
    if (!w || u.ap < 1) return [] as Pickup[];
    return b.pickups.filter((p) => {
      const d = cheb(u.x, u.y, p.x, p.y);
      return d >= 2 && d <= w.w.max && lineOfSight(b, u.x, u.y, p.x, p.y);
    });
  };

  const carryTargets = (u: Unit) =>
    u.foot || u.ap < 1 || load(u) + 2 > capacity(b, u)
      ? []
      : b.units.filter((t) => t.foot && t.side === "ally" && t.state === "active" && Math.abs(t.x - u.x) + Math.abs(t.y - u.y) <= 1);

  const mendTargets = (u: Unit) => {
    const p = u.pilotId ? b.pilots[u.pilotId] : undefined;
    if (!p?.traits.includes("mender") || u.ap < 1) return [] as Unit[];
    return b.units.filter(
      (t) =>
        t.side === "ally" &&
        t.state === "active" &&
        !t.foot &&
        cheb(u.x, u.y, t.x, t.y) <= 1 &&
        SLOTS.some((s) => {
          const ps = t.parts[s];
          return ps && ps.hp > 0 && ps.hp < part(ps.def).armor;
        }),
    );
  };

  type Act = { id: Action | "endTurn" | "retreat"; label: string; on: () => void; enabled: boolean; why?: string; tip?: string };

  const confirmLeave = (go: () => void) => {
    if (!leavingEnds(b)) return go();
    openDialog(
      "confirm-end confirm-doom",
      h("h3", null, "いま帰ると、渡りが終わる"),
      h("p", null, `残した敵に跡を伝えられ、潮が母脚に追いつく。七番渡りは石になる。${leavingWay(b)}。`),
      h(
        "div",
        { class: "dlg-actions" },
        h("button", { class: "btn primary", onclick: () => closeDialog() }, "残って戦う"),
        h(
          "button",
          {
            class: "btn",
            onclick: () => {
              closeDialog();
              go();
            },
          },
          "それでも帰る",
        ),
      ),
    );
  };

  const leave = (u: Unit) => {
    const go = () => run({ t: "extract", unit: u.id });
    if (activeAllies().length === 1) confirmLeave(go);
    else go();
  };

  const retreat = () => {
    if (busy()) return;
    setRecordEvents(false);
    try {
      retreatOnFoot(b);
    } finally {
      setRecordEvents(true);
    }
    b.events.length = 0;
    undoSnap = null;
    disp = snapshot(b);
    front = [...disp.front];
    mode = { k: "idle" };
    onIdle();
  };

  const actionsFor = (u: Unit | undefined): Act[] => {
    const out: Act[] = [];
    if (u) {
      const atk = attackables(u);
      out.push({
        id: "attack",
        label: "撃つ",
        enabled: u.ap >= 1 && atk.length > 0,
        why: u.ap < 1 ? "行動が残っていない" : weapons(u).length ? "届く敵がいない" : "武器が無い",
        on: () => {
          const list = attackables(u);
          if (!list.length) return;
          const md = mode;
          const cur = md.k === "target" ? list.findIndex((t) => t.id === md.target) : -1;
          startTarget(list[(cur + 1) % list.length]!);
        },
      });
      const near = pickupsNear(b, u);
      out.push({
        id: "pickup",
        label: "拾う",
        enabled: u.ap >= 1 && near.length > 0 && !u.foot,
        why: u.foot
          ? "徒歩では運べない"
          : b.pickups.some((p) => Math.abs(p.x - u.x) === 1 && Math.abs(p.y - u.y) === 1)
            ? "斜めの荷には届かない。上下左右の隣へ"
            : "上下左右の隣に拾えるものが無い",
        on: () => openPickup(u, near[0]!),
      });
      out.push({
        id: "extract",
        label: "離脱",
        enabled: onExtract(b, u),
        why: "朱の破線の升でだけ離脱できる",
        on: () => leave(u),
      });
      out.push({
        id: "overwatch",
        label: "構える",
        enabled: u.ap >= 1 && weapons(u).some((w) => !w.w.heavy && !w.w.pull),
        why: "構えられる武器が無い",
        tip: `敵の番に、射程へ入ってきた敵を一度だけ撃つ。${reactionPenalty(b, u) ? `見込みは${reactionPenalty(b, u)}下がる` : "沈着の技で見込みは下がらない"}`,
        on: () => run({ t: "overwatch", unit: u.id }),
      });
      const carry = carryTargets(u);
      if (b.units.some((t) => t.foot && t.side === "ally" && t.state === "active") && !u.foot)
        out.push({
          id: "carry",
          label: "背負う",
          enabled: carry.length > 0,
          why: "徒歩の乗り手が隣にいない、または積めない",
          on: () => run({ t: "carry", unit: u.id, target: carry[0]!.id }),
        });
      const mend = mendTargets(u);
      if (u.pilotId && b.pilots[u.pilotId]?.traits.includes("mender"))
        out.push({
          id: "mend",
          label: "継ぐ",
          enabled: mend.length > 0,
          why: "隣に傷んだ僚機がいない",
          on: () => {
            mode = { k: "mend" };
            refreshUi();
          },
        });
      if (weapons(u).some((w) => w.w.pull))
        out.push({
          id: "pull",
          label: "銛で引く",
          enabled: pullTargets(u).length > 0,
          why: "2〜4升先に見える荷が無い",
          on: () => {
            mode = { k: "pull" };
            refreshReach();
            refreshUi();
          },
        });
      if (gateClosed(b) && !u.foot)
        out.push({
          id: "breach",
          label: "門を撃つ",
          enabled: gateWeapons(b, u).length > 0,
          why: u.ap < 1 ? "行動が残っていない" : "届く所に塩の門が無い",
          on: () => {
            mode = { k: "gate" };
            const cells = gateWeapons(b, u).flatMap((w) => gateTargets(b, u, w.slot));
            if (cells.length) view.focus(Math.min(...cells.map((c) => c.x)));
            refreshReach();
            refreshUi();
          },
        });
      if (u.cargo.length)
        out.push({
          id: "drop",
          label: "荷を置く",
          enabled: true,
          on: () => openDrop(u),
        });
    }
    if (onlyFootLeft(b)) out.push({ id: "retreat", label: "退く", enabled: true, on: () => confirmLeave(retreat) });
    if (undoSnap && u && undoUnit === u.id)
      out.push({ id: "undo", label: app.narrow ? "戻す" : "歩きを戻す", enabled: true, on: () => undoMove() });
    out.push({ id: "endTurn", label: "番を終える", enabled: true, on: () => endTurn() });
    return out;
  };

  const endTurn = () => {
    if (busy()) return;
    const doomed = doomedAllies();
    if (doomed.length) {
      const who = doomed.map((u) => (u.foot ? u.name : `${u.name}（${b.pilots[u.pilotId ?? ""]?.name ?? "乗り手"}）`));
      openDialog(
        "confirm-end confirm-doom",
        h("h3", null, `${who.join("、")}が潮に呑まれる`),
        h(
          "p",
          null,
          `朱の四角で囲んだ${doomed.length > 1 ? "者たち" : doomed[0]!.foot ? "者" : "殻"}は、この番の終わりに潮の来る升に立っている。番を終えると${doomed.some((u) => !u.foot) ? "殻も乗り手も" : ""}石になり、戻らない。`,
        ),
        h(
          "div",
          { class: "dlg-actions" },
          h(
            "button",
            {
              class: "btn primary",
              onclick: () => {
                closeDialog();
                selectUnit(doomed[0]!.id);
              },
            },
            "戻る",
          ),
          h(
            "button",
            {
              class: "btn",
              onclick: () => {
                closeDialog();
                run({ t: "endTurn" });
              },
            },
            "それでも終える",
          ),
        ),
      );
      return;
    }
    const idle = activeAllies().filter((u) => u.ap >= 2 && !u.moved && !u.foot);
    if (idle.length && !dialog.classList.contains("confirm-end") && idle.length === activeAllies().length) {
      openDialog(
        "confirm-end",
        h("h3", null, `${idle.map((u) => u.name).join("、")}がまだ動いていない`),
        h("p", null, "行動が2つとも残っている。番を終えると潮が進む。"),
        h(
          "div",
          { class: "dlg-actions" },
          h("button", { class: "btn", onclick: () => closeDialog() }, "戻る"),
          h(
            "button",
            {
              class: "btn primary",
              onclick: () => {
                closeDialog();
                run({ t: "endTurn" });
              },
            },
            "番を終える",
          ),
        ),
      );
      return;
    }
    run({ t: "endTurn" });
  };

  const openDialog = (cls: string, ...kids: (Node | null)[]) => {
    mode = { k: "dialog" };
    dialog.className = `bt-dialog open ${cls}`;
    dialog.replaceChildren(...kids.filter((k): k is Node => !!k));
  };

  const closeDialog = () => {
    if (!dialog) return;
    dialog.className = "bt-dialog";
    dialog.replaceChildren();
    if (mode.k === "dialog") mode = { k: "idle" };
  };

  const openPickup = (u: Unit, first: Pickup, walk?: { x: number; y: number }) => {
    const near = pickupsNear(b, u);
    let pk = near.find((p) => p.id === first.id) ?? first;
    const chosen = new Set<number>();
    const leave = new Set<number>();
    const cap = capacity(b, u);
    const only = pk.items[0];
    if (
      near.length === 1 &&
      pk.items.length === 1 &&
      only &&
      (only.kind === "person" || only.kind === "pilot") &&
      load(u) + cargoWeight(only) <= cap
    ) {
      if (run({ t: "pickup", unit: u.id, pickup: pk.id, take: [0] })) audio.play("pickup");
      return;
    }
    const render = () => {
      const base = load(u) - [...leave].reduce((s, i) => s + cargoWeight(u.cargo[i]!), 0);
      const add = [...chosen].reduce((s, i) => s + cargoWeight(pk.items[i]!), 0);
      const over = base + add > cap;
      const halfWarn = !over && (base + add) * 2 > cap;
      openDialog(
        "pickup",
        h("h3", null, pk.label),
        near.length > 1
          ? h(
              "div",
              { class: "tabs" },
              near.map((p) =>
                h(
                  "button",
                  {
                    class: `chip ${p.id === pk.id ? "on" : ""}`,
                    onclick: () => {
                      pk = p;
                      chosen.clear();
                      render();
                    },
                  },
                  p.label,
                ),
              ),
            )
          : null,
        h(
          "ul",
          { class: "cargo-list" },
          pk.items.map((it, i) => {
            const w = cargoWeight(it);
            const fits = base + add + (chosen.has(i) ? 0 : w) <= cap;
            return h(
              "li",
              {
                class: `${chosen.has(i) ? "on" : ""} ${!fits && !chosen.has(i) ? "nofit" : ""}`,
                onclick: () => {
                  if (chosen.has(i)) chosen.delete(i);
                  else chosen.add(i);
                  audio.play("hover");
                  render();
                },
              },
              h("span", { class: "check" }, chosen.has(i) ? "■" : "□"),
              h("span", { class: "name" }, cargoLine(it)),
              h("span", { class: "w" }, it.kind === "part" ? `重さ ${w}　潮+${sparePull(it.def).toFixed(2)}/日` : `重さ ${w}`),
            );
          }),
        ),
        [...chosen].some((i) => pk.items[i]?.kind === "part")
          ? h(
              "p",
              { class: "muted" },
              `選んだ部位を母脚の予備に積むと、潮は1日に${[...chosen]
                .reduce((a, i) => {
                  const it = pk.items[i]!;
                  return a + (it.kind === "part" ? sparePull(it.def) : 0);
                }, 0)
                .toFixed(2)}日ぶん速く寄る。${
                [...chosen].some((i) => {
                  const it = pk.items[i]!;
                  return it.kind === "part" && !!part(it.def).tidePull;
                })
                  ? "鉄背の胴は、殻に付けても潮を呼ぶ。"
                  : "殻に付ければ重さは潮を呼ばない。"
              }`,
            )
          : null,
        u.cargo.length
          ? h(
              "div",
              { class: "leave-box" },
              h("h4", null, "積んでいる荷　押すと、ここに置いていく"),
              h(
                "ul",
                { class: "cargo-list" },
                u.cargo.map((it, i) =>
                  h(
                    "li",
                    {
                      class: leave.has(i) ? "on leave" : "",
                      onclick: () => {
                        if (leave.has(i)) leave.delete(i);
                        else leave.add(i);
                        audio.play("hover");
                        render();
                      },
                    },
                    h("span", { class: "check" }, leave.has(i) ? "置" : "積"),
                    h("span", { class: "name" }, cargoLine(it)),
                    h("span", { class: "w" }, `重さ ${cargoWeight(it)}`),
                  ),
                ),
              ),
            )
          : null,
        (() => {
          const salv = (it: Cargo) => (it.kind === "part" || (it.kind === "relic" && it.id === "heart") ? cargoWeight(it) : 0);
          const after =
            u.cargo.reduce((s2, it, i) => s2 + (leave.has(i) ? 0 : salv(it)), 0) +
            [...chosen].reduce((s2, i) => s2 + salv(pk.items[i]!), 0);
          return after >= PULL_AT
            ? h(
                "p",
                { class: "loadline warn" },
                `殻の部品が重さ${after}になる。${PULL_AT}以上積んだ殻は潮を引き、この殻の列と両隣の列の潮が番ごとに1列余分に寄る`,
              )
            : null;
        })(),
        (() => {
          const scent = (it: Cargo) => (it.kind === "person" || it.kind === "pilot" ? 0 : cargoWeight(it));
          const after =
            lureWeight(b) -
            u.cargo.reduce((s2, it, i) => s2 + (leave.has(i) ? scent(it) : 0), 0) +
            [...chosen].reduce((s2, i) => s2 + scent(pk.items[i]!), 0);
          return after >= LURE_AT
            ? h(
                "p",
                { class: "loadline warn" },
                `出ている殻の荷が、人を除いて合わせて重さ${after}になる。${LURE_AT}以上のあいだ、番ごとに白化獣が1体、潮の縁へ寄ってくる`,
              )
            : null;
        })(),
        h(
          "p",
          { class: `loadline ${over ? "bad" : halfWarn ? "warn" : ""}` },
          `積載 ${base + add} / ${cap}`,
          over ? "　積みきれない" : halfWarn ? "　半分を超えると歩みが1減る" : "",
        ),
        h(
          "div",
          { class: "dlg-actions" },
          h("button", { class: "btn", onclick: () => closeDialog() }, "やめる"),
          walk
            ? h(
                "button",
                {
                  class: "btn",
                  onclick: () => {
                    closeDialog();
                    run({ t: "move", unit: u.id, x: walk.x, y: walk.y });
                  },
                },
                "拾わずにこの升へ歩く",
              )
            : null,
          h(
            "button",
            {
              class: "btn primary",
              disabled: over || chosen.size === 0,
              onclick: () => {
                if (run({ t: "pickup", unit: u.id, pickup: pk.id, take: [...chosen], leave: [...leave] })) audio.play("pickup");
              },
            },
            leave.size ? "置いて積む" : "積む",
          ),
        ),
      );
    };
    const sorted = pk.items.map((it, i) => ({ it, i })).sort((a, z) => cargoRank(z.it) - cargoRank(a.it));
    let acc = load(u);
    for (const { it, i } of sorted) {
      const w = cargoWeight(it);
      if (acc + w <= cap) {
        chosen.add(i);
        acc += w;
      }
    }
    render();
  };

  const openDrop = (u: Unit) => {
    openDialog(
      "drop",
      h("h3", null, `${u.name}の荷`),
      h(
        "ul",
        { class: "cargo-list" },
        u.cargo.map((it, i) =>
          h(
            "li",
            { onclick: () => run({ t: "drop", unit: u.id, index: i }) },
            h("span", { class: "name" }, cargoLine(it)),
            h("span", { class: "w" }, `重さ ${cargoWeight(it)}`),
            h("span", { class: "act" }, "置く"),
          ),
        ),
      ),
      h("p", { class: "muted" }, "置いた荷は、その升に残る。潮に呑まれれば消える。"),
      h("div", { class: "dlg-actions" }, h("button", { class: "btn", onclick: () => closeDialog() }, "戻る")),
    );
  };

  const openMend = (u: Unit, t: Unit) => {
    openDialog(
      "mend",
      h("h3", null, `${t.name}を継ぐ`),
      h(
        "ul",
        { class: "cargo-list" },
        SLOTS.filter((s) => {
          const p = t.parts[s];
          return p && p.hp > 0 && p.hp < part(p.def).armor;
        }).map((s) =>
          h(
            "li",
            {
              onclick: () => {
                if (run({ t: "mend", unit: u.id, target: t.id, slot: s })) audio.play("mend");
              },
            },
            h("span", { class: "name" }, `${SLOT_NAME[s]}　${part(t.parts[s]!.def).name}`),
            h("span", { class: "w" }, `${t.parts[s]!.hp}/${part(t.parts[s]!.def).armor}　＋3`),
          ),
        ),
      ),
      h("div", { class: "dlg-actions" }, h("button", { class: "btn", onclick: () => closeDialog() }, "戻る")),
    );
  };

  function cargoRank(it: Cargo) {
    if (it.kind === "person" || it.kind === "pilot") return 100;
    if (it.kind === "relic") return 80;
    if (it.kind === "part") return part(it.def).value + (it.hp > 0 ? 5 : 0);
    return it.amount;
  }

  function cargoLine(it: Cargo) {
    if (it.kind === "part") {
      const d = part(it.def);
      const st = it.hp <= 0 ? "壊れ" : it.hp < d.armor ? `${it.hp}/${d.armor}` : "無傷";
      return `${d.name}（${SLOT_NAME[d.slot]}・${st}）`;
    }
    return cargoLabel(it, b.pilots);
  }

  const partRows = (u: Unit, enemy: boolean) =>
    h(
      "table",
      { class: "parts" },
      SLOTS.map((s) => {
        const p = u.parts[s];
        if (!p) return h("tr", { class: "none" }, h("th", null, SLOT_NAME[s]), h("td", { colspan: "2" }, "—"));
        const d = part(p.def);
        const w = d.weapon;
        return h(
          "tr",
          { class: p.hp <= 0 ? "broken" : "" },
          h("th", null, SLOT_NAME[s]),
          h(
            "td",
            null,
            h("span", { class: "pname" }, d.name),
            w && p.hp > 0
              ? h(
                  "small",
                  null,
                  `威力${shotDamage(b, u, w)}　射程${w.min}〜${w.max}${w.heavy ? "　止まって撃つ" : ""}${w.pull ? "　引く" : ""}`,
                )
              : null,
          ),
          h(
            "td",
            { class: "hp" },
            meter(p.hp, d.armor, enemy ? "red" : ""),
            h("span", { class: "num" }, p.hp <= 0 ? "壊" : `${p.hp}/${d.armor}`),
          ),
        );
      }),
    );

  const fallbackOf = (u: Unit, by: Unit[]) => {
    const was = u.state;
    u.state = "out";
    const next = by.map((e) => {
      const id = chooseAim(b, e);
      return id ? b.units.find((x) => x.id === id)?.name : undefined;
    });
    u.state = was;
    return [...new Set(next.filter((n): n is string => !!n))];
  };

  const hornNote = (u: Unit) => {
    if (u.ai !== "boss" || !u.parts.back || u.parts.back.hp <= 0 || !part(u.parts.back.def).tideCall) return null;
    if (u.frenzy) return null;
    if (u.raised === b.turn) return h("p", { class: "aim-note warn" }, "角が胴から持ち上がっている。この番だけ角を撃てる");
    const n = nextRing(b, u);
    return h(
      "p",
      { class: "aim-note" },
      `角は胴の陰にあって撃てない。${n === null ? "もう鳴らさない" : `第${n}番の敵の番に鳴らし、第${n + 1}番だけ持ち上がる`}。角が立つうちは、ほかの部位への傷は${SALT_DMG}しか通らない`,
    );
  };

  const enemyKind = (u: Unit): string => {
    if (u.ai === "beast") return "白化獣";
    if (u.ai === "keeper") return "潮守　潮の中を歩く";
    if (u.ai === "boss")
      return u.frenzy ? `白蛇　角を折られて狂った。歩み+${FRENZY_STRIDE}、荷を積んだ殻へ這う。脚を折れば鈍る` : "白蛇　角が潮を招く";
    if (u.routed) return "野盗　頭を失って散った。撃たずに逃げる";
    if (u.ai === "chief") return `野盗の頭　${CHIEF_RANGE}升以内の野盗の狙い+${CHIEF_AIM}。背の旗を壊せば声が届かず、倒せば野盗は散る`;
    if (u.ai === "porter") return "野盗の運び屋　撃たない。荷を担いで盤の端へ逃げる";
    if (u.ai === "sniper") {
      const w = weapons(u)[0]?.w;
      return `野盗の狙撃手　動かない。${w ? `${w.min}升より近い相手は撃てない` : ""}`;
    }
    return "野盗";
  };

  const aimNote = (u: Unit) => {
    if (u.side === "enemy") {
      if (u.routed) return h("p", { class: "aim-note" }, "散って逃げている。もう撃ってこない");
      if (u.ai === "porter") {
        if (u.cargo.length)
          return h(
            "p",
            { class: "aim-note warn" },
            `${u.cargo.map((x) => cargoLabel(x)).join("、")}を抱えて盤の端へ逃げる。逃げきられたら戻らない`,
          );
        const target = u.loot ? b.pickups.find((p) => p.id === u.loot) : undefined;
        return h("p", { class: "aim-note" }, target ? `次の敵の番に狙う荷　${target.label}` : "狙える荷が無い");
      }
      if (reels(b, u)) return h("p", { class: "aim-note" }, "よろけている。次の敵の番は動けない");
      if (weapons(u).length && silent(b, u))
        return h("div", null, hornNote(u), h("p", { class: "aim-note" }, "重砲を構え直している。次の敵の番は撃たない"));
      const t = intentOf(b, u);
      const reach = `届く範囲${threatReach(b, u)}升${u.ai === "beast" ? "（二度駆けて噛む）" : weapons(u).some((w) => w.w.heavy) ? "（動かずに撃ち、撃てば一番構え直す）" : ""}`;
      return h(
        "div",
        null,
        hornNote(u),
        h("p", { class: "aim-note" }, t ? `次の敵の番に狙う　${t.name}　${reach}` : `狙える殻が無い　${reach}`),
      );
    }
    const pull = pulling(b, u)
      ? h(
          "p",
          { class: "aim-note warn" },
          `積んだ殻の部品（重さ${salvageWeight(u)}）が潮を引く。この殻の列と両隣の列の潮が、番ごとに1列余分に寄る`,
        )
      : null;
    const by = aimedAt(b, u);
    if (!by.length) return h("div", null, doomNote(u), h("p", { class: "aim-note" }, "次の敵の番、どの敵にも狙われていない"), pull);
    const max = by.reduce((a, e) => a + Math.max(0, ...weapons(e).map((w) => shotDamage(b, e, w.w))), 0);
    const next = fallbackOf(u, by);
    return h(
      "div",
      null,
      doomNote(u),
      h(
        "p",
        { class: "aim-note warn" },
        `次の敵の番に狙われる　${by.map((e) => e.name).join("、")}（当たれば最大${max}）。届かない所へ退くか、遮蔽に入るか、先に倒す`,
      ),
      next.length ? h("p", { class: "aim-note" }, `離脱すれば、狙いは${next.join("、")}へ移って撃ってくる`) : null,
      pull,
    );
  };

  const unitSheet = (u: Unit) => {
    const enemy = u.side === "enemy";
    const pl = u.pilotId ? b.pilots[u.pilotId] : undefined;
    const sp = u.pilotId ? SPEAKERS[u.pilotId] : undefined;
    const cap = capacity(b, u);
    const ld = load(u);
    if (u.foot)
      return h(
        "section",
        { class: "sheet" },
        h(
          "header",
          null,
          seal(sp?.mark ?? "人"),
          h("div", null, h("h3", null, `${pl?.name ?? u.name}（徒歩）`), h("small", null, "殻を失った乗り手")),
        ),
        h(
          "p",
          { class: "note" },
          `歩みは2。${westExit ? "西の端" : "朱の破線の升"}で離脱できる。僚機が隣にいれば背負える。潮に呑まれれば戻らない。`,
        ),
        h("div", { class: "stats" }, h("span", null, `行動 ${"●".repeat(u.ap)}${"○".repeat(2 - u.ap)}`)),
      );
    return h(
      "section",
      { class: `sheet ${enemy ? "enemy" : ""}` },
      h(
        "header",
        null,
        enemy ? seal(u.ai === "boss" ? "蛇" : u.ai === "keeper" ? "守" : u.ai === "beast" ? "獣" : "賊", "red") : seal(sp?.mark ?? "殻"),
        h(
          "div",
          null,
          h("h3", null, u.name),
          h(
            "small",
            null,
            enemy
              ? enemyKind(u)
              : `${pl?.name ?? ""}${pl ? `　照準${pl.aim >= 0 ? "+" : ""}${pl.aim}　${pl.traits.map((t) => TRAITS[t].name).join("・")}` : ""}`,
          ),
        ),
      ),
      partRows(u, enemy),
      h(
        "div",
        { class: "stats" },
        u.parts.core ? h("span", { class: "core-hp" }, `胴 ${Math.max(0, u.parts.core.hp)}/${part(u.parts.core.def).armor}`) : null,
        h("span", null, `歩み ${moveRange(b, u)}`),
        enemy ? null : h("span", { class: ld * 2 > cap ? "warn" : "" }, `積載 ${ld}/${cap}`),
        enemy ? null : h("span", null, `行動 ${"●".repeat(u.ap)}${"○".repeat(Math.max(0, 2 - u.ap))}`),
        u.overwatch ? h("span", { class: "tag" }, "構え") : null,
      ),
      aimNote(u),
      u.cargo.length
        ? h(
            "ul",
            { class: "carried" },
            u.cargo.map((it) => h("li", null, cargoLine(it))),
          )
        : null,
    );
  };

  const targetPanel = (u: Unit, t: Unit, weapon: Slot, row: number) => {
    const ws = weapons(u).filter((w) => canAttack(b, u, w.slot, t));
    const slots = targetableSlots(b, t);
    const w = weaponAt(u, weapon)!;
    return h(
      "section",
      { class: "sheet target" },
      h(
        "header",
        null,
        seal("的", "red"),
        h("div", null, h("h3", null, t.name), h("small", null, `${u.name}の${SLOT_NAME[weapon]}　${w.name}　威力${w.dmg}`)),
      ),
      ws.length > 1
        ? h(
            "div",
            { class: "tabs" },
            ws.map((x) =>
              h(
                "button",
                {
                  class: `chip ${x.slot === weapon ? "on" : ""}`,
                  onclick: () => {
                    if (mode.k === "target") mode.weapon = x.slot;
                    refreshUi();
                  },
                },
                `${SLOT_NAME[x.slot]} ${x.w.name}`,
              ),
            ),
          )
        : null,
      h(
        "ol",
        { class: "aim-rows" },
        slots.map((s, i) => {
          const hi = hitInfo(b, u, weapon, t, s);
          const p = t.parts[s]!;
          const d = part(p.def);
          const breaks = p.hp <= w.dmg;
          const shield = s === "core" && !!shieldArm(t);
          const lost = breakNote(t, s, !!b.gate?.length);
          return h(
            "li",
            {
              class: i === row ? "focus" : "",
              onclick: () => fireAt(s),
              onpointerenter: () => {
                if (mode.k === "target") mode.row = i;
                for (const el of right.querySelectorAll(".aim-rows li")) el.classList.remove("focus");
                right.querySelectorAll(".aim-rows li")[i]?.classList.add("focus");
              },
            },
            h("span", { class: "k" }, String(i + 1)),
            h(
              "span",
              { class: "what" },
              h("b", null, `${SLOT_NAME[s]}　${d.name}`),
              h("small", null, `${p.hp}/${d.armor}${breaks ? "　当たれば壊れる" : ""}`),
              shield ? h("small", { class: "cons warn" }, `当たっても${Math.round(SHIELD_CATCH * 100)}%は盾の腕が受ける`) : null,
              saltArmored(t, s) ? h("small", { class: "cons warn" }, `塩の殻が受ける。角を折るまで、傷は${SALT_DMG}しか通らない`) : null,
              lost ? h("small", { class: "cons" }, lost) : null,
              t.ai === "boss" && s === "core" ? edaNote(t) : null,
              h(
                "small",
                { class: "why" },
                hi.parts.map((x) => h("span", { class: "nw" }, `${x.label}${x.value >= 0 ? "+" : ""}${x.value}`)),
              ),
            ),
            h("span", { class: "pct" }, String(hi.chance), h("small", null, "%")),
          );
        }),
      ),
      t.ai === "boss" && t.parts.back && hornHidden(b, t, "back") && t.parts.back.hp > 0
        ? h(
            "p",
            { class: "aim-note" },
            (() => {
              const n = nextRing(b, t);
              return `角は胴の陰にあって撃てない。${n === null ? "もう鳴らさない" : `第${n + 1}番だけ、持ち上がった角を狙える`}`;
            })(),
          )
        : null,
      h(
        "p",
        { class: "muted" },
        stoneNextTurn(b, u.x, u.y)
          ? h("b", { class: "red" }, `${u.name}の升はこの番の終わりに潮に呑まれる。撃てばここで止まり、乗り手ごと石になる。`)
          : null,
        app.touch
          ? `撃つと${u.name}の${u.ap > 1 ? `行動は残り${u.ap}つとも` : "最後の行動が"}尽きる。行を押して撃つ。もう一度［撃つ］で次の的。`
          : `撃つと${u.name}の${u.ap > 1 ? `行動は残り${u.ap}つとも` : "最後の行動が"}尽きる。数字キーか行を押して撃つ。［${keyLabel(app.settings.keys.attack)}］で次の的、［${keyLabel(app.settings.keys.cancel)}］で戻る。`,
      ),
    );
  };

  const edaNote = (t: Unit) => {
    const spot = ejectSpot(b, t);
    if (!spot) return h("small", { class: "cons warn" }, "ここで倒すと、エダはまわりの潮に呑まれて助けられない");
    return h(
      "small",
      { class: "cons" },
      spot.x === t.x && spot.y === t.y
        ? "ここで倒せば、エダはこの升に投げ出される。隣から背負える"
        : "この升は次に潮に呑まれる。倒せば、エダは隣の潮の外の升へ投げ出される",
    );
  };

  const pickupSheet = (p: Pickup) =>
    h(
      "section",
      { class: "sheet" },
      h(
        "header",
        null,
        seal("荷"),
        h("div", null, h("h3", null, p.label), h("small", null, "上下左右の隣の升から拾える。斜めからは届かない")),
      ),
      h(
        "ul",
        { class: "carried" },
        p.items.map((it) => h("li", null, `${cargoLine(it)}　重さ${cargoWeight(it)}`)),
      ),
    );

  const tideLater = () => {
    for (let k = 1; k < forecast.length; k++)
      if (forecast[k]!.some((f, y) => f < forecast[0]![y]!)) return `この番は動かない。第${b.turn + k}番の終わりに進む`;
    return `この番は動かない。第${b.turn + forecast.length}番の終わりまで進まない`;
  };

  const tideTurnsAt = (x: number, y: number) => {
    for (let k = 0; k < forecast.length; k++) if (x >= forecast[k]![y]!) return k + 1;
    return 0;
  };

  const hintFor = (): { text: string; tile?: { x: number; y: number }; id: string } | null => {
    if (!app.settings.hints || busy() || mode.k === "dialog") return null;
    const allies = activeAllies();
    const sel = unit(selected);
    const seen = (id: string) => app.meta.seenHints.includes(id) && !shownHints.has(id);
    if (b.mission === "outpost" && c.stats.battles <= 1) {
      const roku = b.pickups.find((p) => p.items.some((i) => i.kind === "person"));
      const carrying = allies.find((u) => u.cargo.some((i) => i.kind === "person"));
      if (!sel) return { id: "t-select", text: "自分の殻を押して選ぶ", tile: allies[0] };
      if (mode.k === "target") return { id: "t-aim", text: "狙う部位を選ぶ。胴を壊せば倒れる。数字は当たる見込み" };
      if (roku && sel.ap > 0 && !sel.foot && !carrying) {
        if (adjacentOrSame(sel.x, sel.y, roku.x, roku.y))
          return { id: "t-pick", text: `［拾う${app.key("pickup")}］で作業員を積む`, tile: roku };
        return {
          id: "t-move",
          text: app.touch
            ? "黄の升を押すと道筋が出る。同じ升をもう一度押すと歩く。朱の作業員の隣へ"
            : "黄の升を押すとそこまで歩く。朱の丸の作業員の隣へ",
          tile: roku,
        };
      }
      if (carrying) {
        const ex = onExtract(b, carrying);
        return {
          id: "t-extract",
          text: ex
            ? `［離脱${app.key("extract")}］で母脚へ戻る`
            : !westExit
              ? "朱の破線の升まで行けば離脱できる"
              : app.narrow
                ? "盤の下の端、朱の破線の升まで下がる"
                : "西の端、朱の破線の升まで下がる",
          tile: ex ? carrying : westExit ? { x: 0, y: carrying.y } : nearestExit(carrying),
        };
      }
      if (sel.ap > 0 && attackables(sel).length) return { id: "t-attack", text: "赤い括弧の敵を押すと、狙う部位を選べる" };
      if (allies.every((u) => u.ap === 0))
        return { id: "t-end", text: `［番を終える${app.key("endTurn")}］。1の付いた升は、この番の終わりに潮に呑まれる` };
    }
    if (onlyFootLeft(b)) return { id: "retreat", text: "動ける殻はもう無い。［退く］で徒歩の者を戻り口まで歩かせ、戦いを畳む" };
    const aimed = allies.find((u) => !u.foot && aimedAt(b, u).length);
    if (aimed && !seen("aim"))
      return {
        id: "aim",
        text: "赤い線は次の敵の番の狙い。線の先の殻が離脱すれば、敵は次の殻へ狙いを移して撃つ。届かない所へ下がるか、先に倒す",
        tile: aimed,
      };
    const puller = allies.find((u) => pulling(b, u));
    if (puller && !seen("pull"))
      return {
        id: "pull",
        text: `部品を重さ${PULL_AT}以上積んだ殻は潮を引く。その殻の列と両隣の列の潮が番ごとに1列余分に寄る。早めに離脱するか、荷を下ろす`,
        tile: puller,
      };
    if (lureWeight(b) >= LURE_AT && !seen("lure"))
      return {
        id: "lure",
        text: `出ている殻の荷が、人を除いて合わせて重さ${LURE_AT}以上になると、匂いが潮へ流れる。${LURE_WARN}番後に、荷の一番重い殻の列へ白化獣が寄る。荷を積んだ殻から先に離脱する`,
      };
    if (gateClosed(b) && !seen("gate"))
      return {
        id: "gate",
        text: `西の口は塩の門で閉じている。［門を撃つ${app.key("breach")}］で崩すか、白蛇の背の角を折る。門を撃たれた白蛇は早めに角を鳴らし、次の番に角が撃てる。徒歩の者は門の隙間を抜けられる`,
      };
    if (allies.some((u) => u.foot) && !seen("foot"))
      return { id: "foot", text: `殻を失った乗り手は歩いて逃げられる。隣の僚機で［背負う${app.key("carry")}］` };
    if (b.pickups.some((p) => p.items.some((i) => i.kind === "part")) && !seen("wreck"))
      return { id: "wreck", text: "倒した殻の残骸は、壊れていない部位を持ち帰れる。荷が重いほど歩みは落ちる" };
    if (b.units.some((u) => u.side === "enemy" && u.state === "active" && u.ai === "boss") && !seen("boss"))
      return {
        id: "boss",
        text: `白蛇の背の角が潮を招き、門を立てる。角を鳴らした番、白蛇は撃たない。背を狙って折れば、潮も門も止まり、潮守は去る。折られた白蛇は次の敵の番、動けない。白蛇を倒すと、従っていた潮が次の番から番ごとに${FLOOD_RATE}升多く流れ込む`,
      };
    if (b.units.some((u) => u.side === "enemy" && u.state === "active" && u.ai === "keeper") && !seen("keeper"))
      return { id: "keeper", text: "潮守は潮の中を歩いてくる。白い升の中からも来る" };
    return null;
  };

  const refreshUi = () => {
    if (!top) return;
    const u = unit(selected);
    const maxAdv = forecast[0] ? Math.max(0, ...b.tide.front.map((f, y) => Math.ceil(f) - forecast[0]![y]!)) : 0;
    top.replaceChildren(
      h("div", { class: "bt-title" }, h("h2", null, m.name), h("small", null, m.place)),
      h(
        "div",
        { class: "bt-turn" },
        h("b", null, `第${b.turn}番`),
        h(
          "span",
          { class: b.phase === "ally" ? "" : "red" },
          b.phase === "ally" ? "こちらの番" : b.phase === "enemy" ? "相手の番" : "終わり",
        ),
      ),
      h(
        "div",
        { class: "bt-tide" },
        h("span", { class: "lbl" }, "潮"),
        h("span", null, maxAdv > 0 ? `この番の終わりに最大${maxAdv}升進む` : tideLater()),
        b.tide.pending ? h("span", { class: "red" }, "角に招かれた列が2升進む") : null,
        lureWeight(b) >= LURE_AT ? h("span", { class: "red" }, `荷の匂い　重さ${lureWeight(b)}。番ごとに白化獣が寄る`) : null,
        leavingEnds(b) ? h("span", { class: "red ends" }, "いま帰ると潮に追いつかれ、渡りが終わる") : null,
        b.tide.flood !== undefined ? h("span", { class: "red" }, `なだれ込む潮　番ごとに＋${FLOOD_RATE}升`) : null,
        gateMendTurn(b) !== null
          ? h(
              "span",
              { class: "red" },
              gateMendTurn(b) === b.turn ? "崩れた門はこの番の終わりに立ち直る" : `崩れた門は第${gateMendTurn(b)}番の終わりに立ち直る`,
            )
          : null,
      ),
      h(
        "div",
        { class: "bt-obj" },
        m.objective,
        (() => {
          const pu = pursuers(b);
          const parts = [
            pu.beasts ? `${pu.names}は潮を${tideDays(app.c!, pu.beasts * PURSUIT_TIDE)}日早める` : "",
            pu.raiders
              ? `野盗${pu.raiders}人は糧を${pu.raiders * PURSUIT_FOOD}${trails(app.c!, b.mission) ? "盗み、峠へ先回りする" : "盗む"}`
              : "",
            pu.boss ? `角の折れていない白蛇は潮を${tideDays(app.c!, PURSUIT_BOSS)}日早め、母脚の最後尾の${TERMS.hornToll}人が呑まれる` : "",
          ].filter(Boolean);
          return parts.length ? h("small", null, `残して帰れば、${parts.join("。")}`) : null;
        })(),
      ),
      app.narrow
        ? h(
            "button",
            {
              class: `legend-toggle ${legendOpen ? "on" : ""}`,
              onclick: () => {
                legendOpen = !legendOpen;
                refreshUi();
              },
            },
            "読み方",
          )
        : "",
      h("button", { class: "corner-menu", onclick: () => app.openMenu() }, app.narrow ? "記録" : "記録・設定"),
    );
    left.classList.toggle("open", sheetOpen);
    left.replaceChildren(u ? unitSheet(u) : h("section", { class: "sheet empty" }, h("p", { class: "muted" }, "自分の殻を押して選ぶ。")));
    const hoverUnit = hover ? disp.units.find((x) => x.state === "active" && x.x === hover!.x && x.y === hover!.y) : undefined;
    const hoverPick = hover ? b.pickups.find((p) => p.x === hover!.x && p.y === hover!.y) : undefined;
    const t = mode.k === "target" ? unit(mode.target) : undefined;
    if (u && t && mode.k === "target") right.replaceChildren(targetPanel(u, t, mode.weapon, mode.row));
    else if (hoverUnit && hoverUnit.id !== selected)
      right.replaceChildren(unitSheet(b.units.find((x) => x.id === hoverUnit.id) ?? hoverUnit));
    else if (hoverPick) right.replaceChildren(pickupSheet(hoverPick));
    else if (mode.k === "pull")
      right.replaceChildren(h("section", { class: "sheet" }, h("p", null, "引き寄せる荷を押す。2〜4升先、見通せる荷だけ。")));
    else if (mode.k === "gate")
      right.replaceChildren(
        h(
          "section",
          { class: "sheet" },
          h("p", null, "崩す門の升を押す。数字は門の残り。崩れた升は殻が通れる。"),
          app.narrow
            ? null
            : h(
                "p",
                null,
                "白蛇の角が折れるか、白蛇が倒れれば、門はすべて崩れる。崩れた門は、角が鳴ると立ち直る。角を鳴らした番、白蛇は撃たない。",
              ),
        ),
      );
    else if (mode.k === "mend") right.replaceChildren(h("section", { class: "sheet" }, h("p", null, "継ぐ僚機を押す。")));
    else if (!app.narrow || legendOpen) right.replaceChildren(legend());
    else right.replaceChildren();
    right.classList.toggle("on", right.childElementCount > 0);
    const acts = busy() ? [] : actionsFor(u);
    actions.replaceChildren(
      ...acts.map((a) =>
        h(
          "button",
          {
            class: `act ${a.id === "endTurn" ? "end" : ""} ${a.enabled ? "" : "off"}`,
            title: a.enabled ? (a.tip ?? "") : (a.why ?? ""),
            onclick: () => {
              if (!a.enabled) {
                audio.play("deny");
                if (a.why) app.toast(a.why, "warn");
                return;
              }
              audio.play("click");
              a.on();
            },
          },
          a.id === "retreat" ? null : h("span", { class: "keycap" }, keyLabel(app.settings.keys[a.id])),
          a.label,
        ),
      ),
    );
    logEl.replaceChildren(...b.log.slice(-5).map((l) => h("li", { class: l.tone ?? "" }, l.text)));
    const hint = hintFor();
    if (hint) {
      shownHints.add(hint.id);
      hintEl.textContent = hint.text;
      hintEl.classList.add("on");
    } else hintEl.classList.remove("on");
  };

  const legend = () =>
    h(
      "section",
      { class: "sheet legend" },
      h("h4", null, "地図の読み方"),
      h(
        "ul",
        null,
        h("li", null, h("i", { class: "sw tide" }), "白　潮。触れた殻は石になる"),
        h("li", null, h("i", { class: "sw hatch" }), "斜線と数字　潮が来る升。1はこの番の終わり、2はその次の番の終わり"),
        h("li", null, h("i", { class: "sw exit" }), "朱の破線　ここで離脱できる"),
        h("li", null, h("i", { class: "sw reach" }), "黄　この番に歩ける升"),
        b.gate?.length ? h("li", null, h("i", { class: "sw gate" }), "白い列　塩の門。数字は残り。崩せば殻が通れる") : null,
      ),
    );

  const onIdle = () => {
    refreshForecast();
    if (b.phase === "ended") {
      if (!endShown) showEnd();
      return;
    }
    if (b.turn !== lastTurnSaved) {
      lastTurnSaved = b.turn;
      app.autosave();
    }
    const u = unit(selected);
    if (!u || u.state !== "active" || (u.ap === 0 && activeAllies().some((x) => x.ap > 0))) {
      const next = activeAllies().find((x) => x.ap > 0);
      selected = next?.id ?? (u?.state === "active" ? u.id : undefined);
    }
    refreshReach();
    refreshUi();
  };

  const showEnd = () => {
    endShown = true;
    for (const id of shownHints) if (!app.meta.seenHints.includes(id)) app.meta.seenHints.push(id);
    app.persistMeta();
    const res = b.result;
    const out = b.units.filter((u) => u.side === "ally" && u.state === "out");
    const shells = out.filter((u) => !u.foot);
    const walked = out.filter((u) => u.foot);
    const lost = b.units.filter((u) => u.side === "ally" && u.state === "stone");
    const brought = out.flatMap((u) => u.cargo.map((it) => cargoLine(it)));
    const ends = res === "escaped" && leavingEnds(b);
    audio.setMood(res === "escaped" && !ends ? "hub" : "over");
    openDialog(
      "end",
      h("p", { class: "kicker" }, m.name),
      h(
        "h3",
        null,
        ends
          ? "戻った母脚に、潮が追いついた"
          : res === "escaped"
            ? "母脚へ戻った"
            : res === "leaderLost"
              ? "先導が潮に呑まれた"
              : "誰も戻らなかった",
      ),
      h(
        "dl",
        null,
        h("dt", null, "戻った殻"),
        h("dd", null, shells.map((u) => u.name).join("、") || "なし"),
        walked.length ? h("dt", null, "歩いて戻った乗り手") : null,
        walked.length ? h("dd", null, walked.map((u) => u.name).join("、")) : null,
        lost.length ? h("dt", null, "石になった") : null,
        lost.length ? h("dd", null, lost.map((u) => u.name).join("、")) : null,
        h("dt", null, "持ち帰る荷"),
        h("dd", null, brought.join("、") || "なし"),
      ),
      h(
        "div",
        { class: "dlg-actions" },
        h(
          "button",
          {
            class: "btn primary",
            onclick: () => {
              endBattle(c);
              app.sync();
            },
          },
          ends || res === "leaderLost" ? "続ける" : "甲板へ",
        ),
      ),
    );
  };

  const playSoundForShot = (ev: Extract<BattleEventSnap, { t: "shot" }>) => {
    if (ev.melee) audio.play("melee");
    else if (ev.weapon.includes("砲")) audio.play("cannon");
    else audio.play("shot");
  };

  const startNext = () => {
    const ev = queue.shift();
    if (!ev) {
      anim = null;
      onIdle();
      return;
    }
    const sp = app.animScale;
    let dur = 0.3;
    const prev = disp;
    if (view.rot) {
      const id = "unit" in ev ? ev.unit : undefined;
      const u = id ? (prev.units.find((x) => x.id === id) ?? ev.snap.units.find((x) => x.id === id)) : undefined;
      const last = ev.t === "move" ? ev.path[ev.path.length - 1] : undefined;
      if (last) view.follow(last.x);
      else if (u) view.follow(u.x);
    }
    switch (ev.t) {
      case "move":
        dur = (Math.max(1, ev.path.length - 1) * 0.12) / sp;
        break;
      case "shot":
        dur = 0.62 / sp;
        playSoundForShot(ev);
        {
          const a = prev.units.find((u) => u.id === ev.unit);
          const t = prev.units.find((u) => u.id === ev.target);
          if (a && t) fx.push({ k: "tracer", x1: a.x, y1: a.y, x2: t.x, y2: t.y, hit: ev.hit, melee: ev.melee, t0: now, dur: dur * 0.55 });
        }
        break;
      case "stone":
        dur = 0.7 / sp;
        audio.play("stone");
        {
          const u = prev.units.find((x) => x.id === ev.unit) ?? ev.snap.units.find((x) => x.id === ev.unit);
          if (u) fx.push({ k: "crack", x: u.x, y: u.y, t0: now, dur });
          if (u) fx.push({ k: "text", x: u.x, y: u.y, text: "石化", color: P.ink2, t0: now, dur: 1.2, size: 18 });
        }
        break;
      case "tide":
        dur = 0.8 / sp;
        if (ev.after.some((a, i) => a < ev.before[i]!)) audio.play("tide");
        break;
      case "call":
        dur = 0.9 / sp;
        audio.play("call");
        fx.push({ k: "rows", rows: ev.rows, t0: now, dur });
        break;
      case "wall":
        dur = 0.5 / sp;
        audio.play("tide");
        for (const cell of ev.cells) fx.push({ k: "ring", x: cell.x, y: cell.y, t0: now, dur, color: P.tideEdge });
        break;
      case "spawn": {
        dur = 0.45 / sp;
        const u = ev.snap.units.find((x) => x.id === ev.unit);
        if (u) fx.push({ k: "ring", x: u.x, y: u.y, t0: now, dur, color: u.side === "ally" ? P.ochre : P.red });
        break;
      }
      case "extract": {
        dur = 0.5 / sp;
        audio.play("extract");
        const u = prev.units.find((x) => x.id === ev.unit);
        if (u) fx.push({ k: "ring", x: u.x, y: u.y, t0: now, dur, color: P.red });
        if (u) fx.push({ k: "text", x: u.x, y: u.y, text: u.side === "ally" ? "離脱" : "逃走", color: P.red, t0: now, dur: 1, size: 16 });
        break;
      }
      case "gate": {
        dur = (ev.unit ? 0.55 : 0.9) / sp;
        audio.play(ev.fell ? "stone" : "hit");
        const a = ev.unit ? prev.units.find((x) => x.id === ev.unit) : undefined;
        for (const cell of ev.cells) {
          if (a)
            fx.push({
              k: "tracer",
              x1: a.x,
              y1: a.y,
              x2: cell.x,
              y2: cell.y,
              hit: true,
              melee: cheb(a.x, a.y, cell.x, cell.y) <= 1,
              t0: now,
              dur: dur * 0.5,
            });
          fx.push({ k: "crack", x: cell.x, y: cell.y, t0: now, dur });
          if (a)
            fx.push({
              k: "text",
              x: cell.x,
              y: cell.y,
              text: ev.fell ? "崩れた" : `門 −${ev.dmg}`,
              color: P.red,
              t0: now,
              dur: 1.1,
              size: 16,
            });
        }
        break;
      }
      case "pickup":
      case "pull":
      case "carry":
      case "drop":
        dur = 0.3 / sp;
        audio.play("pickup");
        break;
      case "overwatch": {
        dur = 0.3 / sp;
        const u = prev.units.find((x) => x.id === ev.unit);
        if (u) fx.push({ k: "text", x: u.x, y: u.y, text: "構え", color: P.ink, t0: now, dur: 0.8, size: 15 });
        break;
      }
      case "mend": {
        dur = 0.4 / sp;
        const u = prev.units.find((x) => x.id === ev.target);
        if (u) fx.push({ k: "text", x: u.x, y: u.y, text: `+${ev.amount}`, color: P.olive, t0: now, dur: 1, size: 18 });
        break;
      }
      case "eject": {
        dur = 0.4 / sp;
        const u = ev.snap.units.find((x) => x.id === ev.unit);
        if (u) fx.push({ k: "text", x: u.x, y: u.y, text: "脱出", color: P.ochre, t0: now, dur: 1.1, size: 16 });
        break;
      }
      case "phase":
        dur = ev.phase === "ally" ? 0.7 / sp : 0.35 / sp;
        if (ev.phase === "ally") {
          banner = { text: `第${b.turn}番`, sub: "こちらの番", t0: now };
          audio.play("turn");
        } else if (ev.phase === "enemy") banner = { text: "相手の番", sub: "", t0: now };
        break;
    }
    anim = { ev, t0: now, dur, prev, hitDone: false };
  };

  const finishAnim = () => {
    if (!anim) return;
    disp = anim.ev.snap;
    front = [...disp.front];
    anim = null;
  };

  const posMap = () => {
    const pos = new Map<string, { x: number; y: number; facing: number }>();
    if (anim?.ev.t === "move") {
      const ev = anim.ev;
      const p = Math.min(1, (now - anim.t0) / anim.dur);
      const segs = ev.path.length - 1;
      if (segs > 0) {
        const f = p * segs;
        const i = Math.min(segs - 1, Math.floor(f));
        const a = ev.path[i]!;
        const z = ev.path[i + 1]!;
        const k = f - i;
        pos.set(ev.unit, { x: a.x + (z.x - a.x) * k, y: a.y + (z.y - a.y) * k, facing: Math.atan2(z.y - a.y, z.x - a.x) });
      }
    }
    return pos;
  };

  let lastStepTile = -1;

  const tick = () => {
    if (!anim) {
      if (queue.length) startNext();
      return;
    }
    const p = (now - anim.t0) / anim.dur;
    const ev = anim.ev;
    if (ev.t === "move") {
      const tile = Math.floor(p * (ev.path.length - 1));
      if (tile !== lastStepTile) {
        lastStepTile = tile;
        audio.play("step");
      }
    }
    if (ev.t === "shot" && !anim.hitDone && p > 0.5) {
      anim.hitDone = true;
      const t = ev.snap.units.find((u) => u.id === ev.target) ?? anim.prev.units.find((u) => u.id === ev.target);
      if (t) {
        if (ev.hit) {
          audio.play("hit");
          fx.push({ k: "burst", x: t.x, y: t.y, t0: now, dur: 0.45, big: ev.destroyed.length > 0 });
          fx.push({
            k: "text",
            x: t.x,
            y: t.y,
            text: `${SLOT_NAME[ev.redirected ?? ev.slot]} −${ev.dmg}${ev.destroyed.length ? "　壊" : ""}`,
            color: P.red,
            t0: now,
            dur: 1.1,
            size: 17,
          });
          if (ev.destroyed.length && app.settings.shake) shake = 7;
        } else {
          audio.play("miss");
          fx.push({ k: "text", x: t.x, y: t.y, text: "外れ", color: P.ink2, t0: now, dur: 0.9, size: 15 });
        }
        if (ev.downed) {
          audio.play("down");
          fx.push({ k: "splat", x: t.x, y: t.y, t0: now, dur: 0.8 });
          if (app.settings.shake) shake = 10;
        }
      }
      disp = ev.snap;
    }
    if (ev.t === "tide") {
      const k = Math.min(1, p);
      front = ev.before.map((bf, i) => bf + (ev.after[i]! - bf) * k);
    }
    if (p >= 1) {
      lastStepTile = -1;
      finishAnim();
      if (queue.length) startNext();
      else onIdle();
    }
  };

  const handleClick = (x: number, y: number) => {
    if (busy() || mode.k === "dialog") return;
    if (!inside(b, x, y)) {
      selectUnit(undefined);
      return;
    }
    const u = unit(selected);
    const there = b.units.find((t) => t.state === "active" && t.x === x && t.y === y);
    if (mode.k === "pull" && u) {
      const pk = pullTargets(u).find((p) => p.x === x && p.y === y);
      if (pk) {
        if (run({ t: "pull", unit: u.id, weapon: weapons(u).find((w) => w.w.pull)!.slot, pickup: pk.id })) audio.play("pickup");
      } else {
        mode = { k: "idle" };
        refreshReach();
        refreshUi();
      }
      return;
    }
    if (mode.k === "gate" && u) {
      const ws = gateWeapons(b, u)
        .filter((w) => gateTargets(b, u, w.slot).some((g) => g.x === x && g.y === y))
        .sort((a, z) => z.w.dmg - a.w.dmg);
      if (ws.length) run({ t: "breakGate", unit: u.id, weapon: ws[0]!.slot, x, y });
      else {
        mode = { k: "idle" };
        refreshReach();
        refreshUi();
      }
      return;
    }
    if (mode.k === "mend" && u) {
      if (there && mendTargets(u).includes(there)) openMend(u, there);
      else {
        mode = { k: "idle" };
        refreshUi();
      }
      return;
    }
    if (there?.side === "ally") {
      selectUnit(there.id);
      return;
    }
    if (there?.side === "enemy" && u) {
      if (weapons(u).some((w) => canAttack(b, u, w.slot, there))) startTarget(there);
      else {
        audio.play("deny");
        app.toast(u.ap < 1 ? "行動が残っていない" : "届かない、または見通せない", "warn");
      }
      return;
    }
    if (u && mode.k === "target") {
      mode = { k: "idle" };
      refreshReach();
      refreshUi();
      return;
    }
    const pk = b.pickups.find((p) => p.x === x && p.y === y);
    if (u && pk && adjacentOrSame(u.x, u.y, pk.x, pk.y) && u.ap >= 1 && !u.foot) {
      const walkable = !!reach && reach.has(idx(b, x, y)) && !(x === u.x && y === u.y);
      const fits = pk.items.some((it) => cargoWeight(it) <= capacity(b, u));
      if (!fits && walkable) {
        run({ t: "move", unit: u.id, x, y });
        return;
      }
      openPickup(u, pk, walkable ? { x, y } : undefined);
      return;
    }
    if (u && reach && reach.has(idx(b, x, y)) && !(x === u.x && y === u.y)) {
      run({ t: "move", unit: u.id, x, y });
      return;
    }
    if (u && !(x === u.x && y === u.y) && mode.k === "idle") {
      audio.play("deny");
      if (u.ap < 1) app.toast(`${u.name}は行動が残っていない`, "warn");
      else if (x >= Math.ceil(b.tide.front[y]!)) app.toast("潮の升には入れない", "warn");
      else app.toast(`届かない。${u.name}がこの番に歩けるのは黄の升まで`, "warn");
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    const t = view.tileAt(e.clientX, e.clientY);
    const nh = t && inside(b, t.x, t.y) ? t : null;
    const changed = nh?.x !== hover?.x || nh?.y !== hover?.y;
    hover = nh;
    if (changed) {
      if (mode.k !== "target") refreshUi();
      updateTip(e.clientX, e.clientY);
    } else positionTip(e.clientX, e.clientY);
  };

  const positionTip = (cx: number, cy: number) => {
    if (app.narrow) {
      tip.style.transform = "";
      return;
    }
    tip.style.transform = `translate(${Math.min(app.w - 260, cx + 18)}px, ${Math.min(app.h - 120, cy + 18)}px)`;
  };

  const updateTip = (cx: number, cy: number) => {
    if (!hover || busy()) {
      tip.classList.remove("on");
      return;
    }
    const { x, y } = hover;
    const lines: string[] = [];
    const isTide = x >= Math.ceil(front[y]!);
    const pk = b.pickups.find((p) => p.x === x && p.y === y);
    if (pk) lines.push(`荷　${pk.items.map((i) => `${cargoLine(i)}（重さ${cargoWeight(i)}）`).join("、")}`);
    if (isTide) lines.push("潮　入れば石になる");
    else {
      lines.push(TERRAIN_INFO[terrainAt(b, x, y)] ?? "");
      if (b.height[idx(b, x, y)]! > 0) lines.push("高台　撃ち下ろしは命中+10");
      if (b.extract[idx(b, x, y)]) lines.push("朱の破線　ここで離脱できる");
      const k = tideTurnsAt(x, y);
      if (k) lines.push(k === 1 ? "この番の終わりに潮が来る" : `第${b.turn + k - 1}番の終わりに潮が来る`);
    }
    const u = unit(selected);
    if (u && reach?.has(idx(b, x, y)) && !(u.x === x && u.y === y)) {
      const path = pathTo(b, reach, x, y);
      lines.push(
        `ここまで歩く（${path.length - 1}升）${pendingMove && pendingMove.x === x && pendingMove.y === y ? "　もう一度押すと歩く" : ""}`,
      );
    }
    tip.replaceChildren(h("b", null, `${String.fromCharCode(65 + x)}${y + 1}`), ...lines.map((l) => h("span", null, l)));
    tip.classList.toggle("go", !!pendingMove);
    tip.classList.add("on");
    positionTip(cx, cy);
  };

  const clearInspect = () => {
    pendingMove = null;
    hover = null;
    tip.classList.remove("on");
  };

  const handleTap = (x: number, y: number) => {
    if (mode.k === "dialog") return;
    if (!inside(b, x, y)) {
      clearInspect();
      if (mode.k !== "idle") {
        mode = { k: "idle" };
        refreshReach();
      }
      refreshUi();
      return;
    }
    const u = unit(selected);
    const there = b.units.find((t) => t.state === "active" && t.x === x && t.y === y);
    if (mode.k === "pull" || mode.k === "mend" || mode.k === "gate" || there?.side === "ally") {
      clearInspect();
      handleClick(x, y);
      return;
    }
    if (there?.side === "enemy" && u && weapons(u).some((w) => canAttack(b, u, w.slot, there))) {
      clearInspect();
      startTarget(there);
      return;
    }
    if (there?.side === "enemy" && u && mode.k === "idle") {
      audio.play("deny");
      app.toast(u.ap < 1 ? `${u.name}は行動が残っていない` : `${u.name}からは届かない、または見通せない`, "warn");
    }
    if (u && mode.k === "idle" && reach && reach.has(idx(b, x, y)) && !(x === u.x && y === u.y) && !there) {
      if (pendingMove && pendingMove.x === x && pendingMove.y === y) {
        clearInspect();
        handleClick(x, y);
        return;
      }
      pendingMove = { x, y };
      hover = { x, y };
      audio.play("hover");
      updateTip(0, 0);
      refreshUi();
      keepVisible(x, y);
      return;
    }
    const pk = b.pickups.find((p) => p.x === x && p.y === y);
    if (u && pk && adjacentOrSame(u.x, u.y, pk.x, pk.y) && u.ap >= 1 && !u.foot && mode.k === "idle") {
      clearInspect();
      handleClick(x, y);
      return;
    }
    if (mode.k !== "idle") {
      mode = { k: "idle" };
      refreshReach();
    }
    pendingMove = null;
    hover = { x, y };
    updateTip(0, 0);
    refreshUi();
    keepVisible(x, y);
  };
  const keepVisible = (x: number, y: number) => {
    const limit = Math.min(
      actions.getBoundingClientRect().top,
      ...[right, root.querySelector(".bt-leftcol")]
        .filter((e): e is Element => !!e && (e as HTMLElement).offsetParent !== null && e.getBoundingClientRect().height > 0)
        .map((e) => e.getBoundingClientRect().top),
    );
    view.reveal(x, y, limit);
  };

  let touch: { y: number; pan: number; moved: boolean; tap: boolean } | null = null;
  let ghost: { until: number; x: number; y: number } | null = null;
  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).id !== "bt-hit") return;
    if (e.pointerType !== "mouse") {
      if (busy()) app.held.add("fast");
      touch = { y: e.clientY, pan: view.panY, moved: false, tap: !busy() };
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    if (e.button === 2) {
      if (mode.k !== "idle") {
        mode = { k: "idle" };
        refreshReach();
        refreshUi();
      } else selectUnit(undefined);
      return;
    }
    const t = view.tileAt(e.clientX, e.clientY);
    tip.classList.remove("on");
    if (t) handleClick(t.x, t.y);
  };

  return {
    mood: b.units.some((u) => u.ai === "boss") ? "boss" : m.music === "tension" ? "tension" : "battle",
    mount(_app, el) {
      el.className = "battle-screen";
      root = el;
      app.debugTile = (x, y) => view.center(x, y);
      app.debugPan = () => view.panMax;
      top = h("header", { class: "bt-top" });
      left = h("aside", { class: "bt-left" });
      right = h("aside", { class: "bt-right" });
      actions = h("nav", { class: "bt-actions" });
      logEl = h("ol", { class: "bt-log" });
      hintEl = h("div", { class: "bt-hint" });
      tip = h("div", { class: "bt-tip" });
      dialog = h("div", { class: "bt-dialog" });
      bannerEl = h("div", { class: "bt-banner" });
      const hit = h("div", { id: "bt-hit", class: "bt-hit", oncontextmenu: (e: Event) => e.preventDefault() });
      hit.addEventListener("pointermove", (e) => {
        if (e.pointerType === "mouse") return onPointerMove(e);
        if (!touch) return;
        if (Math.abs(e.clientY - touch.y) > 10) touch.moved = true;
        if (touch.moved) view.setPan(touch.pan - (e.clientY - touch.y));
      });
      hit.addEventListener("pointerdown", onDown);
      hit.addEventListener("pointerup", (e) => {
        app.held.delete("fast");
        if (touch && touch.tap && !touch.moved && !busy()) {
          ghost = { until: performance.now() + 700, x: e.clientX, y: e.clientY };
          const t = view.tileAt(e.clientX, e.clientY);
          if (t) handleTap(t.x, t.y);
        }
        touch = null;
      });
      hit.addEventListener("pointercancel", () => {
        app.held.delete("fast");
        touch = null;
      });
      hit.addEventListener("wheel", (e) => {
        if (view.rot) view.setPan(view.panY + e.deltaY);
      });
      hit.addEventListener("pointerleave", (e) => {
        if (e.pointerType !== "mouse") return;
        hover = null;
        tip.classList.remove("on");
      });
      left.addEventListener("click", () => {
        if (!app.narrow) return;
        sheetOpen = !sheetOpen;
        refreshUi();
      });
      el.addEventListener(
        "click",
        (e) => {
          const g = ghost;
          ghost = null;
          if (!g || performance.now() > g.until || e.target === hit) return;
          if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 24) return;
          e.stopPropagation();
          e.preventDefault();
        },
        true,
      );
      leftcol = h("div", { class: "bt-leftcol" }, left, logEl);
      el.append(hit, top, leftcol, right, hintEl, actions, tip, dialog, bannerEl);
      refreshForecast();
      selected = activeAllies()[0]?.id;
      lastTurnSaved = b.turn;
      if (b.phase === "enemy") {
        queue.push(...b.events.splice(0));
      }
      if (b.phase === "ended") onIdle();
      refreshReach();
      refreshUi();
      if (b.turn === 1 && b.phase === "ally") banner = { text: m.name, sub: m.intro ?? m.objective, t0: 0.001 };
    },
    resize(w, hh) {
      view.dpr = app.dpr;
      if (app.narrow) {
        const topH = top.getBoundingClientRect().height;
        const actH = actions.getBoundingClientRect().height;
        root.style.setProperty("--act-h", `${actH}px`);
        root.style.setProperty("--top-h", `${topH}px`);
        const bottomH = actH + 76 + 52;
        view.layout(b, w, hh, topH, bottomH, 0, true);
        return;
      }
      const side = w > 1100 ? 300 : 240;
      view.layout(b, w, hh, 96, 92, side);
    },
    frame(t) {
      now = t;
      if (banner && banner.t0 === 0.001) banner.t0 = t;
      view.dpr = app.dpr;
      tick();
      fx = fx.filter((f) => now - f.t0 < f.dur);
      shake = Math.max(0, shake - 0.6);
      const u = unit(selected);
      const tgt = mode.k === "target" ? mode.target : undefined;
      const targets = u && !busy() && mode.k !== "dialog" ? new Set(attackables(u).map((x) => x.id)) : undefined;
      let path: { x: number; y: number }[] | undefined;
      if (u && reach && hover && reach.has(idx(b, hover.x, hover.y)) && !busy()) path = pathTo(b, reach, hover.x, hover.y);
      const gateHi =
        u && mode.k === "gate"
          ? new Set(gateWeapons(b, u).flatMap((w) => gateTargets(b, u, w.slot).map((g) => idx(b, g.x, g.y))))
          : undefined;
      const pickHi =
        u && mode.k === "pull"
          ? new Set(pullTargets(u).map((p) => p.id))
          : u && !busy() && u.ap > 0 && !u.foot
            ? new Set(pickupsNear(b, u).map((p) => p.id))
            : undefined;
      let enemyReach: Set<number> | undefined;
      const hu = hover
        ? b.units.find((x) => x.state === "active" && x.side === "enemy" && x.x === hover!.x && x.y === hover!.y)
        : undefined;
      if (hu && !busy() && mode.k === "idle") enemyReach = new Set(reachable(b, hu, moveRange(b, hu)).keys());
      const hint = hintFor();
      const aims =
        !busy() && b.phase === "ally" && mode.k !== "dialog"
          ? b.units
              .filter((e) => e.side === "enemy" && e.state === "active")
              .flatMap((e) => {
                const t = intentOf(b, e);
                return t ? [{ from: e.id, to: t.id, strong: hu === e || (!hu && selected === t.id) }] : [];
              })
          : undefined;
      const vm: ViewModel = {
        b,
        snap: disp,
        front,
        forecast: busy() ? [] : forecast,
        selected: busy() ? undefined : selected,
        reach: reach && !busy() ? new Set([...reach.keys()].filter((k) => !(u && k === idx(b, u.x, u.y)))) : undefined,
        enemyReach,
        path,
        targets,
        target: tgt,
        hover: hover ?? undefined,
        pos: posMap(),
        fx,
        shake,
        pickHi,
        gateHi,
        hint: hint?.tile,
        aims,
        doomed: !busy() && b.phase === "ally" ? new Set(doomedAllies().map((x) => x.id)) : undefined,
        incoming:
          !busy() && b.phase === "ally"
            ? incomingSoon(b).flatMap((r) => (r.at ? [{ ...r.at, in: r.in, name: ENEMIES[r.type]?.name ?? r.type }] : []))
            : undefined,
      };
      view.draw(vm, now);
      if (banner) {
        const age = now - banner.t0;
        const life = banner.sub && b.turn === 1 && banner.text === m.name ? 2.6 : 1.1;
        if (age > life) {
          banner = null;
          bannerEl.classList.remove("on");
        } else {
          if (!bannerEl.classList.contains("on") || bannerEl.dataset.text !== banner.text) {
            bannerEl.dataset.text = banner.text;
            bannerEl.replaceChildren(h("b", null, banner.text), banner.sub ? h("span", null, banner.sub) : "");
            bannerEl.classList.add("on");
          }
        }
      }
      audio.setIntensity(b.units.filter((x) => x.side === "enemy" && x.state === "active").length / 4);
    },
    key(e, a) {
      if (busy()) return a === "fast";
      if (mode.k === "dialog") {
        if (a === "cancel") {
          if (!endShown) closeDialog();
          refreshUi();
          return true;
        }
        if (a === "confirm") {
          const btn = dialog.querySelector<HTMLButtonElement>("button.primary:not([disabled])");
          btn?.click();
          return true;
        }
        return false;
      }
      if (mode.k === "target") {
        const d = Number(e.key);
        const t = unit(mode.target);
        if (t && d >= 1 && d <= 5) {
          const s = targetableSlots(b, t)[d - 1];
          if (s) fireAt(s);
          return true;
        }
        if (t && (e.code === "ArrowDown" || e.code === "ArrowUp")) {
          const n = targetableSlots(b, t).length;
          mode.row = (mode.row + (e.code === "ArrowDown" ? 1 : -1) + n) % n;
          refreshUi();
          return true;
        }
        if (t && a === "confirm") {
          const s = targetableSlots(b, t)[mode.row];
          if (s) fireAt(s);
          return true;
        }
      }
      if (a === "cancel") {
        if (mode.k !== "idle") {
          mode = { k: "idle" };
          refreshReach();
          refreshUi();
          return true;
        }
        return false;
      }
      if (a === "undo") {
        undoMove();
        return true;
      }
      if (a === "nextUnit") {
        cycleUnit(e.shiftKey ? -1 : 1);
        return true;
      }
      if (a === "prevUnit") {
        cycleUnit(-1);
        return true;
      }
      if (a === "endTurn") {
        endTurn();
        return true;
      }
      if (a) {
        const act = actionsFor(unit(selected)).find((x) => x.id === a);
        if (act) {
          if (act.enabled) {
            audio.play("click");
            act.on();
          } else {
            audio.play("deny");
            if (act.why) app.toast(act.why, "warn");
          }
          return true;
        }
      }
      return false;
    },
  };
}
