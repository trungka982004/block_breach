import { META_TALENT_MAX_TIER } from './constants.js';
import type {
  GameMode,
  InputCommand,
  LeaderboardEntry,
  MetaTalents,
  RigId,
  RoomVisibility,
  RunSummary,
  SimEvent,
  WeaponId,
  WeaponUpgradeStat,
  WorldSnapshot,
} from './types.js';

export const PROTOCOL_VERSION = 1;
export const MAX_PAYLOAD_BYTES = 4096;

const VALID_MODES = new Set<GameMode>(['tournament', 'endless']);
const VALID_VISIBILITIES = new Set<RoomVisibility>(['solo', 'coop']);
const VALID_WEAPONS = new Set<WeaponId>(['hands', 'sidearm', 'shotgun', 'rifle', 'railgun', 'launcher']);
const VALID_UPGRADE_STATS = new Set<WeaponUpgradeStat>(['damage', 'rate', 'mag']);
const VALID_RIGS = new Set<RigId>(['edgerunner', 'vanguard', 'netrunner']);

export type ClientMessage =
  | { v?: number; type: 'hello'; name: string }
  | { v?: number; type: 'create_room'; mode: GameMode; visibility: RoomVisibility; name?: string; rigId?: RigId; meta?: MetaTalents }
  | { v?: number; type: 'join_room'; code: string; name?: string; rigId?: RigId; meta?: MetaTalents }
  | { v?: number; type: 'input'; cmd: InputCommand }
  | { v?: number; type: 'shop_buy'; itemId: string }
  | { v?: number; type: 'upgrade_weapon'; weaponId: WeaponId; stat: WeaponUpgradeStat }
  | { v?: number; type: 'next_wave' }
  | { v?: number; type: 'toggle_pause' }
  | { v?: number; type: 'restart' }
  | { v?: number; type: 'ping'; ts: number };

export type ServerMessage =
  | { v: number; type: 'welcome'; playerId: string; protocolVersion: number }
  | {
      v: number;
      type: 'room_joined';
      code: string;
      playerId: string;
      mode: GameMode;
      visibility: RoomVisibility;
      hostId: string;
      snapshot: WorldSnapshot;
    }
  | {
      v: number;
      type: 'snapshot';
      snapshot: WorldSnapshot;
      events?: SimEvent[];
      ackSeq: number;
      serverTime: number;
    }
  | { v: number; type: 'events'; events: SimEvent[] }
  | { v: number; type: 'run_over'; summary: RunSummary; leaderboard: LeaderboardEntry[] }
  | { v: number; type: 'leaderboard'; entries: LeaderboardEntry[] }
  | { v: number; type: 'pong'; ts: number; serverTime: number }
  | { v: number; type: 'error'; code: string; message: string };

export type ParseResult =
  | { ok: true; msg: ClientMessage }
  | { ok: false; error: string };

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function sanitizeCallsign(raw: unknown, fallback = 'RUNNER'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9 _-]/g, '').slice(0, 16).trim();
  return cleaned.length > 0 ? cleaned.toUpperCase() : fallback;
}

export function sanitizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length < 4 || cleaned.length > 6) return null;
  return cleaned;
}

export function sanitizeRigId(raw: unknown): RigId {
  if (typeof raw === 'string' && VALID_RIGS.has(raw as RigId)) {
    return raw as RigId;
  }
  return 'edgerunner';
}

function clampTier(v: unknown): number {
  if (!isFiniteNumber(v)) return 0;
  return Math.max(0, Math.min(META_TALENT_MAX_TIER, Math.floor(v)));
}

export function sanitizeMetaTalents(raw: unknown): MetaTalents {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { vitality: 0, firepower: 0, greed: 0, surge: 0 };
  }
  const obj = raw as Record<string, unknown>;
  return {
    vitality: clampTier(obj.vitality),
    firepower: clampTier(obj.firepower),
    greed: clampTier(obj.greed),
    surge: clampTier(obj.surge),
  };
}

