export class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxEnabled = true;
  private musicEnabled = true;
  private musicTimer: number | null = null;
  private musicStep = 0;

  setConfig(sfx: boolean, music: boolean): void {
    this.sfxEnabled = sfx;
    this.musicEnabled = music;
    if (!music) {
      this.stopMusic();
    } else if (this.ctx && this.musicTimer === null) {
      this.startMusicLoop();
    }
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.musicEnabled && this.ctx && this.musicTimer === null) {
      this.startMusicLoop();
    }
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playCoin(combo = 0): void {
    const semitone = Math.min(combo, 10);
    const base = 784 * Math.pow(2, semitone / 12);
    this.playTone(base, base * 1.45, 0.14, 'sine', 0.11);
    this.playTone(base * 1.5, base * 2, 0.12, 'triangle', 0.06, 0.03);
  }

  playChakraCoin(): void {
    this.playTone(659, 988, 0.16, 'triangle', 0.12);
    this.playTone(988, 1318, 0.22, 'sine', 0.1, 0.06);
  }

  playJump(): void {
    this.playTone(220, 520, 0.18, 'sine', 0.09);
  }

  playSlide(): void {
    this.playTone(340, 130, 0.2, 'triangle', 0.09);
  }

  playLaneSwitch(): void {
    this.playTone(280, 390, 0.08, 'sine', 0.05);
  }

  playPowerup(): void {
    this.playTone(440, 660, 0.14, 'triangle', 0.1);
    this.playTone(660, 880, 0.18, 'sine', 0.1, 0.08);
    this.playTone(880, 1175, 0.25, 'sine', 0.09, 0.16);
  }

  playHit(shielded: boolean): void {
    if (shielded) {
      this.playTone(540, 220, 0.24, 'sawtooth', 0.08);
      this.playTone(820, 310, 0.2, 'sine', 0.08, 0.04);
    } else {
      this.playTone(170, 55, 0.28, 'sawtooth', 0.14);
    }
  }

  playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.02, 0.26, 'triangle', 0.11, idx * 0.09);
    });
  }

  playClick(): void {
    this.playTone(520, 620, 0.06, 'sine', 0.05);
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    // Pentatonic Japanese-inspired ambient pulse (D minor pentatonic: D, F, G, A, C)
    const scale = [146.83, 174.61, 196.0, 220.0, 261.63, 293.66, 349.23, 392.0];
    const pattern = [0, 3, 4, 2, 5, 4, 3, 1];
    this.musicTimer = window.setInterval(() => {
      if (!this.musicEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const idx = pattern[this.musicStep % pattern.length];
      const freq = scale[idx];
      this.musicStep++;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.028, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.58);
    }, 520);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}
