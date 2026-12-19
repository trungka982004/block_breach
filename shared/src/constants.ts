import type { MapLayoutDef, MetaTalentId, MetaTalents, RigId, WeaponId } from './types.js';

export const SIM_TICK_RATE = 60;
export const NET_SNAPSHOT_RATE = 20;
export const ARENA_WIDTH = 1000;
export const ARENA_HEIGHT = 562;
export const MAX_PLAYERS = 4;

export const PLAYER_COLORS = ['#00f5d4', '#ff2a85', '#fee440', '#9b5de5'] as const;

export interface WeaponDef {
  id: WeaponId;
  key: string;
  name: string;
  fireRate: number; // ms
  damageMul: number;
  spread: number;
  pellets: number;
  speed: number;
  color: string;
  maxAmmo: number; // 0 = infinite melee
  pierce?: number;
  blastRadius?: number;
}

export const WEAPONS: readonly WeaponDef[] = [
  { id: 'hands', key: '1', name: 'MANTIS FISTS', fireRate: 440, damageMul: 1.1, spread: 0, pellets: 1, speed: 0, color: '#00f5d4', maxAmmo: 0 },
  { id: 'sidearm', key: '2', name: 'NEON-9 SIDEARM', fireRate: 310, damageMul: 1.0, spread: 0.05, pellets: 1, speed: 590, color: '#fee440', maxAmmo: 64 },
  { id: 'shotgun', key: '3', name: 'CHROME SCATTER', fireRate: 600, damageMul: 0.68, spread: 0.34, pellets: 5, speed: 540, color: '#ff6d38', maxAmmo: 28 },
  { id: 'rifle', key: '4', name: 'SYNTH-PULSE SMG', fireRate: 135, damageMul: 0.85, spread: 0.045, pellets: 1, speed: 700, color: '#00f5d4', maxAmmo: 120 },
  { id: 'railgun', key: '5', name: 'ARC RAIL-LANCE', fireRate: 780, damageMul: 2.6, spread: 0.008, pellets: 1, speed: 960, color: '#c98cff', maxAmmo: 16, pierce: 3 },
  { id: 'launcher', key: '6', name: 'THERMITE PLASMA', fireRate: 860, damageMul: 2.1, spread: 0.03, pellets: 1, speed: 420, color: '#ff6d38', maxAmmo: 14, blastRadius: 72 },
];

export const WEAPON_MAP: Record<WeaponId, WeaponDef> = {
  hands: WEAPONS[0],
  sidearm: WEAPONS[1],
  shotgun: WEAPONS[2],
  rifle: WEAPONS[3],
  railgun: WEAPONS[4],
  launcher: WEAPONS[5],
};

export interface SectorDef {
  name: string;
  count: number;
  bruteChance: number;
  spitterChance: number;
  dasherChance: number;
  boss: boolean;
  bossType?: 'boss' | 'apex';
  spawnDelay: number;
  accent: string;
  barrels: number;
}

