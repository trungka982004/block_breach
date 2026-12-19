import {
  DEFAULT_META_TALENTS,
  META_TALENTS,
  SHOP_ITEMS,
  WEAPON_MAP,
  WEAPON_MOD_MAX_TIER,
  metaTalentCost,
  shopCost,
  weaponUpgradeCost,
} from '../../../shared/src/constants.js';
import type {
  GameMode,
  LeaderboardEntry,
  MetaTalentId,
  MetaTalents,
  PlayerState,
  PublicRoomInfo,
  RigId,
  RunSummary,
  WeaponId,
  WeaponUpgradeStat,
  WorldSnapshot,
} from '../../../shared/src/types.js';
import type { TransportStatus } from '../net/transport.js';

function $<T extends HTMLElement>(selector: string): T | null {
  return document.querySelector<T>(selector);
}

export interface ScreenCallbacks {
  onStartSolo: (mode: GameMode, callsign: string, rigId: RigId) => void;
  onCreateCoop: (mode: GameMode, callsign: string, rigId: RigId) => void;
  onJoinCoop: (code: string, callsign: string, rigId: RigId) => void;
  onRefreshRooms: () => void;
  onBuyShopItem: (itemId: string) => void;
  onUpgradeWeapon: (weaponId: WeaponId, stat: WeaponUpgradeStat) => void;
  onNextWave: () => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnMenu: () => void;
}

const CALLSIGN_STORAGE_KEY = 'blockreach-callsign';
const RIG_STORAGE_KEY = 'blockreach-rig';
const SHARDS_STORAGE_KEY = 'blockreach-v2-shards';
const META_STORAGE_KEY = 'blockreach-v2-meta';
const VALID_RIGS = new Set<RigId>(['edgerunner', 'vanguard', 'netrunner']);
const META_TALENT_ORDER: readonly MetaTalentId[] = ['vitality', 'firepower', 'greed', 'surge'];

export class ScreensManager {
  private readonly startScreen = $('#startScreen');
  private readonly shopScreen = $('#shopScreen');
  private readonly pauseScreen = $('#pauseScreen');
  private readonly gameOverScreen = $('#gameOverScreen');

  private readonly callsignInput = $<HTMLInputElement>('#callsignInput');
  private readonly rigSelector = $('#rigSelector');
  private readonly coopModeSelect = $<HTMLSelectElement>('#coopModeSelect');
  private readonly roomCodeInput = $<HTMLInputElement>('#roomCodeInput');
  private readonly coopStatusHint = $('#coopStatusHint');
  private readonly createCoopBtn = $<HTMLButtonElement>('#createCoopBtn');
  private readonly joinCoopBtn = $<HTMLButtonElement>('#joinCoopBtn');
  private readonly refreshRoomsBtn = $<HTMLButtonElement>('#refreshRoomsBtn');
  private readonly publicRoomsList = $('#publicRoomsList');
  private readonly startLeaderboard = $('#startLeaderboard');
  private readonly lbSourceTag = $('#lbSourceTag');
  private readonly shardBalanceEl = $('#shardBalance');
  private readonly metaTalentGrid = $('#metaTalentGrid');
  private readonly shardsEarnedText = $('#shardsEarnedText');
  private selectedRig: RigId = 'edgerunner';
  private shards = 0;
  private metaTalents: MetaTalents = { ...DEFAULT_META_TALENTS };
  private lastOnline = false;
  private cachedRooms: PublicRoomInfo[] = [];

  private readonly shopCash = $('#shopCash');
  private readonly shopGrid = $('#shopGrid');
  private readonly weaponModGrid = $('#weaponModGrid');
  private readonly shopReadyStatus = $('#shopReadyStatus');
  private readonly continueBtnLabel = $('#continueBtnLabel');

  private readonly pauseNote = $('#pauseNote');

  private readonly overEyebrow = $('#overEyebrow');
  private readonly overTitle = $('#overTitle');
  private readonly runSummary = $('#runSummary');
  private readonly telemetryGrid = $('#telemetryGrid');
  private readonly overLeaderboard = $('#overLeaderboard');
  private lastShopSignature = '';

  constructor(private readonly callbacks: ScreenCallbacks) {
    const saved = localStorage.getItem(CALLSIGN_STORAGE_KEY);
    if (saved && this.callsignInput) {
      this.callsignInput.value = saved;
    }
    const savedRig = localStorage.getItem(RIG_STORAGE_KEY) as RigId | null;
    if (savedRig && VALID_RIGS.has(savedRig)) {
      this.selectedRig = savedRig;
    }
    this.loadMetaProgression();
    this.syncRigButtons();
    this.renderCyberLab();
    this.bindEvents();
  }

