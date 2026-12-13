import { WEAPONS } from './config.js';
import { game, runtime, keys, mouse, resetGameState } from './state.js';
import { sfx, resumeAudio } from './audio.js';
import { ui, initUiCounters, syncHud } from './ui.js';
import { startWave, equipWeapon, cycleWeapon, dash, activateOverdrive, updateCombat, syncObstacleBounds } from './combat.js';
import { drawGame } from './renderer.js';

const $ = s => document.querySelector(s);
const canvas = $('#game');
const ctx = canvas.getContext('2d');
let prev = 0;

initUiCounters();

function resize() {
  const r = canvas.getBoundingClientRect();
  const d = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(r.width * d);
  canvas.height = Math.round(r.height * d);
  ctx.setTransform(d, 0, 0, d, 0, 0);
  runtime.W = r.width;
  runtime.H = r.height;
  syncObstacleBounds();
  if (game.player) {
    game.player.x = Math.min(runtime.W - 50, Math.max(50, game.player.x));
    game.player.y = Math.min(runtime.H - 50, Math.max(50, game.player.y));
  }
}

new ResizeObserver(resize).observe(canvas);
resize();

export function init(selectedMode = game.gameMode || 'tournament') {
  resetGameState(selectedMode);
  runtime.mode = 'playing';
  ui.waveLabel.textContent = selectedMode === 'tournament' ? 'SECTOR' : 'CURRENT WAVE';
  ui.start.classList.add('hidden');
  ui.shop.classList.add('hidden');
  ui.pause.classList.add('hidden');
  ui.over.classList.add('hidden');
  ui.hud.classList.remove('hidden');
  ui.gameFrame?.classList.remove('overdrive-active');
  startWave();
  syncHud();
}

export function nextWave() {
  ui.shop.classList.add('hidden');
  startWave();
}

function loop(t) {
  const dt = Math.min((t - prev) / 1000 || 0, 0.04);
  prev = t;
  updateCombat(dt, canvas);
  drawGame(ctx, canvas);
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);

canvas.addEventListener('mousemove', e => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
});

canvas.addEventListener('mousedown', e => {
  resumeAudio();
  if (e.button === 0) {
    mouse.down = true;
  } else if (e.button === 2) {
    activateOverdrive();
  }
});

canvas.addEventListener('contextmenu', e => e.preventDefault());

window.addEventListener('mouseup', e => {
  if (e.button === 0) mouse.down = false;
});

window.addEventListener('blur', () => {
  mouse.down = false;
  keys.clear();
});

window.addEventListener('wheel', e => {
  if (runtime.mode === 'playing') cycleWeapon(e.deltaY > 0 ? 1 : -1);
}, { passive: true });

ui.weaponCard.addEventListener('click', e => {
  const slot = e.target.closest('[data-w]');
  if (slot) equipWeapon(slot.dataset.w, true);
  else cycleWeapon(1);
});

window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  keys.add(k);
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (k === ' ' || k === 'shift') dash();
  if (runtime.mode === 'playing') {
    if (k === 'e') activateOverdrive();
    if (k === 'q') cycleWeapon(1);
    const w = WEAPONS.find(x => x.key === k);
    if (w) equipWeapon(w.id, true);
  }
  if (k === 'escape' || k === 'p') {
    if (runtime.mode === 'playing') {
      runtime.mode = 'paused';
      ui.pause.classList.remove('hidden');
    } else if (runtime.mode === 'paused') {
      runtime.mode = 'playing';
      ui.pause.classList.add('hidden');
    }
  }
  if (k === 'enter' && runtime.mode === 'shop') nextWave();
  if (k === 'enter' && runtime.mode === 'menu') init();
});

window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

$('#startBtn').onclick = () => init('tournament');
$('#endlessBtn').onclick = () => init('endless');
$('#againBtn').onclick = () => init(game.gameMode);
$('#menuBtn').onclick = () => {
  runtime.mode = 'menu';
  ui.over.classList.add('hidden');
  ui.hud.classList.add('hidden');
  ui.start.classList.remove('hidden');
  ui.gameFrame?.classList.remove('overdrive-active');
  ui.topMetaText.innerHTML = 'TOURNAMENT <span class="meta-divider">/</span> SECTORS 01–10';
};
$('#continueBtn').onclick = nextWave;
$('#resumeBtn').onclick = () => {
  runtime.mode = 'playing';
  ui.pause.classList.add('hidden');
};
$('#restartBtn').onclick = () => init(game.gameMode);
$('#soundBtn').onclick = () => {
  runtime.sound = !runtime.sound;
  $('#soundBtn').style.color = runtime.sound ? '#94a0aa' : '#ff6038';
  if (runtime.sound) sfx(440, 0.08, 'sine');
};
