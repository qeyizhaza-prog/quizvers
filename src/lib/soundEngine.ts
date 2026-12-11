import { useEffect, useState } from 'react';

export type BgmTrack =
  | 'none'
  | 'lobby'
  | 'question_0'
  | 'question_1'
  | 'question_2'
  | 'question_3'
  | 'podium';

const MUTE_STORAGE_KEY = 'quizverse_audio_muted';

type MuteListener = (muted: boolean) => void;

// Note frequency helpers (Hz)
const N = {
  G2: 98.0,
  A2: 110.0,
  Bb2: 116.54,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  Eb3: 155.56,
  E3: 164.81,
  F3: 174.61,
  G3: 196.0,
  Ab3: 207.65,
  A3: 220.0,
  Bb3: 233.08,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  Eb4: 311.13,
  E4: 329.63,
  F4: 349.23,
  Fs4: 369.99,
  G4: 392.0,
  Ab4: 415.3,
  A4: 440.0,
  Bb4: 466.16,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  Eb5: 622.25,
  E5: 659.25,
  F5: 698.46,
  Fs5: 739.99,
  G5: 783.99,
  Ab5: 830.61,
  A5: 880.0,
  Bb5: 932.33,
  B5: 987.77,
  C6: 1046.5,
  D6: 1174.66,
  E6: 1318.51,
  G6: 1567.98,
} as const;

class QuizSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private muted = false;
  private listeners = new Set<MuteListener>();
  private currentBgm: BgmTrack = 'none';
  private bgmInterval: number | null = null;
  private pendingBgmTimeout: number | null = null;
  private bgmStep = 0;
  private unlockBound = false;

  constructor() {
    try {
      const saved = localStorage.getItem(MUTE_STORAGE_KEY);
      if (saved === 'true') this.muted = true;
    } catch {
      // ignore storage errors
    }
    this.bindGestureUnlock();
  }

  private bindGestureUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const unlock = () => {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (
        !this.muted &&
        this.currentBgm !== 'none' &&
        this.bgmInterval === null &&
        this.pendingBgmTimeout === null
      ) {
        this.startBgmLoop(this.currentBgm);
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      // Master bus with DynamicsCompressor so lush polyphonic chords stay warm & never clip
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.9, this.ctx.currentTime);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getOutputNode(): AudioNode | null {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    return this.compressor || ctx.destination;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    if (this.muted === next) return;
    this.muted = next;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, String(next));
    } catch {
      // ignore
    }
    if (next) {
      this.clearPendingBgmTimeout();
      this.stopBgmTimerOnly();
    } else {
      this.ensureContext();
      if (this.currentBgm !== 'none') {
        this.startBgmLoop(this.currentBgm);
      }
    }
    this.listeners.forEach((fn) => fn(this.muted));
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  subscribeMute(fn: MuteListener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  // ==========================================
  // POLYPHONIC SYNTHESIS PRIMITIVES
  // ==========================================

  private playTone(opts: {
    freq: number;
    endFreq?: number;
    type?: OscillatorType;
    duration: number;
    gain?: number;
    delay?: number;
    attack?: number;
    detune?: number;
    filterFreq?: number;
  }): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    const out = this.getOutputNode();
    if (!ctx || !out) return;

    const now = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();

    osc.type = opts.type ?? 'triangle';
    osc.frequency.setValueAtTime(opts.freq, now);
    if (opts.detune) {
      osc.detune.setValueAtTime(opts.detune, now);
    }
    if (opts.endFreq && opts.endFreq !== opts.freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + opts.duration);
    }

    const peak = opts.gain ?? 0.14;
    const attack = opts.attack ?? 0.015;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    if (opts.filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(opts.filterFreq, now);
      osc.connect(filter);
      filter.connect(g);
    } else {
      osc.connect(g);
    }

    g.connect(out);
    osc.start(now);
    osc.stop(now + opts.duration + 0.04);
  }

  /** Play a lush polyphonic chord with subtle dual-oscillator chorus detune */
  private playChord(
    freqs: number[],
    opts: {
      type?: OscillatorType;
      duration: number;
      gain?: number;
      delay?: number;
      attack?: number;
      filterFreq?: number;
      strum?: number;
    }
  ): void {
    if (this.muted || freqs.length === 0) return;
    const perVoiceGain = (opts.gain ?? 0.14) / Math.sqrt(freqs.length);
    const strum = opts.strum ?? 0;

    freqs.forEach((f, idx) => {
      const d = (opts.delay ?? 0) + idx * strum;
      // Slight chorus pair (-5 / +5 cents) for rich stereo-like polyphonic warmth
      this.playTone({
        freq: f,
        type: opts.type ?? 'triangle',
        duration: opts.duration,
        gain: perVoiceGain * 0.65,
        delay: d,
        attack: opts.attack ?? 0.02,
        detune: -5,
        filterFreq: opts.filterFreq ?? 2800,
      });
      this.playTone({
        freq: f,
        type: 'sine',
        duration: opts.duration,
        gain: perVoiceGain * 0.45,
        delay: d,
        attack: opts.attack ?? 0.02,
        detune: 5,
      });
    });
  }

  /** Rich dual-voice polyphonic synth lead (detuned main + soft octave sparkle) */
  private playPolyLead(
    freq: number,
    opts: {
      duration?: number;
      gain?: number;
      delay?: number;
      type?: OscillatorType;
    } = {}
  ): void {
    if (this.muted || freq <= 0) return;
    const duration = opts.duration ?? 0.18;
    const gain = opts.gain ?? 0.085;
    const delay = opts.delay ?? 0;
    const type = opts.type ?? 'triangle';

    this.playTone({
      freq,
      type,
      duration,
      gain: gain * 0.7,
      delay,
      detune: -6,
      filterFreq: 3400,
    });
    this.playTone({
      freq,
      type: 'sine',
      duration,
      gain: gain * 0.5,
      delay,
      detune: 6,
    });
    // Subtle bell overtone
    this.playTone({
      freq: freq * 2,
      type: 'sine',
      duration: duration * 0.65,
      gain: gain * 0.18,
      delay,
    });
  }

  /** Warm layered polyphonic bass (sub sine + filtered punchy saw) */
  private playPolyBass(freq: number, duration = 0.2, gain = 0.095, delay = 0): void {
    if (this.muted || freq <= 0) return;
    this.playTone({
      freq,
      type: 'sine',
      duration,
      gain: gain * 0.7,
      delay,
      attack: 0.008,
    });
    this.playTone({
      freq,
      type: 'sawtooth',
      duration: duration * 0.85,
      gain: gain * 0.35,
      delay,
      attack: 0.006,
      filterFreq: 620,
    });
  }

  private playNoiseBurst(duration: number, gain = 0.08, delay = 0, freq = 2000): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    const out = this.getOutputNode();
    if (!ctx || !out) return;
    const sampleRate = ctx.sampleRate;
    const frameCount = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = ctx.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (frameCount * 0.35));
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;

    const g = ctx.createGain();
    const now = ctx.currentTime + delay;
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    source.connect(filter);
    filter.connect(g);
    g.connect(out);
    source.start(now);
  }

  /** Punchy electronic kick drum */
  private playKick(gain = 0.16, delay = 0): void {
    this.playTone({
      freq: 150,
      endFreq: 40,
      type: 'sine',
      duration: 0.14,
      gain,
      delay,
      attack: 0.004,
    });
  }

  /** Crisp snare/clap */
  private playSnare(gain = 0.08, delay = 0): void {
    this.playNoiseBurst(0.095, gain, delay, 2400);
    this.playTone({
      freq: 220,
      endFreq: 115,
      type: 'triangle',
      duration: 0.075,
      gain: gain * 0.85,
      delay,
      attack: 0.004,
    });
  }

  /** Crisp hi-hat tick */
  private playHiHat(gain = 0.028, open = false, delay = 0): void {
    this.playNoiseBurst(open ? 0.09 : 0.028, gain, delay, 6500);
  }

  // ==========================================
  // POLYPHONIC SOUND EFFECTS (SFX)
  // ==========================================

  /** Cute bubbly polyphonic chord chime when joining lobby */
  playJoin(): void {
    this.playChord([N.C5, N.E5, N.G5], { duration: 0.28, gain: 0.18, strum: 0.045 });
    this.playPolyLead(N.C6, { duration: 0.26, gain: 0.12, delay: 0.14 });
  }

  /** Soft polyphonic UI pop when picking a character */
  playPop(): void {
    this.playChord([N.E5, N.B5], { duration: 0.11, gain: 0.13, strum: 0.015 });
  }

  /** Rising harmonized polyphonic chords for 3, 2, 1 countdown */
  playCountdownTick(step: 3 | 2 | 1): void {
    const chords: Record<3 | 2 | 1, number[]> = {
      3: [N.A3, N.C4, N.E4, N.A4],
      2: [N.F3, N.A3, N.C4, N.F4, N.A4],
      1: [N.G3, N.B3, N.D4, N.G4, N.B4],
    };
    this.playKick(0.14);
    this.playChord(chords[step], {
      type: 'triangle',
      duration: 0.38,
      gain: 0.24,
      filterFreq: 3200,
    });
  }

  /** Explosive polyphonic Cmaj9 fanfare burst for MULAI! */
  playCountdownGo(): void {
    this.playKick(0.18);
    this.playSnare(0.09, 0.02);
    this.playChord([N.C4, N.E4, N.G4, N.B4, N.D5, N.C6], {
      type: 'sawtooth',
      duration: 0.72,
      gain: 0.24,
      strum: 0.025,
      filterFreq: 3600,
    });
    this.playPolyLead(N.E6, { duration: 0.55, gain: 0.12, delay: 0.12 });
  }

  /** Crisp polyphonic chime when a new question opens */
  playQuestionStart(): void {
    this.playChord([N.C5, N.G5], { duration: 0.16, gain: 0.14, delay: 0 });
    this.playChord([N.E5, N.B5, N.C6], { duration: 0.28, gain: 0.16, delay: 0.09 });
  }

  /** Urgent timer tick in final 5 seconds */
  playTimerTick(urgent = false): void {
    if (urgent) {
      this.playChord([N.G5, N.D6], { duration: 0.08, gain: 0.14 });
    } else {
      this.playTone({ freq: N.G5, type: 'sine', duration: 0.07, gain: 0.09 });
    }
  }

  /** Lush fifth dyad when locking in an answer */
  playAnswerLock(): void {
    this.playChord([N.G4, N.D5], { duration: 0.12, gain: 0.15, delay: 0 });
    this.playChord([N.C5, N.G5], { duration: 0.18, gain: 0.17, delay: 0.065 });
  }

  /** Joyful polyphonic major-9th victory cascade for CORRECT answer */
  playRevealCorrect(): void {
    this.playChord([N.C4, N.E4, N.G4], { duration: 0.22, gain: 0.18, delay: 0 });
    this.playChord([N.F4, N.A4, N.C5], { duration: 0.22, gain: 0.19, delay: 0.1 });
    this.playChord([N.G4, N.B4, N.D5], { duration: 0.24, gain: 0.2, delay: 0.2 });
    this.playChord([N.C5, N.E5, N.G5, N.D6], {
      duration: 0.55,
      gain: 0.22,
      delay: 0.3,
      strum: 0.02,
    });
  }

  /** Expressive descending minor-7th chord for WRONG answer */
  playRevealWrong(): void {
    this.playChord([N.F3, N.Ab3, N.C4, N.Eb4], {
      type: 'sawtooth',
      duration: 0.28,
      gain: 0.14,
      delay: 0,
      filterFreq: 1400,
    });
    this.playChord([N.D3, N.F3, N.Ab3, N.C4], {
      type: 'sawtooth',
      duration: 0.42,
      gain: 0.14,
      delay: 0.24,
      filterFreq: 1100,
    });
  }

  /** Dramatic polyphonic game-show brass hit on Host/Display reveal */
  playRevealHost(): void {
    this.playKick(0.15);
    this.playChord([N.G3, N.B3, N.D4, N.F4, N.A4], {
      type: 'sawtooth',
      duration: 0.2,
      gain: 0.18,
      delay: 0,
      filterFreq: 2600,
    });
    this.playChord([N.C4, N.E4, N.G4, N.B4, N.D5, N.G5], {
      type: 'sawtooth',
      duration: 0.62,
      gain: 0.24,
      delay: 0.16,
      strum: 0.02,
      filterFreq: 3400,
    });
  }

  /** Sparkling polyphonic harp/synth cascade for Leaderboard */
  playLeaderboard(): void {
    const chord = [N.C4, N.E4, N.G4, N.B4, N.D5, N.G5, N.C6];
    this.playChord(chord, { duration: 0.55, gain: 0.22, strum: 0.045 });
  }

  /** Grand polyphonic orchestra/brass podium fanfare + timpani + fireworks! */
  playPodiumFanfare(): void {
    // 1. Timpani + snare drumroll build-up
    for (let i = 0; i < 10; i++) {
      this.playNoiseBurst(0.05, 0.05 + i * 0.006, i * 0.055, 2400);
      if (i % 2 === 0) {
        this.playKick(0.12 + i * 0.008, i * 0.055);
      }
    }
    // 2. Shimmering harp glissando
    const gliss = [N.C5, N.D5, N.E5, N.G5, N.A5, N.C6, N.D6, N.E6];
    gliss.forEach((f, idx) => {
      this.playPolyLead(f, { duration: 0.24, gain: 0.09, delay: 0.52 + idx * 0.04 });
    });
    // 3. Full Polyphonic Brass Champion Fanfare Progression
    const hits: Array<{ chord: number[]; d: number; t: number; bass: number }> = [
      { chord: [N.C4, N.E4, N.G4, N.C5], d: 0.18, t: 0.9, bass: N.C3 },
      { chord: [N.C4, N.E4, N.G4, N.E5], d: 0.18, t: 1.08, bass: N.C3 },
      { chord: [N.G4, N.B4, N.D5, N.G5], d: 0.2, t: 1.26, bass: N.G2 },
      { chord: [N.F4, N.A4, N.C5, N.C6], d: 0.34, t: 1.46, bass: N.F3 },
      { chord: [N.G4, N.B4, N.D5, N.A5], d: 0.18, t: 1.8, bass: N.G3 },
      { chord: [N.G4, N.B4, N.D5, N.B5], d: 0.18, t: 1.98, bass: N.G3 },
      { chord: [N.C4, N.E4, N.G4, N.C5, N.E5, N.C6], d: 1.05, t: 2.16, bass: N.C3 },
    ];
    hits.forEach((h) => {
      this.playPolyBass(h.bass, h.d, 0.12, h.t);
      this.playChord(h.chord, {
        type: 'sawtooth',
        duration: h.d,
        gain: 0.22,
        delay: h.t,
        filterFreq: 3200,
      });
    });
    // 4. Celebratory firework pops
    this.playKick(0.18, 2.16);
    this.playNoiseBurst(0.26, 0.1, 2.16, 1800);
    this.playNoiseBurst(0.22, 0.085, 2.52, 2600);
    this.playNoiseBurst(0.2, 0.08, 2.86, 3200);
  }

  // ==========================================
  // POLYPHONIC BACKGROUND MUSIC (BGM) LOOPS
  // ==========================================

  setQuestionBgm(questionIndex: number): void {
    const idx = Math.abs(questionIndex) % 4;
    const track = `question_${idx}` as BgmTrack;
    this.setBgm(track);
  }

  /** Play grand polyphonic podium fanfare then seamlessly loop energetic polyphonic victory anthem */
  startPodiumCelebration(): void {
    this.clearPendingBgmTimeout();
    this.stopBgmTimerOnly();
    this.currentBgm = 'podium';
    this.playPodiumFanfare();
    if (!this.muted) {
      this.pendingBgmTimeout = window.setTimeout(() => {
        this.pendingBgmTimeout = null;
        if (!this.muted && this.currentBgm === 'podium') {
          this.startBgmLoop('podium');
        }
      }, 2700);
    }
  }

  setBgm(track: BgmTrack): void {
    this.clearPendingBgmTimeout();
    if (this.currentBgm === track && (track === 'none' || this.bgmInterval !== null)) {
      return;
    }
    this.currentBgm = track;
    this.stopBgmTimerOnly();
    if (track !== 'none' && !this.muted) {
      this.startBgmLoop(track);
    }
  }

  private clearPendingBgmTimeout(): void {
    if (this.pendingBgmTimeout !== null) {
      window.clearTimeout(this.pendingBgmTimeout);
      this.pendingBgmTimeout = null;
    }
  }

  private stopBgmTimerOnly(): void {
    if (this.bgmInterval !== null) {
      window.clearInterval(this.bgmInterval);
      this.bgmInterval = null;
    }
  }

  private startBgmLoop(track: BgmTrack): void {
    this.stopBgmTimerOnly();
    this.bgmStep = 0;

    if (track === 'lobby') {
      // Warm Polyphonic Rhodes Chords + Marimba Melody + Walking Bass
      const chords: number[][] = [
        [N.C4, N.E4, N.G4, N.B4], // Cmaj7
        [N.A3, N.C4, N.E4, N.G4], // Am7
        [N.F3, N.A3, N.C4, N.E4], // Fmaj7
        [N.G3, N.B3, N.D4, N.F4], // G7
      ];
      const melody = [
        N.E5, 0, N.G5, N.E5, N.C5, 0, N.E5, N.G5,
        N.A5, 0, N.G5, N.E5, N.D5, 0, N.E5, N.G5,
      ];
      const bass = [
        N.C3, 0, N.G3, 0, N.A2, 0, N.E3, 0,
        N.F3, 0, N.C3, 0, N.G2, 0, N.D3, 0,
      ];
      this.bgmInterval = window.setInterval(() => {
        if (this.muted) return;
        const i = this.bgmStep % 16;
        if (i % 4 === 0) {
          this.playChord(chords[Math.floor(i / 4)], {
            type: 'triangle',
            duration: 0.85,
            gain: 0.085,
            filterFreq: 2000,
          });
        }
        if (bass[i] > 0) this.playPolyBass(bass[i], 0.24, 0.07);
        if (melody[i] > 0) this.playPolyLead(melody[i], { duration: 0.2, gain: 0.065 });
        if (i % 2 === 1) this.playHiHat(0.018);
        this.bgmStep += 1;
      }, 240);
    } else if (track === 'question_0') {
      // Track 1: Polyphonic Synthwave Arena (Dm7 -> Bbmaj7 -> Fmaj7 -> C)
      const chords: number[][] = [
        [N.D4, N.F4, N.A4, N.C5],
        [N.Bb3, N.D4, N.F4, N.A4],
        [N.F3, N.A3, N.C4, N.E4],
        [N.C4, N.E4, N.G4, N.C5],
      ];
      const bass = [
        N.D3, N.D3, N.A3, N.D3,
        N.Bb2, N.Bb2, N.F3, N.Bb2,
        N.F3, N.F3, N.C3, N.F3,
        N.C3, N.C3, N.G3, N.E3,
      ];
      const lead = [
        N.A5, 0, N.F5, N.G5,
        N.A5, 0, N.D5, N.F5,
        N.C6, 0, N.A5, N.G5,
        N.G5, N.E5, N.G5, N.A5,
      ];
      this.bgmInterval = window.setInterval(() => {
        if (this.muted) return;
        const i = this.bgmStep % 16;
        if (i % 2 === 0) this.playKick(0.12);
        if (i % 4 === 2) this.playSnare(0.06);
        this.playHiHat(0.022, i % 4 === 3);
        if (i % 4 === 0 || i % 4 === 3) {
          this.playChord(chords[Math.floor(i / 4)], {
            type: 'sawtooth',
            duration: i % 4 === 0 ? 0.36 : 0.16,
            gain: 0.08,
            filterFreq: 2200,
          });
        }
        this.playPolyBass(bass[i], 0.16, 0.085);
        if (lead[i] > 0) this.playPolyLead(lead[i], { duration: 0.15, gain: 0.065 });
        this.bgmStep += 1;
      }, 190);
    } else if (track === 'question_1') {
      // Track 2: Polyphonic Funky Electro Pop (Cm7 -> Abmaj7 -> Ebmaj7 -> Bb)
      const chords: number[][] = [
        [N.C4, N.Eb4, N.G4, N.Bb4],
        [N.Ab3, N.C4, N.Eb4, N.G4],
        [N.Eb4, N.G4, N.Bb4, N.D5],
        [N.Bb3, N.D4, N.F4, N.Bb4],
      ];
      const bass = [
        N.C3, 0, N.G3, N.C3,
        N.Ab3, 0, N.Eb3, N.Ab3,
        N.Eb3, 0, N.Bb3, N.Eb3,
        N.Bb2, 0, N.F3, N.G3,
      ];
      const lead = [
        N.G5, N.Eb5, 0, N.C5,
        N.Eb5, 0, N.G5, N.Ab5,
        N.Bb5, 0, N.G5, N.Eb5,
        N.F5, N.G5, N.Bb5, 0,
      ];
      this.bgmInterval = window.setInterval(() => {
        if (this.muted) return;
        const i = this.bgmStep % 16;
        if (i % 2 === 0) this.playKick(0.12);
        if (i % 4 === 2) this.playSnare(0.065);
        this.playHiHat(0.024, i % 4 === 2);
        if (i % 4 === 0 || i % 4 === 2) {
          this.playChord(chords[Math.floor(i / 4)], {
            type: 'triangle',
            duration: 0.24,
            gain: 0.09,
            filterFreq: 2600,
          });
        }
        if (bass[i] > 0) this.playPolyBass(bass[i], 0.16, 0.09);
        if (lead[i] > 0) this.playPolyLead(lead[i], { duration: 0.14, gain: 0.07 });
        this.bgmStep += 1;
      }, 185);
    } else if (track === 'question_2') {
      // Track 3: Polyphonic Tropical Marimba Carnival (Fmaj7 -> G6 -> Em7 -> Am7)
      const chords: number[][] = [
        [N.F4, N.A4, N.C5, N.E5],
        [N.G4, N.B4, N.D5, N.E5],
        [N.E4, N.G4, N.B4, N.D5],
        [N.A4, N.C5, N.E5, N.G5],
      ];
      const bass = [
        N.F3, 0, N.C3, N.F3,
        N.G3, 0, N.D3, N.G3,
        N.E3, 0, N.B2, N.E3,
        N.A2, 0, N.E3, N.G3,
      ];
      const lead = [
        N.A5, N.C6, 0, N.A5,
        N.B5, N.D6, 0, N.B5,
        N.G5, N.B5, 0, N.G5,
        N.A5, N.E5, N.G5, N.A5,
      ];
      this.bgmInterval = window.setInterval(() => {
        if (this.muted) return;
        const i = this.bgmStep % 16;
        if (i % 2 === 0) this.playKick(0.11);
        if (i % 4 === 2) this.playSnare(0.05);
        this.playHiHat(0.02);
        if (i % 4 === 0 || i % 4 === 2) {
          this.playChord(chords[Math.floor(i / 4)], {
            type: 'sine',
            duration: 0.22,
            gain: 0.095,
            strum: 0.015,
          });
        }
        if (bass[i] > 0) this.playPolyBass(bass[i], 0.17, 0.08);
        if (lead[i] > 0) this.playPolyLead(lead[i], { duration: 0.14, gain: 0.07 });
        this.bgmStep += 1;
      }, 185);
    } else if (track === 'question_3') {
      // Track 4: Polyphonic Epic Stadium Beat (Em -> C -> G -> B7)
      const chords: number[][] = [
        [N.E4, N.G4, N.B4, N.E5],
        [N.C4, N.E4, N.G4, N.C5],
        [N.G4, N.B4, N.D5, N.G5],
        [N.B3, N.Fs4, N.A4, N.B4],
      ];
      const bass = [
        N.E3, N.E3, N.B2, N.E3,
        N.C3, N.C3, N.G3, N.C3,
        N.G2, N.G2, N.D3, N.G2,
        N.B2, N.B2, N.Fs4 / 2, N.B2,
      ];
      const arp = [
        N.E5, N.G5, N.B5, N.G5,
        N.E5, N.G5, N.C6, N.G5,
        N.D5, N.G5, N.B5, N.G5,
        N.Fs5, N.A5, N.B5, N.A5,
      ];
      this.bgmInterval = window.setInterval(() => {
        if (this.muted) return;
        const i = this.bgmStep % 16;
        if (i % 2 === 0) this.playKick(0.13);
        if (i % 4 === 2) this.playSnare(0.065);
        this.playHiHat(0.025, i % 4 === 3);
        if (i % 4 === 0) {
          this.playChord(chords[Math.floor(i / 4)], {
            type: 'sawtooth',
            duration: 0.55,
            gain: 0.095,
            filterFreq: 2100,
          });
        }
        this.playPolyBass(bass[i], 0.16, 0.09);
        this.playPolyLead(arp[i], { duration: 0.12, gain: 0.06 });
        this.bgmStep += 1;
      }, 185);
    } else if (track === 'podium') {
      // SUPER ENERGETIC POLYPHONIC CHAMPIONS VICTORY ANTHEM (Continuous Loop!)
      // Progression: C -> G -> Am7 -> Fmaj7 -> C -> G -> F -> G
      const chords: number[][] = [
        [N.C4, N.E4, N.G4, N.C5],   // C
        [N.G3, N.B3, N.D4, N.G4],   // G
        [N.A3, N.C4, N.E4, N.G4],   // Am7
        [N.F3, N.A3, N.C4, N.E4],   // Fmaj7
      ];
      const melody = [
        N.C5, N.E5, N.G5, N.C6,
        N.B5, N.G5, N.D5, N.G5,
        N.A5, N.C6, N.E6, N.C6,
        N.A5, N.G5, N.A5, N.B5,
      ];
      const counterBell = [
        N.E6, 0, N.C6, 0,
        N.D6, 0, N.B5, 0,
        N.C6, 0, N.A5, 0,
        N.C6, N.D6, N.E6, 0,
      ];
      const bass = [
        N.C3, N.C3, N.G3, N.C3,
        N.G2, N.G2, N.D3, N.G2,
        N.A2, N.A2, N.E3, N.A2,
        N.F3, N.F3, N.G3, N.G3,
      ];
      this.bgmInterval = window.setInterval(() => {
        if (this.muted) return;
        const i = this.bgmStep % 16;
        const barIdx = Math.floor(i / 4);

        // Full energetic parade rhythm section
        if (i % 2 === 0) this.playKick(0.15);
        if (i % 4 === 2) this.playSnare(0.08);
        this.playHiHat(0.026, i % 4 === 3);

        // Lush polyphonic brass/synth chord stabs on beats 1 & 3
        if (i % 4 === 0 || i % 4 === 2) {
          this.playChord(chords[barIdx], {
            type: 'sawtooth',
            duration: i % 4 === 0 ? 0.36 : 0.22,
            gain: 0.115,
            filterFreq: 3000,
          });
        }

        // Pumping polyphonic bassline
        this.playPolyBass(bass[i], 0.16, 0.1);

        // Soaring celebratory lead melody
        if (melody[i] > 0) {
          this.playPolyLead(melody[i], { duration: 0.18, gain: 0.085, type: 'triangle' });
        }

        // Sparkling high glockenspiel counter-melody
        if (counterBell[i] > 0) {
          this.playTone({ freq: counterBell[i], type: 'sine', duration: 0.16, gain: 0.032 });
        }

        // Festive firework pop at the climax of every loop!
        if (i === 14) {
          this.playNoiseBurst(0.16, 0.06, 0.02, 2600);
        }

        this.bgmStep += 1;
      }, 175);
    }
  }
}

export const soundEngine = new QuizSoundEngine();

export function useSoundMute(): [boolean, () => void] {
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());

  useEffect(() => {
    return soundEngine.subscribeMute(setMuted);
  }, []);

  const toggle = () => {
    soundEngine.toggleMute();
  };

  return [muted, toggle];
}
