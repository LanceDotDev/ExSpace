export class FlightAudioEngine {
  private ctx: AudioContext | null = null;
  private driveOsc: OscillatorNode | null = null;
  private driveGain: GainNode | null = null;
  private rcsGain: GainNode | null = null;
  private muted = false;
  private initialized = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.muted && this.ctx) {
      this.silenceContinuous();
    }
  }

  public unlock(): void {
    if (this.initialized || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Low fusion reactor / main drive rumble oscillator
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 54;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 160;

      const dGain = ctx.createGain();
      dGain.gain.value = 0;

      osc.connect(filter);
      filter.connect(dGain);
      dGain.connect(ctx.destination);
      osc.start();

      // Filtered white-noise burst node for RCS cold-gas jets
      const bufSize = ctx.sampleRate * 1.5;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const bandPass = ctx.createBiquadFilter();
      bandPass.type = 'bandpass';
      bandPass.frequency.value = 1650;
      bandPass.Q.value = 1.25;

      const rGain = ctx.createGain();
      rGain.gain.value = 0;

      noiseSrc.connect(bandPass);
      bandPass.connect(rGain);
      rGain.connect(ctx.destination);
      noiseSrc.start();

      this.driveOsc = osc;
      this.driveGain = dGain;
      this.rcsGain = rGain;
      this.initialized = true;
    } catch {
      // AudioContext blocked or unavailable in headless mode
    }
  }

  public updateThrust(mainIntensity: number, rcsIntensity: number, active: boolean): void {
    if (!this.ctx || !this.driveGain || !this.rcsGain || !this.driveOsc) return;
    if (this.ctx.state === 'suspended' && active && !this.muted) {
      void this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    if (this.muted || !active) {
      this.driveGain.gain.setTargetAtTime(0, now, 0.08);
      this.rcsGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }

    const targetDrive = Math.min(0.14, mainIntensity * 0.095);
    const targetFreq = 48 + mainIntensity * 34;
    this.driveGain.gain.setTargetAtTime(targetDrive, now, 0.06);
    this.driveOsc.frequency.setTargetAtTime(targetFreq, now, 0.08);

    const targetRcs = Math.min(0.08, rcsIntensity * 0.065);
    this.rcsGain.gain.setTargetAtTime(targetRcs, now, 0.015);
  }

  public silenceContinuous(): void {
    if (!this.ctx || !this.driveGain || !this.rcsGain) return;
    const now = this.ctx.currentTime;
    this.driveGain.gain.setTargetAtTime(0, now, 0.03);
    this.rcsGain.gain.setTargetAtTime(0, now, 0.03);
  }

  /**
   * Triggers a single-oscillator frequency sweep with an exponential gain decay.
   */
  private playToneSweep(
    waveform: OscillatorType,
    startFreqHz: number,
    endFreqHz: number,
    rampSec: number,
    peakGain: number,
    fadeSec: number,
    stopSec: number
  ): void {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = waveform;
      osc.frequency.setValueAtTime(startFreqHz, now);
      osc.frequency.exponentialRampToValueAtTime(endFreqHz, now + rampSec);
      gain.gain.setValueAtTime(peakGain, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + fadeSec);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + stopSec);
    } catch {
      // Ignore audio errors when context is interrupted or restricted
    }
  }

  /**
   * Plays a stepped sequence of frequencies through a single oscillator with exponential decay.
   */
  private playToneSequence(
    waveform: OscillatorType,
    notes: Array<{ freqHz: number; offsetSec: number }>,
    peakGain: number,
    fadeSec: number,
    stopSec: number
  ): void {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = waveform;
      for (let i = 0; i < notes.length; i++) {
        osc.frequency.setValueAtTime(notes[i].freqHz, now + notes[i].offsetSec);
      }
      gain.gain.setValueAtTime(peakGain, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + fadeSec);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + stopSec);
    } catch {
      // Ignore audio errors when context is interrupted or restricted
    }
  }

  /** Plays UI/navigation feedback chimes for toggles, gate passes, and course completion. */
  public playChime(type: 'gate' | 'toggle' | 'complete'): void {
    if (type === 'toggle') {
      this.playToneSweep('triangle', 640, 880, 0.06, 0.05, 0.08, 0.09);
    } else if (type === 'gate') {
      this.playToneSequence(
        'triangle',
        [
          { freqHz: 523.25, offsetSec: 0 },
          { freqHz: 783.99, offsetSec: 0.07 },
        ],
        0.08,
        0.24,
        0.25
      );
    } else {
      this.playToneSequence(
        'triangle',
        [
          { freqHz: 523.25, offsetSec: 0 },
          { freqHz: 659.25, offsetSec: 0.09 },
          { freqHz: 1046.5, offsetSec: 0.18 },
        ],
        0.09,
        0.42,
        0.43
      );
    }
  }

  /** Plays a punchy kinetic discharge thump with slight randomized pitch variance. */
  public playTurretShot(): void {
    const pitchJitter = 0.94 + Math.random() * 0.12;
    this.playToneSweep('square', 195 * pitchJitter, 58, 0.075, 0.075, 0.085, 0.09);
  }

  /** Plays an impact ping or heavier destruction boom for target hits. */
  public playTargetHit(destroyed: boolean): void {
    if (destroyed) {
      this.playToneSweep('sawtooth', 140, 36, 0.28, 0.13, 0.3, 0.31);
    } else {
      this.playToneSweep('triangle', 920, 420, 0.06, 0.06, 0.07, 0.08);
    }
  }

  /** Plays a rising harmonic arpeggio when recovering a fuel/salvage pod. */
  public playCollectiblePickup(): void {
    this.playToneSequence(
      'sine',
      [
        { freqHz: 587.33, offsetSec: 0 },
        { freqHz: 880, offsetSec: 0.06 },
        { freqHz: 1174.66, offsetSec: 0.12 },
      ],
      0.08,
      0.28,
      0.29
    );
  }

  /** Plays the crisp pneumatic hiss/sweep when injecting anti-G "Juice". */
  public playJuiceInject(): void {
    this.playToneSweep('sine', 440, 1120, 0.14, 0.065, 0.18, 0.19);
  }

  /** Plays a falling blackout tone on G-LOC onset or rising chime on pilot revival. */
  public playGlocAlert(blackedOut: boolean): void {
    if (blackedOut) {
      this.playToneSweep('triangle', 340, 110, 0.45, 0.12, 0.48, 0.5);
    } else {
      this.playToneSweep('triangle', 520, 760, 0.18, 0.07, 0.2, 0.21);
    }
  }

  /**
   * Simulates an Expanse / CIWS Phalanx 40mm rotary cannon pulse ("BRRRT"):
   * low harmonic sawtooth thump paired with crisp high-pass mechanical transient click.
   */
  public playPdcRotaryBurst(shotsCount = 1): void {
    if (this.muted || !this.ctx) return;
    const jitter = 0.92 + Math.random() * 0.16;
    const peak = Math.min(0.11, 0.055 + shotsCount * 0.015);
    this.playToneSweep('sawtooth', 128 * jitter, 62 * jitter, 0.036, peak, 0.042, 0.046);
    this.playToneSweep('square', 860 * jitter, 240 * jitter, 0.02, peak * 0.4, 0.026, 0.03);
  }

  /** Plays a pressurized submarine tube eject + fusion torch ignition sweep for smart torpedoes. */
  public playTorpedoLaunch(): void {
    this.playToneSweep('sawtooth', 95, 290, 0.14, 0.09, 0.34, 0.36);
    this.playToneSweep('triangle', 420, 115, 0.28, 0.08, 0.3, 0.32);
  }

  /**
   * Plays staged tactical warning tones matching Red Alert escalation:
   *  - 'lock': double high-tech radar lock chirp
   *  - 'missile': urgent alternating two-tone klaxon pulse
   *  - 'critical': rapid high-urgency proximity alarm
   */
  public playRedAlert(stage: 'lock' | 'missile' | 'critical'): void {
    if (stage === 'lock') {
      this.playToneSequence(
        'triangle',
        [
          { freqHz: 1120, offsetSec: 0 },
          { freqHz: 1420, offsetSec: 0.075 },
        ],
        0.055,
        0.18,
        0.2
      );
    } else if (stage === 'missile') {
      this.playToneSequence(
        'sawtooth',
        [
          { freqHz: 680, offsetSec: 0 },
          { freqHz: 940, offsetSec: 0.11 },
        ],
        0.07,
        0.26,
        0.28
      );
    } else {
      this.playToneSequence(
        'square',
        [
          { freqHz: 1040, offsetSec: 0 },
          { freqHz: 620, offsetSec: 0.065 },
          { freqHz: 1040, offsetSec: 0.13 },
        ],
        0.08,
        0.22,
        0.24
      );
    }
  }

  /** Plays a heavy metallic hull crunch scaled by collision impact intensity. */
  public playHullCollision(intensity01 = 0.7): void {
    const gain = Math.min(0.2, 0.08 + intensity01 * 0.11);
    this.playToneSweep('sawtooth', 125, 28, 0.28, gain, 0.34, 0.36);
    this.playToneSweep('square', 310, 62, 0.11, gain * 0.65, 0.16, 0.18);
  }

  public dispose(): void {
    this.silenceContinuous();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
