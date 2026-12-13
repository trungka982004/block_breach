import {
  WEAPONS,
  SECTORS,
  ENEMY_CONFIG,
  COMBO_CONFIG,
  OVERDRIVE_CONFIG,
  BARREL_CONFIG,
  MAP_LAYOUTS,
  PICKUP_CONFIG,
} from './config.js';
import { game, runtime, keys, mouse, getWeaponModMultipliers, getWeaponEffectiveMaxAmmo } from './state.js';
import {
  sfx,
  playExplosionSfx,
  playOverdriveSfx,
  playCorePickupSfx,
  playDashSfx,
  playEnemyShotSfx,
  playBossSpawnSfx,
  playHitPlayerSfx,
  playComboSfx,
} from './audio.js';
import { ui, toast, syncHud, renderTelemetry } from './ui.js';
import { openShop } from './shop.js';

let nextBarrelId = 1;

export function addParticle(x, y, color, n = 7) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 35 + Math.random() * 150;
    game.particles.push({
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      t: 0.18 + Math.random() * 0.38,
      max: 0.56,
      color,
      size: 2 + Math.random() * 3,
    });
  }
}

export function addPopup(x, y, text, color = '#fff', size = 12) {
  game.popups.push({
    x,
    y,
    vy: -34,
    text,
    color,
    size,
    t: 0.75,
    maxT: 0.75,
  });
}

export function equipWeapon(id, notify = false) {
  if (!game.unlockedWeapons.includes(id)) return;
  const w = WEAPONS.find(x => x.id === id);
  if (!w) return;
  game.weaponId = w.id;
  game.weapon = w.name;
  game.hasGun = w.id !== 'hands';
  if (notify) toast(`EQUIPPED: ${w.name} [${w.key}]`);
  syncHud();
}

export function cycleWeapon(dir = 1) {
  if (game.unlockedWeapons.length < 2) return;
  const idx = game.unlockedWeapons.indexOf(game.weaponId);
  const next = (idx + dir + game.unlockedWeapons.length) % game.unlockedWeapons.length;
  equipWeapon(game.unlockedWeapons[next], true);
}

function addEnergy(amount) {
  if (game.overdrive > 0 || amount <= 0) return;
  const wasReady = game.energy >= game.maxEnergy;
  game.energy = Math.min(game.maxEnergy, game.energy + amount);
  if (!wasReady && game.energy >= game.maxEnergy) {
    toast('OVERDRIVE READY — PRESS [E] OR [RMB]!');
  }
}

function circleIntersectsRect(cx, cy, r, rect) {
  const nearestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy < r * r;
}

function resolveCircleRect(entity, rect) {
  const r = entity.r || 14;
  const nearestX = Math.max(rect.x, Math.min(entity.x, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(entity.y, rect.y + rect.h));
  const dx = entity.x - nearestX;
  const dy = entity.y - nearestY;
  const distSq = dx * dx + dy * dy;
  if (distSq >= r * r) return false;

  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const push = r - dist;
    entity.x += (dx / dist) * push;
    entity.y += (dy / dist) * push;
    return true;
  }

  const left = entity.x - rect.x;
  const right = rect.x + rect.w - entity.x;
  const top = entity.y - rect.y;
  const bottom = rect.y + rect.h - entity.y;
  const minSide = Math.min(left, right, top, bottom);
  if (minSide === left) entity.x = rect.x - r;
  else if (minSide === right) entity.x = rect.x + rect.w + r;
  else if (minSide === top) entity.y = rect.y - r;
  else entity.y = rect.y + rect.h + r;
  return true;
}

export function resolveObstacles(entity) {
  let hit = false;
  for (const obs of game.obstacles || []) {
    if (resolveCircleRect(entity, obs)) hit = true;
  }
  return hit;
}

function moveEnemyWithObstacles(e, vx, vy, dt) {
  const prevX = e.x;
  const prevY = e.y;
  e.x += vx * dt;
  e.y += vy * dt;
  if (resolveObstacles(e)) {
    const moved = Math.hypot(e.x - prevX, e.y - prevY);
    const desired = Math.hypot(vx * dt, vy * dt);
    if (desired > 0.001 && moved < desired * 0.45) {
      const p = game.player;
      const sx = -vy;
      const sy = vx;
      const dot = p ? (p.x - e.x) * sx + (p.y - e.y) * sy : 1;
      const sign = dot >= 0 ? 1 : -1;
      const sLen = Math.hypot(sx, sy) || 1;
      const speed = Math.hypot(vx, vy);
      e.x += (sx / sLen) * sign * speed * 0.75 * dt;
      e.y += (sy / sLen) * sign * speed * 0.75 * dt;
      resolveObstacles(e);
    }
  }
}

export function syncObstacleBounds() {
  const W = runtime.W;
  const H = runtime.H;
  for (const obs of game.obstacles || []) {
    const w = Math.max(28, Math.round(obs.nw * W));
    const h = Math.max(28, Math.round(obs.nh * H));
    obs.w = w;
    obs.h = h;
    obs.x = Math.round(obs.cx * W - w / 2);
    obs.y = Math.round(obs.cy * H - h / 2);
  }
  if (game.player) resolveObstacles(game.player);
  for (const e of game.enemies || []) resolveObstacles(e);
}

export function loadMapLayout(waveIndex) {
  const layout = MAP_LAYOUTS[(Math.max(1, waveIndex) - 1) % MAP_LAYOUTS.length];
  game.mapId = layout.id;
  game.mapName = layout.name;
  game.floorPattern = layout.floorPattern || 'grid';
  game.obstacles = layout.pillars.map((p, idx) => ({
    id: `${layout.id}-${idx}`,
    cx: p.cx,
    cy: p.cy,
    nw: p.w,
    nh: p.h,
    x: 0,
    y: 0,
    w: 0,
    h: 0,
  }));
  syncObstacleBounds();
}

export function refillAmmo(pct = 1) {
  game.ammo = game.ammo || {};
  for (const w of WEAPONS) {
    if (!Number.isFinite(w.maxAmmo)) continue;
    const maxAmmo = getWeaponEffectiveMaxAmmo(w, game.weaponUpgrades);
    const cur = game.ammo[w.id] ?? maxAmmo;
    const add = Math.ceil(w.maxAmmo * pct);
    game.ammo[w.id] = Math.min(maxAmmo, cur + add);
  }
}