export const SECTORS: readonly SectorDef[] = [
  { name: '01 NEON SLUMS', count: 6, bruteChance: 0, spitterChance: 0, dasherChance: 0, boss: false, spawnDelay: 0.92, accent: '#00f5d4', barrels: 2 },
  { name: '02 CHROME DOCKS', count: 8, bruteChance: 0.16, spitterChance: 0.2, dasherChance: 0, boss: false, spawnDelay: 0.84, accent: '#fee440', barrels: 3 },
  { name: '03 DATA VAULT', count: 10, bruteChance: 0.2, spitterChance: 0.22, dasherChance: 0.18, boss: false, spawnDelay: 0.76, accent: '#9b5de5', barrels: 3 },
  { name: '04 BIO SYNTH LAB', count: 12, bruteChance: 0.26, spitterChance: 0.25, dasherChance: 0.2, boss: false, spawnDelay: 0.68, accent: '#b4ff5c', barrels: 4 },
  { name: '05 CORP FIREWALL', count: 14, bruteChance: 0.3, spitterChance: 0.24, dasherChance: 0.22, boss: true, bossType: 'boss', spawnDelay: 0.62, accent: '#ff2a85', barrels: 4 },
  { name: '06 SUBGRID TRANSIT', count: 15, bruteChance: 0.32, spitterChance: 0.26, dasherChance: 0.24, boss: false, spawnDelay: 0.58, accent: '#38b6ff', barrels: 4 },
  { name: '07 FOUNDRY KILN', count: 16, bruteChance: 0.34, spitterChance: 0.26, dasherChance: 0.26, boss: false, spawnDelay: 0.54, accent: '#ff6d38', barrels: 5 },
  { name: '08 NEURAL NEXUS', count: 18, bruteChance: 0.36, spitterChance: 0.28, dasherChance: 0.27, boss: false, spawnDelay: 0.5, accent: '#c98cff', barrels: 5 },
  { name: '09 BLACK ICE CORE', count: 20, bruteChance: 0.38, spitterChance: 0.28, dasherChance: 0.28, boss: false, spawnDelay: 0.46, accent: '#00f5d4', barrels: 5 },
  { name: '10 MEGACORP SPIRE', count: 22, bruteChance: 0.4, spitterChance: 0.28, dasherChance: 0.3, boss: true, bossType: 'apex', spawnDelay: 0.42, accent: '#ff2a85', barrels: 6 },
];

