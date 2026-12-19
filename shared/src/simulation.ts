import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BARREL_CONFIG,
  COMBO_CONFIG,
  ENEMY_CONFIG,
  MAP_LAYOUTS,
  MAX_PLAYERS,
  META_TALENT_MAX_TIER,
  OVERDRIVE_CONFIG,
  PICKUP_CONFIG,
  PLAYER_COLORS,
  REVIVE_CONFIG,
  RIGS,
  SECTORS,
  SHOP_ITEMS,
  WEAPON_MAP,
  WEAPON_MOD_MAX_TIER,
  shopCost,
  weaponUpgradeCost,
} from './constants.js';
import {
  buildObstaclesFromLayout,
  circleIntersectsRect,
  clampToArena,
  resolveObstacles,
} from './physics.js';
import type {
  BarrelState,
  BulletState,
  CoreState,
  EnemyState,
  EnemyType,
  FloorPattern,
  GameMode,
  HazardState,
  InputCommand,
  MetaTalents,
  ObstacleRect,
  PickupState,
  PickupType,
  PlayerState,
  RigId,
  RoomPhase,
  RunStats,
  RunSummary,
  ShockwaveState,
  SimEvent,
  WeaponId,
  WeaponUpgradeStat,
  WorldSnapshot,
} from './types.js';

export interface SimulationOptions {
  mode?: GameMode;
  seed?: number;
  arenaWidth?: number;
  arenaHeight?: number;
}

function createEmptyStats(): RunStats {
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
    bossesDefeated: 0,
    totalKills: 0,
    maxCombo: 0,
  };
}

function clampMeta(meta?: Partial<MetaTalents>): MetaTalents {
  const clampTier = (v: unknown): number =>
    typeof v === 'number' && Number.isFinite(v)
      ? Math.max(0, Math.min(META_TALENT_MAX_TIER, Math.floor(v)))
      : 0;
  return {
    vitality: clampTier(meta?.vitality),
    firepower: clampTier(meta?.firepower),
    greed: clampTier(meta?.greed),
    surge: clampTier(meta?.surge),
  };
}

function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-8) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function createDefaultAmmo(): Record<WeaponId, number> {
  return {
    hands: 0,
    sidearm: WEAPON_MAP.sidearm.maxAmmo,
    shotgun: WEAPON_MAP.shotgun.maxAmmo,
    rifle: WEAPON_MAP.rifle.maxAmmo,
    railgun: WEAPON_MAP.railgun.maxAmmo,
    launcher: WEAPON_MAP.launcher.maxAmmo,
  };
}

function createDefaultWeaponUpgrades(): PlayerState['weaponUpgrades'] {
  return {
    hands: { damage: 0, rate: 0, mag: 0 },
    sidearm: { damage: 0, rate: 0, mag: 0 },
    shotgun: { damage: 0, rate: 0, mag: 0 },
    rifle: { damage: 0, rate: 0, mag: 0 },
    railgun: { damage: 0, rate: 0, mag: 0 },
    launcher: { damage: 0, rate: 0, mag: 0 },
  };
}

export class GameSimulation {
  public tick = 0;
  public time = 0;
  public mode: GameMode;
  public phase: RoomPhase = 'lobby';
  public wave = 0;
  public sectorName: string = SECTORS[0].name;
  public mapName: string = MAP_LAYOUTS[0].name;
  public floorPattern: FloorPattern = MAP_LAYOUTS[0].floorPattern;
  public accent: string = SECTORS[0].accent;
  public spawnLeft = 0;
  public spawnTimer = 0;
  public combo = 0;
  public comboTimer = 0;
  public readonly arenaWidth: number;
  public readonly arenaHeight: number;

  public players: Map<string, PlayerState> = new Map();
  public enemies: EnemyState[] = [];
  public bullets: BulletState[] = [];
  public barrels: BarrelState[] = [];
  public cores: CoreState[] = [];
  public pickups: PickupState[] = [];
  public obstacles: ObstacleRect[] = [];
  public hazards: HazardState[] = [];
  public shockwaves: ShockwaveState[] = [];
  public stats: RunStats = createEmptyStats();

  private rngState: number;
  private nextEntityId = 1;
  private playerMeta: Map<string, MetaTalents> = new Map();
  private inputs: Map<string, InputCommand> = new Map();
  private fireCooldowns: Map<string, number> = new Map();
  private pendingDash: Set<string> = new Set();
  private pendingOverdrive: Set<string> = new Set();
  private bulletHitTargets: Map<number, Set<string>> = new Map();
  private events: SimEvent[] = [];

  constructor(options: SimulationOptions = {}) {
    this.mode = options.mode ?? 'tournament';
    this.arenaWidth = options.arenaWidth ?? ARENA_WIDTH;
    this.arenaHeight = options.arenaHeight ?? ARENA_HEIGHT;
    this.rngState = (options.seed ?? ((Date.now() ^ 0x9e3779b9) >>> 0)) || 1;
  }

