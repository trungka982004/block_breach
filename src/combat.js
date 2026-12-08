import { WEAPONS, SECTORS, OVERDRIVE_CONFIG, BARREL_CONFIG } from './config.js';
import { game, runtime, keys, mouse } from './state.js';
import { sfx, playExplosionSfx, playOverdriveSfx, playCorePickupSfx } from './audio.js';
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

export function startWave() {
  game.wave++;
  game.kills = 0;
  game.spawnTimer = 0;
  runtime.mode = 'playing';
  ui.objective.textContent = 'ELIMINATE ALL HOSTILES';

  if (game.gameMode === 'tournament') {
    const sec = SECTORS[game.wave - 1];
    game.spawnLeft = sec.count;
    game.accent = sec.accent;
    ui.wave.textContent = `${String(game.wave).padStart(2, '0')}/05`;
    ui.waveSub.textContent = sec.name;
    ui.topMetaText.innerHTML = `TOURNAMENT <span class="meta-divider">/</span> SECTOR ${String(game.wave).padStart(2, '0')} OF 05`;
    toast(`SECTOR ${String(game.wave).padStart(2, '0')} / 05 — ${sec.name}`);
  } else {
    game.spawnLeft = 4 + game.wave * 2;
    game.accent = '#ff6038';
    ui.wave.textContent = String(game.wave).padStart(2, '0');
    ui.waveSub.textContent = 'INCOMING';
    ui.topMetaText.innerHTML = 'ENDLESS SURVIVAL <span class="meta-divider">/</span> SECTOR 07';
    toast(`WAVE ${String(game.wave).padStart(2, '0')} — THEY’RE COMING`);
  }

  spawnBarrels();
  syncHud();
}

function spawnEnemy() {
  const W = runtime.W;
  const H = runtime.H;
  const side = Math.floor(Math.random() * 4);
  const pad = 30;
  const x = side === 0 ? -pad : side === 1 ? W + pad : Math.random() * W;
  const y = side === 2 ? -pad : side === 3 ? H + pad : Math.random() * H;
  const bruteChance = game.gameMode === 'tournament'
    ? SECTORS[game.wave - 1].bruteChance
    : (game.wave > 2 ? Math.min(0.36, game.wave * 0.045) : 0);
  const type = Math.random() < bruteChance ? 'brute' : 'infected';
  const hp = type === 'brute' ? 3 + Math.floor(game.wave / 4) : 1 + Math.floor(game.wave / 6);

  game.enemies.push({
    x,
    y,
    r: (type === 'brute' ? 17 : 12) + Math.min(game.wave * 0.35, 5),
    speed: (type === 'brute' ? 36 : 48) + Math.min(game.wave * 2, 25),
    hp,
    maxhp: hp,
    type,
    hit: 0,
    phase: Math.random() * 6.28,
  });
  game.spawnLeft--;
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
    }
    toast(`LEVEL ${String(game.level).padStart(2, '0')} — +15 MAX HP & +15 MAX STAMINA`);
    sfx(520, 0.09, 'sine', 0.035);
    setTimeout(() => sfx(680, 0.13, 'sine', 0.035), 80);
  }
}

function kill(e, fromBarrel = false) {
  if (!game.enemies.includes(e)) return;
  game.enemies = game.enemies.filter(x => x !== e);
  game.kills++;
  game.totalKills++;
  const reward = e.type === 'brute' ? 16 : 8;
  game.cash += reward;
  game.stats.cashEarned += reward;
  gainXp(e.type === 'brute' ? 35 : 15);

  if (fromBarrel) {
    addEnergy(OVERDRIVE_CONFIG.barrelKillEnergy);
  }

  const coreAngle = Math.random() * Math.PI * 2;
  const coreSpeed = 32 + Math.random() * 38;
  game.cores.push({
    x: e.x,
    y: e.y,
    vx: Math.cos(coreAngle) * coreSpeed,
    vy: Math.sin(coreAngle) * coreSpeed,
    value: e.type === 'brute' ? OVERDRIVE_CONFIG.bruteCoreValue : OVERDRIVE_CONFIG.coreValue,
    life: OVERDRIVE_CONFIG.coreLife,
    maxLife: OVERDRIVE_CONFIG.coreLife,
    pulse: Math.random() * 6.28,
  });

  addParticle(e.x, e.y, e.type === 'brute' ? '#f27847' : '#93b872', 14);
  sfx(110, 0.13, 'triangle', 0.025);
  syncHud();
}

