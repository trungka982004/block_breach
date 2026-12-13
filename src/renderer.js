import { game, runtime, mouse } from './state.js';

export function drawGame(ctx, canvas) {
  const W = runtime.W;
  const H = runtime.H;
  const d = Math.min(window.devicePixelRatio || 1, 2);
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const shake = runtime.shake || 0;
  const ox = shake ? Math.random() * shake - shake / 2 : 0;
  const oy = shake ? Math.random() * shake - shake / 2 : 0;

  ctx.save();
  ctx.translate(ox, oy);

  drawArena(ctx, W, H);

  if (game.obstacles) {
    for (const obs of game.obstacles) drawObstacle(ctx, obs);
  }

  if (game.barrels) {
    for (const b of game.barrels) drawBarrel(ctx, b);
  }

  if (game.cores) {
    for (const c of game.cores) drawEnergyCore(ctx, c);
  }

  if (game.pickups) {
    for (const item of game.pickups) drawPickup(ctx, item);
  }

  if (game.afterimages) {
    for (const a of game.afterimages) drawAfterimage(ctx, a);
  }

  for (const b of game.bullets) {
    drawBullet(ctx, b);
  }
  ctx.shadowBlur = 0;

  if (game.enemyBullets) {
    for (const b of game.enemyBullets) drawEnemyBullet(ctx, b);
  }
  ctx.shadowBlur = 0;

  for (const e of game.enemies) {
    drawEnemy(ctx, e);
  }

  if (game.player) {
    drawPlayer(ctx, game.player);
  }

  if (game.shockwaves) {
    for (const s of game.shockwaves) drawShockwave(ctx, s);
  }

  for (const q of game.particles) {
    ctx.globalAlpha = Math.max(0, q.t / q.max);
    ctx.fillStyle = q.color;
    ctx.fillRect(q.x, q.y, q.size, q.size);
  }
  ctx.globalAlpha = 1;

  if (game.popups) {
    for (const p of game.popups) drawPopup(ctx, p);
  }

  ctx.restore();

  if (game.overdrive > 0) {
    drawOverdriveOverlay(ctx, W, H);
  }
}

