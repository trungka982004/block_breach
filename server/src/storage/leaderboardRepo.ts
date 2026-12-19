import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { GameMode, LeaderboardEntry } from '../../../shared/src/types.js';
import type { StorageDriver } from '../config.js';
import type { Logger } from '../logger.js';

export type NewLeaderboardRun = Omit<LeaderboardEntry, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: string;
};

export interface LeaderboardStore {
  readonly driver: StorageDriver;
  load(): LeaderboardEntry[];
  saveAll(entries: LeaderboardEntry[]): void;
  close(): void;
}

export interface LeaderboardRepositoryOptions {
  logger?: Logger;
  maxEntries?: number;
  driver?: StorageDriver;
}

interface SqliteStatementLike {
  run(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

interface SqliteDatabaseLike {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatementLike;
  close(): void;
}

interface NodeSqliteModule {
  DatabaseSync: new (location: string) => SqliteDatabaseLike;
}

function isValidEntry(raw: unknown): raw is LeaderboardEntry {
  if (!raw || typeof raw !== 'object') return false;
  const e = raw as Record<string, unknown>;
  return (
    typeof e.id === 'string' &&
    typeof e.name === 'string' &&
    (e.mode === 'tournament' || e.mode === 'endless') &&
    typeof e.wave === 'number' &&
    Number.isFinite(e.wave) &&
    typeof e.kills === 'number' &&
    Number.isFinite(e.kills) &&
    typeof e.score === 'number' &&
    Number.isFinite(e.score) &&
    typeof e.durationSec === 'number' &&
    Number.isFinite(e.durationSec) &&
    typeof e.players === 'number' &&
    Number.isFinite(e.players) &&
    typeof e.createdAt === 'string'
  );
}

function compareEntries(a: LeaderboardEntry, b: LeaderboardEntry): number {
  if (b.score !== a.score) return b.score - a.score;
  if (b.wave !== a.wave) return b.wave - a.wave;
  if (b.kills !== a.kills) return b.kills - a.kills;
  return a.durationSec - b.durationSec;
}

function loadNodeSqlite(): NodeSqliteModule | null {
  try {
    const req = createRequire(import.meta.url);
    const mod = req('node:sqlite') as Partial<NodeSqliteModule>;
    if (mod && typeof mod.DatabaseSync === 'function') {
      return mod as NodeSqliteModule;
    }
    return null;
  } catch {
    return null;
  }
}

export function isSqliteAvailable(): boolean {
  return loadNodeSqlite() !== null;
}

export class JsonLeaderboardStore implements LeaderboardStore {
  public readonly driver: StorageDriver = 'json';
  private readonly dirPath: string;
  private readonly filePath: string;
  private readonly maxEntries: number;
  private readonly log?: Logger;

  constructor(dataDir: string, maxEntries = 50, log?: Logger) {
    this.dirPath = path.resolve(dataDir);
    this.filePath = path.join(this.dirPath, 'leaderboard.json');
    this.maxEntries = Math.max(1, maxEntries);
    this.log = log;
  }

  public load(): LeaderboardEntry[] {
    try {
      fs.mkdirSync(this.dirPath, { recursive: true });
      if (!fs.existsSync(this.filePath)) {
        return [];
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      if (!raw.trim()) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        this.log?.warn('Leaderboard file root is not an array; resetting to empty', {
          filePath: this.filePath,
        });
        return [];
      }
      const valid = parsed.filter(isValidEntry);
      valid.sort(compareEntries);
      return valid.slice(0, this.maxEntries);
    } catch (err) {
      this.log?.warn('Failed to load leaderboard JSON; starting with empty list', {
        filePath: this.filePath,
        error: err instanceof Error ? err.message : String(err),
      });
      return [];
    }
  }

  public saveAll(entries: LeaderboardEntry[]): void {
    try {
      fs.mkdirSync(this.dirPath, { recursive: true });
      const tmpName = `leaderboard.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      const tmpPath = path.join(this.dirPath, tmpName);
      const payload = JSON.stringify(entries.slice(0, this.maxEntries), null, 2);

      fs.writeFileSync(tmpPath, payload, 'utf8');
      try {
        fs.renameSync(tmpPath, this.filePath);
      } catch (renameErr) {
        fs.copyFileSync(tmpPath, this.filePath);
        fs.unlinkSync(tmpPath);
        this.log?.debug('Leaderboard atomic rename fell back to copy+unlink', {
          error: renameErr instanceof Error ? renameErr.message : String(renameErr),
        });
      }
    } catch (err) {
      this.log?.error('Failed to persist leaderboard atomically', {
        filePath: this.filePath,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  public close(): void {
    // No persistent file handles to close
  }
}

export class SqliteLeaderboardStore implements LeaderboardStore {
  public readonly driver: StorageDriver = 'sqlite';
  private readonly dirPath: string;
  private readonly dbPath: string;
  private readonly maxEntries: number;
  private readonly log?: Logger;
  private readonly sqliteMod: NodeSqliteModule;
  private db: SqliteDatabaseLike | null = null;

  constructor(dataDir: string, maxEntries = 50, log?: Logger, sqliteMod?: NodeSqliteModule) {
    const resolvedMod = sqliteMod ?? loadNodeSqlite();
    if (!resolvedMod) {
      throw new Error('node:sqlite is not available in this Node.js runtime');
    }
    this.sqliteMod = resolvedMod;
    this.dirPath = path.resolve(dataDir);
    this.dbPath = path.join(this.dirPath, 'leaderboard.db');
    this.maxEntries = Math.max(1, maxEntries);
    this.log = log;
  }

  private ensureDb(): SqliteDatabaseLike {
    if (this.db) return this.db;
    fs.mkdirSync(this.dirPath, { recursive: true });

    try {
      const db = new this.sqliteMod.DatabaseSync(this.dbPath);
      this.initSchema(db);
      this.db = db;
      return db;
    } catch (err) {
      this.log?.warn('Corrupt SQLite leaderboard database detected; recreating cleanly', {
        dbPath: this.dbPath,
        error: err instanceof Error ? err.message : String(err),
      });
      try {
        if (fs.existsSync(this.dbPath)) {
          fs.unlinkSync(this.dbPath);
        }
      } catch {
        // Ignore cleanup failure
      }
      const db = new this.sqliteMod.DatabaseSync(this.dbPath);
      this.initSchema(db);
      this.db = db;
      return db;
    }
  }

  private initSchema(db: SqliteDatabaseLike): void {
    db.exec(`
      CREATE TABLE IF NOT EXISTS leaderboard (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        mode TEXT NOT NULL,
        wave INTEGER NOT NULL,
        kills INTEGER NOT NULL,
        score INTEGER NOT NULL,
        duration_sec REAL NOT NULL,
        players INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_leaderboard_score
        ON leaderboard (score DESC, wave DESC, kills DESC, duration_sec ASC);
    `);
  }

  public load(): LeaderboardEntry[] {
    try {
      const db = this.ensureDb();
      const rows = db
        .prepare(
          `SELECT id, name, mode, wave, kills, score,
                  duration_sec AS durationSec, players, created_at AS createdAt
           FROM leaderboard`,
        )
        .all();
      const valid = rows.filter(isValidEntry);
      valid.sort(compareEntries);
      return valid.slice(0, this.maxEntries);
    } catch (err) {
      this.log?.warn('Failed to load SQLite leaderboard; starting with empty list', {
        dbPath: this.dbPath,
        error: err instanceof Error ? err.message : String(err),
      });
      return [];
    }
  }

  public saveAll(entries: LeaderboardEntry[]): void {
    try {
      const db = this.ensureDb();
      const top = entries.slice(0, this.maxEntries);
      const insertStmt = db.prepare(
        `INSERT INTO leaderboard (id, name, mode, wave, kills, score, duration_sec, players, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      db.exec('BEGIN IMMEDIATE');
      try {
        db.exec('DELETE FROM leaderboard');
        for (const e of top) {
          insertStmt.run(
            e.id,
            e.name,
            e.mode,
            e.wave,
            e.kills,
            e.score,
            e.durationSec,
            e.players,
            e.createdAt,
          );
        }
        db.exec('COMMIT');
      } catch (txErr) {
        db.exec('ROLLBACK');
        throw txErr;
      }
    } catch (err) {
      this.log?.error('Failed to persist leaderboard to SQLite', {
        dbPath: this.dbPath,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  public close(): void {
    if (!this.db) return;
    try {
      this.db.close();
    } catch {
      // Ignore close errors
    } finally {
      this.db = null;
    }
  }
}

function isLoggerLike(val: unknown): val is Logger {
  return (
    Boolean(val) &&
    typeof val === 'object' &&
    typeof (val as Logger).info === 'function' &&
    typeof (val as Logger).warn === 'function'
  );
}

export class LeaderboardRepository {
  private readonly maxEntries: number;
  private readonly log?: Logger;
  private readonly store: LeaderboardStore;
  private entries: LeaderboardEntry[] = [];

  constructor(
    dataDir: string,
    logOrOpts?: Logger | LeaderboardRepositoryOptions,
    maxEntries = 50,
    driver: StorageDriver = 'json',
  ) {
    let resolvedLog: Logger | undefined;
    let resolvedMax = maxEntries;
    let resolvedDriver: StorageDriver = driver;

    if (isLoggerLike(logOrOpts)) {
      resolvedLog = logOrOpts;
    } else if (logOrOpts && typeof logOrOpts === 'object') {
      resolvedLog = logOrOpts.logger;
      if (logOrOpts.maxEntries !== undefined) resolvedMax = logOrOpts.maxEntries;
      if (logOrOpts.driver !== undefined) resolvedDriver = logOrOpts.driver;
    }

    this.maxEntries = Math.max(1, resolvedMax);
    this.log = resolvedLog;
    this.store = this.createStore(dataDir, resolvedDriver);
    this.entries = this.store.load();
  }

  public get driver(): StorageDriver {
    return this.store.driver;
  }

  public load(): LeaderboardEntry[] {
    this.entries = this.store.load();
    return this.getAll();
  }

  public count(): number {
    return this.entries.length;
  }

  public getAll(): LeaderboardEntry[] {
    return this.entries.map((entry) => ({ ...entry }));
  }

  public getTop(limit = 20, mode?: GameMode): LeaderboardEntry[] {
    const safeLimit = Math.max(1, Math.min(this.maxEntries, Math.floor(limit)));
    const filtered = mode ? this.entries.filter((e) => e.mode === mode) : this.entries;
    return filtered.slice(0, safeLimit).map((entry) => ({ ...entry }));
  }

  public recordRun(input: NewLeaderboardRun): LeaderboardEntry {
    const entry: LeaderboardEntry = {
      id: input.id || crypto.randomUUID(),
      name: input.name.trim().slice(0, 32) || 'RUNNER',
      mode: input.mode,
      wave: Math.max(1, Math.floor(input.wave)),
      kills: Math.max(0, Math.floor(input.kills)),
      score: Math.max(0, Math.floor(input.score)),
      durationSec: Math.max(0, Math.round(input.durationSec * 10) / 10),
      players: Math.max(1, Math.floor(input.players)),
      createdAt: input.createdAt || new Date().toISOString(),
    };

    this.entries.push(entry);
    this.entries.sort(compareEntries);
    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(0, this.maxEntries);
    }

    this.store.saveAll(this.entries);
    return { ...entry };
  }

  public close(): void {
    this.store.close();
  }

  private createStore(dataDir: string, requestedDriver: StorageDriver): LeaderboardStore {
    if (requestedDriver === 'sqlite') {
      const sqliteMod = loadNodeSqlite();
      if (sqliteMod) {
        return new SqliteLeaderboardStore(dataDir, this.maxEntries, this.log, sqliteMod);
      }
      this.log?.warn('STORAGE_DRIVER=sqlite requested but node:sqlite is unavailable; falling back to JSON', {
        dataDir,
      });
    }
    return new JsonLeaderboardStore(dataDir, this.maxEntries, this.log);
  }
}
