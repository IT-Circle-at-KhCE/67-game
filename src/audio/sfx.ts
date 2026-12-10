type Wave = OscillatorType;

const SIX_NOTE = 392;
const SEVEN_NOTE = 440;

class SoundEffects {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  enabled = true;

  unlock(): void {
    if (!this.context) {
      const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.context = new AudioCtor();
      this.master = this.context.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') void this.context.resume();
  }

  countdown(remaining: number): void {
    this.tone(remaining === 1 ? 660 : 523, 0.12, 'square', 0.12);
  }

  go(): void {
    this.tone(784, 0.08, 'square', 0.14);
    this.tone(1046, 0.22, 'square', 0.14, 0.08);
  }

  rep(combo: number, toLeft: boolean): void {
    const base = toLeft ? SIX_NOTE : SEVEN_NOTE;
    const lift = Math.pow(2, Math.min(combo, 24) / 24);
    this.tone(base * lift, 0.06, 'triangle', 0.16);
  }

  milestone(): void {
    [659, 784, 988].forEach((frequency, index) => this.tone(frequency, 0.09, 'square', 0.09, index * 0.07));
  }

  end(): void {
    this.tone(330, 0.18, 'sawtooth', 0.1, 0, 196);
    this.tone(196, 0.35, 'square', 0.08, 0.16);
  }

  fanfare(): void {
    [523, 659, 784, 1046, 784, 1046].forEach((frequency, index) =>
      this.tone(frequency, index === 5 ? 0.4 : 0.1, 'square', 0.1, index * 0.11),
    );
  }

  warning(): void {
    this.tone(220, 0.15, 'sawtooth', 0.07);
  }

  click(): void {
    this.tone(1200, 0.025, 'square', 0.05);
  }

  private tone(frequency: number, duration: number, wave: Wave, volume: number, delay = 0, slideTo?: number): void {
    if (!this.enabled || !this.context || !this.master || this.context.state !== 'running') return;
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }
}

export const sfx = new SoundEffects();
