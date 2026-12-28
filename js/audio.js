// WebAudio syntezátor pro Papírový obzor — vítr, papír, cinknutí a svištění
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.windGain = null;
    this.windFilter = null;
    this.windActive = false;
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.windGain && this.ctx) {
      this.windGain.gain.setTargetAtTime(this.muted ? 0 : 0.001, this.ctx.currentTime, 0.08);
    }
  }

  ensure() {
    if (this.muted) return false;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this._setupWind();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  _setupWind() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 340;
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    this.windFilter = filter;
    this.windGain = gain;
  }

  updateWind(speedNorm, inFlight) {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    const now = this.ctx.currentTime;
    if (this.muted || !inFlight) {
      this.windGain.gain.setTargetAtTime(0, now, 0.14);
      return;
    }
    const clamped = Math.max(0, Math.min(1.4, speedNorm));
    this.windFilter.frequency.setTargetAtTime(240 + clamped * 920, now, 0.1);
    this.windGain.gain.setTargetAtTime(0.025 + clamped * 0.085, now, 0.1);
  }

  playLaunch(golden) {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Šustnutí papíru (krátký filtrovaný šum)
    const len = Math.floor(ctx.sampleRate * 0.22);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      d[i] = (Math.random() * 2 - 1) * env * 0.55;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(600, now);
    f.frequency.exponentialRampToValueAtTime(2400, now + 0.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    noise.connect(f); f.connect(g); g.connect(ctx.destination);
    noise.start(now);

    // Zlatý akord při perfektním odpalu
    const freqs = golden ? [523.25, 659.25, 783.99, 1046.5] : [392, 523.25];
    freqs.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(hz, now + idx * 0.035);
      og.gain.setValueAtTime(0.0001, now + idx * 0.035);
      og.gain.linearRampToValueAtTime(golden ? 0.11 : 0.08, now + idx * 0.035 + 0.02);
      og.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.035 + 0.42);
      osc.connect(og); og.connect(ctx.destination);
      osc.start(now + idx * 0.035);
      osc.stop(now + idx * 0.035 + 0.45);
    });
  }

  playCrystal(combo = 1) {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];
    const hz = scale[Math.min(scale.length - 1, Math.max(0, combo - 1))];
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(hz, now);
    osc.frequency.exponentialRampToValueAtTime(hz * 1.06, now + 0.12);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playRing(combo = 1) {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const base = 440 * Math.pow(1.07, Math.min(10, combo));
    [base, base * 1.5].forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(hz, now + i * 0.04);
      osc.frequency.exponentialRampToValueAtTime(hz * 1.12, now + i * 0.04 + 0.24);
      g.gain.setValueAtTime(0.001, now + i * 0.04);
      g.gain.linearRampToValueAtTime(0.12, now + i * 0.04 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.04 + 0.36);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(now + i * 0.04);
      osc.stop(now + i * 0.04 + 0.38);
    });
  }

  playNearMiss() {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.16);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.18);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playGust() {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.36);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(320, now);
    f.frequency.exponentialRampToValueAtTime(1750, now + 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    src.connect(f); f.connect(g); g.connect(ctx.destination);
    src.start(now);
  }

  playSlipstream() {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * 0.55);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      d[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(520, now);
    f.frequency.exponentialRampToValueAtTime(1680, now + 0.42);
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    src.connect(f); f.connect(g); g.connect(ctx.destination);
    src.start(now);

    [659.25, 830.61, 987.77].forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = "sine";
      const t = now + i * 0.07;
      osc.frequency.setValueAtTime(hz, t);
      og.gain.setValueAtTime(0.0008, t);
      og.gain.linearRampToValueAtTime(0.055, t + 0.03);
      og.gain.exponentialRampToValueAtTime(0.0008, t + 0.38);
      osc.connect(og); og.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  }

  playPillow() {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.16);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }


  playFlowChime(level = 1) {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const scale = [523.25, 659.25, 783.99, 987.77, 1174.66];
    const base = scale[Math.min(scale.length - 1, Math.max(0, level))];
    const chord = [base, base * 1.25];
    chord.forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? "triangle" : "sine";
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(hz, t);
      g.gain.setValueAtTime(0.0008, t);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.095 : 0.06, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  playLand(crashed) {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = crashed ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(crashed ? 180 : 260, now);
    osc.frequency.exponentialRampToValueAtTime(crashed ? 68 : 120, now + 0.24);
    g.gain.setValueAtTime(crashed ? 0.16 : 0.1, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.26);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playFold() {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    [587.33, 880].forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(hz, now + i * 0.05);
      g.gain.setValueAtTime(0.09, now + i * 0.05);
      g.gain.exponentialRampToValueAtTime(0.0008, now + i * 0.05 + 0.22);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(now + i * 0.05);
      osc.stop(now + i * 0.05 + 0.24);
    });
  }

  playNewRecord() {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(hz, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.52);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  }
}