  private rand(): number {
    let t = (this.rngState += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private emit(ev: SimEvent): void {
    this.events.push(ev);
  }

  private getSpawnPosition(index: number): { x: number; y: number } {
    const cx = this.arenaWidth / 2;
    const cy = this.arenaHeight / 2;
    const offsets = [
      { dx: 0, dy: 0 },
      { dx: -36, dy: 24 },
      { dx: 36, dy: 24 },
      { dx: 0, dy: -34 },
    ];
    const off = offsets[index % offsets.length];
    const pos = { x: cx + off.dx, y: cy + off.dy };
    resolveObstacles(pos, 14, this.obstacles);
    clampToArena(pos, 14, this.arenaWidth, this.arenaHeight);
    return pos;
  }

  public addPlayer(
    id: string,
    name = '',
    rigId: RigId = 'edgerunner',
    meta?: Partial<MetaTalents>,
  ): PlayerState | null {
    const existing = this.players.get(id);
    if (existing) return existing;
    if (this.players.size >= MAX_PLAYERS) return null;

    const index = this.players.size;
    const color = PLAYER_COLORS[index % PLAYER_COLORS.length];
    const pos = this.getSpawnPosition(index);
    const rig = RIGS[rigId] ?? RIGS.edgerunner;
    const cleanMeta = clampMeta(meta);
    const maxHp = rig.maxHp + 10 * cleanMeta.vitality;

    const player: PlayerState = {
      id,
      name: name.trim() || `RUNNER ${index + 1}`,
      rigId: rig.id,
      color,
      x: pos.x,
      y: pos.y,
      r: 14,
      angle: 0,
      walk: 0,
      moving: false,
      hp: maxHp,
      maxHp,
      stamina: 100,
      maxStamina: 100,
      energy: Math.min(OVERDRIVE_CONFIG.maxEnergy, 12 * cleanMeta.surge),
      maxEnergy: OVERDRIVE_CONFIG.maxEnergy,
      overdrive: 0,
      overdriveDuration: rig.overdriveDuration,
      cash: 15 * cleanMeta.greed,
      xp: 0,
      xpNext: 60,
      level: 1,
      damageMul: rig.damageMul * (1 + 0.06 * cleanMeta.firepower),
      rateMul: rig.rateMul,
      speedMul: rig.speedMul,
      critChance: 0,
      blastMul: rig.blastMul,
      coreMagnetMul: 1,
      coreEnergyMul: rig.coreEnergyMul,
      staminaRegenMul: rig.staminaRegenMul,
      weaponId: 'hands',
      unlockedWeapons: ['hands'],
      ammo: createDefaultAmmo(),
      weaponUpgrades: createDefaultWeaponUpgrades(),
      shopTiers: {},
      invuln: 0,
      dashCd: 0,
      alive: true,
      reviveProgress: 0,
      ready: false,
      kills: 0,
      lastAckSeq: 0,
    };

    this.players.set(id, player);
    this.playerMeta.set(id, cleanMeta);
    this.fireCooldowns.set(id, 0);
    return player;
  }

  public removePlayer(id: string): boolean {
    if (!this.players.has(id)) return false;
    this.players.delete(id);
    this.playerMeta.delete(id);
    this.inputs.delete(id);
    this.fireCooldowns.delete(id);
    this.pendingDash.delete(id);
    this.pendingOverdrive.delete(id);

    if (this.players.size > 0) {
      if (this.phase === 'playing' && this.getAlivePlayers().length === 0) {
        this.phase = 'over';
      } else if (this.phase === 'shop' && this.areAllPlayersReady()) {
        this.startWave();
      }
    }
    return true;
  }

  public start(mode?: GameMode): SimEvent[] {
    if (mode) this.mode = mode;
    if (this.phase === 'lobby' || this.phase === 'over' || this.phase === 'victory' || this.wave === 0) {
      return this.restart(this.mode);
    }
    return [];
  }

  public restart(mode?: GameMode): SimEvent[] {
    if (mode) this.mode = mode;
    this.events = [];
    this.tick = 0;
    this.time = 0;
    this.wave = 0;
    this.spawnLeft = 0;
    this.spawnTimer = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.enemies = [];
    this.bullets = [];
    this.barrels = [];
    this.cores = [];
    this.pickups = [];
    this.obstacles = [];
    this.hazards = [];
    this.shockwaves = [];
    this.stats = createEmptyStats();
    this.inputs.clear();
    this.pendingDash.clear();
    this.pendingOverdrive.clear();
    this.bulletHitTargets.clear();

    let idx = 0;
    for (const p of this.players.values()) {
      const pos = this.getSpawnPosition(idx++);
      const rig = RIGS[p.rigId] ?? RIGS.edgerunner;
      const meta = this.playerMeta.get(p.id) ?? clampMeta();
      const maxHp = rig.maxHp + 10 * meta.vitality;
      p.rigId = rig.id;
      p.x = pos.x;
      p.y = pos.y;
      p.angle = 0;
      p.walk = 0;
      p.moving = false;
      p.hp = maxHp;
      p.maxHp = maxHp;
      p.stamina = 100;
      p.maxStamina = 100;
      p.energy = Math.min(OVERDRIVE_CONFIG.maxEnergy, 12 * meta.surge);
      p.maxEnergy = OVERDRIVE_CONFIG.maxEnergy;
      p.overdrive = 0;
      p.overdriveDuration = rig.overdriveDuration;
      p.cash = 15 * meta.greed;
      p.xp = 0;
      p.xpNext = 60;
      p.level = 1;
      p.damageMul = rig.damageMul * (1 + 0.06 * meta.firepower);
      p.rateMul = rig.rateMul;
      p.speedMul = rig.speedMul;
      p.critChance = 0;
      p.blastMul = rig.blastMul;
      p.coreMagnetMul = 1;
      p.coreEnergyMul = rig.coreEnergyMul;
      p.staminaRegenMul = rig.staminaRegenMul;
      p.weaponId = 'hands';
      p.unlockedWeapons = ['hands'];
      p.ammo = createDefaultAmmo();
      p.weaponUpgrades = createDefaultWeaponUpgrades();
      p.shopTiers = {};
      p.invuln = 0;
      p.dashCd = 0;
      p.alive = true;
      p.reviveProgress = 0;
      p.ready = false;
      p.kills = 0;
      this.fireCooldowns.set(p.id, 0);
    }

    this.startWave();
    return [...this.events];
  }

  public togglePause(): RoomPhase {
    if (this.phase === 'playing') {
      this.phase = 'paused';
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
    }
    return this.phase;
  }

  public applyInput(playerId: string, cmd: InputCommand): void {
    const p = this.players.get(playerId);
    if (!p) return;

    if (cmd.seq >= p.lastAckSeq) {
      p.lastAckSeq = cmd.seq;
    }

    this.inputs.set(playerId, cmd);

    if (cmd.dash) {
      this.pendingDash.add(playerId);
    }
    if (cmd.overdrive) {
      this.pendingOverdrive.add(playerId);
    }
    if (cmd.weaponId && p.unlockedWeapons.includes(cmd.weaponId)) {
      p.weaponId = cmd.weaponId;
    }
  }

  public getWeaponMaxAmmo(player: PlayerState, weaponId: WeaponId): number {
    const base = WEAPON_MAP[weaponId].maxAmmo;
    if (base <= 0) return 0;
    const magTier = player.weaponUpgrades[weaponId]?.mag ?? 0;
    return Math.round(base * (1 + magTier * 0.25));
  }

  public buyShopItem(playerId: string, itemId: string): boolean {
    if (this.phase !== 'shop') return false;
    const p = this.players.get(playerId);
    if (!p) return false;

    const item = SHOP_ITEMS.find(x => x.id === itemId);
    if (!item) return false;

    const tier = p.shopTiers[itemId] ?? 0;
    if (!item.repeatable && tier > 0) return false;

    const cost = shopCost(item, tier);
    if (p.cash < cost) return false;

    p.cash -= cost;
    this.stats.cashSpent += cost;
    this.stats.upgrades++;
    p.shopTiers[itemId] = tier + 1;

    const val = item.val ? item.val(tier) : 0;
    switch (item.id) {
      case 'sidearm':
      case 'shotgun':
      case 'rifle':
      case 'railgun':
      case 'launcher': {
        const wid = item.id as WeaponId;
        if (!p.unlockedWeapons.includes(wid)) {
          p.unlockedWeapons.push(wid);
        }
        p.weaponId = wid;
        p.ammo[wid] = this.getWeaponMaxAmmo(p, wid);
        break;
      }
      case 'damage':
        p.damageMul *= 1 + val / 100;
        break;
      case 'crit':
        p.critChance = val / 100;
        break;
      case 'blast':
        p.blastMul *= 1 + val / 100;
        break;
      case 'magnet':
        p.coreMagnetMul *= 1 + val / 100;
        p.coreEnergyMul *= 1.15;
        break;
      case 'stamina':
        p.staminaRegenMul *= 1 + val / 100;
        break;
      case 'health':
        p.hp = Math.min(p.maxHp, p.hp + val);
        p.alive = p.hp > 0;
        break;
      case 'speed':
        p.speedMul *= 1 + val / 100;
        break;
      case 'rapid':
        p.rateMul *= 1 - val / 100;
        break;
      case 'maxhealth':
        p.maxHp += val;
        p.hp += val;
        p.alive = true;
        break;
      default:
        return false;
    }

    return true;
  }

  public upgradeWeapon(playerId: string, weaponId: WeaponId, stat: WeaponUpgradeStat): boolean {
    if (this.phase !== 'shop') return false;
    const p = this.players.get(playerId);
    if (!p || !p.unlockedWeapons.includes(weaponId)) return false;
    if (stat === 'mag' && WEAPON_MAP[weaponId].maxAmmo <= 0) return false;

    const upg = p.weaponUpgrades[weaponId];
    if (!upg || upg[stat] >= WEAPON_MOD_MAX_TIER) return false;

    const cost = weaponUpgradeCost(upg[stat]);
    if (p.cash < cost) return false;

    p.cash -= cost;
    this.stats.cashSpent += cost;
    this.stats.upgrades++;
    upg[stat]++;

    if (stat === 'mag') {
      p.ammo[weaponId] = this.getWeaponMaxAmmo(p, weaponId);
    }

    return true;
  }

  public areAllPlayersReady(): boolean {
    if (this.players.size === 0) return false;
    for (const p of this.players.values()) {
      if (!p.ready) return false;
    }
    return true;
  }

  public nextWave(requesterId?: string, force = false): SimEvent[] {
    if (this.phase !== 'shop') return [];
    this.events = [];

    if (requesterId) {
      const p = this.players.get(requesterId);
      if (p) p.ready = true;
    }

    if (force || this.players.size <= 1 || this.areAllPlayersReady()) {
      this.startWave();
    }

    return [...this.events];
  }

  private getCoopScale(): number {
    return 1 + Math.max(0, this.players.size - 1) * 0.45;
  }

  private getBossType(): 'boss' | 'apex' | null {
    if (this.mode === 'tournament') {
      const sec = SECTORS[this.wave - 1];
      if (!sec?.boss) return null;
      return sec.bossType ?? 'boss';
    }
    if (this.wave > 0 && this.wave % 10 === 0) return 'apex';
    if (this.wave > 0 && this.wave % 5 === 0) return 'boss';
    return null;
  }

  private loadMapLayout(wave: number): void {
    const layoutIdx = (Math.max(1, wave) - 1) % MAP_LAYOUTS.length;
    const layout = MAP_LAYOUTS[layoutIdx];
    this.mapName = layout.name;
    this.floorPattern = layout.floorPattern;
    this.obstacles = buildObstaclesFromLayout(layout, this.arenaWidth, this.arenaHeight);
  }

  private startWave(): void {
    this.wave++;
    this.spawnTimer = 0;
    this.bullets = [];
    this.bulletHitTargets.clear();
    this.enemies = [];
    this.phase = 'playing';

    this.loadMapLayout(this.wave);

    let pIdx = 0;
    for (const p of this.players.values()) {
      p.ready = false;
      p.reviveProgress = 0;
      if (!p.alive) {
        p.alive = true;
        p.hp = Math.max(1, Math.ceil(p.maxHp * 0.5));
        const spawn = this.getSpawnPosition(pIdx);
        p.x = spawn.x;
        p.y = spawn.y;
      } else {
        resolveObstacles(p, p.r, this.obstacles);
        clampToArena(p, p.r, this.arenaWidth, this.arenaHeight);
      }
      pIdx++;
    }

    const coopScale = this.getCoopScale();
    if (this.mode === 'tournament') {
      const sec = SECTORS[Math.min(this.wave - 1, SECTORS.length - 1)];
      this.sectorName = sec.name;
      this.accent = sec.accent;
      this.spawnLeft = Math.round(sec.count * coopScale);
    } else {
      const sec = SECTORS[(this.wave - 1) % SECTORS.length];
      this.sectorName = `GRID WAVE ${String(this.wave).padStart(2, '0')}`;
      this.accent = sec.accent;
      this.spawnLeft = Math.round((4 + this.wave * 2) * coopScale);
    }

    this.spawnBarrels();
    this.spawnHazards();

    const bossType = this.getBossType();
    if (bossType) {
      this.spawnBoss(coopScale, bossType);
    }
  }

  private spawnHazards(): void {
    this.hazards = [];
    if (this.wave < 4) return;

    // 1 Overdrive Pad at an open spot
    const padCandidates = [
      { x: this.arenaWidth * 0.5, y: this.arenaHeight * 0.34 },
      { x: this.arenaWidth * 0.5, y: this.arenaHeight * 0.66 },
      { x: this.arenaWidth * 0.34, y: this.arenaHeight * 0.5 },
      { x: this.arenaWidth * 0.66, y: this.arenaHeight * 0.5 },
    ];
    let padPos = padCandidates[0];
    for (const c of padCandidates) {
      if (!this.obstacles.some(o => circleIntersectsRect(c.x, c.y, 40, o))) {
        padPos = c;
        break;
      }
    }
    this.hazards.push({
      id: this.nextEntityId++,
      type: 'overdrive_pad',
      x: Math.round(padPos.x),
      y: Math.round(padPos.y),
      r: 36,
      phase: 'active',
      timer: 0,
    });

    // 1-2 Laser Gates
    const gateCount = this.wave >= 7 ? 2 : 1;
    const gateDefs = [
      { x: this.arenaWidth * 0.32, y: this.arenaHeight * 0.14, x2: this.arenaWidth * 0.32, y2: this.arenaHeight * 0.36 },
      { x: this.arenaWidth * 0.68, y: this.arenaHeight * 0.64, x2: this.arenaWidth * 0.68, y2: this.arenaHeight * 0.86 },
    ];
    for (let i = 0; i < gateCount; i++) {
      const g = gateDefs[i];
      this.hazards.push({
        id: this.nextEntityId++,
        type: 'laser_gate',
        x: Math.round(g.x),
        y: Math.round(g.y),
        x2: Math.round(g.x2),
        y2: Math.round(g.y2),
        r: 10,
        phase: 'idle',
        timer: 2.0 + i * 0.8,
      });
    }
  }

  private spawnBarrels(): void {
    this.barrels = [];
    const count =
      this.mode === 'tournament'
        ? (SECTORS[Math.min(this.wave - 1, SECTORS.length - 1)]?.barrels ?? 3)
        : Math.min(6, 2 + Math.floor(this.wave / 2));

    const padX = Math.min(BARREL_CONFIG.edgePad, Math.max(36, this.arenaWidth * 0.2));
    const padY = Math.min(BARREL_CONFIG.edgePad, Math.max(36, this.arenaHeight * 0.2));

    for (let i = 0; i < count; i++) {
      let placed: { x: number; y: number } | null = null;
      for (let attempt = 0; attempt < 50; attempt++) {
        const x = padX + this.rand() * Math.max(1, this.arenaWidth - padX * 2);
        const y = padY + this.rand() * Math.max(1, this.arenaHeight - padY * 2);

        let tooCloseToPlayer = false;
        for (const p of this.players.values()) {
          if (Math.hypot(x - p.x, y - p.y) < BARREL_CONFIG.minSpawnDist) {
            tooCloseToPlayer = true;
            break;
          }
        }
        if (tooCloseToPlayer) continue;

        if (this.obstacles.some(o => circleIntersectsRect(x, y, BARREL_CONFIG.radius + 10, o))) {
          continue;
        }

        if (this.barrels.some(b => Math.hypot(x - b.x, y - b.y) < BARREL_CONFIG.minBarrelDist)) {
          continue;
        }

        placed = { x, y };
        break;
      }

      if (placed) {
        this.barrels.push({
          id: this.nextEntityId++,
          x: placed.x,
          y: placed.y,
          r: BARREL_CONFIG.radius,
          hp: BARREL_CONFIG.hp,
          maxHp: BARREL_CONFIG.hp,
          hit: 0,
          detonating: false,
          fuse: 0,
        });
      }
    }
  }

  private spawnBoss(coopScale: number, bossType: 'boss' | 'apex' = 'boss'): void {
    if (bossType === 'apex') {
      const cfg = ENEMY_CONFIG.apex;
      const hp = Math.round((cfg.hpBase + this.wave * 5) * coopScale);
      const apex: EnemyState = {
        id: this.nextEntityId++,
        type: 'apex',
        name: cfg.name,
        x: this.arenaWidth / 2,
        y: -32,
        r: cfg.radius,
        hp,
        maxHp: hp,
        speed: cfg.speed,
        hit: 0,
        phase: 0,
        telegraph: 0,
        fireCd: 1.1,
        chargeCd: cfg.laserCd,
        dashTime: 0,
        dashAngle: Math.PI / 2,
        enraged: false,
        laserAngle: Math.PI / 2,
        laserTelegraph: 0,
        laserActive: 0,
      };
      this.enemies.push(apex);
      this.emit({
        type: 'boss_spawn',
        x: apex.x,
        y: 36,
        color: '#00f5d4',
        text: `WARNING: ${cfg.name} DETECTED!`,
      });
      return;
    }

    const cfg = ENEMY_CONFIG.boss;
    const hp = Math.round((cfg.hpBase + this.wave * 4) * coopScale);
    const boss: EnemyState = {
      id: this.nextEntityId++,
      type: 'boss',
      name: cfg.name,
      x: this.arenaWidth / 2,
      y: -28,
      r: cfg.radius,
      hp,
      maxHp: hp,
      speed: cfg.speed,
      hit: 0,
      phase: 0,
      telegraph: 0,
      fireCd: 1.2,
      chargeCd: cfg.chargeCd,
      dashTime: 0,
      dashAngle: Math.PI / 2,
      enraged: false,
    };
    this.enemies.push(boss);
    this.emit({
      type: 'boss_spawn',
      x: boss.x,
      y: 32,
      color: '#ff2a85',
      text: `WARNING: ${cfg.name} DETECTED!`,
    });
  }

  private spawnEnemy(forcedType?: Exclude<EnemyType, 'boss' | 'apex'>): void {
    const side = Math.floor(this.rand() * 4);
    const pad = 28;
    const x = side === 0 ? -pad : side === 1 ? this.arenaWidth + pad : this.rand() * this.arenaWidth;
    const y = side === 2 ? -pad : side === 3 ? this.arenaHeight + pad : this.rand() * this.arenaHeight;

    let type: Exclude<EnemyType, 'boss' | 'apex'>;
    if (forcedType) {
      type = forcedType;
    } else {
      let bruteChance = 0;
      let spitterChance = 0;
      let dasherChance = 0;
      if (this.mode === 'tournament') {
        const sec = SECTORS[Math.min(this.wave - 1, SECTORS.length - 1)];
        bruteChance = sec.bruteChance;
        spitterChance = sec.spitterChance;
        dasherChance = sec.dasherChance;
      } else {
        spitterChance = this.wave >= 2 ? Math.min(0.28, 0.14 + this.wave * 0.015) : 0;
        dasherChance = this.wave >= 3 ? Math.min(0.28, 0.12 + this.wave * 0.015) : 0;
        bruteChance = this.wave > 2 ? Math.min(0.32, this.wave * 0.035) : 0;
      }

      const roll = this.rand();
      if (roll < dasherChance) {
        type = 'dasher';
      } else if (roll < dasherChance + spitterChance) {
        type = 'spitter';
      } else if (roll < dasherChance + spitterChance + bruteChance) {
        type = 'brute';
      } else {
        type = 'infected';
      }
    }

    let enemy: EnemyState;
    if (type === 'dasher') {
      const cfg = ENEMY_CONFIG.dasher;
      const hp = cfg.hpBase + Math.floor(this.wave / 5);
      enemy = {
        id: this.nextEntityId++,
        type: 'dasher',
        x,
        y,
        r: cfg.radius + Math.min(this.wave * 0.25, 3),
        hp,
        maxHp: hp,
        speed: cfg.speed + Math.min(this.wave * 1.5, 18),
        hit: 0,
        phase: this.rand() * Math.PI * 2,
        telegraph: 0,
        fireCd: 0,
        chargeCd: 0.8 + this.rand() * 0.8,
        dashTime: 0,
        dashAngle: 0,
        enraged: false,
      };
    } else if (type === 'spitter') {
      const cfg = ENEMY_CONFIG.spitter;
      const hp = cfg.hpBase + Math.floor(this.wave / 5);
      enemy = {
        id: this.nextEntityId++,
        type: 'spitter',
        x,
        y,
        r: cfg.radius + Math.min(this.wave * 0.25, 3),
        hp,
        maxHp: hp,
        speed: cfg.speed + Math.min(this.wave * 1.5, 16),
        hit: 0,
        phase: this.rand() * Math.PI * 2,
        telegraph: 0,
        fireCd: 0.9 + this.rand() * 0.8,
        chargeCd: 0,
        dashTime: 0,
        dashAngle: 0,
        enraged: false,
      };
    } else if (type === 'brute') {
      const cfg = ENEMY_CONFIG.brute;
      const hp = cfg.hpBase + Math.floor(this.wave / 4);
      enemy = {
        id: this.nextEntityId++,
        type: 'brute',
        x,
        y,
        r: cfg.radius + Math.min(this.wave * 0.35, 5),
        hp,
        maxHp: hp,
        speed: cfg.speed + Math.min(this.wave * 2, 22),
        hit: 0,
        phase: this.rand() * Math.PI * 2,
        telegraph: 0,
        fireCd: 0,
        chargeCd: 0,
        dashTime: 0,
        dashAngle: 0,
        enraged: false,
      };
    } else {
      const cfg = ENEMY_CONFIG.infected;
      const hp = cfg.hpBase + Math.floor(this.wave / 6);
      enemy = {
        id: this.nextEntityId++,
        type: 'infected',
        x,
        y,
        r: cfg.radius + Math.min(this.wave * 0.3, 4),
        hp,
        maxHp: hp,
        speed: cfg.speed + Math.min(this.wave * 2, 24),
        hit: 0,
        phase: this.rand() * Math.PI * 2,
        telegraph: 0,
        fireCd: 0,
        chargeCd: 0,
        dashTime: 0,
        dashAngle: 0,
        enraged: false,
      };
    }

    this.enemies.push(enemy);
    if (!forcedType) {
      this.spawnLeft--;
    }
  }

  private getAlivePlayers(): PlayerState[] {
    const alive: PlayerState[] = [];
    for (const p of this.players.values()) {
      if (p.alive) alive.push(p);
    }
    return alive;
  }

  private getNearestAlivePlayer(x: number, y: number): PlayerState | null {
    let best: PlayerState | null = null;
    let bestDistSq = Infinity;
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        best = p;
      }
    }
    return best;
  }

