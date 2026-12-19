import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  SECTORS,
  SIM_TICK_RATE,
} from '../../../shared/src/constants.js';
import type { ServerMessage } from '../../../shared/src/protocol.js';
import { GameSimulation } from '../../../shared/src/simulation.js';
import type {
  GameMode,
  LeaderboardEntry,
  RigId,
  RoomPhase,
  RoomVisibility,
  RunSummary,
  WeaponId,
  WeaponUpgradeStat,
  WorldSnapshot,
} from '../../../shared/src/types.js';
import { SnapshotInterpolator } from '../net/interpolator.js';
import { ClientPredictor } from '../net/predictor.js';
import { HybridTransport } from '../net/transport.js';
import { HudManager } from '../ui/hud.js';
import { ScreensManager } from '../ui/screens.js';
import { AudioEngine, type BgmIntensity } from './audio.js';
import { InputManager } from './input.js';
import { CyberpunkRenderer } from './renderer.js';

const FIXED_DT = 1 / SIM_TICK_RATE;
const INPUT_SEND_INTERVAL_MS = 33;
const LOCAL_LB_KEY = 'blockreach-v2-local-lb';

export class GameController {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly transport = new HybridTransport();
  private readonly interpolator = new SnapshotInterpolator();
  private readonly predictor = new ClientPredictor();
  private readonly audio = new AudioEngine();
  private readonly renderer: CyberpunkRenderer;
  private readonly hud = new HudManager();
  private readonly screens: ScreensManager;
  private readonly input: InputManager;

