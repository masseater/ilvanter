import { audio } from "../../audio/audio.ts";
import { readHead } from "../../core/save.ts";
import { cycleLabel, nextCycle } from "../../core/story.ts";
import { drawTitleArt } from "../../render/scenery.ts";
import type { App, Screen } from "../app.ts";
import { h } from "../dom.ts";
import { loadPanel, settingsPanel } from "./menu.ts";

export function titleScreen(app: App): Screen {
  let root: HTMLElement;
  let sub: HTMLElement;
  let items: HTMLButtonElement[] = [];
  let focus = 0;
  const pick = (i: number) => items[i]?.click();
  const setFocus = (i: number) => {
    focus = (i + items.length) % items.length;
    items.forEach((b, k) => b.classList.toggle("focus", k === focus));
  };
  const showMain = () => {
    sub.replaceChildren();
    sub.classList.remove("open");
  };
  return {
    mood: "title",
    mount(_app, el) {
      root = el;
      root.className = "title-screen";
      const auto = readHead(app.kv, "auto");
      const list: { label: string; note?: string; act: () => void }[] = [];
      if (auto && auto !== "broken")
        list.push({
          label: "続きから",
          note: `${auto.day}日目　${auto.place}　${auto.stage}`,
          act: () => app.load("auto"),
        });
      list.push({ label: "初めから", note: "第一章　渡り", act: () => app.newGame(1) });
      if (app.meta.cleared > 0)
        list.push({
          label: cycleLabel(nextCycle(app.meta)),
          note: "南の旧道が開き、前の渡りが次の朝を変える",
          act: () => app.newGame(nextCycle(app.meta)),
        });
      list.push({
        label: "記録を読む",
        act: () => {
          sub.replaceChildren(loadPanel(app, showMain));
          sub.classList.add("open");
        },
      });
      list.push({
        label: "設定",
        act: () => {
          sub.replaceChildren(settingsPanel(app, showMain));
          sub.classList.add("open");
        },
      });
      const marks = ["一", "二", "三", "四", "五", "六"];
      items = list.map((it, i) =>
        h(
          "button",
          {
            class: "title-item",
            onclick: () => {
              audio.play("click");
              it.act();
            },
            onpointerenter: () => setFocus(i),
          },
          h("span", { class: "idx" }, marks[i] ?? ""),
          h("span", { class: "label" }, it.label),
          it.note ? h("span", { class: "note" }, it.note) : null,
        ),
      );
      sub = h("div", { class: "title-sub" });
      root.append(
        h(
          "div",
          { class: "title-block" },
          h("p", { class: "title-kicker" }, "白潮に追われる町の記録"),
          h("h1", { class: "title-name" }, "イルヴァンタ"),
          h("p", { class: "title-chapter" }, "第一章　渡り"),
          h("nav", { class: "title-menu" }, items),
        ),
        sub,
        h("footer", { class: "title-foot" }, h("span", null, app.meta.cleared ? `踏破 ${app.meta.cleared}回` : "")),
      );
      setFocus(0);
    },
    frame(now) {
      drawTitleArt(app.ctx2d(), app.w, app.h, now);
    },
    key(_e, a) {
      if (sub.classList.contains("open")) {
        if (a === "cancel") {
          showMain();
          return true;
        }
        return false;
      }
      if (a === "confirm") {
        pick(focus);
        return true;
      }
      if (_e.code === "ArrowDown" || _e.code === "KeyS") {
        setFocus(focus + 1);
        audio.play("hover");
        return true;
      }
      if (_e.code === "ArrowUp" || _e.code === "KeyW") {
        setFocus(focus - 1);
        audio.play("hover");
        return true;
      }
      return a === "cancel" || a === "menu";
    },
  };
}