  private addEnergy(player: PlayerState | null, amount: number): void {
    if (!player || !player.alive || player.overdrive > 0 || amount <= 0) return;
    player.energy = Math.min(player.maxEnergy, player.energy + amount);
  }

  private gainXp(player: PlayerState, amount: number): void {
    player.xp += amount;
    while (player.xp >= player.xpNext) {
      player.xp -= player.xpNext;
      player.level++;
      player.xpNext = Math.round(player.xpNext * 1.35);
      player.maxHp += 15;
      player.hp = Math.min(player.maxHp, player.hp + 15);
      player.maxStamina += 15;
      player.stamina = Math.min(player.maxStamina, player.stamina + 20);
      this.emit({
        type: 'levelup',
        x: player.x,
        y: player.y,
        playerId: player.id,
        value: player.level,
        color: '#b4ff5c',
        text: `LVL ${player.level}!`,
      });
    }
  }

  private spawnCore(x: number, y: number, value: number): void {
    const a = this.rand() * Math.PI * 2;
    const speed = 34 + this.rand() * 42;
    this.cores.push({
      id: this.nextEntityId++,
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      value,
      life: OVERDRIVE_CONFIG.coreLife,
      maxLife: OVERDRIVE_CONFIG.coreLife,
      pulse: this.rand() * Math.PI * 2,
    });
  }

