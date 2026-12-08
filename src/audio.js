import { runtime } from './state.js';

let audio = null;

function getAudioContext() {
  if (!audio) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) audio = new AudioCtx();
  }
  return audio;
}

export function resumeAudio() {
  try {
    if (audio?.state === 'suspended') {
      audio.resume();
    }
  } catch {
    // Ignore audio context resume failures in restricted environments
  }
}

export function sfx(freq = 220, dur = 0.07, type = 'square', vol = 0.035) {
  if (!runtime.sound) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur);
  } catch {
    // Ignore audio errors
  }
}

export function playExplosionSfx() {
  if (!runtime.sound) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Deep sub-bass boom with downward pitch sweep
    const low = ctx.createOscillator();
    const lowGain = ctx.createGain();
    low.type = 'sawtooth';
    low.frequency.setValueAtTime(115, now);
    low.frequency.exponentialRampToValueAtTime(28, now + 0.36);
    lowGain.gain.setValueAtTime(0.085, now);
    lowGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    low.connect(lowGain);
    lowGain.connect(ctx.destination);
    low.start(now);
    low.stop(now + 0.39);

    // Punchy mid-crack layer
    const punch = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(240, now);
    punch.frequency.exponentialRampToValueAtTime(45, now + 0.16);
    punchGain.gain.setValueAtTime(0.07, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    punch.connect(punchGain);
    punchGain.connect(ctx.destination);
    punch.start(now);
    punch.stop(now + 0.19);
  } catch {
    // Ignore audio errors
  }
}

export function playOverdriveSfx() {
  if (!runtime.sound) return;
  const notes = [330, 440, 587, 784];
  notes.forEach((freq, idx) => {
    setTimeout(() => {
      sfx(freq, idx === notes.length - 1 ? 0.24 : 0.1, idx === notes.length - 1 ? 'sawtooth' : 'triangle', 0.04);
    }, idx * 55);
  });
}

export function playCorePickupSfx() {
  if (!runtime.sound) return;
  sfx(660, 0.07, 'sine', 0.032);
  setTimeout(() => sfx(990, 0.09, 'sine', 0.028), 45);
}

export function playDashSfx() {
  if (!runtime.sound) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(520, now);
    o.frequency.exponentialRampToValueAtTime(210, now + 0.13);
    g.gain.setValueAtTime(0.04, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.15);
  } catch {
    // Ignore audio errors
  }
}

export function playEnemyShotSfx() {
  if (!runtime.sound) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(340, now);
    o.frequency.exponentialRampToValueAtTime(150, now + 0.09);
    g.gain.setValueAtTime(0.028, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.11);
  } catch {
    // Ignore audio errors
  }
}

export function playBossSpawnSfx() {
  if (!runtime.sound) return;
  const notes = [110, 92, 73];
  notes.forEach((freq, idx) => {
    setTimeout(() => {
      sfx(freq, idx === notes.length - 1 ? 0.42 : 0.18, 'sawtooth', 0.055);
    }, idx * 140);
  });
}

export function playHitPlayerSfx() {
  if (!runtime.sound) return;
  sfx(95, 0.11, 'sawtooth', 0.04);
  setTimeout(() => sfx(62, 0.09, 'square', 0.03), 30);
}

export function playComboSfx(combo = 2) {
  if (!runtime.sound) return;
  const base = Math.min(880, 420 + combo * 38);
  sfx(base, 0.08, 'triangle', 0.032);
  setTimeout(() => sfx(base * 1.25, 0.11, 'sine', 0.03), 50);
}
