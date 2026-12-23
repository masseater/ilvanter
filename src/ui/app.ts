import { audio, type Mood } from "../audio/audio.ts";
import { newCampaign, type Campaign } from "../core/campaign.ts";
import { autosaveSlots } from "../core/flow.ts";
import { keepCamp, readMeta, readSave, writeMeta, writeSave, type KV, type Meta, type SaveSlot } from "../core/save.ts";
import { paperDataUrl } from "../render/paper.ts";
import { h } from "./dom.ts";
import { actionFor, keyLabel, loadSettings, saveSettings, type Action, type Settings } from "./settings.ts";

export interface Screen {
  mood: Mood;
  mount(app: App, root: HTMLElement): void;
  frame?(now: number, dt: number): void;
  key?(e: KeyboardEvent, a: Action | null): boolean;
  keyUp?(e: KeyboardEvent, a: Action | null): void;
  resize?(w: number, h: number): void;
  unmount?(): void;
}

export type ScreenFactory = (app: App) => Screen;

export const screens: {
  title?: ScreenFactory;
  scene?: ScreenFactory;
  hub?: ScreenFactory;
  route?: ScreenFactory;
  deploy?: ScreenFactory;
  battle?: ScreenFactory;
  result?: ScreenFactory;
  demoEnd?: ScreenFactory;
  gameOver?: ScreenFactory;
  menu?: ScreenFactory;
} = {};

