import { CAMPAIGN_POLICIES, autoplay } from "../core/autoplay.ts";
import { newCampaign } from "../core/campaign.ts";
import { encode } from "../core/save.ts";
import type { App } from "./app.ts";

declare global {
  interface Window {
    __ilv?: Record<string, unknown>;
  }
}

export function installDebug(app: App) {
  window.__ilv = {
    app,
    fps: () => app.fps(),
    tile: (x: number, y: number) => app.debugTile?.(x, y) ?? null,
    panMax: () => app.debugPan?.() ?? 0,
    battle: () => (app.c?.stage.t === "battle" ? app.c.stage.battle : null),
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
    playUntil: (policy: number, seed: number, stage: string, mission?: string) => {
      const c = newCampaign(seed, app.settings.difficulty, 1);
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
    },
  };
}
