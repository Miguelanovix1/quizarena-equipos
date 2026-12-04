class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  constructor() {
    try {
      this.muted = localStorage.getItem('qa_sound_muted') === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(val: boolean): void {
    this.muted = val;
    try {
      localStorage.setItem('qa_sound_muted', val ? '1' : '0');
    } catch {
      // ignore
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.16, delay = 0) {
    const ctx = this.getContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
    gain.gain.setValueAtTime(0.001, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + delay + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration + 0.02);
  }

  public countdownTick() {
    this.tone(540, 0.12, 'triangle', 0.14);
  }

  public buzzOpen() {
    this.tone(880, 0.14, 'sawtooth', 0.14, 0);
    this.tone(1174, 0.22, 'triangle', 0.18, 0.07);
  }

  public buzzHit() {
    this.tone(660, 0.1, 'square', 0.14, 0);
    this.tone(990, 0.25, 'sawtooth', 0.16, 0.08);
  }

  public correct() {
    this.tone(523.25, 0.12, 'triangle', 0.16, 0);
    this.tone(659.25, 0.12, 'triangle', 0.16, 0.09);
    this.tone(783.99, 0.16, 'triangle', 0.18, 0.18);
    this.tone(1046.5, 0.34, 'triangle', 0.2, 0.28);
  }

  public wrong() {
    this.tone(240, 0.18, 'sawtooth', 0.15, 0);
    this.tone(180, 0.32, 'sawtooth', 0.16, 0.15);
  }

  public battle() {
    this.tone(220, 0.15, 'sawtooth', 0.16, 0);
    this.tone(220, 0.15, 'sawtooth', 0.16, 0.18);
    this.tone(330, 0.35, 'sawtooth', 0.2, 0.36);
  }
}

export const sound = new SoundEngine();

export function vibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore
  }
}