function memoryKV(): KV {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

export class App {
  kv: KV;
  settings: Settings;
  meta: Meta;
  c: Campaign | null = null;
  screen: Screen | null = null;
  overlay: Screen | null = null;
  canvas: HTMLCanvasElement;
  ui: HTMLElement;
  overlayRoot: HTMLElement;
  toastRoot: HTMLElement;
  w = 0;
  h = 0;
  narrow = false;
  touch = false;
  private last = 0;
  private stageKey = "";
  frameTimes: number[] = [];
  keyCapture: ((code: string) => void) | null = null;
  held = new Set<Action>();
  debugTile: ((x: number, y: number) => { x: number; y: number }) | null = null;
  debugPan: (() => number) | null = null;
  debugRoute: ((id: string) => { x: number; y: number; top: number; bottom: number }) | null = null;

  constructor() {
    let kv: KV;
    try {
      localStorage.setItem("ilvanter.probe", "1");
      localStorage.removeItem("ilvanter.probe");
      kv = localStorage;
    } catch {
      kv = memoryKV();
    }
    this.kv = kv;
    this.settings = loadSettings(kv);
    this.meta = readMeta(kv);
    this.canvas = document.getElementById("view") as HTMLCanvasElement;
    this.ui = document.getElementById("ui")!;
    this.overlayRoot = document.getElementById("overlay")!;
    this.toastRoot = document.getElementById("toast")!;
    document.documentElement.style.setProperty("--paper-tex", `url(${paperDataUrl()})`);
    this.applyAudio();
    window.addEventListener("resize", () => this.onResize());
    window.visualViewport?.addEventListener("resize", () => this.onResize());
    document.addEventListener("gesturestart", (e) => e.preventDefault());
    window.addEventListener("keydown", (e) => this.onKey(e));
    window.addEventListener("keyup", (e) => {
      const a = actionFor(this.settings, e.code);
      if (a) this.held.delete(a);
      this.screen?.keyUp?.(e, a);
    });
    for (const type of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) {
      window.addEventListener(type, () => audio.unlock(), { capture: true, passive: true });
    }
    window.addEventListener("blur", () => this.held.clear());
    this.onResize();
    requestAnimationFrame((t) => this.loop(t));
  }

  applyAudio() {
    audio.setVolumes(this.settings.master, this.settings.music, this.settings.sfx);
  }

  persistSettings() {
    saveSettings(this.kv, this.settings);
    this.applyAudio();
  }

  persistMeta() {
    writeMeta(this.kv, this.meta);
  }

  onResize() {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.touch = window.matchMedia("(pointer: coarse)").matches;
    this.narrow = this.w < 820;
    const cl = document.body.classList;
    cl.toggle("narrow", this.narrow);
    cl.toggle("touch", this.touch);
    cl.toggle("landscape-phone", this.touch && this.w > this.h && this.h < 500);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.canvas.style.width = `${this.w}px`;
    this.canvas.style.height = `${this.h}px`;
    this.screen?.resize?.(this.w, this.h);
  }

  get dpr() {
    return this.canvas.width / Math.max(1, this.w);
  }

  ctx2d() {
    const g = this.canvas.getContext("2d")!;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    return g;
  }

  show(s: Screen) {
    this.screen?.unmount?.();
    this.ui.replaceChildren();
    this.ui.className = "";
    this.screen = s;
    s.mount(this, this.ui);
    s.resize?.(this.w, this.h);
    audio.setMood(s.mood);
  }

  openOverlay(s: Screen) {
    this.closeOverlay();
    this.overlay = s;
    this.overlayRoot.classList.add("open");
    s.mount(this, this.overlayRoot);
  }

  closeOverlay() {
    if (!this.overlay) return;
    this.overlay.unmount?.();
    this.overlay = null;
    this.overlayRoot.replaceChildren();
    this.overlayRoot.classList.remove("open");
  }

  key(a: Action): string {
    return this.touch ? "" : ` ${keyLabel(this.settings.keys[a])}`;
  }

  toast(text: string, tone: "info" | "warn" = "info") {
    const el = h("div", { class: `toast ${tone}` }, text);
    this.toastRoot.append(el);
    window.setTimeout(() => el.classList.add("out"), 2600);
    window.setTimeout(() => el.remove(), 3200);
  }

  clearToasts(tone?: "info" | "warn") {
    for (const el of [...this.toastRoot.children]) if (!tone || el.classList.contains(tone)) el.remove();
  }

  newGame(cycle: number) {
    const fixed = Number(new URLSearchParams(location.search).get("seed"));
    const seed = fixed > 0 ? fixed : (Date.now() ^ (Math.random() * 1e9)) >>> 0;
    this.c = newCampaign(seed, this.settings.difficulty, cycle, this.meta.echo);
    this.stageKey = "";
    this.sync();
  }

  load(slot: SaveSlot): boolean {
    const r = readSave(this.kv, slot);
    if (!r) return false;
    this.c = r.campaign;
    this.stageKey = "";
    this.closeOverlay();
    this.sync();
    return true;
  }

  save(slot: SaveSlot) {
    if (!this.c) return;
    writeSave(this.kv, slot, this.c);
  }

  autosave() {
    if (!this.c) return;
    for (const slot of autosaveSlots(this.c)) this.save(slot);
    keepCamp(this.kv, this.c);
  }

  toTitle() {
    this.closeOverlay();
    this.c = null;
    this.stageKey = "";
    const f = screens.title;
    if (f) this.show(f(this));
  }

  sync() {
    const c = this.c;
    if (!c) return this.toTitle();
    const st = c.stage;
    const key = st.t === "scene" ? `scene:${st.id}` : st.t;
    if (key === this.stageKey && this.screen) return;
    this.stageKey = key;
    const f = screens[st.t];
    if (!f) throw new Error(`no screen for ${st.t}`);
    this.show(f(this));
    this.autosave();
  }

  forceSync() {
    this.stageKey = "";
    this.sync();
  }

  private onKey(e: KeyboardEvent) {
    if (this.keyCapture) {
      e.preventDefault();
      const cb = this.keyCapture;
      this.keyCapture = null;
      cb(e.code);
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "SELECT") && e.code !== "Escape") return;
    const a = actionFor(this.settings, e.code);
    if (a) this.held.add(a);
    if (e.code === "Tab") e.preventDefault();
    if (this.overlay) {
      if (this.overlay.key?.(e, a)) e.preventDefault();
      return;
    }
    if (this.screen?.key?.(e, a)) {
      e.preventDefault();
      return;
    }
    if ((a === "menu" || a === "cancel") && this.c && screens.menu) {
      e.preventDefault();
      this.openOverlay(screens.menu(this));
    }
  }

  openMenu() {
    if (screens.menu && !this.overlay) this.openOverlay(screens.menu(this));
  }

  get textCps() {
    return [28, 55, 120, 100000][this.settings.textSpeed]!;
  }

  get animScale() {
    const base = [1.35, 2, 3.2][this.settings.animSpeed - 1] ?? 1.35;
    return this.held.has("fast") ? base * 3 : base;
  }

  private loop(t: number) {
    const dt = this.last ? Math.min(100, t - this.last) : 16;
    this.last = t;
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 240) this.frameTimes.shift();
    if (this.c && document.visibilityState === "visible") this.c.stats.playMs += dt;
    try {
      this.screen?.frame?.(t / 1000, dt);
      this.overlay?.frame?.(t / 1000, dt);
    } catch (err) {
      console.error(err);
    }
    requestAnimationFrame((n) => this.loop(n));
  }

  fps() {
    const n = this.frameTimes.length;
    if (!n) return 0;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / n;
    return 1000 / avg;
  }
}
