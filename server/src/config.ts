import path from 'node:path';

export type StorageDriver = 'json' | 'sqlite';

export interface ServerConfig {
  PORT: number;
  HOST: string;
  TICK_RATE: number;
  SNAPSHOT_RATE: number;
  MAX_ROOMS: number;
  MAX_PLAYERS_PER_ROOM: number;
  ROOM_IDLE_TIMEOUT_MS: number;
  DATA_DIR: string;
  SERVE_STATIC_DIR: string;
  STORAGE_DRIVER: StorageDriver;
  storageDriver: StorageDriver;
  LOG_LEVEL: 'debug' | 'info' | 'warn' | 'error';
  RATE_LIMIT_MAX_TOKENS: number;
  RATE_LIMIT_REFILL_PER_SEC: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return Math.floor(parsed);
}

function parseLogLevel(raw: string | undefined): ServerConfig['LOG_LEVEL'] {
  if (raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error') {
    return raw;
  }
  return 'info';
}

function parseStorageDriver(raw: string | undefined): StorageDriver {
  return raw === 'sqlite' ? 'sqlite' : 'json';
}

export function loadConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  const defaultDriver = parseStorageDriver(process.env.STORAGE_DRIVER);
  const base: ServerConfig = {
    PORT: parsePositiveInt(process.env.PORT, 3001),
    HOST: process.env.HOST || '0.0.0.0',
    TICK_RATE: parsePositiveInt(process.env.TICK_RATE, 60) || 60,
    SNAPSHOT_RATE: parsePositiveInt(process.env.SNAPSHOT_RATE, 20) || 20,
    MAX_ROOMS: parsePositiveInt(process.env.MAX_ROOMS, 50) || 50,
    MAX_PLAYERS_PER_ROOM: parsePositiveInt(process.env.MAX_PLAYERS_PER_ROOM, 4) || 4,
    ROOM_IDLE_TIMEOUT_MS: parsePositiveInt(process.env.ROOM_IDLE_TIMEOUT_MS, 120_000) || 120_000,
    DATA_DIR: path.resolve(process.env.DATA_DIR || 'data'),
    SERVE_STATIC_DIR: path.resolve(process.env.SERVE_STATIC_DIR || 'dist'),
    STORAGE_DRIVER: defaultDriver,
    storageDriver: defaultDriver,
    LOG_LEVEL: parseLogLevel(process.env.LOG_LEVEL),
    RATE_LIMIT_MAX_TOKENS: parsePositiveInt(process.env.RATE_LIMIT_MAX_TOKENS, 120) || 120,
    RATE_LIMIT_REFILL_PER_SEC: parsePositiveInt(process.env.RATE_LIMIT_REFILL_PER_SEC, 80) || 80,
  };

  const definedOverrides: Partial<ServerConfig> = {};
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) {
      (definedOverrides as Record<string, unknown>)[key] = value;
    }
  }

  const resolvedDriver = parseStorageDriver(
    definedOverrides.storageDriver ?? definedOverrides.STORAGE_DRIVER ?? base.storageDriver,
  );

  return {
    ...base,
    ...definedOverrides,
    STORAGE_DRIVER: resolvedDriver,
    storageDriver: resolvedDriver,
    DATA_DIR: definedOverrides.DATA_DIR ? path.resolve(definedOverrides.DATA_DIR) : base.DATA_DIR,
    SERVE_STATIC_DIR: definedOverrides.SERVE_STATIC_DIR
      ? path.resolve(definedOverrides.SERVE_STATIC_DIR)
      : base.SERVE_STATIC_DIR,
  };
}

export const config: ServerConfig = loadConfig();
