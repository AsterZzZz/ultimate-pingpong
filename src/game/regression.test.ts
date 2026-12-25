import { describe, expect, it } from 'vitest';
import { createAdaptiveAiProfile } from './adaptiveAi';
import { MatchEngine } from './engine';
import { MatchSession, type MatchAdvanceResult } from './matchSession';
import { AI, TABLE } from './tuning';
import type { BallState, GameEvent, MatchState, PointReason, Side } from './types';

function stepUntilPoint(engine: MatchEngine, maxTicks = 600): GameEvent[] {
  const events: GameEvent[] = [];
  for (let index = 0; index < maxTicks; index += 1) {
    engine.step();
    const tickEvents = engine.drainEvents();
    events.push(...tickEvents);
    if (tickEvents.some((event) => event.type === 'point')) {
      return events;
    }
  }
  throw new Error(`Point not reached within ${maxTicks} ticks`);
}

/** Serves, waits for the receiver bounce + strike zone, then runs `act`. */
function rallyToRivalStrike(
  seed: number,
  act?: (engine: MatchEngine) => void,
): MatchEngine {
  const engine = new MatchEngine({ seed, readyTicks: 1, pointPauseTicks: 1 });
  engine.step();
  engine.drainEvents();
  let bounced = false;
  let zoned = false;
  for (let tick = 0; tick < 600 && !(bounced && zoned); tick += 1) {
    engine.step();
    for (const event of engine.drainEvents()) {
      if (event.type === 'bounce' && event.surface === 'table' && event.side === 'rival') {
        bounced = true;
      }
      if (event.type === 'strikeZone' && event.side === 'rival') {
        zoned = true;
      }
    }
  }
  expect(bounced).toBe(true);
  expect(zoned).toBe(true);
  act?.(engine);
  return engine;
}

function findMishitSeed(kind: 'net' | 'own_half'): number {
  for (let seed = 1; seed <= 200; seed += 1) {
    const engine = rallyToRivalStrike(seed, (e) => {
      expect(e.applyMishit('rival')).not.toBeNull();
    });
    const events = stepUntilPoint(engine);
    const point = events.find((event) => event.type === 'point');
    if (point?.type === 'point' && point.reason === kind) {
      return seed;
    }
  }
  throw new Error(`No seed produced a ${kind} mishit within 200 seeds`);
}

