export const WEAPONS = [
  { id: 'hands', key: '1', name: 'MANTIS FISTS', fireRate: 500, damageMul: 1, spread: 0, pellets: 1, speed: 0, maxAmmo: Infinity, color: '#00f5d4' },
  { id: 'sidearm', key: '2', name: 'NEON-9 SIDEARM', fireRate: 330, damageMul: 1, spread: 0.055, pellets: 1, speed: 560, maxAmmo: 48, color: '#00f5d4' },
  { id: 'shotgun', key: '3', name: 'CHROME SCATTER', fireRate: 620, damageMul: 0.65, spread: 0.34, pellets: 5, speed: 520, maxAmmo: 24, color: '#ff2a85' },
  { id: 'rifle', key: '4', name: 'SYNTH-PULSE SMG', fireRate: 145, damageMul: 0.85, spread: 0.04, pellets: 1, speed: 680, maxAmmo: 90, color: '#38e8ff' },
  { id: 'railgun', key: '5', name: 'ARC RAIL-LANCE', fireRate: 780, damageMul: 2.6, spread: 0.008, pellets: 1, speed: 960, pierce: 3, maxAmmo: 16, color: '#c98cff' },
  { id: 'launcher', key: '6', name: 'THERMITE PLASMA', fireRate: 860, damageMul: 2.1, spread: 0.03, pellets: 1, speed: 420, blastRadius: 72, maxAmmo: 14, color: '#ff6d38' },
];

