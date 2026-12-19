import crypto from 'node:crypto';
import type http from 'node:http';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import {
  MAX_PAYLOAD_BYTES,
  PROTOCOL_VERSION,
  parseClientMessage,
  sanitizeCallsign,
  type ClientMessage,
  type ServerMessage,
} from '../../../shared/src/protocol.js';
import type { ServerConfig } from '../config.js';
import type { Logger } from '../logger.js';
import type { RoomClient } from '../rooms/gameRoom.js';
import type { RoomManager } from '../rooms/roomManager.js';
import type { LeaderboardRepository } from '../storage/leaderboardRepo.js';
import { RateLimiter } from './rateLimiter.js';

export interface WsServerHandle {
  wss: WebSocketServer;
  rateLimiter: RateLimiter;
  close(): Promise<void>;
}

interface ClientSession {
  playerId: string;
  name: string;
  ws: WebSocket;
  client: RoomClient;
}

function rawDataToString(data: RawData): string {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  return Buffer.from(data).toString('utf8');
}

function sendJson(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // Ignore transient send errors on closing sockets
  }
}

export function attachWsServer(
  httpServer: http.Server,
  roomManager: RoomManager,
  leaderboardRepo: LeaderboardRepository,
  config: ServerConfig,
  logger?: Logger,
): WsServerHandle {
  const rateLimiter = new RateLimiter({
    maxTokens: config.RATE_LIMIT_MAX_TOKENS,
    refillPerSec: config.RATE_LIMIT_REFILL_PER_SEC,
  });

  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: MAX_PAYLOAD_BYTES * 2,
  });

  wss.on('connection', (ws: WebSocket) => {
    const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;
    const session: ClientSession = {
      playerId,
      name: `RUNNER-${playerId.slice(-4).toUpperCase()}`,
      ws,
      client: {
        id: playerId,
        name: `RUNNER-${playerId.slice(-4).toUpperCase()}`,
        send: (msg: ServerMessage) => sendJson(ws, msg),
      },
    };

    logger?.debug('WebSocket client connected', { playerId });

    sendJson(ws, {
      v: PROTOCOL_VERSION,
      type: 'welcome',
      playerId,
      protocolVersion: PROTOCOL_VERSION,
    });
    sendJson(ws, {
      v: PROTOCOL_VERSION,
      type: 'leaderboard',
      entries: leaderboardRepo.getTop(20),
    });

    ws.on('message', (data: RawData) => {
      if (!rateLimiter.allow(playerId)) {
        sendJson(ws, {
          v: PROTOCOL_VERSION,
          type: 'error',
          code: 'RATE_LIMITED',
          message: 'Too many requests; slow down',
        });
        return;
      }

      const raw = rawDataToString(data);
      const parsed = parseClientMessage(raw);
      if (!parsed.ok) {
        sendJson(ws, {
          v: PROTOCOL_VERSION,
          type: 'error',
          code: 'INVALID_MESSAGE',
          message: parsed.error,
        });
        return;
      }

      handleMessage(session, parsed.msg, roomManager);
    });

    const cleanup = (): void => {
      roomManager.leaveRoom(playerId);
      rateLimiter.remove(playerId);
      logger?.debug('WebSocket client disconnected', { playerId });
    };

    ws.on('close', cleanup);
    ws.on('error', (err: Error) => {
      logger?.warn('WebSocket socket error', { playerId, error: err.message });
      cleanup();
    });
  });

  wss.on('error', (err: Error) => {
    logger?.error('WebSocketServer error', { error: err.message });
  });

  const close = (): Promise<void> =>
    new Promise((resolve) => {
      for (const client of wss.clients) {
        try {
          client.terminate();
        } catch {
          // Ignore close errors
        }
      }
      wss.close(() => {
        rateLimiter.clear();
        resolve();
      });
    });

  return { wss, rateLimiter, close };
}

function handleMessage(
  session: ClientSession,
  msg: ClientMessage,
  roomManager: RoomManager,
): void {
  switch (msg.type) {
    case 'hello': {
      const name = sanitizeCallsign(msg.name, session.name);
      session.name = name;
      session.client.name = name;
      return;
    }

    case 'ping': {
      sendJson(session.ws, {
        v: PROTOCOL_VERSION,
        type: 'pong',
        ts: msg.ts,
        serverTime: Date.now(),
      });
      return;
    }

    case 'create_room': {
      if (msg.name) {
        const name = sanitizeCallsign(msg.name, session.name);
        session.name = name;
        session.client.name = name;
      }
      const res = roomManager.createRoom(
        msg.mode,
        msg.visibility,
        session.client,
        msg.rigId,
        msg.meta,
      );
      if (!res.ok) {
        sendJson(session.ws, {
          v: PROTOCOL_VERSION,
          type: 'error',
          code: res.code,
          message: res.message,
        });
      }
      return;
    }

    case 'join_room': {
      if (msg.name) {
        const name = sanitizeCallsign(msg.name, session.name);
        session.name = name;
        session.client.name = name;
      }
      const res = roomManager.joinRoom(msg.code, session.client, msg.rigId, msg.meta);
      if (!res.ok) {
        sendJson(session.ws, {
          v: PROTOCOL_VERSION,
          type: 'error',
          code: res.code,
          message: res.message,
        });
      }
      return;
    }

    case 'input': {
      const room = roomManager.getRoomByPlayer(session.playerId);
      room?.handleInput(session.playerId, msg.cmd);
      return;
    }

    case 'shop_buy': {
      const room = roomManager.getRoomByPlayer(session.playerId);
      room?.handleShopBuy(session.playerId, msg.itemId);
      return;
    }

    case 'upgrade_weapon': {
      const room = roomManager.getRoomByPlayer(session.playerId);
      room?.handleUpgradeWeapon(session.playerId, msg.weaponId, msg.stat);
      return;
    }

    case 'next_wave': {
      const room = roomManager.getRoomByPlayer(session.playerId);
      room?.handleNextWave(session.playerId);
      return;
    }

    case 'toggle_pause': {
      const room = roomManager.getRoomByPlayer(session.playerId);
      room?.handleTogglePause(session.playerId);
      return;
    }

    case 'restart': {
      const room = roomManager.getRoomByPlayer(session.playerId);
      room?.handleRestart(session.playerId);
      return;
    }
  }
}
