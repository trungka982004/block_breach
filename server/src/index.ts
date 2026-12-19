import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameMode } from '../../shared/src/types.js';
import { loadConfig, type ServerConfig } from './config.js';
import { createLogger, type Logger } from './logger.js';
import { attachWsServer, type WsServerHandle } from './net/wsServer.js';
import { RoomManager } from './rooms/roomManager.js';
import { LeaderboardRepository } from './storage/leaderboardRepo.js';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

export interface CreateAppServerOptions extends Partial<ServerConfig> {
  port?: number;
  host?: string;
  dataDir?: string;
  serveStaticDir?: string;
  silent?: boolean;
}

export interface AppServerAddress {
  port: number;
  host: string;
  url: string;
  wsUrl: string;
}

export interface AppServer {
  httpServer: http.Server;
  wsServer: WsServerHandle;
  roomManager: RoomManager;
  leaderboardRepo: LeaderboardRepository;
  config: ServerConfig;
  logger: Logger;
  start(): Promise<AppServerAddress>;
  listen(): Promise<AppServerAddress>;
  stop(): Promise<void>;
  close(): Promise<void>;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function tryServeStatic(
  reqPath: string,
  staticDir: string,
  res: http.ServerResponse,
): boolean {
  const indexFile = path.join(staticDir, 'index.html');
  if (!fs.existsSync(indexFile)) {
    return false;
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(reqPath);
  } catch {
    return false;
  }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const resolved = path.resolve(staticDir, relativePath);

  // Prevent directory traversal outside staticDir
  const normalizedRoot = staticDir.endsWith(path.sep) ? staticDir : `${staticDir}${path.sep}`;
  if (resolved !== staticDir && !resolved.startsWith(normalizedRoot)) {
    return false;
  }

  let targetFile = resolved;
  if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
    // SPA fallback to index.html for non-file routes
    if (path.extname(relativePath)) {
      return false;
    }
    targetFile = indexFile;
  }

  const ext = path.extname(targetFile).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const data = fs.readFileSync(targetFile);
  res.writeHead(200, { 'Content-Type': contentType });
  res.end(data);
  return true;
}

export function createAppServer(opts: CreateAppServerOptions = {}): AppServer {
  const config = loadConfig({
    ...opts,
    PORT: opts.port ?? opts.PORT,
    HOST: opts.host ?? opts.HOST,
    DATA_DIR: opts.dataDir ?? opts.DATA_DIR,
    SERVE_STATIC_DIR: opts.serveStaticDir ?? opts.SERVE_STATIC_DIR,
  });

  const logger = createLogger(
    config.LOG_LEVEL,
    opts.silent ?? (process.env.NODE_ENV === 'test' && process.env.LOG_LEVEL === undefined),
  );

  const leaderboardRepo = new LeaderboardRepository(config.DATA_DIR, {
    logger,
    driver: config.storageDriver,
  });
  const roomManager = new RoomManager(config, leaderboardRepo, logger);

  const httpServer = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (req.method === 'GET' && url.pathname === '/health') {
      const metrics = roomManager.getMetrics();
      sendJson(res, 200, {
        ok: true,
        status: 'ok',
        ...metrics,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/leaderboard') {
      const limitParam = Number(url.searchParams.get('limit') || '20');
      const limit = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : 20;
      const modeParam = url.searchParams.get('mode');
      const mode: GameMode | undefined =
        modeParam === 'tournament' || modeParam === 'endless' ? modeParam : undefined;

      sendJson(res, 200, {
        entries: leaderboardRepo.getTop(limit, mode),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/stats') {
      sendJson(res, 200, roomManager.getMetrics());
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/rooms') {
      sendJson(res, 200, { rooms: roomManager.listPublicRooms() });
      return;
    }

    if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {
      if (tryServeStatic(url.pathname, config.SERVE_STATIC_DIR, res)) {
        return;
      }
    }

    sendJson(res, 404, { error: 'Not Found' });
  });

  const wsServer = attachWsServer(httpServer, roomManager, leaderboardRepo, config, logger);

  const start = (): Promise<AppServerAddress> =>
    new Promise((resolve, reject) => {
      const onError = (err: Error) => {
        httpServer.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        httpServer.off('error', onError);
        const addr = httpServer.address() as AddressInfo | null;
        const port = addr?.port ?? config.PORT;
        const host = config.HOST === '0.0.0.0' ? '127.0.0.1' : config.HOST;
        resolve({
          port,
          host,
          url: `http://${host}:${port}`,
          wsUrl: `ws://${host}:${port}/ws`,
        });
      };

      httpServer.once('error', onError);
      httpServer.once('listening', onListening);
      httpServer.listen(config.PORT, config.HOST);
    });

  let stopping: Promise<void> | null = null;
  const stop = (): Promise<void> => {
    if (stopping) return stopping;
    stopping = (async () => {
      roomManager.shutdown();
      await wsServer.close();
      await new Promise<void>((resolve) => {
        if (!httpServer.listening) {
          resolve();
          return;
        }
        httpServer.close(() => resolve());
      });
      leaderboardRepo.close();
    })();
    return stopping;
  };

  return {
    httpServer,
    wsServer,
    roomManager,
    leaderboardRepo,
    config,
    logger,
    start,
    listen: start,
    stop,
    close: stop,
  };
}

function isExecutedDirectly(): boolean {
  if (!process.argv[1]) return false;
  try {
    return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isExecutedDirectly()) {
  const app = createAppServer();
  app
    .start()
    .then(({ port, url, wsUrl }) => {
      app.logger.info('BLOCKREACH authoritative server listening', {
        port,
        url,
        wsUrl,
        tickRate: app.config.TICK_RATE,
        snapshotRate: app.config.SNAPSHOT_RATE,
      });
    })
    .catch((err) => {
      app.logger.error('Failed to start server', {
        error: err instanceof Error ? err.message : String(err),
      });
      process.exitCode = 1;
    });

  let shuttingDown = false;
  const handleSignal = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.logger.info('Shutting down server', { signal });
    app
      .stop()
      .then(() => {
        app.logger.info('Server shutdown complete');
        process.exit(0);
      })
      .catch((err) => {
        app.logger.error('Error during shutdown', {
          error: err instanceof Error ? err.message : String(err),
        });
        process.exit(1);
      });
  };

  process.on('SIGINT', () => handleSignal('SIGINT'));
  process.on('SIGTERM', () => handleSignal('SIGTERM'));
}