function drawArena(ctx, W, H) {
  const accent = game.accent || '#00f5d4';

  ctx.fillStyle = '#080b14';
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = '#00f5d40e';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 38) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 38) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Subtle sector-themed center ring & tactical crosshairs
  const cx = W / 2;
  const cy = H / 2;
  const ringR = Math.min(W, H) * 0.22;
  ctx.save();
  ctx.strokeStyle = hexToRgba(accent, 0.13);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = hexToRgba(accent, 0.08);
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, ringR * 0.68, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Cardinal center tick marks
  ctx.strokeStyle = hexToRgba(accent, 0.2);
  ctx.beginPath();
  ctx.moveTo(cx - ringR - 10, cy);
  ctx.lineTo(cx - ringR + 6, cy);
  ctx.moveTo(cx + ringR - 6, cy);
  ctx.lineTo(cx + ringR + 10, cy);
  ctx.moveTo(cx, cy - ringR - 10);
  ctx.lineTo(cx, cy - ringR + 6);
  ctx.moveTo(cx, cy + ringR - 6);
  ctx.lineTo(cx, cy + ringR + 10);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = `${accent}28`;
  ctx.lineWidth = 3;
  ctx.strokeRect(17, 17, W - 34, H - 34);

  ctx.strokeStyle = '#344047';
  ctx.lineWidth = 1;
  ctx.strokeRect(22, 22, W - 44, H - 44);

  // Sector-themed corner hazard brackets
  const bPad = 24;
  const bLen = 22;
  ctx.save();
  ctx.strokeStyle = hexToRgba(accent, 0.52);
  ctx.lineWidth = 2;
  // Top-left
  ctx.beginPath();
  ctx.moveTo(bPad, bPad + bLen);
  ctx.lineTo(bPad, bPad);
  ctx.lineTo(bPad + bLen, bPad);
  // Top-right
  ctx.moveTo(W - bPad - bLen, bPad);
  ctx.lineTo(W - bPad, bPad);
  ctx.lineTo(W - bPad, bPad + bLen);
  // Bottom-left
  ctx.moveTo(bPad, H - bPad - bLen);
  ctx.lineTo(bPad, H - bPad);
  ctx.lineTo(bPad + bLen, H - bPad);
  // Bottom-right
  ctx.moveTo(W - bPad - bLen, H - bPad);
  ctx.lineTo(W - bPad, H - bPad);
  ctx.lineTo(W - bPad, H - bPad - bLen);
  ctx.stroke();

  // Corner accent dots
  ctx.fillStyle = hexToRgba(accent, 0.45);
  ctx.fillRect(bPad + 4, bPad + 4, 3, 3);
  ctx.fillRect(W - bPad - 7, bPad + 4, 3, 3);
  ctx.fillRect(bPad + 4, H - bPad - 7, 3, 3);
  ctx.fillRect(W - bPad - 7, H - bPad - 7, 3, 3);
  ctx.restore();

  ctx.fillStyle = '#657079';
  for (let x = 45; x < W - 20; x += 90) {
    ctx.fillRect(x, 23, 2, 4);
    ctx.fillRect(x, H - 27, 2, 4);
  }
  for (let y = 55; y < H - 20; y += 90) {
    ctx.fillRect(23, y, 4, 2);
    ctx.fillRect(W - 27, y, 4, 2);
  }

  const pattern = game.floorPattern || 'grid';
  if (pattern === 'plates') {
    ctx.strokeStyle = '#ffffff0c';
    ctx.lineWidth = 1;
    for (let x = 24; x < W - 24; x += 76) {
      for (let y = 24; y < H - 24; y += 76) {
        ctx.strokeRect(x + 4, y + 4, 68, 68);
      }
    }
  } else if (pattern === 'circuit') {
    ctx.strokeStyle = hexToRgba(accent, 0.09);
    ctx.lineWidth = 1.2;
    for (let i = 1; i <= 3; i++) {
      const y = (H / 4) * i;
      ctx.beginPath();
      ctx.moveTo(26, y);
      ctx.lineTo(W * 0.25, y);
      ctx.lineTo(W * 0.3, y + (i % 2 === 0 ? -18 : 18));
      ctx.lineTo(W * 0.7, y + (i % 2 === 0 ? -18 : 18));
      ctx.lineTo(W * 0.75, y);
      ctx.lineTo(W - 26, y);
      ctx.stroke();
    }
  } else if (pattern === 'hex') {
    ctx.strokeStyle = hexToRgba(accent, 0.08);
    ctx.lineWidth = 1;
    for (let x = 60; x < W - 40; x += 92) {
      for (let y = 60; y < H - 40; y += 84) {
        ctx.beginPath();
        ctx.arc(x, y, 22, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  } else if (pattern === 'hazard') {
    ctx.strokeStyle = hexToRgba(accent, 0.11);
    ctx.lineWidth = 2;
    for (let x = 40; x < W - 40; x += 56) {
      ctx.beginPath();
      ctx.moveTo(x, 26);
      ctx.lineTo(x + 14, 38);
      ctx.moveTo(x, H - 26);
      ctx.lineTo(x + 14, H - 38);
      ctx.stroke();
    }
  } else {
    for (let i = 0; i < 6; i++) {
      const x = (i * 173 + 61) % Math.max(100, W - 50);
      const y = (i * 113 + 79) % Math.max(100, H - 50);
      ctx.fillStyle = '#202a30';
      ctx.fillRect(x, y, 22, 22);
      ctx.strokeStyle = '#ffffff0a';
      ctx.strokeRect(x + 0.5, y + 0.5, 21, 21);
    }
  }
}

function drawPickup(ctx, item) {
  if (item.life < 3.5 && Math.floor(game.time * 14) % 2 === 0) return;

  const bob = Math.sin(item.pulse || game.time * 4) * 2.5;
  const isMed = item.type === 'medkit';
  const glow = isMed ? '#ff5b52' : '#f2c55e';

  ctx.save();
  ctx.translate(item.x, item.y + bob);

  // Ground shadow
  ctx.fillStyle = '#0000004d';
  ctx.beginPath();
  ctx.ellipse(0, 12 - bob * 0.5, 10, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer halo
  ctx.shadowColor = glow;
  ctx.shadowBlur = 12;
  ctx.fillStyle = isMed ? '#f4f6f8' : '#2a3326';
  ctx.fillRect(-10, -8, 20, 16);
  ctx.shadowBlur = 0;

  ctx.strokeStyle = glow;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(-10, -8, 20, 16);

  if (isMed) {
    // Red cross
    ctx.fillStyle = '#ff4757';
    ctx.fillRect(-2.2, -5, 4.4, 10);
    ctx.fillRect(-5, -2.2, 10, 4.4);
  } else {
    // Brass ammo stripes
    ctx.fillStyle = '#f2c55e';
    ctx.fillRect(-6, -4.5, 3, 9);
    ctx.fillRect(-1.5, -4.5, 3, 9);
    ctx.fillRect(3, -4.5, 3, 9);
    ctx.fillStyle = '#ff9a3d';
    ctx.fillRect(-6, -4.5, 3, 2.5);
    ctx.fillRect(-1.5, -4.5, 3, 2.5);
    ctx.fillRect(3, -4.5, 3, 2.5);
  }

  ctx.restore();
}

function drawObstacle(ctx, obs) {
  const { x, y, w, h } = obs;
  const accent = game.accent || '#00f5d4';

  ctx.save();
  // Drop shadow
  ctx.fillStyle = '#00000080';
  ctx.fillRect(x + 5, y + 7, w, h);

  // Obsidian-chrome monolith body
  ctx.fillStyle = '#0f1422';
  ctx.fillRect(x, y, w, h);

  // Raised cyber-plate cap
  ctx.fillStyle = '#182036';
  ctx.fillRect(x + 3, y + 3, Math.max(4, w - 6), Math.max(4, h - 8));

  // Top chrome highlight
  ctx.fillStyle = '#273558';
  ctx.fillRect(x + 3, y + 3, Math.max(4, w - 6), 3);

  // Outer neon-tinted frame
  ctx.strokeStyle = hexToRgba(accent, 0.55);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  // Glowing data-conduit slit & base neon strip
  ctx.shadowColor = accent;
  ctx.shadowBlur = 8;
  ctx.fillStyle = accent;
  ctx.fillRect(x + 5, y + h - 6, Math.max(4, w - 10), 2);
  ctx.fillRect(x + Math.floor(w / 2) - 1, y + 8, 2, Math.max(4, h - 18));
  ctx.shadowBlur = 0;

  // Corner cyber-nodes
  ctx.fillStyle = '#00f5d4';
  ctx.fillRect(x + 5, y + 5, 2, 2);
  ctx.fillRect(x + w - 7, y + 5, 2, 2);
  ctx.restore();
}

function drawAfterimage(ctx, a) {
  const ratio = Math.max(0, Math.min(1, a.t / (a.maxT || 0.22)));
  const s = 1.05;
  const facing = Math.cos(a.angle || 0) < 0 ? -1 : 1;
  const tint = game.overdrive > 0 ? '#00f5d4' : '#ff2a85';

  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.scale(facing, 1);
  ctx.globalAlpha = ratio * 0.42;
  ctx.shadowColor = tint;
  ctx.shadowBlur = 12;
  ctx.fillStyle = tint;

  // Sleek cyber-human silhouette (head, tapered jacket, legs)
  ctx.beginPath();
  ctx.arc(0, -11.8 * s, 5.2 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-4.8 * s, -6 * s);
  ctx.lineTo(4.8 * s, -6 * s);
  ctx.lineTo(3.4 * s, 5.5 * s);
  ctx.lineTo(-3.4 * s, 5.5 * s);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.roundRect(-3.6 * s, 5 * s, 2.8 * s, 9.5 * s, 1.4 * s);
  ctx.roundRect(0.8 * s, 5 * s, 2.8 * s, 9.5 * s, 1.4 * s);
  ctx.fill();

  ctx.restore();
}

function drawBarrel(ctx, b) {
  const r = b.r || 15;
  const flash = b.hit > 0;
  const damaged = b.detonating || (b.maxHp && b.hp < b.maxHp);
  const pulseSpeed = b.detonating ? 34 : 14;
  const warnPulse = damaged ? 0.5 + 0.5 * Math.sin(game.time * pulseSpeed) : 0;

  ctx.save();
  ctx.translate(b.x, b.y);

  // Expanding danger ring when damaged or detonating
  if (damaged) {
    const ringPhase = (game.time * (b.detonating ? 4.2 : 1.7)) % 1;
    const ringR = r + 5 + ringPhase * (b.detonating ? 36 : 18);
    ctx.save();
    ctx.strokeStyle = b.detonating
      ? `rgba(255, 90, 54, ${(1 - ringPhase) * 0.85})`
      : `rgba(255, 208, 91, ${(1 - ringPhase) * 0.55})`;
    ctx.lineWidth = b.detonating ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();

    if (b.detonating) {
      ctx.fillStyle = `rgba(255, 90, 54, ${0.14 + warnPulse * 0.16})`;
      ctx.beginPath();
      ctx.arc(0, 0, r + 10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Ground shadow
  ctx.fillStyle = '#00000059';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.88, r * 0.92, r * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  const w = r * 1.48;
  const h = r * 1.84;
  const left = -w / 2;
  const top = -h / 2;

  // Metallic canister body
  ctx.fillStyle = flash ? '#fff2e6' : '#263038';
  ctx.fillRect(left, top, w, h);

  // Left side shading & right metallic highlight
  if (!flash) {
    ctx.fillStyle = '#1b2228';
    ctx.fillRect(left, top, w * 0.28, h);
    ctx.fillStyle = '#394652';
    ctx.fillRect(left + w * 0.78, top + 2, w * 0.14, h - 4);
  }

  // Top & bottom rims
  ctx.fillStyle = flash ? '#ffffff' : '#3d4a54';
  ctx.fillRect(left - 1, top, w + 2, 3.5);
  ctx.fillRect(left - 1, top + h - 3.5, w + 2, 3.5);

  // Bright orange-red hazard bands
  const bandColor = flash
    ? '#ffffff'
    : b.detonating && warnPulse > 0.5
      ? '#ffd05b'
      : '#ff5a36';
  ctx.fillStyle = bandColor;
  ctx.fillRect(left + 1, top + 5, w - 2, 4);
  ctx.fillRect(left + 1, top + h - 9, w - 2, 4);

  // Yellow hazard stripe accents
  ctx.fillStyle = flash ? '#fff6d6' : '#ffd05b';
  ctx.fillRect(left + 2, top + 9.5, w - 4, 2);
  ctx.fillRect(left + 2, top + h - 11.5, w - 4, 2);

  // Glowing volatile core dot
  const corePulse = 0.65 + 0.35 * Math.sin(game.time * (damaged ? 18 : 5) + (b.id || 0));
  ctx.save();
  ctx.shadowColor = b.detonating ? '#ffd05b' : '#ff5a36';
  ctx.shadowBlur = damaged ? 12 : 7;
  ctx.fillStyle = flash || (b.detonating && warnPulse > 0.55) ? '#ffffff' : '#ff5a36';
  ctx.beginPath();
  ctx.arc(0, 0, 3.2 + (damaged ? warnPulse * 1.1 : 0), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(255, 224, 130, ${corePulse})`;
  ctx.beginPath();
  ctx.arc(0, 0, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp blocky outline
  ctx.strokeStyle = flash ? '#ffffffaa' : '#00000066';
  ctx.lineWidth = 1;
  ctx.strokeRect(left + 0.5, top + 0.5, w - 1, h - 1);

  // Subtle damage indicator bar if chipped
  if (b.maxHp && b.hp > 0 && b.hp < b.maxHp) {
    const bw = w;
    ctx.fillStyle = '#182026';
    ctx.fillRect(-bw / 2, top - 6, bw, 2.5);
    ctx.fillStyle = '#ffd05b';
    ctx.fillRect(-bw / 2, top - 6, bw * (b.hp / b.maxHp), 2.5);
  }

  ctx.restore();
}

function drawShockwave(ctx, s) {
  const maxT = s.maxT || 0.34;
  const ratio = Math.max(0, Math.min(1, s.t / maxT));
  const radius = Math.max(2, s.r != null ? s.r : (s.maxR || 115) * (1 - ratio));
  const color = s.color || '#ff6d38';

  ctx.save();

  // Soft translucent inner blast glow
  const grad = ctx.createRadialGradient(s.x, s.y, radius * 0.15, s.x, s.y, radius);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  grad.addColorStop(0.65, hexToRgba(color, ratio * 0.14));
  grad.addColorStop(1, hexToRgba(color, ratio * 0.34));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(s.x, s.y, radius, 0, Math.PI * 2);
  ctx.fill();

  // Primary expanding shockwave ring
  ctx.shadowColor = color;
  ctx.shadowBlur = 14 * ratio;
  ctx.strokeStyle = hexToRgba(color, ratio * 0.9);
  ctx.lineWidth = 2 + 4.5 * ratio;
  ctx.beginPath();
  ctx.arc(s.x, s.y, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Inner bright echo ring
  ctx.shadowBlur = 0;
  ctx.strokeStyle = `rgba(255, 245, 225, ${ratio * 0.55})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(s.x, s.y, radius * 0.82, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawEnergyCore(ctx, c) {
  const pulse = c.pulse || 0;
  const blink = c.life < 2.5 ? 0.35 + 0.65 * Math.abs(Math.sin(game.time * 14)) : 1;
  const bob = Math.sin(game.time * 4.8 + pulse) * 2.8;
  const haloPulse = 0.75 + 0.25 * Math.sin(game.time * 6 + pulse);
  const sz = c.value >= 25 ? 6.2 : 4.8;

  ctx.save();
  ctx.globalAlpha = blink;
  ctx.translate(c.x, c.y);

  // Ground shadow
  ctx.fillStyle = '#00000044';
  ctx.beginPath();
  ctx.ellipse(0, 9.5, sz * 1.1, sz * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Floating crystal body
  ctx.translate(0, bob);

  // Pulsing cyan halo
  ctx.fillStyle = `rgba(88, 232, 255, ${0.18 * haloPulse})`;
  ctx.beginPath();
  ctx.arc(0, 0, sz * (1.85 + 0.25 * haloPulse), 0, Math.PI * 2);
  ctx.fill();

  // Rotating blocky diamond crystal
  ctx.rotate(Math.PI / 4 + game.time * 2.2 + pulse);
  ctx.shadowColor = '#58e8ff';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#58e8ff';
  ctx.fillRect(-sz, -sz, sz * 2, sz * 2);

  // Subtle dark facet border
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffffff88';
  ctx.lineWidth = 1;
  ctx.strokeRect(-sz + 0.5, -sz + 0.5, sz * 2 - 1, sz * 2 - 1);

  // White inner core
  const inner = sz * 0.5;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-inner, -inner, inner * 2, inner * 2);

  ctx.restore();
}

function drawBullet(ctx, b) {
  if (b.weaponId === 'railgun') {
    const col = b.color || '#c98cff';
    const speed = Math.hypot(b.vx || 0, b.vy || 0) || 1;
    const tx = b.x - ((b.vx || 0) / speed) * 18;
    const ty = b.y - ((b.vy || 0) / speed) * 18;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.shadowColor = col;
    ctx.shadowBlur = 12;
    ctx.lineWidth = b.overdrive ? 4.5 : 3.2;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(tx * 0.35 + b.x * 0.65, ty * 0.35 + b.y * 0.65);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (b.weaponId === 'launcher') {
    const col = b.color || '#ff7043';
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 16;
    ctx.fillStyle = hexToRgba(col, 0.45);
    ctx.beginPath();
    ctx.arc(b.x, b.y, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.arc(b.x, b.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (b.overdrive) {
    const col = b.color || '#73f0ff';
    ctx.save();
    // Subtle energized trail
    const speed = Math.hypot(b.vx || 0, b.vy || 0) || 1;
    const tx = b.x - ((b.vx || 0) / speed) * 10;
    const ty = b.y - ((b.vy || 0) / speed) * 10;
    ctx.strokeStyle = hexToRgba(col, 0.55);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    // Outer aura
    ctx.shadowColor = col;
    ctx.shadowBlur = 14;
    ctx.fillStyle = hexToRgba(col, 0.45);
    ctx.beginPath();
    ctx.arc(b.x, b.y, 5.4, 0, Math.PI * 2);
    ctx.fill();

    // Main energized bolt + bright white core
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 3.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.fillStyle = b.color || '#ffd081';
  ctx.shadowColor = b.color || '#ff8d48';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(b.x, b.y, 3, 0, Math.PI * 2);
  ctx.fill();
}

function drawEnemyBullet(ctx, b) {
  const r = b.r || 5;
  const col = b.color || '#b4ff5c';

  ctx.save();
  // Outer translucent halo
  ctx.shadowColor = col;
  ctx.shadowBlur = 12;
  ctx.fillStyle = hexToRgba(col, 0.34);
  ctx.beginPath();
  ctx.arc(b.x, b.y, r * 1.55, 0, Math.PI * 2);
  ctx.fill();

  // Main plasma orb
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
  ctx.fill();

  // Bright white center
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(b.x, b.y, r * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPopup(ctx, p) {
  const maxT = p.maxT || 0.75;
  const ratio = Math.max(0, Math.min(1, p.t / maxT));
  const size = p.size || 12;

  ctx.save();
  ctx.globalAlpha = ratio;
  ctx.font = `700 ${size}px 'Barlow Condensed', 'DM Mono', monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(9, 13, 18, 0.85)';
  ctx.strokeText(p.text, p.x, p.y);
  ctx.fillStyle = p.color || '#ffffff';
  ctx.fillText(p.text, p.x, p.y);
  ctx.restore();
}

function drawOverdriveOverlay(ctx, W, H) {
  const pulse = 0.55 + 0.45 * Math.sin(game.time * 10);
  const fade = Math.min(1, game.overdrive / 0.8);
  const alpha = (0.09 + 0.08 * pulse) * fade;
  const edge = 38;

  ctx.save();

  // Top & bottom subtle cyan edge vignette
  const topGrad = ctx.createLinearGradient(0, 0, 0, edge);
  topGrad.addColorStop(0, `rgba(88, 232, 255, ${alpha})`);
  topGrad.addColorStop(1, 'rgba(88, 232, 255, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, W, edge);

  const botGrad = ctx.createLinearGradient(0, H, 0, H - edge);
  botGrad.addColorStop(0, `rgba(255, 138, 61, ${alpha * 0.9})`);
  botGrad.addColorStop(1, 'rgba(255, 138, 61, 0)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, H - edge, W, edge);

  // Left & right subtle cyan edge vignette
  const leftGrad = ctx.createLinearGradient(0, 0, edge, 0);
  leftGrad.addColorStop(0, `rgba(88, 232, 255, ${alpha * 0.85})`);
  leftGrad.addColorStop(1, 'rgba(88, 232, 255, 0)');
  ctx.fillStyle = leftGrad;
  ctx.fillRect(0, 0, edge, H);

  const rightGrad = ctx.createLinearGradient(W, 0, W - edge, 0);
  rightGrad.addColorStop(0, `rgba(88, 232, 255, ${alpha * 0.85})`);
  rightGrad.addColorStop(1, 'rgba(88, 232, 255, 0)');
  ctx.fillStyle = rightGrad;
  ctx.fillRect(W - edge, 0, edge, H);

  // Pulsing Overdrive arena border line
  ctx.shadowColor = '#58e8ff';
  ctx.shadowBlur = 12 * pulse * fade;
  ctx.strokeStyle = `rgba(88, 232, 255, ${(0.3 + 0.35 * pulse) * fade})`;
  ctx.lineWidth = 2;
  ctx.strokeRect(17, 17, W - 34, H - 34);

  ctx.restore();
}

function drawCapsuleLimb(ctx, x, y, wTop, wBot, h, rot, topColor, botColor, split = 0.58) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const splitH = h * split;

  // Upper segment (tapered)
  ctx.fillStyle = topColor;
  ctx.beginPath();
  ctx.moveTo(-wTop / 2, 0);
  ctx.lineTo(wTop / 2, 0);
  ctx.lineTo(wBot / 2, splitH);
  ctx.lineTo(-wBot / 2, splitH);
  ctx.closePath();
  ctx.fill();

  // Joint cap
  ctx.beginPath();
  ctx.arc(0, 0, wTop / 2, 0, Math.PI * 2);
  ctx.fill();

  // Lower segment (forearm / boot)
  ctx.fillStyle = botColor;
  ctx.beginPath();
  ctx.roundRect(-wBot / 2, splitH - 1, wBot, h - splitH + 1, wBot / 2);
  ctx.fill();
  ctx.restore();
}

function drawCyberWeapon(ctx, s, weaponId, overdrive) {
  if (weaponId === 'hands') {
    // Mantis cyber-blade / glowing knuckle emitter
    ctx.shadowColor = '#00f5d4';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#00f5d4';
    ctx.beginPath();
    ctx.moveTo(0, 8 * s);
    ctx.lineTo(2.4 * s, 12.5 * s);
    ctx.lineTo(0, 15.5 * s);
    ctx.lineTo(-1.8 * s, 11 * s);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    return;
  }

  ctx.save();
  if (weaponId === 'shotgun') {
    ctx.fillStyle = '#1b2030';
    ctx.beginPath();
    ctx.roundRect(-2.2 * s, 7 * s, 4.4 * s, 12 * s, 1.5 * s);
    ctx.fill();
    ctx.fillStyle = '#ff2a85';
    ctx.fillRect(-1.1 * s, 11 * s, 2.2 * s, 6.5 * s);
  } else if (weaponId === 'rifle') {
    ctx.fillStyle = '#161e2e';
    ctx.beginPath();
    ctx.roundRect(-1.9 * s, 7 * s, 3.8 * s, 13.5 * s, 1.4 * s);
    ctx.fill();
    ctx.fillStyle = '#38e8ff';
    ctx.fillRect(-0.9 * s, 10.5 * s, 1.8 * s, 8 * s);
  } else if (weaponId === 'railgun') {
    ctx.fillStyle = '#1e1930';
    ctx.beginPath();
    ctx.roundRect(-1.7 * s, 7 * s, 3.4 * s, 16.5 * s, 1.2 * s);
    ctx.fill();
    ctx.shadowColor = '#c98cff';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#c98cff';
    ctx.fillRect(-0.7 * s, 9.5 * s, 1.4 * s, 13 * s);
  } else if (weaponId === 'launcher') {
    ctx.fillStyle = '#202432';
    ctx.beginPath();
    ctx.roundRect(-2.8 * s, 7 * s, 5.6 * s, 11.5 * s, 2 * s);
    ctx.fill();
    ctx.fillStyle = '#ff6d38';
    ctx.beginPath();
    ctx.arc(0, 15 * s, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (weaponId === 'sidearm') {
    ctx.fillStyle = '#19202e';
    ctx.beginPath();
    ctx.roundRect(-1.6 * s, 7.5 * s, 3.2 * s, 9.5 * s, 1.2 * s);
    ctx.fill();
    ctx.fillStyle = overdrive ? '#00f5d4' : '#7ef9e8';
    ctx.fillRect(-0.8 * s, 11.5 * s, 1.6 * s, 5 * s);
  }
  ctx.restore();
}

function drawCyberHuman(ctx, opts) {
  const {
    x, y, s, facing, walk, moving, aimAngle,
    skin, hair, jacket, jacketShade, trim,
    pants, pantsBack, boot, visor, glow, weaponId, punch, overdrive
  } = opts;

  ctx.save();
  ctx.translate(x, y);

  // Ground shadow
  ctx.fillStyle = '#0000005c';
  ctx.beginPath();
  ctx.ellipse(0, 15.5 * s, 8.2 * s, 3.1 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(facing, 1);
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 10;
  }

  const swing = moving ? Math.sin(walk) * 0.55 : 0;

  // Back leg & back arm
  drawCapsuleLimb(ctx, -1.2 * s, 5 * s, 4.2 * s, 3.2 * s, 10 * s, -swing, pantsBack, boot, 0.72);
  drawCapsuleLimb(ctx, -1.5 * s, -4.5 * s, 3.6 * s, 2.8 * s, 8.8 * s, swing * 0.65, jacketShade, skin, 0.52);
  ctx.shadowBlur = 0;

  // Front leg
  drawCapsuleLimb(ctx, 1.2 * s, 5 * s, 4.4 * s, 3.4 * s, 10 * s, swing, pants, boot, 0.72);

  // Tapered tactical cyber-jacket torso
  ctx.fillStyle = jacket;
  ctx.beginPath();
  ctx.moveTo(-5.2 * s, -5.5 * s);
  ctx.quadraticCurveTo(0, -7 * s, 5.2 * s, -5.5 * s);
  ctx.lineTo(3.8 * s, 5.8 * s);
  ctx.quadraticCurveTo(0, 6.8 * s, -3.8 * s, 5.8 * s);
  ctx.closePath();
  ctx.fill();

  // Jacket shadow & neon collar trim
  ctx.fillStyle = jacketShade;
  ctx.beginPath();
  ctx.moveTo(-5.2 * s, -5.5 * s);
  ctx.lineTo(-1 * s, -5.8 * s);
  ctx.lineTo(-1.2 * s, 5.8 * s);
  ctx.lineTo(-3.8 * s, 5.8 * s);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = trim;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-4.2 * s, -5.5 * s);
  ctx.lineTo(4.2 * s, -5.5 * s);
  ctx.stroke();

  // Sculpted human head + hair + wrap-around cyber-visor
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(0, -11.6 * s, 5.4 * s, 0, Math.PI * 2);
  ctx.fill();

  // Swept-back cyberpunk hair
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.arc(-0.6 * s, -12.4 * s, 5.5 * s, Math.PI * 0.85, Math.PI * 2.05);
  ctx.lineTo(3.5 * s, -15.5 * s);
  ctx.quadraticCurveTo(-2 * s, -18.5 * s, -5.8 * s, -13 * s);
  ctx.closePath();
  ctx.fill();

  // Glowing cyber-visor
  ctx.shadowColor = visor;
  ctx.shadowBlur = 9;
  ctx.fillStyle = visor;
  ctx.beginPath();
  ctx.roundRect(0.2 * s, -13.2 * s, 5.4 * s, 2.5 * s, 1.2 * s);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(2.2 * s, -12.7 * s, 2.4 * s, 0.9 * s);

  // Aiming front arm + weapon
  const armRot = aimAngle - Math.PI / 2;
  ctx.save();
  ctx.translate(0.5 * s, -4.4 * s);
  ctx.rotate(armRot);
  if (punch) ctx.translate(0, punch);
  drawCapsuleLimb(ctx, 0, 0, 3.6 * s, 2.8 * s, 9 * s, 0, jacket, skin, 0.5);
  drawCyberWeapon(ctx, s, weaponId, overdrive);
  ctx.restore();

  ctx.restore();
}

function drawCyberRobot(ctx, opts) {
  const {
    x, y, s, facing, walk, hit, body, bodyDark,
    eye, glow, variant, charge = 0
  } = opts;

  ctx.save();
  ctx.translate(x, y);

  // Ground shadow
  ctx.fillStyle = '#00000060';
  ctx.beginPath();
  ctx.ellipse(0, 15 * s, 8.5 * s, 3 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(facing, 1);

  if (variant === 'spitter') {
    // Hovering Plasma Artillery Drone
    const bob = Math.sin(walk) * 2.2 * s;
    ctx.translate(0, bob);

    ctx.fillStyle = hexToRgba(glow, 0.25);
    ctx.beginPath();
    ctx.ellipse(0, 10 * s, 6 * s, 2.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = bodyDark;
    ctx.beginPath();
    ctx.moveTo(-7 * s, -2 * s);
    ctx.lineTo(-10.5 * s, 4 * s);
    ctx.lineTo(-4 * s, 3 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, -4 * s, 8.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(eye, 0.65);
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.shadowColor = eye;
    ctx.shadowBlur = 10 + charge * 8;
    ctx.fillStyle = eye;
    ctx.beginPath();
    ctx.arc(3.5 * s, -4 * s, (2.6 + charge * 1.1) * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(4 * s, -4.3 * s, 1 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    return;
  }

  const swing = Math.sin(walk) * 0.5;
  drawCapsuleLimb(ctx, -1.6 * s, 4.5 * s, 3.6 * s, 2.8 * s, 10 * s, -swing, bodyDark, '#0c101c', 0.55);
  drawCapsuleLimb(ctx, 1.6 * s, 4.5 * s, 3.8 * s, 3 * s, 10 * s, swing, body, '#0c101c', 0.55);

  if (variant === 'dasher') {
    ctx.fillStyle = bodyDark;
    ctx.beginPath();
    ctx.moveTo(-4 * s, -6 * s);
    ctx.lineTo(-10 * s, -12 * s);
    ctx.lineTo(-2 * s, -2 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-5 * s, -7 * s);
    ctx.lineTo(5.5 * s, -5 * s);
    ctx.lineTo(3.5 * s, 6 * s);
    ctx.lineTo(-4 * s, 5 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = bodyDark;
    ctx.beginPath();
    ctx.arc(0.5 * s, -11.5 * s, 5 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = eye;
    ctx.shadowBlur = 9;
    ctx.fillStyle = eye;
    ctx.fillRect(1 * s, -12.6 * s, 4.2 * s, 1.8 * s);
    ctx.shadowBlur = 0;

    ctx.shadowColor = '#ff2a85';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ff2a85';
    ctx.beginPath();
    ctx.moveTo(2 * s, -2 * s);
    ctx.lineTo(11 * s, 2 * s);
    ctx.lineTo(3 * s, 2.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.restore();
    return;
  }

  const isBrute = variant === 'brute';
  const torsoR = isBrute ? 6.6 * s : 5.2 * s;

  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.roundRect(-torsoR, -6.5 * s, torsoR * 2, 12 * s, 4 * s);
  ctx.fill();
  ctx.strokeStyle = hexToRgba(eye, 0.45);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  if (isBrute) {
    ctx.fillStyle = bodyDark;
    ctx.beginPath();
    ctx.arc(-torsoR + 0.5 * s, -4.5 * s, 3.6 * s, 0, Math.PI * 2);
    ctx.arc(torsoR - 0.5 * s, -4.5 * s, 3.6 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  drawCapsuleLimb(ctx, 1.5 * s, -3.5 * s, isBrute ? 3.8 * s : 3 * s, 2.6 * s, 8.5 * s, -Math.PI / 2.2 - Math.sin(walk) * 0.12, bodyDark, eye, 0.72);

  ctx.fillStyle = bodyDark;
  ctx.beginPath();
  ctx.arc(0, -11.5 * s, (isBrute ? 5.8 : 5) * s, 0, Math.PI * 2);
  ctx.fill();
  if (!isBrute) {
    ctx.strokeStyle = eye;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-2 * s, -16 * s);
    ctx.lineTo(-4 * s, -20 * s);
    ctx.stroke();
  }

  ctx.shadowColor = hit ? '#ffffff' : eye;
  ctx.shadowBlur = 9;
  ctx.fillStyle = hit ? '#ffffff' : eye;
  ctx.beginPath();
  ctx.roundRect(0.2 * s, -12.8 * s, 4.8 * s, 2.2 * s, 1.1 * s);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.restore();
}

function drawPlayer(ctx, p) {
  const overdriveActive = game.overdrive > 0;

  if (overdriveActive) {
    const pulse = 0.65 + 0.35 * Math.sin(game.time * 14);
    ctx.save();
    ctx.translate(p.x, p.y);

    // Subtle body afterglow
    const glowGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
    glowGrad.addColorStop(0, `rgba(88, 232, 255, ${0.24 * pulse})`);
    glowGrad.addColorStop(0.6, `rgba(255, 154, 61, ${0.12 * pulse})`);
    glowGrad.addColorStop(1, 'rgba(88, 232, 255, 0)');
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();

    // Pulsing electric cyan & amber aura rings under player feet
    ctx.shadowColor = '#58e8ff';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = `rgba(88, 232, 255, ${0.65 + 0.3 * pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 15.5, 15 + pulse * 3, 6 + pulse * 1.4, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.shadowColor = '#ff9a3d';
    ctx.shadowBlur = 8;
    ctx.strokeStyle = `rgba(255, 184, 77, ${0.55 + 0.3 * (1 - pulse)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 15.5, 11 + (1 - pulse) * 2.5, 4.4 + (1 - pulse) * 1, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  ctx.save();
  ctx.globalAlpha = p.invuln > 0 && Math.floor(game.time * 25) % 2 === 0 ? 0.5 : 1;
  const facing = Math.cos(p.angle) < 0 ? -1 : 1;
  const localAim = facing === 1 ? p.angle : Math.PI - p.angle;
  const punch = !game.hasGun && mouse.down ? Math.max(0, Math.sin(game.time * 24)) * 4 : 0;
  drawCyberHuman(ctx, {
    x: p.x,
    y: p.y,
    s: 1.05,
    facing,
    walk: p.walk || 0,
    moving: p.moving,
    aimAngle: localAim,
    skin: '#d9b49c',
    hair: '#17182b',
    jacket: overdriveActive ? '#00d9be' : '#18243b',
    jacketShade: overdriveActive ? '#009683' : '#101829',
    trim: overdriveActive ? '#ffffff' : '#00f5d4',
    pants: '#1f2338',
    pantsBack: '#141726',
    boot: '#0c0e17',
    visor: '#00f5d4',
    glow: overdriveActive ? '#00f5d4' : '#ff2a85',
    weaponId: game.weaponId,
    punch,
    overdrive: overdriveActive,
  });
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawDashTelegraph(ctx, e) {
  const angle = e.dashAngle != null ? e.dashAngle : 0;
  const len = e.type === 'boss' ? 230 : 175;
  const pulse = 0.65 + 0.35 * Math.sin(game.time * 32);

  ctx.save();
  ctx.translate(e.x, e.y);

  // Dashed crimson warning aim line
  ctx.shadowColor = '#ff476f';
  ctx.shadowBlur = 10;
  ctx.strokeStyle = `rgba(255, 71, 111, ${0.55 + 0.35 * pulse})`;
  ctx.lineWidth = e.type === 'boss' ? 3.5 : 2.2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(angle) * len, Math.sin(angle) * len);
  ctx.stroke();
  ctx.setLineDash([]);

  // Warning ring around emitter
  ctx.strokeStyle = `rgba(255, 71, 111, ${0.4 + 0.4 * pulse})`;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, (e.r || 14) + 5 + pulse * 4, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawEnemy(ctx, e) {
  const s = e.r / 12;
  const facing = game.player && game.player.x < e.x ? -1 : 1;
  const hit = e.hit > 0;

  // Draw dash telegraph under dasher/boss before body
  if ((e.type === 'dasher' || e.type === 'boss') && e.telegraph > 0) {
    drawDashTelegraph(ctx, e);
  }

  if (e.type === 'boss') {
    drawBoss(ctx, e, s, facing, hit);
    return;
  }

  if (e.type === 'spitter') {
    const walk = game.time * 8.5 + (e.phase || 0);
    const slim = s * 0.95;
    const charge = e.telegraph > 0 ? Math.max(0, 1 - e.telegraph / 0.35) : 0;
    drawCyberRobot(ctx, {
      x: e.x,
      y: e.y,
      s: slim,
      facing,
      walk,
      hit,
      body: hit ? '#e8ffbe' : '#2a4d2c',
      bodyDark: hit ? '#c7eb8d' : '#192e1b',
      eye: '#b4ff5c',
      glow: '#88d94b',
      variant: 'spitter',
      charge,
    });
  } else if (e.type === 'dasher') {
    const walk = game.time * 13 + (e.phase || 0);
    drawCyberRobot(ctx, {
      x: e.x,
      y: e.y,
      s,
      facing,
      walk,
      hit,
      body: hit ? '#ffc2ce' : '#3a1829',
      bodyDark: hit ? '#eb94a6' : '#1e0c15',
      eye: '#ffd05b',
      glow: '#ff2a85',
      variant: 'dasher',
    });
  } else {
    const walk = game.time * (e.type === 'brute' ? 6 : 9) + (e.phase || 0);
    drawCyberRobot(ctx, {
      x: e.x,
      y: e.y,
      s,
      facing,
      walk,
      hit,
      body: hit ? '#f3c7ff' : e.type === 'brute' ? '#4a1c32' : '#252f4d',
      bodyDark: hit ? '#d9a6e8' : e.type === 'brute' ? '#2e101f' : '#171d33',
      eye: e.type === 'brute' ? '#ff2a85' : '#00f5d4',
      glow: e.type === 'brute' ? '#ff2a85' : '#00f5d4',
      variant: e.type === 'brute' ? 'brute' : 'infected',
    });
  }

  if (e.hp < e.maxhp) {
    const w = 20 * s;
    ctx.fillStyle = '#20272a';
    ctx.fillRect(e.x - w / 2, e.y - 22 * s, w, 3);
    ctx.fillStyle = e.type === 'spitter' ? '#a7eb72' : e.type === 'dasher' ? '#ff476f' : '#f17857';
    ctx.fillRect(e.x - w / 2, e.y - 22 * s, (w * e.hp) / e.maxhp, 3);
  }
}

function drawBoss(ctx, e, s, facing, hit) {
  const walk = game.time * 5.2 + (e.phase || 0);
  const pulse = 0.6 + 0.4 * Math.sin(game.time * (e.enraged ? 16 : 6));

  // Enraged aura underneath
  if (e.enraged) {
    ctx.save();
    ctx.translate(e.x, e.y);
    const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, e.r * 1.9);
    grad.addColorStop(0, `rgba(255, 71, 111, ${0.28 * pulse})`);
    grad.addColorStop(0.6, `rgba(255, 110, 56, ${0.14 * pulse})`);
    grad.addColorStop(1, 'rgba(255, 71, 111, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, e.r * 1.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = '#ff476f';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = `rgba(255, 71, 111, ${0.55 + 0.35 * pulse})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 15.5 * s, 14 * s + pulse * 4, 5.2 * s + pulse * 1.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Base heavy cyber-mech frame
  drawCyberRobot(ctx, {
    x: e.x,
    y: e.y,
    s,
    facing,
    walk,
    hit,
    body: hit ? '#ffd4dc' : '#263042',
    bodyDark: hit ? '#e8aab8' : '#161c29',
    eye: '#ff2a85',
    glow: e.enraged ? '#ff2a85' : '#00f5d4',
    variant: 'brute',
  });

  // Mech armor overlays: rounded shoulder cannon pods & glowing chest reactor core
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.scale(facing, 1);

  ctx.fillStyle = hit ? '#ffffff' : '#313c52';
  ctx.beginPath();
  ctx.roundRect(-7.6 * s, -7.8 * s, 4.6 * s, 6.2 * s, 1.8 * s);
  ctx.roundRect(3 * s, -7.8 * s, 4.6 * s, 6.2 * s, 1.8 * s);
  ctx.fill();

  ctx.fillStyle = e.enraged ? '#ffd05b' : '#ff2a85';
  ctx.beginPath();
  ctx.arc(-5.3 * s, -5.8 * s, 1.2 * s, 0, Math.PI * 2);
  ctx.arc(5.3 * s, -5.8 * s, 1.2 * s, 0, Math.PI * 2);
  ctx.fill();

  // Glowing crimson reactor core on chest
  ctx.shadowColor = '#ff2a85';
  ctx.shadowBlur = e.enraged ? 16 : 10;
  ctx.fillStyle = '#ff2a85';
  ctx.beginPath();
  ctx.arc(0.2 * s, -0.5 * s, (2.6 + pulse * 0.45) * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffe6ec';
  ctx.beginPath();
  ctx.arc(0.2 * s, -0.5 * s, 1.15 * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function hexToRgba(hex, alpha) {
  if (!hex || hex[0] !== '#') return `rgba(255, 109, 56, ${alpha})`;
  let h = hex.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
