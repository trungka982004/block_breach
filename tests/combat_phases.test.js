import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Lightweight DOM / Canvas / localStorage mock installed before module imports
function makeClassList() {
  const set = new Set();
  return {
    add: (...cls) => cls.forEach(c => set.add(c)),
    remove: (...cls) => cls.forEach(c => set.delete(c)),
    toggle: (c, force) => {
      if (force === undefined) set.has(c) ? set.delete(c) : set.add(c);
      else if (force) set.add(c);
      else set.delete(c);
    },
    contains: c => set.has(c),
  };
}

function makeMockCtx() {
  const noop = () => {};
  const grad = { addColorStop: noop };
  return new Proxy({}, {
    get(_t, prop) {
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => grad;
      return noop;
    },
    set() { return true; },
  });
}

function makeEl(id = '') {
  const el = {
    id,
    textContent: '',
    innerHTML: '',
    style: {},
    dataset: {},
    children: [],
    className: '',
    classList: makeClassList(),
    width: 1000,
    height: 562,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 562 }),
    getContext: () => makeMockCtx(),
    addEventListener: () => {},
    querySelector: () => makeEl(),
    querySelectorAll: () => [],
    append: (...nodes) => el.children.push(...nodes),
    closest: () => null,
  };
  return el;
}

const elCache = new Map();
function getEl(sel) {
  if (!sel.startsWith('#')) return makeEl();
  const id = sel.slice(1);
  if (!elCache.has(id)) {
    const el = makeEl(id);
    if (id === 'weaponSlots') {
      for (const w of ['hands', 'sidearm', 'shotgun', 'rifle']) {
        const slot = makeEl();
        slot.dataset.w = w;
        el.children.push(slot);
      }
    }
    elCache.set(id, el);
  }
  return elCache.get(id);
}

const storage = new Map();
globalThis.localStorage = {
  getItem: k => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
};
globalThis.window = {
  devicePixelRatio: 1,
  addEventListener: () => {},
};
globalThis.document = {
  querySelector: getEl,
  createElement: () => makeEl(),
};

const { WEAPONS, SECTORS, OVERDRIVE_CONFIG, BARREL_CONFIG, ENEMY_CONFIG, COMBO_CONFIG } = await import('../src/config.js');
const { game, runtime, keys, mouse, resetGameState, getWeaponModMultipliers, getWeaponEffectiveMaxAmmo } = await import('../src/state.js');
const { upgradeWeaponStat, weaponModCost } = await import('../src/shop.js');
const {
  startWave,
  equipWeapon,
  cycleWeapon,
  dash,
  activateOverdrive,
  updateCombat,
  addPopup,
} = await import('../src/combat.js');
const { drawGame } = await import('../src/renderer.js');

const canvas = getEl('#game');

function setupPlayingWave(mode = 'tournament') {
  runtime.W = 1000;
  runtime.H = 562;
  runtime.sound = false;
  keys.clear();
  mouse.x = 600;
  mouse.y = 281;
  mouse.down = false;
  resetGameState(mode);
  startWave();
  game.spawnLeft = 0;
}

