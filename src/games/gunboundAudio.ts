/**
 * Lightweight procedural Web Audio sound synthesizer for Gunbound PvP.
 * Zero external asset downloads — instant unlock on first user gesture.
 */
class GunboundAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private noiseBuf: AudioBuffer | null = null;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuf && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 0.6);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuf = buf;
    }
  }

  public play(kind: string, vol = 0.35): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    if (kind === 'shoot') {
      this.playTone(ctx, now, 'triangle', 220, 62, 0.16, vol * 0.85);
      this.playNoise(ctx, now, 0.12, 950, 260, vol * 0.5);
    } else if (kind === 'explosion') {
      this.playTone(ctx, now, 'sine', 135, 34, 0.36, vol * 1.0);
      this.playNoise(ctx, now, 0.38, 620, 120, vol * 0.9);
    } else if (kind === 'thor') {
      this.playTone(ctx, now, 'sawtooth', 780, 110, 0.32, vol * 0.5);
      this.playTone(ctx, now + 0.04, 'square', 340, 68, 0.28, vol * 0.35);
      this.playNoise(ctx, now, 0.28, 2200, 320, vol * 0.65);
    } else if (kind === 'lightning') {
      this.playTone(ctx, now, 'sawtooth', 1200, 180, 0.22, vol * 0.45);
      this.playNoise(ctx, now, 0.24, 3400, 480, vol * 0.55);
    } else if (kind === 'bunge') {
      this.playTone(ctx, now, 'sine', 420, 110, 0.45, vol * 0.6);
      this.playNoise(ctx, now + 0.22, 0.3, 900, 240, vol * 0.55);
    } else if (kind === 'teleport') {
      this.playTone(ctx, now, 'sine', 260, 880, 0.22, vol * 0.45);
      this.playTone(ctx, now + 0.08, 'triangle', 520, 1180, 0.18, vol * 0.35);
    } else if (kind === 'heal') {
      this.playTone(ctx, now, 'sine', 523, 659, 0.12, vol * 0.38);
      this.playTone(ctx, now + 0.1, 'sine', 659, 784, 0.16, vol * 0.38);
    } else if (kind === 'turn') {
      this.playTone(ctx, now, 'triangle', 587, 880, 0.11, vol * 0.32);
    } else if (kind === 'tick') {
      this.playTone(ctx, now, 'square', 920, 860, 0.04, vol * 0.18);
    } else if (kind === 'item') {
      this.playTone(ctx, now, 'sine', 440, 740, 0.14, vol * 0.35);
    } else if (kind === 'win') {
      const notes = [523, 659, 784, 1046];
      notes.forEach((n, idx) => {
        this.playTone(ctx, now + idx * 0.12, 'triangle', n, n * 1.01, 0.22, vol * 0.4);
      });
    }
  }

  private playTone(
    ctx: AudioContext,
    t0: number,
    type: OscillatorType,
    f0: number,
    f1: number,
    dur: number,
    gainVal: number,
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainVal, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private playNoise(
    ctx: AudioContext,
    t0: number,
    dur: number,
    f0: number,
    f1: number,
    gainVal: number,
  ): void {
    if (!this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(f0, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }
}

export const gunboundAudio = new GunboundAudio();
