import crypto from 'node:crypto';
import type {
  GameMode,
  MetaTalents,
  PublicRoomInfo,
  RigId,
  RoomVisibility,
} from '../../../shared/src/types.js';
import type { ServerConfig } from '../config.js';
import type { Logger } from '../logger.js';
import type { LeaderboardRepository } from '../storage/leaderboardRepo.js';
import { GameRoom, type RoomClient } from './gameRoom.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface ServerMetrics {
  activeRooms: number;
  activePlayers: number;
  uptimeSec: number;
}

export type RoomActionResult =
  | { ok: true; room: GameRoom }
  | { ok: false; code: string; message: string };

export class RoomManager {
  private readonly rooms = new Map<string, GameRoom>();
  private readonly playerToRoom = new Map<string, string>();
  private readonly config: ServerConfig;
  private readonly leaderboardRepo: LeaderboardRepository;
  private readonly log?: Logger;
  private readonly startedAtMs = Date.now();
  private evictionTimer: NodeJS.Timeout | null = null;

  constructor(config: ServerConfig, leaderboardRepo: LeaderboardRepository, logger?: Logger) {
    this.config = config;
    this.leaderboardRepo = leaderboardRepo;
    this.log = logger;

    const sweepIntervalMs = Math.min(15_000, Math.max(1_000, Math.floor(config.ROOM_IDLE_TIMEOUT_MS / 4)));
    this.evictionTimer = setInterval(() => this.evictIdleRooms(), sweepIntervalMs);
    this.evictionTimer.unref?.();
  }

  public createRoom(
    mode: GameMode,
    visibility: RoomVisibility,
    hostClient: RoomClient,
    rigId?: RigId,
    meta?: MetaTalents,
  ): RoomActionResult {
    this.leaveRoom(hostClient.id);

    if (this.rooms.size >= this.config.MAX_ROOMS) {
      this.evictIdleRooms();
    }
    if (this.rooms.size >= this.config.MAX_ROOMS) {
      return { ok: false, code: 'SERVER_FULL', message: 'Maximum active rooms reached' };
    }

    const code = this.generateUniqueCode();
    const room = new GameRoom({
      code,
      mode,
      visibility,
      hostId: hostClient.id,
      maxPlayers: this.config.MAX_PLAYERS_PER_ROOM,
      tickRate: this.config.TICK_RATE,
      snapshotRate: this.config.SNAPSHOT_RATE,
      leaderboardRepo: this.leaderboardRepo,
      logger: this.log,
    });

    const added = room.addPlayer(hostClient, rigId ?? hostClient.rigId, meta ?? hostClient.meta);
    if (!added.ok) {
      room.destroy();
      return added;
    }

    this.rooms.set(code, room);
    this.playerToRoom.set(hostClient.id, code);
    this.log?.info('Room created', {
      roomCode: code,
      mode,
      visibility,
      hostId: hostClient.id,
    });

    return { ok: true, room };
  }

  public joinRoom(
    rawCode: string,
    client: RoomClient,
    rigId?: RigId,
    meta?: MetaTalents,
  ): RoomActionResult {
    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room || room.isClosed()) {
      return { ok: false, code: 'ROOM_NOT_FOUND', message: `Room ${code} not found` };
    }

    const currentCode = this.playerToRoom.get(client.id);
    if (currentCode && currentCode !== code) {
      this.leaveRoom(client.id);
    }

    const added = room.addPlayer(client, rigId ?? client.rigId, meta ?? client.meta);
    if (!added.ok) {
      return added;
    }

    this.playerToRoom.set(client.id, code);
    this.log?.info('Player joined room', {
      roomCode: code,
      playerId: client.id,
      players: room.playerCount,
    });

    return { ok: true, room };
  }

  public leaveRoom(playerId: string): void {
    const code = this.playerToRoom.get(playerId);
    if (!code) return;

    this.playerToRoom.delete(playerId);
    const room = this.rooms.get(code);
    if (!room) return;

    room.removePlayer(playerId);
    this.log?.debug('Player left room', {
      roomCode: code,
      playerId,
      remaining: room.playerCount,
    });

    // Immediately clean up empty solo rooms; keep empty co-op rooms until idle timeout
    if (room.playerCount === 0 && room.visibility === 'solo') {
      room.destroy();
      this.rooms.delete(code);
    }
  }

  public getRoomByPlayer(playerId: string): GameRoom | undefined {
    const code = this.playerToRoom.get(playerId);
    if (!code) return undefined;
    return this.rooms.get(code);
  }

  public getRoomByCode(code: string): GameRoom | undefined {
    return this.rooms.get(code.trim().toUpperCase());
  }

  public listPublicRooms(): PublicRoomInfo[] {
    const result: PublicRoomInfo[] = [];
    for (const room of this.rooms.values()) {
      const info = room.getPublicInfo();
      if (info) {
        result.push(info);
      }
    }
    result.sort((a, b) => {
      if (b.players !== a.players) return b.players - a.players;
      if (a.wave !== b.wave) return a.wave - b.wave;
      return a.code.localeCompare(b.code);
    });
    return result;
  }

  public evictIdleRooms(nowMs = Date.now()): number {
    let evicted = 0;
    for (const [code, room] of this.rooms.entries()) {
      const emptyTimedOut =
        room.playerCount === 0 &&
        room.emptySinceMs !== null &&
        nowMs - room.emptySinceMs >= this.config.ROOM_IDLE_TIMEOUT_MS;
      const idleTimedOut = nowMs - room.lastActivityMs >= this.config.ROOM_IDLE_TIMEOUT_MS * 3;

      if (room.isClosed() || emptyTimedOut || idleTimedOut) {
        for (const [pid, rCode] of this.playerToRoom.entries()) {
          if (rCode === code) {
            this.playerToRoom.delete(pid);
          }
        }
        room.destroy();
        this.rooms.delete(code);
        evicted++;
      }
    }

    if (evicted > 0) {
      this.log?.info('Evicted idle rooms', { evicted, remaining: this.rooms.size });
    }
    return evicted;
  }

  public getMetrics(): ServerMetrics {
    let activePlayers = 0;
    for (const room of this.rooms.values()) {
      activePlayers += room.playerCount;
    }

    return {
      activeRooms: this.rooms.size,
      activePlayers,
      uptimeSec: Math.round(((Date.now() - this.startedAtMs) / 1000) * 10) / 10,
    };
  }

  public shutdown(): void {
    if (this.evictionTimer) {
      clearInterval(this.evictionTimer);
      this.evictionTimer = null;
    }
    for (const room of this.rooms.values()) {
      room.destroy();
    }
    this.rooms.clear();
    this.playerToRoom.clear();
  }

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 64; attempt++) {
      const bytes = crypto.randomBytes(4);
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    // Fallback to 6-char code if 4-char space is unexpectedly crowded
    const bytes = crypto.randomBytes(6);
    let fallback = '';
    for (let i = 0; i < 6; i++) {
      fallback += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
    return fallback;
  }
}
