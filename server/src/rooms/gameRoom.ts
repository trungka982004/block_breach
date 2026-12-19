import { GameSimulation } from '../../../shared/src/simulation.js';
import { PROTOCOL_VERSION, type ServerMessage } from '../../../shared/src/protocol.js';
import type {
  GameMode,
  InputCommand,
  MetaTalents,
  PublicRoomInfo,
  RigId,
  RoomPhase,
  RoomVisibility,
  SimEvent,
  WeaponId,
  WeaponUpgradeStat,
} from '../../../shared/src/types.js';
import type { Logger } from '../logger.js';
import type { LeaderboardRepository } from '../storage/leaderboardRepo.js';

export interface RoomClient {
  id: string;
  name: string;
  rigId?: RigId;
  meta?: MetaTalents;
  send(msg: ServerMessage): void;
}

export interface GameRoomOptions {
  code: string;
  mode: GameMode;
  visibility: RoomVisibility;
  hostId: string;
  maxPlayers: number;
  tickRate: number;
  snapshotRate: number;
  leaderboardRepo: LeaderboardRepository;
  logger?: Logger;
  seed?: number;
}

export class GameRoom {
  public readonly code: string;
  public readonly mode: GameMode;
  public readonly visibility: RoomVisibility;
  public readonly maxPlayers: number;
  public readonly createdAtMs: number;
  public hostId: string;
  public lastActivityMs: number;
  public emptySinceMs: number | null = null;

  private readonly sim: GameSimulation;
  private readonly leaderboardRepo: LeaderboardRepository;
  private readonly log?: Logger;
  private readonly clients = new Map<string, RoomClient>();
  private readonly fixedDt: number;
  private readonly ticksPerSnapshot: number;

  private intervalHandle: NodeJS.Timeout | null = null;
  private lastTickWallMs = 0;
  private accumulator = 0;
  private ticksSinceSnapshot = 0;
  private pendingEvents: SimEvent[] = [];
  private runRecorded = false;
  private closed = false;

  constructor(options: GameRoomOptions) {
    this.code = options.code;
    this.mode = options.mode;
    this.visibility = options.visibility;
    this.hostId = options.hostId;
    this.maxPlayers = options.visibility === 'solo' ? 1 : Math.max(1, options.maxPlayers);
    this.leaderboardRepo = options.leaderboardRepo;
    this.log = options.logger;

    const tickRate = Math.max(10, options.tickRate);
    const snapshotRate = Math.max(1, Math.min(tickRate, options.snapshotRate));
    this.fixedDt = 1 / tickRate;
    this.ticksPerSnapshot = Math.max(1, Math.round(tickRate / snapshotRate));

    this.createdAtMs = Date.now();
    this.lastActivityMs = this.createdAtMs;
    this.sim = new GameSimulation({ mode: options.mode, seed: options.seed });
  }

  public get playerCount(): number {
    return this.clients.size;
  }

  public get phase(): RoomPhase {
    return this.sim.phase;
  }

  public getSimulation(): GameSimulation {
    return this.sim;
  }

  public isClosed(): boolean {
    return this.closed;
  }

  public hasPlayer(playerId: string): boolean {
    return this.clients.has(playerId);
  }

  public getPublicInfo(): PublicRoomInfo | null {
    if (
      this.closed ||
      this.visibility !== 'coop' ||
      this.clients.size === 0 ||
      this.clients.size >= this.maxPlayers ||
      this.sim.phase === 'over' ||
      this.sim.phase === 'victory'
    ) {
      return null;
    }

    const hostClient = this.clients.get(this.hostId) ?? this.clients.values().next().value;
    return {
      code: this.code,
      hostName: hostClient?.name || 'RUNNER',
      mode: this.mode,
      wave: Math.max(1, this.sim.wave),
      players: this.clients.size,
      maxPlayers: this.maxPlayers,
      phase: this.sim.phase,
    };
  }

