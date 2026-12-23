import { MUSIC, SPRITE, type Track } from "./tracks.ts";

export type Mood = "none" | "title" | "scene" | "hub" | "route" | "battle" | "tension" | "boss" | "end" | "over";
export type Sfx = keyof typeof SPRITE.at;

const FILES = import.meta.glob<string>("./files/*.mp3", { eager: true, query: "?url", import: "default" });

const NEXT: Partial<Record<Mood, Mood>> = { title: "scene", scene: "battle", hub: "route", route: "battle" };
const VOICES = 14;
const MUSIC_GAIN = 1.4;
const KEEP = 2;
const DUCK: Partial<Record<Sfx, number>> = { cannon: 0.55, down: 0.6, call: 0.6, rank: 0.6 };
const SAME_GAP = 0.035;

interface Playing {
  mood: Mood;
  out: GainNode;
  hot: GainNode | null;
  nodes: AudioBufferSourceNode[];
  started: number;
  length: number;
}

function url(file: string) {
  return FILES[`./files/${file}.mp3`]!;
}

function glide(param: AudioParam, to: number, t: number, sounding: boolean) {
  param.cancelScheduledValues(t);
  if (sounding) param.setTargetAtTime(to, t, 0.05);
  else param.setValueAtTime(to, t);
}

export function pickVariant(count: number, last: number, r: number) {
  if (count < 2) return 0;
  const i = Math.floor(r * (count - 1));
  return i >= last && last >= 0 ? i + 1 : i;
}

export function hotLevel(intensity: number) {
  return Math.min(1, Math.max(0, intensity) * 1.15);
}

export function markOffset(data: Float32Array, rate: number) {
  const end = Math.min(data.length, Math.floor(rate * 0.4));
  for (let i = 0; i < end; i++) if (Math.abs(data[i]!) > 0.3) return i / rate - SPRITE.mark;
  return 0;
}

