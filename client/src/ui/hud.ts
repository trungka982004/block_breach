import { SECTORS, WEAPON_MAP, WEAPONS } from '../../../shared/src/constants.js';
import type { PlayerState, WeaponId, WorldSnapshot } from '../../../shared/src/types.js';
import type { TransportStatus } from '../net/transport.js';

function $<T extends HTMLElement>(selector: string): T | null {
  return document.querySelector<T>(selector);
}

export class HudManager {
  private readonly gameFrame = $('#gameFrame');
  private readonly hudTop = $('#hudTop');
  private readonly hudBottom = $('#hudBottom');
  private readonly healthFill = $('#healthFill');
  private readonly healthText = $('#healthText');
  private readonly levelText = $('#levelText');
  private readonly xpFill = $('#xpFill');
  private readonly waveLabel = $('#waveLabel');
  private readonly waveText = $('#waveText');
  private readonly waveSub = $('#waveSub');
  private readonly cashText = $('#cashText');
  private readonly squadStrip = $('#squadStrip');
  private readonly weaponCard = $('#weaponCard');
  private readonly weaponName = $('#weaponName');
  private readonly weaponStats = $('#weaponStats');
  private readonly ammoText = $('#ammoText');
  private readonly weaponSlots = $('#weaponSlots');
  private readonly staminaFill = $('#staminaFill');
  private readonly staminaText = $('#staminaText');
  private readonly overdriveCard = $('#overdriveCard');
  private readonly energyFill = $('#energyFill');
  private readonly energyText = $('#energyText');
  private readonly overdriveHint = $('#overdriveHint');
  private readonly objectiveText = $('#objectiveText');
  private readonly bossHud = $('#bossHud');
  private readonly bossName = $('#bossName');
  private readonly bossHpFill = $('#bossHpFill');
  private readonly bossHpText = $('#bossHpText');
  private readonly comboBadge = $('#comboBadge');
  private readonly comboText = $('#comboText');
  private readonly toastEl = $('#toast');
  private readonly connPill = $('#connPill');
  private readonly connText = $('#connText');
  private readonly retryConnBtn = $<HTMLButtonElement>('#retryConnBtn');
  private readonly topMetaText = $('#topMetaText');

  private toastTimer = 0;

  onRetryConnection(cb: () => void): void {
    this.retryConnBtn?.addEventListener('click', cb);
  }

