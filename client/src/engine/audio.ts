import type { SimEvent, WeaponId } from '../../../shared/src/types.js';

export type BgmIntensity = 'off' | 'menu' | 'combat' | 'boss' | 'overdrive';

interface BgmPattern {
  stepMs: number;
  bass: readonly number[];
  arp: readonly number[];
  bassType: OscillatorType;
  bassVol: number;
  arpVol: number;
  cutoff: number;
  arpEvery: number;
}

const BGM_PATTERNS: Record<Exclude<BgmIntensity, 'off'>, BgmPattern> = {
  menu: {
    stepMs: 180,
    bass: [73.42, 0, 73.42, 0, 55.0, 0, 58.27, 0, 73.42, 0, 65.41, 0, 58.27, 0, 55.0, 0],
    arp: [293.66, 0, 0, 0, 349.23, 0, 0, 0, 440.0, 0, 0, 0, 329.63, 0, 0, 0],
    bassType: 'triangle',
    bassVol: 0.018,
    arpVol: 0.01,
    cutoff: 420,
    arpEvery: 1,
  },
  combat: {
    stepMs: 120,
    bass: [73.42, 73.42, 87.31, 73.42, 98.0, 73.42, 110.0, 98.0, 73.42, 73.42, 87.31, 73.42, 65.41, 65.41, 82.41, 65.41],
    arp: [293.66, 349.23, 440.0, 349.23, 523.25, 440.0, 349.23, 329.63],
    bassType: 'sawtooth',
    bassVol: 0.018,
    arpVol: 0.01,
    cutoff: 620,
    arpEvery: 2,
  },
  boss: {
    stepMs: 105,
    bass: [73.42, 73.42, 77.78, 73.42, 55.0, 73.42, 87.31, 82.41, 73.42, 73.42, 77.78, 73.42, 110.0, 103.83, 87.31, 77.78],
    arp: [293.66, 311.13, 440.0, 311.13, 587.33, 440.0, 349.23, 311.13],
    bassType: 'sawtooth',
    bassVol: 0.022,
    arpVol: 0.013,
    cutoff: 780,
    arpEvery: 2,
  },
  overdrive: {
    stepMs: 92,
    bass: [73.42, 146.83, 87.31, 174.61, 98.0, 196.0, 110.0, 220.0, 73.42, 146.83, 87.31, 174.61, 130.81, 110.0, 98.0, 87.31],
    arp: [587.33, 698.46, 880.0, 1046.5, 1174.66, 880.0, 698.46, 659.25],
    bassType: 'sawtooth',
    bassVol: 0.022,
    arpVol: 0.014,
    cutoff: 980,
    arpEvery: 1,
  },
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private bgmMode: BgmIntensity = 'off';
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmUnlocked = false;

  isEnabled(): boolean {
    return this.enabled;
  }

  toggle(): boolean {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this.bgmUnlocked = true;
      this.tone(440, 0.08, 'sine', 0.03);
      this.syncBgmTimer();
    } else {
      this.stopBgmTimer();
    }
    return this.enabled;
  }

  resume(): void {
    this.bgmUnlocked = true;
    if (!this.enabled) return;
    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.syncBgmTimer();
    } catch {
      // Ignore blocked AudioContext
    }
  }

  setBgmIntensity(mode: BgmIntensity): void {
    if (mode === this.bgmMode) {
      if (mode !== 'off' && this.enabled && this.bgmUnlocked && this.bgmTimer === null) {
        this.syncBgmTimer();
      }
      return;
    }
    this.bgmMode = mode;
    this.bgmStep = 0;
    this.syncBgmTimer();
  }

  private stopBgmTimer(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  private syncBgmTimer(): void {
    this.stopBgmTimer();
    if (!this.enabled || !this.bgmUnlocked || this.bgmMode === 'off') return;
    if (typeof window === 'undefined') return;
    const pattern = BGM_PATTERNS[this.bgmMode];
    this.bgmTimer = window.setInterval(() => this.tickBgm(pattern), pattern.stepMs);
  }

  private tickBgm(pattern: BgmPattern): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const step = this.bgmStep++;
    const bassFreq = pattern.bass[step % pattern.bass.length];
    if (bassFreq > 0) {
      this.bgmNote(bassFreq, (pattern.stepMs / 1000) * 0.88, pattern.bassType, pattern.bassVol, pattern.cutoff);
    }
    if (step % pattern.arpEvery === 0) {
      const arpFreq = pattern.arp[Math.floor(step / pattern.arpEvery) % pattern.arp.length];
      if (arpFreq > 0) {
        this.bgmNote(arpFreq, (pattern.stepMs / 1000) * 0.65, 'triangle', pattern.arpVol, 1800);
      }
    }
  }

  private bgmNote(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    cutoff: number
  ): void {
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, now);
      gain.gain.setValueAtTime(0.0008, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0006, now + Math.max(0.03, dur));
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + Math.max(0.035, dur + 0.01));
    } catch {
      // Ignore WebAudio scheduling errors
    }
  }

  private tone(
    freq = 220,
    dur = 0.07,
    type: OscillatorType = 'square',
    vol = 0.032,
    freqEnd?: number
  ): void {
    if (!this.enabled) return;
    try {
      this.ctx ??= new AudioContext();
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (freqEnd !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + dur);
      }
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur);
    } catch {
      // Ignore WebAudio errors
    }
  }

  playShot(weaponId?: WeaponId, overdrive = false): void {
    const pitchBoost = overdrive ? 1.18 : 1;
    if (weaponId === 'hands') {
      this.tone(135 * pitchBoost, 0.08, 'triangle', 0.032, 75);
    } else if (weaponId === 'shotgun') {
      this.tone(155 * pitchBoost, 0.09, 'sawtooth', 0.034, 58);
    } else if (weaponId === 'rifle') {
      this.tone(360 * pitchBoost, 0.048, 'sawtooth', 0.022, 220);
    } else if (weaponId === 'railgun') {
      this.tone(820 * pitchBoost, 0.14, 'sawtooth', 0.034, 190);
      this.tone(1240 * pitchBoost, 0.09, 'sine', 0.022, 460);
    } else if (weaponId === 'launcher') {
      this.tone(128 * pitchBoost, 0.16, 'triangle', 0.044, 42);
      this.tone(215 * pitchBoost, 0.12, 'sawtooth', 0.028, 76);
    } else {
      this.tone(265 * pitchBoost, 0.058, 'sawtooth', 0.025, 160);
    }
  }

  playHit(): void {
    this.tone(160, 0.05, 'triangle', 0.02, 95);
  }

  playExplosion(): void {
    this.tone(110, 0.28, 'sawtooth', 0.055, 34);
    this.tone(62, 0.34, 'triangle', 0.06, 26);
  }

  playOverdrive(): void {
    this.tone(330, 0.1, 'sine', 0.035, 520);
    window.setTimeout(() => this.tone(520, 0.12, 'triangle', 0.035, 780), 65);
    window.setTimeout(() => this.tone(780, 0.18, 'sine', 0.038, 1040), 130);
  }

  playPickup(kind?: 'medkit' | 'ammo' | 'core'): void {
    if (kind === 'medkit') {
      this.tone(520, 0.08, 'sine', 0.03, 740);
      window.setTimeout(() => this.tone(740, 0.12, 'sine', 0.03, 980), 60);
    } else if (kind === 'ammo') {
      this.tone(420, 0.07, 'square', 0.024, 620);
    } else {
      this.tone(680, 0.075, 'sine', 0.028, 960);
    }
  }

  playLevelUp(): void {
    this.tone(523, 0.1, 'sine', 0.036);
    window.setTimeout(() => this.tone(659, 0.12, 'sine', 0.036), 80);
    window.setTimeout(() => this.tone(784, 0.18, 'sine', 0.038), 160);
  }

  playBossSpawn(): void {
    this.tone(130, 0.25, 'sawtooth', 0.045, 70);
    window.setTimeout(() => this.tone(95, 0.35, 'sawtooth', 0.05, 45), 180);
  }

  playBossEnrage(): void {
    this.tone(220, 0.18, 'sawtooth', 0.045, 440);
    window.setTimeout(() => this.tone(140, 0.26, 'sawtooth', 0.05, 65), 120);
  }

  playWaveClear(): void {
    this.tone(440, 0.1, 'triangle', 0.032);
    window.setTimeout(() => this.tone(587, 0.14, 'triangle', 0.034), 90);
  }

  playPlayerDown(): void {
    this.tone(140, 0.35, 'sawtooth', 0.048, 42);
  }

  playDash(): void {
    this.tone(360, 0.09, 'sine', 0.028, 180);
  }

  playRevive(): void {
    this.tone(440, 0.1, 'sine', 0.036, 587);
    window.setTimeout(() => this.tone(587, 0.12, 'triangle', 0.036, 784), 75);
    window.setTimeout(() => this.tone(784, 0.18, 'sine', 0.04, 1046), 150);
  }

  playShopBuy(): void {
    this.tone(540, 0.09, 'sine', 0.032, 720);
  }

  handleEvents(events: readonly SimEvent[]): void {
    let shotPlayed = false;
    let hitPlayed = false;
    for (const ev of events) {
      switch (ev.type) {
        case 'shot':
          if (!shotPlayed) {
            this.playShot(ev.weaponId);
            shotPlayed = true;
          }
          break;
        case 'hit':
          if (!hitPlayed) {
            this.playHit();
            hitPlayed = true;
          }
          break;
        case 'explosion':
          this.playExplosion();
          break;
        case 'overdrive':
          this.playOverdrive();
          break;
        case 'pickup':
          this.playPickup(ev.pickupType);
          break;
        case 'levelup':
          this.playLevelUp();
          break;
        case 'boss_spawn':
          this.playBossSpawn();
          break;
        case 'boss_enrage':
          this.playBossEnrage();
          break;
        case 'wave_clear':
          this.playWaveClear();
          break;
        case 'player_down':
          this.playPlayerDown();
          break;
        case 'dash':
          this.playDash();
          break;
        case 'revive':
          this.playRevive();
          break;
      }
    }
  }
}