function detonateBarrel(barrel) {
  const idx = game.barrels.indexOf(barrel);
  if (idx === -1) return;
  game.barrels.splice(idx, 1);

  game.stats.barrelsDetonated++;
  runtime.shake = Math.max(runtime.shake, 11);
  playExplosionSfx();

  game.shockwaves.push({
    x: barrel.x,
    y: barrel.y,
    r: 10,
    startR: 10,
    maxR: BARREL_CONFIG.blastRadius,
    t: 0.34,
    maxT: 0.34,
    color: '#ff6d38',
  });

  addParticle(barrel.x, barrel.y, '#ff6038', 16);
  addParticle(barrel.x, barrel.y, '#ffd081', 12);
  addParticle(barrel.x, barrel.y, '#ff3b30', 10);

  const dmg = BARREL_CONFIG.enemyDamage * (game.overdrive > 0 ? OVERDRIVE_CONFIG.damageMul : 1);
  const targets = [...game.enemies];
  for (const e of targets) {
    if (e.hp <= 0) continue;
    const dx = e.x - barrel.x;
    const dy = e.y - barrel.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= BARREL_CONFIG.blastRadius + e.r) {
      e.hp -= dmg;
      e.hit = 0.2;
      game.stats.dmgDealt += dmg;

      const nx = dist > 0.001 ? dx / dist : Math.cos(Math.random() * Math.PI * 2);
      const ny = dist > 0.001 ? dy / dist : Math.sin(Math.random() * Math.PI * 2);
      const force = 52 * (1 - dist / (BARREL_CONFIG.blastRadius + e.r + 24));
      e.x = Math.max(24, Math.min(runtime.W - 24, e.x + nx * force));
      e.y = Math.max(24, Math.min(runtime.H - 24, e.y + ny * force));

      addParticle(e.x, e.y, '#ff8d48', 6);
      if (e.hp <= 0) kill(e, true);
    }
  }

  for (const other of game.barrels) {
    if (other.detonating) continue;
    if (Math.hypot(other.x - barrel.x, other.y - barrel.y) <= BARREL_CONFIG.blastRadius + other.r) {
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
    sfx(90, 0.14, 'sawtooth', 0.035);
    if (game.health <= 0) {
      game.health = 0;
      endRun();
    }
  }
}

