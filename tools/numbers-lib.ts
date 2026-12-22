import { EVENTS } from "../src/data/events.ts";
import { SCENES } from "../src/data/scenes.ts";
import type { Effect, Step } from "../src/core/story.ts";

export type NumberProblem = { where: string; text: string; rest: string };

const NUMERAL = /[0-9０-９〇一二三四五六七八九十百千半幾]/;
const TOKEN = /\{#?[a-z]+(?::[\w.]+)?\}/g;

export const STORY_WORDS: string[] = [
  "七番渡り",
  "五番渡り",
  "六番渡り",
  "八番渡り",
  "八番の",
  "七番だけ",
  "予定より七日",
  "一機",
  "二度目",
  "二度と",
  "一度だけ叩き",
  "一度跳ね",
  "もう一度",
  "十年前",
  "三年前",
  "五十年",
  "三十年",
  "百年",
  "一緒",
  "一発ごと",
  "三番脚",
  "一本ずつ",
  "一本でも",
  "腕一本",
  "指一本",
  "芽一本",
  "道が二本",
  "一日目",
  "二日目",
  "三本目",
  "一つ書き換え",
  "一つだけ",
  "一つ下ろす",
  "字を一つ",
  "一基",
  "六本の脚のうち三本",
  "一年",
  "一粒",
  "一晩",
  "一日に",
  "半ば",
  "半分",
  "三日で治る",
  "三日、叩き",
  "一番小さい",
  "一番重い",
  "一番数え",
  "一番風",
  "第一章",
  "十一",
  "三枚",
  "三度",
  "十二回",
  "三つ目",
  "一行",
  "一人",
  "一枚",
  "三人だけ甲板",
  "行列から三人",
  "行列の三人",
  "寝かせた三人",
  "祠の三人",
];

export type Said = { where: string; text: string; halfDay: boolean };

function collect(id: string, steps: Step[], out: Said[], halfDay: boolean) {
  for (const st of steps) {
    if ("s" in st) out.push({ where: id, text: st.t, halfDay });
    else if ("do" in st) {
      const e: Effect = st.do;
      if (e.journal) out.push({ where: `${id} 記録`, text: e.journal, halfDay });
      if (e.rescue) out.push({ where: `${id} 救出`, text: e.rescue, halfDay });
    } else if ("choice" in st)
      for (const o of st.choice) {
        out.push({ where: `${id} 選択肢`, text: o.label, halfDay });
        collect(id, o.then, out, halfDay);
      }
    else if ("if" in st) {
      collect(id, st.then, out, halfDay);
      if (st.else) collect(id, st.else, out, halfDay);
    }
  }
}

function hasHalfDay(steps: Step[]): boolean {
  return JSON.stringify(steps).includes('"halfDay":true');
}

export function allSaid(): Said[] {
  const out: Said[] = [];
  for (const [id, sc] of Object.entries(SCENES)) collect(id, sc.steps, out, hasHalfDay(sc.steps));
  for (const e of EVENTS) collect(e.id, e.steps, out, hasHalfDay(e.steps));
  return out;
}

export function numberProblems(): NumberProblem[] {
  const out: NumberProblem[] = [];
  for (const s of allSaid()) {
    let rest = s.text.replace(TOKEN, "□");
    for (const w of STORY_WORDS) rest = rest.split(w).join("□");
    if (s.halfDay) rest = rest.split("半日").join("□");
    if (NUMERAL.test(rest)) out.push({ where: s.where, text: s.text, rest });
  }
  return out;
}

export function costProblems(): NumberProblem[] {
  const out: NumberProblem[] = [];
  const walk = (id: string, steps: Step[]) => {
    for (const st of steps) {
      if ("choice" in st)
        for (const o of st.choice) {
          const need =
            o.if &&
            ("provisions" in o.if ? (["provisions", o.if.provisions] as const) : "scrap" in o.if ? (["scrap", o.if.scrap] as const) : null);
          if (need) {
            const cost = o.then.flatMap((x) => ("do" in x && x.do.give?.[need[0]] !== undefined ? [-x.do.give[need[0]]!] : []))[0];
            if (cost !== need[1])
              out.push({ where: `${id} 選択肢`, text: o.label, rest: `条件は${need[0]}≥${need[1]}、払うのは${cost ?? "無し"}` });
          }
          walk(id, o.then);
        }
      else if ("if" in st) {
        walk(id, st.then);
        if (st.else) walk(id, st.else);
      }
    }
  };
  for (const [id, sc] of Object.entries(SCENES)) walk(id, sc.steps);
  for (const e of EVENTS) walk(e.id, e.steps);
  return out;
}