export const SECTORS = [
  { name: 'NEON SLUMS', count: 6, bruteChance: 0, spitterChance: 0, dasherChance: 0, boss: false, spawnDelay: 0.95, accent: '#00f5d4', barrels: 2 },
  { name: 'MAGLEV YARD', count: 8, bruteChance: 0.15, spitterChance: 0.2, dasherChance: 0, boss: false, spawnDelay: 0.85, accent: '#fee440', barrels: 3 },
  { name: 'SYNTH REACTOR', count: 10, bruteChance: 0.25, spitterChance: 0.22, dasherChance: 0.18, boss: false, spawnDelay: 0.78, accent: '#00bbf9', barrels: 3 },
  { name: 'BIO-AUGMENT LAB', count: 12, bruteChance: 0.3, spitterChance: 0.25, dasherChance: 0.22, boss: false, spawnDelay: 0.72, accent: '#a7eb72', barrels: 4 },
  { name: 'CORP FIREWALL', count: 13, bruteChance: 0.35, spitterChance: 0.24, dasherChance: 0.24, boss: true, spawnDelay: 0.68, accent: '#ff2a85', barrels: 4 },
  { name: 'CRYO SERVER', count: 15, bruteChance: 0.36, spitterChance: 0.26, dasherChance: 0.26, boss: false, spawnDelay: 0.62, accent: '#58e8ff', barrels: 4 },
  { name: 'CHROME FOUNDRY', count: 16, bruteChance: 0.38, spitterChance: 0.26, dasherChance: 0.28, boss: false, spawnDelay: 0.58, accent: '#ff7b38', barrels: 5 },
  { name: 'BLACKNET NEXUS', count: 18, bruteChance: 0.4, spitterChance: 0.28, dasherChance: 0.28, boss: false, spawnDelay: 0.54, accent: '#b975ff', barrels: 5 },
  { name: 'ORBITAL RING', count: 20, bruteChance: 0.42, spitterChance: 0.28, dasherChance: 0.3, boss: false, spawnDelay: 0.5, accent: '#ff477e', barrels: 5 },
  { name: 'MEGACORP SPIRE', count: 22, bruteChance: 0.45, spitterChance: 0.25, dasherChance: 0.3, boss: true, spawnDelay: 0.46, accent: '#ff2a85', barrels: 6 },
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
  { id: 'hands', icon: '✦', name: 'MANTIS FISTS [1]', desc: () => 'Built-in cyber-blades. Always unlocked — mod DMG & speed.', cost: 0, repeatable: false, isWeapon: true },
  { id: 'sidearm', icon: '⌁', name: 'NEON-9 SIDEARM [2]', desc: () => 'Smart-linked cyber pistol. Crisp range & recoil.', cost: 40, repeatable: false, isWeapon: true },
  { id: 'shotgun', icon: '❖', name: 'CHROME SCATTER [3]', desc: () => '5-pellet flechette burst for tight alleys.', cost: 85, repeatable: false, isWeapon: true },
  { id: 'rifle', icon: '⚡', name: 'SYNTH-PULSE SMG [4]', desc: () => 'High-RPM neon pulse carbine.', cost: 115, repeatable: false, isWeapon: true },
  { id: 'railgun', icon: '⟁', name: 'ARC RAIL-LANCE [5]', desc: () => 'Hyper-velocity rail beam. Pierces up to 3 targets.', cost: 165, repeatable: false, isWeapon: true },
  { id: 'launcher', icon: '◉', name: 'THERMITE PLASMA [6]', desc: () => 'Heavy plasma orb with neon AoE detonation.', cost: 210, repeatable: false, isWeapon: true },
  { id: 'damage', icon: '✹', name: 'TITANIUM FISTWARE', val: t => 35 + t * 10, desc: v => `Boost all weapon & melee damage by ${v}%.`, cost: 55, repeatable: true },
  { id: 'crit', icon: '◈', name: 'CYBER-OPTICS', val: t => Math.min(45, 12 + t * 6), desc: v => `${v}% chance to land 2x Critical Hits.`, cost: 70, repeatable: true },
  { id: 'rapid', icon: '⟡', name: 'OVERCLOCK SERVOS', val: t => Math.min(45, 22 + t * 5), desc: v => `Fire ${v}% faster across all cyber-weapons.`, cost: 60, repeatable: true },
  { id: 'blast', icon: '✸', name: 'THERMITE CORE', val: t => 20 + t * 10, desc: v => `Boost barrel & plasma blast AoE/dmg by ${v}%.`, cost: 65, repeatable: true },
  { id: 'magnet', icon: '◎', name: 'NEURAL MAGNET', val: t => 35 + t * 20, desc: v => `Pull Energy Cores ${v}% farther & gain +15% energy.`, cost: 50, repeatable: true },
  { id: 'speed', icon: '»', name: 'CHROME KINETICS', val: t => 12 + t * 4, desc: v => `Move ${v}% faster through corp firezones.`, cost: 45, repeatable: true },
  { id: 'stamina', icon: '⇪', name: 'SYNTH-ADRENALINE', val: t => 25 + t * 10, desc: v => `Regenerate stamina ${v}% faster for cyber-dashes.`, cost: 55, repeatable: true },
  { id: 'health', icon: '♥', name: 'NANO-STIM', val: t => 35 + t * 10, desc: v => `Inject ${v} HP via trauma nanites.`, cost: 35, repeatable: true },
  { id: 'maxhealth', icon: '✚', name: 'SUBDERMAL ARMOR', val: t => 25 + t * 10, desc: v => `Add ${v} max health and restore it.`, cost: 75, repeatable: true },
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

export const PICKUP_CONFIG = {
  medkit: { heal: 28, radius: 13, life: 18 },
  ammo: { refillPct: 0.45, energyBonus: 10, radius: 13, life: 18 },
  spawnInterval: 9.5,
  maxOnMap: 4,
  magnetRadius: 85,
  collectRadius: 24,
  edgePad: 64,
};

// Normalized [0..1] pillar rects (cx, cy, w, h) keep center & outer spawn edges clear
export const MAP_LAYOUTS = [
  {
    id: 'quad-pillars',
    name: 'QUADRANT PILLARS',
    floorPattern: 'grid',
    pillars: [
      { cx: 0.28, cy: 0.30, w: 0.052, h: 0.095 },
      { cx: 0.72, cy: 0.30, w: 0.052, h: 0.095 },
      { cx: 0.28, cy: 0.70, w: 0.052, h: 0.095 },
      { cx: 0.72, cy: 0.70, w: 0.052, h: 0.095 },
    ],
  },
  {
    id: 'cargo-lanes',
    name: 'CARGO CORRIDORS',
    floorPattern: 'plates',
    pillars: [
      { cx: 0.32, cy: 0.50, w: 0.048, h: 0.22 },
      { cx: 0.68, cy: 0.50, w: 0.048, h: 0.22 },
      { cx: 0.50, cy: 0.22, w: 0.12, h: 0.065 },
      { cx: 0.50, cy: 0.78, w: 0.12, h: 0.065 },
    ],
  },
  {
    id: 'reactor-ring',
    name: 'REACTOR PYLONS',
    floorPattern: 'circuit',
    pillars: [
      { cx: 0.36, cy: 0.34, w: 0.055, h: 0.095 },
      { cx: 0.64, cy: 0.34, w: 0.055, h: 0.095 },
      { cx: 0.36, cy: 0.66, w: 0.055, h: 0.095 },
      { cx: 0.64, cy: 0.66, w: 0.055, h: 0.095 },
      { cx: 0.18, cy: 0.50, w: 0.045, h: 0.14 },
      { cx: 0.82, cy: 0.50, w: 0.045, h: 0.14 },
    ],
  },
  {
    id: 'bio-chambers',
    name: 'CONTAINMENT VATS',
    floorPattern: 'hex',
    pillars: [
      { cx: 0.25, cy: 0.26, w: 0.09, h: 0.075 },
      { cx: 0.75, cy: 0.74, w: 0.09, h: 0.075 },
      { cx: 0.75, cy: 0.26, w: 0.055, h: 0.13 },
      { cx: 0.25, cy: 0.74, w: 0.055, h: 0.13 },
    ],
  },
  {
    id: 'security-bastion',
    name: 'SECURITY BASTION',
    floorPattern: 'hazard',
    pillars: [
      { cx: 0.24, cy: 0.32, w: 0.052, h: 0.11 },
      { cx: 0.76, cy: 0.32, w: 0.052, h: 0.11 },
      { cx: 0.24, cy: 0.68, w: 0.052, h: 0.11 },
      { cx: 0.76, cy: 0.68, w: 0.052, h: 0.11 },
      { cx: 0.50, cy: 0.20, w: 0.08, h: 0.065 },
      { cx: 0.50, cy: 0.80, w: 0.08, h: 0.065 },
    ],
  },
  {
    id: 'cryo-split',
    name: 'CRYO BULKHEADS',
    floorPattern: 'grid',
    pillars: [
      { cx: 0.34, cy: 0.28, w: 0.13, h: 0.068 },
      { cx: 0.66, cy: 0.72, w: 0.13, h: 0.068 },
      { cx: 0.22, cy: 0.62, w: 0.05, h: 0.14 },
      { cx: 0.78, cy: 0.38, w: 0.05, h: 0.14 },
    ],
  },
  {
    id: 'foundry-cross',
    name: 'FOUNDRY ANVILS',
    floorPattern: 'hazard',
    pillars: [
      { cx: 0.20, cy: 0.26, w: 0.06, h: 0.10 },
      { cx: 0.80, cy: 0.26, w: 0.06, h: 0.10 },
      { cx: 0.20, cy: 0.74, w: 0.06, h: 0.10 },
      { cx: 0.80, cy: 0.74, w: 0.06, h: 0.10 },
      { cx: 0.38, cy: 0.50, w: 0.05, h: 0.16 },
      { cx: 0.62, cy: 0.50, w: 0.05, h: 0.16 },
    ],
  },
  {
    id: 'nexus-nodes',
    name: 'DATA MONOLITHS',
    floorPattern: 'circuit',
    pillars: [
      { cx: 0.26, cy: 0.50, w: 0.05, h: 0.13 },
      { cx: 0.74, cy: 0.50, w: 0.05, h: 0.13 },
      { cx: 0.42, cy: 0.24, w: 0.075, h: 0.075 },
      { cx: 0.58, cy: 0.24, w: 0.075, h: 0.075 },
      { cx: 0.42, cy: 0.76, w: 0.075, h: 0.075 },
      { cx: 0.58, cy: 0.76, w: 0.075, h: 0.075 },
    ],
  },
  {
    id: 'quarantine-maze',
    name: 'QUARANTINE CHOKES',
    floorPattern: 'plates',
    pillars: [
      { cx: 0.28, cy: 0.28, w: 0.11, h: 0.068 },
      { cx: 0.72, cy: 0.28, w: 0.11, h: 0.068 },
      { cx: 0.28, cy: 0.72, w: 0.11, h: 0.068 },
      { cx: 0.72, cy: 0.72, w: 0.11, h: 0.068 },
      { cx: 0.50, cy: 0.34, w: 0.048, h: 0.11 },
      { cx: 0.50, cy: 0.66, w: 0.048, h: 0.11 },
    ],
  },
  {
    id: 'command-citadel',
    name: 'COMMAND CITADEL',
    floorPattern: 'hex',
    pillars: [
      { cx: 0.24, cy: 0.28, w: 0.056, h: 0.105 },
      { cx: 0.76, cy: 0.28, w: 0.056, h: 0.105 },
      { cx: 0.24, cy: 0.72, w: 0.056, h: 0.105 },
      { cx: 0.76, cy: 0.72, w: 0.056, h: 0.105 },
      { cx: 0.50, cy: 0.20, w: 0.10, h: 0.062 },
      { cx: 0.50, cy: 0.80, w: 0.10, h: 0.062 },
      { cx: 0.18, cy: 0.50, w: 0.048, h: 0.13 },
      { cx: 0.82, cy: 0.50, w: 0.048, h: 0.13 },
    ],
  },
];