describe('MatchEngine fault-path integration (TASK-016)', () => {
  it('routes a mishit into the net through the real engine loop', () => {
    const seed = findMishitSeed('net');
    const engine = rallyToRivalStrike(seed, (e) => {
      expect(e.applyMishit('rival')).not.toBeNull();
    });
    const events = stepUntilPoint(engine);
    const bounce = events.find((event) => event.type === 'bounce');
    expect(bounce).toMatchObject({ type: 'bounce', surface: 'net', side: null });
    const point = events.find((event) => event.type === 'point');
    expect(point).toMatchObject({
      type: 'point',
      winner: 'player',
      reason: 'net',
      score: { player: 1, rival: 0 },
    });
    expect(engine.state.phase).toBe('point');
    expect(engine.state.lastPoint).toMatchObject({
      winner: 'player',
      loser: 'rival',
      reason: 'net',
    });

    // Deterministic rerun for the same seed.
    const replay = rallyToRivalStrike(seed, (e) => {
      e.applyMishit('rival');
    });
    expect(stepUntilPoint(replay)).toEqual(events);
  });

  it('routes a mishit onto the hitter own half through the real engine loop', () => {
    const seed = findMishitSeed('own_half');
    const engine = rallyToRivalStrike(seed, (e) => {
      expect(e.applyMishit('rival')).not.toBeNull();
    });
    const events = stepUntilPoint(engine);
    const tableBounce = events.find(
      (event) => event.type === 'bounce' && event.surface === 'table',
    );
    // The only table bounce after the hit is on the rival's own half.
    expect(tableBounce).toMatchObject({ type: 'bounce', side: 'rival' });
    const point = events.find((event) => event.type === 'point');
    expect(point).toMatchObject({ type: 'point', winner: 'player', reason: 'own_half' });
    expect(engine.state.lastPoint?.reason).toBe('own_half');
  });

  it('awards an out fault when an unbounced ball crosses the receiver miss line', () => {
    const engine = new MatchEngine({ seed: 1, readyTicks: 0, pointPauseTicks: 1 });
    engine.step();
    engine.drainEvents();
    const state = engine.state as MatchState;
    // White-box arrangement: the served ball (last hitter player) flies past
    // the rival miss line without ever bouncing on the rival half.
    state.ball.pos.x = 0;
    state.ball.pos.y = 1;
    state.ball.pos.z = -2.2;
    state.ball.vel.x = 0;
    state.ball.vel.y = 0.5;
    state.ball.vel.z = -8;
    state.ball.spin.x = 0;
    state.ball.spin.y = 0;
    state.ball.spin.z = 0;
    state.ball.bouncesSinceHit = 0;
    state.ball.lastBounceSide = null;
    state.ball.strikeZonePassed = false;

    const events: GameEvent[] = [];
    for (let tick = 0; tick < 200; tick += 1) {
      engine.step();
      const tickEvents = engine.drainEvents();
      events.push(...tickEvents);
      if (tickEvents.some((event) => event.type === 'point')) {
        break;
      }
    }
    expect(events.some((event) => event.type === 'bounce')).toBe(false);
    const point = events.find((event) => event.type === 'point');
    expect(point).toMatchObject({
      type: 'point',
      winner: 'rival',
      reason: 'out',
      score: { player: 0, rival: 1 },
    });
    expect(engine.state.lastPoint).toMatchObject({
      winner: 'rival',
      loser: 'player',
      reason: 'out',
    });
  });

  it('awards a second table bounce to the last hitter', () => {
    const engine = new MatchEngine({ seed: 1, readyTicks: 0, pointPauseTicks: 1 });
    engine.step();
    engine.drainEvents();
    // White-box arrangement: place a live ball falling onto the receiver half
    // with one valid bounce already recorded, so the next bounce is the second.
    const state = engine.state as MatchState;
    state.phase = 'rally';
    state.rallyCount = 2;
    const arrangedBall: BallState = {
      pos: { x: 0, y: 0.5, z: -0.9 },
      vel: { x: 0, y: -3, z: 0 },
      spin: { x: 0, y: 0, z: 0 },
      live: true,
      lastHitter: 'player',
      bouncesSinceHit: 1,
      lastBounceSide: 'rival',
      isSmash: false,
      strikeZonePassed: true,
      power: 0.4,
      aimPrecision: 0,
    };
    state.ball = arrangedBall;

    const events: GameEvent[] = [];
    for (let tick = 0; tick < 300; tick += 1) {
      engine.step();
      const tickEvents = engine.drainEvents();
      events.push(...tickEvents);
      if (tickEvents.some((event) => event.type === 'point')) {
        break;
      }
    }
    const point = events.find((event) => event.type === 'point');
    expect(point).toMatchObject({
      type: 'point',
      winner: 'player',
      reason: 'second_bounce',
      score: { player: 1, rival: 0 },
    });
    expect(events.find((event) => event.type === 'bounce')).toMatchObject({
      surface: 'table',
      side: 'rival',
    });
    // TASK-025: failing to return the second bounce drains the receiver 12 HP.
    expect(events.find((event) => event.type === 'racketHp')).toMatchObject({
      type: 'racketHp',
      side: 'rival',
      hp: 88,
      delta: -12,
      cause: 'missed_return',
    });
    expect(engine.state.racketHp.rival).toBe(88);
    expect(TABLE.ballRadius).toBeGreaterThan(0);
  });
});

interface ScriptedRun {
  session: MatchSession;
  events: GameEvent[];
}

/**
 * Deterministic scripted session used as a golden regression: the player aims
 * at the current preferred marker each turn, returns at the ideal swing tick,
 * smashes every third turn (charged 20 ticks before the ideal press), and
 * deliberately skips every fifth turn so both sides score and adaptive D
 * moves in both directions.
 */
