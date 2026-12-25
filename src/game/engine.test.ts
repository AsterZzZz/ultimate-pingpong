import { describe, expect, it } from 'vitest';
import { MatchEngine } from './engine';
import { TABLE } from './tuning';
import type { GameEvent } from './types';

function collectSteps(engine: MatchEngine, ticks: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let index = 0; index < ticks; index += 1) {
    engine.step();
    events.push(...engine.drainEvents());
  }
  return events;
}

function stepUntil(
  engine: MatchEngine,
  predicate: (event: GameEvent) => boolean,
  maxTicks = 2000,
): GameEvent[] {
  const events: GameEvent[] = [];
  for (let index = 0; index < maxTicks; index += 1) {
    engine.step();
    const tickEvents = engine.drainEvents();
    events.push(...tickEvents);
    if (tickEvents.some(predicate)) {
      return events;
    }
  }
  throw new Error(`Condition not reached within ${maxTicks} ticks`);
}

function runNoInput(seed: number, ticks: number) {
  const engine = new MatchEngine({ seed, readyTicks: 1, pointPauseTicks: 1 });
  const events = collectSteps(engine, ticks);
  return { state: engine.state, events };
}

describe('MatchEngine', () => {
  it('starts in ready and auto-serves when the ready timer expires', () => {
    const engine = new MatchEngine({ seed: 123, readyTicks: 3, pointPauseTicks: 2 });

    expect(engine.state.phase).toBe('ready');
    expect(engine.state.tick).toBe(0);
    expect(engine.state.seed).toBe(123);
    expect(engine.state.score).toEqual({ player: 0, rival: 0 });
    expect(engine.state.server).toBe('player');
    expect(engine.state.pointsToWin).toBe(7);
    expect(engine.state.ball.live).toBe(false);

    expect(collectSteps(engine, 2)).toEqual([]);
    expect(engine.state.phase).toBe('ready');
    expect(engine.state.tick).toBe(2);

    const events = collectSteps(engine, 1);
    expect(events).toEqual([{ type: 'serve', server: 'player', tick: 3 }]);
    expect(engine.state.phase).toBe('rally');
    expect(engine.state.rallyCount).toBe(1);
    expect(engine.state.ball.live).toBe(true);
    expect(engine.state.ball.lastHitter).toBe('player');
  });

  it('serves onto the receiver half, emits a strike zone, and awards a missed-return point', () => {
    const engine = new MatchEngine({ seed: 42, readyTicks: 1, pointPauseTicks: 2 });
    expect(collectSteps(engine, 1)).toEqual([{ type: 'serve', server: 'player', tick: 1 }]);

    const bounceEvents = stepUntil(engine, (event) => event.type === 'bounce');
    const bounce = bounceEvents.find((event) => event.type === 'bounce');
    expect(bounce).toMatchObject({ surface: 'table', side: 'rival' });
    expect(engine.state.ball.bouncesSinceHit).toBe(1);
    expect(engine.state.ball.lastBounceSide).toBe('rival');
    expect(engine.state.phase).toBe('rally');

    const zoneEvents = stepUntil(engine, (event) => event.type === 'strikeZone');
    const zone = zoneEvents.find((event) => event.type === 'strikeZone');
    expect(zone).toMatchObject({ type: 'strikeZone', side: 'rival' });
    if (zone?.type === 'strikeZone') {
      expect(zone.intercept.z).toBeCloseTo(-TABLE.strikeZoneZ, 5);
      expect(zone.intercept.y).toBeGreaterThan(0);
    }

    const pointEvents = stepUntil(engine, (event) => event.type === 'point');
    const point = pointEvents.find((event) => event.type === 'point');
    expect(point).toMatchObject({
      type: 'point',
      winner: 'player',
      score: { player: 1, rival: 0 },
    });
    if (point?.type === 'point') {
      expect(['floor', 'whiff']).toContain(point.reason);
    }
    expect(engine.state.phase).toBe('point');
    expect(engine.state.score).toEqual({ player: 1, rival: 0 });
    expect(engine.state.ball.live).toBe(false);
    expect(engine.state.lastPoint).toMatchObject({
      winner: 'player',
      loser: 'rival',
      rallyCount: 1,
    });
    if (engine.state.lastPoint) {
      expect(['floor', 'whiff']).toContain(engine.state.lastPoint.reason);
    }

    expect(collectSteps(engine, 1)).toEqual([]);
    expect(engine.state.phase).toBe('point');
    expect(collectSteps(engine, 1)).toEqual([]);
    expect(engine.state.phase).toBe('ready');
    expect(engine.state.server).toBe('player');
    expect(engine.state.rallyCount).toBe(0);
  });

  it('supports legal returns, resets bounce state, and validates hit ownership', () => {
    const engine = new MatchEngine({ seed: 7, readyTicks: 1, pointPauseTicks: 1 });

    expect(engine.applyHit({ side: 'rival', aimTarget: { x: 0, z: 0.8 }, shot: 'RETURN' })).toBeNull();

    collectSteps(engine, 1);
    expect(engine.applyHit({ side: 'rival', aimTarget: { x: 0, z: 0.8 }, shot: 'RETURN' })).toBeNull();

    stepUntil(engine, (event) => event.type === 'bounce');
    expect(engine.applyHit({ side: 'player', aimTarget: { x: 0, z: -0.8 }, shot: 'RETURN' })).toBeNull();

    const zoneEvents = stepUntil(engine, (event) => event.type === 'strikeZone');
    expect(zoneEvents.find((event) => event.type === 'strikeZone')).toMatchObject({ side: 'rival' });

    const rivalHit = engine.applyHit({
      side: 'rival',
      aimTarget: { x: 0.25, z: 0.85 },
      shot: 'RETURN',
      grade: 'GOOD',
    });
    expect(rivalHit).toMatchObject({
      side: 'rival',
      shot: 'RETURN',
      grade: 'GOOD',
      tier: 'NORMAL',
      incomingSmash: false,
    });
    expect(rivalHit?.aimTarget.z).toBeCloseTo(0.85, 5);
    const rivalEvents = engine.drainEvents();
    expect(rivalEvents[0]).toEqual({ type: 'hit', hit: rivalHit });
    expect(rivalEvents[1]).toMatchObject({
      type: 'racketHp',
      side: 'rival',
      hp: 96,
      delta: -4,
      cause: 'good',
    });
    expect(rivalEvents).toHaveLength(2);
    expect(engine.state.racketHp.rival).toBe(96);
    expect(engine.state.ball.lastHitter).toBe('rival');
    expect(engine.state.ball.bouncesSinceHit).toBe(0);
    expect(engine.state.rallyCount).toBe(2);

    const bounceEvents = stepUntil(engine, (event) => event.type === 'bounce');
    expect(bounceEvents.find((event) => event.type === 'bounce')).toMatchObject({
      surface: 'table',
      side: 'player',
    });
    expect(engine.state.ball.lastBounceSide).toBe('player');

    const nextZoneEvents = stepUntil(engine, (event) => event.type === 'strikeZone');
    expect(nextZoneEvents.find((event) => event.type === 'strikeZone')).toMatchObject({
      side: 'player',
    });

    const playerHit = engine.applyHit({
      side: 'player',
      aimTarget: { x: -0.3, z: -0.9 },
      shot: 'SMASH',
      grade: 'PERFECT',
      tier: 'SMASH',
      power: 1,
    });
    expect(playerHit).toMatchObject({
      side: 'player',
      shot: 'SMASH',
      grade: 'PERFECT',
      tier: 'SMASH',
      power: 1,
    });
    expect(playerHit?.aimTarget.z).toBeCloseTo(-0.9, 5);
    const playerEvents = engine.drainEvents();
    expect(playerEvents[0]).toEqual({ type: 'hit', hit: playerHit });
    expect(playerEvents[1]).toMatchObject({
      type: 'racketHp',
      side: 'player',
      hp: 100,
      delta: 0,
      cause: 'perfect',
    });
    expect(playerEvents[2]).toMatchObject({
      type: 'racketHp',
      side: 'player',
      hp: 94,
      delta: -6,
      cause: 'smash_cost',
    });
    expect(engine.state.racketHp.player).toBe(94);
    expect(engine.state.ball.isSmash).toBe(true);
    expect(engine.state.rallyCount).toBe(3);

    stepUntil(engine, (event) => event.type === 'bounce');
    const pointEvents = stepUntil(engine, (event) => event.type === 'point');
    const point = pointEvents.find((event) => event.type === 'point');
    expect(point).toMatchObject({
      winner: 'player',
      score: { player: 1, rival: 0 },
    });
    if (point?.type === 'point') {
      expect(['floor', 'whiff']).toContain(point.reason);
    }
    expect(engine.state.longestRally).toBe(3);
  });

  it('clamps aim targets to legal opponent-half depth and width', () => {
    const engine = new MatchEngine({ seed: 7, readyTicks: 1, pointPauseTicks: 1 });
    collectSteps(engine, 1);
    stepUntil(engine, (event) => event.type === 'bounce');
    stepUntil(engine, (event) => event.type === 'strikeZone');

    const hit = engine.applyHit({
      side: 'rival',
      aimTarget: { x: 5, z: 10 },
      shot: 'RETURN',
    });

    expect(hit?.aimTarget.x).toBeCloseTo(0.72, 8);
    expect(hit?.aimTarget.z).toBeCloseTo(1.25, 8);
  });

  it('alternates serves every two points and ends the match at 7', () => {
    const engine = new MatchEngine({ seed: 99, readyTicks: 1, pointPauseTicks: 1 });
    const events: GameEvent[] = [];

    for (let index = 0; index < 5000 && engine.state.phase !== 'matchEnd'; index += 1) {
      engine.step();
      events.push(...engine.drainEvents());
    }

    expect(engine.state.phase).toBe('matchEnd');
    expect(engine.state.score).toEqual({ player: 7, rival: 6 });

    const servers = events
      .filter((event) => event.type === 'serve')
      .map((event) => event.server);
    expect(servers).toEqual([
      'player',
      'player',
      'rival',
      'rival',
      'player',
      'player',
      'rival',
      'rival',
      'player',
      'player',
      'rival',
      'rival',
      'player',
    ]);

    const points = events.filter((event) => event.type === 'point');
    expect(points).toHaveLength(13);
    expect(
      points.every((event) => event.reason === 'floor' || event.reason === 'whiff'),
    ).toBe(true);

    const matchEnds = events.filter((event) => event.type === 'matchEnd');
    expect(matchEnds).toHaveLength(1);
    expect(matchEnds[0]).toMatchObject({
      type: 'matchEnd',
      winner: 'player',
      score: { player: 7, rival: 6 },
    });

    const finalTick = engine.state.tick;
    expect(collectSteps(engine, 10)).toEqual([]);
    expect(engine.state.tick).toBe(finalTick + 10);
  });

  it('is deterministic for the same seed and diverges for a different seed', () => {
    const a = runNoInput(123, 220);
    const b = runNoInput(123, 220);
    const c = runNoInput(456, 220);

    expect(a.events).toEqual(b.events);
    expect(a.state).toEqual(b.state);
    expect(a.state.rngState).not.toBe(c.state.rngState);
    expect(a.events).not.toEqual(c.events);
  });

  it('supports a rival first server and mirrored serve direction', () => {
    const engine = new MatchEngine({
      seed: 5,
      initialServer: 'rival',
      readyTicks: 0,
      pointPauseTicks: 0,
    });

    const events = collectSteps(engine, 1);
    expect(events).toEqual([{ type: 'serve', server: 'rival', tick: 1 }]);
    expect(engine.state.ball.lastHitter).toBe('rival');
    expect(engine.state.ball.vel.z).toBeGreaterThan(0);
  });

  it('rejects MISS hits and converts weak Smash timing into a weak RETURN', () => {
    const engine = new MatchEngine({ seed: 7, readyTicks: 1, pointPauseTicks: 1 });
    collectSteps(engine, 1);
    stepUntil(engine, (event) => event.type === 'bounce');
    stepUntil(engine, (event) => event.type === 'strikeZone');

    expect(
      engine.applyHit({
        side: 'rival',
        aimTarget: { x: 0, z: 0.8 },
        shot: 'RETURN',
        grade: 'MISS',
      }),
    ).toBeNull();

    const weak = engine.applyHit({
      side: 'rival',
      aimTarget: { x: 0, z: 0.8 },
      shot: 'SMASH',
      grade: 'EARLY',
      power: 1,
    });

    expect(weak).toMatchObject({
      side: 'rival',
      shot: 'RETURN',
      grade: 'EARLY',
      tier: 'NORMAL',
    });
    expect(weak?.power).toBeLessThan(0.6);
    expect(engine.state.ball.isSmash).toBe(false);
    expect(engine.state.rallyCount).toBe(2);
  });

  it('applies a mishit on racket contact and awards the point to the opponent', () => {
    const engine = new MatchEngine({ seed: 7, readyTicks: 1, pointPauseTicks: 1 });
    collectSteps(engine, 1);
    stepUntil(engine, (event) => event.type === 'bounce');
    stepUntil(engine, (event) => event.type === 'strikeZone');

    const mishit = engine.applyMishit('rival');
    expect(mishit).toMatchObject({
      side: 'rival',
      grade: 'MISS',
      tier: 'NORMAL',
      shot: 'RETURN',
      power: 0.1,
    });
    expect(engine.state.ball.lastHitter).toBe('rival');
    expect(engine.state.ball.isSmash).toBe(false);
    expect(engine.state.rallyCount).toBe(2);

    const pointEvents = stepUntil(engine, (event) => event.type === 'point', 400);
    const point = pointEvents.find((event) => event.type === 'point');
    expect(point).toMatchObject({ winner: 'player', score: { player: 1, rival: 0 } });
    if (point?.type === 'point') {
      expect(['net', 'own_half']).toContain(point.reason);
    }
  });

  it('rejects mishits outside a valid rally or from the wrong side', () => {
    const engine = new MatchEngine({ seed: 7, readyTicks: 1, pointPauseTicks: 1 });
    expect(engine.applyMishit('rival')).toBeNull();

    collectSteps(engine, 1);
    expect(engine.applyMishit('player')).toBeNull();

    stepUntil(engine, (event) => event.type === 'bounce');
    stepUntil(engine, (event) => event.type === 'strikeZone');
    expect(engine.applyMishit('player')).toBeNull();
    expect(engine.applyMishit('rival')).not.toBeNull();
    expect(engine.applyMishit('rival')).toBeNull();
  });

  it('reset restores the initial ready state and HP round-reset events', () => {
    const engine = new MatchEngine({ seed: 11, readyTicks: 1, pointPauseTicks: 1 });
    collectSteps(engine, 60);
    expect(engine.state.tick).toBe(60);
    expect(engine.state.phase).toBe('rally');

    engine.reset(77);
    expect(engine.state.tick).toBe(0);
    expect(engine.state.phase).toBe('ready');
    expect(engine.state.seed).toBe(77);
    expect(engine.state.rngState).toBe(77);
    expect(engine.state.score).toEqual({ player: 0, rival: 0 });
    expect(engine.state.rallyCount).toBe(0);
    expect(engine.state.ball.live).toBe(false);
    expect(engine.state.racketHp).toEqual({ player: 100, rival: 100 });
    expect(engine.drainEvents()).toEqual([
      {
        type: 'racketHp',
        side: 'player',
        hp: 100,
        delta: 0,
        cause: 'round_reset',
        tick: 0,
      },
      {
        type: 'racketHp',
        side: 'rival',
        hp: 100,
        delta: 0,
        cause: 'round_reset',
        tick: 0,
      },
    ]);
  });
});
