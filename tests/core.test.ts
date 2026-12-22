import { describe, expect, test } from "vite-plus/test";
import { CAMPAIGN_POLICIES, autoplay } from "../src/core/autoplay.ts";
import { newCampaign } from "../src/core/campaign.ts";
import { setRecordEvents } from "../src/core/battle.ts";
import { decode, encode, readSave, writeSave, readHead, type KV } from "../src/core/save.ts";
import "../src/core/flow.ts";

setRecordEvents(false);

function memKV(): KV & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

describe("決定性", () => {
  test("同じ種と方針なら同じ結末と同じ記録になる", () => {
    for (const p of CAMPAIGN_POLICIES) {
      const a = newCampaign(77, "normal", 1);
      const b = newCampaign(77, "normal", 1);
      const ra = autoplay(a, p, 77);
      const rb = autoplay(b, p, 77);
      expect(ra.end).toBe(rb.end);
      expect(encode(a)).toBe(encode(b));
    }
  });
});

describe("記録と再開", () => {
  test("どの場面で記録しても、読み直して続けた結末が記録しなかった場合と一致する", () => {
    for (const [pi, p] of CAMPAIGN_POLICIES.entries()) {
      const seed = 300 + pi;
      const ref = newCampaign(seed, "normal", 1);
      const rRef = autoplay(ref, p, seed);
      for (const cut of [3, 11, 25, 40]) {
        const c = newCampaign(seed, "normal", 1);
        const kv = memKV();
        let n = 0;
        let saved = false;
        try {
          autoplay(c, p, seed, 4000, (cc) => {
            if (++n === cut && cc.stage.t !== "battle") {
              writeSave(kv, "1", cc);
              saved = true;
              throw new Error("cut");
            }
          });
        } catch (e) {
          if (!saved) throw e;
        }
        if (!saved) continue;
        const loaded = readSave(kv, "1")!;
        expect(encode(loaded.campaign)).toBe(encode(c));
        expect(readHead(kv, "1")).not.toBe("broken");
      }
      expect(rRef.end).not.toBe("stuck");
    }
  });

  test("戦闘の途中の記録も読み直せば同じ状態になる", () => {
    const c = newCampaign(9, "normal", 1);
    let got: string | null = null;
    try {
      autoplay(c, CAMPAIGN_POLICIES[4]!, 9, 4000, (cc) => {
        if (cc.stage.t === "battle" && cc.stage.battle.turn >= 1) {
          got = encode(cc);
          throw new Error("cut");
        }
      });
    } catch {}
    expect(got).not.toBeNull();
    expect(encode(decode(got!))).toBe(got);
  });

  test("書き換えられた記録は壊れていると判定する", () => {
    const kv = memKV();
    const c = newCampaign(5, "normal", 1);
    writeSave(kv, "2", c);
    const raw = JSON.parse(kv.m.get("ilvanter.save.2")!) as { body: string };
    raw.body = raw.body.replace('"day":1', '"day":9');
    kv.m.set("ilvanter.save.2", JSON.stringify(raw));
    expect(readSave(kv, "2")).toBeNull();
  });
});

describe("進行不能にならない", () => {
  test("5つの方針 × 30の種で、どれも行き詰まらず終わる", () => {
    const stuck: string[] = [];
    for (const p of CAMPAIGN_POLICIES)
      for (let s = 0; s < 30; s++) {
        const r = autoplay(newCampaign(1000 + s, "normal", 1), p, s);
        if (r.end === "stuck") stuck.push(`${p.name}#${s}:${r.reason}`);
      }
    expect(stuck).toEqual([]);
  });

  test("2周目も行き詰まらない", () => {
    for (const p of CAMPAIGN_POLICIES)
      for (let s = 0; s < 8; s++) expect(autoplay(newCampaign(2000 + s, "normal", 2), p, s).end).not.toBe("stuck");
  });
});

describe("長く遊んでも重くならない", () => {
  test("記録の大きさは戦闘を重ねても一定の範囲に収まる", () => {
    const sizes: number[] = [];
    const c = newCampaign(42, "normal", 1);
    autoplay(c, CAMPAIGN_POLICIES[3]!, 42, 4000, (cc) => {
      if (cc.stage.t === "hub") sizes.push(encode(cc).length);
    });
    expect(Math.max(...sizes)).toBeLessThan(60_000);
  });
});
