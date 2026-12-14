window.VB = window.VB || {};

window.VB.Audio = {
  ctx: null,
  enabled: true,

  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  },

  semiFreq(baseHz, semitones) {
    return baseHz * Math.pow(2, semitones / 12);
  },

  tone(freq, dur, type = 'sine', vol = 0.14, delay = 0, slideTo = null) {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;

    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  },

  noiseBurst(dur = 0.12, vol = 0.12, highpass = 1200, delay = 0) {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;

    const sr = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, Math.floor(sr * dur), sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = highpass;

    const gain = this.ctx.createGain();
    const t0 = this.ctx.currentTime + delay;
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t0);
  },

  playDiceStep(step) {
    this.tone(this.semiFreq(300, step), 0.06, 'triangle', 0.09);
  },

  playCoin(combo = 0) {
    const f = this.semiFreq(987.77, Math.min(combo, 12));
    this.tone(f, 0.08, 'sine', 0.1);
    this.tone(f * 1.5, 0.14, 'triangle', 0.08, 0.045);
  },

  playMerge(tier, combo = 0) {
    const base = this.semiFreq(261.63, Math.min(combo + tier * 2, 24));
    this.tone(base, 0.14, 'triangle', 0.16);
    this.tone(base * 1.25, 0.18, 'sine', 0.12, 0.04);
    this.tone(base * 1.5, 0.24, 'sine', 0.12, 0.08);
    if (tier >= 5) this.playLootBeam(tier);
  },

  playTapChest(step, upgraded) {
    const f = this.semiFreq(220, step * 2);
    this.tone(95, 0.12, 'sine', 0.22, 0, 42);
    this.tone(f, 0.15, upgraded ? 'sawtooth' : 'triangle', upgraded ? 0.14 : 0.09);
    if (upgraded) {
      this.tone(f * 1.5, 0.22, 'sine', 0.16, 0.05);
      this.noiseBurst(0.1, 0.09, 2600, 0.03);
    }
  },

  playLootBeam(tier) {
    if (tier <= 1) {
      this.tone(440, 0.07, 'sine', 0.06);
    } else if (tier === 2) {
      this.tone(587.33, 0.16, 'triangle', 0.11);
      this.tone(880, 0.2, 'sine', 0.08, 0.04);
    } else if (tier === 3) {
      this.tone(523.25, 0.2, 'triangle', 0.13);
      this.tone(659.25, 0.24, 'sine', 0.12, 0.05);
      this.tone(783.99, 0.3, 'sine', 0.11, 0.1);
    } else if (tier === 4) {
      this.tone(110, 0.25, 'sine', 0.24, 0, 45);
      this.tone(440, 0.35, 'sawtooth', 0.09);
      this.tone(659.25, 0.4, 'triangle', 0.14, 0.05);
      this.tone(880, 0.45, 'sine', 0.14, 0.1);
    } else if (tier === 5) {
      this.tone(100, 0.42, 'sine', 0.35, 0, 32);
      this.noiseBurst(0.18, 0.16, 3200, 0);
      this.tone(1046.5, 0.75, 'sine', 0.22, 0.02);
      this.tone(1053.0, 0.75, 'triangle', 0.14, 0.02);
      this.tone(1567.98, 0.85, 'sine', 0.18, 0.06);
      this.tone(2093.0, 0.95, 'sine', 0.13, 0.1);
    } else {
      this.tone(90, 0.6, 'sine', 0.4, 0, 26);
      this.noiseBurst(0.28, 0.2, 3800, 0);
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0];
      notes.forEach((n, idx) => {
        this.tone(n, 0.9, idx % 2 ? 'triangle' : 'sine', 0.16, idx * 0.045);
      });
    }
  },

  playVaal(bricked) {
    this.tone(120, 0.3, 'sawtooth', 0.18, 0, bricked ? 35 : 240);
    this.noiseBurst(0.16, 0.15, bricked ? 700 : 2800, 0.02);
    if (!bricked) {
      this.tone(880, 0.4, 'sine', 0.18, 0.06);
      this.tone(1318.5, 0.5, 'sine', 0.15, 0.12);
    }
  },

  playPiggyBreak() {
    this.tone(130, 0.3, 'sine', 0.3, 0, 45);
    this.noiseBurst(0.2, 0.18, 2200, 0);
    for (let i = 0; i < 8; i++) {
      this.tone(this.semiFreq(784, i * 2), 0.18, 'sine', 0.12, i * 0.05);
    }
  },

  toggle() {
    this.enabled = !this.enabled;
    const btn = document.getElementById('btn-sound');
    if (btn) btn.textContent = this.enabled ? '\u{1F50A} AUDIO: ON' : '\u{1F507} AUDIO: OFF';
    if (this.enabled) this.playCoin(2);
  }
};