import { loadSoundEnabled, saveSoundEnabled } from './storage';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = loadSoundEnabled();

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(val: boolean): void {
    this.enabled = val;
    saveSoundEnabled(val);
    if (val) {
      this.playClick();
    }
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delay = 0,
    freqEnd?: number,
  ) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playClick() {
    this.tone(520, 0.06, 'triangle', 0.06, 0, 660);
  }

  public playSelect() {
    this.tone(420, 0.08, 'sine', 0.06, 0, 560);
  }

  public playSlide() {
    this.tone(260, 0.075, 'triangle', 0.07, 0, 390);
  }

  public playPour(layers = 1) {
    const steps = Math.min(4, Math.max(1, layers));
    for (let i = 0; i < steps; i += 1) {
      this.tone(320 + i * 75, 0.11, 'sine', 0.055, i * 0.065, 460 + i * 85);
    }
  }

  public playTubeComplete() {
    this.tone(587.33, 0.12, 'triangle', 0.075, 0);
    this.tone(880, 0.22, 'sine', 0.08, 0.08);
  }

  public playFlip() {
    this.tone(360, 0.06, 'sine', 0.05, 0, 500);
  }

  public playMatch() {
    this.tone(523.25, 0.1, 'triangle', 0.075, 0);
    this.tone(659.25, 0.14, 'triangle', 0.08, 0.065);
  }

  public playSnap() {
    this.tone(480, 0.07, 'triangle', 0.08, 0, 720);
    this.tone(820, 0.1, 'sine', 0.05, 0.04);
  }

  public playError() {
    this.tone(210, 0.12, 'sawtooth', 0.045, 0, 145);
  }

  public playCountdown(num: number) {
    if (num > 0) {
      this.tone(440 + (3 - num) * 60, 0.16, 'triangle', 0.085);
    } else {
      this.playGo();
    }
  }

  public playGo() {
    this.tone(587.33, 0.12, 'triangle', 0.09, 0);
    this.tone(880, 0.28, 'triangle', 0.1, 0.09);
  }

  public playFinish() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, 0.24, 'triangle', 0.09, idx * 0.08);
    });
  }

  public playPlayerFinished() {
    this.tone(698.46, 0.09, 'sine', 0.05, 0);
    this.tone(932.33, 0.14, 'sine', 0.05, 0.07);
  }

  public playFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, idx) => {
      this.tone(n, 0.34, 'triangle', 0.095, idx * 0.095);
    });
  }

  public playEliminated() {
    this.tone(311.13, 0.18, 'sawtooth', 0.05, 0, 261.63);
    this.tone(233.08, 0.32, 'sawtooth', 0.045, 0.16, 174.61);
  }

  public playBombPlant() {
    this.tone(180, 0.08, 'triangle', 0.085, 0, 110);
  }

  public playExplosion() {
    this.tone(145, 0.24, 'sawtooth', 0.095, 0, 42);
    this.tone(95, 0.28, 'square', 0.055, 0.02, 36);
  }

  public playPowerUp() {
    this.tone(523.25, 0.08, 'triangle', 0.075, 0, 659.25);
    this.tone(783.99, 0.14, 'triangle', 0.08, 0.06, 1046.5);
  }
}

export const sound = new SoundEngine();
