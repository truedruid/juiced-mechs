// Web Audio Procedural Synthesizer (adapted from audio_e943e9a1.js)

class SoundEngine {
  private ctx: AudioContext | null = null;
  enabled = true;

  init(): void {
    if (typeof window === 'undefined') return;
    if (typeof navigator !== 'undefined' && navigator.webdriver) return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private semiFreq(baseHz: number, semitones: number): number {
    return baseHz * Math.pow(2, semitones / 12);
  }

  tone(
    freq: number,
    dur: number,
    type: OscillatorType = 'sine',
    vol = 0.12,
    delay = 0,
    slideTo: number | null = null
  ): void {
    if (!this.enabled || typeof window === 'undefined') return;
    this.init();
    if (!this.ctx) return;

    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noiseBurst(dur = 0.12, vol = 0.1, highpass = 1200, delay = 0): void {
    if (!this.enabled || typeof window === 'undefined') return;
    this.init();
    if (!this.ctx) return;

    const sr = this.ctx.sampleRate;
    const len = Math.max(1, Math.floor(sr * dur));
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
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
  }

  playShot(pitchVar = 0): void {
    const f = 330 * (1 + pitchVar * 0.08);
    this.tone(f, 0.06, 'triangle', 0.045, 0, f * 0.65);
  }

  playHit(heavy = false): void {
    if (heavy) {
      this.tone(140, 0.1, 'sawtooth', 0.09, 0, 55);
      this.noiseBurst(0.07, 0.07, 1600);
    } else {
      this.tone(240 + (Math.random() - 0.5) * 30, 0.045, 'triangle', 0.04, 0, 120);
    }
  }

  playDash(): void {
    this.tone(480, 0.09, 'sawtooth', 0.05, 0, 210);
    this.noiseBurst(0.08, 0.05, 2200);
  }

  playSnare(): void {
    this.tone(620, 0.1, 'sine', 0.1, 0, 960);
    this.tone(880, 0.14, 'triangle', 0.09, 0.06);
  }

  playCoin(combo = 0): void {
    const f = this.semiFreq(987.77, Math.min(combo, 12));
    this.tone(f, 0.07, 'sine', 0.08);
    this.tone(f * 1.5, 0.12, 'triangle', 0.06, 0.04);
  }

  playMerge(tier: number, combo = 0): void {
    const base = this.semiFreq(261.63, Math.min(combo + tier * 2, 24));
    this.tone(base, 0.14, 'triangle', 0.12);
    this.tone(base * 1.25, 0.18, 'sine', 0.1, 0.04);
    this.tone(base * 1.5, 0.24, 'sine', 0.1, 0.08);
    if (tier >= 5) this.playLootBeam(tier);
  }

  playLootBeam(tier: number): void {
    if (tier <= 1) {
      this.tone(440, 0.07, 'sine', 0.05);
    } else if (tier === 2) {
      this.tone(587.33, 0.15, 'triangle', 0.09);
      this.tone(880, 0.18, 'sine', 0.07, 0.04);
    } else if (tier === 3) {
      this.tone(523.25, 0.18, 'triangle', 0.11);
      this.tone(659.25, 0.22, 'sine', 0.1, 0.05);
      this.tone(783.99, 0.26, 'sine', 0.09, 0.1);
    } else if (tier === 4) {
      this.tone(110, 0.22, 'sine', 0.18, 0, 45);
      this.tone(440, 0.3, 'sawtooth', 0.07);
      this.tone(659.25, 0.35, 'triangle', 0.11, 0.05);
      this.tone(880, 0.4, 'sine', 0.11, 0.1);
    } else if (tier === 5) {
      this.tone(100, 0.38, 'sine', 0.25, 0, 32);
      this.noiseBurst(0.16, 0.12, 3200, 0);
      this.tone(1046.5, 0.65, 'sine', 0.16, 0.02);
      this.tone(1567.98, 0.75, 'sine', 0.14, 0.06);
      this.tone(2093.0, 0.85, 'sine', 0.11, 0.1);
    } else {
      this.tone(90, 0.5, 'sine', 0.28, 0, 26);
      this.noiseBurst(0.24, 0.15, 3800, 0);
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
      notes.forEach((n, idx) => {
        this.tone(n, 0.75, idx % 2 ? 'triangle' : 'sine', 0.12, idx * 0.045);
      });
    }
  }

  playVaal(bricked: boolean): void {
    this.tone(120, 0.28, 'sawtooth', 0.15, 0, bricked ? 35 : 240);
    this.noiseBurst(0.15, 0.12, bricked ? 700 : 2800, 0.02);
    if (!bricked) {
      this.tone(880, 0.36, 'sine', 0.14, 0.06);
      this.tone(1318.5, 0.45, 'sine', 0.12, 0.12);
    }
  }

  playVictory(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, idx) => {
      this.tone(n, 0.32, 'triangle', 0.12, idx * 0.08);
    });
  }

  playDefeat(): void {
    this.tone(220, 0.35, 'sawtooth', 0.12, 0, 95);
    this.tone(165, 0.45, 'sine', 0.14, 0.18, 70);
  }

  toggle(): boolean {
    this.enabled = !this.enabled;
    if (this.enabled) this.playCoin(2);
    return this.enabled;
  }
}

export const AudioFX = new SoundEngine();
