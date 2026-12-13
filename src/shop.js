import { SHOP_ITEMS, WEAPONS } from './config.js';
import { game, getWeaponEffectiveMaxAmmo } from './state.js';
import { sfx } from './audio.js';
import { ui, syncHud } from './ui.js';
import { equipWeapon } from './combat.js';

export function shopCost(item, tier) {
  return item.repeatable ? Math.round(item.cost * Math.pow(1.45, tier)) : item.cost;
}

export function weaponModCost(weaponId, stat, tier) {
  const w = WEAPONS.find(x => x.id === weaponId);
  const base = w?.id === 'hands' ? 40 : w?.id === 'sidearm' ? 45 : w?.id === 'shotgun' ? 55 : w?.id === 'rifle' ? 60 : 75;
  const statMul = stat === 'dmg' ? 1 : stat === 'rate' ? 1.05 : 0.85;
  return Math.round(base * statMul * Math.pow(1.45, tier));
}

export function upgradeWeaponStat(weaponId, stat) {
  if (!game.unlockedWeapons.includes(weaponId)) return false;
  const w = WEAPONS.find(x => x.id === weaponId);
  if (!w) return false;
  if (stat === 'ammo' && !Number.isFinite(w.maxAmmo)) return false;

  game.weaponUpgrades = game.weaponUpgrades || {};
  game.weaponUpgrades[weaponId] = game.weaponUpgrades[weaponId] || { dmg: 0, rate: 0, ammo: 0 };
  const tier = game.weaponUpgrades[weaponId][stat] || 0;
  const cost = weaponModCost(weaponId, stat, tier);
  if (game.cash < cost) return false;

  game.cash -= cost;
  game.stats.cashSpent += cost;
  game.stats.upgrades++;
  game.weaponUpgrades[weaponId][stat] = tier + 1;

  if (stat === 'ammo') {
    const newMax = getWeaponEffectiveMaxAmmo(w, game.weaponUpgrades);
    game.ammo = game.ammo || {};
    const cur = game.ammo[weaponId] ?? w.maxAmmo;
    game.ammo[weaponId] = Math.min(newMax, cur + Math.ceil(w.maxAmmo * 0.5));
  }

  ui.shopCash.textContent = game.cash;
  sfx(620, 0.1, 'sine', 0.035);
  openShop();
  syncHud();
  return true;
}

export function openShop() {
  ui.shopCash.textContent = game.cash;
  ui.shopGrid.innerHTML = '';
  for (const item of SHOP_ITEMS) {
    const isWeapon = Boolean(item.isWeapon);
    const unlocked = isWeapon && game.unlockedWeapons.includes(item.id);
    const tier = game.upgrade[item.id] || 0;
    const cost = shopCost(item, tier);
    const val = item.val ? item.val(tier) : 0;
    const title = item.repeatable && tier > 0 ? `${item.name} · LV ${tier + 1}` : item.name;
    const card = document.createElement('article');
    card.className = `shop-item${unlocked ? ' weapon-mod-card' : ''}`;

    if (isWeapon && unlocked) {
      const up = game.weaponUpgrades?.[item.id] || { dmg: 0, rate: 0, ammo: 0 };
      const w = WEAPONS.find(x => x.id === item.id);
      const mods = [
        { stat: 'dmg', label: `+25% DMG`, lv: up.dmg || 0 },
        { stat: 'rate', label: `+12% SPD`, lv: up.rate || 0 },
      ];
      if (w && Number.isFinite(w.maxAmmo)) {
        mods.push({ stat: 'ammo', label: `+25% MAG`, lv: up.ammo || 0 });
      }
      const modButtons = mods
        .map(m => {
          const mCost = weaponModCost(item.id, m.stat, m.lv);
          return `<button type="button" class="mod-btn" data-stat="${m.stat}" ${game.cash < mCost ? 'disabled' : ''}><span>${m.label} · L${m.lv + 1}</span><b>¢${mCost}</b></button>`;
        })
        .join('');

      card.innerHTML = `<span class="item-icon">${item.icon}</span><strong>${title}</strong><p>DMG +${(up.dmg || 0) * 25}% · SPD +${(up.rate || 0) * 12}%${w && Number.isFinite(w.maxAmmo) ? ` · MAG +${(up.ammo || 0) * 25}%` : ''}</p><div class="weapon-mod-list">${modButtons}</div>`;
      for (const btn of card.querySelectorAll('.mod-btn')) {
        btn.addEventListener('click', () => upgradeWeaponStat(item.id, btn.dataset.stat));
      }
    } else {
      card.innerHTML = `<span class="item-icon">${item.icon}</span><strong>${title}</strong><p>${item.desc(val)}</p><button ${game.cash < cost ? 'disabled' : ''}>¢ ${cost} · ${tier > 0 ? 'UPGRADE' : 'BUY'}</button>`;
      card.querySelector('button').addEventListener('click', () => buy(item));
    }

    ui.shopGrid.append(card);
  }
  ui.shop.classList.remove('hidden');
}

export function buy(item) {
  const tier = game.upgrade[item.id] || 0;
  const cost = shopCost(item, tier);
  if (game.cash < cost || (!item.repeatable && tier > 0)) return;
  game.cash -= cost;
  game.stats.cashSpent += cost;
  game.stats.upgrades++;
  game.upgrade[item.id] = tier + 1;
  const val = item.val ? item.val(tier) : 0;

  switch (item.id) {
    case 'sidearm':
    case 'shotgun':
    case 'rifle':
    case 'railgun':
    case 'launcher': {
      if (!game.unlockedWeapons.includes(item.id)) game.unlockedWeapons.push(item.id);
      const w = WEAPONS.find(x => x.id === item.id);
      if (w && Number.isFinite(w.maxAmmo)) {
        game.ammo = game.ammo || {};
        game.ammo[w.id] = w.maxAmmo;
      }
      equipWeapon(item.id);
      break;
    }
    case 'damage':
      game.damage *= 1 + val / 100;
      break;
    case 'crit':
      game.critChance = val / 100;
      break;
    case 'blast':
      game.blastMul = (game.blastMul || 1) * (1 + val / 100);
      break;
    case 'magnet':
      game.coreMagnetMul = (game.coreMagnetMul || 1) * (1 + val / 100);
      game.coreEnergyMul = (game.coreEnergyMul || 1) * 1.15;
      break;
    case 'stamina':
      game.staminaRegenMul = (game.staminaRegenMul || 1) * (1 + val / 100);
      break;
    case 'health':
      game.health = Math.min(game.maxHealth, game.health + val);
      break;
    case 'speed':
      game.player.speed = (game.player.speed || 1) * (1 + val / 100);
      break;
    case 'rapid':
      game.rateMul *= 1 - val / 100;
      break;
    case 'maxhealth':
      game.maxHealth += val;
      game.health += val;
      break;
  }

  ui.shopCash.textContent = game.cash;
  sfx(550, 0.11, 'sine', 0.035);
  openShop();
  syncHud();
}
