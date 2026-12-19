import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  LeaderboardRepository,
  isSqliteAvailable,
  type NewLeaderboardRun,
} from '../server/src/storage/leaderboardRepo.js';

function makeRun(overrides: Partial<NewLeaderboardRun> = {}): NewLeaderboardRun {
  return {
    name: 'RUNNER',
    mode: 'tournament',
    wave: 5,
    kills: 40,
    score: 1000,
    durationSec: 120,
    players: 1,
    ...overrides,
  };
}

describe('LeaderboardRepository (Pluggable JSON & SQLite Storage)', () => {
  const tempDirs: string[] = [];

  function createTempDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blockreach-storage-'));
    tempDirs.push(dir);
    return dir;
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('persists runs, sorts top-N, filters by mode, and enforces maxEntries in JSON mode', () => {
    const dir = createTempDir();
    const repo = new LeaderboardRepository(dir, { driver: 'json', maxEntries: 3 });
    assert.equal(repo.driver, 'json');

    repo.recordRun(makeRun({ name: 'LOW', score: 500, mode: 'tournament' }));
    repo.recordRun(makeRun({ name: 'TOP', score: 2500, mode: 'endless' }));
    repo.recordRun(makeRun({ name: 'MID', score: 1500, mode: 'tournament' }));
    repo.recordRun(makeRun({ name: 'DROP', score: 100, mode: 'endless' }));
    repo.close();

    // Reload from disk and verify persistence & sorting
    const reloaded = new LeaderboardRepository(dir, { driver: 'json', maxEntries: 3 });
    assert.equal(reloaded.count(), 3);
    const all = reloaded.getTop(10);
    assert.deepEqual(all.map(e => e.name), ['TOP', 'MID', 'LOW']);

    const tourney = reloaded.getTop(10, 'tournament');
    assert.deepEqual(tourney.map(e => e.name), ['MID', 'LOW']);
    reloaded.close();
  });

  it('recovers gracefully from a corrupt leaderboard.json file', () => {
    const dir = createTempDir();
    fs.writeFileSync(path.join(dir, 'leaderboard.json'), '{not valid json!!!', 'utf8');

    const repo = new LeaderboardRepository(dir, { driver: 'json' });
    assert.equal(repo.count(), 0);
    repo.recordRun(makeRun({ name: 'RECOVERED', score: 900 }));
    assert.equal(repo.count(), 1);
    assert.equal(repo.getTop(1)[0].name, 'RECOVERED');
    repo.close();
  });

  it('persists and sorts runs in SQLite mode (or falls back cleanly if node:sqlite is unavailable)', () => {
    const dir = createTempDir();
    const sqliteAvailable = isSqliteAvailable();
    const repo = new LeaderboardRepository(dir, { driver: 'sqlite', maxEntries: 3 });

    if (sqliteAvailable) {
      assert.equal(repo.driver, 'sqlite');
      assert.equal(fs.existsSync(path.join(dir, 'leaderboard.db')), true);
    } else {
      assert.equal(repo.driver, 'json');
    }

    repo.recordRun(makeRun({ name: 'SQL_B', score: 1200, mode: 'tournament' }));
    repo.recordRun(makeRun({ name: 'SQL_A', score: 3200, mode: 'endless' }));
    repo.recordRun(makeRun({ name: 'SQL_C', score: 800, mode: 'tournament' }));
    repo.recordRun(makeRun({ name: 'SQL_D', score: 200, mode: 'endless' }));
    repo.close();

    const reloaded = new LeaderboardRepository(dir, { driver: 'sqlite', maxEntries: 3 });
    assert.equal(reloaded.count(), 3);
    assert.deepEqual(reloaded.getTop(10).map(e => e.name), ['SQL_A', 'SQL_B', 'SQL_C']);
    reloaded.close();
  });
});
