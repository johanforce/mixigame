const SOUND_FILES = [
  'shell_default',
  'shell_double',
  'shell_plasma',
  'shell_plasma_double',
  'shell_ap',
  'shell_warhead',
  'shell_artillery',
  'explosion_small01',
  'explosion_medium01',
  'explosion_large',
  'hit_metal01',
  'hit_wall_concrete',
  'hit_wall_def01',
  'hit_bush',
  'fx_powerup_pickup',
  'fx_powerup_get_star',
  'fx_powerup_use_repair',
  'fx_powerup_use_speed',
  'fx_powerup_use_freeze',
  'fx_flag_pickup',
  'fx_mine_deploy',
  'ui_button_down',
  'ui_weap_switch',
] as const;

export type TankzorsSoundKey = (typeof SOUND_FILES)[number];

class TankzorsAudio {
  private ctx: AudioContext | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loading = false;
  private muted = false;
  private lastPlayed = new Map<string, number>();

  // Heroic battle music state
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private musicTimer: number | null = null;
  private musicWantPlaying = false;
  private musicStep = 0;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.musicGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(muted ? 0 : 0.22, now, 0.08);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.muted ? 0 : 0.22;
        this.musicGain.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.loading && this.buffers.size === 0 && this.ctx) {
      this.loading = true;
      void this.preloadAll();
    }
    if (this.musicWantPlaying && this.musicTimer === null && this.ctx) {
      this.scheduleMusicLoop();
    }
  }

  public startBattleMusic(): void {
    this.musicWantPlaying = true;
    if (!this.ctx) {
      this.unlock();
      return;
    }
    if (this.musicGain) {
      const now = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(this.muted ? 0 : 0.22, now, 0.25);
    }
    if (this.musicTimer === null) {
      this.scheduleMusicLoop();
    }
  }

  public stopBattleMusic(): void {
    this.musicWantPlaying = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.musicStep = 0;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private scheduleMusicLoop(): void {
    if (this.musicTimer !== null) return;
    // 124 BPM -> eighth note step = ~242ms (32 eighth-notes = 4 bars per phrase; 64 = full 8-bar epic theme)
    const stepSec = 60 / 124 / 2;
    this.musicStep = 0;

    // D minor heroic orchestral progression (8 bars, 1 bar = 8 eighth notes)
    // D3=146.83, F3=174.61, G3=196, A3=220, Bb3=233.08, C4=261.63, D4=293.66, E4=329.63, F4=349.23, G4=392, A4=440
    const bassRoots = [
      73.42, // Dm
      73.42, // Dm
      58.27, // Bb
      65.41, // C
      73.42, // Dm
      87.31, // F
      58.27, // Bb
      55.0,  // A
    ];
    const chordSets: number[][] = [
      [146.83, 220.0, 293.66], // Dm5
      [146.83, 174.61, 220.0], // Dm
      [116.54, 174.61, 233.08], // Bb
      [130.81, 196.0, 261.63], // C
      [146.83, 220.0, 293.66], // Dm5
      [174.61, 220.0, 261.63], // F
      [116.54, 174.61, 233.08], // Bb
      [110.0, 164.81, 220.0], // A5
    ];
    // Heroic horn melody mapped to step index (0..63), null = sustain/rest
    const melody: Record<number, { f: number; d: number }> = {
      0: { f: 293.66, d: 2.8 },
      3: { f: 349.23, d: 1.0 },
      4: { f: 440.0, d: 3.5 },
      8: { f: 440.0, d: 1.8 },
      10: { f: 392.0, d: 1.8 },
      12: { f: 349.23, d: 2.8 },
      15: { f: 329.63, d: 1.0 },
      16: { f: 349.23, d: 3.5 },
      20: { f: 293.66, d: 3.5 },
      24: { f: 392.0, d: 2.5 },
      27: { f: 440.0, d: 1.1 },
      28: { f: 523.25, d: 3.6 },
      32: { f: 587.33, d: 3.2 },
      36: { f: 440.0, d: 2.2 },
      38: { f: 523.25, d: 1.8 },
      40: { f: 523.25, d: 2.8 },
      43: { f: 440.0, d: 1.0 },
      44: { f: 392.0, d: 3.5 },
      48: { f: 466.16, d: 2.8 },
      51: { f: 440.0, d: 1.0 },
      52: { f: 392.0, d: 2.8 },
      55: { f: 349.23, d: 1.0 },
      56: { f: 329.63, d: 3.8 },
      60: { f: 440.0, d: 3.8 },
    };

    const playStep = () => {
      const ctx = this.ctx;
      const out = this.musicGain;
      if (!ctx || !out || !this.musicWantPlaying || ctx.state !== 'running') return;

      const t = ctx.currentTime + 0.02;
      const step = this.musicStep % 64;
      const bar = Math.floor(step / 8);
      const beat = step % 8;

      // 1) Deep Taiko / War Drum
      if (beat === 0 || beat === 3 || beat === 4 || beat === 6) {
        this.playWarDrum(ctx, out, t, beat === 0 ? 0.95 : beat === 4 ? 0.72 : 0.48);
      }

      // 2) Military Snare March accents
      if (beat === 2 || beat === 6 || (bar % 2 === 1 && beat === 7) || (bar === 7 && beat >= 5)) {
        this.playSnare(ctx, out, t, beat === 2 || beat === 6 ? 0.24 : 0.14);
      }

      // 3) Driving Low-String / Bass Ostinato (epic battle gallop)
      const root = bassRoots[bar];
      const ostinatoMult = beat === 5 ? 1.5 : beat === 7 ? 1.333 : 1;
      this.playBassPulse(ctx, out, t, root * ostinatoMult, stepSec * (beat % 2 === 0 ? 0.92 : 0.72), beat % 2 === 0 ? 0.4 : 0.28);

      // 4) Sustained Warm Brass Horn Chords on start of each bar
      if (beat === 0) {
        this.playBrassChord(ctx, out, t, chordSets[bar], stepSec * 7.8, 0.22);
      }

      // 5) Heroic Lead Horn Fanfare
      const note = melody[step];
      if (note) {
        this.playLeadHorn(ctx, out, t, note.f, stepSec * note.d, 0.28);
      }

      this.musicStep = (step + 1) % 64;
    };

    playStep();
    this.musicTimer = window.setInterval(playStep, stepSec * 1000);
  }

  private playWarDrum(ctx: AudioContext, out: AudioNode, t: number, amp: number): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    g.gain.setValueAtTime(amp * 0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  private playSnare(ctx: AudioContext, out: AudioNode, t: number, amp: number): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1900, t);
    filter.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(amp, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + 0.12);
  }

  private playBassPulse(ctx: AudioContext, out: AudioNode, t: number, freq: number, dur: number, amp: number): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, t);
    filter.frequency.exponentialRampToValueAtTime(180, t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(filter);
    filter.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  private playBrassChord(ctx: AudioContext, out: AudioNode, t: number, freqs: number[], dur: number, amp: number): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, t);
    filter.frequency.linearRampToValueAtTime(1150, t + 0.25);
    filter.frequency.setTargetAtTime(680, t + 0.35, 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(amp / freqs.length, t + 0.18);
    g.gain.setValueAtTime((amp * 0.8) / freqs.length, t + dur * 0.65);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    filter.connect(g);
    g.connect(out);

    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.detune.value = (Math.random() - 0.5) * 6;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }
  }

  private playLeadHorn(ctx: AudioContext, out: AudioNode, t: number, freq: number, dur: number, amp: number): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.linearRampToValueAtTime(2400, t + 0.1);
    filter.frequency.setTargetAtTime(1400, t + 0.18, 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(amp * 0.55, t + 0.05);
    g.gain.setValueAtTime(amp * 0.44, t + dur * 0.65);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    filter.connect(g);
    g.connect(out);

    for (const det of [-5, 5]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.detune.value = det;
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }
  }

  private async preloadAll(): Promise<void> {
    if (!this.ctx) return;
    await Promise.all(
      SOUND_FILES.map(async (key) => {
        try {
          const res = await fetch(`/tankzors/sounds/${key}.wav`);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          if (!this.ctx) return;
          const buf = await this.ctx.decodeAudioData(arr);
          this.buffers.set(key, buf);
        } catch {
          // Ignore individual audio load failures
        }
      }),
    );
    this.loading = false;
  }

  public play(key: string, volume = 0.35, minIntervalMs = 45): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = performance.now();
    const prev = this.lastPlayed.get(key) ?? 0;
    if (now - prev < minIntervalMs) return;
    const buf = this.buffers.get(key);
    if (!buf) return;
    this.lastPlayed.set(key, now);
    try {
      const src = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, volume));
      src.buffer = buf;
      src.connect(gain);
      gain.connect(this.ctx.destination);
      src.start();
    } catch {
      // Ignore playback errors
    }
  }
}

export const tankzorsAudio = new TankzorsAudio();
