import { describe, expect, it } from 'vitest';
import { getPreferredMarkerTarget } from '../game/aim';
import { MatchEngine } from '../game/engine';
import { predictIntercept } from '../game/prediction';
import { createRacket } from '../game/racket';
import { RULES } from '../game/tuning';
import type { ClientMessage, SnapshotMessage } from './protocol';
import { PROTOCOL_VERSION, createSnapshotPayload } from './protocol';
import { OnlineMatchSession } from './onlineMatchSession';

function makeSnapshot(overrides: Partial<SnapshotMessage> = {}): SnapshotMessage {
  return {
    v: PROTOCOL_VERSION,
    t: 'snapshot',
    seq: 1,
    tick: 0,
    phase: 'ready',
    score: { player: 0, rival: 0 },
    rallyCount: 0,
    server: 'player',
    pointsToWin: 7,
    winner: null,
    paused: false,
    eventSeq: 0,
    ball: {
      x: 0,
      y: 0.55,
      z: 1.72,
      vx: 0,
      vy: 0,
      vz: 0,
      spinX: 0,
      spinY: 0,
      spinZ: 0,
      live: false,
      lastHitter: null,
      bouncesSinceHit: 0,
      lastBounceSide: null,
      isSmash: false,
      strikeZonePassed: false,
      power: 0,
      aimPrecision: 0,
    },
    rackets: {
      player: { x: 0, y: 0.75, z: 1.95, vx: 0, vy: 0, swing: 'idle', smashChargeMs: 0 },
      rival: { x: 0, y: 0.75, z: -1.95, vx: 0, vy: 0, swing: 'idle', smashChargeMs: 0 },
    },
    racketHp: { player: 100, rival: 100 },
    ...overrides,
  };
}

function servingSnapshot(side: 'player' | 'rival'): SnapshotMessage {
  const engine = new MatchEngine({
    seed: 42,
    initialServer: side,
    readyTicks: 1,
    pointPauseTicks: 1,
  });
  engine.step();
  return createSnapshotPayload(
    engine.state,
    { player: createRacket('player'), rival: createRacket('rival') },
    { seq: 1, paused: false, eventSeq: 0 },
  );
}

function createSession(side: 'player' | 'rival' = 'player', seed = 42) {
  const sent: ClientMessage[] = [];
  let now = 1_000;
  const session = new OnlineMatchSession({
    send: (message) => sent.push(message),
    clock: () => now,
  });
  session.configure({ side, seed });
  return {
    session,
    sent,
    setNow: (value: number) => {
      now = value;
    },
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
  };
}

