import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createAppServer, type AppServer } from '../server/src/index.js';
import type { ServerMessage } from '../shared/src/protocol.js';

function waitForMessage<T extends ServerMessage['type']>(
  ws: WebSocket,
  predicate: (msg: ServerMessage) => boolean,
  timeoutMs = 3000,
): Promise<Extract<ServerMessage, { type: T }>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMsg);
      reject(new Error(`Timed out waiting for WebSocket message after ${timeoutMs}ms`));
    }, timeoutMs);

    const onMsg = (raw: WebSocket.RawData) => {
      try {
        const parsed = JSON.parse(raw.toString()) as ServerMessage;
        if (predicate(parsed)) {
          clearTimeout(timer);
          ws.off('message', onMsg);
          resolve(parsed as Extract<ServerMessage, { type: T }>);
        }
      } catch {
        // Ignore parse errors
      }
    };

    ws.on('message', onMsg);
  });
}

function connectWs(url: string): Promise<{ ws: WebSocket; welcome: Extract<ServerMessage, { type: 'welcome' }> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const welcomePromise = waitForMessage<'welcome'>(ws, m => m.type === 'welcome');
    ws.once('error', reject);
    ws.once('open', async () => {
      try {
        const welcome = await welcomePromise;
        resolve({ ws, welcome });
      } catch (err) {
        reject(err);
      }
    });
  });
}