export function spawnPickup(forcedType = null, pos = null) {
  const W = runtime.W;
  const H = runtime.H;
  const pad = PICKUP_CONFIG.edgePad;
  const px = game.player ? game.player.x : W / 2;
  const py = game.player ? game.player.y : H / 2;

  let x = pos?.x;
  let y = pos?.y;
  if (x == null || y == null) {
    for (let attempt = 0; attempt < 35; attempt++) {
      const cx = pad + Math.random() * Math.max(1, W - pad * 2);
      const cy = pad + Math.random() * Math.max(1, H - pad * 2);
      if (Math.hypot(cx - px, cy - py) < 85) continue;
      if ((game.obstacles || []).some(obs => circleIntersectsRect(cx, cy, 24, obs))) continue;
      if ((game.barrels || []).some(b => Math.hypot(cx - b.x, cy - b.y) < 42)) continue;
      x = cx;
      y = cy;
      break;
    }
  }
  if (x == null || y == null) return null;

  const lowHp = game.health < game.maxHealth * 0.65;
  const type = forcedType || (Math.random() < (lowHp ? 0.6 : 0.45) ? 'medkit' : 'ammo');
  const cfg = PICKUP_CONFIG[type];
  const pickup = {
    type,
    x,
    y,
    r: cfg.radius,
    life: cfg.life,
    maxLife: cfg.life,
    pulse: Math.random() * 6.28,
  };
  game.pickups = game.pickups || [];
  game.pickups.push(pickup);
  return pickup;
}

