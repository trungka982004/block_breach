import { WEAPONS, OVERDRIVE_CONFIG } from './config.js';
import { game, runtime, getWeaponModMultipliers, getWeaponEffectiveMaxAmmo } from './state.js';

const $ = s => document.querySelector(s);

export const ui = {
  gameFrame: $('#gameFrame'),
  hud: $('#hud'),
  start: $('#startScreen'),
  shop: $('#shopScreen'),
  pause: $('#pauseScreen'),
  over: $('#gameOverScreen'),
  health: $('#healthFill'),
  healthText: $('#healthText'),
  stamina: $('#staminaFill'),
  staminaText: $('#staminaText'),
  cash: $('#cashText'),
  wave: $('#waveText'),
  waveSub: $('#waveSub'),
  waveLabel: $('#waveLabel'),
  weapon: $('#weaponName'),
  weaponCard: $('#weaponCard'),
  weaponSlots: $('#weaponSlots'),
  weaponStats: $('#weaponStats'),
  levelText: $('#levelText'),
  xpFill: $('#xpFill'),
  objective: $('#objectiveText'),
  toast: $('#toast'),
  runSummary: $('#runSummary'),
  telemetryGrid: $('#telemetryGrid'),
  shopCash: $('#shopCash'),
  shopGrid: $('#shopGrid'),
  topMetaText: $('#topMetaText'),
  overEyebrow: $('#overEyebrow'),
  overTitle: $('#overTitle'),
  tournamentWins: $('#tournamentWins'),
  bestScore: $('#bestScore'),
  energyFill: $('#energyFill'),
  energyText: $('#energyText'),
  overdriveCard: $('#overdriveCard'),
  overdriveHint: $('#overdriveHint'),
  bossHud: $('#bossHud'),
  bossName: $('#bossName'),
  bossHpFill: $('#bossHpFill'),
  bossHpText: $('#bossHpText'),
  comboBadge: $('#comboBadge'),
  comboText: $('#comboText'),
};

export function initUiCounters() {
  if (ui.bestScore) {
    ui.bestScore.textContent = String(runtime.best).padStart(2, '0');
  }
  if (ui.tournamentWins) {
    ui.tournamentWins.textContent = String(runtime.tournamentWins).padStart(2, '0');
  }
}

export function toast(msg) {
  if (!ui.toast) return;
  ui.toast.textContent = msg;
  ui.toast.classList.remove('hidden');
  runtime.lastToast = 2.1;
}

