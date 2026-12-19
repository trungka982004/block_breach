import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { GameSimulation } from '../shared/src/simulation.js';
import {
  BARREL_CONFIG,
  ENEMY_CONFIG,
  OVERDRIVE_CONFIG,
  PICKUP_CONFIG,
  REVIVE_CONFIG,
  RIGS,
  SECTORS,
  WEAPON_MAP,
} from '../shared/src/constants.js';
import type { InputCommand } from '../shared/src/types.js';

function makeInput(overrides: Partial<InputCommand> = {}): InputCommand {
  return {
    seq: 1,
    moveX: 0,
    moveY: 0,
    aimAngle: 0,
    firing: false,
    dash: false,
    overdrive: false,
    ...overrides,
  };
}

describe('GameSimulation (Shared Deterministic Core)', () => {
  it('supports Solo and 2-player Co-op with enemy scaling and wave revive', () => {
    const solo = new GameSimulation({ mode: 'tournament', seed: 42 });
    solo.addPlayer('p1', 'ALPHA');
    solo.start('tournament');
    const soloCount = solo.spawnLeft;

    const coop = new GameSimulation({ mode: 'tournament', seed: 42 });
    const p1 = coop.addPlayer('p1', 'ALPHA')!;
    const p2 = coop.addPlayer('p2', 'BRAVO')!;
    coop.start('tournament');

    assert.equal(coop.players.size, 2);
    assert.ok(coop.spawnLeft > soloCount, 'Co-op wave should scale enemy count up');
    assert.notEqual(p1.color, p2.color);

    // Down p2, clear wave -> shop -> nextWave revives p2 at 50% HP
    p2.hp = 0;
    p2.alive = false;
    coop.spawnLeft = 0;
    coop.enemies = [];
    coop.step(1 / 60);
    assert.equal(coop.phase, 'shop');

    coop.nextWave('p1', true);
    assert.equal(coop.phase, 'playing');
    assert.equal(p2.alive, true);
    assert.equal(p2.hp, Math.round(p2.maxHp * 0.5));
  });

  it('blocks players, enemies, and bullets against arena pillars', () => {
    const sim = new GameSimulation({ mode: 'tournament', seed: 7 });
    const p1 = sim.addPlayer('p1', 'RUNNER')!;
    sim.start('tournament');
    sim.spawnLeft = 0;
    sim.enemies = [
      {
        id: 1, type: 'infected', x: 920, y: 500, r: 12, hp: 99, maxHp: 99,
        speed: 0, hit: 0, phase: 0, telegraph: 0, fireCd: 0, chargeCd: 0,
        dashTime: 0, dashAngle: 0, enraged: false,
      },
    ];

    assert.ok(sim.obstacles.length > 0, 'Sector should build pillar obstacles');
    const pillar = sim.obstacles[0];

    // Push player right into pillar left edge and step moving right
    p1.x = pillar.x - p1.r - 1;
    p1.y = pillar.y + pillar.h / 2;
    sim.applyInput('p1', makeInput({ seq: 1, moveX: 1, moveY: 0 }));
    for (let i = 0; i < 20; i++) sim.step(1 / 60);
    assert.ok(p1.x <= pillar.x - p1.r + 0.5, 'Player should be blocked by pillar');

    // Bullet fired into pillar should be destroyed
    sim.bullets.push({
      id: 999,
      ownerId: 'p1',
      fromEnemy: false,
      x: pillar.x - 4,
      y: pillar.y + pillar.h / 2,
      vx: 600,
      vy: 0,
      r: 3,
      life: 1,
      damage: 1,
      color: '#00f5d4',
      overdrive: false,
    });
    sim.step(1 / 60);
    assert.equal(sim.bullets.length, 0, 'Bullet hitting pillar should be removed');

    // Enemy pushed into pillar should stay outside pillar bounds
    sim.enemies.push({
      id: 888,
      type: 'infected',
      x: pillar.x + pillar.w / 2,
      y: pillar.y + pillar.h / 2,
      r: 12,
      hp: 5,
      maxHp: 5,
      speed: 50,
      hit: 0,
      phase: 0,
      telegraph: 0,
      fireCd: 0,
      chargeCd: 0,
      dashTime: 0,
      dashAngle: 0,
      enraged: false,
    });
    sim.step(1 / 60);
    const e = sim.enemies[1];
    const inside =
      e.x > pillar.x && e.x < pillar.x + pillar.w &&
      e.y > pillar.y && e.y < pillar.y + pillar.h;
    assert.equal(inside, false, 'Enemy should be pushed out of pillar');
  });

  it('activates Overdrive with infinite ammo and +0.45s core pickup extension', () => {
    const sim = new GameSimulation({ mode: 'tournament', seed: 99 });
    const p1 = sim.addPlayer('p1', 'RUNNER')!;
    sim.start('tournament');
    sim.spawnLeft = 0;
    sim.enemies = [
      {
        id: 1, type: 'infected', x: 920, y: 500, r: 12, hp: 99, maxHp: 99,
        speed: 0, hit: 0, phase: 0, telegraph: 0, fireCd: 0, chargeCd: 0,
        dashTime: 0, dashAngle: 0, enraged: false,
      },
    ];

    p1.cash = 200;
    sim.phase = 'shop';
    assert.equal(sim.buyShopItem('p1', 'sidearm'), true);
    sim.phase = 'playing';
    p1.ammo.sidearm = 5;
    p1.energy = p1.maxEnergy;

    sim.applyInput('p1', makeInput({ seq: 2, overdrive: true, firing: true, weaponId: 'sidearm' }));
    const events = sim.step(1 / 60);
    assert.ok(events.some(e => e.type === 'overdrive'));
    assert.ok(p1.overdrive > 0);
    assert.equal(p1.energy, 0);
    assert.equal(p1.ammo.sidearm, 5, 'Overdrive should grant infinite ammo');
    assert.equal(sim.stats.overdrivesUsed, 1);

    // Core pickup during Overdrive extends duration
    p1.overdrive = 2.0;
    sim.cores.push({
      id: 77, x: p1.x + 2, y: p1.y, vx: 0, vy: 0,
      value: OVERDRIVE_CONFIG.coreValue, life: 5, maxLife: 11, pulse: 0,
    });
    sim.step(1 / 60);
    assert.ok(p1.overdrive > 2.4, 'Picking up core during Overdrive should extend timer');
  });

  it('detonates Explosive Barrels with AoE damage and fuse-delayed chain detonation', () => {
    const sim = new GameSimulation({ mode: 'tournament', seed: 12 });
    const p1 = sim.addPlayer('p1', 'RUNNER')!;
    sim.start('tournament');
    sim.spawnLeft = 0;
    p1.x = 120;
    p1.y = 280;

    sim.barrels = [
      { id: 1, x: 400, y: 280, r: BARREL_CONFIG.radius, hp: 1, maxHp: 2, hit: 0, detonating: false, fuse: 0 },
      { id: 2, x: 470, y: 280, r: BARREL_CONFIG.radius, hp: 2, maxHp: 2, hit: 0, detonating: false, fuse: 0 },
    ];
    sim.enemies = [
      {
        id: 10, type: 'brute', x: 425, y: 280, r: 17, hp: 12, maxHp: 12,
        speed: 0, hit: 0, phase: 0, telegraph: 0, fireCd: 0, chargeCd: 0,
        dashTime: 0, dashAngle: 0, enraged: false,
      },
      {
        id: 11, type: 'infected', x: 920, y: 500, r: 12, hp: 99, maxHp: 99,
        speed: 0, hit: 0, phase: 0, telegraph: 0, fireCd: 0, chargeCd: 0,
        dashTime: 0, dashAngle: 0, enraged: false,
      },
    ];
    sim.bullets = [
      {
        id: 50, ownerId: 'p1', fromEnemy: false, x: 400, y: 280, vx: 0, vy: 0,
        r: 3, life: 0.5, damage: 1, color: '#fee440', overdrive: false,
      },
    ];

    sim.step(1 / 60);
    assert.equal(sim.stats.barrelsDetonated, 1);
    assert.equal(sim.barrels.length, 1);
    assert.equal(sim.barrels[0].detonating, true);
    assert.equal(sim.enemies[0].hp, 12 - BARREL_CONFIG.enemyDamage);

    // Step past chainDelay (0.12s) -> second barrel detonates and finishes brute
    for (let i = 0; i < 15; i++) sim.step(1 / 60);
    assert.equal(sim.stats.barrelsDetonated, 2);
    assert.equal(sim.enemies.length, 1, 'Chain blast should finish the brute');
  });

  it('collects Medkit and Ammo pickups properly', () => {
    const sim = new GameSimulation({ mode: 'tournament', seed: 5 });
    const p1 = sim.addPlayer('p1', 'RUNNER')!;
    sim.start('tournament');
    sim.spawnLeft = 0;
    sim.enemies = [
      {
        id: 1, type: 'infected', x: 920, y: 500, r: 12, hp: 99, maxHp: 99,
        speed: 0, hit: 0, phase: 0, telegraph: 0, fireCd: 0, chargeCd: 0,
        dashTime: 0, dashAngle: 0, enraged: false,
      },
    ];

    p1.cash = 100;
    sim.phase = 'shop';
    assert.equal(sim.buyShopItem('p1', 'sidearm'), true);
    sim.phase = 'playing';
    p1.hp = 50;
    p1.ammo.sidearm = 10;

    sim.pickups.push(
      { id: 1, type: 'medkit', x: p1.x, y: p1.y, amount: PICKUP_CONFIG.medkitHeal, life: 10, maxLife: 14, pulse: 0 },
      { id: 2, type: 'ammo', x: p1.x + 2, y: p1.y, amount: 1, life: 10, maxLife: 14, pulse: 0 },
    );

    const events = sim.step(1 / 60);
    assert.equal(p1.hp, 50 + PICKUP_CONFIG.medkitHeal);
    assert.ok(p1.ammo.sidearm > 10, 'Ammo pickup should refill unlocked weapon ammo');
    assert.equal(sim.pickups.length, 0);
    assert.ok(events.some(e => e.type === 'pickup' && e.pickupType === 'medkit'));
    assert.ok(events.some(e => e.type === 'pickup' && e.pickupType === 'ammo'));
  });

  it('spawns Boss WARDEN MK-V on Sector 05, enrages at <=50% HP, and handles shop/weapon upgrades', () => {
    const sim = new GameSimulation({ mode: 'tournament', seed: 101 });
    const p1 = sim.addPlayer('p1', 'RUNNER')!;
    sim.start('tournament');

    // Shop + per-weapon upgrades (valid only in shop phase)
    sim.phase = 'shop';
    p1.cash = 500;
    assert.equal(sim.buyShopItem('p1', 'sidearm'), true);
    const maxAmmoBefore = sim.getWeaponMaxAmmo(p1, 'sidearm');
    assert.equal(sim.upgradeWeapon('p1', 'sidearm', 'damage'), true);
    assert.equal(sim.upgradeWeapon('p1', 'sidearm', 'rate'), true);
    assert.equal(sim.upgradeWeapon('p1', 'sidearm', 'mag'), true);
    assert.equal(p1.weaponUpgrades.sidearm.damage, 1);
    assert.equal(p1.weaponUpgrades.sidearm.rate, 1);
    assert.equal(p1.weaponUpgrades.sidearm.mag, 1);
    assert.ok(sim.getWeaponMaxAmmo(p1, 'sidearm') > maxAmmoBefore);
    assert.ok(WEAPON_MAP.sidearm.maxAmmo < sim.getWeaponMaxAmmo(p1, 'sidearm'));

    // Jump to Sector 05 (Mid-Boss wave)
    sim.wave = 4;
    sim.phase = 'shop';
    sim.nextWave('p1', true);
    assert.equal(sim.wave, 5);
    const boss = sim.enemies.find(e => e.type === 'boss');
    assert.ok(boss, 'Mid-Boss WARDEN MK-V should spawn on Sector 05');
    assert.equal(boss.name, ENEMY_CONFIG.boss.name);

    // Enrage at <= 50% HP
    sim.spawnLeft = 0;
    boss.hp = boss.maxHp * 0.45;
    const countBefore = sim.enemies.length;
    const evs = sim.step(1 / 60);
    assert.equal(boss.enraged, true);
    assert.equal(sim.enemies.length, countBefore + 3, 'Boss enrage should spawn 3 reinforcements');
    assert.ok(evs.some(e => e.type === 'boss_enrage'));

    // Snapshot & summary serialization (10 sectors + map layout metadata)
    const snap = sim.getSnapshot();
    assert.equal(snap.wave, 5);
    assert.equal(snap.totalSectors, 10);
    assert.ok(snap.floorPattern);
    assert.ok(snap.mapName);
    assert.equal(snap.players.length, 1);
    const summary = sim.getRunSummary();
    assert.equal(summary.mode, 'tournament');

    // Jump to Sector 10 (Final Boss APEX CORE)
    sim.wave = SECTORS.length - 1;
    sim.phase = 'shop';
    sim.nextWave('p1', true);
    assert.equal(sim.wave, 10);
    assert.ok(sim.enemies.some(e => e.type === 'apex'), 'Final Boss APEX CORE should spawn on Sector 10');
  });

  it('supports Rail Lance piercing 3 targets and Plasma Cannon AoE splash', () => {
    const sim = new GameSimulation({ mode: 'tournament', seed: 202 });
    const p1 = sim.addPlayer('p1', 'RUNNER')!;
    sim.start('tournament');
    sim.spawnLeft = 0;
    sim.obstacles = [];
    sim.barrels = [];

    p1.cash = 1000;
    sim.phase = 'shop';
    assert.equal(sim.buyShopItem('p1', 'railgun'), true);
    assert.equal(sim.buyShopItem('p1', 'launcher'), true);
    sim.phase = 'playing';

    // Line up 3 enemies along +X for Rail Lance pierce test
    p1.x = 120;
    p1.y = 280;
    sim.enemies = [
      { id: 1, type: 'brute', x: 180, y: 280, r: 17, hp: 10, maxHp: 10, speed: 0, hit: 0, phase: 0, telegraph: 0, fireCd: 0, chargeCd: 0, dashTime: 0, dashAngle: 0, enraged: false },
      { id: 2, type: 'brute', x: 230, y: 280, r: 17, hp: 10, maxHp: 10, speed: 0, hit: 0, phase: 0, telegraph: 0, fireCd: 0, chargeCd: 0, dashTime: 0, dashAngle: 0, enraged: false },
      { id: 3, type: 'brute', x: 280, y: 280, r: 17, hp: 10, maxHp: 10, speed: 0, hit: 0, phase: 0, telegraph: 0, fireCd: 0, chargeCd: 0, dashTime: 0, dashAngle: 0, enraged: false },
      { id: 4, type: 'infected', x: 900, y: 500, r: 12, hp: 99, maxHp: 99, speed: 0, hit: 0, phase: 0, telegraph: 0, fireCd: 0, chargeCd: 0, dashTime: 0, dashAngle: 0, enraged: false },
    ];

    sim.applyInput('p1', makeInput({ seq: 1, aimAngle: 0, firing: true, weaponId: 'railgun' }));
    sim.step(1 / 60);
    sim.applyInput('p1', makeInput({ seq: 2, aimAngle: 0, firing: false, weaponId: 'railgun' }));
    for (let i = 0; i < 60; i++) sim.step(1 / 60);

    // All 3 lined-up enemies should have been damaged by the single piercing rail shot
    assert.ok(sim.enemies[0].hp < 10 && sim.enemies[1].hp < 10 && sim.enemies[2].hp < 10, 'Rail Lance should pierce 3 targets');

    // Plasma Cannon AoE splash test
    const splashTarget = sim.enemies[1];
    const hpBeforeSplash = splashTarget.hp;
    sim.enemies[0].x = 200;
    splashTarget.x = 235; // within launcher blastRadius (72)
    sim.applyInput('p1', makeInput({ seq: 3, aimAngle: 0, firing: true, weaponId: 'launcher' }));
    let sawExplosion = false;
    for (let i = 0; i < 40; i++) {
      const evs = sim.step(1 / 60);
      if (evs.some(e => e.type === 'explosion')) sawExplosion = true;
      sim.applyInput('p1', makeInput({ seq: 4 + i, aimAngle: 0, firing: false, weaponId: 'launcher' }));
    }
    assert.equal(sawExplosion, true, 'Plasma Cannon should emit explosion event on impact');
    assert.ok(splashTarget.hp < hpBeforeSplash, 'Nearby enemy should take AoE splash damage');
  });

  it('applies restored cyberware upgrades (crit, blast, magnet, stamina) and Dasher lunge/pillar stop', () => {
    const sim = new GameSimulation({ mode: 'tournament', seed: 303 });
    const p1 = sim.addPlayer('p1', 'RUNNER')!;
    sim.start('tournament');
    sim.spawnLeft = 0;

    p1.cash = 1000;
    sim.phase = 'shop';
    assert.equal(sim.buyShopItem('p1', 'crit'), true);
    assert.equal(sim.buyShopItem('p1', 'blast'), true);
    assert.equal(sim.buyShopItem('p1', 'magnet'), true);
    assert.equal(sim.buyShopItem('p1', 'stamina'), true);
    assert.ok(p1.critChance > 0);
    assert.ok(p1.blastMul > 1);
    assert.ok(p1.coreMagnetMul > 1);
    assert.ok(p1.coreEnergyMul > 1);
    assert.ok(p1.staminaRegenMul > 1);

    // Dasher telegraph -> lunge -> stopped by pillar
    sim.phase = 'playing';
    const pillar = sim.obstacles[0];
    p1.x = pillar.x + pillar.w + 40;
    p1.y = pillar.y + pillar.h / 2;
    const dasher = {
      id: 500, type: 'dasher' as const,
      x: pillar.x - 40, y: pillar.y + pillar.h / 2,
      r: 12, hp: 5, maxHp: 5, speed: ENEMY_CONFIG.dasher.speed,
      hit: 0, phase: 0, telegraph: 0, fireCd: 0, chargeCd: 0,
      dashTime: 0, dashAngle: 0, enraged: false,
    };
    sim.enemies = [dasher];
    sim.step(1 / 60);
    assert.ok(dasher.telegraph > 0, 'Dasher within chargeRange should enter telegraph');

    for (let i = 0; i < 45; i++) sim.step(1 / 60);
    assert.ok(dasher.x <= pillar.x - dasher.r + 1, 'Dasher lunge should stop cleanly at pillar');
  });

  it('initializes all 3 Cyber-Rigs (edgerunner, vanguard, netrunner) and preserves rig stats on restart', () => {
    const sim = new GameSimulation({ mode: 'tournament', seed: 404 });
    const pEdge = sim.addPlayer('p1', 'EDGE', 'edgerunner')!;
    const pVan = sim.addPlayer('p2', 'TANK', 'vanguard')!;
    const pNet = sim.addPlayer('p3', 'HACK', 'netrunner')!;
    sim.start('tournament');

    assert.equal(pEdge.rigId, 'edgerunner');
    assert.equal(pEdge.maxHp, RIGS.edgerunner.maxHp);
    assert.equal(pEdge.speedMul, RIGS.edgerunner.speedMul);
    assert.equal(pEdge.staminaRegenMul, RIGS.edgerunner.staminaRegenMul);

    assert.equal(pVan.rigId, 'vanguard');
    assert.equal(pVan.maxHp, 135);
    assert.equal(pVan.hp, 135);
    assert.equal(pVan.blastMul, RIGS.vanguard.blastMul);
    assert.equal(pVan.damageMul, RIGS.vanguard.damageMul);

    assert.equal(pNet.rigId, 'netrunner');
    assert.equal(pNet.maxHp, 90);
    assert.equal(pNet.overdriveDuration, 7.0);
    assert.equal(pNet.coreEnergyMul, RIGS.netrunner.coreEnergyMul);
    assert.equal(pNet.rateMul, RIGS.netrunner.rateMul);

    // Restart should preserve each player's rig bonuses
    sim.restart('tournament');
    assert.equal(pVan.rigId, 'vanguard');
    assert.equal(pVan.maxHp, 135);
    assert.equal(pNet.rigId, 'netrunner');
    assert.equal(pNet.overdriveDuration, 7.0);
  });

  it('revives a downed Co-op teammate after 2.5s proximity and decays progress when out of range', () => {
    const sim = new GameSimulation({ mode: 'tournament', seed: 505 });
    const p1 = sim.addPlayer('p1', 'ALLY', 'edgerunner')!;
    const p2 = sim.addPlayer('p2', 'DOWNED', 'vanguard')!;
    sim.start('tournament');
    sim.spawnLeft = 0;
    sim.enemies = [
      {
        id: 1, type: 'infected', x: 920, y: 500, r: 12, hp: 99, maxHp: 99,
        speed: 0, hit: 0, phase: 0, telegraph: 0, fireCd: 0, chargeCd: 0,
        dashTime: 0, dashAngle: 0, enraged: false,
      },
    ];

    p2.alive = false;
    p2.hp = 0;
    p2.reviveProgress = 0;
    p2.x = 400;
    p2.y = 300;
    // Place p1 within REVIVE_CONFIG.radius (58px)
    p1.x = 420;
    p1.y = 300;

    // Step 1.0s -> progress should be ~0.4
    for (let i = 0; i < 60; i++) sim.step(1 / 60);
    assert.ok(p2.reviveProgress > 0.35 && p2.reviveProgress < 0.45);
    assert.equal(p2.alive, false);

    // Move p1 out of range -> progress should decay
    const progBeforeDecay = p2.reviveProgress;
    p1.x = 600;
    for (let i = 0; i < 15; i++) sim.step(1 / 60);
    assert.ok(p2.reviveProgress < progBeforeDecay, 'Revive progress should decay when teammate leaves zone');

    // Move p1 back in range and complete the 2.5s revive
    p1.x = 415;
    let sawReviveEvent = false;
    for (let i = 0; i < 160; i++) {
      const evs = sim.step(1 / 60);
      if (evs.some(e => e.type === 'revive' && e.playerId === 'p2')) {
        sawReviveEvent = true;
        break;
      }
    }
    assert.equal(sawReviveEvent, true, 'Completing proximity revive should emit revive event');
    assert.equal(p2.alive, true);
    assert.equal(p2.hp, Math.round(p2.maxHp * REVIVE_CONFIG.healRatio));
    assert.ok(p2.invuln > 0);
    assert.equal(p2.reviveProgress, 0);
  });

  it('applies MetaTalents bonuses, preserves them on restart, and calculates shardsEarned', () => {
    const sim = new GameSimulation({ mode: 'tournament', seed: 606 });
    const p1 = sim.addPlayer('p1', 'META', 'edgerunner', {
      vitality: 3,
      firepower: 2,
      greed: 4,
      surge: 5,
    })!;
    sim.start('tournament');

    assert.equal(p1.maxHp, RIGS.edgerunner.maxHp + 30);
    assert.equal(p1.hp, p1.maxHp);
    assert.ok(Math.abs(p1.damageMul - RIGS.edgerunner.damageMul * 1.12) < 1e-6);
    assert.equal(p1.cash, 60);
    assert.equal(p1.energy, 60);

    sim.restart('tournament');
    assert.equal(p1.maxHp, RIGS.edgerunner.maxHp + 30);
    assert.equal(p1.cash, 60);
    assert.equal(p1.energy, 60);

    const summary = sim.getRunSummary();
    assert.ok(summary.shardsEarned >= 5, 'RunSummary should compute shardsEarned');
  });

  it('spawns Sector 10 APEX CORE with sweeping laser/enrage and Sector 04+ dynamic hazards', () => {
    const sim = new GameSimulation({ mode: 'tournament', seed: 707 });
    const p1 = sim.addPlayer('p1', 'RUNNER', 'edgerunner')!;
    sim.start('tournament');

    // Jump to Sector 04 -> verify overdrive_pad & laser_gate hazards
    sim.wave = 3;
    sim.phase = 'shop';
    sim.nextWave('p1', true);
    sim.spawnLeft = 0;
    sim.enemies = [
      {
        id: 99, type: 'infected', x: 920, y: 500, r: 12, hp: 99, maxHp: 99,
        speed: 0, hit: 0, phase: 0, telegraph: 0, fireCd: 0, chargeCd: 0,
        dashTime: 0, dashAngle: 0, enraged: false,
      },
    ];
    const snap4 = sim.getSnapshot();
    const pad = snap4.hazards.find(h => h.type === 'overdrive_pad');
    const gate = snap4.hazards.find(h => h.type === 'laser_gate');
    assert.ok(pad, 'Sector 04 should spawn an overdrive_pad');
    assert.ok(gate, 'Sector 04 should spawn at least one laser_gate');

    // Stand on overdrive_pad -> energy & stamina gain
    p1.x = pad.x;
    p1.y = pad.y;
    p1.energy = 0;
    p1.stamina = 20;
    for (let i = 0; i < 30; i++) sim.step(1 / 60);
    assert.ok(p1.energy > 5, 'Standing on overdrive_pad should charge energy');
    assert.ok(p1.stamina > 25, 'Standing on overdrive_pad should regen stamina');

    // Force laser_gate active in open space and place player on beam segment -> takes 16 dmg
    sim.obstacles = [];
    const liveGate = sim.hazards.find(h => h.type === 'laser_gate')!;
    liveGate.phase = 'active';
    liveGate.timer = 1.0;
    p1.x = (liveGate.x + (liveGate.x2 ?? liveGate.x)) / 2;
    p1.y = (liveGate.y + (liveGate.y2 ?? liveGate.y)) / 2;
    p1.invuln = 0;
    const hpBeforeGate = p1.hp;
    sim.step(1 / 60);
    assert.equal(p1.hp, hpBeforeGate - 16, 'Active laser_gate should deal 16 damage');

    // Jump to Sector 10 -> APEX CORE
    sim.wave = 9;
    sim.phase = 'shop';
    sim.nextWave('p1', true);
    sim.spawnLeft = 0;
    const apex = sim.enemies.find(e => e.type === 'apex');
    assert.ok(apex, 'Sector 10 should spawn APEX CORE');
    assert.equal(apex.name, ENEMY_CONFIG.apex.name);

    // Trigger laser telegraph -> active sweep
    apex.x = 500;
    apex.y = 140;
    apex.chargeCd = 0.01;
    apex.fireCd = 10;
    sim.step(1 / 60);
    assert.ok((apex.laserTelegraph ?? 0) > 0, 'APEX CORE should enter laser telegraph');
    for (let i = 0; i < 60; i++) sim.step(1 / 60);
    assert.ok((apex.laserActive ?? 0) > 0, 'APEX CORE should transition to active laser sweep');

    // Trigger enrage below 50% HP -> spawns 3 reinforcements (2 dasher + 1 spitter)
    apex.hp = apex.maxHp * 0.45;
    const countBeforeEnrage = sim.enemies.length;
    sim.step(1 / 60);
    assert.equal(apex.enraged, true);
    assert.equal(sim.enemies.length, countBeforeEnrage + 3);
  });
});