describe('OnlineMatchSession interpolation & prediction (TASK-029)', () => {
  it('configures per-side defaults, clamps aim, and relocates markers per turn', () => {
    const playerRig = createSession('player');
    playerRig.session.setAim({ x: 9, z: 9 });
    playerRig.session.update(1 / 60, playerRig.now());
    expect(playerRig.session.player.aim).toEqual({ x: 0.72, z: -1.25 });
    expect(playerRig.session.ownRacket.side).toBe('player');
    expect(playerRig.session.opponentRacket.side).toBe('rival');

    const rivalRig = createSession('rival');
    expect(rivalRig.session.player.aim).toEqual({ x: 0, z: 0.8 });
    expect(rivalRig.session.ownRacket).toBe(rivalRig.session.rival.racket);
    expect(rivalRig.session.opponentRacket).toBe(rivalRig.session.player.racket);
    expect(rivalRig.session.ownRacket.pos.z).toBeCloseTo(-1.95, 5);
    expect(rivalRig.session.player.preferredMarker.z).toBeGreaterThan(0);
  });

  it('interpolates ball and opponent racket between 30 Hz snapshots', () => {
    const rig = createSession('player');
    const first = makeSnapshot({
      seq: 1,
      tick: 4,
      phase: 'rally',
      ball: {
        ...makeSnapshot().ball,
        x: 0,
        y: 1,
        z: 1,
        vx: 1,
        vy: 0,
        vz: -2,
        live: true,
        lastHitter: 'rival',
      },
      rackets: {
        player: { x: 0, y: 0.75, z: 1.95, vx: 0, vy: 0, swing: 'idle', smashChargeMs: 0 },
        rival: { x: -0.4, y: 0.6, z: -1.95, vx: 1, vy: 0, swing: 'windup', smashChargeMs: 120 },
      },
    });
    const second = makeSnapshot({
      seq: 2,
      tick: 8,
      phase: 'rally',
      ball: { ...first.ball, x: 1, y: 0.8, z: 0, vx: 2, vy: 0, vz: -2 },
      rackets: {
        player: first.rackets.player,
        rival: { x: 0.4, y: 0.68, z: -1.95, vx: 2, vy: 0, swing: 'strike', smashChargeMs: 80 },
      },
    });

    rig.session.applySnapshot(first, 1_000);
    rig.session.update(0, 1_000);
    expect(rig.session.engine.state.ball.pos).toMatchObject({ x: 0, y: 1, z: 1 });
    expect(rig.session.rival.racket.pos.x).toBeCloseTo(-0.4, 5);
    expect(rig.session.rival.racket.swing).toBe('windup');

    rig.session.applySnapshot(second, 1_033);
    // Halfway through the next 33 ms snapshot interval.
    rig.session.update(0, 1_049.5);
    expect(rig.session.engine.state.ball.pos.x).toBeCloseTo(0.5, 1);
    expect(rig.session.engine.state.ball.pos.y).toBeCloseTo(0.9, 1);
    expect(rig.session.engine.state.ball.pos.z).toBeCloseTo(0.5, 1);
    expect(rig.session.engine.state.ball.vel.x).toBe(2);
    expect(rig.session.rival.racket.pos.x).toBeCloseTo(0, 1);
    expect(rig.session.rival.racket.pos.y).toBeCloseTo(0.64, 1);
    expect(rig.session.rival.racket.swing).toBe('strike');
    // Opponent racket is snapshot-driven; own racket is locally predicted.
    expect(rig.session.player.racket.pos.z).toBeCloseTo(1.95, 5);
  });

  it('maps lastHitter and Smash cues to local perspective for both sides', () => {
    const rivalRig = createSession('rival');
    const incomingForRival = makeSnapshot({
      phase: 'rally',
      ball: { ...makeSnapshot().ball, live: true, lastHitter: 'player', isSmash: true },
    });
    rivalRig.session.applySnapshot(incomingForRival, 1_000);
    rivalRig.session.update(0, 1_000);
    // Own side is server `rival`; opponent (server `player`) maps to local `rival`.
    expect(rivalRig.session.engine.state.ball.lastHitter).toBe('rival');
    expect(rivalRig.session.engine.state.ball.isSmash).toBe(true);
  });

  it('predicts the incoming intercept, steps the own racket with counter-steer, and exposes cue fields', () => {
    const rig = createSession('player');
    const snapshot = servingSnapshot('rival');
    const prediction = predictIntercept(
      {
        pos: { x: snapshot.ball.x, y: snapshot.ball.y, z: snapshot.ball.z },
        vel: { x: snapshot.ball.vx, y: snapshot.ball.vy, z: snapshot.ball.vz },
        spin: { x: snapshot.ball.spinX, y: snapshot.ball.spinY, z: snapshot.ball.spinZ },
        live: snapshot.ball.live,
        lastHitter: snapshot.ball.lastHitter,
        bouncesSinceHit: snapshot.ball.bouncesSinceHit,
        lastBounceSide: snapshot.ball.lastBounceSide,
        isSmash: snapshot.ball.isSmash,
        strikeZonePassed: snapshot.ball.strikeZonePassed,
        power: snapshot.ball.power,
        aimPrecision: snapshot.ball.aimPrecision,
      },
      'player',
    );
    expect(prediction).not.toBeNull();
    rig.session.applySnapshot(snapshot, 1_000);
    rig.session.update(0, 1_000);

    const expectedIdeal =
      snapshot.tick + (prediction?.ticksUntil ?? 0) - RULES.swingLeadTicks;
    expect(rig.session.player.idealSwingTick).toBe(expectedIdeal);
    expect(rig.session.player.timingCueVisible).toBe(true);
    expect(rig.session.player.preferredMarker).toEqual(
      getPreferredMarkerTarget(42, 1),
    );

    rig.session.setAim({ x: 0.5, z: -0.8 });
    for (let frame = 0; frame < 30; frame += 1) {
      rig.advance(1000 / 60);
      rig.session.update(1 / 60, rig.now());
    }
    // Racket target = intercept shifted opposite aim by aimCounterSteer.
    const intercept = prediction?.position;
    expect(intercept).toBeDefined();
    expect(rig.session.ownRacket.target.x).toBeCloseTo(
      (intercept?.x ?? 0) - 0.5 * 0.62,
      5,
    );
    expect(rig.session.ownRacket.pos.x).toBeLessThan(rig.session.ownRacket.target.x + 0.5);
    expect(rig.session.ownRacket.pos.z).toBeCloseTo(1.95, 5);
    // Marker/aim live on the opponent half for the local player.
    expect(rig.session.player.aim.z).toBeLessThan(0);
    expect(rig.session.player.preferredMarker.z).toBeLessThan(0);
  });

  it('handles the rival-side human controller symmetrically', () => {
    const rig = createSession('rival');
    const snapshot = servingSnapshot('player');
    rig.session.applySnapshot(snapshot, 1_000);
    rig.session.update(0, 1_000);
    expect(rig.session.player.idealSwingTick).not.toBeNull();
    expect(rig.session.player.timingCueVisible).toBe(true);

    rig.session.setAim({ x: -0.4, z: 0.9 });
    for (let frame = 0; frame < 30; frame += 1) {
      rig.advance(1000 / 60);
      rig.session.update(1 / 60, rig.now());
    }
    expect(rig.session.ownRacket.side).toBe('rival');
    expect(rig.session.ownRacket.pos.z).toBeCloseTo(-1.95, 5);
    expect(rig.session.player.aim.z).toBeGreaterThan(0);
    expect(rig.session.player.preferredMarker.z).toBeGreaterThan(0);
  });

  it('hides timing cues when not incoming or after the local swing', () => {
    const rig = createSession('player');
    rig.session.applySnapshot(makeSnapshot(), 1_000);
    rig.session.update(0, 1_000);
    expect(rig.session.player.timingCueVisible).toBe(false);
    expect(rig.session.player.idealSwingTick).toBeNull();

    const snapshot = servingSnapshot('rival');
    rig.session.applySnapshot(snapshot, 1_100);
    rig.session.update(0, 1_100);
    expect(rig.session.player.timingCueVisible).toBe(true);
    rig.session.queuePlayerCommand({ type: 'swingDown', atTick: 0 }, 1_101);
    expect(rig.session.player.timingCueVisible).toBe(false);
  });
});