function spawnBarrels() {
  game.barrels = [];
  const count = game.gameMode === 'tournament'
    ? (SECTORS[game.wave - 1]?.barrels ?? 3)
    : Math.min(5, 2 + Math.floor(game.wave / 2));

  const W = runtime.W;
  const H = runtime.H;
  const padX = Math.min(BARREL_CONFIG.edgePad, Math.max(36, W * 0.2));
  const padY = Math.min(BARREL_CONFIG.edgePad, Math.max(36, H * 0.2));
  const px = game.player ? game.player.x : W / 2;
  const py = game.player ? game.player.y : H / 2;

  for (let i = 0; i < count; i++) {
    let placed = null;
    for (let attempt = 0; attempt < 40; attempt++) {
      const x = padX + Math.random() * Math.max(1, W - padX * 2);
      const y = padY + Math.random() * Math.max(1, H - padY * 2);
      if (Math.hypot(x - px, y - py) < BARREL_CONFIG.minSpawnDist) continue;
      const inObstacle = (game.obstacles || []).some(obs =>
        circleIntersectsRect(x, y, BARREL_CONFIG.radius + 14, obs)
      );
      if (inObstacle) continue;
      const tooClose = game.barrels.some(
        b => Math.hypot(x - b.x, y - b.y) < BARREL_CONFIG.minBarrelDist
      );
      if (tooClose) continue;
      placed = { x, y };
      break;
    }

    if (placed) {
      game.barrels.push({
        id: nextBarrelId++,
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

function isBossWave() {
  if (game.gameMode === 'tournament') {
    return Boolean(SECTORS[game.wave - 1]?.boss);
  }
  return game.wave > 0 && game.wave % 5 === 0;
}

function spawnBoss() {
  const cfg = ENEMY_CONFIG.boss;
  const hp = cfg.hpBase + game.wave * 4;
  game.enemies.push({
    x: runtime.W / 2,
    y: -28,
    r: cfg.radius,
    speed: cfg.speed,
    hp,
    maxhp: hp,
    type: 'boss',
    name: cfg.name,
    hit: 0,
    phase: 0,
    fireCd: 1.2,
    chargeCd: cfg.chargeCd,
    telegraph: 0,
    dashTime: 0,
    dashAngle: Math.PI / 2,
    enraged: false,
  });
}

export function startWave() {
  game.wave++;
  game.kills = 0;
  game.spawnTimer = 0;
  game.enemyBullets = [];
  runtime.mode = 'playing';
  ui.objective.textContent = 'ELIMINATE ALL HOSTILES';

  if (game.gameMode === 'tournament') {
    const sec = SECTORS[game.wave - 1];
    const totalSectors = String(SECTORS.length).padStart(2, '0');
    game.spawnLeft = sec.count;
    game.accent = sec.accent;
    ui.wave.textContent = `${String(game.wave).padStart(2, '0')}/${totalSectors}`;
    ui.waveSub.textContent = sec.name;
    ui.topMetaText.innerHTML = `TOURNAMENT <span class="meta-divider">/</span> SECTOR ${String(game.wave).padStart(2, '0')} OF ${totalSectors}`;
    toast(`SECTOR ${String(game.wave).padStart(2, '0')} / ${totalSectors} — ${sec.name}`);
  } else {
    game.spawnLeft = 4 + game.wave * 2;
    game.accent = '#ff6038';
    ui.wave.textContent = String(game.wave).padStart(2, '0');
    ui.waveSub.textContent = 'INCOMING';
    ui.topMetaText.innerHTML = 'ENDLESS SURVIVAL <span class="meta-divider">/</span> SECTOR 07';
    toast(`WAVE ${String(game.wave).padStart(2, '0')} — THEY’RE COMING`);
  }

  loadMapLayout(game.wave);
  game.pickups = [];
  game.pickupTimer = 5.5;
  refillAmmo(0.5);
  spawnBarrels();
  spawnPickup('medkit');
  spawnPickup('ammo');

  if (isBossWave()) {
    spawnBoss();
    playBossSpawnSfx();
    ui.objective.textContent = `DEFEAT ${ENEMY_CONFIG.boss.name}`;
    toast(`WARNING: ${ENEMY_CONFIG.boss.name} DETECTED!`);
  }

  syncHud();
}

function spawnEnemy(forcedType = null) {
  const W = runtime.W;
  const H = runtime.H;
  const side = Math.floor(Math.random() * 4);
  const pad = 30;
  const x = side === 0 ? -pad : side === 1 ? W + pad : Math.random() * W;
  const y = side === 2 ? -pad : side === 3 ? H + pad : Math.random() * H;

  let type = forcedType;
  if (!type) {
    let bruteChance = 0;
    let spitterChance = 0;
    let dasherChance = 0;

    if (game.gameMode === 'tournament') {
      const sec = SECTORS[game.wave - 1] || SECTORS[0];
      bruteChance = sec.bruteChance || 0;
      spitterChance = sec.spitterChance || 0;
      dasherChance = sec.dasherChance || 0;
    } else {
      spitterChance = game.wave >= 2 ? Math.min(0.26, 0.14 + game.wave * 0.015) : 0;
      dasherChance = game.wave >= 3 ? Math.min(0.24, 0.1 + game.wave * 0.015) : 0;
      bruteChance = game.wave > 2 ? Math.min(0.32, game.wave * 0.04) : 0;
    }

    const roll = Math.random();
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

  let enemy;
  if (type === 'spitter') {
    const cfg = ENEMY_CONFIG.spitter;
    const hp = cfg.hpBase + Math.floor(game.wave / 5);
    enemy = {
      x,
      y,
      r: 12 + Math.min(game.wave * 0.25, 3),
      speed: cfg.speed + Math.min(game.wave * 1.5, 16),
      hp,
      maxhp: hp,
      type: 'spitter',
      hit: 0,
      phase: Math.random() * 6.28,
      fireCd: 0.9 + Math.random() * 0.8,
      telegraph: 0,
      aimAngle: 0,
    };
  } else if (type === 'dasher') {
    const cfg = ENEMY_CONFIG.dasher;
    const hp = cfg.hpBase + Math.floor(game.wave / 5);
    enemy = {
      x,
      y,
      r: 12 + Math.min(game.wave * 0.25, 3),
      speed: cfg.speed + Math.min(game.wave * 1.5, 18),
      hp,
      maxhp: hp,
      type: 'dasher',
      hit: 0,
      phase: Math.random() * 6.28,
      cooldown: 0.8 + Math.random() * 0.8,
      telegraph: 0,
      dashTime: 0,
      dashAngle: 0,
    };
  } else {
    const hp = type === 'brute' ? 3 + Math.floor(game.wave / 4) : 1 + Math.floor(game.wave / 6);
    enemy = {
      x,
      y,
      r: (type === 'brute' ? 17 : 12) + Math.min(game.wave * 0.35, 5),
      speed: (type === 'brute' ? 36 : 48) + Math.min(game.wave * 2, 25),
      hp,
      maxhp: hp,
      type,
      hit: 0,
      phase: Math.random() * 6.28,
    };
  }

  game.enemies.push(enemy);
  if (!forcedType) {
    game.spawnLeft--;
  }
}

function gainXp(amount) {
  game.xp += amount;
  while (game.xp >= game.xpNext) {
    game.xp -= game.xpNext;
    game.level++;
    game.xpNext = Math.round(game.xpNext * 1.35);
    game.maxHealth += 15;
    game.health = Math.min(game.maxHealth, game.health + 15);
    game.maxStamina += 15;
    game.stamina = Math.min(game.maxStamina, game.stamina + 20);
    if (game.player) {
      addParticle(game.player.x, game.player.y, '#a7eb72', 14);
      addParticle(game.player.x, game.player.y, '#73e8ff', 10);
      addPopup(game.player.x, game.player.y - 26, `LEVEL ${game.level}!`, '#a7eb72', 14);
    }
    toast(`LEVEL ${String(game.level).padStart(2, '0')} — +15 MAX HP & +15 MAX STAMINA`);
    sfx(520, 0.09, 'sine', 0.035);
    setTimeout(() => sfx(680, 0.13, 'sine', 0.035), 80);
  }
}

function spawnCoreAt(x, y, value) {
  const coreAngle = Math.random() * Math.PI * 2;
  const coreSpeed = 32 + Math.random() * 44;
  game.cores.push({
    x,
    y,
    vx: Math.cos(coreAngle) * coreSpeed,
    vy: Math.sin(coreAngle) * coreSpeed,
    value,
    life: OVERDRIVE_CONFIG.coreLife,
    maxLife: OVERDRIVE_CONFIG.coreLife,
    pulse: Math.random() * 6.28,
  });
}

function kill(e, fromBarrel = false) {
  if (!game.enemies.includes(e)) return;
  game.enemies = game.enemies.filter(x => x !== e);
  game.kills++;
  game.totalKills++;

  game.combo++;
  game.comboTimer = COMBO_CONFIG.window;
  game.maxCombo = Math.max(game.maxCombo, game.combo);
  game.stats.maxCombo = Math.max(game.stats.maxCombo, game.combo);

  const comboMul = 1 + Math.min(COMBO_CONFIG.maxMul - 1, (game.combo - 1) * COMBO_CONFIG.step);

  let baseReward = 8;
  let baseXp = 15;
  if (e.type === 'boss') {
    baseReward = ENEMY_CONFIG.boss.reward;
    baseXp = ENEMY_CONFIG.boss.xp;
  } else if (e.type === 'dasher') {
    baseReward = ENEMY_CONFIG.dasher.reward;
    baseXp = ENEMY_CONFIG.dasher.xp;
  } else if (e.type === 'spitter') {
    baseReward = ENEMY_CONFIG.spitter.reward;
    baseXp = ENEMY_CONFIG.spitter.xp;
  } else if (e.type === 'brute') {
    baseReward = 16;
    baseXp = 35;
  }

  const reward = Math.round(baseReward * comboMul);
  const xpGain = Math.round(baseXp * comboMul);
  game.cash += reward;
  game.stats.cashEarned += reward;
  gainXp(xpGain);

  if (fromBarrel) {
    addEnergy(OVERDRIVE_CONFIG.barrelKillEnergy);
  }

  addPopup(e.x, e.y - e.r - 4, `+¢${reward}`, '#ffd05b', 12);

  if (game.combo === 3 || game.combo === 5 || (game.combo >= 10 && game.combo % 5 === 0)) {
    playComboSfx(game.combo);
    addPopup(e.x, e.y - e.r - 20, `x${game.combo} STREAK!`, '#ffd05b', 14);
  }

  if (e.type === 'boss') {
    game.stats.bossesDefeated++;
    runtime.shake = Math.max(runtime.shake, 14);
    playExplosionSfx();
    game.shockwaves.push({
      x: e.x,
      y: e.y,
      r: 18,
      startR: 18,
      maxR: 185,
      t: 0.45,
      maxT: 0.45,
      color: '#ff476f',
    });
    addParticle(e.x, e.y, '#ff476f', 24);
    addParticle(e.x, e.y, '#ffd081', 18);
    addParticle(e.x, e.y, '#58e8ff', 14);
    addPopup(e.x, e.y - 24, `${e.name || 'WARDEN'} DESTROYED!`, '#ffd05b', 15);
    for (let i = 0; i < 4; i++) {
      spawnCoreAt(e.x, e.y, OVERDRIVE_CONFIG.bruteCoreValue);
    }
    spawnPickup('medkit', { x: e.x - 16, y: e.y });
    spawnPickup('ammo', { x: e.x + 16, y: e.y });
  } else {
    const coreVal = e.type === 'brute' ? OVERDRIVE_CONFIG.bruteCoreValue : OVERDRIVE_CONFIG.coreValue;
    spawnCoreAt(e.x, e.y, coreVal);
    if ((e.type === 'brute' || e.type === 'spitter' || e.type === 'dasher') && Math.random() < 0.18) {
      spawnPickup(null, { x: e.x, y: e.y });
    }
    const deathColor = e.type === 'spitter'
      ? '#88d94b'
      : e.type === 'dasher'
        ? '#d9415d'
        : e.type === 'brute'
          ? '#f27847'
          : '#93b872';
    addParticle(e.x, e.y, deathColor, 14);
    sfx(110, 0.13, 'triangle', 0.025);
  }

  syncHud();
}

function detonateBarrel(barrel) {
  const idx = game.barrels.indexOf(barrel);
  if (idx === -1) return;
  game.barrels.splice(idx, 1);

  game.stats.barrelsDetonated++;
  runtime.shake = Math.max(runtime.shake, 11);
  playExplosionSfx();

  const blastRadius = BARREL_CONFIG.blastRadius * (game.blastMul || 1);

  game.shockwaves.push({
    x: barrel.x,
    y: barrel.y,
    r: 10,
    startR: 10,
    maxR: blastRadius,
    t: 0.34,
    maxT: 0.34,
    color: '#ff6d38',
  });

  addParticle(barrel.x, barrel.y, '#ff6038', 16);
  addParticle(barrel.x, barrel.y, '#ffd081', 12);
  addParticle(barrel.x, barrel.y, '#ff3b30', 10);
  addPopup(barrel.x, barrel.y - 12, 'BOOM!', '#ff6d38', 14);

  const dmg = BARREL_CONFIG.enemyDamage * (game.blastMul || 1) * (game.overdrive > 0 ? OVERDRIVE_CONFIG.damageMul : 1);
  const targets = [...game.enemies];
  for (const e of targets) {
    if (e.hp <= 0) continue;
    const dx = e.x - barrel.x;
    const dy = e.y - barrel.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= blastRadius + e.r) {
      e.hp -= dmg;
      e.hit = 0.2;
      game.stats.dmgDealt += dmg;

      const nx = dist > 0.001 ? dx / dist : Math.cos(Math.random() * Math.PI * 2);
      const ny = dist > 0.001 ? dy / dist : Math.sin(Math.random() * Math.PI * 2);
      const force = (e.type === 'boss' ? 18 : 52) * (1 - dist / (blastRadius + e.r + 24));
      e.x = Math.max(24, Math.min(runtime.W - 24, e.x + nx * force));
      e.y = Math.max(24, Math.min(runtime.H - 24, e.y + ny * force));
      resolveObstacles(e);

      addParticle(e.x, e.y, '#ff8d48', 6);
      addPopup(e.x, e.y - e.r, `-${Math.round(dmg)}`, '#ff9a3d', 12);
      if (e.hp <= 0) kill(e, true);
    }
  }

  for (const other of game.barrels) {
    if (other.detonating) continue;
    if (Math.hypot(other.x - barrel.x, other.y - barrel.y) <= blastRadius + other.r) {
      other.detonating = true;
      other.fuse = BARREL_CONFIG.chainDelay;
      other.hit = 0.14;
    }
  }

  const p = game.player;
  if (
    p &&
    runtime.mode === 'playing' &&
    p.invuln <= 0 &&
    Math.hypot(p.x - barrel.x, p.y - barrel.y) <= BARREL_CONFIG.blastRadius * 0.78
  ) {
    const taken = BARREL_CONFIG.playerDamage;
    game.health -= taken;
    game.stats.dmgTaken += taken;
    p.invuln = 0.45;
    playHitPlayerSfx();
    addPopup(p.x, p.y - 18, `-${taken}`, '#ff476f', 12);
    if (game.health <= 0) {
      game.health = 0;
      endRun();
    }
  }
}

export function dash() {
  const p = game.player;
  if (runtime.mode !== 'playing' || !p || game.stamina < 35 || p.dash > 0) return;

  const startX = p.x;
  const startY = p.y;
  let dx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  let dy = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
  if (!dx && !dy) {
    dx = Math.cos(p.angle);
    dy = Math.sin(p.angle);
  }
  const len = Math.hypot(dx, dy) || 1;
  p.x += (dx / len) * 110;
  p.y += (dy / len) * 110;
  resolveObstacles(p);
  p.x = Math.max(28, Math.min(runtime.W - 28, p.x));
  p.y = Math.max(28, Math.min(runtime.H - 28, p.y));
  p.invuln = 0.38;
  p.dash = 0.55;
  game.stamina -= 35;

  for (let i = 0; i < 3; i++) {
    const frac = i / 3;
    game.afterimages.push({
      x: startX + (p.x - startX) * frac,
      y: startY + (p.y - startY) * frac,
      angle: p.angle,
      t: 0.22 - i * 0.03,
      maxT: 0.22,
    });
  }

  addParticle(p.x, p.y, game.overdrive > 0 ? '#58e8ff' : '#ff936b', 11);
  playDashSfx();
}

export function activateOverdrive() {
  if (runtime.mode !== 'playing' || game.energy < game.maxEnergy || game.overdrive > 0) return;
  const p = game.player;
  if (!p) return;

  game.overdrive = game.overdriveDuration;
  game.energy = 0;
  game.stats.overdrivesUsed++;
  runtime.shake = Math.max(runtime.shake, 7);

  game.shockwaves.push({
    x: p.x,
    y: p.y,
    r: 16,
    startR: 16,
    maxR: 150,
    t: 0.35,
    maxT: 0.35,
    color: '#58e8ff',
  });

  addParticle(p.x, p.y, '#58e8ff', 16);
  addParticle(p.x, p.y, '#ffd081', 10);
  addPopup(p.x, p.y - 24, 'OVERDRIVE!', '#58e8ff', 14);
  playOverdriveSfx();
  toast('OVERDRIVE ENGAGED — MAX FIREPOWER!');
  syncHud();
}

function completeTournament() {
  runtime.mode = 'over';
  game.overdrive = 0;
  ui.over.classList.remove('hidden');
  ui.hud.classList.add('hidden');
  ui.shop.classList.add('hidden');
  ui.overEyebrow.textContent = 'TOURNAMENT COMPLETE';
  ui.overTitle.innerHTML = `SECTORS 1–${SECTORS.length} <span>CLEARED.</span>`;
  ui.runSummary.textContent = `You conquered all ${SECTORS.length} tournament sectors with ${game.totalKills} hostiles eliminated and ${Math.ceil(game.health)} HP remaining.`;
  renderTelemetry();
  runtime.tournamentWins++;
  localStorage.setItem('blockreach-tournaments', runtime.tournamentWins);
  if (ui.tournamentWins) {
    ui.tournamentWins.textContent = String(runtime.tournamentWins).padStart(2, '0');
  }
  syncHud();
  sfx(523, 0.14, 'sine', 0.04);
  setTimeout(() => sfx(659, 0.22, 'sine', 0.04), 110);
}

function endRun() {
  runtime.mode = 'over';
  game.overdrive = 0;
  ui.over.classList.remove('hidden');
  ui.hud.classList.add('hidden');
  ui.shop.classList.add('hidden');
  ui.overEyebrow.textContent = 'SUBJECT DOWN';
  ui.overTitle.innerHTML = 'RUN <span>ENDED.</span>';

  if (game.gameMode === 'tournament') {
    const totalSectors = String(SECTORS.length).padStart(2, '0');
    ui.runSummary.textContent = `You fell in Sector ${String(game.wave).padStart(2, '0')} of ${totalSectors} with ${game.totalKills} hostiles eliminated.`;
  } else {
    ui.runSummary.textContent = `You survived ${game.wave} wave${game.wave === 1 ? '' : 's'} and took down ${game.totalKills} infected.`;
    runtime.best = Math.max(runtime.best, game.wave - 1);
    localStorage.setItem('blockreach-best', runtime.best);
    if (ui.bestScore) {
      ui.bestScore.textContent = String(runtime.best).padStart(2, '0');
    }
  }

  renderTelemetry();
  syncHud();
  sfx(70, 0.5, 'sawtooth', 0.05);
}

function rollCritDamage(baseDmg) {
  const crit = game.critChance > 0 && Math.random() < game.critChance;
  return { dmg: crit ? baseDmg * 2 : baseDmg, crit };
}

function explodePlasmaBolt(b, directEnemy = null) {
  const radius = (b.blastRadius || 72) * (game.blastMul || 1);
  const splashDmg = b.damage * 0.65 * (game.blastMul || 1);
  game.shockwaves.push({
    x: b.x,
    y: b.y,
    r: 8,
    startR: 8,
    maxR: radius,
    t: 0.26,
    maxT: 0.26,
    color: b.color || '#ff7043',
  });
  addParticle(b.x, b.y, b.color || '#ff7043', 12);
  addParticle(b.x, b.y, '#ffd081', 7);
  sfx(130, 0.14, 'sawtooth', 0.04);

  for (const e of [...game.enemies]) {
    if (e.hp <= 0 || e === directEnemy) continue;
    const dist = Math.hypot(e.x - b.x, e.y - b.y);
    if (dist <= radius + e.r) {
      e.hp -= splashDmg;
      e.hit = 0.14;
      game.stats.dmgDealt += splashDmg;
      addPopup(e.x, e.y - e.r, `${Math.round(splashDmg * 10) / 10}`, '#ff9a3d', 11);
      if (e.hp <= 0) kill(e);
    }
  }

  for (const bar of [...game.barrels]) {
    if (Math.hypot(bar.x - b.x, bar.y - b.y) <= radius + bar.r) {
      bar.hp -= splashDmg;
      bar.hit = 0.14;
      if (bar.hp <= 0) detonateBarrel(bar);
    }
  }
}

export function updateCombat(dt, canvas) {
  if (runtime.lastToast > 0) {
    runtime.lastToast -= dt;
    if (runtime.lastToast <= 0) ui.toast.classList.add('hidden');
  }

  if (runtime.mode !== 'playing') return;

  const p = game.player;
  if (!p) return;

  const W = runtime.W;
  const H = runtime.H;
  game.time += dt;

  if (game.overdrive > 0) {
    game.overdrive = Math.max(0, game.overdrive - dt);
  }
  if (game.comboTimer > 0) {
    game.comboTimer = Math.max(0, game.comboTimer - dt);
    if (game.comboTimer <= 0) game.combo = 0;
  }

  const isOverdrive = game.overdrive > 0;
  const speedMul = isOverdrive ? OVERDRIVE_CONFIG.speedMul : 1;
  const staminaRegenMul = isOverdrive ? OVERDRIVE_CONFIG.staminaRegenMul : 1;
  const fireRateMul = isOverdrive ? OVERDRIVE_CONFIG.fireRateMul : 1;
  const damageMul = isOverdrive ? OVERDRIVE_CONFIG.damageMul : 1;

  const dx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  const dy = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
  const len = Math.hypot(dx, dy) || 1;
  p.moving = dx !== 0 || dy !== 0;
  p.walk = p.moving ? (p.walk || 0) + dt * 12 : 0;
  p.x += (dx / len) * 175 * (p.speed || 1) * speedMul * dt;
  p.y += (dy / len) * 175 * (p.speed || 1) * speedMul * dt;
  resolveObstacles(p);
  p.x = Math.max(28, Math.min(W - 28, p.x));
  p.y = Math.max(28, Math.min(H - 28, p.y));
  p.invuln = Math.max(0, p.invuln - dt);
  p.dash = Math.max(0, p.dash - dt);
  game.stamina = Math.min(game.maxStamina, game.stamina + 20 * staminaRegenMul * (game.staminaRegenMul || 1) * dt);

  const targetCanvas = canvas || document.querySelector('#game');
  if (targetCanvas) {
    const rect = targetCanvas.getBoundingClientRect();
    const mx = mouse.x - rect.left;
    const my = mouse.y - rect.top;
    p.angle = Math.atan2(my - p.y, mx - p.x);
  }

  const w = WEAPONS.find(x => x.id === game.weaponId) || WEAPONS[0];
  const wMods = getWeaponModMultipliers(w.id, game.weaponUpgrades);
  const fireInterval = w.fireRate * game.rateMul * fireRateMul * wMods.rateMul;

  if (mouse.down && game.hasGun && performance.now() - runtime.lastShot > fireInterval) {
    const curAmmo = game.ammo?.[w.id] ?? w.maxAmmo;
    if (!isOverdrive && curAmmo <= 0) {
      if (runtime.lastToast <= 0) {
        toast(`OUT OF AMMO: ${w.name} — GRAB AMMO OR PRESS [1]!`);
        sfx(140, 0.06, 'square', 0.025);
      }
    } else {
      runtime.lastShot = performance.now();
      if (!isOverdrive && Number.isFinite(w.maxAmmo)) {
        game.ammo = game.ammo || {};
        game.ammo[w.id] = Math.max(0, curAmmo - 1);
      }
      const bulletColor = isOverdrive
        ? (w.id === 'shotgun' ? '#ffe07d' : w.id === 'railgun' ? '#e1b5ff' : w.id === 'launcher' ? '#ff9d6e' : '#73f0ff')
        : w.color;
      for (let i = 0; i < w.pellets; i++) {
        const a = p.angle + (Math.random() - 0.5) * w.spread;
        const { dmg, crit } = rollCritDamage(game.damage * w.damageMul * damageMul * wMods.dmgMul);
        game.bullets.push({
          x: p.x + Math.cos(a) * 18,
          y: p.y + Math.sin(a) * 18,
          vx: Math.cos(a) * w.speed,
          vy: Math.sin(a) * w.speed,
          life: w.id === 'railgun' ? 0.65 : w.id === 'launcher' ? 0.95 : 0.8,
          damage: dmg,
          crit,
          weaponId: w.id,
          pierce: w.pierce || 0,
          hitIds: w.pierce ? new Set() : null,
          blastRadius: w.blastRadius || 0,
          color: bulletColor,
          overdrive: isOverdrive,
        });
        game.stats.shots++;
      }
      const shotFreq = w.id === 'shotgun' ? 160 : w.id === 'rifle' ? 340 : w.id === 'railgun' ? 540 : w.id === 'launcher' ? 120 : 260;
      sfx(shotFreq, w.id === 'railgun' ? 0.09 : 0.055, w.id === 'railgun' ? 'triangle' : 'sawtooth', 0.028);
      addParticle(p.x + Math.cos(p.angle) * 19, p.y + Math.sin(p.angle) * 19, bulletColor, 3);
    }
  }

  if (game.spawnLeft > 0) {
    game.spawnTimer -= dt;
    if (game.spawnTimer <= 0) {
      spawnEnemy();
      game.spawnTimer = game.gameMode === 'tournament'
        ? SECTORS[game.wave - 1].spawnDelay
        : Math.max(0.36, 1.05 - game.wave * 0.035);
    }
  }

  for (const b of game.bullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;

    if (b.life > 0 && (game.obstacles || []).some(obs => circleIntersectsRect(b.x, b.y, 3, obs))) {
      if (b.blastRadius > 0) explodePlasmaBolt(b);
      else addParticle(b.x, b.y, b.color || '#ffd081', 4);
      b.life = 0;
      continue;
    }

    let hitSomething = false;
    for (const e of game.enemies) {
      if (e.hp > 0 && (!b.hitIds || !b.hitIds.has(e)) && Math.hypot(e.x - b.x, e.y - b.y) < e.r + 4) {
        e.hp -= b.damage;
        e.hit = 0.12;
        if (b.hitIds) b.hitIds.add(e);
        hitSomething = true;
        game.stats.hits++;
        game.stats.dmgDealt += b.damage;
        addEnergy(OVERDRIVE_CONFIG.hitEnergy);
        addParticle(b.x, b.y, b.overdrive ? '#73f0ff' : b.color || '#ff684c', 4);
        addPopup(
          e.x + (Math.random() - 0.5) * 12,
          e.y - e.r,
          b.crit ? `CRIT ${Math.round(b.damage * 10) / 10}!` : `${Math.round(b.damage * 10) / 10}`,
          b.crit ? '#ffd05b' : b.overdrive ? '#73f0ff' : '#ffe4b5',
          b.crit ? 13 : 11
        );
        if (b.blastRadius > 0) explodePlasmaBolt(b, e);
        if (e.hp <= 0) kill(e);
        if (b.pierce > 1) {
          b.pierce--;
        } else {
          b.life = 0;
          break;
        }
      }
    }

    if (b.life > 0 && (!hitSomething || b.pierce > 0)) {
      for (const bar of game.barrels) {
        if ((!b.hitIds || !b.hitIds.has(bar)) && Math.hypot(bar.x - b.x, bar.y - b.y) < bar.r + 4) {
          bar.hp -= b.damage;
          bar.hit = 0.14;
          if (b.hitIds) b.hitIds.add(bar);
          game.stats.hits++;
          addParticle(b.x, b.y, '#ffd081', 5);
          sfx(170, 0.06, 'triangle', 0.03);
          if (b.blastRadius > 0) explodePlasmaBolt(b);
          if (bar.hp <= 0) detonateBarrel(bar);
          if (b.pierce > 1) {
            b.pierce--;
          } else {
            b.life = 0;
            break;
          }
        }
      }
    }
  }
  game.bullets = game.bullets.filter(
    b => b.life > 0 && b.x > -20 && b.x < W + 20 && b.y > -20 && b.y < H + 20
  );

  const toDetonate = [];
  for (const bar of game.barrels) {
    bar.hit = Math.max(0, bar.hit - dt);
    if (bar.detonating) {
      bar.fuse -= dt;
      if (bar.fuse <= 0) toDetonate.push(bar);
    }
  }
  for (const bar of toDetonate) {
    detonateBarrel(bar);
  }

  if (runtime.mode !== 'playing') return;

  const activeEnemies = [...game.enemies];
  for (const e of activeEnemies) {
    if (e.hp <= 0) continue;
    e.hit = Math.max(0, e.hit - dt);
    const a = Math.atan2(p.y - e.y, p.x - e.x);
    const d = Math.hypot(p.x - e.x, p.y - e.y);

    if (e.type === 'spitter') {
      const cfg = ENEMY_CONFIG.spitter;
      if (e.telegraph > 0) {
        e.telegraph -= dt;
        e.aimAngle = a;
        if (e.telegraph <= 0) {
          game.enemyBullets.push({
            x: e.x + Math.cos(a) * (e.r + 4),
            y: e.y + Math.sin(a) * (e.r + 4),
            vx: Math.cos(a) * cfg.projSpeed,
            vy: Math.sin(a) * cfg.projSpeed,
            r: 5,
            life: 2.6,
            damage: cfg.projDmg,
            color: '#b4ff5c',
          });
          playEnemyShotSfx();
          e.fireCd = cfg.fireCd;
        }
      } else {
        if (d > cfg.rangeMax) {
          moveEnemyWithObstacles(e, Math.cos(a) * e.speed, Math.sin(a) * e.speed, dt);
        } else if (d < cfg.rangeMin) {
          moveEnemyWithObstacles(e, -Math.cos(a) * e.speed * 0.65, -Math.sin(a) * e.speed * 0.65, dt);
          e.x = Math.max(24, Math.min(W - 24, e.x));
          e.y = Math.max(24, Math.min(H - 24, e.y));
        }
        e.fireCd -= dt;
        if (e.fireCd <= 0 && d < 420) {
          e.telegraph = 0.35;
          e.aimAngle = a;
        }
      }
    } else if (e.type === 'dasher') {
      const cfg = ENEMY_CONFIG.dasher;
      if (e.dashTime > 0) {
        e.dashTime -= dt;
        e.x += Math.cos(e.dashAngle) * cfg.dashSpeed * dt;
        e.y += Math.sin(e.dashAngle) * cfg.dashSpeed * dt;
        if (resolveObstacles(e)) {
          e.dashTime = 0;
          e.cooldown = cfg.cooldown;
          addParticle(e.x, e.y, '#ff476f', 5);
        }
        e.x = Math.max(20, Math.min(W - 20, e.x));
        e.y = Math.max(20, Math.min(H - 20, e.y));
        if (e.dashTime <= 0) {
          e.cooldown = cfg.cooldown;
        }
      } else if (e.telegraph > 0) {
        e.telegraph -= dt;
        if (e.telegraph <= 0) {
          e.dashTime = cfg.dashTime;
        }
      } else {
        e.cooldown = Math.max(0, (e.cooldown || 0) - dt);
        if (d > e.r + p.r + 3) {
          moveEnemyWithObstacles(e, Math.cos(a) * e.speed, Math.sin(a) * e.speed, dt);
        }
        if (d <= cfg.chargeRange && e.cooldown <= 0) {
          e.telegraph = cfg.telegraphTime;
          e.dashAngle = a;
        }
      }
    } else if (e.type === 'boss') {
      const cfg = ENEMY_CONFIG.boss;
      if (!e.enraged && e.hp <= e.maxhp * 0.5) {
        e.enraged = true;
        e.speed = cfg.speed * 1.25;
        runtime.shake = Math.max(runtime.shake, 10);
        game.shockwaves.push({
          x: e.x,
          y: e.y,
          r: 18,
          startR: 18,
          maxR: 170,
          t: 0.4,
          maxT: 0.4,
          color: '#ff476f',
        });
        spawnEnemy('infected');
        spawnEnemy('spitter');
        spawnEnemy('dasher');
        playBossSpawnSfx();
        toast(`${e.name || 'WARDEN MK-V'} ENRAGED!`);
        addPopup(e.x, e.y - e.r - 10, 'ENRAGED!', '#ff476f', 15);
      }

      if (e.dashTime > 0) {
        e.dashTime -= dt;
        const slamSpeed = e.enraged ? 380 : 330;
        e.x += Math.cos(e.dashAngle) * slamSpeed * dt;
        e.y += Math.sin(e.dashAngle) * slamSpeed * dt;
        resolveObstacles(e);
        e.x = Math.max(30, Math.min(W - 30, e.x));
        e.y = Math.max(30, Math.min(H - 30, e.y));
        if (e.dashTime <= 0) {
          e.chargeCd = e.enraged ? cfg.chargeCd * 0.78 : cfg.chargeCd;
          game.shockwaves.push({
            x: e.x,
            y: e.y,
            r: 14,
            startR: 14,
            maxR: 95,
            t: 0.25,
            maxT: 0.25,
            color: '#ff476f',
          });
        }
      } else if (e.telegraph > 0) {
        e.telegraph -= dt;
        if (e.telegraph <= 0) {
          e.dashTime = 0.34;
        }
      } else {
        if (d > e.r + p.r + 3) {
          moveEnemyWithObstacles(e, Math.cos(a) * e.speed, Math.sin(a) * e.speed, dt);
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
            game.enemyBullets.push({
              x: e.x + Math.cos(va) * (e.r + 4),
              y: e.y + Math.sin(va) * (e.r + 4),
              vx: Math.cos(va) * projSpeed,
              vy: Math.sin(va) * projSpeed,
              r: 6,
              life: 2.8,
              damage: 14,
              color: '#ff476f',
            });
          }
          playEnemyShotSfx();
          e.fireCd = e.enraged ? cfg.fireCd * 0.78 : cfg.fireCd;
        }
      }
    } else if (d > e.r + p.r + 3) {
      moveEnemyWithObstacles(e, Math.cos(a) * e.speed, Math.sin(a) * e.speed, dt);
    }

    const contactDist = Math.hypot(p.x - e.x, p.y - e.y);
    if (contactDist <= e.r + p.r + 3 && p.invuln <= 0) {
      const isLunge = (e.type === 'dasher' || e.type === 'boss') && e.dashTime > 0;
      const taken = isLunge
        ? ENEMY_CONFIG[e.type].contactDmg
        : (e.type === 'boss'
          ? ENEMY_CONFIG.boss.contactDmg
          : e.type === 'dasher'
            ? ENEMY_CONFIG.dasher.contactDmg
            : e.type === 'brute'
              ? 17
              : 9) * dt;
      game.health -= taken;
      game.stats.dmgTaken += taken;
      p.invuln = isLunge ? 0.35 : 0.12;
      runtime.shake = Math.max(runtime.shake, isLunge ? 8 : 5);
      playHitPlayerSfx();
      if (isLunge) {
        addPopup(p.x, p.y - 18, `-${Math.round(taken)}`, '#ff476f', 12);
      }
      if (game.health <= 0) {
        game.health = 0;
        endRun();
        return;
      }
    }
  }

  for (const b of game.enemyBullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    if (b.life > 0 && (game.obstacles || []).some(obs => circleIntersectsRect(b.x, b.y, b.r || 4, obs))) {
      addParticle(b.x, b.y, b.color || '#b4ff5c', 4);
      b.life = 0;
      continue;
    }
    if (b.life > 0 && p.invuln <= 0 && Math.hypot(p.x - b.x, p.y - b.y) < b.r + p.r - 2) {
      b.life = 0;
      game.health -= b.damage;
      game.stats.dmgTaken += b.damage;
      p.invuln = 0.25;
      runtime.shake = Math.max(runtime.shake, 6);
      playHitPlayerSfx();
      addParticle(p.x, p.y, b.color || '#ff476f', 8);
      addPopup(p.x, p.y - 18, `-${Math.round(b.damage)}`, '#ff476f', 12);
      if (game.health <= 0) {
        game.health = 0;
        endRun();
        return;
      }
    }
  }
  game.enemyBullets = game.enemyBullets.filter(
    b => b.life > 0 && b.x > -30 && b.x < W + 30 && b.y > -30 && b.y < H + 30
  );

  if (!game.hasGun && mouse.down && performance.now() - runtime.lastShot > fireInterval) {
    const enemyTarget = game.enemies.find(e => {
      const ex = e.x - p.x;
      const ey = e.y - p.y;
      const d = Math.hypot(ex, ey);
      return d > 0 && d < 47 + (e.type === 'boss' ? 14 : 0) && (Math.cos(p.angle) * ex) / d + (Math.sin(p.angle) * ey) / d > 0.45;
    });

    if (enemyTarget) {
      runtime.lastShot = performance.now();
      const { dmg, crit } = rollCritDamage(game.damage * w.damageMul * damageMul * wMods.dmgMul);
      enemyTarget.hp -= dmg;
      enemyTarget.hit = 0.16;
      game.stats.shots++;
      game.stats.hits++;
      game.stats.dmgDealt += dmg;
      addEnergy(OVERDRIVE_CONFIG.hitEnergy);
      addParticle(enemyTarget.x, enemyTarget.y, isOverdrive ? '#73f0ff' : '#f8a561', 6);
      addPopup(
        enemyTarget.x,
        enemyTarget.y - enemyTarget.r,
        crit ? `CRIT ${Math.round(dmg * 10) / 10}!` : `${Math.round(dmg * 10) / 10}`,
        crit ? '#ffd05b' : isOverdrive ? '#73f0ff' : '#ffe4b5',
        crit ? 13 : 11
      );
      sfx(110, 0.08, 'triangle', 0.035);
      if (enemyTarget.hp <= 0) kill(enemyTarget);
    } else {
      const barrelTarget = game.barrels.find(bar => {
        const bx = bar.x - p.x;
        const by = bar.y - p.y;
        const d = Math.hypot(bx, by);
        return d > 0 && d < 47 + bar.r * 0.35 && (Math.cos(p.angle) * bx) / d + (Math.sin(p.angle) * by) / d > 0.45;
      });

      if (barrelTarget) {
        runtime.lastShot = performance.now();
        const dmg = game.damage * w.damageMul * damageMul * wMods.dmgMul;
        barrelTarget.hp -= dmg;
        barrelTarget.hit = 0.14;
        game.stats.shots++;
        game.stats.hits++;
        addParticle(barrelTarget.x, barrelTarget.y, '#ffd081', 6);
        sfx(150, 0.08, 'triangle', 0.035);
        if (barrelTarget.hp <= 0) detonateBarrel(barrelTarget);
      }
    }
  }

  if (runtime.mode !== 'playing') return;

  const remainingCores = [];
  for (const c of game.cores) {
    c.life -= dt;
    if (c.life <= 0) continue;
    c.pulse += dt * 5;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vx *= Math.pow(0.04, dt);
    c.vy *= Math.pow(0.04, dt);
    c.x = Math.max(24, Math.min(W - 24, c.x));
    c.y = Math.max(24, Math.min(H - 24, c.y));

    const magnetR = OVERDRIVE_CONFIG.magnetRadius * (game.coreMagnetMul || 1);
    const cdx = p.x - c.x;
    const cdy = p.y - c.y;
    const dist = Math.hypot(cdx, cdy);
    if (dist < magnetR && dist > 0.001) {
      const pull = 280 + (1 - dist / magnetR) * 240;
      c.x += (cdx / dist) * pull * dt;
      c.y += (cdy / dist) * pull * dt;
    }

    if (Math.hypot(p.x - c.x, p.y - c.y) < OVERDRIVE_CONFIG.collectRadius) {
      if (game.overdrive <= 0) {
        const energyGain = Math.round(c.value * (game.coreEnergyMul || 1));
        addEnergy(energyGain);
        addPopup(c.x, c.y - 10, `+${energyGain} NRG`, '#58e8ff', 11);
      } else {
        game.overdrive = Math.min(game.overdriveDuration, game.overdrive + 0.45);
        addPopup(c.x, c.y - 10, '+0.45s OD', '#58e8ff', 11);
      }
      addParticle(c.x, c.y, '#58e8ff', 6);
      addParticle(c.x, c.y, '#ffd081', 4);
      playCorePickupSfx();
      continue;
    }

    remainingCores.push(c);
  }
  game.cores = remainingCores;

  game.pickupTimer = (game.pickupTimer ?? PICKUP_CONFIG.spawnInterval) - dt;
  if (game.pickupTimer <= 0) {
    game.pickupTimer = PICKUP_CONFIG.spawnInterval;
    if ((game.pickups || []).length < PICKUP_CONFIG.maxOnMap) {
      spawnPickup();
    }
  }

  const remainingPickups = [];
  for (const item of game.pickups || []) {
    item.life -= dt;
    if (item.life <= 0) continue;
    item.pulse += dt * 4.5;

    const idx = p.x - item.x;
    const idy = p.y - item.y;
    const dist = Math.hypot(idx, idy);
    if (dist < PICKUP_CONFIG.magnetRadius && dist > 0.001) {
      const pull = 210 + (1 - dist / PICKUP_CONFIG.magnetRadius) * 180;
      item.x += (idx / dist) * pull * dt;
      item.y += (idy / dist) * pull * dt;
    }

    if (Math.hypot(p.x - item.x, p.y - item.y) < PICKUP_CONFIG.collectRadius) {
      if (item.type === 'medkit') {
        const before = game.health;
        game.health = Math.min(game.maxHealth, game.health + PICKUP_CONFIG.medkit.heal);
        const healed = Math.round(game.health - before);
        addPopup(item.x, item.y - 10, healed > 0 ? `+${healed} HP` : 'FULL HP', '#ff6b6b', 12);
        addParticle(item.x, item.y, '#ff5b52', 7);
        addParticle(item.x, item.y, '#ffffff', 4);
        sfx(580, 0.09, 'sine', 0.035);
      } else {
        refillAmmo(PICKUP_CONFIG.ammo.refillPct);
        addEnergy(PICKUP_CONFIG.ammo.energyBonus);
        addPopup(item.x, item.y - 10, '+AMMO', '#f2c55e', 12);
        addParticle(item.x, item.y, '#f2c55e', 7);
        addParticle(item.x, item.y, '#ffffff', 4);
        sfx(460, 0.08, 'triangle', 0.035);
      }
      continue;
    }
    remainingPickups.push(item);
  }
  game.pickups = remainingPickups;

  for (const s of game.shockwaves) {
    s.t -= dt;
    const progress = 1 - Math.max(0, s.t / s.maxT);
    const startR = s.startR ?? 10;
    s.r = startR + (s.maxR - startR) * progress;
  }
  game.shockwaves = game.shockwaves.filter(s => s.t > 0);

  for (const q of game.particles) {
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    q.vx *= Math.pow(0.05, dt);
    q.vy *= Math.pow(0.05, dt);
    q.t -= dt;
  }
  game.particles = game.particles.filter(q => q.t > 0);

  for (const pop of game.popups) {
    pop.y += pop.vy * dt;
    pop.t -= dt;
  }
  game.popups = game.popups.filter(pop => pop.t > 0);

  for (const a of game.afterimages) {
    a.t -= dt;
  }
  game.afterimages = game.afterimages.filter(a => a.t > 0);

  runtime.shake = Math.max(0, runtime.shake - dt * 18);

  if (game.spawnLeft === 0 && game.enemies.length === 0 && runtime.mode === 'playing') {
    if (game.gameMode === 'tournament' && game.wave >= SECTORS.length) {
      completeTournament();
      return;
    }
    const bonus = 20 + game.wave * 5;
    runtime.mode = 'shop';
    ui.waveSub.textContent = 'CLEARED';
    ui.objective.textContent = 'RESTOCK & PREPARE';
    game.cash += bonus;
    game.stats.cashEarned += bonus;
    openShop();
  }

  syncHud();
}
