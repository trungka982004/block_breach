import {
  PROTOCOL_VERSION,
  type ClientMessage,
  type ServerMessage,
} from '../../../shared/src/protocol.js';
import type { LeaderboardEntry, PublicRoomInfo } from '../../../shared/src/types.js';

export type ConnectionMode = 'connecting' | 'online' | 'offline';

export interface TransportStatus {
  mode: ConnectionMode;
  pingMs: number;
  playerId: string | null;
  roomCode: string | null;
  reconnecting: boolean;
  reconnectAttempt: number;
}

type MessageListener = (msg: ServerMessage) => void;
type StatusListener = (status: TransportStatus) => void;

const CONNECT_TIMEOUT_MS = 1200;
const REMOTE_CONNECT_TIMEOUT_MS = 3000;
const PING_INTERVAL_MS = 3000;
const RECONNECT_DELAYS_MS = [2000, 4000, 8000, 12000, 15000];

function getConfiguredServerUrl(): string | null {
  const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
  const raw = meta.env?.VITE_SERVER_URL;
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : null;
}

export class HybridTransport {
  private ws: WebSocket | null = null;
  private mode: ConnectionMode = 'connecting';
  private pingMs = 0;
  private playerId: string | null = null;
  private roomCode: string | null = null;
  private pingTimer: number | null = null;
  private connectTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnecting = false;
  private reconnectAttempt = 0;
  private lastCallsign = 'RUNNER';
  private hadOnlineSession = false;
  private manualDisconnect = false;
  private messageListeners = new Set<MessageListener>();
  private statusListeners = new Set<StatusListener>();

  getStatus(): TransportStatus {
    return {
      mode: this.mode,
      pingMs: this.pingMs,
      playerId: this.playerId,
      roomCode: this.roomCode,
      reconnecting: this.reconnecting,
      reconnectAttempt: this.reconnectAttempt,
    };
  }

  isOnline(): boolean {
    return this.mode === 'online' && this.ws?.readyState === WebSocket.OPEN;
  }

  onMessage(cb: MessageListener): () => void {
    this.messageListeners.add(cb);
    return () => this.messageListeners.delete(cb);
  }

  onStatusChange(cb: StatusListener): () => void {
    this.statusListeners.add(cb);
    cb(this.getStatus());
    return () => this.statusListeners.delete(cb);
  }

  setRoomCode(code: string | null): void {
    this.roomCode = code;
    this.emitStatus();
  }

  private resolveWsUrl(): string | null {
    if (typeof window === 'undefined') return null;
    const configured = getConfiguredServerUrl();
    if (configured) {
      let wsBase = configured;
      if (wsBase.startsWith('https://')) wsBase = `wss://${wsBase.slice(8)}`;
      else if (wsBase.startsWith('http://')) wsBase = `ws://${wsBase.slice(7)}`;
      else if (!wsBase.startsWith('ws://') && !wsBase.startsWith('wss://')) {
        wsBase = `wss://${wsBase}`;
      }
      return wsBase.endsWith('/ws') ? wsBase : `${wsBase}/ws`;
    }
    if (window.location.protocol === 'file:') {
      return null;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  private resolveApiUrl(path: string): string {
    const configured = getConfiguredServerUrl();
    if (!configured) return path;
    let httpBase = configured;
    if (httpBase.startsWith('wss://')) httpBase = `https://${httpBase.slice(6)}`;
    else if (httpBase.startsWith('ws://')) httpBase = `http://${httpBase.slice(5)}`;
    else if (!httpBase.startsWith('http://') && !httpBase.startsWith('https://')) {
      httpBase = `https://${httpBase}`;
    }
    httpBase = httpBase.replace(/\/ws$/, '');
    return `${httpBase}${path}`;
  }

  connect(callsign?: string): Promise<ConnectionMode> {
    this.manualDisconnect = false;
    if (callsign) this.lastCallsign = callsign;
    this.clearReconnectTimer();
    this.disconnect(false);
    const url = this.resolveWsUrl();
    if (!url) {
      this.reconnecting = false;
      this.setMode('offline');
      return Promise.resolve('offline');
    }

    this.setMode('connecting');

    return new Promise<ConnectionMode>(resolve => {
      let settled = false;
      const finish = (result: ConnectionMode) => {
        if (settled) return;
        settled = true;
        if (this.connectTimer !== null) {
          window.clearTimeout(this.connectTimer);
          this.connectTimer = null;
        }
        resolve(result);
      };

      const timeoutMs = getConfiguredServerUrl() ? REMOTE_CONNECT_TIMEOUT_MS : CONNECT_TIMEOUT_MS;
      this.connectTimer = window.setTimeout(() => {
        if (!settled && this.mode !== 'online') {
          this.cleanupSocket();
          this.setMode('offline');
          this.scheduleAutoReconnect();
          finish('offline');
        }
      }, timeoutMs);

      try {
        const ws = new WebSocket(url);
        this.ws = ws;

        ws.addEventListener('open', () => {
          if (settled) {
            ws.close();
            return;
          }
          this.hadOnlineSession = true;
          this.reconnecting = false;
          this.reconnectAttempt = 0;
          this.clearReconnectTimer();
          this.setMode('online');
          this.send({
            v: PROTOCOL_VERSION,
            type: 'hello',
            name: this.lastCallsign || 'RUNNER',
          });
          this.startPingLoop();
          finish('online');
        });

        ws.addEventListener('message', ev => {
          if (typeof ev.data !== 'string') return;
          try {
            const parsed = JSON.parse(ev.data) as ServerMessage;
            if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
              return;
            }
            if (parsed.type === 'welcome') {
              this.playerId = parsed.playerId;
              this.emitStatus();
            } else if (parsed.type === 'room_joined') {
              this.playerId = parsed.playerId;
              this.roomCode = parsed.code;
              this.emitStatus();
            } else if (parsed.type === 'pong') {
              this.pingMs = Math.max(1, Math.round(performance.now() - parsed.ts));
              this.emitStatus();
              return;
            }
            for (const listener of this.messageListeners) {
              listener(parsed);
            }
          } catch {
            // Ignore malformed frames
          }
        });

        ws.addEventListener('error', () => {
          if (!settled) {
            this.cleanupSocket();
            this.setMode('offline');
            finish('offline');
          }
        });

        ws.addEventListener('close', () => {
          this.stopPingLoop();
          if (this.ws === ws) {
            this.ws = null;
          }
          if (!settled) {
            this.setMode('offline');
            this.scheduleAutoReconnect();
            finish('offline');
          } else if (this.mode === 'online') {
            this.roomCode = null;
            this.setMode('offline');
            this.scheduleAutoReconnect();
          }
        });
      } catch {
        this.cleanupSocket();
        this.setMode('offline');
        this.scheduleAutoReconnect();
        finish('offline');
      }
    });
  }

  send(msg: ClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.ws.send(JSON.stringify({ v: PROTOCOL_VERSION, ...msg }));
      return true;
    } catch {
      return false;
    }
  }

