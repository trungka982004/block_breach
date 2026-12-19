import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PAYLOAD_BYTES,
  PROTOCOL_VERSION,
  parseClientMessage,
  sanitizeCallsign,
  sanitizeRoomCode,
} from '../shared/src/protocol.js';
import { RateLimiter } from '../server/src/net/rateLimiter.js';

describe('Protocol Validator & Anti-Cheat', () => {
  it('rejects empty, malformed JSON, non-object, and oversized payloads', () => {
    assert.equal(parseClientMessage('').ok, false);
    assert.equal(parseClientMessage('{not json').ok, false);
    assert.equal(parseClientMessage('[]').ok, false);
    assert.equal(parseClientMessage('"hello"').ok, false);

    const oversized = JSON.stringify({ type: 'hello', name: 'A'.repeat(MAX_PAYLOAD_BYTES + 10) });
    const res = parseClientMessage(oversized);
    assert.equal(res.ok, false);
  });

  it('rejects unknown actions, invalid protocol versions, and NaN/Infinity inputs', () => {
    assert.equal(parseClientMessage(JSON.stringify({ type: 'god_mode' })).ok, false);
    assert.equal(parseClientMessage(JSON.stringify({ v: 999, type: 'next_wave' })).ok, false);
    assert.equal(parseClientMessage(JSON.stringify({ type: 'create_room', mode: 'hack', visibility: 'solo' })).ok, false);
    assert.equal(parseClientMessage(JSON.stringify({ type: 'join_room', code: '!' })).ok, false);
    assert.equal(parseClientMessage(JSON.stringify({ type: 'upgrade_weapon', weaponId: 'nuke', stat: 'damage' })).ok, false);

    // JSON null / string in numeric fields (NaN/Infinity serialize to null in JSON)
    const badInput = JSON.stringify({
      type: 'input',
      cmd: { seq: -1, moveX: null, moveY: 0, aimAngle: 0, firing: false, dash: false, overdrive: false },
    });
    assert.equal(parseClientMessage(badInput).ok, false);
  });

  it('clamps out-of-range movement vectors and sanitizes callsigns/room codes', () => {
    const res = parseClientMessage(JSON.stringify({
      v: PROTOCOL_VERSION,
      type: 'input',
      cmd: {
        seq: 12.9,
        moveX: 999,
        moveY: -42,
        aimAngle: 1.5,
        firing: 1,
        dash: 0,
        overdrive: true,
        weaponId: 'rifle',
      },
    }));

    assert.equal(res.ok, true);
    if (res.ok && res.msg.type === 'input') {
      assert.equal(res.msg.cmd.seq, 12);
      assert.equal(res.msg.cmd.moveX, 1);
      assert.equal(res.msg.cmd.moveY, -1);
      assert.equal(res.msg.cmd.firing, true);
      assert.equal(res.msg.cmd.dash, false);
      assert.equal(res.msg.cmd.weaponId, 'rifle');
    }

    assert.equal(sanitizeCallsign('  <script>neo</script>  '), 'SCRIPTNEOSCRIPT');
    assert.equal(sanitizeCallsign('   '), 'RUNNER');
    assert.equal(sanitizeRoomCode(' k7m2 '), 'K7M2');
    assert.equal(sanitizeRoomCode('ab'), null);

    // Verify restored weapons (railgun & launcher) are accepted by protocol validator
    const railInput = parseClientMessage(JSON.stringify({
      type: 'input',
      cmd: { seq: 1, moveX: 0, moveY: 0, aimAngle: 0, firing: true, dash: false, overdrive: false, weaponId: 'railgun' },
    }));
    assert.equal(railInput.ok, true);
    const launcherUpg = parseClientMessage(JSON.stringify({
      type: 'upgrade_weapon', weaponId: 'launcher', stat: 'damage',
    }));
    assert.equal(launcherUpg.ok, true);

    // Verify MetaTalents clamping (0..5) on create_room & join_room
    const createWithMeta = parseClientMessage(JSON.stringify({
      type: 'create_room',
      mode: 'tournament',
      visibility: 'coop',
      rigId: 'netrunner',
      meta: { vitality: 99, firepower: -4, greed: 3.9, surge: 'hack' },
    }));
    assert.equal(createWithMeta.ok, true);
    if (createWithMeta.ok && createWithMeta.msg.type === 'create_room') {
      assert.equal(createWithMeta.msg.rigId, 'netrunner');
      assert.deepEqual(createWithMeta.msg.meta, {
        vitality: 5,
        firepower: 0,
        greed: 3,
        surge: 0,
      });
    }
  });

  it('throttles flood attempts with token-bucket RateLimiter and refills over time', () => {
    const limiter = new RateLimiter({ maxTokens: 5, refillPerSec: 10 });
    const t0 = 1000;

    for (let i = 0; i < 5; i++) {
      assert.equal(limiter.allow('client-1', 1, t0), true);
    }
    // 6th immediate call at same timestamp should be rejected
    assert.equal(limiter.allow('client-1', 1, t0), false);

    // After 250ms at 10 tokens/sec -> +2.5 tokens refilled
    assert.equal(limiter.allow('client-1', 1, t0 + 250), true);
    assert.equal(limiter.allow('client-1', 1, t0 + 250), true);
    assert.equal(limiter.allow('client-1', 1, t0 + 250), false);

    // Separate client has independent bucket
    assert.equal(limiter.allow('client-2', 1, t0), true);
  });
});