  public addPlayer(
    client: RoomClient,
    rigId?: RigId,
    meta?: MetaTalents,
  ): { ok: true } | { ok: false; code: string; message: string } {
    if (this.closed) {
      return { ok: false, code: 'ROOM_CLOSED', message: 'Room is closed' };
    }
    if (!this.clients.has(client.id) && this.clients.size >= this.maxPlayers) {
      return { ok: false, code: 'ROOM_FULL', message: 'Room is full' };
    }

    const resolvedRig: RigId = rigId ?? client.rigId ?? 'edgerunner';
    const resolvedMeta = meta ?? client.meta;
    const player = this.sim.addPlayer(client.id, client.name, resolvedRig, resolvedMeta);
    if (!player) {
      return { ok: false, code: 'ROOM_FULL', message: 'Room is full' };
    }

    this.clients.set(client.id, client);
    this.emptySinceMs = null;
    this.lastActivityMs = Date.now();

    if (!this.clients.has(this.hostId)) {
      this.hostId = client.id;
    }

    if (this.sim.phase === 'lobby') {
      const startEvents = this.sim.start(this.mode);
      if (startEvents.length > 0) {
        this.pendingEvents.push(...startEvents);
      }
      this.runRecorded = false;
    }

    const snapshot = this.sim.getSnapshot();
    client.send({
      v: PROTOCOL_VERSION,
      type: 'room_joined',
      code: this.code,
      playerId: client.id,
      mode: this.mode,
      visibility: this.visibility,
      hostId: this.hostId,
      snapshot,
    });

    this.startLoop();
    this.broadcastSnapshot();
    return { ok: true };
  }

  public removePlayer(playerId: string): boolean {
    if (!this.clients.has(playerId)) return false;

    const prevPhase = this.sim.phase;
    this.clients.delete(playerId);
    this.sim.removePlayer(playerId);
    this.lastActivityMs = Date.now();

    if (this.hostId === playerId) {
      const nextHost = this.clients.keys().next().value;
      if (typeof nextHost === 'string') {
        this.hostId = nextHost;
      }
    }

    if (this.clients.size === 0) {
      this.emptySinceMs = Date.now();
      this.stopLoop();
      return true;
    }

    this.checkRunEnded(prevPhase);
    this.broadcastSnapshot();
    return true;
  }

  public handleInput(playerId: string, cmd: InputCommand): void {
    if (this.closed || !this.clients.has(playerId)) return;
    this.lastActivityMs = Date.now();
    this.sim.applyInput(playerId, cmd);
  }

  public handleShopBuy(playerId: string, itemId: string): boolean {
    if (this.closed || !this.clients.has(playerId)) return false;
    this.lastActivityMs = Date.now();
    const ok = this.sim.buyShopItem(playerId, itemId);
    if (ok) {
      this.broadcastSnapshot();
    }
    return ok;
  }

  public handleUpgradeWeapon(
    playerId: string,
    weaponId: WeaponId,
    stat: WeaponUpgradeStat,
  ): boolean {
    if (this.closed || !this.clients.has(playerId)) return false;
    this.lastActivityMs = Date.now();
    const ok = this.sim.upgradeWeapon(playerId, weaponId, stat);
    if (ok) {
      this.broadcastSnapshot();
    }
    return ok;
  }

  public handleNextWave(playerId: string): void {
    if (this.closed || !this.clients.has(playerId)) return;
    if (this.sim.phase !== 'shop') return;
    this.lastActivityMs = Date.now();

    const player = this.sim.players.get(playerId);
    const isHost = playerId === this.hostId;
    const hostForce = isHost && Boolean(player?.ready);

    // Check if marking this player ready makes all alive players ready
    let allAliveReady = true;
    for (const p of this.sim.players.values()) {
      if (p.alive && p.id !== playerId && !p.ready) {
        allAliveReady = false;
        break;
      }
    }

    const force = this.visibility === 'solo' || hostForce || allAliveReady;
    const events = this.sim.nextWave(playerId, force);
    if (events.length > 0) {
      this.pendingEvents.push(...events);
    }
    this.broadcastSnapshot();
  }

  public handleTogglePause(playerId: string): void {
    if (this.closed || !this.clients.has(playerId)) return;
    if (this.visibility !== 'solo') return;
    this.lastActivityMs = Date.now();
    this.sim.togglePause();
    this.broadcastSnapshot();
  }

  public handleRestart(playerId: string): void {
    if (this.closed || !this.clients.has(playerId)) return;
    const canRestart =
      this.visibility === 'solo' ||
      playerId === this.hostId ||
      this.sim.phase === 'over' ||
      this.sim.phase === 'victory';
    if (!canRestart) return;

    this.lastActivityMs = Date.now();
    this.runRecorded = false;
    this.pendingEvents = [];
    const events = this.sim.restart(this.mode);
    if (events.length > 0) {
      this.pendingEvents.push(...events);
    }
    this.startLoop();
    this.broadcastSnapshot();
  }