  async fetchLeaderboard(): Promise<LeaderboardEntry[]> {
    if (typeof window === 'undefined' || window.location.protocol === 'file:') {
      return [];
    }
    const controller = new AbortController();
    const timeoutMs = getConfiguredServerUrl() ? REMOTE_CONNECT_TIMEOUT_MS : CONNECT_TIMEOUT_MS;
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(this.resolveApiUrl('/api/leaderboard'), { signal: controller.signal });
      if (!res.ok) return [];
      const data = (await res.json()) as { entries?: LeaderboardEntry[] } | LeaderboardEntry[];
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.entries)) return data.entries;
      return [];
    } catch {
      return [];
    } finally {
      window.clearTimeout(timer);
    }
  }

  async fetchPublicRooms(): Promise<PublicRoomInfo[]> {
    if (typeof window === 'undefined' || window.location.protocol === 'file:') {
      return [];
    }
    const controller = new AbortController();
    const timeoutMs = getConfiguredServerUrl() ? REMOTE_CONNECT_TIMEOUT_MS : CONNECT_TIMEOUT_MS;
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(this.resolveApiUrl('/api/rooms'), { signal: controller.signal });
      if (!res.ok) return [];
      const data = (await res.json()) as { rooms?: PublicRoomInfo[] } | PublicRoomInfo[];
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.rooms)) return data.rooms;
      return [];
    } catch {
      return [];
    } finally {
      window.clearTimeout(timer);
    }
  }

  reconnectNow(callsign?: string): Promise<ConnectionMode> {
    this.reconnectAttempt = 0;
    this.reconnecting = true;
    this.emitStatus();
    return this.connect(callsign || this.lastCallsign);
  }

  disconnect(notify = true): void {
    if (notify) {
      this.manualDisconnect = true;
      this.reconnecting = false;
      this.clearReconnectTimer();
    }
    this.stopPingLoop();
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    this.cleanupSocket();
    this.roomCode = null;
    if (notify) {
      this.setMode('offline');
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleAutoReconnect(): void {
    if (typeof window === 'undefined' || this.manualDisconnect) return;
    if (!getConfiguredServerUrl() && !this.hadOnlineSession) return;
    if (this.reconnectAttempt >= RECONNECT_DELAYS_MS.length) {
      if (this.reconnecting) {
        this.reconnecting = false;
        this.emitStatus();
      }
      return;
    }
    if (this.reconnectTimer !== null) return;

    const delay = RECONNECT_DELAYS_MS[this.reconnectAttempt];
    this.reconnectAttempt++;
    this.reconnecting = true;
    this.emitStatus();

    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.isOnline() && !this.manualDisconnect) {
        void this.connect(this.lastCallsign);
      }
    }, delay);
  }

  private cleanupSocket(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    const sendPing = () => {
      this.send({ v: PROTOCOL_VERSION, type: 'ping', ts: performance.now() });
    };
    sendPing();
    this.pingTimer = window.setInterval(sendPing, PING_INTERVAL_MS);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private setMode(next: ConnectionMode): void {
    this.mode = next;
    this.emitStatus();
  }

  private emitStatus(): void {
    const status = this.getStatus();
    for (const cb of this.statusListeners) {
      cb(status);
    }
  }
}
