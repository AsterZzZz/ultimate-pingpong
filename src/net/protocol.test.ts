import { describe, expect, it } from 'vitest';
import { MatchEngine } from '../game/engine';
import { createRacket } from '../game/racket';
import {
  DEFAULT_SERVER_PORT,
  HEALTH_PATH,
  MATCH_POINTS_TO_WIN,
  PROTOCOL_VERSION,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  SNAPSHOT_HZ,
  SNAPSHOT_INTERVAL_TICKS,
  WS_PATH,
  ballStateFromSnapshot,
  createSnapshotPayload,
  encodeClientMessage,
  encodeServerMessage,
  isValidRoomCode,
  makeAimMessage,
  normalizeRoomCode,
  parseClientMessage,
  parseServerMessage,
  roomCodeFromBytes,
  roundSnapshotValue,
} from './protocol';

describe('online protocol constants & room codes (TASK-028)', () => {
  it('exposes stable protocol/hosting constants', () => {
    expect(PROTOCOL_VERSION).toBe(1);
    expect(DEFAULT_SERVER_PORT).toBe(8787);
    expect(WS_PATH).toBe('/ws');
    expect(HEALTH_PATH).toBe('/health');
    expect(SNAPSHOT_HZ).toBe(30);
    expect(SNAPSHOT_INTERVAL_TICKS).toBe(4);
    expect(MATCH_POINTS_TO_WIN).toBe(7);
    expect(ROOM_CODE_LENGTH).toBe(6);
    expect(ROOM_CODE_ALPHABET).toHaveLength(32);
    expect(new Set(ROOM_CODE_ALPHABET).size).toBe(32);
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[01OI]/);
  });

  it('normalizes, validates, and generates unambiguous 6-char codes', () => {
    expect(normalizeRoomCode(' k7m2qx ')).toBe('K7M2QX');
    expect(normalizeRoomCode('k7m2qx')).toBe('K7M2QX');
    expect(normalizeRoomCode('K7M2Q')).toBeNull();
    expect(normalizeRoomCode('K7M2Q0')).toBeNull();
    expect(normalizeRoomCode('K7M2QO')).toBeNull();
    expect(normalizeRoomCode('K7M2QI')).toBeNull();
    expect(normalizeRoomCode('K7M2Q1')).toBeNull();
    expect(normalizeRoomCode(42)).toBeNull();
    expect(isValidRoomCode('K7M2QX')).toBe(true);
    expect(isValidRoomCode('k7m2qx')).toBe(false);

    expect(roomCodeFromBytes(new Uint8Array([0, 1, 2, 3, 4, 5]))).toBe('ABCDEF');
    expect(roomCodeFromBytes(new Uint8Array([255, 255, 255, 255, 255, 255]))).toBe('999999');
    expect(() => roomCodeFromBytes(new Uint8Array([1, 2, 3]))).toThrow();
    const generated = roomCodeFromBytes(
      new Uint8Array([11, 4, 10, 24, 16, 6, 1, 2]),
    );
    expect(isValidRoomCode(generated)).toBe(true);
    expect(generated).toHaveLength(6);
  });
});