export class Audio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private duckBus!: GainNode;
  private sfxBus!: GainNode;
  private mood: Mood = "none";
  private playing: Playing | null = null;
  private vol = { master: 0.8, music: 0.6, sfx: 0.8 };
  private intensity = 0;
  private bytes = new Map<string, Promise<ArrayBuffer>>();
  private decoded = new Map<Mood, Promise<AudioBuffer[]>>();
  private places = new Map<Mood, number>();
  private sprite: AudioBuffer | null = null;
  private spriteShift = 0;
  private last = new Map<Sfx, { variant: number; at: number }>();
  private voices: AudioBufferSourceNode[] = [];

  setVolumes(master: number, music: number, sfx: number) {
    this.vol = { master, music, sfx };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    glide(this.master.gain, master, t, this.playing !== null || this.voices.length > 0);
    glide(this.musicBus.gain, music * MUSIC_GAIN, t, this.playing !== null);
    glide(this.sfxBus.gain, sfx, t, this.voices.length > 0);
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state !== "running") void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    void ctx.resume();
    this.master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4;
    limiter.knee.value = 3;
    limiter.ratio.value = 16;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.18;
    this.master.connect(limiter).connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.duckBus = ctx.createGain();
    this.sfxBus = ctx.createGain();
    this.duckBus.connect(this.musicBus).connect(this.master);
    this.sfxBus.connect(this.master);
    this.master.gain.value = this.vol.master;
    this.musicBus.gain.value = this.vol.music * MUSIC_GAIN;
    this.sfxBus.gain.value = this.vol.sfx;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) void ctx.suspend();
      else void ctx.resume();
    });
    void this.loadSprite();
    const want = this.mood;
    this.mood = "none";
    this.setMood(want);
  }

  setIntensity(v: number) {
    if (v === this.intensity) return;
    this.intensity = v;
    if (this.ctx && this.playing?.hot) this.playing.hot.gain.setTargetAtTime(hotLevel(v), this.ctx.currentTime, 0.9);
  }

  setMood(m: Mood) {
    if (m === this.mood) return;
    this.mood = m;
    if (!this.ctx) {
      void this.fetchFile("sfx").catch(() => {});
      if (m !== "none") for (const f of MUSIC[m].files) void this.fetchFile(f).catch(() => {});
      return;
    }
    this.fadeOut();
    if (m !== "none") void this.start(m).catch(() => {});
  }

  status() {
    return {
      state: this.ctx?.state ?? "locked",
      mood: this.mood,
      playing: this.playing?.mood ?? null,
      layers: this.playing?.nodes.length ?? 0,
      sprite: this.sprite !== null,
      shift: this.spriteShift,
      position: this.playing ? this.position(this.playing) : 0,
    };
  }

  private fetchFile(file: string) {
    let p = this.bytes.get(file);
    if (!p) {
      p = fetch(url(file)).then((r) => {
        if (!r.ok) throw new Error(`${file}: ${r.status}`);
        return r.arrayBuffer();
      });
      this.bytes.set(file, p);
      p.catch(() => this.bytes.delete(file));
    }
    return p;
  }

  private async decodeFile(file: string) {
    const data = await this.fetchFile(file);
    this.bytes.delete(file);
    return this.ctx!.decodeAudioData(data);
  }

  private async loadSprite() {
    try {
      const buffer = await this.decodeFile("sfx");
      this.spriteShift = markOffset(buffer.getChannelData(0), buffer.sampleRate);
      this.sprite = buffer;
    } catch {
      window.setTimeout(() => void this.loadSprite(), 5000);
    }
  }

  private load(m: Exclude<Mood, "none">) {
    let p = this.decoded.get(m);
    this.decoded.delete(m);
    if (!p) {
      p = Promise.all(MUSIC[m].files.map((f) => this.decodeFile(f)));
      p.catch(() => this.decoded.delete(m));
    }
    this.decoded.set(m, p);
    for (const old of this.decoded.keys()) {
      if (this.decoded.size <= KEEP) break;
      this.decoded.delete(old);
    }
    return p;
  }

  private async start(m: Exclude<Mood, "none">) {
    const track: Track = MUSIC[m];
    const buffers = await this.load(m);
    if (this.mood !== m || this.playing) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime + 0.05;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(1, t + track.fade);
    out.connect(this.duckBus);
    const hot = buffers.length > 1 ? ctx.createGain() : null;
    if (hot) {
      hot.gain.value = hotLevel(this.intensity);
      hot.connect(out);
    }
    const from = track.resume ? (this.places.get(m) ?? 0) : 0;
    const nodes = buffers.map((buffer, i) => {
      const n = ctx.createBufferSource();
      n.buffer = buffer;
      n.loop = true;
      n.loopStart = track.lead;
      n.loopEnd = track.lead + track.length;
      n.connect(i === 0 ? out : hot!);
      n.start(t, track.lead + from);
      return n;
    });
    this.playing = { mood: m, out, hot, nodes, started: t - from, length: track.length };
    const next = NEXT[m];
    if (next && next !== "none") window.setTimeout(() => this.prefetch(next), 4000);
  }

  private prefetch(m: Exclude<Mood, "none">) {
    if (this.decoded.has(m)) return;
    for (const f of MUSIC[m].files) void this.fetchFile(f).catch(() => {});
  }

  private position(p: Playing) {
    return Math.max(0, this.ctx!.currentTime - p.started) % p.length;
  }

  private fadeOut() {
    const p = this.playing;
    if (!p) return;
    this.playing = null;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.places.set(p.mood, this.position(p));
    p.out.gain.cancelScheduledValues(t);
    p.out.gain.setTargetAtTime(0, t, 0.45);
    for (const n of p.nodes) n.stop(t + 2.6);
    p.nodes[0]!.onended = () => {
      for (const n of p.nodes) n.disconnect();
      p.hot?.disconnect();
      p.out.disconnect();
    };
  }

  play(s: Sfx) {
    const ctx = this.ctx;
    if (!ctx || !this.sprite || ctx.state !== "running") return;
    const t = ctx.currentTime;
    const before = this.last.get(s);
    if (before && t - before.at < SAME_GAP) return;
    const cuts = SPRITE.at[s];
    const variant = pickVariant(cuts.length, before?.variant ?? -1, Math.random());
    this.last.set(s, { variant, at: t });
    const [at, length] = cuts[variant]!;
    const n = ctx.createBufferSource();
    n.buffer = this.sprite;
    n.playbackRate.value = SPRITE.fixed.includes(s) ? 1 : 0.96 + Math.random() * 0.08;
    const g = ctx.createGain();
    g.gain.value = 0.9 + Math.random() * 0.2;
    n.connect(g).connect(this.sfxBus);
    n.start(t, at + this.spriteShift, length + 0.05);
    this.voices.push(n);
    if (this.voices.length > VOICES) this.voices.shift()!.stop();
    n.onended = () => {
      g.disconnect();
      this.voices = this.voices.filter((v) => v !== n);
    };
    const duck = DUCK[s];
    if (duck) {
      this.duckBus.gain.cancelScheduledValues(t);
      this.duckBus.gain.setTargetAtTime(duck, t, 0.02);
      this.duckBus.gain.setTargetAtTime(1, t + length * 0.5, 0.35);
    }
  }
}

export const audio = new Audio();
