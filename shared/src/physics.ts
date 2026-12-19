import { ARENA_HEIGHT, ARENA_WIDTH } from './constants.js';
import type { MapLayoutDef, NormalizedRect, ObstacleRect, Vec2 } from './types.js';

export function circleIntersectsRect(
  cx: number,
  cy: number,
  r: number,
  rect: ObstacleRect,
): boolean {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

export function resolveCircleRect(pos: Vec2, r: number, rect: ObstacleRect): boolean {
  const closestX = Math.max(rect.x, Math.min(pos.x, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(pos.y, rect.y + rect.h));
  const dx = pos.x - closestX;
  const dy = pos.y - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= r * r) {
    return false;
  }

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = r - dist;
    pos.x += (dx / dist) * push;
    pos.y += (dy / dist) * push;
    return true;
  }

  // Center is inside the rectangle: push out along nearest edge
  const left = pos.x - rect.x;
  const right = rect.x + rect.w - pos.x;
  const top = pos.y - rect.y;
  const bottom = rect.y + rect.h - pos.y;
  const minPen = Math.min(left, right, top, bottom);

  if (minPen === left) {
    pos.x = rect.x - r;
  } else if (minPen === right) {
    pos.x = rect.x + rect.w + r;
  } else if (minPen === top) {
    pos.y = rect.y - r;
  } else {
    pos.y = rect.y + rect.h + r;
  }
  return true;
}

export function resolveObstacles(pos: Vec2, r: number, obstacles: readonly ObstacleRect[]): boolean {
  let hit = false;
  for (let i = 0; i < obstacles.length; i++) {
    if (resolveCircleRect(pos, r, obstacles[i])) {
      hit = true;
    }
  }
  return hit;
}

export function clampToArena(
  pos: Vec2,
  r: number,
  width = ARENA_WIDTH,
  height = ARENA_HEIGHT,
  pad = 24,
): void {
  const margin = pad + r * 0.25;
  pos.x = Math.max(margin, Math.min(width - margin, pos.x));
  pos.y = Math.max(margin, Math.min(height - margin, pos.y));
}

export function buildObstaclesFromLayout(
  layout: readonly NormalizedRect[] | MapLayoutDef,
  width = ARENA_WIDTH,
  height = ARENA_HEIGHT,
): ObstacleRect[] {
  const pillars = Array.isArray(layout) ? layout : (layout as MapLayoutDef).pillars;
  return pillars.map((rect, idx) => ({
    id: idx + 1,
    x: Math.round(rect.nx * width),
    y: Math.round(rect.ny * height),
    w: Math.round(rect.nw * width),
    h: Math.round(rect.nh * height),
  }));
}

export interface PlayerKinematicsState {
  x: number;
  y: number;
  r: number;
  angle: number;
  walk: number;
  moving: boolean;
  stamina: number;
  maxStamina: number;
  staminaRegenMul: number;
  speedMul: number;
  dashCd: number;
  invuln: number;
  overdrive: number;
}

export interface PlayerKinematicsInput {
  moveX: number;
  moveY: number;
  aimAngle: number;
  dash: boolean;
}

export function stepPlayerKinematics(
  p: PlayerKinematicsState,
  input: PlayerKinematicsInput,
  obstacles: readonly ObstacleRect[],
  dt: number,
  arenaWidth = ARENA_WIDTH,
  arenaHeight = ARENA_HEIGHT,
): boolean {
  const isOverdrive = p.overdrive > 0;
  const odSpeedMul = isOverdrive ? 1.22 : 1;
  const odStaminaMul = isOverdrive ? 2.0 : 1;

  p.stamina = Math.min(p.maxStamina, p.stamina + 20 * p.staminaRegenMul * odStaminaMul * dt);
  p.dashCd = Math.max(0, p.dashCd - dt);
  p.invuln = Math.max(0, p.invuln - dt);

  const moveLen = Math.hypot(input.moveX, input.moveY);
  const nx = moveLen > 1 ? input.moveX / moveLen : input.moveX;
  const ny = moveLen > 1 ? input.moveY / moveLen : input.moveY;

  p.moving = moveLen > 0.05;
  p.walk = p.moving ? p.walk + dt * 12 : 0;
  p.x += nx * 175 * p.speedMul * odSpeedMul * dt;
  p.y += ny * 175 * p.speedMul * odSpeedMul * dt;
  resolveObstacles(p, p.r, obstacles);
  clampToArena(p, p.r, arenaWidth, arenaHeight);

  p.angle = input.aimAngle;

  if (input.dash && p.stamina >= 35 && p.dashCd <= 0) {
    let ddx = nx;
    let ddy = ny;
    if (Math.hypot(ddx, ddy) < 0.05) {
      ddx = Math.cos(p.angle);
      ddy = Math.sin(p.angle);
    }
    const dLen = Math.hypot(ddx, ddy) || 1;
    const stepDist = 110 / 4;
    for (let s = 0; s < 4; s++) {
      p.x += (ddx / dLen) * stepDist;
      p.y += (ddy / dLen) * stepDist;
      resolveObstacles(p, p.r, obstacles);
      clampToArena(p, p.r, arenaWidth, arenaHeight);
    }
    p.invuln = 0.38;
    p.dashCd = 0.55;
    p.stamina -= 35;
    return true;
  }

  return false;
}