function runScriptedSession(
  seed: number,
  onFrame?: (result: MatchAdvanceResult, session: MatchSession) => void,
): ScriptedRun {
  const session = new MatchSession({ seed, readyTicks: 1, pointPauseTicks: 1 });
  const events: GameEvent[] = [];
  let turnKey = -1;
  let turnIndex = 0;

  for (
    let frame = 0;
    frame < 60 * 240 && session.engine.state.phase !== 'matchEnd';
    frame += 1
  ) {
    const player = session.player;
    const state = session.engine.state;
    if (
      player.awaitingContact &&
      player.idealSwingTick !== null &&
      state.rallyCount !== turnKey
    ) {
      turnKey = state.rallyCount;
      const ideal = player.idealSwingTick;
      const marker = player.preferredMarker;
      session.queuePlayerCommand({ type: 'aim', target: { x: marker.x, z: marker.z } });
      const planned = turnIndex;
      turnIndex += 1;
      if (planned % 5 === 4) {
        // Deliberate no-swing turn: the racket shanks if the ball is in reach,
        // or the ball passes, giving the rival points and adaptive variety.
      } else if (planned % 3 === 2) {
        session.queuePlayerCommand({ type: 'smashDown', atTick: ideal - 20 });
        session.queuePlayerCommand({ type: 'smashUp', atTick: ideal });
      } else {
        session.queuePlayerCommand({ type: 'swingDown', atTick: ideal });
      }
    }
    const result = session.advance(1000 / 60);
    events.push(...result.events);
    onFrame?.(result, session);
  }
  return { session, events };
}

function digestEvents(events: GameEvent[]): string {
  let hash = 2166136261;
  const feed = (text: string): void => {
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
  };
  for (const event of events) {
    switch (event.type) {
      case 'serve':
        feed(`serve:${event.server}:${event.tick};`);
        break;
      case 'strikeZone':
        feed(`zone:${event.side}:${event.tick};`);
        break;
      case 'bounce':
        feed(`bounce:${event.surface}:${event.side ?? 'none'}:${event.tick};`);
        break;
      case 'hit':
        feed(
          `hit:${event.hit.side}:${event.hit.grade}:${event.hit.shot}:${event.hit.tier}:` +
            `${event.hit.aimPrecision.toFixed(3)}:${event.hit.tick};`,
        );
        break;
      case 'point':
        feed(
          `point:${event.winner}:${event.reason}:` +
            `${event.score.player}-${event.score.rival}:${event.tick};`,
        );
        break;
      case 'matchEnd':
        feed(
          `end:${event.winner}:${event.score.player}-${event.score.rival}:${event.tick};`,
        );
        break;
      case 'impactEnd':
        feed(`impactEnd:${event.tier};`);
        break;
      case 'racketHp':
        feed(
          `hp:${event.side}:${event.hp}:${event.delta}:${event.cause}:${event.tick};`,
        );
        break;
      case 'racketBreak':
        feed(`break:${event.side}:${event.cause}:${event.tick};`);
        break;
    }
  }
  return hash.toString(16).padStart(8, '0');
}

const SCRIPTED_SEED = 20261225;
// Golden FNV-1a digest of the scripted full-match event stream (seed above).
// Update ONLY when a deliberate tuning/AI change alters the simulation.
// TASK-025: updated from bea7f254 to include racketHp/racketBreak events.
const GOLDEN_DIGEST = '55fa51a3';