export function dash() {
  const p = game.player;
  if (runtime.mode !== 'playing' || !p || game.stamina < 35 || p.dash > 0) return;

  let dx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  let dy = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
  if (!dx && !dy) {
    dx = Math.cos(p.angle);
    dy = Math.sin(p.angle);
  }
  const len = Math.hypot(dx, dy) || 1;
  p.x += (dx / len) * 110;
  p.y += (dy / len) * 110;
  p.x = Math.max(28, Math.min(runtime.W - 28, p.x));
  p.y = Math.max(28, Math.min(runtime.H - 28, p.y));
  p.invuln = 0.38;
  p.dash = 0.55;
  game.stamina -= 35;
  addParticle(p.x, p.y, game.overdrive > 0 ? '#58e8ff' : '#ff936b', 11);
  sfx(420, 0.12, 'sine', 0.035);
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
  ui.overTitle.innerHTML = 'SECTORS 1–5 <span>CLEARED.</span>';
  ui.runSummary.textContent = `You conquered all 5 tournament sectors with ${game.totalKills} hostiles eliminated and ${Math.ceil(game.health)} HP remaining.`;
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
    ui.runSummary.textContent = `You fell in Sector ${String(game.wave).padStart(2, '0')} of 05 with ${game.totalKills} hostiles eliminated.`;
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
  p.x = Math.max(28, Math.min(W - 28, p.x));
  p.y = Math.max(28, Math.min(H - 28, p.y));
  p.invuln = Math.max(0, p.invuln - dt);
  p.dash = Math.max(0, p.dash - dt);
  game.stamina = Math.min(game.maxStamina, game.stamina + 20 * staminaRegenMul * dt);

  const targetCanvas = canvas || document.querySelector('#game');
  if (targetCanvas) {
    const rect = targetCanvas.getBoundingClientRect();
    const mx = mouse.x - rect.left;
    const my = mouse.y - rect.top;
    p.angle = Math.atan2(my - p.y, mx - p.x);
  }

  const w = WEAPONS.find(x => x.id === game.weaponId) || WEAPONS[0];
  const fireInterval = w.fireRate * game.rateMul * fireRateMul;

  if (mouse.down && game.hasGun && performance.now() - runtime.lastShot > fireInterval) {
    runtime.lastShot = performance.now();
    const bulletColor = isOverdrive
      ? (w.id === 'shotgun' ? '#ffe07d' : '#73f0ff')
      : w.color;
    for (let i = 0; i < w.pellets; i++) {
      const a = p.angle + (Math.random() - 0.5) * w.spread;
      game.bullets.push({
        x: p.x + Math.cos(a) * 18,
        y: p.y + Math.sin(a) * 18,
        vx: Math.cos(a) * w.speed,
        vy: Math.sin(a) * w.speed,
        life: 0.8,
        damage: game.damage * w.damageMul * damageMul,
        color: bulletColor,
        overdrive: isOverdrive,
      });
      game.stats.shots++;
    }
    sfx(w.id === 'shotgun' ? 160 : w.id === 'rifle' ? 340 : 260, 0.055, 'sawtooth', 0.025);
    addParticle(p.x + Math.cos(p.angle) * 19, p.y + Math.sin(p.angle) * 19, bulletColor, 3);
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

    let hitSomething = false;
    for (const e of game.enemies) {
      if (e.hp > 0 && Math.hypot(e.x - b.x, e.y - b.y) < e.r + 4) {
        e.hp -= b.damage;
        e.hit = 0.12;
        b.life = 0;
        hitSomething = true;
        game.stats.hits++;
        game.stats.dmgDealt += b.damage;
        addEnergy(OVERDRIVE_CONFIG.hitEnergy);
        addParticle(b.x, b.y, b.overdrive ? '#73f0ff' : '#ff684c', 4);
        if (e.hp <= 0) kill(e);
        break;
      }
    }

    if (!hitSomething && b.life > 0) {
      for (const bar of game.barrels) {
        if (Math.hypot(bar.x - b.x, bar.y - b.y) < bar.r + 4) {
          bar.hp -= b.damage;
          bar.hit = 0.14;
          b.life = 0;
          game.stats.hits++;
          addParticle(b.x, b.y, '#ffd081', 5);
          sfx(170, 0.06, 'triangle', 0.03);
          if (bar.hp <= 0) detonateBarrel(bar);
          break;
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

  for (const e of game.enemies) {
    e.hit = Math.max(0, e.hit - dt);
    const a = Math.atan2(p.y - e.y, p.x - e.x);
    const d = Math.hypot(p.x - e.x, p.y - e.y);
    if (d > e.r + p.r + 3) {
      e.x += Math.cos(a) * e.speed * dt;
      e.y += Math.sin(a) * e.speed * dt;
    } else if (p.invuln <= 0) {
      const taken = (e.type === 'brute' ? 17 : 9) * dt;
      game.health -= taken;
      game.stats.dmgTaken += taken;
      p.invuln = 0.12;
      runtime.shake = Math.max(runtime.shake, 5);
      sfx(90, 0.1, 'sawtooth', 0.025);
      if (game.health <= 0) {
        game.health = 0;
        endRun();
        return;
      }
    }
  }

  if (!game.hasGun && mouse.down && performance.now() - runtime.lastShot > fireInterval) {
    const enemyTarget = game.enemies.find(e => {
      const ex = e.x - p.x;
      const ey = e.y - p.y;
      const d = Math.hypot(ex, ey);
      return d > 0 && d < 47 && (Math.cos(p.angle) * ex) / d + (Math.sin(p.angle) * ey) / d > 0.45;
    });

    if (enemyTarget) {
      runtime.lastShot = performance.now();
      const dmg = game.damage * w.damageMul * damageMul;
      enemyTarget.hp -= dmg;
      enemyTarget.hit = 0.16;
      game.stats.shots++;
      game.stats.hits++;
      game.stats.dmgDealt += dmg;
      addEnergy(OVERDRIVE_CONFIG.hitEnergy);
      addParticle(enemyTarget.x, enemyTarget.y, isOverdrive ? '#73f0ff' : '#f8a561', 6);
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
        const dmg = game.damage * w.damageMul * damageMul;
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

    const cdx = p.x - c.x;
    const cdy = p.y - c.y;
    const dist = Math.hypot(cdx, cdy);
    if (dist < OVERDRIVE_CONFIG.magnetRadius && dist > 0.001) {
      const pull = 280 + (1 - dist / OVERDRIVE_CONFIG.magnetRadius) * 240;
      c.x += (cdx / dist) * pull * dt;
      c.y += (cdy / dist) * pull * dt;
    }

    if (Math.hypot(p.x - c.x, p.y - c.y) < OVERDRIVE_CONFIG.collectRadius) {
      if (game.overdrive <= 0) {
        addEnergy(c.value);
      } else {
        game.overdrive = Math.min(game.overdriveDuration, game.overdrive + 0.45);
      }
      addParticle(c.x, c.y, '#58e8ff', 6);
      addParticle(c.x, c.y, '#ffd081', 4);
      playCorePickupSfx();
      continue;
    }

    remainingCores.push(c);
  }
  game.cores = remainingCores;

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
