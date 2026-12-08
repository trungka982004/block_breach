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

  if (game.barrels) {
    for (const b of game.barrels) drawBarrel(ctx, b);
  }

  if (game.cores) {
    for (const c of game.cores) drawEnergyCore(ctx, c);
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
  const accent = game.accent || '#ff6038';

  ctx.fillStyle = '#12191e';
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = '#ffffff08';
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

  for (let i = 0; i < 9; i++) {
    const x = (i * 173 + 61) % W;
    const y = (i * 113 + 79) % H;
    ctx.fillStyle = '#202a30';
    ctx.fillRect(x, y, 22, 22);
    ctx.strokeStyle = '#ffffff0a';
    ctx.strokeRect(x + 0.5, y + 0.5, 21, 21);
  }
}

function drawAfterimage(ctx, a) {
  const ratio = Math.max(0, Math.min(1, a.t / (a.maxT || 0.22)));
  const s = 1.05;
  const facing = Math.cos(a.angle || 0) < 0 ? -1 : 1;
  const tint = game.overdrive > 0 ? '#58e8ff' : '#ff936b';

  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.scale(facing, 1);
  ctx.globalAlpha = ratio * 0.42;
  ctx.shadowColor = tint;
  ctx.shadowBlur = 10;
  ctx.fillStyle = tint;

  // Blocky silhouette matching player proportions (head, torso, legs)
  ctx.fillRect(-6 * s, -17.5 * s, 12 * s, 12 * s);
  ctx.fillRect(-4 * s, -5.5 * s, 8 * s, 11 * s);
  ctx.fillRect(-3.6 * s, 5 * s, 3.2 * s, 9.5 * s);
  ctx.fillRect(0.6 * s, 5 * s, 3.2 * s, 9.5 * s);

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

function drawBlockyLimb(ctx, x, y, w, h, rot, topColor, botColor, split = 0.55) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const splitH = h * split;
  ctx.fillStyle = topColor;
  ctx.fillRect(-w / 2, 0, w, splitH);
  ctx.fillStyle = botColor;
  ctx.fillRect(-w / 2, splitH, w, h - splitH);
  ctx.strokeStyle = '#00000038';
  ctx.lineWidth = 1;
  ctx.strokeRect(-w / 2 + 0.5, 0.5, w - 1, h - 1);
  ctx.restore();
}

