// All sound is synthesised with Web Audio: hits, bounces, crowd reactions and a bouncy music sequencer.
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

const STYLES = {
  title:   { bpm: 112, key: 65, prog: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], lead: 'triangle', pluck: 'square', bell: 0.0 },
  meadow:  { bpm: 112, key: 65, prog: [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7]], lead: 'triangle', pluck: 'square', bell: 0.2 },
  beach:   { bpm: 100, key: 67, prog: [[0, 4, 7], [5, 9, 12], [0, 4, 7], [7, 11, 14]], lead: 'sine', pluck: 'triangle', bell: 0.5 },
  candy:   { bpm: 124, key: 72, prog: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], lead: 'sine', pluck: 'square', bell: 0.8 },
  lodge:   { bpm: 96,  key: 62, prog: [[0, 4, 7], [9, 12, 16], [2, 5, 9], [7, 11, 14]], lead: 'triangle', pluck: 'triangle', bell: 0.6, jingle: true },
  treetop: { bpm: 92,  key: 60, prog: [[9, 12, 16], [5, 9, 12], [0, 4, 7], [7, 11, 14]], lead: 'sine', pluck: 'triangle', bell: 0.3 },
  moon:    { bpm: 104, key: 64, prog: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]], lead: 'sawtooth', pluck: 'sine', bell: 0.4 },
};

export class Audio {
  constructor() {
    this.ctx = null; this.vol = { master: 0.8, sfx: 1, music: 0.5, crowd: 0.7 };
    this.style = STYLES.title; this.intensity = 0; this.step = 0; this.nextTime = 0; this.playing = false;
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = C.createGain(); this.master.connect(C.destination);
    const comp = C.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    comp.connect(this.master);
    this.out = comp;
    this.sfx = C.createGain(); this.sfx.connect(comp);
    this.music = C.createGain(); this.music.connect(comp);
    this.crowdG = C.createGain(); this.crowdG.connect(comp);
    this.applyVolumes();
    // Shared noise buffer.
    const len = C.sampleRate * 2;
    this.noise = C.createBuffer(1, len, C.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // Applause buffer: thousands of tiny claps.
    const al = C.sampleRate * 3;
    this.clapBuf = C.createBuffer(1, al, C.sampleRate);
    const a = this.clapBuf.getChannelData(0);
    for (let k = 0; k < 2400; k++) {
      const start = Math.floor(Math.random() * (al - 2000)), amp = Math.random() * 0.5 + 0.2;
      const env = Math.min(1, (1 - start / al) * 1.6);
      for (let j = 0; j < 600; j++) a[start + j] += (Math.random() * 2 - 1) * amp * Math.exp(-j / 90) * env;
    }
    // Crowd murmur bed.
    const src = C.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const bp = C.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.7;
    const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
    this.murmur = C.createGain(); this.murmur.gain.value = 0.05;
    src.connect(bp); bp.connect(lp); lp.connect(this.murmur); this.murmur.connect(this.crowdG);
    src.start();
    this.timer = setInterval(() => this.schedule(), 30);
  }
  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = this.vol.master; this.sfx.gain.value = this.vol.sfx;
    this.music.gain.value = this.vol.music * 0.5; this.crowdG.gain.value = this.vol.crowd;
  }
  get t() { return this.ctx.currentTime; }

