import { audio } from "../../audio/audio.ts";
import {
  BEAM_HOLD,
  FORGE_COST,
  canCobble,
  cobble,
  deployable,
  shellsPossible,
  assignPilot,
  buildFrame,
  consumption,
  daysUntilCaught,
  fmtDays,
  dismantle,
  forgeCore,
  frameStats,
  holdCapacity,
  holdWeight,
  jettison,
  mount,
  operable,
  overloaded,
  partByUid,
  repair,
  repairCost,
  scrapValue,
  shellWeight,
  spareParts,
  tidePerDay,
  crewRepair,
  gatherYield,
  tidePressure,
  type Campaign,
  type FrameBuild,
  nextRankXp,
} from "../../core/campaign.ts";
import { gather, openRoute, rest, sortie, sortieOf } from "../../core/flow.ts";
import { SLOTS, SLOT_NAME, type PartState, type Slot } from "../../core/types.ts";
import { RELICS, relicNote } from "../../data/relics.ts";
import { part } from "../../data/parts.ts";
import { SPEAKERS, TRAITS, rankOptions } from "../../data/roster.ts";
import { node } from "../../data/route.ts";
import { sceneBg } from "../../core/story.ts";
import { drawFrame } from "../../render/frameArt.ts";
import { drawScenery } from "../../render/scenery.ts";
import type { App, Screen } from "../app.ts";
import { h, meter, seal } from "../dom.ts";

type Tab = "hangar" | "hold" | "crew" | "journal";

export function frameCanvas(c: Campaign, f: FrameBuild, size = 132): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = size * dpr;
  cv.height = size * dpr;
  cv.style.width = `${size}px`;
  cv.style.height = `${size}px`;
  const g = cv.getContext("2d")!;
  g.scale(dpr, dpr);
  const parts: Partial<Record<Slot, PartState>> = {};
  for (const s of SLOTS) {
    const p = partByUid(c, f.slots[s]);
    if (p) parts[s] = { def: p.def, hp: p.hp, uid: p.uid };
  }
  drawFrame(g, parts, "ally", size / 2, size / 2, size * 0.36, -Math.PI / 2, 0);
  return cv;
}

export function statusStrip(c: Campaign) {
  const days = daysUntilCaught(c);
  const hw = holdWeight(c);
  const cap = holdCapacity(c);
  return h(
    "div",
    { class: "status" },
    h("div", { class: "day" }, h("b", null, String(c.day)), h("span", null, "日目")),
    h("div", { class: "place" }, h("b", null, node(c.node).label), h("span", null, c.cycle > 1 ? `${c.cycle}周目` : "第一章　渡り")),
    h("div", { class: "res" }, h("span", null, "糧"), h("b", null, String(c.res.provisions)), h("small", null, `1日に−${consumption(c)}`)),
    h("div", { class: "res" }, h("span", null, "資材"), h("b", null, String(c.res.scrap))),
    h("div", { class: "res" }, h("span", null, "人"), h("b", null, String(c.res.people))),
    h(
      "div",
      { class: `res ${hw > cap ? "bad" : ""}` },
      h("span", null, "積荷"),
      h("b", null, `${hw}`),
      h("small", null, `/ ${cap}${hw > cap ? "　重すぎる：移動に1日余計" : ""}`),
    ),
    h(
      "div",
      { class: `res tide ${days <= 2 ? "bad" : ""}` },
      h("span", null, "潮"),
      h("b", null, days >= 20 ? "遠い" : `あと${fmtDays(days)}日`),
      h("small", null, c.flags.knows_pressure ? `1日に${tidePerDay(c).toFixed(2)}進む` : "追いつくまで"),
    ),
  );
}