export function parseClientMessage(raw: string): ParseResult {
  if (typeof raw !== 'string' || raw.length === 0) {
    return { ok: false, error: 'Empty payload' };
  }
  if (raw.length > MAX_PAYLOAD_BYTES) {
    return { ok: false, error: 'Payload exceeds maximum size' };
  }

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Malformed JSON' };
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: 'Payload must be an object' };
  }

  const obj = data as Record<string, unknown>;
  const type = obj.type;
  if (typeof type !== 'string') {
    return { ok: false, error: 'Missing message type' };
  }

  if (obj.v !== undefined && (!isFiniteNumber(obj.v) || obj.v !== PROTOCOL_VERSION)) {
    return { ok: false, error: 'Unsupported protocol version' };
  }

  switch (type) {
    case 'hello': {
      return {
        ok: true,
        msg: { v: PROTOCOL_VERSION, type: 'hello', name: sanitizeCallsign(obj.name) },
      };
    }

    case 'create_room': {
      const mode = obj.mode as GameMode;
      const visibility = obj.visibility as RoomVisibility;
      if (!VALID_MODES.has(mode)) {
        return { ok: false, error: 'Invalid game mode' };
      }
      if (!VALID_VISIBILITIES.has(visibility)) {
        return { ok: false, error: 'Invalid room visibility' };
      }
      return {
        ok: true,
        msg: {
          v: PROTOCOL_VERSION,
          type: 'create_room',
          mode,
          visibility,
          name: obj.name !== undefined ? sanitizeCallsign(obj.name) : undefined,
          rigId: sanitizeRigId(obj.rigId),
          meta: obj.meta !== undefined ? sanitizeMetaTalents(obj.meta) : undefined,
        },
      };
    }

    case 'join_room': {
      const code = sanitizeRoomCode(obj.code);
      if (!code) {
        return { ok: false, error: 'Invalid room code' };
      }
      return {
        ok: true,
        msg: {
          v: PROTOCOL_VERSION,
          type: 'join_room',
          code,
          name: obj.name !== undefined ? sanitizeCallsign(obj.name) : undefined,
          rigId: sanitizeRigId(obj.rigId),
          meta: obj.meta !== undefined ? sanitizeMetaTalents(obj.meta) : undefined,
        },
      };
    }

    case 'input': {
      const cmd = obj.cmd;
      if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd)) {
        return { ok: false, error: 'Invalid input command' };
      }
      const c = cmd as Record<string, unknown>;
      if (
        !isFiniteNumber(c.seq) ||
        c.seq < 0 ||
        !isFiniteNumber(c.moveX) ||
        !isFiniteNumber(c.moveY) ||
        !isFiniteNumber(c.aimAngle)
      ) {
        return { ok: false, error: 'Non-finite or invalid input numeric fields' };
      }
      let weaponId: WeaponId | undefined;
      if (c.weaponId !== undefined) {
        if (typeof c.weaponId !== 'string' || !VALID_WEAPONS.has(c.weaponId as WeaponId)) {
          return { ok: false, error: 'Invalid weaponId' };
        }
        weaponId = c.weaponId as WeaponId;
      }
      return {
        ok: true,
        msg: {
          v: PROTOCOL_VERSION,
          type: 'input',
          cmd: {
            seq: Math.floor(c.seq),
            moveX: clamp(c.moveX, -1, 1),
            moveY: clamp(c.moveY, -1, 1),
            aimAngle: c.aimAngle,
            firing: Boolean(c.firing),
            dash: Boolean(c.dash),
            overdrive: Boolean(c.overdrive),
            weaponId,
          },
        },
      };
    }

    case 'shop_buy': {
      if (typeof obj.itemId !== 'string' || obj.itemId.length === 0 || obj.itemId.length > 32) {
        return { ok: false, error: 'Invalid shop itemId' };
      }
      return {
        ok: true,
        msg: { v: PROTOCOL_VERSION, type: 'shop_buy', itemId: obj.itemId },
      };
    }

    case 'upgrade_weapon': {
      const weaponId = obj.weaponId as WeaponId;
      const stat = obj.stat as WeaponUpgradeStat;
      if (!VALID_WEAPONS.has(weaponId)) {
        return { ok: false, error: 'Invalid weaponId for upgrade' };
      }
      if (!VALID_UPGRADE_STATS.has(stat)) {
        return { ok: false, error: 'Invalid upgrade stat' };
      }
      return {
        ok: true,
        msg: { v: PROTOCOL_VERSION, type: 'upgrade_weapon', weaponId, stat },
      };
    }

    case 'next_wave':
      return { ok: true, msg: { v: PROTOCOL_VERSION, type: 'next_wave' } };

    case 'toggle_pause':
      return { ok: true, msg: { v: PROTOCOL_VERSION, type: 'toggle_pause' } };

    case 'restart':
      return { ok: true, msg: { v: PROTOCOL_VERSION, type: 'restart' } };

    case 'ping': {
      if (!isFiniteNumber(obj.ts)) {
        return { ok: false, error: 'Invalid ping timestamp' };
      }
      return { ok: true, msg: { v: PROTOCOL_VERSION, type: 'ping', ts: obj.ts } };
    }

    default:
      return { ok: false, error: `Unknown message type: ${type}` };
  }
}
