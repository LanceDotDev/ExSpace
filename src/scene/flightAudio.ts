export class FlightAudioEngine {
  private ctx: AudioContext | null = null;
  // Main Epstein Drive acoustic stack
  private subRumbleOsc: OscillatorNode | null = null;
  private driveOscA: OscillatorNode | null = null;
  private driveOscB: OscillatorNode | null = null;
  private driveFilter: BiquadFilterNode | null = null;
  private driveToneGain: GainNode | null = null;
  private driveRoarFilter: BiquadFilterNode | null = null;
  private driveRoarGain: GainNode | null = null;
  private magWhineOsc: OscillatorNode | null = null;
  private magWhineGain: GainNode | null = null;
  // Expanse "teakettle" superheated steam / cold-gas RCS stack
  private rcsSteamFilter: BiquadFilterNode | null = null;
  private rcsSteamGain: GainNode | null = null;
  private rcsBodyGain: GainNode | null = null;
  // Shared white noise buffer for transient puffs / valve pops / torpedo ignition roar
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private initialized = false;
  private pendingTimers: number[] = [];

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
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Build shared 2-second broadband white noise buffer for steam/roar/valve transients
      const bufSize = ctx.sampleRate * 2;
      const whiteBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const whiteData = whiteBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        whiteData[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = whiteBuf;

      // Build low-weighted brown/red noise buffer for deep fusion exhaust roar
      const brownBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const brownData = brownBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufSize; i++) {
        const w = Math.random() * 2 - 1;
        brownData[i] = (lastOut + 0.035 * w) / 1.035;
        lastOut = brownData[i];
        brownData[i] *= 3.2;
      }

      // --- 1. MAIN EPSTEIN FUSION DRIVE ACOUSTIC STACK ---
      // Sub-bass reactor hull rumble + detuned harmonic plasma pair
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.value = 38;

      const oscA = ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscA.frequency.value = 54;

      const oscB = ctx.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.value = 81.4; // subtle fifth-ish magnetic pinch shimmer

      const driveLP = ctx.createBiquadFilter();
      driveLP.type = 'lowpass';
      driveLP.frequency.value = 135;
      driveLP.Q.value = 1.6;

      const dToneGain = ctx.createGain();
      dToneGain.gain.value = 0;

      subOsc.connect(dToneGain);
      oscA.connect(driveLP);
      oscB.connect(driveLP);
      driveLP.connect(dToneGain);
      dToneGain.connect(ctx.destination);
      subOsc.start();
      oscA.start();
      oscB.start();

      // Turbulent fusion plasma exhaust roar (deep brown noise through sweeping resonant filter)
      const roarSrc = ctx.createBufferSource();
      roarSrc.buffer = brownBuf;
      roarSrc.loop = true;

      const roarBP = ctx.createBiquadFilter();
      roarBP.type = 'lowpass';
      roarBP.frequency.value = 240;
      roarBP.Q.value = 0.85;

      const dRoarGain = ctx.createGain();
      dRoarGain.gain.value = 0;

      roarSrc.connect(roarBP);
      roarBP.connect(dRoarGain);
      dRoarGain.connect(ctx.destination);
      roarSrc.start();

      // Subtle high-tech magnetic containment coil whine (ramps with throttle & overburn)
      const whineOsc = ctx.createOscillator();
      whineOsc.type = 'sine';
      whineOsc.frequency.value = 210;

      const whineGain = ctx.createGain();
      whineGain.gain.value = 0;

      whineOsc.connect(whineGain);
      whineGain.connect(ctx.destination);
      whineOsc.start();

      // --- 2. EXPANSE "TEAKETTLE" RCS SUPERHEATED STEAM / COLD-GAS STACK ---
      const steamSrc = ctx.createBufferSource();
      steamSrc.buffer = whiteBuf;
      steamSrc.loop = true;

      const steamBP = ctx.createBiquadFilter();
      steamBP.type = 'bandpass';
      steamBP.frequency.value = 2450;
      steamBP.Q.value = 0.95;

      const steamGain = ctx.createGain();
      steamGain.gain.value = 0;

      steamSrc.connect(steamBP);
      steamBP.connect(steamGain);
      steamGain.connect(ctx.destination);
      steamSrc.start();

      // Supersonic nozzle cavitation body (low-mid rush paired with high steam hiss)
      const rcsBodySrc = ctx.createBufferSource();
      rcsBodySrc.buffer = whiteBuf;
      rcsBodySrc.loop = true;

      const bodyBP = ctx.createBiquadFilter();
      bodyBP.type = 'bandpass';
      bodyBP.frequency.value = 540;
      bodyBP.Q.value = 1.4;

      const bodyGain = ctx.createGain();
      bodyGain.gain.value = 0;

      rcsBodySrc.connect(bodyBP);
      bodyBP.connect(bodyGain);
      bodyGain.connect(ctx.destination);
      rcsBodySrc.start();

      this.subRumbleOsc = subOsc;
      this.driveOscA = oscA;
      this.driveOscB = oscB;
      this.driveFilter = driveLP;
      this.driveToneGain = dToneGain;
      this.driveRoarFilter = roarBP;
      this.driveRoarGain = dRoarGain;
      this.magWhineOsc = whineOsc;
      this.magWhineGain = whineGain;
      this.rcsSteamFilter = steamBP;
      this.rcsSteamGain = steamGain;
      this.rcsBodyGain = bodyGain;
      this.initialized = true;
    } catch {
      // AudioContext blocked or unavailable in headless mode
    }
  }

  public updateThrust(mainIntensity: number, rcsIntensity: number, active: boolean): void {
    if (
      !this.ctx ||
      !this.driveToneGain ||
      !this.driveRoarGain ||
      !this.driveFilter ||
      !this.driveRoarFilter ||
      !this.subRumbleOsc ||
      !this.driveOscA ||
      !this.driveOscB ||
      !this.magWhineOsc ||
      !this.magWhineGain ||
      !this.rcsSteamGain ||
      !this.rcsSteamFilter ||
      !this.rcsBodyGain
    ) {
      return;
    }
    if (this.ctx.state === 'suspended' && active && !this.muted) {
      void this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    if (this.muted || !active) {
      this.silenceContinuous();
      return;
    }

    const m = Math.max(0, Math.min(1.6, mainIntensity));
    const overburnFrac = Math.max(0, Math.min(1, (m - 1.0) / 0.5));

    // Sub-bass + magnetic fusion plasma growl
    const targetTone = m > 0.02 ? Math.min(0.11, m * 0.068) : 0;
    const baseHz = 40 + m * 24 + overburnFrac * 18;
    this.driveToneGain.gain.setTargetAtTime(targetTone, now, 0.07);
    this.subRumbleOsc.frequency.setTargetAtTime(34 + m * 14 + overburnFrac * 10, now, 0.08);
    this.driveOscA.frequency.setTargetAtTime(baseHz, now, 0.07);
    this.driveOscB.frequency.setTargetAtTime(baseHz * 1.503, now, 0.07);
    this.driveFilter.frequency.setTargetAtTime(125 + m * 190 + overburnFrac * 240, now, 0.06);

    // Broadband turbulent Epstein exhaust roar
    const targetRoar = m > 0.02 ? Math.min(0.19, 0.02 + Math.pow(m, 1.2) * 0.11 + overburnFrac * 0.05) : 0;
    this.driveRoarGain.gain.setTargetAtTime(targetRoar, now, 0.06);
    this.driveRoarFilter.frequency.setTargetAtTime(220 + m * 360 + overburnFrac * 520, now, 0.06);

    // Faint magnetic pinch coil whine scaling cleanly into high-G overburn
    const targetWhine = m > 0.15 ? Math.min(0.026, (m - 0.12) * 0.012 + overburnFrac * 0.012) : 0;
    this.magWhineGain.gain.setTargetAtTime(targetWhine, now, 0.09);
    this.magWhineOsc.frequency.setTargetAtTime(195 + m * 165 + overburnFrac * 190, now, 0.08);

    // Dual-layer Expanse superheated steam RCS hiss + low-mid nozzle rush
    const r = Math.max(0, Math.min(1.5, rcsIntensity));
    const targetSteam = r > 0.04 ? Math.min(0.085, 0.012 + r * 0.058) : 0;
    const targetBody = r > 0.04 ? Math.min(0.065, 0.008 + r * 0.046) : 0;
    this.rcsSteamGain.gain.setTargetAtTime(targetSteam, now, 0.014);
    this.rcsSteamFilter.frequency.setTargetAtTime(1850 + r * 1450, now, 0.02);
    this.rcsBodyGain.gain.setTargetAtTime(targetBody, now, 0.018);
  }

  public silenceContinuous(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.driveToneGain?.gain.setTargetAtTime(0, now, 0.04);
    this.driveRoarGain?.gain.setTargetAtTime(0, now, 0.04);
    this.magWhineGain?.gain.setTargetAtTime(0, now, 0.04);
    this.rcsSteamGain?.gain.setTargetAtTime(0, now, 0.025);
    this.rcsBodyGain?.gain.setTargetAtTime(0, now, 0.025);
  }

  private playFilteredNoiseBurst(
    filterType: BiquadFilterType,
    startFreqHz: number,
    endFreqHz: number,
    q: number,
    peakGain: number,
    attackSec: number,
    durationSec: number
  ): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.setValueAtTime(q, now);
      filter.frequency.setValueAtTime(startFreqHz, now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreqHz), now + durationSec);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + attackSec);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      const offset = Math.random() * 0.9;
      src.start(now, offset, durationSec + 0.02);
    } catch {
      // Ignore interrupted audio context errors
    }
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
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreqHz), now + rampSec);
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

  /** Plays a sharp filtered tactical beep at an exact scheduled offset (for telemetry bursts). */
  private playCrispTelemetryBeep(
    waveform: OscillatorType,
    freqHz: number,
    offsetSec: number,
    durationSec: number,
    peakGain: number
  ): void {
    if (this.muted || !this.ctx) return;
    try {
      const t0 = this.ctx.currentTime + offsetSec;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = waveform;
      osc.frequency.setValueAtTime(freqHz, t0);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freqHz * 1.15, t0);
      filter.Q.setValueAtTime(2.2, t0);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peakGain, t0 + 0.006);
      gain.gain.setValueAtTime(peakGain * 0.9, t0 + Math.max(0.01, durationSec - 0.018));
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + durationSec);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + durationSec + 0.015);
    } catch {
      // Ignore interrupted audio context
    }
  }

  /** Deep magnetic-bottle fusion ignition "THOOM" when main Epstein drive lights up from idle. */
  public playDriveIgnition(overburn = false): void {
    if (this.muted || !this.ctx) return;
    const peak = overburn ? 0.16 : 0.1;
    this.playToneSweep('sine', overburn ? 128 : 96, 36, 0.24, peak, 0.28, 0.3);
    this.playFilteredNoiseBurst(
      'lowpass',
      overburn ? 920 : 540,
      140,
      1.1,
      peak * 0.72,
      0.015,
      0.26
    );
  }

  /** Crisp Expanse solenoid valve "clack + teakettle chuff" on RCS thruster burst onset. */
  public playRcsValvePulse(intensity = 0.8): void {
    if (this.muted || !this.ctx) return;
    const g = Math.min(0.085, 0.03 + intensity * 0.048);
    // Mechanical solenoid valve transient click
    this.playFilteredNoiseBurst('bandpass', 2900, 1450, 1.8, g, 0.004, 0.065);
    // Subtle hull-coupled low pneumatic thump
    this.playToneSweep('triangle', 155, 68, 0.038, g * 0.45, 0.048, 0.055);
  }

  /** Subtle distant high-band micro-RCS burst when a nearby smart torpedo whips around an obstacle. */
  public playMissileRcsPuff(proximity01 = 0.5): void {
    if (this.muted || !this.ctx || proximity01 <= 0.05) return;
    const g = Math.min(0.042, 0.012 + proximity01 * 0.028);
    this.playFilteredNoiseBurst('bandpass', 3600, 2100, 2.1, g, 0.005, 0.075);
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

  /** Subtle rising sonar/radar acquisition ping as the player's torpedo computer locks a target. */
  public playPlayerLockPing(progress01: number): void {
    const p = Math.max(0, Math.min(1, progress01));
    const freq = 920 + p * 460;
    this.playCrispTelemetryBeep('sine', freq, 0, 0.048, 0.026 + p * 0.016);
  }

  /** Confident MCRN/Roci twin-harmonic confirmation tone when player firing solution completes. */
  public playPlayerLockReady(): void {
    this.playCrispTelemetryBeep('triangle', 1320, 0, 0.065, 0.055);
    this.playCrispTelemetryBeep('sine', 1760, 0.075, 0.11, 0.062);
  }

  /** Crisp 3-pulse telemetry burst confirming post-launch torpedo datalink assignment. */
  public playDatalinkConfirm(): void {
    this.playCrispTelemetryBeep('sine', 1480, 0, 0.04, 0.048);
    this.playCrispTelemetryBeep('sine', 1975.5, 0.048, 0.04, 0.05);
    this.playCrispTelemetryBeep('triangle', 2489, 0.096, 0.08, 0.055);
  }

  /**
   * Distinct RWR-style threat telemetry cue when an enemy ship acquires radar lock
   * or transitions into active firing-solution calculation.
   */
  public playEnemyLockWarning(stage: 'lock' | 'solution'): void {
    if (stage === 'lock') {
      this.playCrispTelemetryBeep('triangle', 1180, 0, 0.052, 0.042);
      this.playCrispTelemetryBeep('triangle', 1180, 0.09, 0.052, 0.042);
    } else {
      // Tight urgent triple-pulse telemetry chirp warning that enemy firing solution is compiling
      this.playCrispTelemetryBeep('sawtooth', 1480, 0, 0.045, 0.048);
      this.playCrispTelemetryBeep('sawtooth', 1580, 0.072, 0.045, 0.052);
      this.playCrispTelemetryBeep('sawtooth', 1680, 0.144, 0.06, 0.056);
    }
  }

  /** Unmistakable "VAMPIRE / TORPEDO LAUNCH" warning telemetry strobe triggered on enemy missile launch. */
  public playTorpedoLaunchWarning(): void {
    // Rapid dual high-urgency strobe + low resonant launch caution tone
    this.playCrispTelemetryBeep('square', 980, 0, 0.06, 0.058);
    this.playCrispTelemetryBeep('square', 1420, 0.068, 0.06, 0.064);
    this.playCrispTelemetryBeep('square', 820, 0.14, 0.06, 0.056);
    this.playCrispTelemetryBeep('sawtooth', 1560, 0.208, 0.14, 0.068);
    this.playToneSweep('triangle', 320, 210, 0.26, 0.062, 0.3, 0.32);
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
      this.playFilteredNoiseBurst('lowpass', 620, 90, 0.9, 0.11, 0.01, 0.34);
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
    this.playFilteredNoiseBurst('bandpass', 2800, 1200, 1.5, 0.045, 0.01, 0.16);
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

  /**
   * Armored Twin-Gatling Dome burst: staggered dual 6-barrel heavy rotary buzz + metallic receiver clatter.
   */
  public playGatlingDomeBurst(shotsCount = 1): void {
    if (this.muted || !this.ctx) return;
    const jitter = 0.93 + Math.random() * 0.14;
    const peak = Math.min(0.13, 0.068 + shotsCount * 0.014);
    // Primary left/right twin rotary buzz
    this.playToneSweep('sawtooth', 162 * jitter, 76 * jitter, 0.032, peak, 0.038, 0.042);
    this.playFilteredNoiseBurst('bandpass', 1650 * jitter, 680 * jitter, 1.4, peak * 0.55, 0.004, 0.045);
    // Slight staggered echo simulating the paired second rotary cluster inside the dome
    const id = window.setTimeout(() => {
      if (this.muted || !this.ctx) return;
      this.playToneSweep('sawtooth', 178 * jitter, 82 * jitter, 0.028, peak * 0.72, 0.034, 0.038);
      this.playToneSweep('square', 980 * jitter, 320 * jitter, 0.018, peak * 0.3, 0.022, 0.026);
    }, 18);
    this.pendingTimers.push(id);
  }

  /**
   * Heavy Twin Flak Cannon discharge: deep wide-bore breech punch + sharp muzzle shock crack.
   */
  public playFlakCannonShot(): void {
    if (this.muted || !this.ctx) return;
    const j = 0.94 + Math.random() * 0.12;
    this.playToneSweep('triangle', 148 * j, 34, 0.18, 0.14, 0.22, 0.24);
    this.playFilteredNoiseBurst('lowpass', 1450 * j, 190, 0.9, 0.13, 0.006, 0.2);
    this.playFilteredNoiseBurst('bandpass', 2400 * j, 820, 1.8, 0.075, 0.004, 0.09);
  }

  /**
   * High-explosive proximity flak airburst detonation crack + muted vacuum concussion.
   */
  public playFlakAirburst(proximity01 = 0.6): void {
    if (this.muted || !this.ctx) return;
    const p = Math.max(0.2, Math.min(1, proximity01));
    this.playFilteredNoiseBurst('bandpass', 2200, 420, 1.1, 0.095 * p, 0.004, 0.16);
    this.playToneSweep('sawtooth', 110, 32, 0.14, 0.09 * p, 0.16, 0.18);
  }

  /**
   * Expanse-authentic submarine bow torpedo launch:
   *  1. Immediate pressurized cold-eject pneumatic THUNK + gas hiss
   *  2. Delayed micro-Epstein torch ignition WHOOSH (~0.28s later, matching TORPEDO_EJECT_DURATION_SEC)
   */
  public playTorpedoLaunch(): void {
    if (this.muted || !this.ctx) return;
    // Stage 1: Cold-gas tube eject clunk & pneumatic puff
    this.playToneSweep('triangle', 165, 52, 0.11, 0.11, 0.14, 0.16);
    this.playFilteredNoiseBurst('bandpass', 1650, 520, 1.3, 0.095, 0.008, 0.18);

    // Stage 2: Micro-Epstein drive torch ignition after clearing bow hull
    const id = window.setTimeout(() => {
      if (this.muted || !this.ctx) return;
      this.playToneSweep('sawtooth', 98, 275, 0.14, 0.075, 0.34, 0.36);
      this.playFilteredNoiseBurst('bandpass', 880, 220, 0.95, 0.11, 0.02, 0.38);
    }, 280);
    this.pendingTimers.push(id);
  }

  /**
   * Plays repeating staged tactical warning tones matching Red Alert escalation:
   *  - 'lock': double high-tech radar lock chirp
   *  - 'missile': urgent alternating two-tone caution pulse
   *  - 'critical': rapid high-urgency proximity terminal alarm
   */
  public playRedAlert(stage: 'lock' | 'missile' | 'critical'): void {
    if (stage === 'lock') {
      this.playCrispTelemetryBeep('triangle', 1120, 0, 0.055, 0.038);
      this.playCrispTelemetryBeep('triangle', 1390, 0.085, 0.06, 0.042);
    } else if (stage === 'missile') {
      this.playCrispTelemetryBeep('sawtooth', 740, 0, 0.085, 0.052);
      this.playCrispTelemetryBeep('sawtooth', 1020, 0.1, 0.095, 0.058);
    } else {
      this.playCrispTelemetryBeep('square', 1140, 0, 0.048, 0.062);
      this.playCrispTelemetryBeep('square', 720, 0.058, 0.048, 0.056);
      this.playCrispTelemetryBeep('square', 1140, 0.116, 0.056, 0.066);
    }
  }

  /** Plays a heavy metallic hull crunch scaled by collision impact intensity. */
  public playHullCollision(intensity01 = 0.7): void {
    const gain = Math.min(0.2, 0.08 + intensity01 * 0.11);
    this.playToneSweep('sawtooth', 125, 28, 0.28, gain, 0.34, 0.36);
    this.playToneSweep('square', 310, 62, 0.11, gain * 0.65, 0.16, 0.18);
    this.playFilteredNoiseBurst('lowpass', 480, 65, 0.85, gain * 0.85, 0.008, 0.32);
  }

  /**
   * Expanse-accurate vacuum explosion telemetry & structure-borne acoustics.
   * No billowing atmospheric fireball air-boom — modeled instead as crisp EM/radiation crackle,
   * high-frequency metallic shear/spall pings, and hull-conducted sub-bass concussion thumps.
   */
  public playSpaceExplosion(
    kind: 'small_intercept' | 'flak_airburst' | 'ap_penetration' | 'cookoff' | 'nuke_1mt' | 'hull_breach'
  ): void {
    if (this.muted || !this.ctx) return;
    if (kind === 'small_intercept') {
      // Crisp vacuum intercept snap: metallic shear + tight high-freq fragment fizz + subtle ping
      this.playFilteredNoiseBurst('highpass', 3200, 1400, 1.4, 0.075, 0.003, 0.085);
      this.playToneSweep('triangle', 680, 210, 0.065, 0.055, 0.08, 0.09);
      this.playToneSweep('sine', 125, 58, 0.09, 0.06, 0.11, 0.12);
    } else if (kind === 'flak_airburst') {
      // Tight shrapnel burst crack + muted vacuum sub-pulse
      this.playFilteredNoiseBurst('bandpass', 2600, 650, 1.2, 0.095, 0.003, 0.13);
      this.playToneSweep('sawtooth', 165, 48, 0.12, 0.075, 0.14, 0.15);
    } else if (kind === 'ap_penetration') {
      // Hypervelocity tungsten armor shear + bulkhead ring + structure-borne punch
      this.playToneSweep('square', 920, 180, 0.085, 0.08, 0.11, 0.12);
      this.playToneSweep('sine', 110, 32, 0.22, 0.125, 0.26, 0.28);
      this.playFilteredNoiseBurst('bandpass', 3400, 880, 2.2, 0.07, 0.002, 0.14);
    } else if (kind === 'cookoff') {
      // Secondary internal cryo/magazine detonation: metallic rip + staggered pressure pops
      this.playToneSweep('sawtooth', 148, 28, 0.34, 0.145, 0.38, 0.4);
      this.playFilteredNoiseBurst('bandpass', 2200, 360, 1.1, 0.11, 0.004, 0.26);
      const id = window.setTimeout(() => {
        if (this.muted || !this.ctx) return;
        this.playFilteredNoiseBurst('highpass', 2800, 900, 1.6, 0.08, 0.003, 0.14);
        this.playToneSweep('triangle', 220, 64, 0.18, 0.08, 0.22, 0.24);
      }, 95);
      this.pendingTimers.push(id);
    } else if (kind === 'nuke_1mt') {
      // 1 Mt standoff vacuum nuclear detonation:
      // 1. Instant bright EM/radiation static snap across sensor bus
      this.playFilteredNoiseBurst('highpass', 4200, 950, 0.9, 0.13, 0.002, 0.24);
      this.playCrispTelemetryBeep('sine', 2680, 0, 0.09, 0.06);
      // 2. Massive delayed structure-borne sub-bass magnetic concussion pulse
      const id = window.setTimeout(() => {
        if (this.muted || !this.ctx) return;
        this.playToneSweep('sine', 88, 24, 0.95, 0.22, 1.05, 1.12);
        this.playToneSweep('triangle', 142, 34, 0.65, 0.12, 0.78, 0.84);
        // Eerie radiation/Geiger-like crackling ringdown
        this.playFilteredNoiseBurst('bandpass', 1800, 420, 2.4, 0.065, 0.02, 0.75);
      }, 110);
      this.pendingTimers.push(id);
    } else {
      // Hull breach decompression hiss + structural frame groan
      this.playToneSweep('sawtooth', 135, 30, 0.36, 0.16, 0.42, 0.44);
      this.playFilteredNoiseBurst('bandpass', 3800, 1200, 1.4, 0.1, 0.008, 0.46);
    }
  }

  /** Punchy multi-pellet close-in tungsten shotgun/flak PDC volley. */
  public playShotgunPdcBlast(): void {
    if (this.muted || !this.ctx) return;
    const j = 0.94 + Math.random() * 0.12;
    this.playToneSweep('sawtooth', 195 * j, 42, 0.12, 0.145, 0.16, 0.18);
    this.playFilteredNoiseBurst('bandpass', 2800 * j, 540 * j, 0.9, 0.135, 0.003, 0.14);
    this.playFilteredNoiseBurst('highpass', 4200 * j, 1900 * j, 1.4, 0.075, 0.002, 0.08);
  }

  /** Rapid metallic pneumatic pops as a tungsten_dart torpedo ejects decoy darts. */
  public playDecoyRelease(): void {
    if (this.muted || !this.ctx) return;
    for (let i = 0; i < 4; i++) {
      this.playCrispTelemetryBeep('triangle', 1240 + i * 190, i * 0.038, 0.032, 0.038);
    }
    this.playFilteredNoiseBurst('bandpass', 2400, 1100, 1.8, 0.055, 0.005, 0.14);
  }

  /** Subtle pitch-down sub-drop when slow-motion kill-cam or standoff blast dilation engages. */
  public playTimeDilationCue(entering: boolean): void {
    if (this.muted || !this.ctx) return;
    if (entering) {
      this.playToneSweep('sine', 160, 38, 0.42, 0.11, 0.48, 0.52);
    } else {
      this.playToneSweep('sine', 42, 128, 0.25, 0.06, 0.28, 0.3);
    }
  }

  public dispose(): void {
    for (const id of this.pendingTimers) {
      window.clearTimeout(id);
    }
    this.pendingTimers.length = 0;
    this.silenceContinuous();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