function drawBlockyHuman(ctx, opts) {
  const {
    x, y, s, facing, walk, moving, aimAngle,
    skin, skinShade, hair, shirt, shirtShade,
    pants, pantsBack, shoe, eyeBg, eyeIris,
    glow, weaponId, punch, zombie
  } = opts;

  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#0000004d';
  ctx.beginPath();
  ctx.ellipse(0, 15.5 * s, 7.5 * s, 2.8 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(facing, 1);
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 10;
  }

  const swing = moving ? Math.sin(walk) * 0.55 : 0;
  drawBlockyLimb(ctx, 0, 5 * s, 4.6 * s, 10 * s, -swing, pantsBack, shoe, 0.74);
  drawBlockyLimb(
    ctx,
    0,
    -4.5 * s,
    4 * s,
    9 * s,
    zombie ? -Math.PI / 2 + 0.16 + Math.sin(walk) * 0.1 : swing * 0.65,
    shirtShade,
    skinShade,
    0.45
  );
  ctx.shadowBlur = 0;

  drawBlockyLimb(ctx, 0, 5 * s, 4.8 * s, 10 * s, swing, pants, shoe, 0.74);

  ctx.fillStyle = shirt;
  ctx.fillRect(-4 * s, -5.5 * s, 8 * s, 11 * s);
  ctx.fillStyle = shirtShade;
  ctx.fillRect(-4 * s, -5.5 * s, 2.5 * s, 11 * s);
  ctx.strokeStyle = '#00000040';
  ctx.lineWidth = 1;
  ctx.strokeRect(-4 * s + 0.5, -5.5 * s + 0.5, 8 * s - 1, 11 * s - 1);

  ctx.fillStyle = skin;
  ctx.fillRect(-6 * s, -17.5 * s, 12 * s, 12 * s);
  ctx.fillStyle = skinShade;
  ctx.fillRect(-6 * s, -17.5 * s, 3 * s, 12 * s);
  ctx.fillStyle = hair;
  ctx.fillRect(-6 * s, -17.5 * s, 12 * s, 3.2 * s);
  ctx.fillRect(-6 * s, -14.3 * s, 3 * s, 4 * s);

  if (eyeBg) {
    ctx.fillStyle = eyeBg;
    ctx.fillRect(0.5 * s, -12.5 * s, 2.2 * s, 2.2 * s);
    ctx.fillRect(3.6 * s, -12.5 * s, 2.2 * s, 2.2 * s);
  }
  ctx.fillStyle = eyeIris;
  ctx.fillRect(1.5 * s, -12.5 * s, 1.6 * s, 2.2 * s);
  ctx.fillRect(4.4 * s, -12.5 * s, 1.6 * s, 2.2 * s);

  ctx.fillStyle = '#00000033';
  ctx.fillRect(1.5 * s, -8.2 * s, 3.5 * s, 1.4 * s);
  ctx.strokeStyle = '#00000044';
  ctx.strokeRect(-6 * s + 0.5, -17.5 * s + 0.5, 12 * s - 1, 12 * s - 1);

  const armRot = zombie
    ? -Math.PI / 2 - 0.06 - Math.sin(walk) * 0.1
    : aimAngle - Math.PI / 2;

  ctx.save();
  ctx.translate(0, -4.5 * s);
  ctx.rotate(armRot);
  if (punch) ctx.translate(0, punch);
  ctx.fillStyle = shirt;
  ctx.fillRect(-2 * s, 0, 4 * s, 4.2 * s);
  ctx.fillStyle = skin;
  ctx.fillRect(-2 * s, 4.2 * s, 4 * s, 5 * s);
  ctx.strokeStyle = '#00000038';
  ctx.strokeRect(-2 * s + 0.5, 0.5, 4 * s - 1, 9.2 * s - 1);

  if (weaponId === 'shotgun') {
    ctx.fillStyle = '#6e4228';
    ctx.fillRect(-2 * s, 7 * s, 4 * s, 4 * s);
    ctx.fillStyle = '#242c30';
    ctx.fillRect(-2.4 * s, 10.5 * s, 4.8 * s, 8.5 * s);
    ctx.fillStyle = '#f59f4b';
    ctx.fillRect(-1.2 * s, 14 * s, 2.4 * s, 4 * s);
  } else if (weaponId === 'rifle') {
    ctx.fillStyle = '#1d242b';
    ctx.fillRect(-1.8 * s, 7 * s, 3.6 * s, 13 * s);
    ctx.fillStyle = '#73e8ff';
    ctx.fillRect(-1 * s, 11 * s, 2 * s, 7 * s);
  } else if (weaponId === 'sidearm') {
    ctx.fillStyle = '#20282b';
    ctx.fillRect(-1.8 * s, 7.5 * s, 3.6 * s, 9.5 * s);
    ctx.fillStyle = '#a8d2d1';
    ctx.fillRect(-1.2 * s, 12 * s, 2.4 * s, 5.5 * s);
  }

  ctx.restore();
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
  drawBlockyHuman(ctx, {
    x: p.x,
    y: p.y,
    s: 1.05,
    facing,
    walk: p.walk || 0,
    moving: p.moving,
    aimAngle: localAim,
    skin: '#e2aa7b',
    skinShade: '#c68b5e',
    hair: '#4a3020',
    shirt: overdriveActive ? '#3cc6df' : '#2ea3b8',
    shirtShade: overdriveActive ? '#248fa3' : '#207b8c',
    pants: '#3b4ea0',
    pantsBack: '#2b3978',
    shoe: '#282c34',
    eyeBg: '#f4f6f8',
    eyeIris: '#2c4a8a',
    glow: overdriveActive ? '#58e8ff' : '#ff9a3d',
    weaponId: game.weaponId,
    punch,
    zombie: false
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
    const slim = s * 0.92;
    drawBlockyHuman(ctx, {
      x: e.x,
      y: e.y,
      s: slim,
      facing,
      walk,
      moving: true,
      aimAngle: 0,
      skin: hit ? '#e8ffbe' : '#88d94b',
      skinShade: hit ? '#c7eb8d' : '#589e2e',
      hair: hit ? '#e8ffbe' : '#2c5e28',
      shirt: hit ? '#e8ffbe' : '#2c5e28',
      shirtShade: hit ? '#c7eb8d' : '#1d401b',
      pants: '#243a24',
      pantsBack: '#182819',
      shoe: '#1a201d',
      eyeBg: null,
      eyeIris: '#c8ff6b',
      glow: '#88d94b',
      weaponId: 'hands',
      punch: 0,
      zombie: true
    });

    // Glowing acid visor & telegraph charge ring
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.scale(facing, 1);
    ctx.shadowColor = '#b4ff5c';
    ctx.shadowBlur = 9;
    ctx.fillStyle = '#c8ff6b';
    ctx.fillRect(0.6 * slim, -13 * slim, 5.4 * slim, 2.4 * slim);

    if (e.telegraph > 0) {
      const charge = 0.6 + 0.4 * Math.sin(game.time * 30);
      ctx.strokeStyle = `rgba(180, 255, 92, ${0.55 + 0.4 * charge})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(4 * slim, -9 * slim, (7 + charge * 4) * slim, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = `rgba(180, 255, 92, ${0.35 + 0.3 * charge})`;
      ctx.beginPath();
      ctx.arc(6 * slim, -6 * slim, 3.2 * slim, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (e.type === 'dasher') {
    const walk = game.time * 13 + (e.phase || 0);
    drawBlockyHuman(ctx, {
      x: e.x,
      y: e.y,
      s,
      facing,
      walk,
      moving: true,
      aimAngle: 0,
      skin: hit ? '#ffc2ce' : '#d9415d',
      skinShade: hit ? '#eb94a6' : '#8c2237',
      hair: hit ? '#ffc2ce' : '#24171d',
      shirt: hit ? '#ffc2ce' : '#24171d',
      shirtShade: hit ? '#eb94a6' : '#160d12',
      pants: '#1c1319',
      pantsBack: '#120b10',
      shoe: '#2e1620',
      eyeBg: null,
      eyeIris: '#ffb84d',
      glow: '#ff476f',
      weaponId: 'hands',
      punch: 0,
      zombie: true
    });

    // Jagged stalker fins & glowing amber eyes
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.scale(facing, 1);
    ctx.fillStyle = hit ? '#ffd6de' : '#d9415d';
    // Swept head crest
    ctx.beginPath();
    ctx.moveTo(-6 * s, -16 * s);
    ctx.lineTo(-10.5 * s, -20 * s);
    ctx.lineTo(-2 * s, -17.5 * s);
    ctx.closePath();
    ctx.fill();
    // Jagged back-shoulder spike
    ctx.beginPath();
    ctx.moveTo(-4 * s, -5 * s);
    ctx.lineTo(-9.5 * s, -9.5 * s);
    ctx.lineTo(-3 * s, -1.5 * s);
    ctx.closePath();
    ctx.fill();

    // Glowing amber eyes
    ctx.shadowColor = '#ffb84d';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ffd05b';
    ctx.fillRect(1.3 * s, -12.7 * s, 2 * s, 2.2 * s);
    ctx.fillRect(4.3 * s, -12.7 * s, 2 * s, 2.2 * s);
    ctx.restore();
  } else {
    const walk = game.time * (e.type === 'brute' ? 6 : 9) + (e.phase || 0);
    drawBlockyHuman(ctx, {
      x: e.x,
      y: e.y,
      s,
      facing,
      walk,
      moving: true,
      aimAngle: 0,
      skin: hit ? '#f3c79a' : e.type === 'brute' ? '#ad594b' : '#769c68',
      skinShade: hit ? '#d9a679' : e.type === 'brute' ? '#874136' : '#5b7c4f',
      hair: hit ? '#f3c79a' : e.type === 'brute' ? '#3b1f1c' : '#354d2e',
      shirt: hit ? '#f3c79a' : e.type === 'brute' ? '#4a2c2a' : '#3b8588',
      shirtShade: hit ? '#d9a679' : e.type === 'brute' ? '#331d1b' : '#296163',
      pants: e.type === 'brute' ? '#2b2429' : '#3e3a6e',
      pantsBack: e.type === 'brute' ? '#1e191d' : '#2d2a52',
      shoe: '#1f2329',
      eyeBg: null,
      eyeIris: e.type === 'brute' ? '#ffd081' : '#1b2419',
      glow: e.type === 'brute' ? '#f65e4a' : '#8bc66d',
      weaponId: 'hands',
      punch: 0,
      zombie: true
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

  // Base juggernaut frame
  drawBlockyHuman(ctx, {
    x: e.x,
    y: e.y,
    s,
    facing,
    walk,
    moving: true,
    aimAngle: 0,
    skin: hit ? '#ffd4dc' : '#3a4550',
    skinShade: hit ? '#e8aab8' : '#242c34',
    hair: hit ? '#ffffff' : '#1b2229',
    shirt: hit ? '#ffd4dc' : '#2c353f',
    shirtShade: hit ? '#e8aab8' : '#1c232b',
    pants: '#222830',
    pantsBack: '#171c22',
    shoe: '#14181d',
    eyeBg: null,
    eyeIris: '#ff476f',
    glow: e.enraged ? '#ff476f' : '#ff6038',
    weaponId: 'hands',
    punch: 0,
    zombie: true
  });

  // Mech armor overlays: heavy shoulder plates, crimson visor, glowing chest core
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.scale(facing, 1);

  // Heavy shoulder plates
  ctx.fillStyle = hit ? '#ffffff' : '#37424d';
  ctx.fillRect(-7.2 * s, -7.2 * s, 4.6 * s, 6.2 * s);
  ctx.fillRect(2.6 * s, -7.2 * s, 4.6 * s, 6.2 * s);
  ctx.fillStyle = e.enraged ? '#ff476f' : '#ff6038';
  ctx.fillRect(-7.2 * s, -7.2 * s, 4.6 * s, 1.5 * s);
  ctx.fillRect(2.6 * s, -7.2 * s, 4.6 * s, 1.5 * s);
  ctx.strokeStyle = '#00000066';
  ctx.lineWidth = 1;
  ctx.strokeRect(-7.2 * s + 0.5, -7.2 * s + 0.5, 4.6 * s - 1, 6.2 * s - 1);
  ctx.strokeRect(2.6 * s + 0.5, -7.2 * s + 0.5, 4.6 * s - 1, 6.2 * s - 1);

  // Armored crimson visor strip
  ctx.shadowColor = '#ff476f';
  ctx.shadowBlur = 12;
  ctx.fillStyle = e.enraged ? '#ffd05b' : '#ff476f';
  ctx.fillRect(0.2 * s, -13.2 * s, 5.8 * s, 2.5 * s);

  // Glowing crimson reactor core on chest
  ctx.shadowColor = '#ff476f';
  ctx.shadowBlur = e.enraged ? 16 : 10;
  ctx.fillStyle = '#ff476f';
  ctx.beginPath();
  ctx.arc(0.4 * s, -0.5 * s, (2.4 + pulse * 0.45) * s, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffe6ec';
  ctx.beginPath();
  ctx.arc(0.4 * s, -0.5 * s, 1.15 * s, 0, Math.PI * 2);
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
