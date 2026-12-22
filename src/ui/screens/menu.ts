import { audio } from "../../audio/audio.ts";
import { SAVE_SLOTS, deleteSave, readHead, type SaveSlot } from "../../core/save.ts";
import type { App, Screen } from "../app.ts";
import { h } from "../dom.ts";
import { ACTION_NAME, DEFAULT_KEYS, keyLabel, type Action } from "../settings.ts";

function fmtTime(ms: number) {
  const m = Math.floor(ms / 60000);
  return `${Math.floor(m / 60)}時間${String(m % 60).padStart(2, "0")}分`;
}

function fmtDate(at: number) {
  const d = new Date(at);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function slotName(s: SaveSlot) {
  return s === "auto" ? "自動" : `記録 ${s}`;
}

function slotRow(app: App, s: SaveSlot, mode: "save" | "load", done: () => void): HTMLElement {
  const head = readHead(app.kv, s);
  const info =
    head === null
      ? h("span", { class: "slot-empty" }, "空き")
      : head === "broken"
        ? h("span", { class: "slot-broken" }, "壊れた記録（読めません）")
        : h(
            "span",
            { class: "slot-info" },
            h("b", null, `${head.day}日目　${head.place}`),
            h("small", null, `${head.stage}・${head.cycle > 1 ? `${head.cycle}周目・` : ""}${fmtTime(head.playMs)}・${fmtDate(head.at)}`),
          );
  const disabled = mode === "save" ? s === "auto" : head === null || head === "broken";
  const row = h(
    "button",
    {
      class: "slot",
      disabled,
      onclick: () => {
        if (mode === "save") {
          app.save(s);
          audio.play("seal");
          app.toast(`${slotName(s)}に記した。`);
          done();
        } else {
          audio.play("click");
          if (!app.load(s)) app.toast("この記録は読めない。", "warn");
        }
      },
    },
    h("span", { class: "slot-name" }, slotName(s)),
    info,
  );
  if (head === "broken" || (mode === "save" && head && s !== "auto")) {
    return h(
      "div",
      { class: "slot-wrap" },
      row,
      head === "broken"
        ? h(
            "button",
            {
              class: "link small",
              onclick: () => {
                deleteSave(app.kv, s);
                done();
              },
            },
            "消す",
          )
        : null,
    );
  }
  return row;
}

export function loadPanel(app: App, back: () => void): HTMLElement {
  const box = h("section", { class: "panel" });
  const render = () => {
    box.replaceChildren(
      h("h2", null, "記録を読む"),
      h(
        "div",
        { class: "slots" },
        SAVE_SLOTS.map((s) => slotRow(app, s, "load", render)),
      ),
      h("button", { class: "link back", onclick: back }, "戻る"),
    );
  };
  render();
  return box;
}

function savePanel(app: App, back: () => void): HTMLElement {
  const box = h("section", { class: "panel" });
  const render = () => {
    box.replaceChildren(
      h("h2", null, "記録する"),
      h("p", { class: "muted" }, "場面が変わるたびと、戦いの各番の始めに自動で記録している。"),
      h(
        "div",
        { class: "slots" },
        SAVE_SLOTS.filter((s) => s !== "auto").map((s) => slotRow(app, s, "save", render)),
      ),
      h("button", { class: "link back", onclick: back }, "戻る"),
    );
  };
  render();
  return box;
}

function range(label: string, value: number, set: (v: number) => void) {
  const out = h("output", null, `${Math.round(value * 100)}`);
  const input = h("input", {
    type: "range",
    min: "0",
    max: "100",
    value: String(Math.round(value * 100)),
    oninput: (e: Event) => {
      const v = Number((e.target as HTMLInputElement).value) / 100;
      out.textContent = `${Math.round(v * 100)}`;
      set(v);
    },
  });
  return h("label", { class: "row" }, h("span", null, label), input, out);
}

function choice<T extends string | number | boolean>(label: string, opts: [T, string][], cur: T, set: (v: T) => void) {
  const wrap = h("span", { class: "choices" });
  const render = (v: T) => {
    wrap.replaceChildren(
      ...opts.map(([val, text]) =>
        h(
          "button",
          {
            class: `chip ${val === v ? "on" : ""}`,
            onclick: () => {
              audio.play("click");
              set(val);
              render(val);
            },
          },
          text,
        ),
      ),
    );
  };
  render(cur);
  return h("div", { class: "row" }, h("span", null, label), wrap);
}

export function settingsPanel(app: App, back: () => void): HTMLElement {
  const s = app.settings;
  const save = () => app.persistSettings();
  const keys = h("div", { class: "keys" });
  const renderKeys = () => {
    keys.replaceChildren(
      ...(Object.keys(ACTION_NAME) as Action[]).map((a) =>
        h(
          "div",
          { class: "keyrow" },
          h("span", null, ACTION_NAME[a]),
          h(
            "button",
            {
              class: "keycap big",
              onclick: (e: Event) => {
                const btn = e.currentTarget as HTMLButtonElement;
                btn.textContent = "押す…";
                btn.classList.add("wait");
                app.keyCapture = (code) => {
                  if (code !== "Escape" || a === "cancel") {
                    for (const [other, k] of Object.entries(s.keys) as [Action, string][])
                      if (k === code && other !== a) {
                        s.keys[other] = s.keys[a];
                        app.toast(`「${ACTION_NAME[other]}」と入れ替えた（${keyLabel(s.keys[a])}）`);
                      }
                    s.keys[a] = code;
                    save();
                  }
                  renderKeys();
                };
              },
            },
            keyLabel(s.keys[a]),
          ),
        ),
      ),
      h(
        "button",
        {
          class: "link small",
          onclick: () => {
            s.keys = { ...DEFAULT_KEYS };
            save();
            renderKeys();
          },
        },
        "キーを元に戻す",
      ),
    );
  };
  renderKeys();
  return h(
    "section",
    { class: "panel settings" },
    h("h2", null, "設定"),
    h(
      "div",
      { class: "cols" },
      h(
        "div",
        null,
        h("h3", null, "音"),
        range("全体", s.master, (v) => {
          s.master = v;
          save();
        }),
        range("曲", s.music, (v) => {
          s.music = v;
          save();
        }),
        range("効果音", s.sfx, (v) => {
          s.sfx = v;
          save();
        }),
        h("h3", null, "表示"),
        choice<0 | 1 | 2 | 3>(
          "文字の速さ",
          [
            [0, "遅い"],
            [1, "普通"],
            [2, "速い"],
            [3, "一度に"],
          ],
          s.textSpeed,
          (v) => {
            s.textSpeed = v;
            save();
          },
        ),
        choice<1 | 2 | 3>(
          "戦いの速さ",
          [
            [1, "普通"],
            [2, "速い"],
            [3, "最速"],
          ],
          s.animSpeed,
          (v) => {
            s.animSpeed = v;
            save();
          },
        ),
        choice<boolean>(
          "画面の揺れ",
          [
            [true, "あり"],
            [false, "なし"],
          ],
          s.shake,
          (v) => {
            s.shake = v;
            save();
          },
        ),
        choice<boolean>(
          "手引き",
          [
            [true, "出す"],
            [false, "出さない"],
          ],
          s.hints,
          (v) => {
            s.hints = v;
            save();
          },
        ),
        choice<"easy" | "normal" | "hard">(
          "難しさ",
          [
            ["easy", "緩い"],
            ["normal", "普通"],
            ["hard", "厳しい"],
          ],
          s.difficulty,
          (v) => {
            s.difficulty = v;
            if (app.c) app.c.difficulty = v;
            save();
          },
        ),
        h(
          "p",
          { class: "muted" },
          "緩いは敵の照準−12、潮が1日0.55。普通は潮が1日0.68。厳しいは敵の一撃＋1、照準＋8、潮が1日0.74、糧は9人で1日1つ。",
        ),
      ),
      h("div", { class: "keys-col" }, h("h3", null, "キー"), keys),
    ),
    h("button", { class: "link back", onclick: back }, "戻る"),
  );
}

export function menuScreen(app: App): Screen {
  let root: HTMLElement;
  let body: HTMLElement;
  const main = () => {
    const inBattle = app.c?.stage.t === "battle";
    body.replaceChildren(
      h(
        "section",
        { class: "panel menu-main" },
        h("h2", null, "記録と設定"),
        h(
          "nav",
          { class: "menu-list" },
          h("button", { onclick: () => app.closeOverlay() }, "続ける"),
          h("button", { onclick: () => body.replaceChildren(savePanel(app, main)) }, "記録する"),
          h("button", { onclick: () => body.replaceChildren(loadPanel(app, main)) }, "記録を読む"),
          h("button", { onclick: () => body.replaceChildren(settingsPanel(app, main)) }, "設定"),
          inBattle
            ? h(
                "button",
                {
                  onclick: () => {
                    const c = app.c;
                    if (c && c.stage.t === "battle") {
                      c.stage = { t: "deploy", mission: c.stage.mission, after: c.stage.after };
                      app.closeOverlay();
                      app.forceSync();
                    }
                  },
                },
                "この戦いを出撃前からやり直す",
              )
            : null,
          h("button", { onclick: () => app.toTitle() }, "表題へ戻る"),
        ),
      ),
    );
  };
  return {
    mood: "none",
    mount(_app, el) {
      root = el;
      body = h("div", { class: "overlay-body" });
      root.append(h("div", { class: "overlay-dim", onclick: () => app.closeOverlay() }), body);
      main();
    },
    key(_e, a) {
      if (a === "cancel" || a === "menu") {
        if (body.querySelector(".menu-main")) app.closeOverlay();
        else main();
        return true;
      }
      return false;
    },
  };
}