  getMetaTalents(): MetaTalents {
    return { ...this.metaTalents };
  }

  awardShards(amount: number): void {
    const add = Math.max(0, Math.floor(amount));
    if (add <= 0) return;
    this.shards += add;
    this.saveMetaProgression();
    this.renderCyberLab();
  }

  private loadMetaProgression(): void {
    try {
      const rawShards = Number(localStorage.getItem(SHARDS_STORAGE_KEY) || 0);
      this.shards = Number.isFinite(rawShards) && rawShards > 0 ? Math.floor(rawShards) : 0;
      const rawMeta = localStorage.getItem(META_STORAGE_KEY);
      if (rawMeta) {
        const parsed = JSON.parse(rawMeta) as Partial<Record<MetaTalentId, unknown>>;
        for (const id of META_TALENT_ORDER) {
          const val = Number(parsed[id] ?? 0);
          this.metaTalents[id] = Number.isFinite(val)
            ? Math.max(0, Math.min(META_TALENTS[id].maxTier, Math.floor(val)))
            : 0;
        }
      }
    } catch {
      this.shards = 0;
      this.metaTalents = { ...DEFAULT_META_TALENTS };
    }
  }

  private saveMetaProgression(): void {
    try {
      localStorage.setItem(SHARDS_STORAGE_KEY, String(this.shards));
      localStorage.setItem(META_STORAGE_KEY, JSON.stringify(this.metaTalents));
    } catch {
      // Ignore storage quota errors
    }
  }

  private upgradeMetaTalent(id: MetaTalentId): void {
    const def = META_TALENTS[id];
    const tier = this.metaTalents[id] || 0;
    if (tier >= def.maxTier) return;
    const cost = metaTalentCost(id, tier);
    if (this.shards < cost) return;
    this.shards -= cost;
    this.metaTalents[id] = tier + 1;
    this.saveMetaProgression();
    this.renderCyberLab();
  }

  private renderCyberLab(): void {
    if (this.shardBalanceEl) {
      this.shardBalanceEl.textContent = String(this.shards);
    }
    if (!this.metaTalentGrid) return;
    this.metaTalentGrid.innerHTML = META_TALENT_ORDER.map(id => {
      const def = META_TALENTS[id];
      const tier = this.metaTalents[id] || 0;
      const maxed = tier >= def.maxTier;
      const cost = metaTalentCost(id, tier);
      const disabled = maxed || this.shards < cost ? 'disabled' : '';
      const label = maxed ? 'MAXED' : `◈ ${cost} · UPGRADE`;
      return `
        <div class="talent-item">
          <div class="talent-top"><strong>${def.name}</strong><span class="talent-lvl">LV ${tier}/${def.maxTier}</span></div>
          <span class="talent-desc">${def.desc}</span>
          <button type="button" class="talent-btn" data-meta-talent="${id}" ${disabled}>${label}</button>
        </div>
      `;
    }).join('');
  }

  getCallsign(): string {
    const val = (this.callsignInput?.value || 'RUNNER').trim().toUpperCase().slice(0, 16) || 'RUNNER';
    localStorage.setItem(CALLSIGN_STORAGE_KEY, val);
    return val;
  }

  getRigId(): RigId {
    return this.selectedRig;
  }

  private setRigId(rigId: RigId): void {
    if (!VALID_RIGS.has(rigId)) return;
    this.selectedRig = rigId;
    localStorage.setItem(RIG_STORAGE_KEY, rigId);
    this.syncRigButtons();
  }

  private syncRigButtons(): void {
    if (!this.rigSelector) return;
    for (const btn of Array.from(this.rigSelector.querySelectorAll<HTMLElement>('[data-rig]'))) {
      btn.classList.toggle('active', btn.dataset.rig === this.selectedRig);
    }
  }

