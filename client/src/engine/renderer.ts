import { ARENA_HEIGHT, ARENA_WIDTH, REVIVE_CONFIG } from '../../../shared/src/constants.js';
import type {
  BarrelState,
  BulletState,
  CoreState,
  EnemyState,
  FloorPattern,
  HazardState,
  ObstacleRect,
  PickupState,
  PlayerState,
  ShockwaveState,
  SimEvent,
  Vec2,
  WorldSnapshot,
} from '../../../shared/src/types.js';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  maxT: number;
  color: string;
  size: number;
}

interface Popup {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  t: number;
  maxT: number;
}

interface Afterimage {
  x: number;
  y: number;
  angle: number;
  color: string;
  t: number;
  maxT: number;
}

export class CyberpunkRenderer {
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private afterimages: Afterimage[] = [];
  private shake = 0;

  private viewW = ARENA_WIDTH;
  private viewH = ARENA_HEIGHT;
  private dpr = 1;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private arenaW = ARENA_WIDTH;
  private arenaH = ARENA_HEIGHT;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.resize();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const d = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = w;
    this.viewH = h;
    this.dpr = d;
    this.canvas.width = Math.round(w * d);
    this.canvas.height = Math.round(h * d);
    this.recomputeTransform();
  }

  private recomputeTransform(): void {
    const sx = this.viewW / this.arenaW;
    const sy = this.viewH / this.arenaH;
    this.scale = Math.min(sx, sy);
    this.offsetX = (this.viewW - this.arenaW * this.scale) * 0.5;
    this.offsetY = (this.viewH - this.arenaH * this.scale) * 0.5;
  }

  screenToArena(clientX: number, clientY: number): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    return {
      x: (lx - this.offsetX) / (this.scale || 1),
      y: (ly - this.offsetY) / (this.scale || 1),
    };
  }

  clearVfx(): void {
    this.particles = [];
    this.popups = [];
    this.afterimages = [];
    this.shake = 0;
  }

  private spawnParticles(x: number, y: number, color: string, count: number, speedMax = 160): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 30 + Math.random() * speedMax;
      const maxT = 0.2 + Math.random() * 0.36;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        t: maxT,
        maxT,
        color,
        size: 2 + Math.random() * 2.8,
      });
    }
    if (this.particles.length > 260) {
      this.particles.splice(0, this.particles.length - 260);
    }
  }

  private addPopup(x: number, y: number, text: string, color = '#ffffff', size = 13): void {
    this.popups.push({
      x,
      y,
      vy: -36,
      text,
      color,
      size,
      t: 0.78,
      maxT: 0.78,
    });
  }

  ingestEvents(events: readonly SimEvent[], snapshot: WorldSnapshot | null): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'shot':
          this.spawnParticles(ev.x, ev.y, ev.color || '#00f5d4', 3, 90);
          break;
        case 'hit':
          this.spawnParticles(ev.x, ev.y, ev.color || '#ff6d38', 5, 130);
          if (ev.text) {
            this.addPopup(ev.x, ev.y - 10, ev.text, ev.color || '#ffd05b', 12);
          }
          break;
        case 'explosion':
          this.shake = Math.max(this.shake, 11);
          this.spawnParticles(ev.x, ev.y, '#ff6038', 18, 220);
          this.spawnParticles(ev.x, ev.y, '#fee440', 12, 175);
          if (ev.text) {
            this.addPopup(ev.x, ev.y - 16, ev.text, '#fee440', 15);
          }
          break;
        case 'overdrive':
          this.shake = Math.max(this.shake, 7);
          this.spawnParticles(ev.x, ev.y, '#00f5d4', 18, 210);
          this.spawnParticles(ev.x, ev.y, '#ff2a85', 10, 160);
          this.addPopup(ev.x, ev.y - 20, ev.text || 'OVERDRIVE!', '#00f5d4', 16);
          break;
        case 'pickup': {
          const col =
            ev.pickupType === 'medkit'
              ? '#00f5a0'
              : ev.pickupType === 'ammo'
                ? '#fee440'
                : '#00f5d4';
          this.spawnParticles(ev.x, ev.y, col, 8, 120);
          if (ev.text) {
            this.addPopup(ev.x, ev.y - 12, ev.text, col, 13);
          }
          break;
        }
        case 'levelup':
          this.spawnParticles(ev.x, ev.y, '#b4ff5c', 16, 170);
          this.spawnParticles(ev.x, ev.y, '#00f5d4', 10, 130);
          this.addPopup(ev.x, ev.y - 22, ev.text || 'LEVEL UP!', '#b4ff5c', 16);
          break;
        case 'boss_spawn':
          this.shake = Math.max(this.shake, 9);
          this.addPopup(ev.x, ev.y - 26, ev.text || 'WARDEN MK-V', '#ff2a85', 18);
          break;
        case 'boss_enrage':
          this.shake = Math.max(this.shake, 10);
          this.spawnParticles(ev.x, ev.y, '#ff2a85', 22, 220);
          this.addPopup(ev.x, ev.y - 26, ev.text || 'ENRAGED!', '#ff2a85', 18);
          break;
        case 'player_down':
          this.shake = Math.max(this.shake, 9);
          this.spawnParticles(ev.x, ev.y, '#ff2a85', 16, 170);
          this.addPopup(ev.x, ev.y - 18, ev.text || 'DOWNED', '#ff2a85', 15);
          break;
        case 'dash': {
          const pl = snapshot?.players.find(p => p.id === ev.playerId);
          const col = pl?.overdrive && pl.overdrive > 0 ? '#00f5d4' : pl?.color || '#00f5d4';
          this.spawnParticles(ev.x, ev.y, col, 7, 110);
          this.afterimages.push({
            x: ev.x,
            y: ev.y,
            angle: pl?.angle ?? 0,
            color: col,
            t: 0.24,
            maxT: 0.24,
          });
          break;
        }
        case 'wave_clear':
          this.addPopup(this.arenaW * 0.5, this.arenaH * 0.42, ev.text || 'SECTOR CLEARED', '#00f5d4', 20);
          break;
        case 'revive':
          this.spawnParticles(ev.x, ev.y, '#00f5d4', 18, 175);
          this.spawnParticles(ev.x, ev.y, '#b4ff5c', 10, 130);
          this.addPopup(ev.x, ev.y - 22, ev.text || 'REVIVED!', '#00f5d4', 16);
          break;
      }
    }
  }

  updateVfx(dt: number): void {
    for (const q of this.particles) {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      const drag = Math.pow(0.05, dt);
      q.vx *= drag;
      q.vy *= drag;
      q.t -= dt;
    }
    this.particles = this.particles.filter(q => q.t > 0);

    for (const p of this.popups) {
      p.y += p.vy * dt;
      p.t -= dt;
    }
    this.popups = this.popups.filter(p => p.t > 0);

    for (const a of this.afterimages) {
      a.t -= dt;
    }
    this.afterimages = this.afterimages.filter(a => a.t > 0);

    this.shake = Math.max(0, this.shake - dt * 22);
  }

  render(
    ctx: CanvasRenderingContext2D,
    snapshot: WorldSnapshot | null,
    localPlayerId: string | null
  ): void {
    if (snapshot && (snapshot.arenaWidth !== this.arenaW || snapshot.arenaHeight !== this.arenaH)) {
      this.arenaW = snapshot.arenaWidth;
      this.arenaH = snapshot.arenaHeight;
      this.recomputeTransform();
    }

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#060911';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    const ox = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    const oy = this.shake ? (Math.random() - 0.5) * this.shake : 0;

    ctx.save();
    ctx.translate(this.offsetX + ox * this.scale, this.offsetY + oy * this.scale);
    ctx.scale(this.scale, this.scale);

    // Clip to logical arena bounds
    ctx.beginPath();
    ctx.rect(0, 0, this.arenaW, this.arenaH);
    ctx.clip();

    const time = snapshot?.time ?? performance.now() / 1000;
    const accent = snapshot?.accent ?? '#00f5d4';
    const floorPattern: FloorPattern = snapshot?.floorPattern ?? 'grid';

    this.drawArena(ctx, this.arenaW, this.arenaH, accent, time, floorPattern);

    if (!snapshot) {
      ctx.restore();
      return;
    }

    if (snapshot.hazards) {
      for (const hz of snapshot.hazards) {
        this.drawHazard(ctx, hz, time);
      }
    }

    for (const obs of snapshot.obstacles) {
      this.drawObstacle(ctx, obs, accent);
    }

    for (const b of snapshot.barrels) {
      this.drawBarrel(ctx, b, time);
    }

    for (const c of snapshot.cores) {
      this.drawEnergyCore(ctx, c, time);
    }

    for (const pk of snapshot.pickups) {
      this.drawPickup(ctx, pk, time);
    }

    for (const a of this.afterimages) {
      this.drawAfterimage(ctx, a);
    }

    for (const b of snapshot.bullets) {
      if (b.fromEnemy) {
        this.drawEnemyBullet(ctx, b);
      } else {
        this.drawPlayerBullet(ctx, b);
      }
    }
    ctx.shadowBlur = 0;

    const nearestPlayer = snapshot.players[0] ?? null;
    for (const e of snapshot.enemies) {
      this.drawEnemy(ctx, e, nearestPlayer, snapshot.obstacles, time);
    }

    const showCallsigns = snapshot.players.length > 1;
    for (const p of snapshot.players) {
      this.drawEdgerunner(ctx, p, p.id === localPlayerId, showCallsigns, time);
    }

    for (const s of snapshot.shockwaves) {
      this.drawShockwave(ctx, s);
    }

    for (const q of this.particles) {
      ctx.globalAlpha = Math.max(0, q.t / q.maxT);
      ctx.fillStyle = q.color;
      ctx.fillRect(q.x - q.size * 0.5, q.y - q.size * 0.5, q.size, q.size);
    }
    ctx.globalAlpha = 1;

    for (const pop of this.popups) {
      this.drawPopup(ctx, pop);
    }

    const localPlayer = snapshot.players.find(p => p.id === localPlayerId) ?? snapshot.players[0];
    if (localPlayer && localPlayer.overdrive > 0) {
      this.drawOverdriveOverlay(ctx, this.arenaW, this.arenaH, localPlayer.overdrive, time);
    }

    ctx.restore();
  }

  private drawArena(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    accent: string,
    time: number,
    floorPattern: FloorPattern
  ): void {
    const bg = ctx.createRadialGradient(W * 0.5, H * 0.5, 40, W * 0.5, H * 0.5, W * 0.65);
    bg.addColorStop(0, '#101829');
    bg.addColorStop(1, '#080c15');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    this.drawFloorPattern(ctx, W, H, accent, floorPattern);

    // Center tactical nightgrid ring
    const cx = W * 0.5;
    const cy = H * 0.5;
    const ringR = Math.min(W, H) * 0.22;
    ctx.save();
    ctx.strokeStyle = hexToRgba(accent, 0.16);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = hexToRgba(accent, 0.09);
    ctx.setLineDash([8, 10]);
    ctx.beginPath();
    ctx.arc(cx, cy, ringR * 0.68, time * 0.15, time * 0.15 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Cardinal ticks
    ctx.strokeStyle = hexToRgba(accent, 0.24);
    ctx.beginPath();
    ctx.moveTo(cx - ringR - 12, cy);
    ctx.lineTo(cx - ringR + 6, cy);
    ctx.moveTo(cx + ringR - 6, cy);
    ctx.lineTo(cx + ringR + 12, cy);
    ctx.moveTo(cx, cy - ringR - 12);
    ctx.lineTo(cx, cy - ringR + 6);
    ctx.moveTo(cx, cy + ringR - 6);
    ctx.lineTo(cx, cy + ringR + 12);
    ctx.stroke();
    ctx.restore();

    // Arena perimeter neon walls
    ctx.strokeStyle = hexToRgba(accent, 0.28);
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 14, W - 28, H - 28);

    ctx.strokeStyle = '#1f2b40';
    ctx.lineWidth = 1;
    ctx.strokeRect(20, 20, W - 40, H - 40);

    // Corner hazard brackets
    const pad = 22;
    const len = 24;
    ctx.save();
    ctx.strokeStyle = hexToRgba(accent, 0.7);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, pad + len);
    ctx.lineTo(pad, pad);
    ctx.lineTo(pad + len, pad);
    ctx.moveTo(W - pad - len, pad);
    ctx.lineTo(W - pad, pad);
    ctx.lineTo(W - pad, pad + len);
    ctx.moveTo(pad, H - pad - len);
    ctx.lineTo(pad, H - pad);
    ctx.lineTo(pad + len, H - pad);
    ctx.moveTo(W - pad - len, H - pad);
    ctx.lineTo(W - pad, H - pad);
    ctx.lineTo(W - pad, H - pad - len);
    ctx.stroke();
    ctx.restore();
  }

  private drawFloorPattern(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    accent: string,
    pattern: FloorPattern
  ): void {
    ctx.save();
    ctx.lineWidth = 1;

    if (pattern === 'plates') {
      const pw = 80;
      const ph = 56;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.fillStyle = hexToRgba(accent, 0.12);
      for (let row = 0; row * ph < H; row++) {
        const offset = (row % 2) * (pw * 0.5);
        for (let x = -pw + offset; x < W; x += pw) {
          const y = row * ph;
          ctx.strokeRect(x + 2, y + 2, pw - 4, ph - 4);
          ctx.fillRect(x + 6, y + 6, 2, 2);
          ctx.fillRect(x + pw - 8, y + ph - 8, 2, 2);
        }
      }
    } else if (pattern === 'circuit') {
      ctx.strokeStyle = hexToRgba(accent, 0.075);
      ctx.fillStyle = hexToRgba(accent, 0.18);
      for (let x = 40; x < W; x += 80) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 40; y < H; y += 80) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      for (let x = 40; x < W; x += 80) {
        for (let y = 40; y < H; y += 80) {
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
          if ((x + y) % 160 === 0) {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + 22, y + 22);
            ctx.lineTo(x + 48, y + 22);
            ctx.stroke();
          }
        }
      }
    } else if (pattern === 'hex') {
      const r = 28;
      const dx = r * 1.5;
      const dy = r * Math.sqrt(3);
      ctx.strokeStyle = hexToRgba(accent, 0.065);
      for (let col = 0; col * dx < W + r; col++) {
        for (let row = 0; row * dy < H + dy; row++) {
          const cx = col * dx;
          const cy = row * dy + (col % 2 ? dy * 0.5 : 0);
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i;
            const px = cx + Math.cos(a) * r;
            const py = cy + Math.sin(a) * r;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
      }
    } else if (pattern === 'hazard') {
      ctx.strokeStyle = hexToRgba(accent, 0.055);
      for (let d = -H; d < W + H; d += 44) {
        ctx.beginPath();
        ctx.moveTo(d, 0);
        ctx.lineTo(d + H, H);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
      for (let x = 0; x <= W; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = 'rgba(0, 245, 212, 0.045)';
      for (let x = 0; x <= W; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y <= H; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawHazard(ctx: CanvasRenderingContext2D, hz: HazardState, time: number): void {
    ctx.save();

    if (hz.type === 'overdrive_pad') {
      const pulse = 0.55 + 0.45 * Math.sin(time * 5);
      const r = hz.r || 36;
      const grad = ctx.createRadialGradient(hz.x, hz.y, 4, hz.x, hz.y, r);
      grad.addColorStop(0, `rgba(0, 245, 212, ${0.22 + 0.1 * pulse})`);
      grad.addColorStop(0.7, `rgba(0, 196, 255, ${0.09 + 0.05 * pulse})`);
      grad.addColorStop(1, 'rgba(0, 245, 212, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(0, 245, 212, ${0.45 + 0.35 * pulse})`;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, r, time * 0.8, time * 0.8 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = `rgba(0, 245, 212, ${0.28 + 0.25 * pulse})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(hz.x, hz.y, r * 0.58, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font = "700 8px 'Orbitron', 'DM Mono', monospace";
      ctx.textAlign = 'center';
      ctx.fillStyle = `rgba(0, 245, 212, ${0.65 + 0.3 * pulse})`;
      ctx.fillText('OVERDRIVE PAD', hz.x, hz.y + r + 11);
      ctx.restore();
      return;
    }

    // laser_gate
    const x2 = hz.x2 ?? hz.x;
    const y2 = hz.y2 ?? hz.y;
    const isWarn = hz.phase === 'warning';
    const isActive = hz.phase === 'active';
    const pulse = 0.55 + 0.45 * Math.sin(time * (isActive ? 26 : 14));

    if (isWarn) {
      ctx.strokeStyle = `rgba(254, 228, 64, ${0.45 + 0.45 * pulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(hz.x, hz.y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (isActive) {
      ctx.shadowColor = '#ff2a85';
      ctx.shadowBlur = 16;
      ctx.strokeStyle = 'rgba(255, 42, 133, 0.9)';
      ctx.lineWidth = 7 + pulse * 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hz.x, hz.y);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(hz.x, hz.y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Emitter pylons at both ends
    const pylonColor = isActive ? '#ff2a85' : isWarn ? '#fee440' : '#4a5d7c';
    for (const [px, py] of [
      [hz.x, hz.y],
      [x2, y2],
    ]) {
      ctx.fillStyle = '#141d2e';
      ctx.strokeStyle = pylonColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pylonColor;
      ctx.beginPath();
      ctx.arc(px, py, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, obs: ObstacleRect, accent: string): void {
    ctx.save();
    // Ground drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(obs.x + 6, obs.y + 8, obs.w, obs.h);

    // Monolith base body
    const grad = ctx.createLinearGradient(obs.x, obs.y, obs.x + obs.w, obs.y + obs.h);
    grad.addColorStop(0, '#1a2438');
    grad.addColorStop(1, '#0d1320');
    ctx.fillStyle = grad;
    ctx.fillRect(obs.x, obs.y, obs.w, obs.h);

    // Beveled inner cap
    const inset = 4;
    if (obs.w > inset * 2 && obs.h > inset * 2) {
      ctx.fillStyle = '#141c2d';
      ctx.fillRect(obs.x + inset, obs.y + inset, obs.w - inset * 2, obs.h - inset * 2);
      ctx.strokeStyle = hexToRgba(accent, 0.25);
      ctx.lineWidth = 1;
      ctx.strokeRect(obs.x + inset + 0.5, obs.y + inset + 0.5, obs.w - inset * 2 - 1, obs.h - inset * 2 - 1);
    }

    // Neon trim edge
    ctx.shadowColor = accent;
    ctx.shadowBlur = 8;
    ctx.strokeStyle = hexToRgba(accent, 0.65);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(obs.x + 0.75, obs.y + 0.75, obs.w - 1.5, obs.h - 1.5);
    ctx.shadowBlur = 0;

    // Accent strip along top edge
    ctx.fillStyle = hexToRgba(accent, 0.45);
    ctx.fillRect(obs.x + 4, obs.y + 1, Math.max(4, obs.w - 8), 2);
    ctx.restore();
  }

  private drawBarrel(ctx: CanvasRenderingContext2D, b: BarrelState, time: number): void {
    const r = b.r || 15;
    const flash = b.hit > 0;
    const damaged = b.detonating || (b.maxHp > 0 && b.hp < b.maxHp);
    const pulse = damaged ? 0.5 + 0.5 * Math.sin(time * (b.detonating ? 34 : 14)) : 0;

    ctx.save();
    ctx.translate(b.x, b.y);

    if (damaged) {
      const ringPhase = (time * (b.detonating ? 4.2 : 1.7)) % 1;
      const ringR = r + 5 + ringPhase * (b.detonating ? 38 : 18);
      ctx.strokeStyle = b.detonating
        ? `rgba(255, 42, 133, ${(1 - ringPhase) * 0.9})`
        : `rgba(254, 228, 64, ${(1 - ringPhase) * 0.6})`;
      ctx.lineWidth = b.detonating ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.85, r * 0.95, r * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cylindrical cyber canister
    const w = r * 1.45;
    const h = r * 1.75;
    ctx.fillStyle = flash ? '#ffffff' : '#212b3d';
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 4);
    ctx.fill();

    // Hazard bands
    ctx.fillStyle = flash ? '#ffffff' : b.detonating && pulse > 0.5 ? '#fee440' : '#ff5a36';
    ctx.fillRect(-w * 0.46, -h * 0.3, w * 0.92, 4);
    ctx.fillRect(-w * 0.46, h * 0.14, w * 0.92, 4);

    // Volatile core
    ctx.shadowColor = b.detonating ? '#fee440' : '#ff5a36';
    ctx.shadowBlur = damaged ? 12 : 7;
    ctx.fillStyle = flash ? '#ffffff' : '#ff6d38';
    ctx.beginPath();
    ctx.arc(0, 0, 3.6 + pulse * 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h * 0.5, w, h, 4);
    ctx.stroke();
    ctx.restore();
  }

  private drawEnergyCore(ctx: CanvasRenderingContext2D, c: CoreState, time: number): void {
    const blink = c.life < 2.5 ? 0.35 + 0.65 * Math.abs(Math.sin(time * 14)) : 1;
    const bob = Math.sin(time * 5 + c.pulse) * 3;
    const sz = c.value >= 25 ? 6.5 : 5;

    ctx.save();
    ctx.globalAlpha = blink;
    ctx.translate(c.x, c.y);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.ellipse(0, 9.5, sz * 1.1, sz * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, bob);
    ctx.fillStyle = 'rgba(0, 245, 212, 0.18)';
    ctx.beginPath();
    ctx.arc(0, 0, sz * 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(Math.PI / 4 + time * 2.4 + c.pulse);
    ctx.shadowColor = '#00f5d4';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#00f5d4';
    ctx.fillRect(-sz, -sz, sz * 2, sz * 2);

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-sz * 0.48, -sz * 0.48, sz * 0.96, sz * 0.96);
    ctx.restore();
  }

  private drawPickup(ctx: CanvasRenderingContext2D, pk: PickupState, time: number): void {
    const blink = pk.life < 2.5 ? 0.35 + 0.65 * Math.abs(Math.sin(time * 14)) : 1;
    const bob = Math.sin(time * 4.2 + pk.pulse) * 2.5;
    const isMed = pk.type === 'medkit';
    const col = isMed ? '#00f5a0' : '#fee440';

    ctx.save();
    ctx.globalAlpha = blink;
    ctx.translate(pk.x, pk.y);

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 9, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, bob);

    // Outer halo
    ctx.fillStyle = hexToRgba(col, 0.16);
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();

    // Case body
    ctx.shadowColor = col;
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#111927';
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-8.5, -7, 17, 14, 3);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Icon inside
    ctx.fillStyle = col;
    if (isMed) {
      ctx.fillRect(-2, -4.5, 4, 9);
      ctx.fillRect(-4.5, -2, 9, 4);
    } else {
      ctx.fillRect(-5, -3.5, 2.4, 7);
      ctx.fillRect(-1.2, -3.5, 2.4, 7);
      ctx.fillRect(2.6, -3.5, 2.4, 7);
    }

    ctx.restore();
  }

  private drawAfterimage(ctx: CanvasRenderingContext2D, a: Afterimage): void {
    const ratio = Math.max(0, Math.min(1, a.t / a.maxT));
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.globalAlpha = ratio * 0.42;
    ctx.shadowColor = a.color;
    ctx.shadowBlur = 12;
    ctx.fillStyle = a.color;
    // Sleek runner silhouette
    ctx.beginPath();
    ctx.arc(0, -10, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-5.5, -4, 11, 13, 4);
    ctx.fill();
    ctx.restore();
  }

  private drawEdgerunner(
    ctx: CanvasRenderingContext2D,
    p: PlayerState,
    isLocal: boolean,
    showCallsign: boolean,
    time: number
  ): void {
    const accent = p.color || '#00f5d4';
    const overdrive = p.overdrive > 0;
    const facing = Math.cos(p.angle) < 0 ? -1 : 1;
    const stride = p.moving ? Math.sin(p.walk) * 6 : 0;

    ctx.save();
    ctx.translate(p.x, p.y);

    if (!p.alive) {
      // Pulsing Co-op Revive Zone & progress arc
      const pulse = 0.55 + 0.45 * Math.sin(time * 6);
      const revR = REVIVE_CONFIG.radius;
      const progress = Math.max(0, Math.min(1, p.reviveProgress || 0));

      ctx.save();
      ctx.fillStyle = progress > 0
        ? `rgba(0, 245, 212, ${0.12 + 0.08 * pulse})`
        : `rgba(255, 42, 133, ${0.06 + 0.05 * pulse})`;
      ctx.beginPath();
      ctx.arc(0, 0, revR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = progress > 0
        ? `rgba(0, 245, 212, ${0.55 + 0.35 * pulse})`
        : `rgba(255, 42, 133, ${0.45 + 0.35 * pulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, revR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Inner downed marker
      ctx.strokeStyle = '#ff2a85';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.stroke();

      // Circular revive progress arc
      if (progress > 0) {
        ctx.shadowColor = '#00f5d4';
        ctx.shadowBlur = 10;
        ctx.strokeStyle = '#00f5d4';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      ctx.font = "700 10px 'Orbitron', 'DM Mono', monospace";
      ctx.textAlign = 'center';
      ctx.fillStyle = progress > 0 ? '#00f5d4' : '#ff2a85';
      ctx.fillText(
        progress > 0
          ? `REVIVING ${p.name} · ${Math.round(progress * 100)}%`
          : `${p.name} · DOWNED — STAND NEAR TO REVIVE`,
        0,
        -revR - 8
      );
      ctx.restore();
      ctx.restore();
      return;
    }

    // Overdrive aura ring under feet
    if (overdrive) {
      const pulse = 0.65 + 0.35 * Math.sin(time * 14);
      const grad = ctx.createRadialGradient(0, 0, 3, 0, 0, 28);
      grad.addColorStop(0, `rgba(0, 245, 212, ${0.26 * pulse})`);
      grad.addColorStop(0.6, `rgba(255, 42, 133, ${0.14 * pulse})`);
      grad.addColorStop(1, 'rgba(0, 245, 212, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowColor = '#00f5d4';
      ctx.shadowBlur = 12;
      ctx.strokeStyle = `rgba(0, 245, 212, ${0.7 + 0.25 * pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 14, 16 + pulse * 3, 6.2 + pulse * 1.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Ground shadow & subtle squad ring
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 15, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = hexToRgba(accent, isLocal ? 0.5 : 0.35);
    ctx.lineWidth = isLocal ? 1.5 : 1;
    ctx.beginPath();
    ctx.ellipse(0, 15, 12.5, 4.8, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Invulnerability blink
    if (p.invuln > 0 && Math.floor(time * 24) % 2 === 0) {
      ctx.globalAlpha = 0.5;
    }

    // Capsule legs
    ctx.lineCap = 'round';
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#182235';
    ctx.beginPath();
    ctx.moveTo(-2.5, 5);
    ctx.lineTo(-3 - stride * 0.55, 13.5);
    ctx.stroke();

    ctx.strokeStyle = '#253552';
    ctx.beginPath();
    ctx.moveTo(2.5, 5);
    ctx.lineTo(3 + stride * 0.55, 13.5);
    ctx.stroke();

    // Athletic cyber-jacket torso (tapered polygon)
    ctx.fillStyle = '#151e30';
    ctx.beginPath();
    ctx.moveTo(-6.5, -5.5);
    ctx.lineTo(6.5, -5.5);
    ctx.lineTo(4.8, 6.5);
    ctx.lineTo(-4.8, 6.5);
    ctx.closePath();
    ctx.fill();

    // Neon jacket collar & spine accent
    ctx.strokeStyle = overdrive ? '#00f5d4' : accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-5.5, -5);
    ctx.lineTo(5.5, -5);
    ctx.stroke();

    ctx.fillStyle = hexToRgba(overdrive ? '#00f5d4' : accent, 0.85);
    ctx.fillRect(-1.2, -4, 2.4, 8.5);

    // Sleek cyber helmet/head (rounded oval, not blocky!)
    ctx.fillStyle = '#1f2b42';
    ctx.beginPath();
    ctx.arc(0, -11.5, 6.4, 0, Math.PI * 2);
    ctx.fill();

    // Glowing curved neon visor
    ctx.save();
    ctx.scale(facing, 1);
    ctx.shadowColor = overdrive ? '#00f5d4' : accent;
    ctx.shadowBlur = 10;
    ctx.fillStyle = overdrive ? '#ffffff' : accent;
    ctx.beginPath();
    ctx.roundRect(0.2, -13.5, 5.8, 3.2, 1.6);
    ctx.fill();
    ctx.restore();

    // Aimed cyber-arm & weapon
    ctx.save();
    ctx.translate(0, -2.5);
    ctx.rotate(p.angle);

    // Forearm capsule
    ctx.strokeStyle = '#283854';
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();

    // Weapon silhouette
    if (p.weaponId === 'hands') {
      // Mantis Fists glowing cyber blades
      ctx.shadowColor = '#00f5d4';
      ctx.shadowBlur = 8;
      ctx.strokeStyle = '#00f5d4';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(9, -3);
      ctx.lineTo(17, -2);
      ctx.moveTo(9, 3);
      ctx.lineTo(17, 2);
      ctx.stroke();
    } else if (p.weaponId === 'sidearm') {
      ctx.fillStyle = '#101722';
      ctx.fillRect(8, -2, 10, 4);
      ctx.fillStyle = '#fee440';
      ctx.fillRect(11, -0.8, 6, 1.6);
    } else if (p.weaponId === 'shotgun') {
      ctx.fillStyle = '#1e2736';
      ctx.fillRect(7, -2.8, 14, 5.6);
      ctx.fillStyle = '#ff6d38';
      ctx.fillRect(12, -1.2, 8, 2.4);
    } else if (p.weaponId === 'rifle') {
      ctx.fillStyle = '#141d2c';
      ctx.fillRect(6, -2.2, 16, 4.4);
      ctx.shadowColor = '#00f5d4';
      ctx.shadowBlur = 6;
      ctx.fillStyle = '#00f5d4';
      ctx.fillRect(11, -0.9, 9.5, 1.8);
    } else if (p.weaponId === 'railgun') {
      ctx.fillStyle = '#19142c';
      ctx.fillRect(5, -2.6, 20, 5.2);
      ctx.shadowColor = '#c98cff';
      ctx.shadowBlur = 9;
      ctx.fillStyle = '#c98cff';
      ctx.fillRect(10, -2.2, 15, 1.3);
      ctx.fillRect(10, 0.9, 15, 1.3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(13, -0.5, 10, 1);
    } else if (p.weaponId === 'launcher') {
      ctx.fillStyle = '#251a18';
      ctx.fillRect(5, -3.8, 16, 7.6);
      ctx.shadowColor = '#ff6d38';
      ctx.shadowBlur = 9;
      ctx.fillStyle = '#ff6d38';
      ctx.fillRect(14, -2.2, 6, 4.4);
      ctx.fillStyle = '#fee440';
      ctx.fillRect(16, -1, 3.5, 2);
    }
    ctx.restore();

    ctx.globalAlpha = 1;

    // Co-op callsign tag & mini HP bar
    if (showCallsign) {
      ctx.font = "700 9px 'DM Mono', monospace";
      ctx.textAlign = 'center';
      ctx.fillStyle = accent;
      ctx.fillText(p.name, 0, -27);

      const bw = 28;
      ctx.fillStyle = 'rgba(8, 12, 20, 0.8)';
      ctx.fillRect(-bw * 0.5, -24, bw, 3);
      ctx.fillStyle = accent;
      ctx.fillRect(-bw * 0.5, -24, bw * Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp))), 3);
    }

    ctx.restore();
  }

  private drawEnemy(
    ctx: CanvasRenderingContext2D,
    e: EnemyState,
    target: PlayerState | null,
    obstacles: readonly ObstacleRect[],
    time: number
  ): void {
    const facing = target && target.x < e.x ? -1 : 1;
    const hit = e.hit > 0;

    // Apex Core sweeping laser telegraph / active beam
    if (e.type === 'apex' && ((e.laserTelegraph ?? 0) > 0 || (e.laserActive ?? 0) > 0)) {
      this.drawApexLaser(ctx, e, obstacles, time);
    }

    // Boss & Dasher telegraph line
    if ((e.type === 'boss' || e.type === 'dasher') && e.telegraph > 0) {
      const pulse = 0.65 + 0.35 * Math.sin(time * 30);
      const len = e.type === 'boss' ? 240 : 185;
      const angle = e.dashAngle ?? 0;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.shadowColor = '#ff2a85';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = `rgba(255, 42, 133, ${0.55 + 0.35 * pulse})`;
      ctx.lineWidth = e.type === 'boss' ? 3.5 : 2.2;
      ctx.setLineDash([10, 7]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(angle) * len, Math.sin(angle) * len);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(e.x, e.y);

    if (e.type === 'apex') {
      this.drawApexCore(ctx, e, hit, time);
    } else if (e.type === 'boss') {
      this.drawBossMech(ctx, e, facing, hit, time);
    } else if (e.type === 'spitter') {
      this.drawSpitterDrone(ctx, e, facing, hit, time);
    } else if (e.type === 'dasher') {
      this.drawDasherAssassin(ctx, e, facing, hit, time);
    } else if (e.type === 'brute') {
      this.drawBruteEnforcer(ctx, e, facing, hit, time);
    } else {
      this.drawInfectedDroid(ctx, e, facing, hit, time);
    }

    // Overhead HP bar for damaged non-boss enemies
    if (e.type !== 'boss' && e.type !== 'apex' && e.hp < e.maxHp) {
      const bw = Math.max(22, e.r * 1.9);
      const by = -e.r - 12;
      ctx.fillStyle = 'rgba(8, 12, 20, 0.85)';
      ctx.fillRect(-bw * 0.5, by, bw, 3);
      ctx.fillStyle =
        e.type === 'spitter'
          ? '#b4ff5c'
          : e.type === 'brute'
            ? '#ff6d38'
            : e.type === 'dasher'
              ? '#fee440'
              : '#ff2a85';
      ctx.fillRect(-bw * 0.5, by, bw * Math.max(0, e.hp / Math.max(1, e.maxHp)), 3);
    }

    ctx.restore();
  }

  private drawInfectedDroid(
    ctx: CanvasRenderingContext2D,
    e: EnemyState,
    facing: number,
    hit: boolean,
    time: number
  ): void {
    const stride = Math.sin(time * 9 + e.phase) * 4.5;
    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, e.r + 1, e.r * 0.78, e.r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mechanical legs
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = hit ? '#ffffff' : '#313d52';
    ctx.beginPath();
    ctx.moveTo(-2.5, 4);
    ctx.lineTo(-3 - stride * 0.5, 11.5);
    ctx.moveTo(2.5, 4);
    ctx.lineTo(3 + stride * 0.5, 11.5);
    ctx.stroke();

    // Sleek cyber chassis
    ctx.fillStyle = hit ? '#ffd6e5' : '#252f42';
    ctx.beginPath();
    ctx.roundRect(-6.5, -6, 13, 12, 4);
    ctx.fill();

    // Head dome & crimson optical eye
    ctx.fillStyle = hit ? '#ffffff' : '#1b2232';
    ctx.beginPath();
    ctx.arc(0, -9.5, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.scale(facing, 1);
    ctx.shadowColor = '#ff2a85';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ff2a85';
    ctx.beginPath();
    ctx.arc(2.5, -9.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBruteEnforcer(
    ctx: CanvasRenderingContext2D,
    e: EnemyState,
    facing: number,
    hit: boolean,
    time: number
  ): void {
    const stride = Math.sin(time * 6 + e.phase) * 4;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, e.r, e.r * 0.85, e.r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();

    // Heavy legs
    ctx.lineCap = 'round';
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = hit ? '#ffffff' : '#2c2530';
    ctx.beginPath();
    ctx.moveTo(-5, 6);
    ctx.lineTo(-5.5 - stride * 0.4, 15.5);
    ctx.moveTo(5, 6);
    ctx.lineTo(5.5 + stride * 0.4, 15.5);
    ctx.stroke();

    // Armored torso + shoulder pauldrons
    ctx.fillStyle = hit ? '#ffe0d4' : '#332836';
    ctx.beginPath();
    ctx.roundRect(-12, -10, 24, 18, 5);
    ctx.fill();

    ctx.fillStyle = hit ? '#ffffff' : '#4a3542';
    ctx.fillRect(-14, -10, 6, 9);
    ctx.fillRect(8, -10, 6, 9);

    // Glowing amber reactor core
    ctx.shadowColor = '#ff6d38';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#ff6d38';
    ctx.beginPath();
    ctx.arc(0, -1, 4, 0, Math.PI * 2);
    ctx.fill();

    // Visor slit
    ctx.save();
    ctx.scale(facing, 1);
    ctx.fillStyle = '#fee440';
    ctx.fillRect(0, -14, 6.5, 2.8);
    ctx.restore();
  }

  private drawSpitterDrone(
    ctx: CanvasRenderingContext2D,
    e: EnemyState,
    facing: number,
    hit: boolean,
    time: number
  ): void {
    const hover = Math.sin(time * 6 + e.phase) * 2.5;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.ellipse(0, e.r + 2, e.r * 0.72, e.r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(0, hover);

    // Sleek triangular hovering drone shell
    ctx.fillStyle = hit ? '#e8ffbe' : '#1b2d24';
    ctx.strokeStyle = '#b4ff5c';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(11, 2);
    ctx.lineTo(0, 10);
    ctx.lineTo(-11, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Acid optic core
    ctx.save();
    ctx.scale(facing, 1);
    ctx.shadowColor = '#b4ff5c';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#b4ff5c';
    ctx.beginPath();
    ctx.arc(3, -2, 3.4, 0, Math.PI * 2);
    ctx.fill();

    if (e.telegraph > 0) {
      const charge = 0.6 + 0.4 * Math.sin(time * 28);
      ctx.strokeStyle = `rgba(180, 255, 92, ${0.65 + 0.35 * charge})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(4, -2, 8 + charge * 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }

  private drawDasherAssassin(
    ctx: CanvasRenderingContext2D,
    e: EnemyState,
    facing: number,
    hit: boolean,
    time: number
  ): void {
    const stride = Math.sin(time * 14 + e.phase) * 5.5;
    const dashing = (e.dashTime ?? 0) > 0;

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
    ctx.beginPath();
    ctx.ellipse(0, e.r + 1, e.r * 0.8, e.r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Agile blade-runner legs
    ctx.lineCap = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = hit ? '#ffffff' : '#2a1622';
    ctx.beginPath();
    ctx.moveTo(-2, 4);
    ctx.lineTo(-4 - stride * 0.6, 12);
    ctx.moveTo(2, 4);
    ctx.lineTo(4 + stride * 0.6, 12);
    ctx.stroke();

    ctx.save();
    ctx.scale(facing, 1);

    // Swept obsidian-crimson chassis
    ctx.fillStyle = hit ? '#ffd4e0' : '#24141d';
    ctx.strokeStyle = '#ff2a85';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-8, -8);
    ctx.lineTo(7, -6);
    ctx.lineTo(5, 6);
    ctx.lineTo(-6, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Dual swept neon energy blades
    ctx.shadowColor = '#ff2a85';
    ctx.shadowBlur = dashing ? 14 : 8;
    ctx.strokeStyle = dashing ? '#fee440' : '#ff2a85';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(4, -2);
    ctx.lineTo(14, -7);
    ctx.moveTo(4, 2);
    ctx.lineTo(13, 6);
    ctx.stroke();

    // Angular assassin head & amber optical visor
    ctx.shadowBlur = 0;
    ctx.fillStyle = hit ? '#ffffff' : '#190e15';
    ctx.beginPath();
    ctx.moveTo(-6, -13);
    ctx.lineTo(6, -12);
    ctx.lineTo(3, -6);
    ctx.lineTo(-5, -7);
    ctx.closePath();
    ctx.fill();

    ctx.shadowColor = '#fee440';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#fee440';
    ctx.fillRect(0.5, -11.5, 4.8, 2.2);

    ctx.restore();
  }

  private drawBossMech(
    ctx: CanvasRenderingContext2D,
    e: EnemyState,
    facing: number,
    hit: boolean,
    time: number
  ): void {
    const pulse = 0.6 + 0.4 * Math.sin(time * (e.enraged ? 16 : 6));
    const r = e.r || 28;

    // Enraged aura
    if (e.enraged) {
      const grad = ctx.createRadialGradient(0, 0, 8, 0, 0, r * 2);
      grad.addColorStop(0, `rgba(255, 42, 133, ${0.3 * pulse})`);
      grad.addColorStop(0.6, `rgba(255, 109, 56, ${0.15 * pulse})`);
      grad.addColorStop(1, 'rgba(255, 42, 133, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowColor = '#ff2a85';
      ctx.shadowBlur = 14;
      ctx.strokeStyle = `rgba(255, 42, 133, ${0.55 + 0.35 * pulse})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.78, r * 1.15 + pulse * 4, r * 0.42 + pulse * 1.4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.85, r * 0.95, r * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mech legs
    const stride = Math.sin(time * 5 + e.phase) * 5;
    ctx.lineCap = 'round';
    ctx.lineWidth = 8;
    ctx.strokeStyle = hit ? '#ffffff' : '#1b2230';
    ctx.beginPath();
    ctx.moveTo(-10, 10);
    ctx.lineTo(-11 - stride * 0.4, 24);
    ctx.moveTo(10, 10);
    ctx.lineTo(11 + stride * 0.4, 24);
    ctx.stroke();

    // Heavy mech hull
    ctx.fillStyle = hit ? '#ffd4e3' : '#252f42';
    ctx.strokeStyle = e.enraged ? '#ff2a85' : '#ff6d38';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-20, -18, 40, 32, 7);
    ctx.fill();
    ctx.stroke();

    // Twin shoulder cannons
    ctx.fillStyle = hit ? '#ffffff' : '#182030';
    ctx.fillRect(-26, -16, 8, 16);
    ctx.fillRect(18, -16, 8, 16);
    ctx.fillStyle = e.enraged ? '#ff2a85' : '#fee440';
    ctx.fillRect(-26, -16, 8, 3);
    ctx.fillRect(18, -16, 8, 3);

    // Glowing reactor core
    ctx.shadowColor = '#ff2a85';
    ctx.shadowBlur = e.enraged ? 18 : 11;
    ctx.fillStyle = '#ff2a85';
    ctx.beginPath();
    ctx.arc(0, 0, 7 + pulse * 1.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Armored head & crimson visor
    ctx.save();
    ctx.scale(facing, 1);
    ctx.fillStyle = hit ? '#ffffff' : '#141b28';
    ctx.beginPath();
    ctx.roundRect(-10, -28, 20, 12, 4);
    ctx.fill();
    ctx.shadowColor = '#ff2a85';
    ctx.shadowBlur = 10;
    ctx.fillStyle = e.enraged ? '#fee440' : '#ff2a85';
    ctx.fillRect(-1, -24, 9, 3.5);
    ctx.restore();
  }

  private drawApexLaser(
    ctx: CanvasRenderingContext2D,
    e: EnemyState,
    obstacles: readonly ObstacleRect[],
    time: number
  ): void {
    const angle = e.laserAngle ?? 0;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const maxLen = Math.hypot(this.arenaW, this.arenaH);
    let endX = e.x + dx * maxLen;
    let endY = e.y + dy * maxLen;

    // Step-march ray against arena pillars so the beam visually terminates on cover
    const step = 12;
    for (let dist = e.r; dist < maxLen; dist += step) {
      const px = e.x + dx * dist;
      const py = e.y + dy * dist;
      if (px < 0 || px > this.arenaW || py < 0 || py > this.arenaH) {
        endX = px;
        endY = py;
        break;
      }
      let blocked = false;
      for (const obs of obstacles) {
        if (px >= obs.x && px <= obs.x + obs.w && py >= obs.y && py <= obs.y + obs.h) {
          endX = px;
          endY = py;
          blocked = true;
          break;
        }
      }
      if (blocked) break;
    }

    const active = (e.laserActive ?? 0) > 0;
    const pulse = 0.6 + 0.4 * Math.sin(time * (active ? 32 : 20));

    ctx.save();
    if (active) {
      ctx.shadowColor = '#ff2a85';
      ctx.shadowBlur = 22;
      ctx.strokeStyle = `rgba(255, 42, 133, ${0.85 + 0.15 * pulse})`;
      ctx.lineWidth = 14 + pulse * 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      ctx.shadowColor = '#00f5d4';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(endX, endY);
      ctx.stroke();
    } else {
      ctx.shadowColor = '#fee440';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = `rgba(254, 228, 64, ${0.45 + 0.45 * pulse})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  private drawApexCore(
    ctx: CanvasRenderingContext2D,
    e: EnemyState,
    hit: boolean,
    time: number
  ): void {
    const r = e.r || 32;
    const pulse = 0.6 + 0.4 * Math.sin(time * (e.enraged ? 16 : 7));
    const hover = Math.sin(time * 3.5 + e.phase) * 3.5;

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.92, r * 1.05, r * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(0, hover);

    // Overclocked aura
    if (e.enraged) {
      const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, r * 2.1);
      grad.addColorStop(0, `rgba(0, 245, 212, ${0.26 * pulse})`);
      grad.addColorStop(0.55, `rgba(255, 42, 133, ${0.18 * pulse})`);
      grad.addColorStop(1, 'rgba(255, 42, 133, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rotating outer segmented shield ring
    ctx.save();
    ctx.rotate(time * (e.enraged ? 2.2 : 1.1));
    ctx.shadowColor = '#00f5d4';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = e.enraged ? '#ff2a85' : '#00f5d4';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const start = i * (Math.PI / 2) + 0.18;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.06, start, start + Math.PI / 2 - 0.36);
      ctx.stroke();
    }
    ctx.restore();

    // Twin plasma cannons flanking the core
    ctx.fillStyle = hit ? '#ffffff' : '#1b2438';
    ctx.strokeStyle = '#00f5d4';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-r * 0.95, -10, 12, 20, 3);
    ctx.roundRect(r * 0.95 - 12, -10, 12, 20, 3);
    ctx.fill();
    ctx.stroke();

    // Octagonal armored chassis
    ctx.fillStyle = hit ? '#ffd8eb' : '#171f33';
    ctx.strokeStyle = e.enraged ? '#ff2a85' : '#00f5d4';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      const px = Math.cos(a) * (r * 0.78);
      const py = Math.sin(a) * (r * 0.78);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing central APEX reactor
    ctx.shadowColor = e.enraged ? '#ff2a85' : '#00f5d4';
    ctx.shadowBlur = 18;
    ctx.fillStyle = e.enraged ? '#ff2a85' : '#00f5d4';
    ctx.beginPath();
    ctx.arc(0, 0, 10 + pulse * 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 4.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawPlayerBullet(ctx: CanvasRenderingContext2D, b: BulletState): void {
    const col = b.color || '#00f5d4';
    const speed = Math.hypot(b.vx, b.vy) || 1;
    const dx = b.vx / speed;
    const dy = b.vy / speed;

    if (b.weaponId === 'railgun') {
      const beamLen = b.overdrive ? 40 : 32;
      ctx.save();
      ctx.shadowColor = '#c98cff';
      ctx.shadowBlur = b.overdrive ? 18 : 13;
      ctx.strokeStyle = hexToRgba('#c98cff', 0.85);
      ctx.lineWidth = b.overdrive ? 5.5 : 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x - dx * beamLen, b.y - dy * beamLen);
      ctx.lineTo(b.x + dx * 4, b.y + dy * 4);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(b.x - dx * (beamLen * 0.82), b.y - dy * (beamLen * 0.82));
      ctx.lineTo(b.x + dx * 3, b.y + dy * 3);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (b.weaponId === 'launcher') {
      const r = b.overdrive ? 6.8 : 5.4;
      ctx.save();
      ctx.shadowColor = '#ff6d38';
      ctx.shadowBlur = b.overdrive ? 18 : 14;
      ctx.fillStyle = hexToRgba('#ff6d38', 0.42);
      ctx.beginPath();
      ctx.arc(b.x, b.y, r * 1.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ff6d38';
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fee440';
      ctx.beginPath();
      ctx.arc(b.x, b.y, r * 0.62, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x, b.y, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const trailLen = b.overdrive ? 14 : 9;
    const tx = b.x - dx * trailLen;
    const ty = b.y - dy * trailLen;

    ctx.save();
    ctx.strokeStyle = hexToRgba(col, b.overdrive ? 0.65 : 0.45);
    ctx.lineWidth = b.overdrive ? 3.5 : 2.2;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.shadowColor = col;
    ctx.shadowBlur = b.overdrive ? 14 : 9;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.overdrive ? 3.8 : 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.overdrive ? 1.9 : 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawEnemyBullet(ctx: CanvasRenderingContext2D, b: BulletState): void {
    const r = b.r || 5;
    const col = b.color || '#b4ff5c';

    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 12;
    ctx.fillStyle = hexToRgba(col, 0.35);
    ctx.beginPath();
    ctx.arc(b.x, b.y, r * 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawShockwave(ctx: CanvasRenderingContext2D, s: ShockwaveState): void {
    const ratio = Math.max(0, Math.min(1, s.t / Math.max(0.01, s.maxT)));
    const radius = Math.max(2, s.r);
    const col = s.color || '#ff6d38';

    ctx.save();
    const grad = ctx.createRadialGradient(s.x, s.y, radius * 0.15, s.x, s.y, radius);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.7, hexToRgba(col, ratio * 0.14));
    grad.addColorStop(1, hexToRgba(col, ratio * 0.32));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(s.x, s.y, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = col;
    ctx.shadowBlur = 14 * ratio;
    ctx.strokeStyle = hexToRgba(col, ratio * 0.9);
    ctx.lineWidth = 2 + 4 * ratio;
    ctx.beginPath();
    ctx.arc(s.x, s.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawPopup(ctx: CanvasRenderingContext2D, p: Popup): void {
    const ratio = Math.max(0, Math.min(1, p.t / p.maxT));
    ctx.save();
    ctx.globalAlpha = ratio;
    ctx.font = `800 ${p.size}px 'Orbitron', 'Barlow Condensed', monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(6, 9, 17, 0.88)';
    ctx.strokeText(p.text, p.x, p.y);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
    ctx.restore();
  }

  private drawOverdriveOverlay(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    remaining: number,
    time: number
  ): void {
    const pulse = 0.55 + 0.45 * Math.sin(time * 10);
    const fade = Math.min(1, remaining / 0.8);
    const alpha = (0.09 + 0.08 * pulse) * fade;
    const edge = 40;

    ctx.save();
    const topGrad = ctx.createLinearGradient(0, 0, 0, edge);
    topGrad.addColorStop(0, `rgba(0, 245, 212, ${alpha})`);
    topGrad.addColorStop(1, 'rgba(0, 245, 212, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, edge);

    const botGrad = ctx.createLinearGradient(0, H, 0, H - edge);
    botGrad.addColorStop(0, `rgba(255, 42, 133, ${alpha})`);
    botGrad.addColorStop(1, 'rgba(255, 42, 133, 0)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H - edge, W, edge);

    ctx.shadowColor = '#00f5d4';
    ctx.shadowBlur = 12 * pulse * fade;
    ctx.strokeStyle = `rgba(0, 245, 212, ${(0.3 + 0.38 * pulse) * fade})`;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(14, 14, W - 28, H - 28);
    ctx.restore();
  }
}

function hexToRgba(hex: string, alpha: number): string {
  if (!hex || hex[0] !== '#') return `rgba(0, 245, 212, ${alpha})`;
  let h = hex.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
