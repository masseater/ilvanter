import { audio } from "../audio/audio.ts";
import { CAMPAIGN_POLICIES, autoplay, chooseIndex, hubChoice, pickRoute } from "../core/autoplay.ts";
import { planAlly } from "../core/ai.ts";
import { pickupsNear, stoneNextTurn, targetableSlots } from "../core/battle.ts";
import { sceneStep } from "../core/flow.ts";
import { seedRng } from "../core/rng.ts";
import { newCampaign, type Campaign } from "../core/campaign.ts";
import { encode } from "../core/save.ts";
import type { App } from "./app.ts";

declare global {
  interface Window {
    __ilv?: Record<string, unknown>;
  }
}

export function installDebug(app: App) {
  window.__ilv = {
    audio,
    app,
    fps: () => app.fps(),
    tile: (x: number, y: number) => app.debugTile?.(x, y) ?? null,
    panMax: () => app.debugPan?.() ?? 0,
    battle: () => (app.c?.stage.t === "battle" ? app.c.stage.battle : null),
    stoneNext: (x: number, y: number) => (app.c?.stage.t === "battle" ? stoneNextTurn(app.c.stage.battle, x, y) : false),
    frameTimes: () => [...app.frameTimes],
    stage: () => app.c?.stage.t ?? "title",
    campaign: () => app.c,
    encoded: () => (app.c ? encode(app.c) : null),
    autoplay: (policy: number, seed: number, render: boolean) => {
      const c = newCampaign(seed, app.settings.difficulty, 1);
      app.c = c;
      let seen = 0;
      const r = autoplay(c, CAMPAIGN_POLICIES[policy]!, seed, 4000, (cc) => {
        if (!render) return;
        app.c = cc;
        seen++;
        if (seen % 3 === 0) app.forceSync();
      });
      app.forceSync();
      return { end: r.end, reason: r.reason, days: r.days, battles: r.battles, path: r.path, shellless: !!c.flags.pass_failed };
    },
    route: (id: string) => app.debugRoute?.(id) ?? null,
    plan: (policy: number) => {
      const st = app.c?.stage;
      if (st?.t !== "battle") return null;
      const b = st.battle;
      if (b.phase !== "ally") return null;
      for (const u of b.units) {
        if (u.side !== "ally" || u.state !== "active" || u.ap <= 0) continue;
        const cmd = planAlly(b, u, CAMPAIGN_POLICIES[policy]!.battle);
        if (!cmd) continue;
        if (cmd.t === "attack") {
          const t = b.units.find((x) => x.id === cmd.target)!;
          return { ...cmd, row: targetableSlots(b, t).indexOf(cmd.slot), tx: t.x, ty: t.y, ux: u.x, uy: u.y };
        }
        if (cmd.t === "pickup") {
          const p = b.pickups.find((x) => x.id === cmd.pickup)!;
          return { ...cmd, px: p.x, py: p.y, ux: u.x, uy: u.y, count: p.items.length, tab: pickupsNear(b, u).indexOf(p) };
        }
        if (cmd.t === "pull") {
          const p = b.pickups.find((x) => x.id === cmd.pickup)!;
          return { ...cmd, px: p.x, py: p.y, ux: u.x, uy: u.y };
        }
        if (cmd.t === "mend" || cmd.t === "carry") {
          const t = b.units.find((x) => x.id === cmd.target)!;
          return { ...cmd, tx: t.x, ty: t.y, ux: u.x, uy: u.y };
        }
        return { ...cmd, ux: u.x, uy: u.y };
      }
      return { t: "endTurn" };
    },
    choice: (policy: number, seed: number) => {
      const c = app.c;
      if (c?.stage.t !== "scene") return -1;
      const k = structuredClone(c);
      const shown = sceneStep(k);
      if (shown.kind !== "choice") return -1;
      return chooseIndex(k, CAMPAIGN_POLICIES[policy]!, shown.options, seedRng(seed + c.day));
    },
    hubPlan: (policy: number) => (app.c ? hubChoice(app.c, CAMPAIGN_POLICIES[policy]!) : null),
    nextRoute: (policy: number, seed: number) => (app.c ? pickRoute(app.c, CAMPAIGN_POLICIES[policy]!, seedRng(seed + app.c.day)) : null),
    playUntil: (policy: number, seed: number, stage: string, mission?: string) =>
      runUntil(app, newCampaign(seed, app.settings.difficulty, 1), policy, seed, stage, mission),
    continueUntil: (policy: number, seed: number, stage: string, mission?: string) =>
      app.c ? runUntil(app, app.c, policy, seed, stage, mission) : null,
  };
}

function runUntil(app: App, c: Campaign, policy: number, seed: number, stage: string, mission?: string) {
  let stopped = false;
  try {
    autoplay(c, CAMPAIGN_POLICIES[policy]!, seed, 4000, (cc) => {
      const st = cc.stage;
      if (st.t === stage && (!mission || ("mission" in st && st.mission === mission))) {
        stopped = true;
        throw new Error("stop");
      }
    });
  } catch (e) {
    if (!stopped) throw e;
  }
  app.c = c;
  app.forceSync();
  return c.stage.t;
}
