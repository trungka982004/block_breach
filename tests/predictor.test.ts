import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ClientPredictor } from '../client/src/net/predictor.js';
import { stepPlayerKinematics } from '../shared/src/physics.js';
import type { InputCommand, ObstacleRect, PlayerState } from '../shared/src/types.js';

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    id: 'p1',
    name: 'RUNNER',
    color: '#00f5d4',
    x: 200,
    y: 250,
    r: 14,
    angle: 0,
    walk: 0,
    moving: false,
    hp: 100,
    maxHp: 100,
    stamina: 100,
    maxStamina: 100,
    energy: 0,
    maxEnergy: 100,
    overdrive: 0,
    overdriveDuration: 5.5,
    cash: 0,
    level: 1,
    xp: 0,
    xpNext: 60,
    damageMul: 1,
    rateMul: 1,
    speedMul: 1,
    critChance: 0,
    blastMul: 1,
    coreMagnetMul: 1,
    coreEnergyMul: 1,
    staminaRegenMul: 1,
    invuln: 0,
    dashCd: 0,
    weaponId: 'hands',
    unlockedWeapons: ['hands'],
    ammo: { hands: 0, sidearm: 64, shotgun: 28, rifle: 120, railgun: 16, launcher: 14 },
    weaponUpgrades: {},
    shopTiers: {},
    alive: true,
    ready: false,
    lastAckSeq: 0,
    ...overrides,
  };
}

function makeCmd(seq: number, overrides: Partial<InputCommand> = {}): InputCommand {
  return {
    seq,
    moveX: 1,
    moveY: 0,
    aimAngle: 0,
    firing: false,
    dash: false,
    overdrive: false,
    ...overrides,
  };
}

describe('ClientPredictor & Shared Kinematics', () => {
  it('predicts movement immediately and reconciles unacknowledged inputs cleanly', () => {
    const predictor = new ClientPredictor();
    const obstacles: ObstacleRect[] = [];
    const basePlayer = makePlayer({ x: 200, y: 250, lastAckSeq: 0 });

    const dt = 1 / 30;
    predictor.predictInput(makeCmd(1), dt, obstacles, basePlayer);
    predictor.predictInput(makeCmd(2), dt, obstacles, basePlayer);
    predictor.predictInput(makeCmd(3), dt, obstacles, basePlayer);

    assert.equal(predictor.getPendingCount(), 3);
    const predictedBeforeAck = predictor.getPredictedPose();
    assert.ok(predictedBeforeAck && predictedBeforeAck.x > 200);

    // Simulate server advancing seq 1 and 2 from basePlayer
    const serverState = {
      x: basePlayer.x,
      y: basePlayer.y,
      r: basePlayer.r,
      angle: basePlayer.angle,
      walk: basePlayer.walk,
      moving: basePlayer.moving,
      stamina: basePlayer.stamina,
      maxStamina: basePlayer.maxStamina,
      staminaRegenMul: basePlayer.staminaRegenMul,
      speedMul: basePlayer.speedMul,
      dashCd: basePlayer.dashCd,
      invuln: basePlayer.invuln,
      overdrive: basePlayer.overdrive,
    };
    stepPlayerKinematics(serverState, { moveX: 1, moveY: 0, aimAngle: 0, dash: false }, obstacles, dt);
    stepPlayerKinematics(serverState, { moveX: 1, moveY: 0, aimAngle: 0, dash: false }, obstacles, dt);

    const ackedPlayer = makePlayer({
      x: serverState.x,
      y: serverState.y,
      lastAckSeq: 2,
    });

    predictor.syncFromServer(ackedPlayer, obstacles);
    // Only seq 3 should remain pending
    assert.equal(predictor.getPendingCount(), 1);

    const reconciledPose = predictor.getPredictedPose();
    assert.ok(reconciledPose);
    assert.ok(Math.abs(reconciledPose.x - predictedBeforeAck.x) < 0.01);
  });

  it('blocks predicted dash and movement against arena pillars', () => {
    const predictor = new ClientPredictor();
    const pillar: ObstacleRect = { id: 1, x: 240, y: 200, w: 60, h: 100 };
    const player = makePlayer({ x: 220, y: 250, r: 14 });

    predictor.predictInput(makeCmd(1, { dash: true }), 1 / 30, [pillar], player);
    const pose = predictor.getPredictedPose();
    assert.ok(pose);
    assert.ok(pose.x <= pillar.x - player.r + 0.01);
  });
});

