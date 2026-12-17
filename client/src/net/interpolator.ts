import type {
  BulletState,
  CoreState,
  EnemyState,
  PlayerState,
  ShockwaveState,
  WorldSnapshot,
} from '../../../shared/src/types.js';

interface TimedSnapshot {
  snapshot: WorldSnapshot;
  receivedAt: number;
}

const MAX_BUFFER_SIZE = 12;
const INTERP_DELAY_MS = 65;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class SnapshotInterpolator {
  private buffer: TimedSnapshot[] = [];

  reset(): void {
    this.buffer = [];
  }

  push(snapshot: WorldSnapshot, receivedAt = performance.now()): void {
    this.buffer.push({ snapshot, receivedAt });
    if (this.buffer.length > MAX_BUFFER_SIZE) {
      this.buffer.shift();
    }
  }

  getLatest(): WorldSnapshot | null {
    return this.buffer.length > 0 ? this.buffer[this.buffer.length - 1].snapshot : null;
  }

  sample(now = performance.now()): WorldSnapshot | null {
    if (this.buffer.length === 0) return null;
    if (this.buffer.length === 1) return this.buffer[0].snapshot;

    const renderTime = now - INTERP_DELAY_MS;

    // Find bracketing snapshots [older, newer]
    let older = this.buffer[0];
    let newer = this.buffer[this.buffer.length - 1];

    if (renderTime <= older.receivedAt) {
      return older.snapshot;
    }
    if (renderTime >= newer.receivedAt) {
      return newer.snapshot;
    }

    for (let i = 0; i < this.buffer.length - 1; i++) {
      const a = this.buffer[i];
      const b = this.buffer[i + 1];
      if (renderTime >= a.receivedAt && renderTime <= b.receivedAt) {
        older = a;
        newer = b;
        break;
      }
    }

    const span = Math.max(1, newer.receivedAt - older.receivedAt);
    const t = Math.max(0, Math.min(1, (renderTime - older.receivedAt) / span));

    const prevPlayers = new Map<string, PlayerState>();
    for (const p of older.snapshot.players) prevPlayers.set(p.id, p);

    const prevEnemies = new Map<number, EnemyState>();
    for (const e of older.snapshot.enemies) prevEnemies.set(e.id, e);

    const prevBullets = new Map<number, BulletState>();
    for (const b of older.snapshot.bullets) prevBullets.set(b.id, b);

    const prevCores = new Map<number, CoreState>();
    for (const c of older.snapshot.cores) prevCores.set(c.id, c);

    const prevWaves = new Map<number, ShockwaveState>();
    for (const s of older.snapshot.shockwaves) prevWaves.set(s.id, s);

    const players: PlayerState[] = newer.snapshot.players.map(p => {
      const prev = prevPlayers.get(p.id);
      if (!prev) return p;
      return {
        ...p,
        x: lerp(prev.x, p.x, t),
        y: lerp(prev.y, p.y, t),
        angle: lerpAngle(prev.angle, p.angle, t),
        walk: lerp(prev.walk, p.walk, t),
      };
    });

    const enemies: EnemyState[] = newer.snapshot.enemies.map(e => {
      const prev = prevEnemies.get(e.id);
      if (!prev) return e;
      return {
        ...e,
        x: lerp(prev.x, e.x, t),
        y: lerp(prev.y, e.y, t),
      };
    });

    const bullets: BulletState[] = newer.snapshot.bullets.map(b => {
      const prev = prevBullets.get(b.id);
      if (!prev) return b;
      return {
        ...b,
        x: lerp(prev.x, b.x, t),
        y: lerp(prev.y, b.y, t),
      };
    });

    const cores: CoreState[] = newer.snapshot.cores.map(c => {
      const prev = prevCores.get(c.id);
      if (!prev) return c;
      return {
        ...c,
        x: lerp(prev.x, c.x, t),
        y: lerp(prev.y, c.y, t),
      };
    });

    const shockwaves: ShockwaveState[] = newer.snapshot.shockwaves.map(s => {
      const prev = prevWaves.get(s.id);
      if (!prev) return s;
      return {
        ...s,
        r: lerp(prev.r, s.r, t),
        t: lerp(prev.t, s.t, t),
      };
    });

    return {
      ...newer.snapshot,
      time: lerp(older.snapshot.time, newer.snapshot.time, t),
      players,
      enemies,
      bullets,
      cores,
      shockwaves,
    };
  }
}