  private maybeSpawnPickup(x: number, y: number, guaranteed = false, forcedType?: PickupType): void {
    if (!guaranteed && this.rand() > PICKUP_CONFIG.dropChance) return;
    const type: PickupType = forcedType ?? (this.rand() < PICKUP_CONFIG.medkitWeight ? 'medkit' : 'ammo');
    const pos = { x, y };
    resolveObstacles(pos, 12, this.obstacles);
    clampToArena(pos, 12, this.arenaWidth, this.arenaHeight);
    this.pickups.push({
      id: this.nextEntityId++,
      type,
      x: pos.x,
      y: pos.y,
      amount: type === 'medkit' ? PICKUP_CONFIG.medkitHeal : PICKUP_CONFIG.ammoRefillRatio,
      life: PICKUP_CONFIG.life,
      maxLife: PICKUP_CONFIG.life,
      pulse: this.rand() * Math.PI * 2,
    });
  }

  private killEnemy(e: EnemyState, killer: PlayerState | null, fromBarrel: boolean): void {
    const idx = this.enemies.indexOf(e);
    if (idx === -1) return;
    this.enemies.splice(idx, 1);

    this.stats.totalKills++;
    if (killer) {
      killer.kills++;
    }

    this.combo++;
    this.comboTimer = COMBO_CONFIG.window;
    this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo);

    const comboMul = 1 + Math.min(COMBO_CONFIG.maxMul - 1, (this.combo - 1) * COMBO_CONFIG.step);
    const cfg = ENEMY_CONFIG[e.type];
    const xpGain = Math.round(cfg.xp * comboMul);

    const recipient = killer ?? this.getAlivePlayers()[0] ?? null;
    const greedTier = recipient ? (this.playerMeta.get(recipient.id)?.greed ?? 0) : 0;
    const cashMul = 1 + 0.1 * greedTier;
    const reward = Math.round(cfg.reward * comboMul * cashMul);

    if (recipient) {
      recipient.cash += reward;
      this.stats.cashEarned += reward;
      this.gainXp(recipient, xpGain);
      if (fromBarrel) {
        this.addEnergy(recipient, OVERDRIVE_CONFIG.barrelKillEnergy);
      }
    }