// 10 distinct normalized pillar layouts (0..1) keeping center spawn clear
export const MAP_LAYOUTS: readonly MapLayoutDef[] = [
  {
    id: 'neon-slums',
    name: 'NEON SLUMS',
    floorPattern: 'grid',
    pillars: [
      { nx: 0.2, ny: 0.22, nw: 0.075, nh: 0.14 },
      { nx: 0.725, ny: 0.22, nw: 0.075, nh: 0.14 },
      { nx: 0.2, ny: 0.64, nw: 0.075, nh: 0.14 },
      { nx: 0.725, ny: 0.64, nw: 0.075, nh: 0.14 },
    ],
  },
  {
    id: 'chrome-docks',
    name: 'CHROME DOCKS',
    floorPattern: 'plates',
    pillars: [
      { nx: 0.22, ny: 0.24, nw: 0.18, nh: 0.08 },
      { nx: 0.6, ny: 0.24, nw: 0.18, nh: 0.08 },
      { nx: 0.22, ny: 0.68, nw: 0.18, nh: 0.08 },
      { nx: 0.6, ny: 0.68, nw: 0.18, nh: 0.08 },
    ],
  },
  {
    id: 'data-vault',
    name: 'DATA VAULT',
    floorPattern: 'circuit',
    pillars: [
      { nx: 0.18, ny: 0.36, nw: 0.06, nh: 0.28 },
      { nx: 0.76, ny: 0.36, nw: 0.06, nh: 0.28 },
      { nx: 0.42, ny: 0.17, nw: 0.16, nh: 0.07 },
      { nx: 0.42, ny: 0.76, nw: 0.16, nh: 0.07 },
    ],
  },
  {
    id: 'bio-synth-lab',
    name: 'BIO SYNTH LAB',
    floorPattern: 'hex',
    pillars: [
      { nx: 0.24, ny: 0.2, nw: 0.08, nh: 0.16 },
      { nx: 0.68, ny: 0.2, nw: 0.08, nh: 0.16 },
      { nx: 0.14, ny: 0.56, nw: 0.09, nh: 0.12 },
      { nx: 0.77, ny: 0.56, nw: 0.09, nh: 0.12 },
      { nx: 0.45, ny: 0.74, nw: 0.1, nh: 0.09 },
    ],
  },
  {
    id: 'corp-firewall',
    name: 'CORP FIREWALL',
    floorPattern: 'hazard',
    pillars: [
      { nx: 0.19, ny: 0.22, nw: 0.08, nh: 0.15 },
      { nx: 0.73, ny: 0.22, nw: 0.08, nh: 0.15 },
      { nx: 0.19, ny: 0.63, nw: 0.08, nh: 0.15 },
      { nx: 0.73, ny: 0.63, nw: 0.08, nh: 0.15 },
    ],
  },
  {
    id: 'subgrid-transit',
    name: 'SUBGRID TRANSIT',
    floorPattern: 'plates',
    pillars: [
      { nx: 0.16, ny: 0.2, nw: 0.22, nh: 0.07 },
      { nx: 0.62, ny: 0.2, nw: 0.22, nh: 0.07 },
      { nx: 0.3, ny: 0.74, nw: 0.4, nh: 0.07 },
    ],
  },
  {
    id: 'foundry-kiln',
    name: 'FOUNDRY KILN',
    floorPattern: 'hazard',
    pillars: [
      { nx: 0.26, ny: 0.26, nw: 0.08, nh: 0.12 },
      { nx: 0.66, ny: 0.26, nw: 0.08, nh: 0.12 },
      { nx: 0.26, ny: 0.62, nw: 0.08, nh: 0.12 },
      { nx: 0.66, ny: 0.62, nw: 0.08, nh: 0.12 },
      { nx: 0.12, ny: 0.44, nw: 0.06, nh: 0.12 },
      { nx: 0.82, ny: 0.44, nw: 0.06, nh: 0.12 },
    ],
  },
  {
    id: 'neural-nexus',
    name: 'NEURAL NEXUS',
    floorPattern: 'circuit',
    pillars: [
      { nx: 0.22, ny: 0.18, nw: 0.07, nh: 0.22 },
      { nx: 0.71, ny: 0.6, nw: 0.07, nh: 0.22 },
      { nx: 0.64, ny: 0.18, nw: 0.16, nh: 0.07 },
      { nx: 0.2, ny: 0.75, nw: 0.16, nh: 0.07 },
    ],
  },
  {
    id: 'black-ice-core',
    name: 'BLACK ICE CORE',
    floorPattern: 'hex',
    pillars: [
      { nx: 0.3, ny: 0.2, nw: 0.1, nh: 0.1 },
      { nx: 0.6, ny: 0.2, nw: 0.1, nh: 0.1 },
      { nx: 0.3, ny: 0.7, nw: 0.1, nh: 0.1 },
      { nx: 0.6, ny: 0.7, nw: 0.1, nh: 0.1 },
      { nx: 0.15, ny: 0.44, nw: 0.07, nh: 0.12 },
      { nx: 0.78, ny: 0.44, nw: 0.07, nh: 0.12 },
    ],
  },
  {
    id: 'megacorp-spire',
    name: 'MEGACORP SPIRE',
    floorPattern: 'grid',
    pillars: [
      { nx: 0.18, ny: 0.2, nw: 0.09, nh: 0.15 },
      { nx: 0.73, ny: 0.2, nw: 0.09, nh: 0.15 },
      { nx: 0.18, ny: 0.65, nw: 0.09, nh: 0.15 },
      { nx: 0.73, ny: 0.65, nw: 0.09, nh: 0.15 },
      { nx: 0.45, ny: 0.14, nw: 0.1, nh: 0.06 },
      { nx: 0.45, ny: 0.8, nw: 0.1, nh: 0.06 },
    ],
  },
];

export interface ShopItemDef {
  id: string;
  icon: string;
  name: string;
  cost: number;
  repeatable: boolean;
  val?: (tier: number) => number;
  desc: (v: number) => string;
}