export function hubScreen(app: App): Screen {
  const c = app.c!;
  let tab: Tab = "hangar";
  let main: HTMLElement;
  let topEl: HTMLElement;
  let root: HTMLElement;
  let rankLater = false;
  const bg = c.node === "start" ? "outpost" : sceneBg(node(c.node).scene || "opening");

  const redraw = () => {
    topEl.replaceChildren(statusStrip(c));
    main.replaceChildren(tab === "hangar" ? hangar() : tab === "hold" ? hold() : tab === "crew" ? crew() : journal());
    for (const b of root.querySelectorAll<HTMLButtonElement>(".tabs-v button")) b.classList.toggle("on", b.dataset.tab === tab);
    rankDialog();
  };

  const act = (fn: () => unknown, sound: Parameters<typeof audio.play>[0] = "click") => {
    fn();
    audio.play(sound);
    app.autosave();
    redraw();
  };

  const slotRow = (f: FrameBuild, s: Slot) => {
    const cur = partByUid(c, f.slots[s]);
    const spares = spareParts(c).filter((p) => {
      const d = part(p.def);
      return d.slot === s || ((s === "armL" || s === "armR") && (d.slot === "armL" || d.slot === "armR"));
    });
    const sel = h(
      "select",
      {
        onchange: (e: Event) => {
          const v = (e.target as HTMLSelectElement).value;
          act(() => mount(c, f.id, s, v === "" ? null : v));
        },
      },
      h("option", { value: cur?.uid ?? "", selected: true }, cur ? `${part(cur.def).name}` : "（空き）"),
      cur ? h("option", { value: "" }, "外す") : null,
      spares.map((p) => h("option", { value: p.uid }, `${part(p.def).name}　${p.hp <= 0 ? "壊れ" : `${p.hp}/${part(p.def).armor}`}`)),
    );
    const cost = cur ? repairCost(c, cur.uid) : 0;
    return h(
      "tr",
      { class: cur && cur.hp <= 0 ? "broken" : "" },
      h("th", null, SLOT_NAME[s]),
      h("td", null, sel),
      h(
        "td",
        { class: "hp" },
        cur ? meter(cur.hp, part(cur.def).armor) : null,
        cur ? h("span", { class: "num" }, cur.hp <= 0 ? "壊" : `${cur.hp}/${part(cur.def).armor}`) : null,
      ),
      h(
        "td",
        null,
        cost > 0
          ? h(
              "button",
              {
                class: "mini",
                disabled: c.res.scrap < cost,
                title: `資材で今すぐ直す。付けた部位は1日ごとに${crewRepair(c)}ずつ甲板員が直す`,
                onclick: () => act(() => repair(c, cur!.uid), "mend"),
              },
              `直す −${cost}`,
            )
          : null,
      ),
    );
  };

  const frameCard = (f: FrameBuild) => {
    const st = frameStats(c, f);
    const ok = operable(c, f);
    const alive = Object.values(c.pilots).filter((p) => p.alive);
    return h(
      "article",
      { class: `frame-card ${ok ? "" : "dead"}` },
      h(
        "header",
        null,
        h("h3", null, f.name),
        h(
          "select",
          {
            class: "pilot-sel",
            onchange: (e: Event) => {
              const v = (e.target as HTMLSelectElement).value;
              act(() => assignPilot(c, f.id, v || null));
            },
          },
          h("option", { value: "" }, "乗り手なし"),
          alive.map((p) =>
            h("option", { value: p.id, selected: f.pilot === p.id }, `${p.name}${p.injury > 0 ? `（負傷 ${p.injury}日）` : ""}`),
          ),
        ),
      ),
      h("div", { class: "frame-art" }, frameCanvas(c, f)),
      h(
        "table",
        { class: "parts" },
        SLOTS.map((s) => slotRow(f, s)),
      ),
      h(
        "p",
        { class: "stats" },
        h("span", null, `歩み ${ok ? st.mp : "—"}`),
        h("span", null, `積載 ${st.carry}`),
        h("span", null, `装甲 ${st.armor}`),
        h("span", null, st.weapons.join("・") || "武器なし"),
      ),
      ok ? null : h("p", { class: "warn" }, "胴か脚が無い、または胴が壊れていて出られない"),
    );
  };

  const hangar = () => {
    const spares = spareParts(c);
    const canBuild = spares.some((p) => part(p.def).slot === "core") && spares.some((p) => part(p.def).slot === "legs");
    return h(
      "div",
      { class: "hangar" },
      canCobble(c)
        ? h(
            "div",
            { class: "beam-box" },
            h("p", { class: "warn" }, `組める殻が${shellsPossible(c) ? `${shellsPossible(c)}機しか` : "一機も"}無い。`),
            h(
              "p",
              null,
              `母脚の梁を外せば、間に合わせの殻を組める。母脚に積める量が${BEAM_HOLD}減り、今夜は甲板員が部位を直せない。梁の部位は倒れれば戻らず、解いても資材にならない。`,
            ),
            h("button", { class: "btn primary", onclick: () => act(() => cobble(c), "mend") }, "母脚の梁で殻を組む"),
          )
        : null,
      h("div", { class: "frames" }, c.frames.map(frameCard)),
      h(
        "section",
        { class: "spares" },
        h(
          "header",
          null,
          h("h3", null, "予備の部位"),
          h(
            "div",
            { class: "acts" },
            h(
              "button",
              { class: "btn", disabled: c.res.scrap < FORGE_COST, onclick: () => act(() => forgeCore(c), "mend") },
              `古い胴を鋳る　資材−${FORGE_COST}`,
            ),
            h("button", { class: "btn", disabled: !canBuild, onclick: () => act(() => buildFrame(c), "rank") }, "予備の胴と脚で殻を組む"),
          ),
        ),
        spares.length
          ? h(
              "table",
              { class: "spare-table" },
              h("tr", null, h("th", null, "部位"), h("th", null, "場所"), h("th", null, "状態"), h("th", null, "重さ"), h("th", null, "")),
              spares.map((p) => {
                const d = part(p.def);
                const cost = repairCost(c, p.uid);
                return h(
                  "tr",
                  { class: p.hp <= 0 ? "broken" : "" },
                  h("td", null, h("b", null, d.name), h("small", null, d.desc)),
                  h("td", null, SLOT_NAME[d.slot]),
                  h("td", null, p.hp <= 0 ? "壊れ" : `${p.hp}/${d.armor}`),
                  h("td", null, String(d.weight)),
                  h(
                    "td",
                    { class: "row-acts" },
                    cost > 0
                      ? h(
                          "button",
                          { class: "mini", disabled: c.res.scrap < cost, onclick: () => act(() => repair(c, p.uid), "mend") },
                          `直す −${cost}`,
                        )
                      : null,
                    scrapValue(c, p.uid)
                      ? h("button", { class: "mini", onclick: () => act(() => dismantle(c, p.uid)) }, `解く ＋${scrapValue(c, p.uid)}`)
                      : h("button", { class: "mini", onclick: () => act(() => jettison(c, { uid: p.uid })) }, "捨てる"),
                  ),
                );
              }),
            )
          : h("p", { class: "muted" }, "予備は無い。戦場の残骸から持ち帰れる。"),
      ),
    );
  };

  const mending = () =>
    c.flags.no_repair_tonight ? "今夜は甲板員が部位を直せない。" : `殻に付けた部位を甲板員が${crewRepair(c)}ずつ直す。`;

  const hold = () => {
    const hw = holdWeight(c);
    const cap = holdCapacity(c);
    const sw = shellWeight(c);
    const rows: [string, number][] = [
      ["予備の部位", sw],
      ["糧", Math.ceil(c.res.provisions / 10)],
      ["資材", Math.ceil(c.res.scrap / 10)],
    ];
    for (const id of c.relics) if (RELICS[id]?.weight) rows.push([RELICS[id].name, RELICS[id].weight]);
    return h(
      "div",
      { class: "hold" },
      h(
        "section",
        { class: "sheet-plain" },
        h("h3", null, "母脚の積荷"),
        h("p", { class: "big" }, `${hw}`, h("small", null, ` / ${cap}`)),
        meter(hw, cap, hw > cap ? "red" : ""),
        h(
          "table",
          { class: "kv" },
          rows.map(([k, v]) => h("tr", null, h("th", null, k), h("td", null, String(v)))),
        ),
        overloaded(c)
          ? h("p", { class: "warn" }, "重すぎる。次の移動に1日余計にかかる。")
          : h("p", { class: "muted" }, "積荷が上限を超えると、移動に1日余計にかかる。"),
        c.flags.knows_pressure
          ? h(
              "p",
              { class: "note" },
              `潮は予備の部位の重さと、殻の心臓や鉄背の胴に引かれる。いま潮は1日に${tidePerDay(c).toFixed(2)}進む（うち引かれた分 ${tidePressure(c).toFixed(2)}）。`,
            )
          : null,
      ),
      h(
        "section",
        { class: "sheet-plain" },
        h("h3", null, "降ろす"),
        h("p", { class: "muted" }, "降ろしたものは戻らない。"),
        h(
          "div",
          { class: "acts" },
          h(
            "button",
            { class: "btn", disabled: c.res.provisions < 5, onclick: () => act(() => jettison(c, { provisions: 5 })) },
            "糧を5降ろす",
          ),
          h("button", { class: "btn", disabled: c.res.scrap < 5, onclick: () => act(() => jettison(c, { scrap: 5 })) }, "資材を5降ろす"),
          c.relics.includes("heart")
            ? h(
                "button",
                { class: "btn danger", onclick: () => act(() => jettison(c, { relic: "heart" }), "stone") },
                "殻の心臓を置いていく",
              )
            : null,
        ),
        h(
          "ul",
          { class: "plain" },
          spareParts(c).map((p) =>
            h(
              "li",
              null,
              `${part(p.def).name}　重さ${part(p.def).weight}`,
              h("button", { class: "mini", onclick: () => act(() => jettison(c, { uid: p.uid })) }, "捨てる"),
            ),
          ),
        ),
      ),
      c.relics.length
        ? h(
            "section",
            { class: "sheet-plain" },
            h("h3", null, "遺物"),
            h(
              "ul",
              { class: "plain" },
              c.relics.map((r) => h("li", null, relicNote(r))),
            ),
          )
        : null,
    );
  };

  const crew = () =>
    h(
      "div",
      { class: "crew" },
      Object.values(c.pilots).map((p) => {
        const sp = SPEAKERS[p.id];
        const next = nextRankXp(p);
        return h(
          "article",
          { class: `pilot ${p.alive ? "" : "dead"}` },
          seal(sp?.mark ?? "人"),
          h(
            "div",
            null,
            h("h3", null, p.name, h("small", null, `　位${p.rank}`)),
            c.pendingRank.includes(p.id) && rankLater
              ? h(
                  "button",
                  {
                    class: "btn primary",
                    onclick: () => {
                      c.pendingRank.splice(c.pendingRank.indexOf(p.id), 1);
                      c.pendingRank.unshift(p.id);
                      rankLater = false;
                      redraw();
                    },
                  },
                  "位が上がった。技を選ぶ",
                )
              : null,
            h(
              "p",
              null,
              `照準${p.aim >= 0 ? "+" : ""}${p.aim}　`,
              p.traits.map((t) => h("span", { class: "trait", title: TRAITS[t].desc }, TRAITS[t].name)),
            ),
            h("p", { class: "muted" }, p.traits.map((t) => `${TRAITS[t].name}：${TRAITS[t].desc}`).join("　")),
            p.alive
              ? h(
                  "p",
                  null,
                  next !== undefined ? h("span", null, `経験 ${p.xp}/${next}　`) : h("span", null, "位はこれ以上上がらない　"),
                  p.injury > 0 ? h("span", { class: "warn" }, `負傷　あと${p.injury}日出られない`) : h("span", null, "出られる"),
                )
              : h("p", { class: "warn" }, "潮に呑まれた"),
          ),
        );
      }),
    );

  const journal = () =>
    h(
      "div",
      { class: "journal" },
      h("h3", null, "渡りの日誌"),
      h(
        "ol",
        null,
        [...c.journal].reverse().map((j) => h("li", null, h("span", { class: "d" }, `${j.day}日`), j.text)),
      ),
    );

  const rankDialog = () => {
    root.querySelector(".rank-dlg")?.remove();
    if (rankLater) return;
    const id = c.pendingRank[0];
    if (!id) return;
    const p = c.pilots[id];
    if (!p) {
      c.pendingRank.shift();
      return;
    }
    const opts = rankOptions(p);
    if (!opts.length) {
      c.pendingRank.shift();
      return rankDialog();
    }
    audio.play("rank");
    root.append(
      h(
        "div",
        { class: "modal rank-dlg" },
        h(
          "section",
          { class: "panel" },
          h("p", { class: "kicker" }, "位が上がった"),
          h("h2", null, `${p.name}　位${p.rank}`),
          h("p", null, "身につける技をひとつ選ぶ。"),
          h(
            "div",
            { class: "rank-opts" },
            opts.map((t) =>
              h(
                "button",
                {
                  class: "rank-opt",
                  onclick: () => {
                    p.traits.push(t);
                    c.pendingRank.shift();
                    act(() => {}, "seal");
                  },
                },
                h("b", null, TRAITS[t].name),
                h("span", null, TRAITS[t].desc),
              ),
            ),
          ),
          h(
            "button",
            {
              class: "btn rank-later",
              onclick: () => {
                rankLater = true;
                tab = "crew";
                redraw();
              },
            },
            "後で選ぶ（乗り手の頁で選べる）",
          ),
        ),
      ),
    );
  };

  return {
    mood: "hub",
    mount(_app, el) {
      root = el;
      el.className = "hub-screen";
      topEl = h("header", { class: "hub-top" });
      main = h("main", { class: "hub-main" });
      const tabs: [Tab, string][] = [
        ["hangar", "格納"],
        ["hold", "積荷"],
        ["crew", "乗り手"],
        ["journal", "日誌"],
      ];
      el.append(
        topEl,
        h(
          "nav",
          { class: "tabs-v" },
          tabs.map(([t, label]) =>
            h(
              "button",
              {
                dataset: { tab: t },
                onclick: () => {
                  tab = t;
                  audio.play("click");
                  redraw();
                },
              },
              label,
            ),
          ),
        ),
        main,
        h(
          "footer",
          { class: "hub-foot" },
          h(
            "button",
            {
              class: "btn",
              title: `${mending()}負傷が1日ぶん癒える。糧が減り、潮は進む。`,
              onclick: (e: Event) => {
                const btn = e.currentTarget as HTMLButtonElement;
                if (daysUntilCaught(c) < 1 && !btn.classList.contains("armed")) {
                  audio.play("deny");
                  btn.classList.add("armed");
                  btn.textContent = "それでも休む（潮に呑まれる）";
                  app.toast("潮はもう母脚の背後にいる。休めば追いつかれる。", "warn");
                  return;
                }
                const mended = mending();
                const notes = rest(c);
                audio.play("turn");
                for (const n of notes) app.toast(n, "warn");
                if (c.stage.t !== "hub") return app.sync();
                app.toast(`一日休んだ。${mended}潮が進んだ。`);
                redraw();
              },
            },
            "一日休む",
          ),
          (() => {
            const got = gatherYield(c);
            if (got <= 0) return null;
            return h(
              "button",
              {
                class: "btn sortie",
                title: `半日かけて、${c.res.people}人で辺りから糧を集める。そのあいだに潮が近づく。この場所では一度だけ。`,
                onclick: () => {
                  audio.play("pickup");
                  const n = gather(c);
                  if (c.stage.t !== "hub") return app.sync();
                  app.toast(`糧を${n}集めた。潮が半日ぶん近づいた。`);
                  redraw();
                },
              },
              h("span", null, "糧を集める"),
              h("small", null, `半日　糧+${got}　潮が近づく`),
            );
          })(),
          (() => {
            const so = sortieOf(c);
            if (!so) return null;
            const ready = deployable(c).length > 0;
            return h(
              "button",
              {
                class: `btn sortie ${ready ? "" : "off"}`,
                title: `${so.hint}　半日かかり、そのあいだに潮が近づく。`,
                onclick: () => {
                  if (!deployable(c).length) {
                    audio.play("deny");
                    app.toast("今日出せる殻が無い。胴の壊れた殻と負傷した乗り手は出られない。", "warn");
                    return;
                  }
                  audio.play("call");
                  sortie(c);
                  app.sync();
                },
              },
              h("span", null, `寄り道：${so.label}`),
              h("small", null, `半日　${so.hint}`),
            );
          })(),
          h(
            "button",
            {
              class: "btn primary",
              onclick: () => {
                audio.play("click");
                openRoute(c);
                app.sync();
              },
            },
            "行路を開く",
          ),
          h("button", { class: "corner-menu", onclick: () => app.openMenu() }, "記録・設定"),
        ),
      );
      redraw();
    },
    frame(now) {
      const g = app.ctx2d();
      drawScenery(g, app.w, app.h, bg, now * 0.5);
      g.fillStyle = "rgba(232,225,204,0.82)";
      g.fillRect(0, 0, app.w, app.h);
    },
    key(e) {
      const map: Record<string, Tab> = { Digit1: "hangar", Digit2: "hold", Digit3: "crew", Digit4: "journal" };
      const t = map[e.code];
      if (t) {
        tab = t;
        redraw();
        return true;
      }
      return false;
    },
  };
}