  env(g, t, a, peak, dec, sus = 0) {
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sus || 0.0001), t + a + dec);
  }
  osc(type, f0, f1, dur, peak, dest = this.sfx, t = this.t, att = 0.004) {
    const C = this.ctx, o = C.createOscillator(), g = C.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this.env(g, t, att, peak, dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + att + dur + 0.05);
    return o;
  }
  noiseHit(type, freq, q, dur, peak, dest = this.sfx, t = this.t, att = 0.003, f1 = null) {
    const C = this.ctx, s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain();
    s.buffer = this.noise; s.loop = true;
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    this.env(g, t, att, peak, dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random()); s.stop(t + att + dur + 0.05);
  }

  // ---- Game sounds.
  hit(power = 0.5, sweet = false) {
    if (!this.ctx) return;
    this.osc('triangle', 210 + power * 60, 90, 0.11, 0.55 + power * 0.3);
    this.noiseHit('bandpass', 2200, 1.2, 0.05, 0.5 + power * 0.3);
    this.osc('sine', 900, 400, 0.04, 0.12);
    if (sweet) {
      const t = this.t + 0.01;
      for (const [f, d] of [[1568, 0.7], [2093, 0.6], [2637, 0.5]]) this.osc('sine', f, f, d, 0.16, this.sfx, t, 0.005);
    }
  }
  swish() { if (this.ctx) this.noiseHit('highpass', 1500, 0.7, 0.16, 0.18, this.sfx, this.t, 0.04, 5000); }
  bounce(surface = 'Grass', speed = 5) {
    if (!this.ctx) return;
    const v = Math.min(1, speed / 14);
    const soft = surface === 'Sand' ? 0.35 : surface === 'Grass' ? 0.6 : 1;
    this.osc('sine', 150, 60, 0.09, (0.3 + v * 0.4) * soft);
    this.noiseHit('lowpass', surface === 'Wood' ? 1800 : surface === 'Hard' ? 2600 : 900, 0.8, 0.04, 0.35 * v * soft + 0.05);
  }
  net() { if (!this.ctx) return; this.noiseHit('lowpass', 500, 1, 0.25, 0.5); this.osc('sine', 110, 60, 0.18, 0.4); }
  toss() { if (this.ctx) this.noiseHit('bandpass', 900, 1, 0.12, 0.08, this.sfx, this.t, 0.03, 1800); }
  pop() {
    if (!this.ctx) return;
    this.osc('sine', 500, 1300, 0.12, 0.4);
    const t = this.t + 0.08;
    [1046, 1318, 1568, 2093].forEach((f, i) => this.osc('triangle', f, f, 0.25, 0.12, this.sfx, t + i * 0.05));
  }
  powerFire() { if (this.ctx) { this.noiseHit('lowpass', 600, 1, 0.5, 0.5, this.sfx, this.t, 0.02, 3000); this.osc('sawtooth', 120, 60, 0.4, 0.2); } }
  freeze() { if (this.ctx) [2637, 3136, 3520, 4186].forEach((f, i) => this.osc('sine', f, f * 0.98, 0.4, 0.1, this.sfx, this.t + i * 0.04)); }
  ui(kind = 'move') {
    if (!this.ctx) return;
    if (kind === 'move') this.osc('triangle', 660, 700, 0.05, 0.12);
    else if (kind === 'select') { this.osc('triangle', 784, 784, 0.08, 0.2); this.osc('triangle', 1175, 1175, 0.12, 0.18, this.sfx, this.t + 0.07); }
    else if (kind === 'back') this.osc('triangle', 520, 380, 0.1, 0.15);
    else if (kind === 'join') [523, 659, 784, 1046].forEach((f, i) => this.osc('square', f, f, 0.09, 0.07, this.sfx, this.t + i * 0.06));
  }
  fanfare() {
    if (!this.ctx) return;
    const seq = [[523, 0], [659, 0.12], [784, 0.24], [1046, 0.4], [784, 0.6], [1046, 0.72]];
    for (const [f, d] of seq) { this.osc('square', f, f, 0.2, 0.08, this.sfx, this.t + d); this.osc('triangle', f / 2, f / 2, 0.25, 0.15, this.sfx, this.t + d); }
  }

  // ---- Crowd.
  crowd(kind, strength = 1) {
    if (!this.ctx) return;
    const t = this.t, s = Math.min(1.5, strength);
    if (kind === 'cheer') {
      for (const [f, q] of [[450, 0.8], [1100, 1], [2400, 1.2]]) this.noiseHit('bandpass', f, q, 2.2, 0.35 * s, this.crowdG, t, 0.15);
      for (let i = 0; i < 7; i++) {
        const f = 350 + Math.random() * 300, d = t + Math.random() * 0.5;
        const o = this.osc('sawtooth', f, f * 1.7, 0.6 + Math.random() * 0.4, 0.025 * s, this.crowdG, d, 0.08);
      }
      this.applause(0.6 * s, 0.3);
    } else if (kind === 'clap') this.applause(0.5 * s, 0);
    else if (kind === 'ooh') {
      for (let i = 0; i < 6; i++) {
        const f = 180 + Math.random() * 90, C = this.ctx, o = C.createOscillator(), bp = C.createBiquadFilter(), g = C.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.25, t + 0.5); o.frequency.linearRampToValueAtTime(f * 0.95, t + 1.1);
        bp.type = 'bandpass'; bp.frequency.value = 550; bp.Q.value = 2;
        this.env(g, t + Math.random() * 0.1, 0.2, 0.05 * s, 1.0);
        o.connect(bp); bp.connect(g); g.connect(this.crowdG); o.start(t); o.stop(t + 1.4);
      }
    } else if (kind === 'aww') {
      for (let i = 0; i < 6; i++) {
        const f = 260 + Math.random() * 80, C = this.ctx, o = C.createOscillator(), bp = C.createBiquadFilter(), g = C.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 1.0);
        bp.type = 'bandpass'; bp.frequency.setValueAtTime(900, t); bp.frequency.linearRampToValueAtTime(600, t + 1); bp.Q.value = 2;
        this.env(g, t + Math.random() * 0.1, 0.12, 0.045 * s, 1.0);
        o.connect(bp); bp.connect(g); g.connect(this.crowdG); o.start(t); o.stop(t + 1.3);
      }
    } else if (kind === 'gasp') this.noiseHit('bandpass', 1400, 1.5, 0.35, 0.3 * s, this.crowdG, t, 0.04, 2600);
  }
  applause(level = 0.5, delay = 0) {
    if (!this.ctx) return;
    const C = this.ctx, s = C.createBufferSource(), g = C.createGain(), f = C.createBiquadFilter();
    s.buffer = this.clapBuf; f.type = 'highpass'; f.frequency.value = 600;
    g.gain.value = level * 0.6;
    s.connect(f); f.connect(g); g.connect(this.crowdG); s.start(this.t + delay);
  }
  setTension(x) { if (this.ctx && this.murmur) this.murmur.gain.setTargetAtTime(0.04 + x * 0.08, this.t, 0.5); }

  // ---- Music.
  setMusic(style) { this.style = STYLES[style] || STYLES.title; this.playing = true; this.step = 0; if (this.ctx) this.nextTime = this.t + 0.1; }
  stopMusic() { this.playing = false; }
  setIntensity(x) { this.intensity = x; }
  schedule() {
    if (!this.ctx || !this.playing || this.vol.music <= 0) return;
    const S = this.style, spb = 60 / S.bpm / 2; // eighth notes
    if (this.nextTime < this.t) this.nextTime = this.t + 0.05;
    while (this.nextTime < this.t + 0.15) {
      const st = this.step, bar = Math.floor(st / 8) % 4, beat = st % 8, t = this.nextTime;
      const chord = S.prog[bar].map((n) => n + S.key - 12);
      // Bass on beats.
      if (beat % 4 === 0) this.osc('triangle', NOTE(chord[0] - 12), NOTE(chord[0] - 12), spb * 1.8, 0.22, this.music, t, 0.01);
      if (beat % 4 === 2) this.osc('triangle', NOTE(chord[2] - 24), NOTE(chord[2] - 24), spb * 0.9, 0.14, this.music, t, 0.01);
      // Off-beat chord plucks.
      if (beat % 2 === 1) for (const n of chord) this.pluck(S.pluck, NOTE(n), t, spb * 0.8, 0.035);
      // Melody arpeggio, louder with intensity.
      const pattern = [0, 1, 2, 1, 2, 0, 1, 2];
      const mel = chord[pattern[beat]] + 12 + ((st >> 5) % 2 ? 0 : beat === 6 ? 2 : 0);
      if (beat % 2 === 0 || this.intensity > 0.4) this.pluck(S.lead, NOTE(mel), t, spb * 0.9, 0.05 + this.intensity * 0.03);
      if (S.bell > 0 && beat === 0 && Math.random() < S.bell) this.osc('sine', NOTE(mel + 12), NOTE(mel + 12), 0.8, 0.04, this.music, t, 0.002);
      // Drums.
      if (beat % 4 === 0) this.osc('sine', 120, 45, 0.15, 0.3, this.music, t, 0.002);
      if (beat % 4 === 2 && this.intensity > 0.15) this.noiseHit('bandpass', 1800, 0.8, 0.1, 0.12, this.music, t);
      if (this.intensity > 0.3 || S.jingle) this.noiseHit('highpass', S.jingle ? 7000 : 8000, 1, S.jingle ? 0.08 : 0.03, S.jingle ? 0.06 : 0.04 + this.intensity * 0.03, this.music, t);
      this.step++; this.nextTime += spb;
    }
  }
  pluck(type, f, t, dur, peak) {
    const C = this.ctx, o = C.createOscillator(), lp = C.createBiquadFilter(), g = C.createGain();
    o.type = type; o.frequency.value = f;
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * 6, t); lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + dur);
    this.env(g, t, 0.005, peak, dur);
    o.connect(lp); lp.connect(g); g.connect(this.music); o.start(t); o.stop(t + dur + 0.05);
  }

  // Friendly announcer via speech synthesis (with subtitles shown by the HUD).
  say(text) {
    if (!this.voiceOn || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.05; u.pitch = 1.15; u.volume = this.vol.master;
      speechSynthesis.speak(u);
    } catch (e) { /* ignore */ }
  }
}