export const SHOP_ITEMS: readonly ShopItemDef[] = [
  { id: 'sidearm', icon: '⌁', name: 'NEON-9 SIDEARM [2]', desc: () => 'Precision cyber-pistol with crisp stopping power.', cost: 40, repeatable: false },
  { id: 'shotgun', icon: '❖', name: 'CHROME SCATTER [3]', desc: () => '5-pellet close-quarters blast cannon.', cost: 85, repeatable: false },
  { id: 'rifle', icon: '⚡', name: 'SYNTH-PULSE SMG [4]', desc: () => 'High-RPM neon plasma submachine gun.', cost: 115, repeatable: false },
  { id: 'railgun', icon: '⟐', name: 'ARC RAIL-LANCE [5]', desc: () => 'Hyper-velocity beam piercing up to 3 targets.', cost: 165, repeatable: false },
  { id: 'launcher', icon: '☄', name: 'THERMITE PLASMA [6]', desc: () => 'Explosive plasma ordnance with wide AoE splash.', cost: 195, repeatable: false },
  { id: 'damage', icon: '✹', name: 'SYNAPSE OVERCLOCK', val: t => 30 + t * 10, desc: v => `Increase all weapon damage by ${v}%.`, cost: 55, repeatable: true },
  { id: 'crit', icon: '◎', name: 'CYBER-OPTICS', val: t => Math.min(60, 15 + t * 10), desc: v => `Gain ${v}% critical hit chance for 2x damage.`, cost: 65, repeatable: true },
  { id: 'rapid', icon: '⟡', name: 'SMART-LINK TRIGGER', val: t => Math.min(45, 20 + t * 5), desc: v => `Fire ${v}% faster with all weapons.`, cost: 60, repeatable: true },
  { id: 'blast', icon: '✦', name: 'THERMITE CORE', val: t => 22 + t * 8, desc: v => `Boost barrel & plasma blast radius/dmg by ${v}%.`, cost: 70, repeatable: true },
  { id: 'magnet', icon: '◈', name: 'NEURAL MAGNET', val: t => 35 + t * 15, desc: v => `Expand core magnet ${v}% & +15% core energy.`, cost: 50, repeatable: true },
  { id: 'speed', icon: '»', name: 'KERENZIKOV SERVOS', val: t => 12 + t * 4, desc: v => `Move ${v}% faster across the grid.`, cost: 45, repeatable: true },
  { id: 'stamina', icon: '⚡', name: 'SYNTH-ADRENALINE', val: t => 25 + t * 10, desc: v => `Regenerate stamina ${v}% faster for dashes.`, cost: 50, repeatable: true },
  { id: 'health', icon: '♥', name: 'NANO-MED INJECTOR', val: t => 40 + t * 10, desc: v => `Restore ${v} HP immediately.`, cost: 35, repeatable: true },
  { id: 'maxhealth', icon: '✚', name: 'SUBDERMAL PLATING', val: t => 25 + t * 10, desc: v => `Add +${v} max HP and restore it.`, cost: 75, repeatable: true },
];

export function shopCost(item: ShopItemDef, tier: number): number {
  return item.repeatable ? Math.round(item.cost * Math.pow(1.45, tier)) : item.cost;
}

export const WEAPON_MOD_MAX_TIER = 5;

export function weaponUpgradeCost(tier: number): number {
  return Math.round(45 * Math.pow(1.5, tier));
}

export const OVERDRIVE_CONFIG = {
  maxEnergy: 100,
  duration: 5.5,
  fireRateMul: 0.62,
  damageMul: 1.4,
  speedMul: 1.22,
  staminaRegenMul: 2.0,
  coreValue: 18,
  bruteCoreValue: 30,
  barrelKillEnergy: 12,
  hitEnergy: 2.5,
  magnetRadius: 120,
  collectRadius: 24,
  coreLife: 11,
} as const;

export const BARREL_CONFIG = {
  radius: 15,
  hp: 2,
  blastRadius: 115,
  enemyDamage: 6,
  playerDamage: 18,
  chainDelay: 0.12,
  minSpawnDist: 110,
  minBarrelDist: 95,
  edgePad: 75,
} as const;

export const PICKUP_CONFIG = {
  dropChance: 0.28,
  medkitWeight: 0.45,
  medkitHeal: 30,
  ammoRefillRatio: 0.45,
  life: 14,
  collectRadius: 26,
} as const;

export const ENEMY_CONFIG = {
  infected: { speed: 50, hpBase: 1, radius: 12, contactDmg: 9, reward: 8, xp: 16 },
  brute: { speed: 38, hpBase: 3, radius: 17, contactDmg: 17, reward: 16, xp: 34 },
  spitter: {
    speed: 54,
    hpBase: 2,
    radius: 13,
    rangeMin: 185,
    rangeMax: 255,
    fireCd: 2.1,
    telegraphTime: 0.35,
    projSpeed: 245,
    projDmg: 12,
    reward: 12,
    xp: 24,
  },
  dasher: {
    speed: 78,
    hpBase: 2,
    radius: 12,
    chargeRange: 185,
    telegraphTime: 0.45,
    dashTime: 0.26,
    dashSpeed: 360,
    cooldown: 2.4,
    contactDmg: 15,
    reward: 14,
    xp: 26,
  },
  boss: {
    name: 'WARDEN MK-V',
    radius: 28,
    speed: 46,
    hpBase: 44,
    fireCd: 1.7,
    chargeCd: 4.5,
    contactDmg: 22,
    reward: 80,
    xp: 120,
  },
  apex: {
    name: 'APEX CORE',
    radius: 32,
    speed: 42,
    hpBase: 76,
    fireCd: 1.4,
    laserCd: 5.2,
    contactDmg: 26,
    reward: 150,
    xp: 240,
  },
} as const;

