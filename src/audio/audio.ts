export type Mood = "none" | "title" | "scene" | "hub" | "route" | "battle" | "boss" | "end" | "over";
export type Sfx =
  | "click"
  | "hover"
  | "shot"
  | "cannon"
  | "melee"
  | "hit"
  | "miss"
  | "step"
  | "tide"
  | "stone"
  | "pickup"
  | "extract"
  | "down"
  | "seal"
  | "deny"
  | "turn"
  | "call"
  | "mend"
  | "rank";

const IN_SCALE = [0, 1, 5, 7, 8];

function midi(n: number) {
  return 440 * Math.pow(2, (n - 69) / 12);
}

function scaleNote(root: number, degree: number) {
  const oct = Math.floor(degree / IN_SCALE.length);
  const d = ((degree % IN_SCALE.length) + IN_SCALE.length) % IN_SCALE.length;
  return root + oct * 12 + IN_SCALE[d]!;
}

export class Audio {
  ctx: AudioContext | null = null;
  master!: GainNode;
  musicBus!: GainNode;
  sfxBus!: GainNode;
  private noise!: AudioBuffer;
  private mood: Mood = "none";
  private moodNodes: AudioNode[] = [];
  private timer: number | null = null;
  private nextBeat = 0;
  private beat = 0;
  private seed = 1;
  private vol = { master: 0.8, music: 0.6, sfx: 0.8 };
  private intensity = 0;

  setVolumes(master: number, music: number, sfx: number) {
    this.vol = { master, music, sfx };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(master, t, 0.05);
    this.musicBus.gain.setTargetAtTime(music * 0.55, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(sfx, t, 0.05);
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.sfxBus = ctx.createGain();
    this.musicBus.connect(this.master);
    this.sfxBus.connect(this.master);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < len; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      d[i] = (s / 0x7fffffff) * 2 - 1;
    }
    this.setVolumes(this.vol.master, this.vol.music, this.vol.sfx);
    const want = this.mood;
    this.mood = "none";
    this.setMood(want);
  }

  private rnd() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  setIntensity(v: number) {
    this.intensity = v;
  }

  setMood(m: Mood) {
    if (m === this.mood) return;
    this.mood = m;
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    for (const n of this.moodNodes) {
      if (n instanceof GainNode) {
        n.gain.setTargetAtTime(0, t, 0.6);
      }
    }
    const old = this.moodNodes;
    window.setTimeout(() => {
      for (const n of old) {
        try {
          if (n instanceof AudioScheduledSourceNode) n.stop();
          n.disconnect();
        } catch {}
      }
    }, 4000);
    this.moodNodes = [];
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    if (m === "none") return;
    this.startDrone(m);
    this.nextBeat = ctx.currentTime + 0.3;
    this.beat = 0;
    this.timer = window.setInterval(() => this.schedule(), 90);
  }