describe('Combat, Phase 2–4 Mechanics & Renderer', () => {
  beforeEach(() => {
    setupPlayingWave('tournament');
  });

  it('equips and cycles only unlocked weapons', () => {
    assert.equal(game.weaponId, 'hands');
    assert.equal(game.hasGun, false);

    // Locked weapon should not equip
    equipWeapon('rifle');
    assert.equal(game.weaponId, 'hands');

    game.unlockedWeapons.push('sidearm', 'shotgun');
    equipWeapon('sidearm');
    assert.equal(game.weaponId, 'sidearm');
    assert.equal(game.hasGun, true);

    cycleWeapon(1);
    assert.equal(game.weaponId, 'shotgun');
    cycleWeapon(-1);
    assert.equal(game.weaponId, 'sidearm');
  });

  it('grants dash i-frames, spends stamina, and spawns 3 fading afterimages', () => {
    const startStamina = game.stamina;
    const startX = game.player.x;
    keys.add('d');
    dash();

    assert.equal(game.stamina, startStamina - 35);
    assert.ok(game.player.invuln > 0);
    assert.ok(game.player.dash > 0);
    assert.ok(game.player.x > startX);
    assert.equal(game.afterimages.length, 3);

    // Keep an enemy alive so wave doesn't end while ticking
    game.enemies = [{ x: 950, y: 500, r: 12, speed: 0, hp: 99, maxhp: 99, type: 'infected', hit: 0, phase: 0 }];
    for (let i = 0; i < 20; i++) updateCombat(0.02, canvas);
    assert.equal(game.afterimages.length, 0);
  });

  it('drops Energy Cores, magnetizes/collects them, activates Overdrive, applies buffs, and extends by +0.45s', () => {
    game.enemies = [
      { x: game.player.x + 100, y: game.player.y, r: 12, speed: 0, hp: 1, maxhp: 1, type: 'infected', hit: 0, phase: 0 },
      { x: 950, y: 500, r: 12, speed: 0, hp: 99, maxhp: 99, type: 'infected', hit: 0, phase: 0 },
    ];
    game.bullets = [
      { x: game.player.x + 100, y: game.player.y, vx: 0, vy: 0, life: 0.5, damage: 2, color: '#ffd081', overdrive: false },
    ];
    updateCombat(0.016, canvas);
    assert.equal(game.cores.length, 1);

    // Move core inside magnet radius and verify it pulls toward player and gets collected
    const core = game.cores[0];
    core.x = game.player.x + OVERDRIVE_CONFIG.magnetRadius - 10;
    core.y = game.player.y;
    core.vx = 0;
    core.vy = 0;
    const energyBefore = game.energy;
    for (let i = 0; i < 30; i++) updateCombat(0.02, canvas);
    assert.equal(game.cores.length, 0);
    assert.ok(game.energy >= energyBefore + OVERDRIVE_CONFIG.coreValue);

    // Fill energy and activate Overdrive
    game.energy = game.maxEnergy;
    activateOverdrive();
    assert.equal(game.overdrive, OVERDRIVE_CONFIG.duration);
    assert.equal(game.energy, 0);
    assert.equal(game.stats.overdrivesUsed, 1);
    assert.ok(getEl('#gameFrame').classList.contains('overdrive-active'));

    // Verify Overdrive bullet flag & damage buff
    game.unlockedWeapons.push('sidearm');
    equipWeapon('sidearm');
    mouse.down = true;
    runtime.lastShot = -1000;
    updateCombat(0.016, canvas);
    mouse.down = false;
    assert.ok(game.bullets.some(b => b.overdrive === true));

    // Verify +0.45s extension when picking up a core during Overdrive
    game.overdrive = 2.0;
    game.cores.push({
      x: game.player.x + 4, y: game.player.y, vx: 0, vy: 0,
      value: 18, life: 5, maxLife: 11, pulse: 0,
    });
    updateCombat(0.016, canvas);
    assert.ok(game.overdrive > 2.35 && game.overdrive <= 2.45);
  });

  it('spawns Explosive Barrels, applies AoE blast + knockback, and chain-detonates nearby barrels', () => {
    assert.equal(game.barrels.length, SECTORS[0].barrels);

    game.barrels = [
      { id: 1, x: 400, y: 300, r: BARREL_CONFIG.radius, hp: 1, maxHp: 2, hit: 0, detonating: false, fuse: 0 },
      { id: 2, x: 470, y: 300, r: BARREL_CONFIG.radius, hp: 2, maxHp: 2, hit: 0, detonating: false, fuse: 0 },
    ];
    game.enemies = [
      { x: 420, y: 300, r: 12, speed: 0, hp: 12, maxhp: 12, type: 'brute', hit: 0, phase: 0 },
      { x: 950, y: 500, r: 12, speed: 0, hp: 99, maxhp: 99, type: 'infected', hit: 0, phase: 0 },
    ];
    game.player.x = 150;
    game.player.y = 300;
    game.bullets = [
      { x: 400, y: 300, vx: 0, vy: 0, life: 0.5, damage: 1, color: '#ffd081', overdrive: false },
    ];

    updateCombat(0.016, canvas);
    assert.equal(game.stats.barrelsDetonated, 1);
    assert.equal(game.enemies[0].hp, 12 - BARREL_CONFIG.enemyDamage);
    assert.ok(game.enemies[0].x > 420, 'Blast should knock enemy away from center');
    assert.equal(game.barrels.length, 1);
    assert.equal(game.barrels[0].detonating, true);

    // Advance past chainDelay so second barrel detonates and finishes brute
    for (let i = 0; i < 10; i++) updateCombat(0.02, canvas);
    assert.equal(game.stats.barrelsDetonated, 2);
    assert.equal(game.enemies.length, 1, 'Brute should be killed by chain blast');
  });

  it('handles Spitter projectile firing & player hit, Dasher telegraph & lunge', () => {
    // Spitter
    const spitter = {
      x: game.player.x + 220, y: game.player.y, r: 12, speed: 54, hp: 2, maxhp: 2,
      type: 'spitter', hit: 0, phase: 0, fireCd: 0.01, telegraph: 0, aimAngle: 0,
    };
    game.enemies = [spitter];
    updateCombat(0.02, canvas);
    assert.ok(spitter.telegraph > 0);
    for (let i = 0; i < 25; i++) updateCombat(0.02, canvas);
    assert.ok(game.enemyBullets.length >= 1);

    const hpBefore = game.health;
    game.player.invuln = 0;
    game.enemyBullets.push({
      x: game.player.x, y: game.player.y, vx: 0, vy: 0, r: 5, life: 1,
      damage: ENEMY_CONFIG.spitter.projDmg, color: '#b4ff5c',
    });
    updateCombat(0.016, canvas);
    assert.equal(game.health, hpBefore - ENEMY_CONFIG.spitter.projDmg);

    // Dasher
    const dasher = {
      x: game.player.x + 130, y: game.player.y, r: 12, speed: 78, hp: 2, maxhp: 2,
      type: 'dasher', hit: 0, phase: 0, cooldown: 0, telegraph: 0, dashTime: 0, dashAngle: 0,
    };
    game.enemies = [dasher];
    updateCombat(0.02, canvas);
    assert.ok(dasher.telegraph > 0);
    const startX = dasher.x;
    for (let i = 0; i < 30; i++) updateCombat(0.02, canvas);
    assert.ok(Math.abs(dasher.x - startX) > 40, 'Dasher should lunge after telegraph');
  });

  it('spawns Boss WARDEN MK-V on Sector 05 & Endless wave 5, enrages at <=50% HP, and drops 4 Cores on defeat', () => {
    game.wave = 4;
    game.enemies = [];
    startWave();
    game.spawnLeft = 0;
    const boss = game.enemies.find(e => e.type === 'boss');
    assert.ok(boss);
    assert.equal(boss.name, 'WARDEN MK-V');
    assert.ok(!getEl('#bossHud').classList.contains('hidden'));

    // 5-way volley
    boss.x = 500;
    boss.y = 140;
    boss.fireCd = 0.01;
    boss.chargeCd = 10;
    game.enemyBullets = [];
    updateCombat(0.02, canvas);
    assert.equal(game.enemyBullets.length, 5);

    // Enrage at <= 50% HP
    boss.hp = boss.maxhp * 0.5;
    const countBefore = game.enemies.length;
    updateCombat(0.02, canvas);
    assert.equal(boss.enraged, true);
    assert.equal(game.enemies.length, countBefore + 3);

    // Defeat boss
    const coresBefore = game.cores.length;
    boss.hp = 1;
    game.bullets = [{ x: boss.x, y: boss.y, vx: 0, vy: 0, life: 0.5, damage: 5, color: '#73f0ff', overdrive: true }];
    updateCombat(0.016, canvas);
    assert.equal(game.stats.bossesDefeated, 1);
    assert.ok(game.cores.length >= coresBefore + 4);
    assert.ok(getEl('#bossHud').classList.contains('hidden'));

    // Endless wave 5 boss check
    setupPlayingWave('endless');
    game.wave = 4;
    startWave();
    assert.ok(game.enemies.some(e => e.type === 'boss'));
  });

  it('applies Combo streak multiplier to cash/XP and resets after window decay', () => {
    game.cash = 0;
    game.enemies = [
      { x: 300, y: 300, r: 12, speed: 0, hp: 1, maxhp: 1, type: 'infected', hit: 0, phase: 0 },
      { x: 320, y: 300, r: 12, speed: 0, hp: 1, maxhp: 1, type: 'infected', hit: 0, phase: 0 },
      { x: 340, y: 300, r: 12, speed: 0, hp: 1, maxhp: 1, type: 'infected', hit: 0, phase: 0 },
      { x: 950, y: 500, r: 12, speed: 0, hp: 99, maxhp: 99, type: 'infected', hit: 0, phase: 0 },
    ];
    game.bullets = [
      { x: 300, y: 300, vx: 0, vy: 0, life: 0.5, damage: 2, color: '#ffd081', overdrive: false },
      { x: 320, y: 300, vx: 0, vy: 0, life: 0.5, damage: 2, color: '#ffd081', overdrive: false },
      { x: 340, y: 300, vx: 0, vy: 0, life: 0.5, damage: 2, color: '#ffd081', overdrive: false },
    ];

    updateCombat(0.016, canvas);
    assert.equal(game.combo, 3);
    assert.ok(game.cash > 24);
    assert.ok(!getEl('#comboBadge').classList.contains('hidden'));

    // Decay past COMBO_CONFIG.window
    const steps = Math.ceil((COMBO_CONFIG.window + 0.2) / 0.02);
    for (let i = 0; i < steps; i++) updateCombat(0.02, canvas);
    assert.equal(game.combo, 0);
    assert.ok(getEl('#comboBadge').classList.contains('hidden'));
  });

  it('renders all entity types via drawGame(ctx, canvas) without throwing', () => {
    game.overdrive = 2.5;
    game.barrels = [{ id: 10, x: 300, y: 250, r: 15, hp: 1, maxHp: 2, hit: 0.1, detonating: true, fuse: 0.05 }];
    game.cores = [{ x: 360, y: 250, vx: 0, vy: 0, value: 30, life: 1.5, maxLife: 11, pulse: 0.5 }];
    game.afterimages = [{ x: 450, y: 280, angle: 0, t: 0.14, maxT: 0.22 }];
    game.bullets = [
      { x: 480, y: 280, vx: 500, vy: 0, life: 0.5, damage: 1, color: '#73f0ff', overdrive: true },
      { x: 490, y: 290, vx: 500, vy: 0, life: 0.5, damage: 1, color: '#ffd081', overdrive: false },
      { x: 500, y: 280, vx: 960, vy: 0, life: 0.5, damage: 2.6, weaponId: 'railgun', color: '#c98cff', overdrive: false },
      { x: 510, y: 295, vx: 420, vy: 0, life: 0.5, damage: 2.1, weaponId: 'launcher', color: '#ff7043', overdrive: false },
    ];
    game.enemyBullets = [{ x: 520, y: 280, vx: -200, vy: 0, r: 6, life: 1, damage: 12, color: '#ff476f' }];
    game.shockwaves = [{ x: 300, y: 250, r: 45, startR: 10, maxR: 115, t: 0.18, maxT: 0.34, color: '#ff6d38' }];
    game.enemies = [
      { x: 600, y: 220, r: 12, speed: 48, hp: 1, maxhp: 2, type: 'infected', hit: 0, phase: 0 },
      { x: 620, y: 260, r: 17, speed: 36, hp: 2, maxhp: 4, type: 'brute', hit: 0.1, phase: 1 },
      { x: 660, y: 240, r: 12, speed: 54, hp: 1, maxhp: 2, type: 'spitter', hit: 0, phase: 2, telegraph: 0.2 },
      { x: 700, y: 280, r: 12, speed: 78, hp: 1, maxhp: 2, type: 'dasher', hit: 0, phase: 3, telegraph: 0.3, dashAngle: 3.1 },
      { x: 760, y: 260, r: 28, speed: 46, hp: 20, maxhp: 62, type: 'boss', name: 'WARDEN MK-V', hit: 0, phase: 0, enraged: true, telegraph: 0.3, dashAngle: 3.1 },
    ];
    addPopup(500, 200, 'x5 STREAK!', '#ffd05b', 14);

    assert.doesNotThrow(() => drawGame(makeMockCtx(), canvas));
  });

  it('supports Rail Lance piercing and Plasma Cannon AoE splash damage', () => {
    const e1 = { x: 200, y: 200, r: 12, speed: 0, hp: 5, maxhp: 5, type: 'infected', hit: 0, phase: 0 };
    const e2 = { x: 205, y: 200, r: 12, speed: 0, hp: 5, maxhp: 5, type: 'infected', hit: 0, phase: 0 };
    const e3 = { x: 400, y: 300, r: 12, speed: 0, hp: 5, maxhp: 5, type: 'infected', hit: 0, phase: 0 };
    const e4 = { x: 435, y: 300, r: 12, speed: 0, hp: 5, maxhp: 5, type: 'infected', hit: 0, phase: 0 };
    game.enemies = [e1, e2, e3, e4];
    game.barrels = [];
    game.bullets = [
      { x: 200, y: 200, vx: 10, vy: 0, life: 0.5, damage: 2, weaponId: 'railgun', pierce: 3, hitIds: new Set(), blastRadius: 0, color: '#c98cff', overdrive: false },
      { x: 400, y: 300, vx: 10, vy: 0, life: 0.5, damage: 2, weaponId: 'launcher', pierce: 0, hitIds: null, blastRadius: 72, color: '#ff7043', overdrive: false },
    ];

    updateCombat(0.016, canvas);
    assert.equal(e1.hp, 3);
    assert.equal(e2.hp, 3);
    assert.equal(e3.hp, 3);
    assert.ok(e4.hp < 5, 'Plasma Cannon splash should damage nearby e4');
  });

  it('changes map layout every level and blocks both player, enemies, and bullets on pillars', () => {
    resetGameState('tournament');
    startWave();
    const map1 = game.mapId;
    const obsCount1 = game.obstacles.length;
    assert.ok(obsCount1 >= 4);

    startWave();
    const map2 = game.mapId;
    assert.notEqual(map2, map1);

    // Place a single pillar right in front of player, enemy, and bullet
    game.obstacles = [{ id: 'test-pillar', x: 500, y: 250, w: 60, h: 60, cx: 0.53, cy: 0.5, nw: 0.06, nh: 0.1 }];
    game.player.x = 492;
    game.player.y = 280;
    game.player.r = 14;
    const enemy = { x: 568, y: 280, r: 12, speed: 50, hp: 3, maxhp: 3, type: 'infected', hit: 0, phase: 0 };
    game.enemies = [enemy];
    game.bullets = [{ x: 510, y: 280, vx: 300, vy: 0, life: 0.5, damage: 1, color: '#ffd081' }];

    updateCombat(0.016, canvas);
    assert.ok(game.player.x <= 500 - game.player.r + 0.01, 'Player must be pushed out of pillar');
    assert.ok(enemy.x >= 560 + enemy.r - 0.01, 'Enemy must be blocked outside pillar');
    assert.equal(game.bullets.length, 0, 'Bullet hitting pillar should be stopped');
  });

  it('spawns and collects medkit and ammo pickups on map', () => {
    resetGameState('tournament');
    startWave();
    assert.ok(game.pickups.some(p => p.type === 'medkit'));
    assert.ok(game.pickups.some(p => p.type === 'ammo'));

    game.health = 50;
    game.ammo.sidearm = 5;
    game.energy = 0;
    game.pickups = [
      { type: 'medkit', x: game.player.x, y: game.player.y, r: 13, life: 10, maxLife: 18, pulse: 0 },
      { type: 'ammo', x: game.player.x + 4, y: game.player.y, r: 13, life: 10, maxLife: 18, pulse: 0 },
    ];
    assert.doesNotThrow(() => drawGame(makeMockCtx(), canvas));

    updateCombat(0.016, canvas);
    assert.equal(game.health, 78);
    assert.ok(game.ammo.sidearm > 5);
    assert.equal(game.energy, 10);
    assert.equal(game.pickups.length, 0);
  });

  it('upgrades per-weapon damage, fire rate, and max ammo in store', () => {
    resetGameState('tournament');
    game.cash = 500;
    game.unlockedWeapons.push('sidearm');

    const dmgCost = weaponModCost('sidearm', 'dmg', 0);
    assert.equal(upgradeWeaponStat('sidearm', 'dmg'), true);
    assert.equal(game.cash, 500 - dmgCost);

    assert.equal(upgradeWeaponStat('sidearm', 'rate'), true);
    assert.equal(upgradeWeaponStat('sidearm', 'ammo'), true);

    const mods = getWeaponModMultipliers('sidearm', game.weaponUpgrades);
    assert.equal(mods.dmgMul, 1.25);
    assert.ok(mods.rateMul < 1);
    assert.equal(mods.ammoMul, 1.25);

    const sidearm = WEAPONS.find(w => w.id === 'sidearm');
    assert.equal(getWeaponEffectiveMaxAmmo(sidearm, game.weaponUpgrades), Math.round(sidearm.maxAmmo * 1.25));
    // Hands cannot upgrade ammo
    assert.equal(upgradeWeaponStat('hands', 'ammo'), false);
    assert.equal(upgradeWeaponStat('hands', 'dmg'), true);
  });
});
