import { ARENA_HEIGHT, ARENA_WIDTH } from '../../../shared/src/constants.js';
import { stepPlayerKinematics, type PlayerKinematicsState } from '../../../shared/src/physics.js';
import type { InputCommand, ObstacleRect, PlayerState } from '../../../shared/src/types.js';

interface PendingInput {
  seq: number;
  dt: number;
  cmd: InputCommand;
}

export interface PredictedPose {
  x: number;
  y: number;
  angle: number;
  walk: number;
  moving: boolean;
}

const MAX_PENDING_INPUTS = 120;
const SNAP_THRESHOLD = 36;

export class ClientPredictor {
  private pending: PendingInput[] = [];
  private state: PlayerKinematicsState | null = null;
  private renderOffsetX = 0;
  private renderOffsetY = 0;

  reset(): void {
    this.pending = [];
    this.state = null;
    this.renderOffsetX = 0;
    this.renderOffsetY = 0;
  }

  syncFromServer(
    serverPlayer: PlayerState,
    obstacles: readonly ObstacleRect[],
    arenaWidth = ARENA_WIDTH,
    arenaHeight = ARENA_HEIGHT,
  ): void {
    if (!serverPlayer.alive) {
      this.pending = [];
      this.state = null;
      this.renderOffsetX = 0;
      this.renderOffsetY = 0;
      return;
    }

    const prevX = this.state ? this.state.x + this.renderOffsetX : serverPlayer.x;
    const prevY = this.state ? this.state.y + this.renderOffsetY : serverPlayer.y;

    // Discard inputs already acknowledged by authoritative server
    this.pending = this.pending.filter(item => item.seq > serverPlayer.lastAckSeq);

    const reconciled: PlayerKinematicsState = {
      x: serverPlayer.x,
      y: serverPlayer.y,
      r: serverPlayer.r,
      angle: serverPlayer.angle,
      walk: serverPlayer.walk,
      moving: serverPlayer.moving,
      stamina: serverPlayer.stamina,
      maxStamina: serverPlayer.maxStamina,
      staminaRegenMul: serverPlayer.staminaRegenMul ?? 1,
      speedMul: serverPlayer.speedMul,
      dashCd: serverPlayer.dashCd,
      invuln: serverPlayer.invuln,
      overdrive: serverPlayer.overdrive,
    };

    for (const item of this.pending) {
      stepPlayerKinematics(
        reconciled,
        {
          moveX: item.cmd.moveX,
          moveY: item.cmd.moveY,
          aimAngle: item.cmd.aimAngle,
          dash: item.cmd.dash,
        },
        obstacles,
        item.dt,
        arenaWidth,
        arenaHeight,
      );
    }

    const errX = prevX - reconciled.x;
    const errY = prevY - reconciled.y;
    const errDist = Math.hypot(errX, errY);

    if (this.state && errDist > 0.5 && errDist < SNAP_THRESHOLD) {
      // Smoothly absorb small reconciliation delta
      this.renderOffsetX = errX;
      this.renderOffsetY = errY;
    } else {
      this.renderOffsetX = 0;
      this.renderOffsetY = 0;
    }

    this.state = reconciled;
  }

  predictInput(
    cmd: InputCommand,
    dt: number,
    obstacles: readonly ObstacleRect[],
    fallbackPlayer?: PlayerState,
    arenaWidth = ARENA_WIDTH,
    arenaHeight = ARENA_HEIGHT,
  ): void {
    if (!this.state) {
      if (!fallbackPlayer || !fallbackPlayer.alive) return;
      this.state = {
        x: fallbackPlayer.x,
        y: fallbackPlayer.y,
        r: fallbackPlayer.r,
        angle: fallbackPlayer.angle,
        walk: fallbackPlayer.walk,
        moving: fallbackPlayer.moving,
        stamina: fallbackPlayer.stamina,
        maxStamina: fallbackPlayer.maxStamina,
        staminaRegenMul: fallbackPlayer.staminaRegenMul ?? 1,
        speedMul: fallbackPlayer.speedMul,
        dashCd: fallbackPlayer.dashCd,
        invuln: fallbackPlayer.invuln,
        overdrive: fallbackPlayer.overdrive,
      };
    }

    this.pending.push({ seq: cmd.seq, dt, cmd });
    if (this.pending.length > MAX_PENDING_INPUTS) {
      this.pending.shift();
    }

    stepPlayerKinematics(
      this.state,
      {
        moveX: cmd.moveX,
        moveY: cmd.moveY,
        aimAngle: cmd.aimAngle,
        dash: cmd.dash,
      },
      obstacles,
      dt,
      arenaWidth,
      arenaHeight,
    );
  }

  tickVisualSmoothing(dt: number): void {
    const decay = Math.exp(-18 * dt);
    this.renderOffsetX *= decay;
    this.renderOffsetY *= decay;
    if (Math.abs(this.renderOffsetX) < 0.05) this.renderOffsetX = 0;
    if (Math.abs(this.renderOffsetY) < 0.05) this.renderOffsetY = 0;
  }

  getPredictedPose(): PredictedPose | null {
    if (!this.state) return null;
    return {
      x: this.state.x + this.renderOffsetX,
      y: this.state.y + this.renderOffsetY,
      angle: this.state.angle,
      walk: this.state.walk,
      moving: this.state.moving,
    };
  }

  getPendingCount(): number {
    return this.pending.length;
  }
}