  private bindEvents(): void {
    this.rigSelector?.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest<HTMLElement>('[data-rig]');
      const rig = btn?.dataset.rig as RigId | undefined;
      if (rig && VALID_RIGS.has(rig)) {
        this.setRigId(rig);
      }
    });

    $('#startSoloBtn')?.addEventListener('click', () => {
      this.callbacks.onStartSolo('tournament', this.getCallsign(), this.getRigId());
    });

    $('#startEndlessBtn')?.addEventListener('click', () => {
      this.callbacks.onStartSolo('endless', this.getCallsign(), this.getRigId());
    });

    this.createCoopBtn?.addEventListener('click', () => {
      const mode = (this.coopModeSelect?.value as GameMode) || 'tournament';
      this.callbacks.onCreateCoop(mode, this.getCallsign(), this.getRigId());
    });

    this.joinCoopBtn?.addEventListener('click', () => {
      const code = (this.roomCodeInput?.value || '').trim().toUpperCase();
      if (code.length >= 4) {
        this.callbacks.onJoinCoop(code, this.getCallsign(), this.getRigId());
      }
    });

    this.roomCodeInput?.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const code = (this.roomCodeInput?.value || '').trim().toUpperCase();
        if (code.length >= 4) {
          this.callbacks.onJoinCoop(code, this.getCallsign(), this.getRigId());
        }
      }
    });

    this.refreshRoomsBtn?.addEventListener('click', () => {
      this.callbacks.onRefreshRooms();
    });

    this.publicRoomsList?.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>('button[data-join-room]');
      if (!btn || btn.disabled) return;
      const code = btn.dataset.joinRoom;
      if (code) {
        this.callbacks.onJoinCoop(code, this.getCallsign(), this.getRigId());
      }
    });

    this.metaTalentGrid?.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>('button[data-meta-talent]');
      if (!btn || btn.disabled) return;
      const id = btn.dataset.metaTalent as MetaTalentId | undefined;
      if (id && META_TALENTS[id]) {
        this.upgradeMetaTalent(id);
      }
    });

    $('#continueBtn')?.addEventListener('click', () => this.callbacks.onNextWave());
    $('#resumeBtn')?.addEventListener('click', () => this.callbacks.onResume());
    $('#restartBtn')?.addEventListener('click', () => this.callbacks.onRestart());
    $('#pauseMenuBtn')?.addEventListener('click', () => this.callbacks.onReturnMenu());
    $('#againBtn')?.addEventListener('click', () => this.callbacks.onRestart());
    $('#menuBtn')?.addEventListener('click', () => this.callbacks.onReturnMenu());

    this.shopGrid?.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>('button[data-buy-item]');
      if (!btn || btn.disabled) return;
      const itemId = btn.dataset.buyItem;
      if (itemId) {
        this.callbacks.onBuyShopItem(itemId);
      }
    });

    this.weaponModGrid?.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>('button[data-mod-weapon][data-mod-stat]');
      if (!btn || btn.disabled) return;
      const weaponId = btn.dataset.modWeapon as WeaponId | undefined;
      const stat = btn.dataset.modStat as WeaponUpgradeStat | undefined;
      if (weaponId && stat) {
        this.callbacks.onUpgradeWeapon(weaponId, stat);
      }
    });
  }

  updateCoopAvailability(status: TransportStatus): void {
    const online = status.mode === 'online';
    this.lastOnline = online;
    if (this.createCoopBtn) this.createCoopBtn.disabled = !online;
    if (this.joinCoopBtn) this.joinCoopBtn.disabled = !online;
    if (this.roomCodeInput) this.roomCodeInput.disabled = !online;
    if (this.refreshRoomsBtn) this.refreshRoomsBtn.disabled = !online;
    if (this.coopStatusHint) {
      this.coopStatusHint.textContent = online
        ? 'SERVER LINK ACTIVE'
        : 'OFFLINE · START SERVER FOR CO-OP';
    }
    if (this.lbSourceTag) {
      this.lbSourceTag.textContent = online ? 'SERVER' : 'LOCAL';
    }
    this.renderPublicRooms(online ? this.cachedRooms : [], online);
  }

  renderPublicRooms(rooms: PublicRoomInfo[], online = this.lastOnline): void {
    this.cachedRooms = rooms;
    if (!this.publicRoomsList) return;
    if (!online) {
      this.publicRoomsList.innerHTML = '<div class="lb-empty">SERVER OFFLINE — CO-OP UNAVAILABLE</div>';
      return;
    }
    if (rooms.length === 0) {
      this.publicRoomsList.innerHTML = '<div class="lb-empty">NO OPEN CO-OP ROOMS · CREATE ONE</div>';
      return;
    }
    this.publicRoomsList.innerHTML = rooms
      .map(
        r => `
          <div class="room-row">
            <span class="room-code">${escapeHtml(r.code)}</span>
            <span class="room-meta">${escapeHtml(r.hostName)} · ${r.mode === 'tournament' ? `S${r.wave}` : `W${r.wave}`}</span>
            <span class="room-slots">${r.players}/${r.maxPlayers}</span>
            <button type="button" class="room-join-btn" data-join-room="${escapeHtml(r.code)}" ${!online ? 'disabled' : ''}>JOIN</button>
          </div>
        `
      )
      .join('');
  }

  showStart(): void {
    this.lastShopSignature = '';
    this.startScreen?.classList.remove('hidden');
    this.shopScreen?.classList.add('hidden');
    this.pauseScreen?.classList.add('hidden');
    this.gameOverScreen?.classList.add('hidden');
  }

  hideAll(): void {
    this.lastShopSignature = '';
    this.startScreen?.classList.add('hidden');
    this.shopScreen?.classList.add('hidden');
    this.pauseScreen?.classList.add('hidden');
    this.gameOverScreen?.classList.add('hidden');
  }

  showPause(isCoop: boolean): void {
    this.pauseScreen?.classList.remove('hidden');
    if (this.pauseNote) {
      this.pauseNote.textContent = isCoop
        ? 'Co-op matches stay live on the server. Resume to rejoin combat.'
        : 'Take a breather. The Nightgrid waits.';
    }
  }

  hidePause(): void {
    this.pauseScreen?.classList.add('hidden');
  }

  renderShop(snapshot: WorldSnapshot, localPlayerId: string | null): void {
    const player: PlayerState | undefined =
      snapshot.players.find(p => p.id === localPlayerId) ?? snapshot.players[0];
    if (!player) return;

    const wasHidden = this.shopScreen?.classList.contains('hidden') ?? false;
    this.shopScreen?.classList.remove('hidden');

    const readySig = snapshot.players.map(p => (p.ready ? '1' : '0')).join('');
    const shopSignature = [
      Math.floor(player.cash),
      snapshot.wave,
      player.unlockedWeapons.join(','),
      JSON.stringify(player.shopTiers),
      JSON.stringify(player.weaponUpgrades),
      readySig,
    ].join('|');

    if (!wasHidden && shopSignature === this.lastShopSignature) {
      return;
    }
    this.lastShopSignature = shopSignature;

    if (this.shopCash) {
      this.shopCash.textContent = String(Math.floor(player.cash));
    }

    if (this.shopGrid) {
      this.shopGrid.innerHTML = SHOP_ITEMS.map(item => {
        const tier = player.shopTiers[item.id] || 0;
        const ownedWeapon =
          !item.repeatable && (tier > 0 || player.unlockedWeapons.includes(item.id as WeaponId));
        const cost = shopCost(item, tier);
        const val = item.val ? item.val(tier) : 0;
        const title = item.repeatable && tier > 0 ? `${item.name} · LV ${tier + 1}` : item.name;
        const disabled = ownedWeapon || player.cash < cost ? 'disabled' : '';
        const label = ownedWeapon ? 'INSTALLED' : `¢ ${cost} · ${tier > 0 ? 'UPGRADE' : 'BUY'}`;
        return `<article class="shop-item"><span class="item-icon">${item.icon}</span><strong>${title}</strong><p>${item.desc(val)}</p><button type="button" data-buy-item="${item.id}" ${disabled}>${label}</button></article>`;
      }).join('');
    }

    if (this.weaponModGrid) {
      const guns = player.unlockedWeapons.filter(w => w !== 'hands');
      if (guns.length === 0) {
        this.weaponModGrid.innerHTML =
          '<div class="lb-empty">UNLOCK A FIREARM TO INSTALL WEAPON MODS</div>';
      } else {
        const stats: { key: WeaponUpgradeStat; label: string }[] = [
          { key: 'damage', label: 'DMG' },
          { key: 'rate', label: 'SPD' },
          { key: 'mag', label: 'MAG' },
        ];
        this.weaponModGrid.innerHTML = guns
          .map(wid => {
            const wDef = WEAPON_MAP[wid];
            const mod = player.weaponUpgrades[wid] || { damage: 0, rate: 0, mag: 0 };
            const btns = stats
              .map(st => {
                const tier = mod[st.key] || 0;
                const maxed = tier >= WEAPON_MOD_MAX_TIER;
                const cost = weaponUpgradeCost(tier);
                const disabled = maxed || player.cash < cost ? 'disabled' : '';
                const text = maxed ? `${st.label} MAX` : `${st.label} +${tier + 1} (¢${cost})`;
                return `<button type="button" class="mod-btn" data-mod-weapon="${wid}" data-mod-stat="${st.key}" ${disabled}>${text}</button>`;
              })
              .join('');
            return `<div class="mod-card"><div class="mod-card-title">${wDef.name}</div><div class="mod-btn-row">${btns}</div></div>`;
          })
          .join('');
      }
    }

    const isCoop = snapshot.players.length > 1;
    const readyCount = snapshot.players.filter(p => p.ready).length;
    if (this.shopReadyStatus) {
      this.shopReadyStatus.textContent = isCoop
        ? `SQUAD READY: ${readyCount} / ${snapshot.players.length}`
        : 'PRESS ENTER WHEN READY';
    }
    if (this.continueBtnLabel) {
      this.continueBtnLabel.textContent = isCoop
        ? player.ready
          ? 'WAITING FOR SQUAD...'
          : 'READY FOR NEXT SECTOR'
        : 'START NEXT SECTOR';
    }
  }

  hideShop(): void {
    this.lastShopSignature = '';
    this.shopScreen?.classList.add('hidden');
  }

  renderGameOver(summary: RunSummary, leaderboard: LeaderboardEntry[]): void {
    this.lastShopSignature = '';
    this.shopScreen?.classList.add('hidden');
    this.pauseScreen?.classList.add('hidden');
    this.gameOverScreen?.classList.remove('hidden');

    if (this.overEyebrow) {
      this.overEyebrow.textContent = summary.victory ? 'NIGHTGRID CONQUERED' : 'FLATLINED';
    }
    if (this.overTitle) {
      this.overTitle.innerHTML = summary.victory
        ? 'SECTORS 1–10 <span>CLEARED.</span>'
        : 'BREACH <span>TERMINATED.</span>';
    }
    if (this.runSummary) {
      this.runSummary.textContent = summary.victory
        ? `All sectors cleared in ${summary.durationSec.toFixed(1)}s with ${summary.kills} hostiles eliminated · Score ${summary.score}.`
        : `Reached ${summary.mode === 'tournament' ? `Sector ${String(summary.wave).padStart(2, '0')}` : `Wave ${summary.wave}`} with ${summary.kills} kills · Score ${summary.score}.`;
    }
    if (this.shardsEarnedText) {
      const earned = Math.max(0, Math.floor(summary.shardsEarned || 0));
      this.shardsEarnedText.textContent = `DATA SHARDS EARNED: +${earned}`;
    }

    if (this.telemetryGrid) {
      const st = summary.stats;
      const acc = st.shots ? Math.round((st.hits / st.shots) * 100) : 0;
      const dps = summary.durationSec > 0 ? (st.dmgDealt / summary.durationSec).toFixed(1) : '0.0';
      const items: [string, string, boolean][] = [
        ['SCORE', String(summary.score), true],
        ['DURATION', `${summary.durationSec.toFixed(1)}s`, false],
        ['TOTAL KILLS', String(summary.kills), true],
        ['ACCURACY', `${acc}% (${st.hits}/${st.shots})`, false],
        ['EFFECTIVE DPS', `${dps} / s`, true],
        ['MAX STREAK', `x${st.maxCombo}`, false],
        ['OVERDRIVES / BRL', `${st.overdrivesUsed} / ${st.barrelsDetonated}`, false],
        ['DMG DEALT / TAKEN', `${Math.round(st.dmgDealt)} / ${Math.round(st.dmgTaken)}`, false],
        ['BOSSES / UPGRADES', `${st.bossesDefeated} / ${st.upgrades}`, false],
      ];
      this.telemetryGrid.innerHTML = items
        .map(([k, v, accent]) => `<div class="tele-box"><span>${k}</span><b class="${accent ? 'accent' : ''}">${v}</b></div>`)
        .join('');
    }

    this.renderLeaderboardInto(this.overLeaderboard, leaderboard.slice(0, 6));
  }

  renderStartLeaderboard(entries: LeaderboardEntry[]): void {
    this.renderLeaderboardInto(this.startLeaderboard, entries.slice(0, 8));
  }

  private renderLeaderboardInto(container: HTMLElement | null, entries: LeaderboardEntry[]): void {
    if (!container) return;
    if (entries.length === 0) {
      container.innerHTML = '<div class="lb-empty">NO RUNS RECORDED YET</div>';
      return;
    }
    container.innerHTML = entries
      .map(
        (entry, idx) => `
          <div class="lb-row">
            <span class="lb-rank">#${idx + 1}</span>
            <span class="lb-name">${escapeHtml(entry.name)}</span>
            <span class="lb-meta">${entry.mode === 'tournament' ? `S${entry.wave}` : `W${entry.wave}`} · ${entry.kills}K${entry.players > 1 ? ` · ${entry.players}P` : ''}</span>
            <span class="lb-score">${entry.score}</span>
          </div>
        `
      )
      .join('');
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
