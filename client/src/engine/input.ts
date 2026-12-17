import { WEAPONS } from '../../../shared/src/constants.js';
import type { InputCommand, Vec2, WeaponId } from '../../../shared/src/types.js';

export interface InputCallbacks {
  screenToArena: (clientX: number, clientY: number) => Vec2;
  getUnlockedWeapons: () => readonly WeaponId[];
  getCurrentWeapon: () => WeaponId;
  onTogglePause: () => void;
  onContinueShop: () => void;
  onUserGesture: () => void;
}

export class InputManager {
  private keys = new Set<string>();
  private mouseClientX = 0;
  private mouseClientY = 0;
  private mouseDown = false;
  private pendingDash = false;
  private pendingOverdrive = false;
  private requestedWeapon: WeaponId | undefined;
  private seq = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: InputCallbacks
  ) {
    this.bindEvents();
  }

  private isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
  }

  private bindEvents(): void {
    this.canvas.addEventListener('mousemove', e => {
      this.mouseClientX = e.clientX;
      this.mouseClientY = e.clientY;
    });

    this.canvas.addEventListener('mousedown', e => {
      this.callbacks.onUserGesture();
      if (e.button === 0) {
        this.mouseDown = true;
      } else if (e.button === 2) {
        e.preventDefault();
        this.pendingOverdrive = true;
      }
    });

    this.canvas.addEventListener('contextmenu', e => {
      e.preventDefault();
    });

    window.addEventListener('mouseup', e => {
      if (e.button === 0) {
        this.mouseDown = false;
      }
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDown = false;
    });

    window.addEventListener(
      'wheel',
      e => {
        if (this.isTypingTarget(e.target)) return;
        this.cycleWeapon(e.deltaY > 0 ? 1 : -1);
      },
      { passive: true }
    );

    window.addEventListener('keydown', e => {
      if (this.isTypingTarget(e.target)) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);

      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
      }

      if (k === ' ' || k === 'shift') {
        this.pendingDash = true;
      } else if (k === 'e') {
        this.pendingOverdrive = true;
      } else if (k === 'q') {
        this.cycleWeapon(1);
      } else if (k === 'escape' || k === 'p') {
        this.callbacks.onTogglePause();
      } else if (k === 'enter') {
        this.callbacks.onContinueShop();
      } else {
        const w = WEAPONS.find(item => item.key === k);
        if (w) {
          this.selectWeapon(w.id);
        }
      }
    });

    window.addEventListener('keyup', e => {
      this.keys.delete(e.key.toLowerCase());
    });
  }

  selectWeapon(id: WeaponId): void {
    const unlocked = this.callbacks.getUnlockedWeapons();
    if (unlocked.includes(id)) {
      this.requestedWeapon = id;
    }
  }

  cycleWeapon(dir: 1 | -1): void {
    const unlocked = this.callbacks.getUnlockedWeapons();
    if (unlocked.length < 2) return;
    const current = this.requestedWeapon ?? this.callbacks.getCurrentWeapon();
    const idx = Math.max(0, unlocked.indexOf(current));
    const next = unlocked[(idx + dir + unlocked.length) % unlocked.length];
    this.requestedWeapon = next;
  }

  isFiring(): boolean {
    return this.mouseDown;
  }

  sampleCommand(playerPos: Vec2): InputCommand {
    const moveX =
      (this.keys.has('d') || this.keys.has('arrowright') ? 1 : 0) -
      (this.keys.has('a') || this.keys.has('arrowleft') ? 1 : 0);
    const moveY =
      (this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0) -
      (this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0);

    const aimArena = this.callbacks.screenToArena(this.mouseClientX, this.mouseClientY);
    const aimAngle = Math.atan2(aimArena.y - playerPos.y, aimArena.x - playerPos.x);

    const cmd: InputCommand = {
      seq: ++this.seq,
      moveX,
      moveY,
      aimAngle: Number.isFinite(aimAngle) ? aimAngle : 0,
      firing: this.mouseDown,
      dash: this.pendingDash,
      overdrive: this.pendingOverdrive,
      weaponId: this.requestedWeapon,
    };

    this.pendingDash = false;
    this.pendingOverdrive = false;
    this.requestedWeapon = undefined;

    return cmd;
  }

  resetTransient(): void {
    this.pendingDash = false;
    this.pendingOverdrive = false;
    this.requestedWeapon = undefined;
    this.mouseDown = false;
  }
}
