import { OVERDRIVE_CONFIG, WEAPONS } from './config.js';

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

export function getWeaponModMultipliers(weaponId, weaponUpgrades = {}) {
  const up = weaponUpgrades?.[weaponId] || {};
  return {
    dmgTier: up.dmg || 0,
    rateTier: up.rate || 0,
    ammoTier: up.ammo || 0,
    dmgMul: 1 + (up.dmg || 0) * 0.25,
    rateMul: Math.pow(0.88, up.rate || 0),
    ammoMul: 1 + (up.ammo || 0) * 0.25,
  };
}

export function getWeaponEffectiveMaxAmmo(weapon, weaponUpgrades = {}) {
  if (!weapon || !Number.isFinite(weapon.maxAmmo)) return Infinity;
  const { ammoMul } = getWeaponModMultipliers(weapon.id, weaponUpgrades);
  return Math.round(weapon.maxAmmo * ammoMul);
}

function createInitialAmmo() {
  const ammo = {};
  for (const w of WEAPONS) {
    if (Number.isFinite(w.maxAmmo)) ammo[w.id] = w.maxAmmo;
  }
  return ammo;
}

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
    maxCombo: 0,
    bossesDefeated: 0,
  };
}

export const game = {
  player: null,
  enemies: [],
  bullets: [],
  enemyBullets: [],
  particles: [],
  popups: [],
  afterimages: [],
  cores: [],
  pickups: [],
  pickupTimer: 4.5,
  barrels: [],
  obstacles: [],
  mapId: '',
  mapName: '',
  floorPattern: 'grid',
  shockwaves: [],
  combo: 0,
  comboTimer: 0,
  maxCombo: 0,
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
  critChance: 0,
  coreMagnetMul: 1,
  coreEnergyMul: 1,
  blastMul: 1,
  staminaRegenMul: 1,
  weapon: 'MANTIS FISTS',
  weaponId: 'hands',
  unlockedWeapons: ['hands'],
  weaponUpgrades: {},
  ammo: createInitialAmmo(),
  hasGun: false,
  upgrade: {},
  stats: createEmptyStats(),
  time: 0,
  gameMode: 'tournament',
  accent: '#00f5d4',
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
    enemyBullets: [],
    particles: [],
    popups: [],
    afterimages: [],
    cores: [],
    pickups: [],
    pickupTimer: 4.5,
    barrels: [],
    obstacles: [],
    mapId: '',
    mapName: '',
    floorPattern: 'grid',
    shockwaves: [],
    combo: 0,
    comboTimer: 0,
    maxCombo: 0,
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
    critChance: 0,
    coreMagnetMul: 1,
    coreEnergyMul: 1,
    blastMul: 1,
    staminaRegenMul: 1,
    weapon: 'MANTIS FISTS',
    weaponId: 'hands',
    unlockedWeapons: ['hands'],
    weaponUpgrades: {},
    ammo: createInitialAmmo(),
    hasGun: false,
    upgrade: {},
    stats: createEmptyStats(),
    time: 0,
    gameMode: selectedMode,
    accent: '#00f5d4',
  });
}
