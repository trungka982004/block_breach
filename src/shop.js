import { SHOP_ITEMS } from './config.js';
import { game } from './state.js';
import { sfx } from './audio.js';
import { ui, syncHud } from './ui.js';
import { equipWeapon } from './combat.js';

export function shopCost(item, tier) {
  return item.repeatable ? Math.round(item.cost * Math.pow(1.45, tier)) : item.cost;
}

export function openShop() {
  ui.shopCash.textContent = game.cash;
  ui.shopGrid.innerHTML = '';
  for (const item of SHOP_ITEMS) {
    const tier = game.upgrade[item.id] || 0;
    const locked = !item.repeatable && tier > 0;
    const cost = shopCost(item, tier);
    const val = item.val ? item.val(tier) : 0;
    const title = item.repeatable && tier > 0 ? `${item.name} · LV ${tier + 1}` : item.name;
    const card = document.createElement('article');
    card.className = 'shop-item';
    card.innerHTML = `<span class="item-icon">${item.icon}</span><strong>${title}</strong><p>${item.desc(val)}</p><button ${locked || game.cash < cost ? 'disabled' : ''}>${locked ? 'PURCHASED' : `¢ ${cost} · ${tier > 0 ? 'UPGRADE' : 'BUY'}`}</button>`;
    card.querySelector('button').addEventListener('click', () => buy(item));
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
      if (!game.unlockedWeapons.includes(item.id)) game.unlockedWeapons.push(item.id);
      equipWeapon(item.id);
      break;
    case 'damage':
      game.damage *= 1 + val / 100;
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
