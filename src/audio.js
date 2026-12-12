// Procedural audio (WebAudio, zero files): layered engine with gear steps,
// wind/tyre noise, whoosh, crash, UI, low-volume bass+arp music.
// Master chain runs through a compressor so nothing clips.
export class AudioEngine {
  constructor(settings, isRacing) { this.ctx = null; this.settings = settings; this.isRacing = isRacing; this.step = 0; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    if (!this.settings.sound) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      const ctx = this.ctx;
      this.comp = ctx.createDynamicsCompressor();
      this.comp.threshold.value = -14; this.comp.knee.value = 18;
      this.comp.ratio.value = 8; this.comp.attack.value = 0.004; this.comp.release.value = 0.18;
      this.master = ctx.createGain(); this.master.gain.value = 0.62;
      this.master.connect(this.comp).connect(ctx.destination);
      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; d[i] = (w * 0.55 + last * 2.2) * 0.8; }
      this.noiseBuf = buf;
      this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
      this.engineFilter = ctx.createBiquadFilter(); this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 640; this.engineFilter.Q.value = 2.2;
      this.engineFilter.connect(this.engineGain).connect(this.master);
      const mk = (type, gain, detune = 0) => {
        const o = ctx.createOscillator(); o.type = type; o.detune.value = detune;
        const g = ctx.createGain(); g.gain.value = gain;
        o.connect(g).connect(this.engineFilter); o.start(); return o;
      };
      this.oscA = mk('sawtooth', 0.55);
      this.oscB = mk('sawtooth', 0.30, 9);
      this.oscSub = mk('square', 0.42);
      this.rasp = ctx.createBufferSource(); this.rasp.buffer = buf; this.rasp.loop = true;
      const rf = ctx.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 1100; rf.Q.value = 0.7;
      this.raspGain = ctx.createGain(); this.raspGain.gain.value = 0;
      this.rasp.connect(rf).connect(this.raspGain).connect(this.master); this.rasp.start();
      const mkNoise = (type, freq, q) => {
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
        const g = ctx.createGain(); g.gain.value = 0;
        src.connect(f).connect(g).connect(this.master); src.start();
        return { src, f, g };
      };
      this.wind = mkNoise('bandpass', 820, 0.55);
      this.tyre = mkNoise('lowpass', 420, 0.4);
      this.musicTimer = setInterval(() => this.musicStep(), 214);
    } catch { this.ctx = null; }
  }
  musicStep() {
    if (!this.ctx || !this.settings.music || !this.settings.sound || !this.isRacing()) return;
    const t = this.ctx.currentTime;
    const bass = [55, 0, 55, 0, 65.41, 0, 55, 0, 49, 0, 49, 0, 73.42, 0, 82.41, 0];
    const arp = [440, 523.25, 659.25, 880, 659.25, 523.25, 440, 523.25,
      392, 493.88, 587.33, 783.99, 587.33, 493.88, 440, 659.25];
    const i = this.step++ % 16;
    if (bass[i]) this.pluck(bass[i], t, 0.34, 'triangle', 0.16, 320);
    if (i % 2 === 0) this.pluck(arp[i], t, 0.20, 'square', 0.028, 2400);
    if (i % 4 === 2) this.hat(t);
  }
  pluck(freq, t, dur, type, vol, cutoff) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(f).connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  hat(t) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    src.playbackRate.value = 1.7;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + 0.07);
  }
  update(speed01, racing, throttle = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const on = racing && this.settings.sound;
    const gearFloat = Math.min(5.999, speed01 * 6);
    const gear = Math.floor(gearFloat), inGear = gearFloat - gear;
    const rpm = 0.22 + inGear * 0.78;
    const freq = 46 + rpm * 168 + gear * 7 + throttle * 9;
    this.oscA.frequency.setTargetAtTime(freq, t, 0.045);
    this.oscB.frequency.setTargetAtTime(freq * 1.007, t, 0.045);
    this.oscSub.frequency.setTargetAtTime(freq * 0.5, t, 0.045);
    this.engineFilter.frequency.setTargetAtTime(480 + rpm * 2600 + throttle * 700, t, 0.07);
    this.engineGain.gain.setTargetAtTime(on ? 0.055 + rpm * 0.075 + throttle * 0.02 : 0, t, 0.09);
    this.raspGain.gain.setTargetAtTime(on ? 0.012 + rpm * rpm * 0.05 : 0, t, 0.1);
    this.wind.g.gain.setTargetAtTime(on ? speed01 * speed01 * 0.20 : 0, t, 0.16);
    this.wind.f.frequency.setTargetAtTime(620 + speed01 * 900, t, 0.2);
    this.tyre.g.gain.setTargetAtTime(on ? speed01 * 0.055 : 0, t, 0.14);
  }
  whoosh(speed01 = 0.7) {
    if (!this.ctx || !this.settings.sound || !this.noiseBuf) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.85 + speed01 * 0.6;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.15;
    f.frequency.setValueAtTime(420, t);
    f.frequency.exponentialRampToValueAtTime(2800, t + 0.13);
    f.frequency.exponentialRampToValueAtTime(520, t + 0.36);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.26, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    let out = g;
    if (ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      pan.pan.setValueAtTime(-0.75, t); pan.pan.linearRampToValueAtTime(0.75, t + 0.3);
      g.connect(pan); out = pan;
    }
    src.connect(f).connect(g); out.connect(this.master);
    src.start(t); src.stop(t + 0.42);
  }
  countBeep(go = false) { this.tone(go ? 880 : 440, go ? 0.45 : 0.18, 'square', 0.11); if (go) this.tone(1320, 0.3, 'sine', 0.06); }
  horn() { this.tone(392, 0.38, 'square', 0.10); this.tone(494, 0.38, 'square', 0.085); }
  click() { this.tone(1250, 0.055, 'sine', 0.07); }
  tone(freq, dur, type = 'sine', vol = 0.12) {
    if (!this.ctx || !this.settings.sound) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  crash() {
    if (!this.ctx || !this.settings.sound || !this.noiseBuf) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const thud = ctx.createOscillator(), tg = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(120, t); thud.frequency.exponentialRampToValueAtTime(38, t + 0.5);
    tg.gain.setValueAtTime(0.55, t); tg.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    thud.connect(tg).connect(this.master); thud.start(t); thud.stop(t + 0.75);
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(320, t + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + 0.9);
    for (let i = 0; i < 7; i++) {
      this.pluck(2600 + Math.random() * 3400, t + 0.05 + Math.random() * 0.4, 0.16, 'sine', 0.045, 9000);
    }
  }
}
