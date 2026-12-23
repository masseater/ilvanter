import { audio } from "../../audio/audio.ts";
import { sceneChoose, sceneNext, sceneStep } from "../../core/flow.ts";
import { sceneBg, type Shown } from "../../core/story.ts";
import { SPEAKERS } from "../../data/roster.ts";
import { drawScenery } from "../../render/scenery.ts";
import type { App, Screen } from "../app.ts";
import { h, seal } from "../dom.ts";

export function sceneScreen(app: App): Screen {
  const c = app.c!;
  let bg = "outpost";
  let box: HTMLElement;
  let nameEl: HTMLElement;
  let textEl: HTMLElement;
  let sealEl: HTMLElement;
  let narr: HTMLElement;
  let choices: HTMLElement;
  let full = "";
  let shown = 0;
  let current: Shown | null = null;
  let narrMode = false;
  let fade = 0;
  let focus = 0;
  let lastSpeaker = "";

  const step = () => {
    if (c.stage.t !== "scene") return app.sync();
    bg = sceneBg(c.stage.id);
    const s = sceneStep(c);
    current = s;
    if (s.kind === "say") {
      full = s.t;
      shown = 0;
      choices.replaceChildren();
      choices.classList.remove("open");
      const sp = SPEAKERS[s.s];
      narrMode = !sp || s.s === "narr";
      box.classList.toggle("hidden", narrMode);
      narr.classList.toggle("hidden", !narrMode);
      if (!narrMode && sp) {
        nameEl.textContent = sp.name;
        sealEl.replaceChildren(seal(sp.mark || "・"));
        if (lastSpeaker !== s.s) audio.play("seal");
        lastSpeaker = s.s;
      } else lastSpeaker = "";
      render();
    } else if (s.kind === "choice") {
      choices.replaceChildren(
        ...s.options.map((o, i) =>
          h(
            "button",
            {
              class: `choice ${i === 0 ? "focus" : ""}`,
              disabled: !o.enabled,
              onclick: () => pick(o.index),
              onpointerenter: () => setFocus(i),
            },
            h("span", { class: "idx" }, String(i + 1)),
            h("span", { class: "lbl" }, o.label, o.enabled ? null : h("small", { class: "why" }, `選べない　${o.why}`)),
            o.fx.length ? h("span", { class: "fx" }, o.fx.join("　")) : null,
          ),
        ),
      );
      focus = s.options.findIndex((o) => o.enabled);
      setFocus(focus);
      choices.classList.add("open");
    } else {
      app.sync();
    }
  };

  const setFocus = (i: number) => {
    const btns = [...choices.querySelectorAll("button")];
    if (!btns.length) return;
    focus = (i + btns.length) % btns.length;
    btns.forEach((b, k) => b.classList.toggle("focus", k === focus));
  };

  const pick = (i: number) => {
    if (current?.kind !== "choice") return;
    const o = current.options[i];
    if (!o?.enabled) {
      audio.play("deny");
      return;
    }
    audio.play("click");
    sceneChoose(c, i);
    choices.classList.remove("open");
    step();
  };

  const render = () => {
    const vis = full.slice(0, Math.floor(shown));
    const rest = full.slice(Math.floor(shown));
    const target = narrMode ? narr : textEl;
    target.replaceChildren(vis, h("span", { class: "ghost" }, rest));
  };

  const advance = () => {
    if (current?.kind === "say") {
      if (shown < full.length) {
        shown = full.length;
        render();
        return;
      }
      sceneNext(c);
      step();
    } else if (current?.kind === "choice") pick(focus);
  };

  const advanceClick = () => {
    if (current?.kind === "say") advance();
  };

  return {
    mood: "scene",
    mount(_app, el) {
      el.className = "scene-screen";
      sealEl = h("span", { class: "speaker-seal" });
      nameEl = h("span", { class: "speaker-name" });
      textEl = h("p", { class: "line" });
      box = h(
        "div",
        { class: "dialogue", onclick: advanceClick },
        h("div", { class: "speaker" }, sealEl, nameEl),
        textEl,
        h("span", { class: "more", "aria-hidden": "true" }, "▼"),
      );
      narr = h("p", { class: "narration hidden", onclick: advanceClick });
      choices = h("div", { class: "choices-box" });
      const menu = h("button", { class: "corner-menu", onclick: () => app.openMenu() }, "記録・設定");
      el.append(h("div", { class: "scene-click", onclick: advanceClick }), narr, box, choices, menu);
      step();
    },
    frame(now, dt) {
      fade = Math.min(1, fade + dt / 600);
      const g = app.ctx2d();
      drawScenery(g, app.w, app.h, bg, now);
      if (fade < 1) {
        g.fillStyle = `rgba(232,225,204,${1 - fade})`;
        g.fillRect(0, 0, app.w, app.h);
      }
      if (narrMode) {
        g.fillStyle = "rgba(232,225,204,0.72)";
        g.fillRect(0, app.h * 0.34, app.w, app.h * 0.26);
      }
      if (current?.kind === "say" && shown < full.length) {
        shown = Math.min(full.length, shown + (dt / 1000) * app.textCps);
        render();
      }
    },
    key(e, a) {
      if (current?.kind === "choice") {
        const d = Number(e.key);
        if (d >= 1 && d <= 9) {
          pick(d - 1);
          return true;
        }
        if (e.code === "ArrowDown") {
          setFocus(focus + 1);
          return true;
        }
        if (e.code === "ArrowUp") {
          setFocus(focus - 1);
          return true;
        }
      }
      if (a === "confirm") {
        advance();
        return true;
      }
      return false;
    },
  };
}