describe('OnlineMatchSession outbound inputs (TASK-029)', () => {
  it('flushes throttled aim updates with monotonic seq', () => {
    const rig = createSession('player');
    rig.session.applySnapshot(servingSnapshot('rival'), 1_000);
    rig.session.setAim({ x: 0.3, z: -0.8 });
    rig.session.flushAim(1_000);
    expect(rig.sent).toHaveLength(1);
    expect(rig.sent[0]).toMatchObject({
      v: PROTOCOL_VERSION,
      t: 'aim',
      x: 0.3,
      z: -0.8,
      seq: 1,
    });

    rig.session.flushAim(1_010);
    expect(rig.sent).toHaveLength(1);
    rig.session.flushAim(1_020);
    expect(rig.sent).toHaveLength(1); // unchanged aim is not re-sent

    rig.session.setAim({ x: 0.32, z: -0.8 });
    rig.session.flushAim(1_020);
    expect(rig.sent).toHaveLength(2);
    expect(rig.sent[1]).toMatchObject({ t: 'aim', x: 0.32, z: -0.8, seq: 2 });

    rig.session.setAim({ x: 0.34, z: -0.8 });
    rig.session.flushAim(1_024);
    expect(rig.sent).toHaveLength(2); // < 16 ms since the last send
    rig.session.flushAim(1_036);
    expect(rig.sent).toHaveLength(3);
    expect(rig.sent[2]).toMatchObject({ t: 'aim', x: 0.34, z: -0.8, seq: 3 });
  });

  it('stamps swing/smash inputs with the estimated server tick including RTT', () => {
    const rig = createSession('player');
    const snapshot = servingSnapshot('rival'); // tick 1
    rig.session.setRtt(40); // 20 ms one-way = 2.4 ticks
    rig.session.applySnapshot(snapshot, 1_000);
    rig.session.update(0, 1_000);

    rig.session.queuePlayerCommand({ type: 'swingDown', atTick: 0 }, 1_020);
    const swing = rig.sent[0];
    expect(swing).toMatchObject({ v: PROTOCOL_VERSION, t: 'swing', seq: 1 });
    if (swing.t === 'swing') {
      // 1 + (20 + 20) / 8.333 ≈ 5.8 → rounded to 6.
      expect(swing.atTick).toBe(6);
    }
    expect(rig.session.ownRacket.swing).toBe('windup');
  });

  it('mirrors the one-attempt rule and smash charge/up flow', () => {
    const rig = createSession('player');
    rig.session.applySnapshot(servingSnapshot('rival'), 1_000);
    rig.session.update(0, 1_000);

    rig.session.queuePlayerCommand({ type: 'smashDown', atTick: 0 }, 1_010);
    rig.session.queuePlayerCommand({ type: 'smashDown', atTick: 0 }, 1_020);
    rig.advance(140);
    rig.session.update(0.14, rig.now());
    expect(rig.session.ownRacket.smashChargeMs).toBeGreaterThanOrEqual(120);

    rig.session.queuePlayerCommand({ type: 'smashUp', atTick: 0 }, rig.now());
    const types = rig.sent.map((message) => message.t);
    expect(types).toEqual(['smashDown', 'smashUp']);
    expect(rig.session.ownRacket.swing).toBe('windup');
    const seqs = rig.sent.map((message) => ('seq' in message ? message.seq : null));
    expect(seqs).toEqual([1, 2]);

    // Second swing for the same incoming ball is ignored.
    rig.session.queuePlayerCommand({ type: 'smashUp', atTick: 0 }, rig.now());
    rig.session.queuePlayerCommand({ type: 'swingDown', atTick: 0 }, rig.now());
    expect(rig.sent).toHaveLength(2);
  });

  it('ignores swings outside an incoming ball and resets on point/matchEnd', () => {
    const rig = createSession('player');
    rig.session.applySnapshot(makeSnapshot(), 1_000);
    rig.session.queuePlayerCommand({ type: 'swingDown', atTick: 0 }, 1_001);
    expect(rig.sent).toHaveLength(0);

    const incoming = servingSnapshot('rival');
    rig.session.applySnapshot(incoming, 1_100);
    rig.session.update(0, 1_100);
    rig.session.queuePlayerCommand({ type: 'swingDown', atTick: 0 }, 1_100);
    expect(rig.sent).toHaveLength(1);

    // New rally resets the attempt flag and moves the marker again.
    const nextIncoming = {
      ...incoming,
      seq: 2,
      tick: incoming.tick + 60,
      rallyCount: 3,
    };
    rig.session.applySnapshot(nextIncoming, 1_200);
    rig.session.update(0, 1_200);
    expect(rig.session.player.preferredMarker).toEqual(
      getPreferredMarkerTarget(42, 2),
    );
    rig.session.queuePlayerCommand({ type: 'swingDown', atTick: 0 }, 1_200);
    expect(rig.sent).toHaveLength(2);

    rig.session.applySnapshot(
      { ...nextIncoming, seq: 3, tick: incoming.tick + 90, phase: 'matchEnd', winner: 'rival' },
      1_300,
    );
    rig.session.update(0, 1_300);
    expect(rig.session.player.timingCueVisible).toBe(false);
    expect(rig.session.engine.state.phase).toBe('matchEnd');
  });
});