describe('client→server message validation (TASK-028)', () => {
  const v = PROTOCOL_VERSION;

  it('parses create/join/ready/leave/ping envelopes from objects, strings, and bytes', () => {
    expect(parseClientMessage({ v, t: 'create' })).toEqual({
      ok: true,
      value: { v, t: 'create' },
    });
    const encoded = encodeClientMessage({ v, t: 'create' });
    expect(parseClientMessage(encoded)).toEqual({
      ok: true,
      value: { v, t: 'create' },
    });
    expect(parseClientMessage(new TextEncoder().encode(encoded))).toEqual({
      ok: true,
      value: { v, t: 'create' },
    });

    expect(parseClientMessage({ v, t: 'join', code: ' k7m2qx ' })).toEqual({
      ok: true,
      value: { v, t: 'join', code: 'K7M2QX' },
    });
    expect(parseClientMessage({ v, t: 'join', code: 'K7M2QX', token: 'tok_1' })).toEqual({
      ok: true,
      value: { v, t: 'join', code: 'K7M2QX', token: 'tok_1' },
    });
    expect(parseClientMessage({ v, t: 'join', code: 'BAD' })).toMatchObject({
      ok: false,
      code: 'invalid_code',
    });
    expect(
      parseClientMessage({ v, t: 'join', code: 'K7M2QX', token: 'x'.repeat(129) }),
    ).toMatchObject({ ok: false, code: 'invalid_message' });

    expect(parseClientMessage({ v, t: 'ready', ready: true })).toEqual({
      ok: true,
      value: { v, t: 'ready', ready: true },
    });
    expect(parseClientMessage({ v, t: 'ready', ready: 'yes' })).toMatchObject({
      ok: false,
      code: 'invalid_message',
    });
    expect(parseClientMessage({ v, t: 'leave' })).toEqual({
      ok: true,
      value: { v, t: 'leave' },
    });
    expect(parseClientMessage({ v, t: 'ping', id: 7, clientTime: 123.5 })).toEqual({
      ok: true,
      value: { v, t: 'ping', id: 7, clientTime: 123.5 },
    });
    expect(parseClientMessage({ v, t: 'ping', id: -1 })).toMatchObject({
      ok: false,
      code: 'invalid_message',
    });
  });

  it('validates tick-stamped inputs, aims, sequences, and rematch/pause', () => {
    expect(parseClientMessage({ v, t: 'aim', x: 0.2, z: -0.8 })).toEqual({
      ok: true,
      value: { v, t: 'aim', x: 0.2, z: -0.8 },
    });
    expect(
      parseClientMessage({ v, t: 'aim', x: 0.2, z: -0.8, atTick: 10, seq: 2 }),
    ).toEqual({
      ok: true,
      value: { v, t: 'aim', x: 0.2, z: -0.8, atTick: 10, seq: 2 },
    });
    expect(parseClientMessage({ v, t: 'aim', x: Number.NaN, z: 0 })).toMatchObject({
      ok: false,
      code: 'invalid_message',
    });
    expect(parseClientMessage({ v, t: 'aim', x: 0, z: 0, atTick: 1.5 })).toMatchObject({
      ok: false,
      code: 'invalid_tick',
    });
    expect(parseClientMessage({ v, t: 'aim', x: 0, z: 0, seq: -2 })).toMatchObject({
      ok: false,
      code: 'invalid_sequence',
    });

    for (const type of ['swing', 'smashDown', 'smashUp'] as const) {
      expect(parseClientMessage({ v, t: type, atTick: 42 })).toEqual({
        ok: true,
        value: { v, t: type, atTick: 42 },
      });
      expect(parseClientMessage({ v, t: type, atTick: 42, seq: 3 })).toEqual({
        ok: true,
        value: { v, t: type, atTick: 42, seq: 3 },
      });
      expect(parseClientMessage({ v, t: type })).toMatchObject({
        ok: false,
        code: 'invalid_tick',
      });
      expect(parseClientMessage({ v, t: type, atTick: -5 })).toMatchObject({
        ok: false,
        code: 'invalid_tick',
      });
      expect(parseClientMessage({ v, t: type, atTick: 42, seq: 1.5 })).toMatchObject({
        ok: false,
        code: 'invalid_sequence',
      });
    }

    expect(parseClientMessage({ v, t: 'pauseRequest' })).toEqual({
      ok: true,
      value: { v, t: 'pauseRequest' },
    });
    expect(parseClientMessage({ v, t: 'pauseRequest', paused: true, seq: 4 })).toEqual({
      ok: true,
      value: { v, t: 'pauseRequest', paused: true, seq: 4 },
    });
    expect(parseClientMessage({ v, t: 'pauseRequest', paused: false })).toEqual({
      ok: true,
      value: { v, t: 'pauseRequest', paused: false },
    });
    expect(parseClientMessage({ v, t: 'pauseRequest', paused: 'yes' })).toMatchObject({
      ok: false,
      code: 'invalid_message',
    });
    expect(parseClientMessage({ v, t: 'rematch', seq: 9 })).toEqual({
      ok: true,
      value: { v, t: 'rematch', seq: 9 },
    });
  });

  it('rejects malformed JSON, wrong versions, unknown types, and invalid payloads', () => {
    expect(parseClientMessage('{not-json')).toMatchObject({
      ok: false,
      code: 'invalid_json',
    });
    expect(parseClientMessage('[]')).toMatchObject({
      ok: false,
      code: 'invalid_message',
    });
    expect(parseClientMessage({ v: 99, t: 'create' })).toMatchObject({
      ok: false,
      code: 'version_mismatch',
    });
    expect(parseClientMessage({ t: 'create' })).toMatchObject({
      ok: false,
      code: 'version_mismatch',
    });
    expect(parseClientMessage({ v, t: 'teleport' })).toMatchObject({
      ok: false,
      code: 'unknown_type',
    });
  });

  it('parses server messages and encodes/decodes helpers', () => {
    expect(parseServerMessage({ v, t: 'pong', id: 1, serverTime: 5 })).toEqual({
      ok: true,
      value: { v, t: 'pong', id: 1, serverTime: 5 },
    });
    expect(
      parseServerMessage(encodeServerMessage({ v, t: 'error', code: 'room_full', message: 'Full' })),
    ).toEqual({
      ok: true,
      value: { v, t: 'error', code: 'room_full', message: 'Full' },
    });
    expect(parseServerMessage({ v, t: 'error', code: 42 })).toMatchObject({
      ok: false,
      code: 'invalid_message',
    });
    expect(parseServerMessage({ v: 2, t: 'welcome' })).toMatchObject({
      ok: false,
      code: 'version_mismatch',
    });
    expect(parseServerMessage('oops')).toMatchObject({ ok: false, code: 'invalid_json' });
    expect(makeAimMessage({ x: 0.1, z: -0.9 }, 4)).toEqual({
      v,
      t: 'aim',
      x: 0.1,
      z: -0.9,
      seq: 4,
    });
  });
});