  private startDrone(m: Mood) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(m === "battle" || m === "boss" ? 0.16 : 0.12, ctx.currentTime, 1.5);
    g.connect(this.musicBus);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = m === "boss" ? 700 : 420;
    lp.Q.value = 0.7;
    lp.connect(g);
    const root = m === "boss" || m === "over" ? 38 : m === "battle" ? 40 : 38;
    const voices = [root, root + 7, root + 12];
    for (const [i, n] of voices.entries()) {
      const o = ctx.createOscillator();
      o.type = i === 0 ? "sawtooth" : "triangle";
      o.frequency.value = midi(n);
      o.detune.value = (i - 1) * 6;
      const vg = ctx.createGain();
      vg.gain.value = i === 0 ? 0.35 : 0.25;
      o.connect(vg).connect(lp);
      o.start();
      this.moodNodes.push(o);
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = ctx.createGain();
    lg.gain.value = 180;
    lfo.connect(lg).connect(lp.frequency);
    lfo.start();
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 500;
    bp.Q.value = 0.6;
    const wg = ctx.createGain();
    wg.gain.value = m === "title" || m === "route" || m === "end" ? 0.12 : 0.05;
    const wl = ctx.createOscillator();
    wl.frequency.value = 0.11;
    const wlg = ctx.createGain();
    wlg.gain.value = 260;
    wl.connect(wlg).connect(bp.frequency);
    wl.start();
    wind.connect(bp).connect(wg).connect(g);
    wind.start();
    this.moodNodes.push(g, lfo, wind, wl);
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || this.mood === "none") return;
    const m = this.mood;
    const tempo = m === "battle" ? 0.42 : m === "boss" ? 0.36 : m === "hub" ? 0.6 : 0.7;
    while (this.nextBeat < ctx.currentTime + 0.35) {
      const t = this.nextBeat;
      const b = this.beat++;
      this.playBeat(m, b, t, tempo);
      this.nextBeat += tempo;
    }
  }

  private playBeat(m: Mood, b: number, t: number, tempo: number) {
    const r = this.rnd();
    const root = m === "boss" || m === "over" ? 62 : 62;
    if (m === "battle" || m === "boss") {
      const bar = b % 16;
      if (bar % 4 === 0) this.taiko(t, bar === 0 ? 0.55 : 0.32, 58);
      if (m === "boss" && bar % 4 === 2) this.taiko(t, 0.22, 70);
      if (this.intensity > 0.5 && bar % 2 === 1) this.taiko(t, 0.12, 90);
      if (r < 0.32) this.pluck(midi(scaleNote(root, Math.floor(this.rnd() * 7) - 2)), t, 1.6, 0.11);
      if (bar === 8 && this.rnd() < 0.6) this.pluck(midi(scaleNote(root - 12, 0)), t, 3, 0.14);
    } else if (m === "over") {
      if (b % 6 === 0) this.bell(midi(scaleNote(root, -5)), t, 0.07);
    } else {
      const density = m === "hub" ? 0.42 : m === "scene" ? 0.3 : 0.35;
      if (r < density) {
        const deg = Math.floor(this.rnd() * 8);
        this.pluck(midi(scaleNote(root, deg)), t, 2.4, 0.1);
        if (this.rnd() < 0.25) this.pluck(midi(scaleNote(root, deg + 2)), t + tempo / 2, 2.0, 0.07);
      }
      if (b % 12 === 0) this.pluck(midi(scaleNote(root - 12, 0)), t, 4, 0.13);
      if ((m === "title" || m === "end") && b % 8 === 4) this.bell(midi(scaleNote(root + 12, Math.floor(this.rnd() * 5))), t, 0.03);
    }
  }

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private pluck(freq: number, t: number, dur: number, vol: number, bus: AudioNode = this.musicBus) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(freq * 6, t);
    lp.frequency.exponentialRampToValueAtTime(freq * 1.2, t + dur * 0.6);
    const o1 = ctx.createOscillator();
    o1.type = "triangle";
    o1.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = "sawtooth";
    o2.frequency.value = freq * 2.003;
    const g2 = ctx.createGain();
    g2.gain.value = 0.18;
    o1.connect(lp);
    o2.connect(g2).connect(lp);
    lp.connect(g).connect(bus);
    this.env(g, t, vol, 0.004, dur);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.1);
    o2.stop(t + dur + 0.1);
  }

  private bell(freq: number, t: number, vol: number, bus: AudioNode = this.musicBus) {
    const ctx = this.ctx!;
    for (const [ratio, amp, dec] of [
      [1, 1, 3.2],
      [2.76, 0.45, 1.6],
      [5.4, 0.22, 0.8],
      [8.93, 0.1, 0.4],
    ] as const) {
      const o = ctx.createOscillator();
      o.frequency.value = freq * ratio;
      const g = ctx.createGain();
      o.connect(g).connect(bus);
      this.env(g, t, vol * amp, 0.003, dec);
      o.start(t);
      o.stop(t + dec + 0.1);
    }
  }

  private taiko(t: number, vol: number, base: number, bus: AudioNode = this.musicBus) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(base * 2.2, t);
    o.frequency.exponentialRampToValueAtTime(base, t + 0.12);
    const g = ctx.createGain();
    o.connect(g).connect(bus);
    this.env(g, t, vol, 0.003, 0.5);
    o.start(t);
    o.stop(t + 0.7);
    this.noiseHit(t, vol * 0.3, 900, 0.06, bus);
  }

  private noiseHit(
    t: number,
    vol: number,
    freq: number,
    dur: number,
    bus: AudioNode,
    type: BiquadFilterType = "bandpass",
    q = 0.8,
    sweepTo?: number,
  ) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    s.connect(f).connect(g).connect(bus);
    this.env(g, t, vol, 0.002, dur);
    s.start(t, this.rnd() * 1.5);
    s.stop(t + dur + 0.05);
  }

  private fm(t: number, carrier: number, ratio: number, index: number, vol: number, dur: number) {
    const ctx = this.ctx!;
    const c = ctx.createOscillator();
    c.frequency.value = carrier;
    const m = ctx.createOscillator();
    m.frequency.value = carrier * ratio;
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(carrier * index, t);
    mg.gain.exponentialRampToValueAtTime(1, t + dur);
    m.connect(mg).connect(c.frequency);
    const g = ctx.createGain();
    c.connect(g).connect(this.sfxBus);
    this.env(g, t, vol, 0.002, dur);
    c.start(t);
    m.start(t);
    c.stop(t + dur + 0.05);
    m.stop(t + dur + 0.05);
  }

  play(s: Sfx) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.005;
    const bus = this.sfxBus;
    switch (s) {
      case "click":
        this.noiseHit(t, 0.25, 2400, 0.03, bus, "bandpass", 3);
        this.fm(t, 880, 1.5, 0.6, 0.06, 0.05);
        break;
      case "hover":
        this.noiseHit(t, 0.06, 3200, 0.02, bus, "bandpass", 4);
        break;
      case "shot":
        this.noiseHit(t, 0.5, 1800, 0.12, bus, "bandpass", 0.9, 500);
        this.taiko(t, 0.25, 70, bus);
        break;
      case "cannon":
        this.noiseHit(t, 0.7, 900, 0.4, bus, "lowpass", 0.7, 120);
        this.taiko(t, 0.6, 40, bus);
        break;
      case "melee":
        this.noiseHit(t, 0.4, 3000, 0.16, bus, "bandpass", 1.2, 700);
        break;
      case "hit":
        this.fm(t + 0.04, 210 + this.rnd() * 40, 3.47, 4, 0.28, 0.35);
        this.noiseHit(t + 0.04, 0.3, 1200, 0.1, bus);
        break;
      case "miss":
        this.noiseHit(t + 0.03, 0.18, 4000, 0.2, bus, "bandpass", 2, 900);
        break;
      case "step":
        this.taiko(t, 0.12, 55, bus);
        break;
      case "tide":
        for (let i = 0; i < 7; i++) {
          const o = ctx.createOscillator();
          o.frequency.value = 2000 + this.rnd() * 3000;
          const g = ctx.createGain();
          o.connect(g).connect(bus);
          const tt = t + i * 0.05 + this.rnd() * 0.04;
          this.env(g, tt, 0.04, 0.002, 0.25);
          o.start(tt);
          o.stop(tt + 0.3);
        }
        this.noiseHit(t, 0.12, 6000, 0.6, bus, "highpass", 0.5);
        break;
      case "stone":
        for (const n of [86, 89, 93, 98]) this.bell(midi(n), t + (n - 86) * 0.01, 0.05, bus);
        this.noiseHit(t, 0.2, 5000, 1.2, bus, "highpass", 0.4);
        break;
      case "pickup":
        this.pluck(midi(74), t, 0.5, 0.18, bus);
        this.pluck(midi(79), t + 0.08, 0.6, 0.16, bus);
        break;
      case "extract":
        this.bell(midi(74), t, 0.12, bus);
        this.bell(midi(81), t + 0.12, 0.09, bus);
        break;
      case "down":
        this.noiseHit(t, 0.7, 600, 0.6, bus, "lowpass", 0.6, 80);
        this.fm(t, 90, 1.41, 6, 0.3, 0.6);
        break;
      case "seal":
        this.taiko(t, 0.18, 110, bus);
        break;
      case "deny":
        this.fm(t, 160, 1.01, 2, 0.12, 0.12);
        break;
      case "turn":
        this.bell(midi(69), t, 0.06, bus);
        break;
      case "call":
        for (let i = 0; i < 3; i++) this.fm(t + i * 0.18, 140, 0.5, 3, 0.18, 0.5);
        break;
      case "mend":
        this.fm(t, 600, 2, 1, 0.1, 0.15);
        this.fm(t + 0.12, 800, 2, 1, 0.1, 0.15);
        break;
      case "rank":
        for (const [i, n] of [74, 77, 81, 86].entries()) this.pluck(midi(n), t + i * 0.09, 1.2, 0.14, bus);
        break;
    }
  }
}

export const audio = new Audio();