  public destroy(): void {
    if (this.closed) return;
    this.closed = true;
    this.stopLoop();
    this.clients.clear();
    this.pendingEvents = [];
  }

  private startLoop(): void {
    if (this.intervalHandle || this.closed) return;
    this.lastTickWallMs = Date.now();
    this.accumulator = 0;

    const intervalMs = Math.max(4, Math.floor(this.fixedDt * 1000));
    this.intervalHandle = setInterval(() => this.onLoopTick(), intervalMs);
    this.intervalHandle.unref?.();
  }

  private stopLoop(): void {
    if (this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  private onLoopTick(): void {
    if (this.closed || this.clients.size === 0) {
      this.stopLoop();
      return;
    }

    const nowMs = Date.now();
    const rawElapsedSec = (nowMs - this.lastTickWallMs) / 1000;
    this.lastTickWallMs = nowMs;

    // Clamp accumulator to avoid spiral-of-death under host stalls
    const maxStepBurst = this.fixedDt * 5;
    this.accumulator = Math.min(this.accumulator + Math.max(0, rawElapsedSec), maxStepBurst);

    let stepped = false;
    while (this.accumulator >= this.fixedDt) {
      const prevPhase = this.sim.phase;
      const events = this.sim.step(this.fixedDt);
      if (events.length > 0) {
        this.pendingEvents.push(...events);
      }
      this.checkRunEnded(prevPhase);

      this.accumulator -= this.fixedDt;
      this.ticksSinceSnapshot++;
      stepped = true;

      if (this.ticksSinceSnapshot >= this.ticksPerSnapshot) {
        this.ticksSinceSnapshot = 0;
        this.broadcastSnapshot();
      }
    }

    // If paused/shop/over and no ticks triggered a snapshot recently, still flush periodic snapshots
    if (!stepped && this.ticksSinceSnapshot >= this.ticksPerSnapshot) {
      this.ticksSinceSnapshot = 0;
      this.broadcastSnapshot();
    }
  }

  private checkRunEnded(prevPhase: RoomPhase): void {
    if (this.runRecorded) return;
    const endedNow =
      (this.sim.phase === 'over' || this.sim.phase === 'victory') &&
      prevPhase !== 'over' &&
      prevPhase !== 'victory';

    if (!endedNow) return;
    this.runRecorded = true;

    const summary = this.sim.getRunSummary();
    const primaryPlayer =
      summary.players.find((p) => p.id === this.hostId) ?? summary.players[0];
    const baseName = primaryPlayer?.name || 'RUNNER';
    const squadName =
      summary.players.length > 1
        ? `${baseName} (+${summary.players.length - 1})`
        : baseName;

    this.leaderboardRepo.recordRun({
      name: squadName,
      mode: summary.mode,
      wave: summary.wave,
      kills: summary.kills,
      score: summary.score,
      durationSec: summary.durationSec,
      players: Math.max(1, summary.players.length),
    });

    const leaderboard = this.leaderboardRepo.getTop(20);
    this.log?.info('Server-verified run recorded', {
      roomCode: this.code,
      mode: summary.mode,
      victory: summary.victory,
      wave: summary.wave,
      score: summary.score,
      players: summary.players.length,
    });

    this.broadcastSnapshot();
    this.broadcast({
      v: PROTOCOL_VERSION,
      type: 'run_over',
      summary,
      leaderboard,
    });
    this.broadcast({
      v: PROTOCOL_VERSION,
      type: 'leaderboard',
      entries: leaderboard,
    });
  }

  private broadcastSnapshot(): void {
    if (this.closed || this.clients.size === 0) return;

    this.ticksSinceSnapshot = 0;
    const snapshot = this.sim.getSnapshot();
    const events = this.pendingEvents.length > 0 ? this.pendingEvents.splice(0) : undefined;
    const serverTime = Date.now();

    for (const client of this.clients.values()) {
      const player = this.sim.players.get(client.id);
      const ackSeq = player?.lastAckSeq ?? 0;
      client.send({
        v: PROTOCOL_VERSION,
        type: 'snapshot',
        snapshot,
        events,
        ackSeq,
        serverTime,
      });
    }
  }

  private broadcast(msg: ServerMessage): void {
    if (this.closed) return;
    for (const client of this.clients.values()) {
      client.send(msg);
    }
  }
}
