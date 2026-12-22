export type RouteNode = {
  id: string;
  x: number;
  y: number;
  kind: "camp" | "ruin" | "water" | "village" | "battle" | "hazard" | "end";
  label: string;
  hint: string;
  next: string[];
  scene: string;
  days?: number;
  settlement?: boolean;
  secret?: boolean;
  sortie?: { mission: string; label: string; hint: string };
};

export const ROUTE: RouteNode[] = [
  { id: "start", x: 0, y: 0.5, kind: "camp", label: "東の縁", hint: "出立の地", next: ["quarry", "spring", "oldroad"], scene: "" },
  {
    id: "quarry",
    x: 1,
    y: 0.22,
    kind: "ruin",
    label: "枯れ谷の採掘場",
    hint: "古い胴が埋まっている。野盗がいる。",
    next: ["elm", "marsh"],
    scene: "quarry",
  },
  {
    id: "spring",
    x: 1,
    y: 0.7,
    kind: "water",
    label: "湧き水",
    hint: "糧を積み増せる。戦いは無い。",
    next: ["elm", "marsh"],
    scene: "spring",
    sortie: { mission: "orchard", label: "石の果樹園を漁る", hint: "白化獣がいる。糧と脚が残っている。" },
  },
  {
    id: "oldroad",
    x: 1,
    y: 0.95,
    kind: "ruin",
    label: "南の旧道",
    hint: "1周目の記録にある道。潮守の足跡。",
    next: ["marsh"],
    scene: "oldroad",
    secret: true,
  },
  {
    id: "elm",
    x: 2,
    y: 0.25,
    kind: "village",
    label: "ニレの集落",
    hint: "人が残っている。仲間がいるかもしれない。",
    next: ["ambush", "shrine"],
    scene: "elm",
    settlement: true,
    sortie: { mission: "mine", label: "廃坑の底を漁る", hint: "野盗が居座っている。資材と銛の腕。" },
  },
  {
    id: "marsh",
    x: 2,
    y: 0.72,
    kind: "battle",
    label: "浅い沼",
    hint: "白化獣の群れ。糧の箱が沈んでいる。",
    next: ["ambush", "shrine"],
    scene: "marsh",
  },
  {
    id: "ambush",
    x: 3,
    y: 0.25,
    kind: "battle",
    label: "旧街道の切り通し",
    hint: "野盗の荷車。何かを運んでいる。",
    next: ["night"],
    scene: "ambush",
  },
  { id: "shrine", x: 3, y: 0.72, kind: "ruin", label: "埋もれた祠", hint: "脈打つ何かが眠っている。", next: ["night"], scene: "shrine" },
  {
    id: "night",
    x: 4,
    y: 0.5,
    kind: "camp",
    label: "風除けの窪地",
    hint: "野営。",
    next: ["bridge", "cliff"],
    scene: "night",
    sortie: { mission: "orchard", label: "窪地の奥の果樹園を漁る", hint: "白化獣がいる。糧と脚が残っている。" },
  },
  {
    id: "bridge",
    x: 5,
    y: 0.28,
    kind: "battle",
    label: "白瀬川の鉄橋",
    hint: "近道。橋は崩れかけている。",
    next: ["pass"],
    scene: "bridge",
  },
  {
    id: "cliff",
    x: 5,
    y: 0.75,
    kind: "hazard",
    label: "崖の旧道",
    hint: "戦いは無いが、2日かかる。",
    next: ["pass"],
    scene: "cliff",
    days: 2,
    sortie: { mission: "train", label: "崖下の列車を漁る", hint: "潮守が見張っている。胴と荷四脚。" },
  },
  { id: "pass", x: 6, y: 0.5, kind: "battle", label: "塩の峠", hint: "森へ抜ける唯一の口。", next: ["forest"], scene: "pass" },
  { id: "forest", x: 7, y: 0.5, kind: "end", label: "塩の森の縁", hint: "第1章の終わり。", next: [], scene: "demo_end" },
];

export function node(id: string): RouteNode {
  const n = ROUTE.find((r) => r.id === id);
  if (!n) throw new Error(`node ${id}`);
  return n;
}
