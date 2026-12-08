import { WEAPONS, OVERDRIVE_CONFIG } from './config.js';
import { game, runtime } from './state.js';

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

  if (ui.health) ui.health.style.width = `${Math.max(0, (game.health / game.maxHealth) * 100)}%`;
  if (ui.healthText) ui.healthText.textContent = Math.ceil(game.health);
  if (ui.stamina) ui.stamina.style.width = `${Math.max(0, (game.stamina / game.maxStamina) * 100)}%`;
  if (ui.staminaText) ui.staminaText.textContent = `${Math.floor(game.stamina)}/${game.maxStamina}`;
  if (ui.levelText) ui.levelText.textContent = `LVL ${String(game.level).padStart(2, '0')}`;
  if (ui.xpFill) ui.xpFill.style.width = `${Math.min(100, (game.xp / game.xpNext) * 100)}%`;
  if (ui.cash) ui.cash.textContent = game.cash;
  if (ui.weapon) ui.weapon.textContent = w.name;
  if (ui.weaponStats) {
    ui.weaponStats.textContent = `DMG ${(game.damage * w.damageMul * dmgBoost).toFixed(1)}x · ${(1000 / (w.fireRate * game.rateMul * rateBoost)).toFixed(1)}/s`;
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
    ['OVERDRIVES', `${st.overdrivesUsed || 0}`, true],
    ['BARREL BLASTS', `${st.barrelsDetonated || 0}`, false],
    ['UPGRADES', `${st.upgrades || 0}`, false],
  ];
  ui.telemetryGrid.innerHTML = items
    .map(([k, v, a]) => `<div class="tele-box"><span>${k}</span><b class="${a ? 'accent' : ''}">${v}</b></div>`)
    .join('');
}
