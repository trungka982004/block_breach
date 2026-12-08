import { OVERDRIVE_CONFIG } from './config.js';

export const keys = new Set();

export const mouse = { x: 0, y: 0, down: false };

export const runtime = {
  W: 1000,
  H: 562,
  mode: 'menu',
  sound: true,
  lastShot: 0,
  lastToast: 0,
  shake: 0,
  best: Number(localStorage.getItem('blockreach-best') || 0),
  tournamentWins: Number(localStorage.getItem('blockreach-tournaments') || 0),
};

function createEmptyStats() {
  return {
    shots: 0,
    hits: 0,
    dmgDealt: 0,
    dmgTaken: 0,
    cashEarned: 0,
    cashSpent: 0,
    upgrades: 0,
    barrelsDetonated: 0,
    overdrivesUsed: 0,
  };
}

export const game = {
  player: null,
  enemies: [],
  bullets: [],
  particles: [],
  cores: [],
  barrels: [],
  shockwaves: [],
  wave: 0,
  cash: 0,
  kills: 0,
  totalKills: 0,
  spawnLeft: 0,
  spawnTimer: 0,
  health: 100,
  maxHealth: 100,
  stamina: 100,
  maxStamina: 100,
  energy: 0,
  maxEnergy: OVERDRIVE_CONFIG.maxEnergy,
  overdrive: 0,
  overdriveDuration: OVERDRIVE_CONFIG.duration,
  level: 1,
  xp: 0,
  xpNext: 60,
  damage: 1,
  rateMul: 1,
  weapon: 'BARE HANDS',
  weaponId: 'hands',
  unlockedWeapons: ['hands'],
  hasGun: false,
  upgrade: {},
  stats: createEmptyStats(),
  time: 0,
  gameMode: 'tournament',
  accent: '#ff6038',
};

export function resetGameState(selectedMode = game.gameMode || 'tournament') {
  runtime.lastShot = 0;
  runtime.shake = 0;
  Object.assign(game, {
    player: {
      x: runtime.W / 2,
      y: runtime.H / 2,
      r: 14,
      angle: 0,
      invuln: 0,
      dash: 0,
      walk: 0,
      moving: false,
    },
    enemies: [],
    bullets: [],
    particles: [],
    cores: [],
    barrels: [],
    shockwaves: [],
    wave: 0,
    cash: 0,
    kills: 0,
    totalKills: 0,
    spawnLeft: 0,
    spawnTimer: 0,
    health: 100,
    maxHealth: 100,
    stamina: 100,
    maxStamina: 100,
    energy: 0,
    maxEnergy: OVERDRIVE_CONFIG.maxEnergy,
    overdrive: 0,
    overdriveDuration: OVERDRIVE_CONFIG.duration,
    level: 1,
    xp: 0,
    xpNext: 60,
    damage: 1,
    rateMul: 1,
    weapon: 'BARE HANDS',
    weaponId: 'hands',
    unlockedWeapons: ['hands'],
    hasGun: false,
    upgrade: {},
    stats: createEmptyStats(),
    time: 0,
    gameMode: selectedMode,
    accent: '#ff6038',
  });
}
