export interface Vec2 {
  x: number;
  y: number;
}

export type GameMode = 'tournament' | 'endless';
export type RoomVisibility = 'solo' | 'coop';
export type RoomPhase = 'lobby' | 'playing' | 'shop' | 'paused' | 'over' | 'victory';
export type WeaponId = 'hands' | 'sidearm' | 'shotgun' | 'rifle' | 'railgun' | 'launcher';
export type WeaponUpgradeStat = 'damage' | 'rate' | 'mag';
export type EnemyType = 'infected' | 'brute' | 'spitter' | 'dasher' | 'boss' | 'apex';
export type PickupType = 'medkit' | 'ammo';
export type FloorPattern = 'grid' | 'plates' | 'circuit' | 'hex' | 'hazard';
export type RigId = 'edgerunner' | 'vanguard' | 'netrunner';
export type HazardType = 'laser_gate' | 'overdrive_pad';
export type HazardPhase = 'idle' | 'warning' | 'active';
export type MetaTalentId = 'vitality' | 'firepower' | 'greed' | 'surge';
export type MetaTalents = Record<MetaTalentId, number>;

export interface InputCommand {
  seq: number;
  moveX: number;
  moveY: number;
  aimAngle: number;
  firing: boolean;
  dash: boolean;
  overdrive: boolean;
  weaponId?: WeaponId;
}

export interface WeaponUpgradeState {
  damage: number;
  rate: number;
  mag: number;
}

export interface PlayerState {
  id: string;
  name: string;
  rigId: RigId;
  color: string;
  x: number;
  y: number;
  r: number;
  angle: number;
  walk: number;
  moving: boolean;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  energy: number;
  maxEnergy: number;
  overdrive: number;
  overdriveDuration: number;
  cash: number;
  xp: number;
  xpNext: number;
  level: number;
  damageMul: number;
  rateMul: number;
  speedMul: number;
  critChance: number;
  blastMul: number;
  coreMagnetMul: number;
  coreEnergyMul: number;
  staminaRegenMul: number;
  weaponId: WeaponId;
  unlockedWeapons: WeaponId[];
  ammo: Record<WeaponId, number>;
  weaponUpgrades: Record<WeaponId, WeaponUpgradeState>;
  shopTiers: Record<string, number>;
  invuln: number;
  dashCd: number;
  alive: boolean;
  reviveProgress: number;
  ready: boolean;
  kills: number;
  lastAckSeq: number;
}

export interface EnemyState {
  id: number;
  type: EnemyType;
  name?: string;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  speed: number;
  hit: number;
  phase: number;
  telegraph: number;
  fireCd: number;
  chargeCd: number;
  dashTime: number;
  dashAngle: number;
  enraged: boolean;
  laserAngle?: number;
  laserTelegraph?: number;
  laserActive?: number;
}

export interface BulletState {
  id: number;
  ownerId: string;
  fromEnemy: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  damage: number;
  color: string;
  overdrive: boolean;
  weaponId?: WeaponId;
  pierce?: number;
  blastRadius?: number;
  crit?: boolean;
}

export interface BarrelState {
  id: number;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  hit: number;
  detonating: boolean;
  fuse: number;
}

export interface CoreState {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  life: number;
  maxLife: number;
  pulse: number;
}

export interface PickupState {
  id: number;
  type: PickupType;
  x: number;
  y: number;
  amount: number;
  life: number;
  maxLife: number;
  pulse: number;
}

export interface ObstacleRect {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NormalizedRect {
  nx: number;
  ny: number;
  nw: number;
  nh: number;
}

export interface MapLayoutDef {
  id: string;
  name: string;
  floorPattern: FloorPattern;
  pillars: readonly NormalizedRect[];
}

export interface ShockwaveState {
  id: number;
  x: number;
  y: number;
  r: number;
  maxR: number;
  t: number;
  maxT: number;
  color: string;
}

export interface HazardState {
  id: number;
  type: HazardType;
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  r: number;
  phase: HazardPhase;
  timer: number;
}

export type SimEventType =
  | 'shot'
  | 'hit'
  | 'explosion'
  | 'overdrive'
  | 'pickup'
  | 'levelup'
  | 'boss_spawn'
  | 'boss_enrage'
  | 'wave_clear'
  | 'player_down'
  | 'revive'
  | 'dash';

export interface SimEvent {
  type: SimEventType;
  x: number;
  y: number;
  playerId?: string;
  weaponId?: WeaponId;
  pickupType?: PickupType | 'core';
  value?: number;
  color?: string;
  text?: string;
}

export interface RunStats {
  shots: number;
  hits: number;
  dmgDealt: number;
  dmgTaken: number;
  cashEarned: number;
  cashSpent: number;
  upgrades: number;
  barrelsDetonated: number;
  overdrivesUsed: number;
  bossesDefeated: number;
  totalKills: number;
  maxCombo: number;
}

export interface WorldSnapshot {
  tick: number;
  time: number;
  mode: GameMode;
  phase: RoomPhase;
  wave: number;
  totalSectors: number;
  sectorName: string;
  mapName: string;
  floorPattern: FloorPattern;
  accent: string;
  spawnLeft: number;
  combo: number;
  comboTimer: number;
  arenaWidth: number;
  arenaHeight: number;
  players: PlayerState[];
  enemies: EnemyState[];
  bullets: BulletState[];
  barrels: BarrelState[];
  cores: CoreState[];
  pickups: PickupState[];
  obstacles: ObstacleRect[];
  hazards: HazardState[];
  shockwaves: ShockwaveState[];
  stats: RunStats;
}

export interface RunSummary {
  mode: GameMode;
  victory: boolean;
  wave: number;
  kills: number;
  score: number;
  durationSec: number;
  shardsEarned: number;
  players: {
    id: string;
    name: string;
    kills: number;
    level: number;
    hp: number;
  }[];
  stats: RunStats;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  mode: GameMode;
  wave: number;
  kills: number;
  score: number;
  durationSec: number;
  players: number;
  createdAt: string;
}

export interface PublicRoomInfo {
  code: string;
  hostName: string;
  mode: GameMode;
  wave: number;
  players: number;
  maxPlayers: number;
  phase: RoomPhase;
}