describe('snapshot encoding helpers (TASK-028)', () => {
  it('rounds finite values and normalizes non-finite/negative zero', () => {
    expect(roundSnapshotValue(1.23456)).toBe(1.235);
    expect(roundSnapshotValue(1.23456, 2)).toBe(1.23);
    expect(roundSnapshotValue(Number.NaN)).toBe(0);
    expect(roundSnapshotValue(Number.POSITIVE_INFINITY)).toBe(0);
    expect(roundSnapshotValue(-0.0001)).toBe(0);
    expect(Object.is(roundSnapshotValue(-0.0001), -0)).toBe(false);
  });

  it('builds a compact snapshot from the engine state and rackets', () => {
    const engine = new MatchEngine({ seed: 5, readyTicks: 1, pointPauseTicks: 1 });
    engine.step();
    const state = engine.state;
    (state as { ball: { pos: { x: number; y: number; z: number } } }).ball.pos.x = 0.123456;
    state.racketHp.player = 84;
    const snapshot = createSnapshotPayload(
      state,
      { player: createRacket('player'), rival: createRacket('rival') },
      { seq: 3, paused: true, eventSeq: 11, winnerOverride: 'rival', phaseOverride: 'matchEnd' },
    );
    expect(snapshot).toMatchObject({
      v: PROTOCOL_VERSION,
      t: 'snapshot',
      seq: 3,
      tick: 1,
      phase: 'matchEnd',
      winner: 'rival',
      paused: true,
      eventSeq: 11,
      racketHp: { player: 84, rival: 100 },
    });
    expect(snapshot.ball.x).toBe(0.123);
    expect(snapshot.ball.live).toBe(true);
    expect(snapshot.rackets.player.z).toBeCloseTo(1.95, 3);
    expect(snapshot.rackets.rival.z).toBeCloseTo(-1.95, 3);

    const restored = ballStateFromSnapshot(snapshot.ball);
    expect(restored.pos.x).toBe(snapshot.ball.x);
    expect(restored.vel.z).toBe(snapshot.ball.vz);
    expect(restored.lastHitter).toBe('player');
    expect(restored.spin).toEqual({
      x: snapshot.ball.spinX,
      y: snapshot.ball.spinY,
      z: snapshot.ball.spinZ,
    });
  });
});
