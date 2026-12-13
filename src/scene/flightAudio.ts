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
      bandPass.frequency.value = 1400;
      bandPass.Q.value = 1.4;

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
      this.rcsGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const targetDrive = Math.min(0.14, mainIntensity * 0.095);
    const targetFreq = 48 + mainIntensity * 34;
    this.driveGain.gain.setTargetAtTime(targetDrive, now, 0.06);
    this.driveOsc.frequency.setTargetAtTime(targetFreq, now, 0.08);

    const targetRcs = Math.min(0.055, rcsIntensity * 0.045);
    this.rcsGain.gain.setTargetAtTime(targetRcs, now, 0.04);
  }

  public silenceContinuous(): void {
    if (!this.ctx || !this.driveGain || !this.rcsGain) return;
    const now = this.ctx.currentTime;
    this.driveGain.gain.setTargetAtTime(0, now, 0.03);
    this.rcsGain.gain.setTargetAtTime(0, now, 0.03);
  }

  public playChime(type: 'gate' | 'toggle' | 'complete'): void {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';

      if (type === 'toggle') {
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.06);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.09);
      } else if (type === 'gate') {
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(783.99, now + 0.07);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.25);
      } else {
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.09);
        osc.frequency.setValueAtTime(1046.5, now + 0.18);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.43);
      }
    } catch {
      // Ignore audio errors
    }
  }

  public playTurretShot(): void {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      const pitchJitter = 0.94 + Math.random() * 0.12;
      osc.frequency.setValueAtTime(195 * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.075);
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    } catch {
      // Ignore audio errors
    }
  }

  public playTargetHit(destroyed: boolean): void {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = destroyed ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(destroyed ? 140 : 920, now);
      osc.frequency.exponentialRampToValueAtTime(destroyed ? 36 : 420, now + (destroyed ? 0.28 : 0.06));
      gain.gain.setValueAtTime(destroyed ? 0.13 : 0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (destroyed ? 0.3 : 0.07));
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + (destroyed ? 0.31 : 0.08));
    } catch {
      // Ignore audio errors
    }
  }

  public playCollectiblePickup(): void {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880, now + 0.06);
      osc.frequency.setValueAtTime(1174.66, now + 0.12);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.29);
    } catch {
      // Ignore audio errors
    }
  }

  public dispose(): void {
    this.silenceContinuous();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