describe('Deterministic simulation and AI regression (TASK-016)', () => {
  it('reproduces the golden scripted full match for the same seed', () => {
    const first = runScriptedSession(SCRIPTED_SEED);
    const second = runScriptedSession(SCRIPTED_SEED);

    expect(first.events).toEqual(second.events);
    expect(first.session.engine.state).toEqual(second.session.engine.state);
    expect(digestEvents(first.events)).toBe(GOLDEN_DIGEST);

    const state = first.session.engine.state;
    expect(state.phase).toBe('matchEnd');
    expect(state.winner).not.toBeNull();
    expect(Math.max(state.score.player, state.score.rival)).toBe(7);
    expect(first.events.filter((event) => event.type === 'matchEnd')).toHaveLength(1);
    expect(first.events.filter((event) => event.type === 'point').length).toBeGreaterThanOrEqual(
      7,
    );

    const hits = first.events.filter((event) => event.type === 'hit');
    expect(hits.some((event) => event.hit.grade === 'PERFECT')).toBe(true);
    expect(hits.some((event) => event.hit.tier === 'SMASH')).toBe(true);
    expect(hits.some((event) => event.hit.aimPrecision === 1)).toBe(true);

    // TASK-025: HP stays in bounds and the event stream carries both types.
    const hpEvents = first.events.filter((event) => event.type === 'racketHp');
    expect(hpEvents.length).toBeGreaterThan(0);
    expect(
      hpEvents.every((event) => event.hp >= 0 && event.hp <= 100),
    ).toBe(true);
    expect(
      hpEvents.some((event) => event.cause === 'perfect') &&
        hpEvents.some((event) => event.cause === 'smash_cost'),
    ).toBe(true);
  });

  it('diverges for a different seed', () => {
    const a = runScriptedSession(SCRIPTED_SEED);
    const b = runScriptedSession(SCRIPTED_SEED + 1);
    expect(a.events).not.toEqual(b.events);
    expect(a.session.engine.state.rngState).not.toBe(b.session.engine.state.rngState);
  });

  it('keeps adaptive difficulty bounded, point-driven, and profile-consistent', () => {
    let previousDifficulty: number = AI.adaptive.startDifficulty;
    let pointFrames = 0;
    const reasons = new Set<PointReason>();

    const run = runScriptedSession(SCRIPTED_SEED, (result, session) => {
      const state = session.engine.state;
      // Core simulation invariants hold on every simulated frame.
      expect(Number.isFinite(state.ball.pos.x)).toBe(true);
      expect(Number.isFinite(state.ball.pos.y)).toBe(true);
      expect(Number.isFinite(state.ball.pos.z)).toBe(true);
      expect(state.score.player).toBeGreaterThanOrEqual(0);
      expect(state.score.rival).toBeGreaterThanOrEqual(0);
      expect(state.rallyCount).toBeGreaterThanOrEqual(0);
      expect(state.racketHp.player).toBeGreaterThanOrEqual(0);
      expect(state.racketHp.player).toBeLessThanOrEqual(100);
      expect(state.racketHp.rival).toBeGreaterThanOrEqual(0);
      expect(state.racketHp.rival).toBeLessThanOrEqual(100);

      const adaptive = session.adaptive;
      expect(adaptive).not.toBeNull();
      if (!adaptive) {
        return;
      }
      const difficulty = adaptive.difficulty;
      expect(difficulty).toBeGreaterThanOrEqual(AI.adaptive.minDifficulty);
      expect(difficulty).toBeLessThanOrEqual(AI.adaptive.maxDifficulty);

      const scoredPoint = result.events.some((event) => event.type === 'point');
      if (scoredPoint) {
        pointFrames += 1;
        expect(Math.abs(difficulty - previousDifficulty)).toBeLessThanOrEqual(
          AI.adaptive.step + 1e-9,
        );
        // The rival profile remaps to the tracker scalar at point end.
        expect(session.rival.profile).toEqual(createAdaptiveAiProfile(difficulty));
      } else {
        expect(difficulty).toBe(previousDifficulty);
      }
      previousDifficulty = difficulty;
    });

    for (const event of run.events) {
      if (event.type === 'point') {
        reasons.add(event.reason);
      }
    }
    expect(pointFrames).toBeGreaterThanOrEqual(7);
    expect(run.session.engine.state.phase).toBe('matchEnd');
    // Scripted play exercises several ruling paths end-to-end.
    expect(reasons.size).toBeGreaterThanOrEqual(1);
    expect(run.session.rival.profile.skill).toBeCloseTo(
      run.session.adaptive?.difficulty ?? -1,
      8,
    );
  });

  it('keeps all scores and events valid for every side configuration', () => {
    for (const side of ['player', 'rival'] as const satisfies readonly Side[]) {
      const session = new MatchSession({
        seed: 77,
        initialServer: side,
        readyTicks: 1,
        pointPauseTicks: 1,
        aiSkill: 0.5,
      });
      const events: GameEvent[] = [];
      for (
        let frame = 0;
        frame < 60 * 240 && session.engine.state.phase !== 'matchEnd';
        frame += 1
      ) {
        events.push(...session.advance(1000 / 60).events);
      }
      expect(events[0]).toMatchObject({ type: 'serve', server: side });
      expect(session.engine.state.phase).toBe('matchEnd');
      expect(Math.max(session.engine.state.score.player, session.engine.state.score.rival)).toBe(
        7,
      );
    }
  });
});
