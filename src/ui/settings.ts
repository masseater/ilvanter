import type { KV } from "../core/save.ts";

export type Action =
  | "confirm"
  | "cancel"
  | "endTurn"
  | "nextUnit"
  | "prevUnit"
  | "attack"
  | "overwatch"
  | "pickup"
  | "extract"
  | "carry"
  | "mend"
  | "drop"
  | "pull"
  | "breach"
  | "menu"
  | "undo"
  | "fast";

export const ACTION_NAME: Record<Action, string> = {
  confirm: "決める・進める",
  cancel: "取り消す",
  endTurn: "番を終える",
  nextUnit: "次の機体",
  prevUnit: "前の機体",
  attack: "撃つ（的を順に選ぶ）",
  overwatch: "構える",
  pickup: "拾う",
  extract: "離脱する",
  carry: "背負う",
  mend: "継ぐ",
  drop: "荷を置く",
  pull: "銛で引く",
  breach: "門を撃つ",
  menu: "記録と設定",
  undo: "歩きを戻す",
  fast: "早送り（押している間）",
};

export const DEFAULT_KEYS: Record<Action, string> = {
  confirm: "Enter",
  cancel: "Escape",
  endTurn: "KeyE",
  nextUnit: "Tab",
  prevUnit: "KeyQ",
  attack: "KeyF",
  overwatch: "KeyV",
  pickup: "KeyG",
  extract: "KeyX",
  carry: "KeyC",
  mend: "KeyR",
  drop: "KeyD",
  pull: "KeyH",
  breach: "KeyB",
  menu: "KeyM",
  undo: "KeyZ",
  fast: "ShiftLeft",
};

export type Settings = {
  master: number;
  music: number;
  sfx: number;
  textSpeed: 0 | 1 | 2 | 3;
  animSpeed: 1 | 2 | 3;
  shake: boolean;
  hints: boolean;
  difficulty: "easy" | "normal" | "hard";
  keys: Record<Action, string>;
};

export const DEFAULT_SETTINGS: Settings = {
  master: 0.8,
  music: 0.6,
  sfx: 0.8,
  textSpeed: 1,
  animSpeed: 1,
  shake: true,
  hints: true,
  difficulty: "normal",
  keys: { ...DEFAULT_KEYS },
};

export function loadSettings(kv: KV): Settings {
  try {
    const raw = kv.getItem("ilvanter.settings");
    if (raw) {
      const o = JSON.parse(raw) as Partial<Settings>;
      return { ...DEFAULT_SETTINGS, ...o, keys: { ...DEFAULT_KEYS, ...o.keys } };
    }
  } catch {}
  return structuredClone(DEFAULT_SETTINGS);
}

export function saveSettings(kv: KV, s: Settings) {
  kv.setItem("ilvanter.settings", JSON.stringify(s));
}

export function keyLabel(code: string): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  const map: Record<string, string> = {
    Enter: "Enter",
    Escape: "Esc",
    Space: "Space",
    Tab: "Tab",
    ShiftLeft: "左Shift",
    ShiftRight: "右Shift",
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
    Backspace: "BS",
  };
  return map[code] ?? code;
}

export function actionFor(s: Settings, code: string): Action | null {
  for (const [a, k] of Object.entries(s.keys) as [Action, string][]) if (k === code) return a;
  if (code === "Space" || code === "NumpadEnter") return "confirm";
  return null;
}