describe('Authoritative Server & Co-op Room Integration', () => {
  let app: AppServer | null = null;
  let tmpDataDir: string | null = null;
  const openSockets: WebSocket[] = [];

  afterEach(async () => {
    for (const ws of openSockets.splice(0)) {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
    }
    if (app) {
      await app.stop();
      app = null;
    }
    if (tmpDataDir && fs.existsSync(tmpDataDir)) {
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
      tmpDataDir = null;
    }
  });

  it('serves /health, /api/leaderboard, /api/stats and syncs 2-player Co-op room with 20Hz snapshots & ackSeq', async () => {
    tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'blockreach-test-'));
    app = createAppServer({ port: 0, host: '127.0.0.1', dataDir: tmpDataDir, silent: true });
    const addr = await app.start();

    // 1. Verify HTTP endpoints
    const healthRes = await fetch(`${addr.url}/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { ok: boolean; activeRooms: number };
    assert.equal(health.ok, true);
    assert.equal(health.activeRooms, 0);

    const lbRes = await fetch(`${addr.url}/api/leaderboard`);
    assert.equal(lbRes.status, 200);
    const lb = (await lbRes.json()) as { entries: unknown[] };
    assert.ok(Array.isArray(lb.entries));

    const statsRes = await fetch(`${addr.url}/api/stats`);
    assert.equal(statsRes.status, 200);

    // 2. Connect 2 WebSocket clients (Host + Teammate)
    const c1 = await connectWs(addr.wsUrl);
    const c2 = await connectWs(addr.wsUrl);
    openSockets.push(c1.ws, c2.ws);

    assert.ok(c1.welcome.playerId);
    assert.ok(c2.welcome.playerId);
    assert.notEqual(c1.welcome.playerId, c2.welcome.playerId);

    // 3. Host creates Co-op room with vanguard rig
    const joined1Promise = waitForMessage<'room_joined'>(c1.ws, m => m.type === 'room_joined');
    c1.ws.send(JSON.stringify({ type: 'create_room', mode: 'tournament', visibility: 'coop', name: 'ALPHA', rigId: 'vanguard' }));
    const joined1 = await joined1Promise;
    assert.match(joined1.code, /^[A-Z0-9]{4,6}$/);
    assert.equal(joined1.visibility, 'coop');
    assert.equal(joined1.snapshot.players[0].rigId, 'vanguard');
    assert.equal(joined1.snapshot.players[0].maxHp, 135);

    // 3b. Verify GET /api/rooms lists the open Co-op room
    const roomsRes = await fetch(`${addr.url}/api/rooms`);
    assert.equal(roomsRes.status, 200);
    const roomsBody = (await roomsRes.json()) as {
      rooms: { code: string; hostName: string; mode: string; players: number; maxPlayers: number; phase: string }[];
    };
    const listed = roomsBody.rooms.find(r => r.code === joined1.code);
    assert.ok(listed, 'Open Co-op room should appear in GET /api/rooms');
    assert.equal(listed.hostName, 'ALPHA');
    assert.equal(listed.players, 1);
    assert.equal(listed.maxPlayers, 4);

    // 4. Client 2 joins via 4-char Room Code with netrunner rig
    const joined2Promise = waitForMessage<'room_joined'>(c2.ws, m => m.type === 'room_joined');
    c2.ws.send(JSON.stringify({ type: 'join_room', code: joined1.code, name: 'BRAVO', rigId: 'netrunner' }));
    const joined2 = await joined2Promise;
    assert.equal(joined2.code, joined1.code);
    assert.equal(joined2.snapshot.players.length, 2);
    const p2 = joined2.snapshot.players.find(p => p.id === c2.welcome.playerId);
    assert.ok(p2);
    assert.equal(p2.rigId, 'netrunner');
    assert.equal(p2.maxHp, 90);

    // 5. Send input from client 1 and verify snapshot carries ackSeq >= 7 and both players
    c1.ws.send(JSON.stringify({
      type: 'input',
      cmd: { seq: 7, moveX: 1, moveY: 0, aimAngle: 0.5, firing: false, dash: false, overdrive: false },
    }));
    const snapMsg = await waitForMessage<'snapshot'>(
      c1.ws,
      m => m.type === 'snapshot' && m.ackSeq >= 7 && m.snapshot.players.length === 2,
    );
    assert.equal(snapMsg.ackSeq, 7);
    assert.equal(snapMsg.snapshot.players.length, 2);

    // 6. Verify /api/stats reflects active room and 2 players
    const activeStats = (await (await fetch(`${addr.url}/api/stats`)).json()) as {
      activeRooms: number;
      activePlayers: number;
    };
    assert.equal(activeStats.activeRooms, 1);
    assert.equal(activeStats.activePlayers, 2);

    // 7. Live WebSocket shop_buy & upgrade_weapon -> immediate snapshot update
    const room = app.roomManager.getRoomByCode(joined1.code);
    assert.ok(room, 'Room should exist in RoomManager');
    const sim = room.getSimulation();
    sim.phase = 'shop';
    const hostPlayer = sim.players.get(c1.welcome.playerId);
    assert.ok(hostPlayer);
    hostPlayer.cash = 500;

    const buySnapPromise = waitForMessage<'snapshot'>(
      c1.ws,
      m => m.type === 'snapshot' && m.snapshot.players.some(
        p => p.id === c1.welcome.playerId && p.unlockedWeapons.includes('railgun') && p.cash < 500,
      ),
    );
    c1.ws.send(JSON.stringify({ type: 'shop_buy', itemId: 'railgun' }));
    const buySnap = await buySnapPromise;
    const afterBuy = buySnap.snapshot.players.find(p => p.id === c1.welcome.playerId)!;
    assert.ok(afterBuy.unlockedWeapons.includes('railgun'));
    assert.ok(afterBuy.cash < 500);

    const upgSnapPromise = waitForMessage<'snapshot'>(
      c1.ws,
      m => m.type === 'snapshot' && m.snapshot.players.some(
        p => p.id === c1.welcome.playerId && p.weaponUpgrades.railgun.damage === 1,
      ),
    );
    c1.ws.send(JSON.stringify({ type: 'upgrade_weapon', weaponId: 'railgun', stat: 'damage' }));
    const upgSnap = await upgSnapPromise;
    const afterUpg = upgSnap.snapshot.players.find(p => p.id === c1.welcome.playerId)!;
    assert.equal(afterUpg.weaponUpgrades.railgun.damage, 1);
    assert.ok(afterUpg.cash < afterBuy.cash);
  });
});