export function syncHud() {
  const w = WEAPONS.find(x => x.id === game.weaponId) || WEAPONS[0];
  const isOverdrive = game.overdrive > 0;
  const isReady = !isOverdrive && game.energy >= game.maxEnergy;
  const dmgBoost = isOverdrive ? OVERDRIVE_CONFIG.damageMul : 1;
  const rateBoost = isOverdrive ? OVERDRIVE_CONFIG.fireRateMul : 1;
  const wMods = getWeaponModMultipliers(w.id, game.weaponUpgrades);
  const effectiveMaxAmmo = getWeaponEffectiveMaxAmmo(w, game.weaponUpgrades);

  if (ui.health) ui.health.style.width = `${Math.max(0, (game.health / game.maxHealth) * 100)}%`;
  if (ui.healthText) ui.healthText.textContent = Math.ceil(game.health);
  if (ui.stamina) ui.stamina.style.width = `${Math.max(0, (game.stamina / game.maxStamina) * 100)}%`;
  if (ui.staminaText) ui.staminaText.textContent = `${Math.floor(game.stamina)}/${game.maxStamina}`;
  if (ui.levelText) ui.levelText.textContent = `LVL ${String(game.level).padStart(2, '0')}`;
  if (ui.xpFill) ui.xpFill.style.width = `${Math.min(100, (game.xp / game.xpNext) * 100)}%`;
  if (ui.cash) ui.cash.textContent = game.cash;
  if (ui.weapon) ui.weapon.textContent = w.name;
  if (ui.weaponStats) {
    const ammoText = w.id === 'hands'
      ? ''
      : isOverdrive
        ? 'AMMO ∞ · '
        : `AMMO ${game.ammo?.[w.id] ?? effectiveMaxAmmo}/${effectiveMaxAmmo} · `;
    ui.weaponStats.textContent = `${ammoText}DMG ${(game.damage * w.damageMul * dmgBoost * wMods.dmgMul).toFixed(1)}x · ${(1000 / (w.fireRate * game.rateMul * rateBoost * wMods.rateMul)).toFixed(1)}/s`;
  }

  if (ui.weaponSlots) {
    for (const el of ui.weaponSlots.children) {
      const id = el.dataset.w;
      el.classList.toggle('active', id === w.id);
      el.classList.toggle('locked', !game.unlockedWeapons.includes(id));
    }
  }

  const energyPct = isOverdrive
    ? (game.overdrive / game.overdriveDuration) * 100
    : (game.energy / game.maxEnergy) * 100;

  if (ui.energyFill) {
    ui.energyFill.style.width = `${Math.max(0, Math.min(100, energyPct))}%`;
  }
  if (ui.energyText) {
    ui.energyText.textContent = isOverdrive
      ? `OVERDRIVE ${game.overdrive.toFixed(1)}s`
      : `${Math.floor(game.energy)}%`;
  }
  if (ui.overdriveHint) {
    ui.overdriveHint.textContent = isOverdrive
      ? 'MAX FIREPOWER'
      : isReady
        ? '[E / RMB] READY'
        : 'COLLECT CORES';
  }
  ui.overdriveCard?.classList.toggle('ready', isReady);
  ui.overdriveCard?.classList.toggle('active', isOverdrive);
  ui.gameFrame?.classList.toggle('overdrive-active', isOverdrive);

  const boss = game.enemies.find(e => e.type === 'boss');
  if (boss) {
    ui.bossHud?.classList.remove('hidden');
    if (ui.bossName) ui.bossName.textContent = boss.name || 'WARDEN MK-V';
    if (ui.bossHpFill) {
      ui.bossHpFill.style.width = `${Math.max(0, Math.min(100, (boss.hp / boss.maxhp) * 100))}%`;
    }
    if (ui.bossHpText) {
      ui.bossHpText.textContent = `${Math.max(0, Math.ceil(boss.hp))} / ${boss.maxhp}`;
    }
  } else {
    ui.bossHud?.classList.add('hidden');
  }

  if (game.combo >= 2 && game.comboTimer > 0) {
    ui.comboBadge?.classList.remove('hidden');
    if (ui.comboText) ui.comboText.textContent = `x${game.combo} STREAK`;
  } else {
    ui.comboBadge?.classList.add('hidden');
  }
}

export function renderTelemetry() {
  if (!ui.telemetryGrid) return;
  const st = game.stats || {
    shots: 0,
    hits: 0,
    dmgDealt: 0,
    dmgTaken: 0,
    cashEarned: 0,
    cashSpent: 0,
    upgrades: 0,
    barrelsDetonated: 0,
    overdrivesUsed: 0,
    maxCombo: 0,
    bossesDefeated: 0,
  };
  const acc = st.shots ? Math.round((st.hits / st.shots) * 100) : 0;
  const dps = game.time > 0 ? (st.dmgDealt / game.time).toFixed(1) : '0.0';
  const items = [
    ['DURATION', `${game.time.toFixed(1)}s`, false],
    ['LEVEL / KILLS', `LV ${game.level} · ${game.totalKills}`, true],
    ['ACCURACY', `${acc}% (${st.hits}/${st.shots})`, false],
    ['EFFECTIVE DPS', `${dps} / s`, true],
    ['DMG DEALT / TAKEN', `${Math.round(st.dmgDealt)} / ${Math.round(st.dmgTaken)}`, false],
    ['ECONOMY (EARN/SPEND)', `¢${st.cashEarned} / ¢${st.cashSpent}`, false],
    ['MAX STREAK', `x${st.maxCombo || game.maxCombo || 0}`, true],
    ['OVERDRIVES / BRL', `${st.overdrivesUsed || 0} / ${st.barrelsDetonated || 0}`, false],
    ['UPGRADES / BOSSES', `${st.upgrades || 0} / ${st.bossesDefeated || 0}`, false],
  ];
  ui.telemetryGrid.innerHTML = items
    .map(([k, v, a]) => `<div class="tele-box"><span>${k}</span><b class="${a ? 'accent' : ''}">${v}</b></div>`)
    .join('');
}