  bindWeaponClick(onSelect: (id: WeaponId) => void, onCycle: () => void): void {
    this.weaponCard?.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      const slot = target?.closest<HTMLElement>('[data-w]');
      if (slot && slot.dataset.w) {
        onSelect(slot.dataset.w as WeaponId);
      } else {
        onCycle();
      }
    });
  }

  setVisible(visible: boolean): void {
    this.hudTop?.classList.toggle('hidden', !visible);
    this.hudBottom?.classList.toggle('hidden', !visible);
    if (!visible) {
      this.bossHud?.classList.add('hidden');
      this.comboBadge?.classList.add('hidden');
      this.gameFrame?.classList.remove('overdrive-active');
    }
  }

  updateConnection(status: TransportStatus): void {
    if (!this.connPill || !this.connText) return;
    this.connPill.classList.remove('online', 'offline', 'waking');
    if (status.mode === 'online') {
      this.connPill.classList.add('online');
      const parts = ['ONLINE'];
      if (status.pingMs > 0) parts.push(`${status.pingMs}ms`);
      if (status.roomCode) parts.push(`ROOM ${status.roomCode}`);
      this.connText.textContent = parts.join(' · ');
      this.retryConnBtn?.classList.add('hidden');
    } else if (status.reconnecting) {
      this.connPill.classList.add('waking');
      this.connText.textContent = `WAKING SERVER (${status.reconnectAttempt})...`;
      this.retryConnBtn?.classList.add('hidden');
    } else if (status.mode === 'connecting') {
      this.connText.textContent = 'LINKING...';
      this.retryConnBtn?.classList.add('hidden');
    } else {
      this.connPill.classList.add('offline');
      this.connText.textContent = 'OFFLINE LOCAL';
      this.retryConnBtn?.classList.remove('hidden');
    }
  }

  toast(msg: string, duration = 2.2): void {
    if (!this.toastEl) return;
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove('hidden');
    this.toastTimer = duration;
  }

  tick(dt: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastEl?.classList.add('hidden');
      }
    }
  }

  sync(snapshot: WorldSnapshot, localPlayerId: string | null, roomCode: string | null): void {
    const p: PlayerState | undefined =
      snapshot.players.find(pl => pl.id === localPlayerId) ?? snapshot.players[0];
    if (!p) return;

    // Vitals
    if (this.healthFill) {
      this.healthFill.style.width = `${Math.max(0, (p.hp / Math.max(1, p.maxHp)) * 100)}%`;
    }
    if (this.healthText) {
      this.healthText.textContent = String(Math.ceil(Math.max(0, p.hp)));
    }
    if (this.levelText) {
      this.levelText.textContent = `LVL ${String(p.level).padStart(2, '0')}`;
    }
    if (this.xpFill) {
      this.xpFill.style.width = `${Math.min(100, (p.xp / Math.max(1, p.xpNext)) * 100)}%`;
    }

    // Wave / Sector
    const isTourney = snapshot.mode === 'tournament';
    const totalSectors = snapshot.totalSectors || SECTORS.length;
    if (this.waveLabel) {
      this.waveLabel.textContent = isTourney ? 'SECTOR' : 'WAVE';
    }
    if (this.waveText) {
      this.waveText.textContent = isTourney
        ? `${String(snapshot.wave).padStart(2, '0')}/${String(totalSectors).padStart(2, '0')}`
        : String(snapshot.wave).padStart(2, '0');
    }
    if (this.waveSub) {
      this.waveSub.textContent = snapshot.sectorName || (isTourney ? 'BREACH' : 'ENDLESS');
    }
    if (this.topMetaText) {
      const modeText = isTourney
        ? `TOURNAMENT · SECTOR ${String(snapshot.wave).padStart(2, '0')}/${String(totalSectors).padStart(2, '0')}`
        : `ENDLESS NIGHTGRID · WAVE ${String(snapshot.wave).padStart(2, '0')}`;
      this.topMetaText.textContent = roomCode ? `${modeText} · ROOM ${roomCode}` : modeText;
    }

    // Cash
    if (this.cashText) {
      this.cashText.textContent = String(Math.floor(p.cash));
    }

    // Co-op Squad HP Strip
    if (this.squadStrip) {
      if (snapshot.players.length > 1) {
        this.squadStrip.classList.remove('hidden');
        this.squadStrip.innerHTML = snapshot.players
          .map(pl => {
            const pct = Math.max(0, Math.min(100, (pl.hp / Math.max(1, pl.maxHp)) * 100));
            return `<div class="squad-chip ${pl.alive ? '' : 'down'}"><span class="squad-dot" style="background:${pl.color}"></span><span>${pl.name}</span><div class="squad-hp"><i style="width:${pct}%;background:${pl.color}"></i></div></div>`;
          })
          .join('');
      } else {
        this.squadStrip.classList.add('hidden');
      }
    }

    // Weapon & Ammo
    const wDef = WEAPON_MAP[p.weaponId] || WEAPONS[0];
    const mod = p.weaponUpgrades[p.weaponId] || { damage: 0, rate: 0, mag: 0 };
    const effectiveDmg = p.damageMul * wDef.damageMul * (1 + mod.damage * 0.18);
    const effectiveRate = 1000 / Math.max(40, wDef.fireRate * p.rateMul * Math.pow(0.92, mod.rate));
    if (this.weaponName) this.weaponName.textContent = wDef.name;
    if (this.weaponStats) {
      this.weaponStats.textContent = `DMG ${effectiveDmg.toFixed(1)}x · ${effectiveRate.toFixed(1)}/s`;
    }
    if (this.ammoText) {
      if (wDef.maxAmmo === 0 || p.overdrive > 0) {
        this.ammoText.textContent = p.overdrive > 0 ? 'INF' : 'MELEE';
        this.ammoText.classList.remove('low');
      } else {
        const curAmmo = Math.max(0, Math.floor(p.ammo[p.weaponId] ?? 0));
        this.ammoText.textContent = `${curAmmo}`;
        this.ammoText.classList.toggle('low', curAmmo <= Math.ceil(wDef.maxAmmo * 0.2));
      }
    }
    if (this.weaponSlots) {
      for (const child of Array.from(this.weaponSlots.children)) {
        const el = child as HTMLElement;
        const id = el.dataset.w as WeaponId;
        el.classList.toggle('active', id === p.weaponId);
        el.classList.toggle('locked', !p.unlockedWeapons.includes(id));
      }
    }

    // Stamina
    if (this.staminaFill) {
      this.staminaFill.style.width = `${Math.max(0, (p.stamina / Math.max(1, p.maxStamina)) * 100)}%`;
    }
    if (this.staminaText) {
      this.staminaText.textContent = `${Math.floor(p.stamina)}/${p.maxStamina}`;
    }

    // Overdrive
    const isOdActive = p.overdrive > 0;
    const isOdReady = !isOdActive && p.energy >= p.maxEnergy;
    const energyPct = isOdActive
      ? (p.overdrive / Math.max(0.1, p.overdriveDuration)) * 100
      : (p.energy / Math.max(1, p.maxEnergy)) * 100;

    if (this.energyFill) {
      this.energyFill.style.width = `${Math.max(0, Math.min(100, energyPct))}%`;
    }
    if (this.energyText) {
      this.energyText.textContent = isOdActive
        ? `${p.overdrive.toFixed(1)}s`
        : `${Math.floor(p.energy)}%`;
    }
    if (this.overdriveHint) {
      this.overdriveHint.textContent = isOdActive
        ? 'MAX FIREPOWER · INF AMMO'
        : isOdReady
          ? '[E / RMB] READY'
          : 'COLLECT CORES';
    }
    this.overdriveCard?.classList.toggle('ready', isOdReady);
    this.overdriveCard?.classList.toggle('active', isOdActive);
    this.gameFrame?.classList.toggle('overdrive-active', isOdActive);

    // Objective
    if (this.objectiveText) {
      const remaining = snapshot.spawnLeft + snapshot.enemies.length;
      if (snapshot.phase === 'shop') {
        this.objectiveText.textContent = 'RESTOCK AT RIPPERDOC';
      } else {
        this.objectiveText.textContent =
          remaining > 0 ? `HOSTILES REMAINING: ${remaining}` : 'SECTOR CLEAR';
      }
    }

    // Boss HP Bar (supports both WARDEN MK-V 'boss' and Sector 10 'apex')
    const boss = snapshot.enemies.find(e => e.type === 'boss' || e.type === 'apex');
    if (boss && this.bossHud) {
      this.bossHud.classList.remove('hidden');
      const baseName = boss.name || (boss.type === 'apex' ? 'APEX CORE' : 'WARDEN MK-V');
      if (this.bossName) {
        this.bossName.textContent = boss.enraged
          ? `${baseName} · ${boss.type === 'apex' ? 'OVERCLOCKED' : 'ENRAGED'}`
          : baseName;
      }
      if (this.bossHpFill) {
        this.bossHpFill.style.width = `${Math.max(0, (boss.hp / Math.max(1, boss.maxHp)) * 100)}%`;
      }
      if (this.bossHpText) {
        this.bossHpText.textContent = `${Math.ceil(Math.max(0, boss.hp))} / ${boss.maxHp}`;
      }
    } else {
      this.bossHud?.classList.add('hidden');
    }

    // Combo Streak Badge
    if (snapshot.combo >= 2 && snapshot.comboTimer > 0 && this.comboBadge) {
      this.comboBadge.classList.remove('hidden');
      if (this.comboText) {
        this.comboText.textContent = `x${snapshot.combo} STREAK`;
      }
    } else {
      this.comboBadge?.classList.add('hidden');
    }
  }
}
