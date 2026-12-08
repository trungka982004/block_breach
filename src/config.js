export const WEAPONS = [
  { id: 'hands', key: '1', name: 'BARE HANDS', fireRate: 500, damageMul: 1, spread: 0, pellets: 1, speed: 0, color: '#ffd081' },
  { id: 'sidearm', key: '2', name: 'SERVICE PISTOL', fireRate: 330, damageMul: 1, spread: 0.055, pellets: 1, speed: 560, color: '#ffd081' },
  { id: 'shotgun', key: '3', name: 'SCATTERGUN', fireRate: 620, damageMul: 0.65, spread: 0.34, pellets: 5, speed: 520, color: '#ff9a3d' },
  { id: 'rifle', key: '4', name: 'PULSE RIFLE', fireRate: 145, damageMul: 0.85, spread: 0.04, pellets: 1, speed: 680, color: '#73e8ff' },
];

export const SECTORS = [
  { name: 'PERIMETER BREACH', count: 6, bruteChance: 0, spitterChance: 0, dasherChance: 0, boss: false, spawnDelay: 0.95, accent: '#ff6038', barrels: 2 },
  { name: 'CARGO BAY', count: 8, bruteChance: 0.15, spitterChance: 0.2, dasherChance: 0, boss: false, spawnDelay: 0.85, accent: '#e6a132', barrels: 3 },
  { name: 'REACTOR CORE', count: 10, bruteChance: 0.25, spitterChance: 0.22, dasherChance: 0.18, boss: false, spawnDelay: 0.75, accent: '#38b6ff', barrels: 3 },
  { name: 'BIO LAB', count: 12, bruteChance: 0.35, spitterChance: 0.25, dasherChance: 0.24, boss: false, spawnDelay: 0.65, accent: '#a7eb72', barrels: 4 },
  { name: 'COMMAND DECK', count: 14, bruteChance: 0.45, spitterChance: 0.22, dasherChance: 0.24, boss: true, spawnDelay: 0.55, accent: '#ff476f', barrels: 4 },
];

export const ENEMY_CONFIG = {
  spitter: {
    speed: 54,
    hpBase: 2,
    rangeMin: 185,
    rangeMax: 255,
    fireCd: 2.1,
    projSpeed: 245,
    projDmg: 12,
    reward: 12,
    xp: 24,
  },
  dasher: {
    speed: 78,
    hpBase: 2,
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
    hpBase: 42,
    fireCd: 1.7,
    chargeCd: 4.5,
    contactDmg: 22,
    reward: 80,
    xp: 120,
  },
};

export const COMBO_CONFIG = {
  window: 2.8,
  maxMul: 2.5,
  step: 0.15,
};

export const SHOP_ITEMS = [
  { id: 'sidearm', icon: '⌁', name: 'SIDEARM [2]', desc: () => 'A reliable pistol. Finally, a little reach.', cost: 40, repeatable: false },
  { id: 'shotgun', icon: '❖', name: 'SCATTERGUN [3]', desc: () => '5-pellet spread blast for tight crowds.', cost: 85, repeatable: false },
  { id: 'rifle', icon: '⚡', name: 'PULSE RIFLE [4]', desc: () => 'High-velocity rapid-fire energy rifle.', cost: 115, repeatable: false },
  { id: 'damage', icon: '✹', name: 'HARDER HITS', val: t => 35 + t * 10, desc: v => `Increase all weapon damage by ${v}%.`, cost: 55, repeatable: true },
  { id: 'health', icon: '♥', name: 'FIELD DRESSING', val: t => 35 + t * 10, desc: v => `Restore ${v} health.`, cost: 35, repeatable: true },
  { id: 'speed', icon: '»', name: 'LIGHT FOOTED', val: t => 12 + t * 4, desc: v => `Move ${v}% faster. Don’t get cornered.`, cost: 45, repeatable: true },
  { id: 'rapid', icon: '⟡', name: 'QUICK HANDS', val: t => Math.min(45, 22 + t * 5), desc: v => `Fire ${v}% faster with every weapon.`, cost: 60, repeatable: true },
  { id: 'maxhealth', icon: '✚', name: 'EXTRA PLATING', val: t => 25 + t * 10, desc: v => `Add ${v} max health and restore it.`, cost: 75, repeatable: true },
];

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
  magnetRadius: 115,
  collectRadius: 24,
  coreLife: 11,
};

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
};
