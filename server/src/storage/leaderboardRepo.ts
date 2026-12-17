import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { GameMode, LeaderboardEntry } from '../../../shared/src/types.js';
import type { Logger } from '../logger.js';

export type NewLeaderboardRun = Omit<LeaderboardEntry, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: string;
};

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

export class LeaderboardRepository {
  private readonly dirPath: string;
  private readonly filePath: string;
  private readonly maxEntries: number;
  private readonly log?: Logger;
  private entries: LeaderboardEntry[] = [];

  constructor(dataDir: string, log?: Logger, maxEntries = 50) {
    this.dirPath = path.resolve(dataDir);
    this.filePath = path.join(this.dirPath, 'leaderboard.json');
    this.maxEntries = Math.max(1, maxEntries);
    this.log = log;
    this.entries = this.loadFromDisk();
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

    this.persistAtomic();
    return { ...entry };
  }

  private loadFromDisk(): LeaderboardEntry[] {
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

  private persistAtomic(): void {
    try {
      fs.mkdirSync(this.dirPath, { recursive: true });
      const tmpName = `leaderboard.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      const tmpPath = path.join(this.dirPath, tmpName);
      const payload = JSON.stringify(this.entries, null, 2);

      fs.writeFileSync(tmpPath, payload, 'utf8');
      try {
        fs.renameSync(tmpPath, this.filePath);
      } catch (renameErr) {
        // Fallback for Windows transient lock on atomic rename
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
}