export const COMBO_CONFIG = {
  window: 2.8,
  maxMul: 2.5,
  step: 0.15,
} as const;

export interface RigDef {
  id: RigId;
  name: string;
  tag: string;
  desc: string;
  maxHp: number;
  speedMul: number;
  damageMul: number;
  rateMul: number;
  blastMul: number;
  coreEnergyMul: number;
  staminaRegenMul: number;
  overdriveDuration: number;
}

export const RIGS: Record<RigId, RigDef> = {
  edgerunner: {
    id: 'edgerunner',
    name: 'EDGERUNNER',
    tag: 'AGILE',
    desc: '+6% Speed · +25% Stamina Regen',
    maxHp: 100,
    speedMul: 1.06,
    damageMul: 1,
    rateMul: 1,
    blastMul: 1,
    coreEnergyMul: 1,
    staminaRegenMul: 1.25,
    overdriveDuration: 5.5,
  },
  vanguard: {
    id: 'vanguard',
    name: 'VANGUARD',
    tag: 'HEAVY',
    desc: '135 Max HP · +25% Blast · +8% DMG',
    maxHp: 135,
    speedMul: 0.96,
    damageMul: 1.08,
    rateMul: 1,
    blastMul: 1.25,
    coreEnergyMul: 1,
    staminaRegenMul: 1,
    overdriveDuration: 5.5,
  },
  netrunner: {
    id: 'netrunner',
    name: 'NETRUNNER',
    tag: 'TECH',
    desc: '+35% Core Energy · 7.0s Overdrive · +8% Rate',
    maxHp: 90,
    speedMul: 1,
    damageMul: 1,
    rateMul: 0.92,
    blastMul: 1,
    coreEnergyMul: 1.35,
    staminaRegenMul: 1,
    overdriveDuration: 7.0,
  },
};

export const REVIVE_CONFIG = {
  radius: 58,
  duration: 2.5,
  healRatio: 0.45,
  invuln: 1.5,
} as const;

export const META_TALENT_MAX_TIER = 5;

export interface MetaTalentDef {
  id: MetaTalentId;
  name: string;
  desc: string;
  baseCost: number;
  maxTier: number;
}

export const META_TALENTS: Record<MetaTalentId, MetaTalentDef> = {
  vitality: {
    id: 'vitality',
    name: 'VITALITY',
    desc: '+10 Max HP per tier',
    baseCost: 20,
    maxTier: META_TALENT_MAX_TIER,
  },
  firepower: {
    id: 'firepower',
    name: 'FIREPOWER',
    desc: '+6% Base DMG per tier',
    baseCost: 25,
    maxTier: META_TALENT_MAX_TIER,
  },
  greed: {
    id: 'greed',
    name: 'GREED',
    desc: '+15 Start Cash · +10% Kill Cash',
    baseCost: 20,
    maxTier: META_TALENT_MAX_TIER,
  },
  surge: {
    id: 'surge',
    name: 'SURGE',
    desc: '+12% Starting Overdrive Energy',
    baseCost: 25,
    maxTier: META_TALENT_MAX_TIER,
  },
};

export function metaTalentCost(id: MetaTalentId, tier: number): number {
  return Math.round(META_TALENTS[id].baseCost * Math.pow(1.5, Math.max(0, tier)));
}

export const DEFAULT_META_TALENTS: MetaTalents = {
  vitality: 0,
  firepower: 0,
  greed: 0,
  surge: 0,
};