  private localSim: GameSimulation | null = null;
  private localPlayerId: string | null = null;
  private activeMode: GameMode = 'tournament';
  private activeVisibility: RoomVisibility = 'solo';
  private activeRigId: RigId = 'edgerunner';
  private inMatch = false;
  private lastPhase: RoomPhase = 'lobby';
  private simAccum = 0;
  private prevFrameTime = 0;
  private lastInputSentAt = 0;
  private leaderboard: LeaderboardEntry[] = [];
  private latestSnapshot: WorldSnapshot | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context unavailable');
    }
    this.ctx = ctx;
    this.renderer = new CyberpunkRenderer(canvas);

    this.screens = new ScreensManager({
      onStartSolo: (mode, callsign, rigId) => this.startSolo(mode, callsign, rigId),
      onCreateCoop: (mode, callsign, rigId) => this.createCoop(mode, callsign, rigId),
      onJoinCoop: (code, callsign, rigId) => this.joinCoop(code, callsign, rigId),
      onRefreshRooms: () => void this.refreshPublicRooms(),
      onBuyShopItem: itemId => this.buyShopItem(itemId),
      onUpgradeWeapon: (weaponId, stat) => this.upgradeWeapon(weaponId, stat),
      onNextWave: () => this.nextWave(),
      onResume: () => this.togglePause(),
      onRestart: () => this.restartMatch(),
      onReturnMenu: () => this.returnToMenu(),
    });

    this.input = new InputManager(canvas, {
      screenToArena: (cx, cy) => this.renderer.screenToArena(cx, cy),
      getUnlockedWeapons: () => this.getLocalPlayer()?.unlockedWeapons ?? ['hands'],
      getCurrentWeapon: () => this.getLocalPlayer()?.weaponId ?? 'hands',
      onTogglePause: () => this.togglePause(),
      onContinueShop: () => {
        if (this.inMatch && this.lastPhase === 'shop') {
          this.nextWave();
        }
      },
      onUserGesture: () => this.audio.resume(),
    });

    this.hud.bindWeaponClick(
      id => this.input.selectWeapon(id),
      () => this.input.cycleWeapon(1)
    );
    this.hud.onRetryConnection(() => void this.retryConnection());

    const soundBtn = document.querySelector<HTMLButtonElement>('#soundBtn');
    soundBtn?.addEventListener('click', () => {
      const enabled = this.audio.toggle();
      soundBtn.style.color = enabled ? '#a6b7cc' : '#ff2a85';
    });

    new ResizeObserver(() => this.renderer.resize()).observe(canvas);
  }

  init(): void {
    this.leaderboard = this.loadLocalLeaderboard();
    this.screens.renderStartLeaderboard(this.leaderboard);

    this.transport.onStatusChange(status => {
      this.hud.updateConnection(status);
      this.screens.updateCoopAvailability(status);
    });

    this.transport.onMessage(msg => this.handleServerMessage(msg));

    void this.transport.connect(this.screens.getCallsign()).then(async mode => {
      if (mode === 'online') {
        const [entries] = await Promise.all([
          this.transport.fetchLeaderboard(),
          this.refreshPublicRooms(),
        ]);
        if (entries.length > 0) {
          this.leaderboard = entries;
          this.screens.renderStartLeaderboard(entries);
        }
      }
    });

    this.prevFrameTime = performance.now();
    requestAnimationFrame(t => this.loop(t));
  }

  private getLocalPlayer() {
    if (!this.latestSnapshot) return undefined;
    return (
      this.latestSnapshot.players.find(p => p.id === this.localPlayerId) ??
      this.latestSnapshot.players[0]
    );
  }

  private startSolo(mode: GameMode, callsign: string, rigId: RigId): void {
    this.audio.resume();
    this.activeMode = mode;
    this.activeVisibility = 'solo';
    this.activeRigId = rigId;
    this.renderer.clearVfx();
    this.interpolator.reset();
    this.predictor.reset();
    this.input.resetTransient();
    this.lastPhase = 'lobby';

    const meta = this.screens.getMetaTalents();
    if (this.transport.isOnline()) {
      this.localSim = null;
      this.transport.send({
        type: 'create_room',
        mode,
        visibility: 'solo',
        name: callsign,
        rigId,
        meta,
      });
      return;
    }

    // Offline local fallback (zero error popups)
    this.localSim = new GameSimulation({ mode });
    this.localPlayerId = 'local-1';
    this.localSim.addPlayer(this.localPlayerId, callsign, rigId, meta);
    this.localSim.start(mode);
    this.inMatch = true;
    this.latestSnapshot = this.localSim.getSnapshot();
    this.lastPhase = this.latestSnapshot.phase;
    this.screens.hideAll();
    this.hud.setVisible(true);
    this.hud.toast(
      mode === 'tournament' ? 'SECTOR 01 — BREACH ENGAGED' : 'ENDLESS NIGHTGRID — SURVIVE'
    );
  }

  private createCoop(mode: GameMode, callsign: string, rigId: RigId): void {
    if (!this.transport.isOnline()) {
      this.hud.toast('SERVER OFFLINE — USE SOLO MODE');
      return;
    }
    this.audio.resume();
    this.activeMode = mode;
    this.activeVisibility = 'coop';
    this.activeRigId = rigId;
    this.localSim = null;
    this.renderer.clearVfx();
    this.interpolator.reset();
    this.predictor.reset();
    this.input.resetTransient();
    this.lastPhase = 'lobby';
    this.transport.send({
      type: 'create_room',
      mode,
      visibility: 'coop',
      name: callsign,
      rigId,
      meta: this.screens.getMetaTalents(),
    });
  }

  private joinCoop(code: string, callsign: string, rigId: RigId): void {
    if (!this.transport.isOnline()) {
      this.hud.toast('SERVER OFFLINE — USE SOLO MODE');
      return;
    }
    this.audio.resume();
    this.activeVisibility = 'coop';
    this.activeRigId = rigId;
    this.localSim = null;
    this.renderer.clearVfx();
    this.interpolator.reset();
    this.predictor.reset();
    this.input.resetTransient();
    this.lastPhase = 'lobby';
    this.transport.send({
      type: 'join_room',
      code,
      name: callsign,
      rigId,
      meta: this.screens.getMetaTalents(),
    });
  }

  private async refreshPublicRooms(): Promise<void> {
    if (!this.transport.isOnline()) {
      this.screens.renderPublicRooms([], false);
      return;
    }
    const rooms = await this.transport.fetchPublicRooms();
    this.screens.renderPublicRooms(rooms, true);
  }

  private buyShopItem(itemId: string): void {
    this.audio.resume();
    if (this.localSim && this.localPlayerId) {
      const ok = this.localSim.buyShopItem(this.localPlayerId, itemId);
      if (ok) {
        this.audio.playShopBuy();
        this.latestSnapshot = this.localSim.getSnapshot();
        this.screens.renderShop(this.latestSnapshot, this.localPlayerId);
      }
    } else if (this.transport.isOnline()) {
      this.audio.playShopBuy();
      this.transport.send({ type: 'shop_buy', itemId });
    }
  }

  private upgradeWeapon(weaponId: WeaponId, stat: WeaponUpgradeStat): void {
    this.audio.resume();
    if (this.localSim && this.localPlayerId) {
      const ok = this.localSim.upgradeWeapon(this.localPlayerId, weaponId, stat);
      if (ok) {
        this.audio.playShopBuy();
        this.latestSnapshot = this.localSim.getSnapshot();
        this.screens.renderShop(this.latestSnapshot, this.localPlayerId);
      }
    } else if (this.transport.isOnline()) {
      this.audio.playShopBuy();
      this.transport.send({ type: 'upgrade_weapon', weaponId, stat });
    }
  }

  private nextWave(): void {
    this.audio.resume();
    if (this.localSim && this.localPlayerId) {
      this.localSim.nextWave(this.localPlayerId, true);
      this.latestSnapshot = this.localSim.getSnapshot();
      this.handlePhaseChange(this.latestSnapshot);
    } else if (this.transport.isOnline()) {
      this.transport.send({ type: 'next_wave' });
    }
  }

  private togglePause(): void {
    if (!this.inMatch) return;
    if (this.lastPhase !== 'playing' && this.lastPhase !== 'paused') return;

    if (this.localSim) {
      this.localSim.togglePause();
      this.latestSnapshot = this.localSim.getSnapshot();
      this.handlePhaseChange(this.latestSnapshot);
    } else if (this.transport.isOnline()) {
      if (this.activeVisibility === 'solo') {
        this.transport.send({ type: 'toggle_pause' });
      } else {
        // Co-op pause is local overlay only
        const pauseEl = document.querySelector('#pauseScreen');
        if (pauseEl?.classList.contains('hidden')) {
          this.screens.showPause(true);
        } else {
          this.screens.hidePause();
        }
      }
    }
  }

  private restartMatch(): void {
    this.audio.resume();
    this.renderer.clearVfx();
    this.input.resetTransient();
    if (this.localSim) {
      this.localSim.restart(this.activeMode);
      this.latestSnapshot = this.localSim.getSnapshot();
      this.lastPhase = 'lobby';
      this.screens.hideAll();
      this.hud.setVisible(true);
      this.handlePhaseChange(this.latestSnapshot);
    } else if (this.transport.isOnline()) {
      this.interpolator.reset();
      this.predictor.reset();
      this.lastPhase = 'lobby';
      this.screens.hideAll();
      this.hud.setVisible(true);
      this.transport.send({ type: 'restart' });
    } else {
      this.startSolo(this.activeMode, this.screens.getCallsign(), this.activeRigId);
    }
  }

  private async retryConnection(): Promise<void> {
    const mode = await this.transport.reconnectNow(this.screens.getCallsign());
    if (mode === 'online') {
      this.hud.toast('SERVER LINK RESTORED');
      const [entries] = await Promise.all([
        this.transport.fetchLeaderboard(),
        this.refreshPublicRooms(),
      ]);
      if (entries.length > 0) {
        this.leaderboard = entries;
        this.screens.renderStartLeaderboard(entries);
      }
    } else {
      this.hud.toast('SERVER STILL SLEEPING — RETRYING...');
    }
  }

  private returnToMenu(): void {
    this.inMatch = false;
    this.localSim = null;
    this.latestSnapshot = null;
    this.lastPhase = 'lobby';
    this.interpolator.reset();
    this.predictor.reset();
    this.renderer.clearVfx();
    this.input.resetTransient();
    this.hud.setVisible(false);
    this.screens.showStart();
    this.transport.setRoomCode(null);
    if (this.transport.isOnline()) {
      void this.refreshPublicRooms();
      void this.transport.fetchLeaderboard().then(entries => {
        if (entries.length > 0) {
          this.leaderboard = entries;
          this.screens.renderStartLeaderboard(entries);
        }
      });
    }
  }

  private handleServerMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case 'room_joined':
        this.localPlayerId = msg.playerId;
        this.activeMode = msg.mode;
        this.activeVisibility = msg.visibility;
        this.localSim = null;
        this.inMatch = true;
        this.interpolator.reset();
        this.predictor.reset();
        this.interpolator.push(msg.snapshot);
        this.latestSnapshot = msg.snapshot;
        this.lastPhase = 'lobby';
        this.screens.hideAll();
        this.hud.setVisible(true);
        this.hud.toast(
          msg.visibility === 'coop'
            ? `CO-OP ROOM ${msg.code} LINKED — SHARE CODE`
            : `ROOM ${msg.code} — BREACH ENGAGED`,
          3.2
        );
        this.handlePhaseChange(msg.snapshot);
        break;

      case 'snapshot':
        this.interpolator.push(msg.snapshot);
        this.latestSnapshot = msg.snapshot;
        if (msg.snapshot.phase === 'playing' && this.localPlayerId) {
          const srvPlayer = msg.snapshot.players.find(pl => pl.id === this.localPlayerId);
          if (srvPlayer) {
            this.predictor.syncFromServer(srvPlayer, msg.snapshot.obstacles);
          }
        } else {
          this.predictor.reset();
        }
        if (msg.events && msg.events.length > 0) {
          this.audio.handleEvents(msg.events);
          this.renderer.ingestEvents(msg.events, msg.snapshot);
        }
        this.handlePhaseChange(msg.snapshot);
        if (msg.snapshot.phase === 'shop') {
          this.screens.renderShop(msg.snapshot, this.localPlayerId);
        }
        break;

      case 'events':
        this.audio.handleEvents(msg.events);
        this.renderer.ingestEvents(msg.events, this.latestSnapshot);
        break;

      case 'run_over':
        this.leaderboard = msg.leaderboard;
        this.screens.awardShards(msg.summary.shardsEarned || 0);
        this.screens.renderStartLeaderboard(this.leaderboard);
        this.screens.renderGameOver(msg.summary, this.leaderboard);
        this.hud.setVisible(false);
        break;

      case 'leaderboard':
        this.leaderboard = msg.entries;
        this.screens.renderStartLeaderboard(this.leaderboard);
        break;

      case 'error':
        this.hud.toast(msg.message, 2.8);
        break;
    }
  }

  private handlePhaseChange(snapshot: WorldSnapshot): void {
    const phase = snapshot.phase;
    if (phase === this.lastPhase) return;
    this.lastPhase = phase;

    if (phase === 'playing') {
      this.screens.hideAll();
      this.hud.setVisible(true);
      const total = snapshot.totalSectors || SECTORS.length;
      this.hud.toast(
        snapshot.mode === 'tournament'
          ? `SECTOR ${String(snapshot.wave).padStart(2, '0')}/${String(total).padStart(2, '0')} — ${snapshot.sectorName}`
          : `WAVE ${String(snapshot.wave).padStart(2, '0')} — INCOMING`
      );
    } else if (phase === 'shop') {
      this.screens.hidePause();
      this.screens.renderShop(snapshot, this.localPlayerId);
    } else if (phase === 'paused') {
      this.screens.showPause(this.activeVisibility === 'coop');
    } else if (phase === 'over' || phase === 'victory') {
      this.hud.setVisible(false);
      if (this.localSim) {
        const summary = this.localSim.getRunSummary();
        this.screens.awardShards(summary.shardsEarned || 0);
        this.recordLocalRun(summary);
        this.screens.renderGameOver(summary, this.leaderboard);
      }
    }
  }

  private loop(now: number): void {
    const dt = Math.min(0.05, Math.max(0, (now - this.prevFrameTime) / 1000));
    this.prevFrameTime = now;

    this.hud.tick(dt);
    this.renderer.updateVfx(dt);

    let renderSnapshot: WorldSnapshot | null = null;

    if (this.inMatch) {
      if (this.localSim && this.localPlayerId) {
        this.stepOfflineSim(dt);
        renderSnapshot = this.localSim.getSnapshot();
        this.latestSnapshot = renderSnapshot;
      } else {
        this.predictor.tickVisualSmoothing(dt);
        renderSnapshot = this.interpolator.sample(now) ?? this.latestSnapshot;
        if (renderSnapshot && renderSnapshot.phase === 'playing') {
          this.sendOnlineInput(now, renderSnapshot);
          const pose = this.predictor.getPredictedPose();
          if (pose && this.localPlayerId) {
            renderSnapshot = {
              ...renderSnapshot,
              players: renderSnapshot.players.map(pl =>
                pl.id === this.localPlayerId
                  ? {
                      ...pl,
                      x: pose.x,
                      y: pose.y,
                      angle: pose.angle,
                      walk: pose.walk,
                      moving: pose.moving,
                    }
                  : pl
              ),
            };
          }
        }
      }

      if (renderSnapshot) {
        this.hud.sync(renderSnapshot, this.localPlayerId, this.transport.getStatus().roomCode);
      }
    }

    this.syncAdaptiveBgm(renderSnapshot);
    this.renderer.render(this.ctx, renderSnapshot, this.localPlayerId);
    requestAnimationFrame(t => this.loop(t));
  }

  private syncAdaptiveBgm(snapshot: WorldSnapshot | null): void {
    let desired: BgmIntensity = 'menu';
    if (this.inMatch && snapshot && snapshot.phase === 'playing') {
      const localPlayer =
        snapshot.players.find(p => p.id === this.localPlayerId) ?? snapshot.players[0];
      if (localPlayer && localPlayer.overdrive > 0) {
        desired = 'overdrive';
      } else if (snapshot.enemies.some(e => e.type === 'boss' || e.type === 'apex')) {
        desired = 'boss';
      } else {
        desired = 'combat';
      }
    }
    this.audio.setBgmIntensity(desired);
  }

  private stepOfflineSim(dt: number): void {
    if (!this.localSim || !this.localPlayerId) return;
    const snapBefore = this.localSim.getSnapshot();
    if (snapBefore.phase !== 'playing') return;

    const p = snapBefore.players.find(pl => pl.id === this.localPlayerId);
    const pos = p ? { x: p.x, y: p.y } : { x: ARENA_WIDTH * 0.5, y: ARENA_HEIGHT * 0.5 };
    const cmd = this.input.sampleCommand(pos);
    this.localSim.applyInput(this.localPlayerId, cmd);

    this.simAccum = Math.min(0.1, this.simAccum + dt);
    while (this.simAccum >= FIXED_DT) {
      const events = this.localSim.step(FIXED_DT);
      if (events.length > 0) {
        const cur = this.localSim.getSnapshot();
        this.audio.handleEvents(events);
        this.renderer.ingestEvents(events, cur);
      }
      this.simAccum -= FIXED_DT;
      const post = this.localSim.getSnapshot();
      if (post.phase !== 'playing') {
        this.handlePhaseChange(post);
        break;
      }
    }
  }

  private sendOnlineInput(now: number, snapshot: WorldSnapshot): void {
    if (!this.transport.isOnline()) return;
    const p =
      snapshot.players.find(pl => pl.id === this.localPlayerId) ?? snapshot.players[0];
    const pose = this.predictor.getPredictedPose();
    const pos = pose
      ? { x: pose.x, y: pose.y }
      : p
        ? { x: p.x, y: p.y }
        : { x: ARENA_WIDTH * 0.5, y: ARENA_HEIGHT * 0.5 };

    const elapsedMs = now - this.lastInputSentAt;
    if (elapsedMs < INPUT_SEND_INTERVAL_MS) return;

    const cmd = this.input.sampleCommand(pos);
    const stepDt = Math.min(0.05, Math.max(FIXED_DT, elapsedMs / 1000));
    this.lastInputSentAt = now;

    if (p) {
      this.predictor.predictInput(cmd, stepDt, snapshot.obstacles, p);
    }
    this.transport.send({ type: 'input', cmd });
  }

  private loadLocalLeaderboard(): LeaderboardEntry[] {
    try {
      const raw = localStorage.getItem(LOCAL_LB_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as LeaderboardEntry[]) : [];
    } catch {
      return [];
    }
  }

  private recordLocalRun(summary: RunSummary): void {
    const entry: LeaderboardEntry = {
      id: `local-${Date.now()}`,
      name: summary.players[0]?.name || this.screens.getCallsign(),
      mode: summary.mode,
      wave: summary.wave,
      kills: summary.kills,
      score: summary.score,
      durationSec: Math.round(summary.durationSec * 10) / 10,
      players: summary.players.length,
      createdAt: new Date().toISOString(),
    };
    const merged = [...this.loadLocalLeaderboard(), entry]
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);
    this.leaderboard = merged;
    try {
      localStorage.setItem(LOCAL_LB_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage quota errors
    }
    this.screens.renderStartLeaderboard(this.leaderboard);
  }
}