    if (e.type === 'apex') {
      this.stats.bossesDefeated++;
      this.shockwaves.push({
        id: this.nextEntityId++,
        x: e.x,
        y: e.y,
        r: 22,
        maxR: 210,
        t: 0.5,
        maxT: 0.5,
        color: '#00f5d4',
      });
      this.emit({
        type: 'explosion',
        x: e.x,
        y: e.y,
        value: 210,
        color: '#00f5d4',
        text: `${e.name ?? 'APEX CORE'} DESTROYED!`,
      });
      for (let i = 0; i < 6; i++) {
        this.spawnCore(e.x, e.y, OVERDRIVE_CONFIG.bruteCoreValue);
      }
      this.maybeSpawnPickup(e.x - 18, e.y, true, 'medkit');
      this.maybeSpawnPickup(e.x + 18, e.y, true, 'ammo');
    } else if (e.type === 'boss') {
      this.stats.bossesDefeated++;
      this.shockwaves.push({
        id: this.nextEntityId++,
        x: e.x,
        y: e.y,
        r: 18,
        maxR: 185,
        t: 0.45,
        maxT: 0.45,
        color: '#ff2a85',
      });
      this.emit({
        type: 'explosion',
        x: e.x,
        y: e.y,
        value: 185,
        color: '#ff2a85',
        text: `${e.name ?? 'WARDEN MK-V'} DESTROYED!`,
      });
      for (let i = 0; i < 4; i++) {
        this.spawnCore(e.x, e.y, OVERDRIVE_CONFIG.bruteCoreValue);
      }
      this.maybeSpawnPickup(e.x + 18, e.y, true);
    } else {
      const coreVal = e.type === 'brute' ? OVERDRIVE_CONFIG.bruteCoreValue : OVERDRIVE_CONFIG.coreValue;
      this.spawnCore(e.x, e.y, coreVal);
      this.maybeSpawnPickup(e.x, e.y, false);
    }
  }

  private damagePlayer(p: PlayerState, amount: number, color = '#ff2a85'): void {
    if (!p.alive || amount <= 0) return;
    p.hp -= amount;
    this.stats.dmgTaken += amount;
    this.emit({
      type: 'hit',
      x: p.x,
      y: p.y,
      playerId: p.id,
      value: Math.round(amount),
      color,
    });

    if (p.hp <= 0) {
      p.hp = 0;
      p.alive = false;
      p.reviveProgress = 0;
      p.overdrive = 0;
      this.emit({
        type: 'player_down',
        x: p.x,
        y: p.y,
        playerId: p.id,
        color: '#ff2a85',
        text: `${p.name} DOWN!`,
      });

      if (this.getAlivePlayers().length === 0) {
        this.phase = 'over';
      }
    }
  }

  private explodePlasmaBolt(
    b: BulletState,
    owner: PlayerState | null,
    directEnemyId?: number,
    directBarrelId?: number,
  ): void {
    const blastMul = owner?.blastMul ?? 1;
    const radius = b.blastRadius ?? (WEAPON_MAP.launcher.blastRadius ?? 72) * blastMul;
    const splashDmg = b.damage * 0.65 * blastMul;
    const color = b.overdrive ? '#00f5d4' : '#ff6d38';

    this.shockwaves.push({
      id: this.nextEntityId++,
      x: b.x,
      y: b.y,
      r: 8,
      maxR: radius,
      t: 0.28,
      maxT: 0.28,
      color,
    });
    this.emit({
      type: 'explosion',
      x: b.x,
      y: b.y,
      playerId: owner?.id,
      weaponId: 'launcher',
      value: Math.round(radius),
      color,
    });

    const targets = [...this.enemies];
    for (const e of targets) {
      if (e.hp <= 0 || e.id === directEnemyId) continue;
      if (Math.hypot(e.x - b.x, e.y - b.y) <= radius + e.r) {
        e.hp -= splashDmg;
        e.hit = 0.16;
        this.stats.dmgDealt += splashDmg;
        this.addEnergy(owner, OVERDRIVE_CONFIG.hitEnergy * 0.5);
        this.emit({
          type: 'hit',
          x: e.x,
          y: e.y,
          playerId: owner?.id,
          weaponId: 'launcher',
          value: Math.round(splashDmg * 10) / 10,
          color,
        });
        if (e.hp <= 0) {
          this.killEnemy(e, owner, false);
        }
      }
    }

    const barrelTargets = [...this.barrels];
    for (const bar of barrelTargets) {
      if (bar.id === directBarrelId) continue;
      if (Math.hypot(bar.x - b.x, bar.y - b.y) <= radius + bar.r) {
        bar.hp -= splashDmg;
        bar.hit = 0.14;
        if (bar.hp <= 0) {
          this.detonateBarrel(bar, owner);
        }
      }
    }
  }

  private detonateBarrel(barrel: BarrelState, triggerPlayer: PlayerState | null): void {
    const idx = this.barrels.indexOf(barrel);
    if (idx === -1) return;
    this.barrels.splice(idx, 1);

    const blastMul = triggerPlayer?.blastMul ?? 1;
    const blastRadius = BARREL_CONFIG.blastRadius * blastMul;

    this.stats.barrelsDetonated++;
    this.shockwaves.push({
      id: this.nextEntityId++,
      x: barrel.x,
      y: barrel.y,
      r: 10,
      maxR: blastRadius,
      t: 0.34,
      maxT: 0.34,
      color: '#ff6d38',
    });
    this.emit({
      type: 'explosion',
      x: barrel.x,
      y: barrel.y,
      playerId: triggerPlayer?.id,
      value: Math.round(blastRadius),
      color: '#ff6d38',
      text: 'BOOM!',
    });

    const isOverdrive = Boolean(triggerPlayer && triggerPlayer.overdrive > 0);
    const dmg = BARREL_CONFIG.enemyDamage * (isOverdrive ? OVERDRIVE_CONFIG.damageMul : 1) * blastMul;

    const targets = [...this.enemies];
    for (const e of targets) {
      if (e.hp <= 0) continue;
      const dx = e.x - barrel.x;
      const dy = e.y - barrel.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= blastRadius + e.r) {
        e.hp -= dmg;
        e.hit = 0.2;
        this.stats.dmgDealt += dmg;

        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        const force = (e.type === 'boss' || e.type === 'apex' ? 16 : 52) * (1 - dist / (blastRadius + e.r + 24));
        e.x += nx * force;
        e.y += ny * force;
        resolveObstacles(e, e.r, this.obstacles);
        clampToArena(e, e.r, this.arenaWidth, this.arenaHeight);

        this.emit({
          type: 'hit',
          x: e.x,
          y: e.y,
          value: Math.round(dmg),
          color: '#ff6d38',
        });

        if (e.hp <= 0) {
          this.killEnemy(e, triggerPlayer, true);
        }
      }
    }

    for (const other of this.barrels) {
      if (other.detonating) continue;
      if (Math.hypot(other.x - barrel.x, other.y - barrel.y) <= blastRadius + other.r) {
        other.detonating = true;
        other.fuse = BARREL_CONFIG.chainDelay;
        other.hit = 0.14;
      }
    }

    for (const p of this.players.values()) {
      if (
        p.alive &&
        p.invuln <= 0 &&
        Math.hypot(p.x - barrel.x, p.y - barrel.y) <= blastRadius * 0.78
      ) {
        p.invuln = 0.45;
        this.damagePlayer(p, BARREL_CONFIG.playerDamage, '#ff6d38');
      }
    }
  }

  public step(rawDt: number): SimEvent[] {
    this.events = [];
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    if (this.phase !== 'playing' || dt <= 0) return [];

    this.tick++;
    this.time += dt;

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer <= 0) this.combo = 0;
    }

    // 1. Update players
    for (const p of this.players.values()) {
      if (!p.alive) continue;

      if (p.overdrive > 0) {
        p.overdrive = Math.max(0, p.overdrive - dt);
      }

      if (this.pendingOverdrive.delete(p.id) && p.energy >= p.maxEnergy && p.overdrive <= 0) {
        p.overdrive = p.overdriveDuration;
        p.energy = 0;
        this.stats.overdrivesUsed++;
        this.shockwaves.push({
          id: this.nextEntityId++,
          x: p.x,
          y: p.y,
          r: 16,
          maxR: 150,
          t: 0.35,
          maxT: 0.35,
          color: '#00f5d4',
        });
        this.emit({
          type: 'overdrive',
          x: p.x,
          y: p.y,
          playerId: p.id,
          color: '#00f5d4',
          text: 'OVERDRIVE!',
        });
      }

      p.invuln = Math.max(0, p.invuln - dt);
      p.dashCd = Math.max(0, p.dashCd - dt);

      const fireCd = Math.max(0, (this.fireCooldowns.get(p.id) ?? 0) - dt);
      this.fireCooldowns.set(p.id, fireCd);

      const isOverdrive = p.overdrive > 0;
      const odSpeedMul = isOverdrive ? OVERDRIVE_CONFIG.speedMul : 1;
      const odStaminaMul = isOverdrive ? OVERDRIVE_CONFIG.staminaRegenMul : 1;
      const odRateMul = isOverdrive ? OVERDRIVE_CONFIG.fireRateMul : 1;
      const odDmgMul = isOverdrive ? OVERDRIVE_CONFIG.damageMul : 1;

      p.stamina = Math.min(p.maxStamina, p.stamina + 20 * p.staminaRegenMul * odStaminaMul * dt);

      const cmd = this.inputs.get(p.id);
      const moveX = cmd ? cmd.moveX : 0;
      const moveY = cmd ? cmd.moveY : 0;
      const moveLen = Math.hypot(moveX, moveY);
      const nx = moveLen > 1 ? moveX / moveLen : moveX;
      const ny = moveLen > 1 ? moveY / moveLen : moveY;

      p.moving = moveLen > 0.05;
      p.walk = p.moving ? p.walk + dt * 12 : 0;
      p.x += nx * 175 * p.speedMul * odSpeedMul * dt;
      p.y += ny * 175 * p.speedMul * odSpeedMul * dt;
      resolveObstacles(p, p.r, this.obstacles);
      clampToArena(p, p.r, this.arenaWidth, this.arenaHeight);

      if (cmd) {
        p.angle = cmd.aimAngle;
      }

      if (this.pendingDash.delete(p.id) && p.stamina >= 35 && p.dashCd <= 0) {
        let ddx = nx;
        let ddy = ny;
        if (Math.hypot(ddx, ddy) < 0.05) {
          ddx = Math.cos(p.angle);
          ddy = Math.sin(p.angle);
        }
        const dLen = Math.hypot(ddx, ddy) || 1;
        const stepDist = 110 / 4;
        for (let s = 0; s < 4; s++) {
          p.x += (ddx / dLen) * stepDist;
          p.y += (ddy / dLen) * stepDist;
          resolveObstacles(p, p.r, this.obstacles);
          clampToArena(p, p.r, this.arenaWidth, this.arenaHeight);
        }
        p.invuln = 0.38;
        p.dashCd = 0.55;
        p.stamina -= 35;
        this.emit({
          type: 'dash',
          x: p.x,
          y: p.y,
          playerId: p.id,
          color: isOverdrive ? '#00f5d4' : p.color,
        });
      }

      if (cmd?.firing && fireCd <= 0) {
        const w = WEAPON_MAP[p.weaponId] ?? WEAPON_MAP.hands;
        const upg = p.weaponUpgrades[w.id];
        const wDmgMul = 1 + (upg?.damage ?? 0) * 0.22;
        const wRateMul = Math.pow(0.88, upg?.rate ?? 0);
        const intervalSec = (w.fireRate / 1000) * p.rateMul * wRateMul * odRateMul;
        const baseDmg = p.damageMul * w.damageMul * wDmgMul * odDmgMul;

        if (w.id !== 'hands') {
          if (isOverdrive || p.ammo[w.id] > 0) {
            if (!isOverdrive) {
              p.ammo[w.id] = Math.max(0, p.ammo[w.id] - 1);
            }
            this.fireCooldowns.set(p.id, intervalSec);
            const bulletColor = isOverdrive
              ? (w.id === 'shotgun' ? '#fee440' : w.id === 'railgun' ? '#e5b8ff' : '#00f5d4')
              : w.color;
            const muzzleX = p.x + Math.cos(p.angle) * 18;
            const muzzleY = p.y + Math.sin(p.angle) * 18;

            for (let i = 0; i < w.pellets; i++) {
              const a = p.angle + (this.rand() - 0.5) * w.spread;
              const isCrit = p.critChance > 0 && this.rand() < p.critChance;
              const finalDmg = isCrit ? baseDmg * 2 : baseDmg;
              const bulletId = this.nextEntityId++;
              const bullet: BulletState = {
                id: bulletId,
                ownerId: p.id,
                fromEnemy: false,
                x: p.x + Math.cos(a) * 18,
                y: p.y + Math.sin(a) * 18,
                vx: Math.cos(a) * w.speed,
                vy: Math.sin(a) * w.speed,
                r: w.id === 'launcher' ? 6 : w.id === 'railgun' ? 4 : isOverdrive ? 4 : 3,
                life: w.id === 'launcher' ? 1.2 : 0.85,
                damage: finalDmg,
                color: isCrit ? '#fee440' : bulletColor,
                overdrive: isOverdrive,
                weaponId: w.id,
                pierce: w.pierce,
                blastRadius: w.blastRadius ? w.blastRadius * p.blastMul : undefined,
                crit: isCrit,
              };
              this.bullets.push(bullet);
              if (w.pierce && w.pierce > 1) {
                this.bulletHitTargets.set(bulletId, new Set());
              }
              this.stats.shots++;
            }
            this.emit({
              type: 'shot',
              x: muzzleX,
              y: muzzleY,
              playerId: p.id,
              weaponId: w.id,
              color: bulletColor,
            });
          }
        } else {
          const enemyTarget = this.enemies.find(e => {
            const ex = e.x - p.x;
            const ey = e.y - p.y;
            const dist = Math.hypot(ex, ey);
            const reach = 50 + (e.type === 'boss' || e.type === 'apex' ? 16 : 0);
            return dist > 0 && dist < reach && (Math.cos(p.angle) * ex) / dist + (Math.sin(p.angle) * ey) / dist > 0.45;
          });

          if (enemyTarget) {
            this.fireCooldowns.set(p.id, intervalSec);
            const isCrit = p.critChance > 0 && this.rand() < p.critChance;
            const dmg = isCrit ? baseDmg * 2 : baseDmg;
            enemyTarget.hp -= dmg;
            enemyTarget.hit = 0.16;
            this.stats.shots++;
            this.stats.hits++;
            this.stats.dmgDealt += dmg;
            this.addEnergy(p, OVERDRIVE_CONFIG.hitEnergy);
            this.emit({
              type: 'hit',
              x: enemyTarget.x,
              y: enemyTarget.y,
              playerId: p.id,
              weaponId: 'hands',
              value: Math.round(dmg * 10) / 10,
              color: isCrit ? '#fee440' : isOverdrive ? '#00f5d4' : '#fee440',
              text: isCrit ? 'CRIT!' : undefined,
            });
            if (enemyTarget.hp <= 0) {
              this.killEnemy(enemyTarget, p, false);
            }
          } else {
            const barrelTarget = this.barrels.find(bar => {
              const bx = bar.x - p.x;
              const by = bar.y - p.y;
              const dist = Math.hypot(bx, by);
              return dist > 0 && dist < 52 && (Math.cos(p.angle) * bx) / dist + (Math.sin(p.angle) * by) / dist > 0.45;
            });

            if (barrelTarget) {
              this.fireCooldowns.set(p.id, intervalSec);
              barrelTarget.hp -= baseDmg;
              barrelTarget.hit = 0.14;
              this.stats.shots++;
              this.stats.hits++;
              this.emit({
                type: 'hit',
                x: barrelTarget.x,
                y: barrelTarget.y,
                playerId: p.id,
                weaponId: 'hands',
                value: Math.round(baseDmg * 10) / 10,
                color: '#fee440',
              });
              if (barrelTarget.hp <= 0) {
                this.detonateBarrel(barrelTarget, p);
              }
            }
          }
        }
      }
    }

    if (this.phase !== 'playing') return [...this.events];

    // 1b. Co-op Field Revive
    if (this.players.size > 1) {
      for (const downed of this.players.values()) {
        if (downed.alive) continue;
        let allyInRange = false;
        for (const ally of this.players.values()) {
          if (!ally.alive || ally.id === downed.id) continue;
          if (Math.hypot(ally.x - downed.x, ally.y - downed.y) <= REVIVE_CONFIG.radius) {
            allyInRange = true;
            break;
          }
        }
        if (allyInRange) {
          downed.reviveProgress = Math.min(1, downed.reviveProgress + dt / REVIVE_CONFIG.duration);
          if (downed.reviveProgress >= 1) {
            downed.alive = true;
            downed.hp = Math.round(downed.maxHp * REVIVE_CONFIG.healRatio);
            downed.invuln = REVIVE_CONFIG.invuln;
            downed.reviveProgress = 0;
            this.emit({
              type: 'revive',
              x: downed.x,
              y: downed.y,
              playerId: downed.id,
              color: '#00f5d4',
              text: 'REVIVED!',
            });
          }
        } else {
          downed.reviveProgress = Math.max(0, downed.reviveProgress - dt * 0.6);
        }
      }
    }

    // 2. Spawn enemies
    if (this.spawnLeft > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnEnemy();
        this.spawnTimer =
          this.mode === 'tournament'
            ? SECTORS[Math.min(this.wave - 1, SECTORS.length - 1)].spawnDelay
            : Math.max(0.35, 1.0 - this.wave * 0.035);
      }
    }

    // 3. Update bullets (player & enemy)
    for (const b of this.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) continue;

      if (this.obstacles.some(o => circleIntersectsRect(b.x, b.y, b.r, o))) {
        b.life = 0;
        if (!b.fromEnemy && b.blastRadius && b.blastRadius > 0) {
          const owner = this.players.get(b.ownerId) ?? null;
          this.explodePlasmaBolt(b, owner);
        }
        continue;
      }

      if (b.fromEnemy) {
        for (const p of this.players.values()) {
          if (p.alive && p.invuln <= 0 && Math.hypot(p.x - b.x, p.y - b.y) < b.r + p.r - 2) {
            b.life = 0;
            p.invuln = 0.25;
            this.damagePlayer(p, b.damage, b.color);
            break;
          }
        }
      } else {
        const owner = this.players.get(b.ownerId) ?? null;
        const hitSet = this.bulletHitTargets.get(b.id);

        const enemySnapshot = [...this.enemies];
        for (const e of enemySnapshot) {
          if (b.life <= 0) break;
          if (e.hp <= 0) continue;
          const targetKey = `e:${e.id}`;
          if (hitSet?.has(targetKey)) continue;

          if (Math.hypot(e.x - b.x, e.y - b.y) < e.r + b.r + 1) {
            e.hp -= b.damage;
            e.hit = 0.12;
            this.stats.hits++;
            this.stats.dmgDealt += b.damage;
            this.addEnergy(owner, OVERDRIVE_CONFIG.hitEnergy);
            this.emit({
              type: 'hit',
              x: b.x,
              y: b.y,
              playerId: b.ownerId,
              weaponId: b.weaponId,
              value: Math.round(b.damage * 10) / 10,
              color: b.crit ? '#fee440' : b.overdrive ? '#00f5d4' : '#ff6d38',
              text: b.crit ? 'CRIT!' : undefined,
            });
            if (e.hp <= 0) {
              this.killEnemy(e, owner, false);
            }

            if (b.blastRadius && b.blastRadius > 0) {
              b.life = 0;
              this.explodePlasmaBolt(b, owner, e.id, undefined);
              break;
            }

            if (b.pierce && b.pierce > 1) {
              hitSet?.add(targetKey);
              b.pierce--;
            } else {
              b.life = 0;
              break;
            }
          }
        }

        if (b.life > 0) {
          const barrelSnapshot = [...this.barrels];
          for (const bar of barrelSnapshot) {
            if (b.life <= 0) break;
            const targetKey = `b:${bar.id}`;
            if (hitSet?.has(targetKey)) continue;

            if (Math.hypot(bar.x - b.x, bar.y - b.y) < bar.r + b.r + 1) {
              bar.hp -= b.damage;
              bar.hit = 0.14;
              this.stats.hits++;
              this.emit({
                type: 'hit',
                x: b.x,
                y: b.y,
                playerId: b.ownerId,
                weaponId: b.weaponId,
                color: '#fee440',
              });
              if (bar.hp <= 0) {
                this.detonateBarrel(bar, owner);
              }

              if (b.blastRadius && b.blastRadius > 0) {
                b.life = 0;
                this.explodePlasmaBolt(b, owner, undefined, bar.id);
                break;
              }

              if (b.pierce && b.pierce > 1) {
                hitSet?.add(targetKey);
                b.pierce--;
              } else {
                b.life = 0;
                break;
              }
            }
          }
        }
      }
    }

    const aliveBullets: BulletState[] = [];
    for (const b of this.bullets) {
      const keep =
        b.life > 0 &&
        b.x > -30 &&
        b.x < this.arenaWidth + 30 &&
        b.y > -30 &&
        b.y < this.arenaHeight + 30;
      if (keep) {
        aliveBullets.push(b);
      } else {
        this.bulletHitTargets.delete(b.id);
      }
    }
    this.bullets = aliveBullets;

    // 4. Update barrels
    const toDetonate: BarrelState[] = [];
    for (const bar of this.barrels) {
      bar.hit = Math.max(0, bar.hit - dt);
      if (bar.detonating) {
        bar.fuse -= dt;
        if (bar.fuse <= 0) {
          toDetonate.push(bar);
        }
      }
    }
    for (const bar of toDetonate) {
      this.detonateBarrel(bar, this.getAlivePlayers()[0] ?? null);
    }

    if (this.phase !== 'playing') return [...this.events];

    // 5. Update enemies
    const activeEnemies = [...this.enemies];
    for (const e of activeEnemies) {
      if (e.hp <= 0) continue;
      e.hit = Math.max(0, e.hit - dt);

      const target = this.getNearestAlivePlayer(e.x, e.y);
      if (!target) continue;

      const a = Math.atan2(target.y - e.y, target.x - e.x);
      const d = Math.hypot(target.x - e.x, target.y - e.y);

      if (e.type === 'dasher') {
        const cfg = ENEMY_CONFIG.dasher;
        if (e.dashTime > 0) {
          e.dashTime -= dt;
          e.x += Math.cos(e.dashAngle) * cfg.dashSpeed * dt;
          e.y += Math.sin(e.dashAngle) * cfg.dashSpeed * dt;
          if (resolveObstacles(e, e.r, this.obstacles)) {
            e.dashTime = 0;
            e.chargeCd = cfg.cooldown;
          } else if (e.dashTime <= 0) {
            e.chargeCd = cfg.cooldown;
          }
        } else if (e.telegraph > 0) {
          e.telegraph -= dt;
          if (e.telegraph <= 0) {
            e.dashTime = cfg.dashTime;
          }
        } else {
          e.chargeCd = Math.max(0, e.chargeCd - dt);
          if (d > e.r + target.r + 3) {
            e.x += Math.cos(a) * e.speed * dt;
            e.y += Math.sin(a) * e.speed * dt;
          }
          if (d <= cfg.chargeRange && e.chargeCd <= 0) {
            e.telegraph = cfg.telegraphTime;
            e.dashAngle = a;
          }
        }
      } else if (e.type === 'spitter') {
        const cfg = ENEMY_CONFIG.spitter;
        if (e.telegraph > 0) {
          e.telegraph -= dt;
          e.dashAngle = a;
          if (e.telegraph <= 0) {
            this.bullets.push({
              id: this.nextEntityId++,
              ownerId: `enemy:${e.id}`,
              fromEnemy: true,
              x: e.x + Math.cos(a) * (e.r + 4),
              y: e.y + Math.sin(a) * (e.r + 4),
              vx: Math.cos(a) * cfg.projSpeed,
              vy: Math.sin(a) * cfg.projSpeed,
              r: 5,
              life: 2.6,
              damage: cfg.projDmg,
              color: '#b4ff5c',
              overdrive: false,
            });
            this.emit({ type: 'shot', x: e.x, y: e.y, color: '#b4ff5c' });
            e.fireCd = cfg.fireCd;
          }
        } else {
          if (d > cfg.rangeMax) {
            e.x += Math.cos(a) * e.speed * dt;
            e.y += Math.sin(a) * e.speed * dt;
          } else if (d < cfg.rangeMin) {
            e.x -= Math.cos(a) * e.speed * 0.65 * dt;
            e.y -= Math.sin(a) * e.speed * 0.65 * dt;
          }
          e.fireCd -= dt;
          if (e.fireCd <= 0 && d < 420) {
            e.telegraph = cfg.telegraphTime;
            e.dashAngle = a;
          }
        }
      } else if (e.type === 'apex') {
        const cfg = ENEMY_CONFIG.apex;
        if (!e.enraged && e.hp <= e.maxHp * 0.5) {
          e.enraged = true;
          e.speed = cfg.speed * 1.2;
          this.shockwaves.push({
            id: this.nextEntityId++,
            x: e.x,
            y: e.y,
            r: 20,
            maxR: 195,
            t: 0.45,
            maxT: 0.45,
            color: '#00f5d4',
          });
          this.spawnEnemy('dasher');
          this.spawnEnemy('dasher');
          this.spawnEnemy('spitter');
          this.emit({
            type: 'boss_spawn',
            x: e.x,
            y: e.y,
            color: '#00f5d4',
            text: 'APEX CORE OVERCLOCKED!',
          });
        }

        if ((e.laserActive ?? 0) > 0) {
          e.laserActive = Math.max(0, (e.laserActive ?? 0) - dt);
          e.laserAngle = (e.laserAngle ?? a) + 1.35 * dt;
          const beamAngle = e.laserAngle;
          let endX = e.x;
          let endY = e.y;
          const cosB = Math.cos(beamAngle);
          const sinB = Math.sin(beamAngle);
          for (let dist = 16; dist <= 900; dist += 12) {
            const bx = e.x + cosB * dist;
            const by = e.y + sinB * dist;
            if (bx < 0 || bx > this.arenaWidth || by < 0 || by > this.arenaHeight) {
              endX = bx;
              endY = by;
              break;
            }
            if (this.obstacles.some(o => circleIntersectsRect(bx, by, 4, o))) {
              endX = bx;
              endY = by;
              break;
            }
            endX = bx;
            endY = by;
          }

          for (const p of this.players.values()) {
            if (!p.alive || p.invuln > 0) continue;
            if (pointToSegmentDist(p.x, p.y, e.x, e.y, endX, endY) <= 16) {
              p.invuln = 0.35;
              this.damagePlayer(p, 18, '#00f5d4');
            }
          }

          if (e.laserActive <= 0) {
            e.chargeCd = e.enraged ? cfg.laserCd * 0.78 : cfg.laserCd;
          }
        } else if ((e.laserTelegraph ?? 0) > 0) {
          e.laserTelegraph = Math.max(0, (e.laserTelegraph ?? 0) - dt);
          if (e.laserTelegraph <= 0) {
            e.laserActive = 0.75;
          }
        } else {
          if (d > e.r + target.r + 3) {
            e.x += Math.cos(a) * e.speed * dt;
            e.y += Math.sin(a) * e.speed * dt;
          }
          e.fireCd -= dt;
          e.chargeCd -= dt;
          if (e.chargeCd <= 0) {
            e.laserTelegraph = 0.9;
            e.laserAngle = a;
          } else if (e.fireCd <= 0) {
            e.phase += 0.35;
            const projSpeed = e.enraged ? 265 : 225;
            for (let i = 0; i < 8; i++) {
              const va = e.phase + (i * Math.PI * 2) / 8;
              const col = i % 2 === 0 ? '#00f5d4' : '#ff2a85';
              this.bullets.push({
                id: this.nextEntityId++,
                ownerId: `enemy:${e.id}`,
                fromEnemy: true,
                x: e.x + Math.cos(va) * (e.r + 4),
                y: e.y + Math.sin(va) * (e.r + 4),
                vx: Math.cos(va) * projSpeed,
                vy: Math.sin(va) * projSpeed,
                r: 6,
                life: 3.0,
                damage: 14,
                color: col,
                overdrive: false,
              });
            }
            this.emit({ type: 'shot', x: e.x, y: e.y, color: '#00f5d4' });
            e.fireCd = e.enraged ? cfg.fireCd * 0.78 : cfg.fireCd;
          }
        }
      } else if (e.type === 'boss') {
        const cfg = ENEMY_CONFIG.boss;
        if (!e.enraged && e.hp <= e.maxHp * 0.5) {
          e.enraged = true;
          e.speed = cfg.speed * 1.25;
          this.shockwaves.push({
            id: this.nextEntityId++,
            x: e.x,
            y: e.y,
            r: 18,
            maxR: 170,
            t: 0.4,
            maxT: 0.4,
            color: '#ff2a85',
          });
          this.spawnEnemy('infected');
          this.spawnEnemy('spitter');
          this.spawnEnemy('dasher');
          this.emit({
            type: 'boss_enrage',
            x: e.x,
            y: e.y,
            color: '#ff2a85',
            text: `${e.name ?? 'WARDEN MK-V'} ENRAGED!`,
          });
        }

        if (e.dashTime > 0) {
          e.dashTime -= dt;
          const slamSpeed = e.enraged ? 375 : 325;
          e.x += Math.cos(e.dashAngle) * slamSpeed * dt;
          e.y += Math.sin(e.dashAngle) * slamSpeed * dt;
          if (e.dashTime <= 0) {
            e.chargeCd = e.enraged ? cfg.chargeCd * 0.78 : cfg.chargeCd;
            this.shockwaves.push({
              id: this.nextEntityId++,
              x: e.x,
              y: e.y,
              r: 14,
              maxR: 95,
              t: 0.25,
              maxT: 0.25,
              color: '#ff2a85',
            });
          }
        } else if (e.telegraph > 0) {
          e.telegraph -= dt;
          if (e.telegraph <= 0) {
            e.dashTime = 0.34;
          }
        } else {
          if (d > e.r + target.r + 3) {
            e.x += Math.cos(a) * e.speed * dt;
            e.y += Math.sin(a) * e.speed * dt;
          }
          e.fireCd -= dt;
          e.chargeCd -= dt;
          if (e.chargeCd <= 0 && d < 360) {
            e.telegraph = 0.55;
            e.dashAngle = a;
          } else if (e.fireCd <= 0) {
            const spreadStep = 0.22;
            const projSpeed = e.enraged ? 275 : 240;
            for (let i = -2; i <= 2; i++) {
              const va = a + i * spreadStep;
              this.bullets.push({
                id: this.nextEntityId++,
                ownerId: `enemy:${e.id}`,
                fromEnemy: true,
                x: e.x + Math.cos(va) * (e.r + 4),
                y: e.y + Math.sin(va) * (e.r + 4),
                vx: Math.cos(va) * projSpeed,
                vy: Math.sin(va) * projSpeed,
                r: 6,
                life: 2.8,
                damage: 14,
                color: '#ff2a85',
                overdrive: false,
              });
            }
            this.emit({ type: 'shot', x: e.x, y: e.y, color: '#ff2a85' });
            e.fireCd = e.enraged ? cfg.fireCd * 0.78 : cfg.fireCd;
          }
        }
      } else if (d > e.r + target.r + 3) {
        e.x += Math.cos(a) * e.speed * dt;
        e.y += Math.sin(a) * e.speed * dt;
      }

      resolveObstacles(e, e.r, this.obstacles);
      if (
        e.x > 0 &&
        e.x < this.arenaWidth &&
        e.y > 0 &&
        e.y < this.arenaHeight
      ) {
        clampToArena(e, e.r, this.arenaWidth, this.arenaHeight, 12);
      }

      for (const p of this.players.values()) {
        if (!p.alive || p.invuln > 0) continue;
        if (Math.hypot(p.x - e.x, p.y - e.y) <= e.r + p.r + 3) {
          const isSlam = (e.type === 'boss' || e.type === 'dasher') && e.dashTime > 0;
          const baseContact =
            e.type === 'apex'
              ? ENEMY_CONFIG.apex.contactDmg
              : e.type === 'boss'
                ? ENEMY_CONFIG.boss.contactDmg
                : e.type === 'dasher'
                  ? ENEMY_CONFIG.dasher.contactDmg
                  : e.type === 'brute'
                    ? ENEMY_CONFIG.brute.contactDmg
                    : ENEMY_CONFIG.infected.contactDmg;
          const taken = isSlam ? baseContact : baseContact * dt;
          p.invuln = isSlam ? 0.35 : 0.12;
          this.damagePlayer(p, taken, '#ff2a85');
        }
      }
    }

    if (this.phase !== 'playing') return [...this.events];

    // 5b. Update Dynamic Map Hazards
    for (const h of this.hazards) {
      if (h.type === 'overdrive_pad') {
        for (const p of this.players.values()) {
          if (!p.alive) continue;
          if (Math.hypot(p.x - h.x, p.y - h.y) <= h.r) {
            this.addEnergy(p, 12 * dt);
            p.stamina = Math.min(p.maxStamina, p.stamina + 10 * dt);
          }
        }
      } else if (h.type === 'laser_gate') {
        h.timer -= dt;
        if (h.timer <= 0) {
          if (h.phase === 'idle') {
            h.phase = 'warning';
            h.timer = 1.1;
          } else if (h.phase === 'warning') {
            h.phase = 'active';
            h.timer = 1.3;
          } else {
            h.phase = 'idle';
            h.timer = 2.0;
          }
        }
        if (h.phase === 'active' && h.x2 !== undefined && h.y2 !== undefined) {
          for (const p of this.players.values()) {
            if (!p.alive || p.invuln > 0) continue;
            if (pointToSegmentDist(p.x, p.y, h.x, h.y, h.x2, h.y2) <= 10) {
              p.invuln = 0.45;
              this.damagePlayer(p, 16, '#ff2a85');
            }
          }
        }
      }
    }

    if (this.phase !== 'playing') return [...this.events];

    // 6. Update Energy Cores
    const remainingCores: CoreState[] = [];
    for (const c of this.cores) {
      c.life -= dt;
      if (c.life <= 0) continue;
      c.pulse += dt * 5;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vx *= Math.pow(0.04, dt);
      c.vy *= Math.pow(0.04, dt);
      clampToArena(c, 8, this.arenaWidth, this.arenaHeight, 18);

      const nearest = this.getNearestAlivePlayer(c.x, c.y);
      if (nearest) {
        const dx = nearest.x - c.x;
        const dy = nearest.y - c.y;
        const dist = Math.hypot(dx, dy);
        const magnetRadius = OVERDRIVE_CONFIG.magnetRadius * nearest.coreMagnetMul;
        if (dist < magnetRadius && dist > 0.001) {
          const pull = 280 + (1 - dist / magnetRadius) * 240;
          c.x += (dx / dist) * pull * dt;
          c.y += (dy / dist) * pull * dt;
        }
        if (Math.hypot(nearest.x - c.x, nearest.y - c.y) < OVERDRIVE_CONFIG.collectRadius) {
          if (nearest.overdrive <= 0) {
            const energyGain = Math.round(c.value * nearest.coreEnergyMul);
            this.addEnergy(nearest, energyGain);
            this.emit({
              type: 'pickup',
              x: c.x,
              y: c.y,
              playerId: nearest.id,
              pickupType: 'core',
              value: energyGain,
              color: '#00f5d4',
              text: `+${energyGain} NRG`,
            });
          } else {
            nearest.overdrive = Math.min(nearest.overdriveDuration, nearest.overdrive + 0.45);
            this.emit({
              type: 'pickup',
              x: c.x,
              y: c.y,
              playerId: nearest.id,
              pickupType: 'core',
              value: 0.45,
              color: '#00f5d4',
              text: '+0.45s OD',
            });
          }
          continue;
        }
      }
      remainingCores.push(c);
    }
    this.cores = remainingCores;

    // 7. Update Medkit & Ammo Pickups
    const remainingPickups: PickupState[] = [];
    for (const pk of this.pickups) {
      pk.life -= dt;
      if (pk.life <= 0) continue;
      pk.pulse += dt * 4;

      let collected = false;
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        if (Math.hypot(p.x - pk.x, p.y - pk.y) < PICKUP_CONFIG.collectRadius) {
          if (pk.type === 'medkit') {
            if (p.hp < p.maxHp) {
              const heal = Math.min(p.maxHp - p.hp, pk.amount);
              p.hp += heal;
              this.emit({
                type: 'pickup',
                x: pk.x,
                y: pk.y,
                playerId: p.id,
                pickupType: 'medkit',
                value: Math.round(heal),
                color: '#b4ff5c',
                text: `+${Math.round(heal)} HP`,
              });
              collected = true;
              break;
            }
          } else {
            let refilled = false;
            for (const wid of p.unlockedWeapons) {
              const maxA = this.getWeaponMaxAmmo(p, wid);
              if (maxA > 0) {
                const add = Math.max(1, Math.round(maxA * pk.amount));
                p.ammo[wid] = Math.min(maxA, p.ammo[wid] + add);
                refilled = true;
              }
            }
            this.emit({
              type: 'pickup',
              x: pk.x,
              y: pk.y,
              playerId: p.id,
              pickupType: 'ammo',
              color: '#fee440',
              text: refilled ? '+AMMO' : '+AMMO PACK',
            });
            collected = true;
            break;
          }
        }
      }

      if (!collected) {
        remainingPickups.push(pk);
      }
    }
    this.pickups = remainingPickups;

    // 8. Update Shockwaves
    for (const s of this.shockwaves) {
      s.t -= dt;
      const progress = 1 - Math.max(0, s.t / s.maxT);
      s.r = 12 + (s.maxR - 12) * progress;
    }
    this.shockwaves = this.shockwaves.filter(s => s.t > 0);

    // 9. Check wave clear / victory
    if (this.spawnLeft === 0 && this.enemies.length === 0 && this.phase === 'playing') {
      if (this.mode === 'tournament' && this.wave >= SECTORS.length) {
        this.phase = 'victory';
        this.emit({
          type: 'wave_clear',
          x: this.arenaWidth / 2,
          y: this.arenaHeight / 2,
          value: this.wave,
          color: '#00f5d4',
          text: `SECTORS 1–${SECTORS.length} CLEARED!`,
        });
      } else {
        const bonus = 20 + this.wave * 5;
        this.phase = 'shop';
        for (const p of this.players.values()) {
          p.cash += bonus;
          p.ready = false;
          this.stats.cashEarned += bonus;
        }
        this.emit({
          type: 'wave_clear',
          x: this.arenaWidth / 2,
          y: this.arenaHeight / 2,
          value: bonus,
          color: '#fee440',
          text: `SECTOR CLEARED +¢${bonus}`,
        });
      }
    }

    return [...this.events];
  }

  public getSnapshot(): WorldSnapshot {
    return {
      tick: this.tick,
      time: this.time,
      mode: this.mode,
      phase: this.phase,
      wave: this.wave,
      totalSectors: SECTORS.length,
      sectorName: this.sectorName,
      mapName: this.mapName,
      floorPattern: this.floorPattern,
      accent: this.accent,
      spawnLeft: this.spawnLeft,
      combo: this.combo,
      comboTimer: this.comboTimer,
      arenaWidth: this.arenaWidth,
      arenaHeight: this.arenaHeight,
      players: Array.from(this.players.values()).map(p => ({
        ...p,
        unlockedWeapons: [...p.unlockedWeapons],
        ammo: { ...p.ammo },
        weaponUpgrades: {
          hands: { ...p.weaponUpgrades.hands },
          sidearm: { ...p.weaponUpgrades.sidearm },
          shotgun: { ...p.weaponUpgrades.shotgun },
          rifle: { ...p.weaponUpgrades.rifle },
          railgun: { ...p.weaponUpgrades.railgun },
          launcher: { ...p.weaponUpgrades.launcher },
        },
        shopTiers: { ...p.shopTiers },
      })),
      enemies: this.enemies.map(e => ({ ...e })),
      bullets: this.bullets.map(b => ({ ...b })),
      barrels: this.barrels.map(bar => ({ ...bar })),
      cores: this.cores.map(c => ({ ...c })),
      pickups: this.pickups.map(pk => ({ ...pk })),
      obstacles: this.obstacles.map(o => ({ ...o })),
      hazards: this.hazards.map(h => ({ ...h })),
      shockwaves: this.shockwaves.map(s => ({ ...s })),
      stats: { ...this.stats },
    };
  }

  public getRunSummary(): RunSummary {
    const victory = this.phase === 'victory';
    const score = Math.round(
      this.stats.totalKills * 100 +
        this.wave * 500 +
        this.stats.bossesDefeated * 1500 +
        this.stats.maxCombo * 75 +
        (victory ? 2500 : 0),
    );

    const shardsEarned = Math.max(
      5,
      Math.floor(this.wave * 6 + this.stats.totalKills * 0.4 + this.stats.bossesDefeated * 20),
    );

    return {
      mode: this.mode,
      victory,
      wave: this.wave,
      kills: this.stats.totalKills,
      score,
      durationSec: Math.round(this.time * 10) / 10,
      shardsEarned,
      players: Array.from(this.players.values()).map(p => ({
        id: p.id,
        name: p.name,
        kills: p.kills,
        level: p.level,
        hp: Math.ceil(p.hp),
      })),
      stats: { ...this.stats },
    };
  }
}
