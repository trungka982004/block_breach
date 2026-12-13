import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// Install minimal browser globals before importing modules that touch localStorage/document
const storage = new Map();
globalThis.localStorage = {
  getItem: k => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  clear: () => storage.clear(),
};
globalThis.window = globalThis.window || { devicePixelRatio: 1, addEventListener() {} };
globalThis.document = globalThis.document || {
  querySelector: () => null,
  createElement: () => ({ className: '', innerHTML: '', querySelector: () => ({ addEventListener() {} }) }),
};

const {
  WEAPONS,
  SECTORS,
  SHOP_ITEMS,
  OVERDRIVE_CONFIG,
  BARREL_CONFIG,
  ENEMY_CONFIG,
  COMBO_CONFIG,
} = await import('../src/config.js');
const { game, runtime, resetGameState } = await import('../src/state.js');
const { shopCost } = await import('../src/shop.js');

describe('Config & Game State', () => {
  it('defines all 6 weapons with valid combat stats', () => {
    assert.equal(WEAPONS.length, 6);
    assert.deepEqual(WEAPONS.map(w => w.id), ['hands', 'sidearm', 'shotgun', 'rifle', 'railgun', 'launcher']);
    for (const w of WEAPONS) {
      assert.ok(w.fireRate > 0);
      assert.ok(w.damageMul > 0);
      assert.ok(w.pellets >= 1);
    }
  });

  it('defines 10 tournament sectors with barrels, enemy chances, and bosses on Sector 05 & 10', () => {
    assert.equal(SECTORS.length, 10);
    assert.deepEqual(SECTORS.map(s => s.barrels), [2, 3, 3, 4, 4, 4, 5, 5, 5, 6]);
    assert.deepEqual(
      SECTORS.map(s => s.boss),
      [false, false, false, false, true, false, false, false, false, true],
    );
    assert.equal(SECTORS[0].spitterChance, 0);
    assert.ok(SECTORS[1].spitterChance > 0);
    assert.equal(SECTORS[1].dasherChance, 0);
    assert.ok(SECTORS[2].dasherChance > 0);
  });

  it('defines Overdrive, Barrel, Enemy, and Combo configs with expected values', () => {
    assert.equal(OVERDRIVE_CONFIG.maxEnergy, 100);
    assert.ok(OVERDRIVE_CONFIG.duration > 0);
    assert.ok(OVERDRIVE_CONFIG.fireRateMul < 1);
    assert.ok(OVERDRIVE_CONFIG.damageMul > 1);
    assert.ok(OVERDRIVE_CONFIG.speedMul > 1);

    assert.equal(BARREL_CONFIG.hp, 2);
    assert.ok(BARREL_CONFIG.blastRadius > 0);
    assert.ok(BARREL_CONFIG.chainDelay > 0);

    assert.equal(ENEMY_CONFIG.boss.name, 'WARDEN MK-V');
    assert.ok(ENEMY_CONFIG.spitter.rangeMax > ENEMY_CONFIG.spitter.rangeMin);
    assert.ok(ENEMY_CONFIG.dasher.dashSpeed > ENEMY_CONFIG.dasher.speed);

    assert.ok(COMBO_CONFIG.window > 0);
    assert.ok(COMBO_CONFIG.maxMul > 1);
    assert.ok(COMBO_CONFIG.step > 0);
  });

  it('scales repeatable shop item costs exponentially while keeping weapons fixed', () => {
    const sidearm = SHOP_ITEMS.find(i => i.id === 'sidearm');
    const damage = SHOP_ITEMS.find(i => i.id === 'damage');
    assert.equal(sidearm.repeatable, false);
    assert.equal(shopCost(sidearm, 0), sidearm.cost);
    assert.equal(shopCost(sidearm, 3), sidearm.cost);

    assert.equal(damage.repeatable, true);
    const c0 = shopCost(damage, 0);
    const c1 = shopCost(damage, 1);
    const c2 = shopCost(damage, 2);
    assert.equal(c0, damage.cost);
    assert.equal(c1, Math.round(damage.cost * 1.45));
    assert.equal(c2, Math.round(damage.cost * Math.pow(1.45, 2)));
    assert.ok(c2 > c1 && c1 > c0);
  });

  it('resets game state cleanly for tournament and endless modes', () => {
    runtime.W = 1000;
    runtime.H = 562;
    game.cash = 999;
    game.wave = 4;
    game.combo = 7;
    game.energy = 80;
    game.overdrive = 3;
    game.enemies.push({ x: 1, y: 1 });
    game.barrels.push({ id: 1 });
    game.enemyBullets.push({ x: 1, y: 1 });
    game.popups.push({ text: 'hi' });
    game.afterimages.push({ x: 1, y: 1 });
    game.stats.bossesDefeated = 2;

    resetGameState('tournament');
    assert.equal(game.gameMode, 'tournament');
    assert.equal(game.wave, 0);
    assert.equal(game.cash, 0);
    assert.equal(game.combo, 0);
    assert.equal(game.comboTimer, 0);
    assert.equal(game.energy, 0);
    assert.equal(game.overdrive, 0);
    assert.equal(game.player.x, 500);
    assert.equal(game.player.y, 281);
    assert.deepEqual(game.unlockedWeapons, ['hands']);
    assert.equal(game.enemies.length, 0);
    assert.equal(game.barrels.length, 0);
    assert.equal(game.enemyBullets.length, 0);
    assert.equal(game.popups.length, 0);
    assert.equal(game.afterimages.length, 0);
    assert.equal(game.stats.bossesDefeated, 0);
    assert.equal(game.stats.maxCombo, 0);

    resetGameState('endless');
    assert.equal(game.gameMode, 'endless');
    assert.equal(game.health, 100);
  });
});
