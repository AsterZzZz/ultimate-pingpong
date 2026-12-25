import { describe, expect, it } from 'vitest';
import { MatchEngine } from './engine';
import { MatchSession } from './matchSession';
import {
  applyRacketHpChange,
  clampRacketHp,
  createRacketHpState,
  getGradeHpDelta,
  isMissedReturnReason,
  isSmashContact,
} from './racketHp';
import { RACKET_HP } from './tuning';
import type { GameEvent, MatchState, Side, TimingGrade } from './types';

function waitForStrike(engine: MatchEngine, side: Side): void {
  let bounced = false;
  let zoned = false;
  for (let tick = 0; tick < 600 && !(bounced && zoned); tick += 1) {
    engine.step();
    for (const event of engine.drainEvents()) {
      if (event.type === 'bounce' && event.surface === 'table' && event.side === side) {
        bounced = true;
      }
      if (event.type === 'strikeZone' && event.side === side) {
        zoned = true;
      }
    }
  }
  expect(bounced).toBe(true);
  expect(zoned).toBe(true);
}

/** Fresh engine at the given side's strike zone (serve by player; one rival return for player). */
function reachStrike(side: Side = 'rival', seed = 7): MatchEngine {
  const engine = new MatchEngine({ seed, readyTicks: 1, pointPauseTicks: 1 });
  engine.step();
  engine.drainEvents();
  waitForStrike(engine, 'rival');
  if (side === 'player') {
    const rivalHit = engine.applyHit({
      side: 'rival',
      aimTarget: { x: 0, z: 0.8 },
      shot: 'RETURN',
      grade: 'GOOD',
    });
    expect(rivalHit).not.toBeNull();
    engine.drainEvents();
    waitForStrike(engine, 'player');
  }
  return engine;
}

function stepUntilPoint(engine: MatchEngine, maxTicks = 1000): GameEvent[] {
  const events: GameEvent[] = [];
  for (let tick = 0; tick < maxTicks; tick += 1) {
    engine.step();
    const tickEvents = engine.drainEvents();
    events.push(...tickEvents);
    if (tickEvents.some((event) => event.type === 'point')) {
      return events;
    }
  }
  throw new Error(`Point not reached within ${maxTicks} ticks`);
}

function stepUntilReady(engine: MatchEngine, maxTicks = 200): GameEvent[] {
  const events: GameEvent[] = [];
  for (let tick = 0; tick < maxTicks; tick += 1) {
    if (engine.state.phase === 'ready' && tick > 0) {
      return events;
    }
    engine.step();
    events.push(...engine.drainEvents());
  }
  throw new Error(`Ready phase not reached within ${maxTicks} ticks`);
}

describe('RACKET_HP tuning and pure helpers (TASK-025)', () => {
  it('defines the Act 2 HP economy constants', () => {
    expect(RACKET_HP).toEqual({
      maxHp: 100,
      perfectHeal: 8,
      goodCost: 4,
      earlyLateCost: 8,
      shankCost: 12,
      missedReturnCost: 12,
      smashCost: 6,
    });
    expect(createRacketHpState()).toEqual({ player: 100, rival: 100 });
  });

  it('maps timing grades to HP deltas and causes', () => {
    expect(getGradeHpDelta('PERFECT')).toEqual({ cause: 'perfect', delta: 8 });
    expect(getGradeHpDelta('GOOD')).toEqual({ cause: 'good', delta: -4 });
    expect(getGradeHpDelta('EARLY')).toEqual({ cause: 'early_late', delta: -8 });
    expect(getGradeHpDelta('LATE')).toEqual({ cause: 'early_late', delta: -8 });
    expect(getGradeHpDelta('MISS')).toEqual({ cause: 'shank', delta: -12 });
  });

  it('detects valid Smash contacts and missed-return reasons', () => {
    expect(isSmashContact('SMASH', 'SMASH')).toBe(true);
    expect(isSmashContact('SMASH', 'RIVAL_SMASH')).toBe(true);
    expect(isSmashContact('RETURN', 'SMASH')).toBe(false);
    expect(isSmashContact('SMASH', 'NORMAL')).toBe(false);
    expect(isSmashContact('SMASH', 'PERFECT_COUNTER')).toBe(false);

    expect(isMissedReturnReason('whiff')).toBe(true);
    expect(isMissedReturnReason('second_bounce')).toBe(true);
    expect(isMissedReturnReason('floor')).toBe(true);
    expect(isMissedReturnReason('out')).toBe(false);
    expect(isMissedReturnReason('net')).toBe(false);
    expect(isMissedReturnReason('own_half')).toBe(false);
    expect(isMissedReturnReason('racket_break')).toBe(false);
  });

  it('clamps HP changes to [0, 100] and reports actual delta + break', () => {
    expect(clampRacketHp(150)).toBe(100);
    expect(clampRacketHp(-4)).toBe(0);
    expect(clampRacketHp(Number.NaN)).toBe(0);

    expect(applyRacketHpChange(96, 8)).toEqual({ hp: 100, delta: 4, broke: false });
    expect(applyRacketHpChange(80, 8)).toEqual({ hp: 88, delta: 8, broke: false });
    expect(applyRacketHpChange(5, -12)).toEqual({ hp: 0, delta: -5, broke: true });
    expect(applyRacketHpChange(6, -6)).toEqual({ hp: 0, delta: -6, broke: true });
    expect(applyRacketHpChange(0, 100)).toEqual({ hp: 100, delta: 100, broke: false });
  });
});

describe('MatchEngine racket HP rules (TASK-025)', () => {
  it('starts both rackets at 100 HP', () => {
    const engine = new MatchEngine({ seed: 7 });
    expect(engine.state.racketHp).toEqual({ player: 100, rival: 100 });
  });

  it('applies PERFECT/GOOD/EARLY/LATE contact changes to the hitter', () => {
    const cases: { grade: TimingGrade; hp: number; delta: number; cause: string }[] = [
      { grade: 'PERFECT', hp: 88, delta: 8, cause: 'perfect' },
      { grade: 'GOOD', hp: 76, delta: -4, cause: 'good' },
      { grade: 'EARLY', hp: 72, delta: -8, cause: 'early_late' },
      { grade: 'LATE', hp: 72, delta: -8, cause: 'early_late' },
    ];
    for (const entry of cases) {
      const engine = reachStrike('rival');
      (engine.state as MatchState).racketHp.rival = 80;
      const hit = engine.applyHit({
        side: 'rival',
        aimTarget: { x: 0, z: 0.8 },
        shot: 'RETURN',
        grade: entry.grade,
      });
      expect(hit).not.toBeNull();
      const events = engine.drainEvents();
      expect(events[0]).toMatchObject({ type: 'hit', hit: { side: 'rival', grade: entry.grade } });
      expect(events[1]).toEqual({
        type: 'racketHp',
        side: 'rival',
        hp: entry.hp,
        delta: entry.delta,
        cause: entry.cause,
        tick: hit!.tick,
      });
      expect(events).toHaveLength(2);
      expect(engine.state.racketHp.rival).toBe(entry.hp);
      expect(engine.state.racketHp.player).toBe(100);
    }
  });

  it('applies the same HP rules to the player side', () => {
    const engine = reachStrike('player');
    (engine.state as MatchState).racketHp.player = 80;
    const hit = engine.applyHit({
      side: 'player',
      aimTarget: { x: 0, z: -0.8 },
      shot: 'RETURN',
      grade: 'GOOD',
    });
    expect(hit).not.toBeNull();
    expect(engine.drainEvents()[1]).toMatchObject({
      type: 'racketHp',
      side: 'player',
      hp: 76,
      delta: -4,
      cause: 'good',
    });
    expect(engine.state.racketHp.player).toBe(76);
  });

  it('clamps PERFECT heals at 100 HP and emits the actual delta', () => {
    const engine = reachStrike('rival');
    (engine.state as MatchState).racketHp.rival = 96;
    const hit = engine.applyHit({
      side: 'rival',
      aimTarget: { x: 0, z: 0.8 },
      shot: 'RETURN',
      grade: 'PERFECT',
    });
    expect(hit).not.toBeNull();
    const events = engine.drainEvents();
    expect(events[1]).toEqual({
      type: 'racketHp',
      side: 'rival',
      hp: 100,
      delta: 4,
      cause: 'perfect',
      tick: hit!.tick,
    });
    expect(engine.state.racketHp.rival).toBe(100);
  });

  it('charges Smash contact -6 extra (PERFECT Smash nets +2 below the cap)', () => {
    const engine = reachStrike('rival');
    (engine.state as MatchState).racketHp.rival = 80;
    const hit = engine.applyHit({
      side: 'rival',
      aimTarget: { x: 0, z: 0.8 },
      shot: 'SMASH',
      grade: 'PERFECT',
      tier: 'RIVAL_SMASH',
      power: 1,
    });
    expect(hit).toMatchObject({ side: 'rival', shot: 'SMASH', grade: 'PERFECT', tier: 'RIVAL_SMASH' });
    const events = engine.drainEvents();
    expect(events[1]).toMatchObject({
      type: 'racketHp',
      side: 'rival',
      hp: 88,
      delta: 8,
      cause: 'perfect',
    });
    expect(events[2]).toMatchObject({
      type: 'racketHp',
      side: 'rival',
      hp: 82,
      delta: -6,
      cause: 'smash_cost',
    });
    expect(engine.state.racketHp.rival).toBe(82);
  });

  it('charges Smash cost on GOOD Smash and on the player side', () => {
    const engine = reachStrike('player');
    (engine.state as MatchState).racketHp.player = 50;
    engine.applyHit({
      side: 'player',
      aimTarget: { x: 0, z: -0.8 },
      shot: 'SMASH',
      grade: 'GOOD',
      power: 1,
    });
    const events = engine.drainEvents();
    const hpEvents = events.filter((event) => event.type === 'racketHp');
    expect(hpEvents).toEqual([
      {
        type: 'racketHp',
        side: 'player',
        hp: 46,
        delta: -4,
        cause: 'good',
        tick: engine.state.tick,
      },
      {
        type: 'racketHp',
        side: 'player',
        hp: 40,
        delta: -6,
        cause: 'smash_cost',
        tick: engine.state.tick,
      },
    ]);
    expect(engine.state.racketHp.player).toBe(40);
  });

  it('does not charge Smash cost when a Smash is downgraded to a weak RETURN', () => {
    const engine = reachStrike('rival');
    (engine.state as MatchState).racketHp.rival = 80;
    const hit = engine.applyHit({
      side: 'rival',
      aimTarget: { x: 0, z: 0.8 },
      shot: 'SMASH',
      grade: 'EARLY',
      power: 1,
    });
    expect(hit).toMatchObject({ shot: 'RETURN', tier: 'NORMAL', grade: 'EARLY' });
    const events = engine.drainEvents();
    expect(events.filter((event) => event.type === 'racketHp')).toEqual([
      {
        type: 'racketHp',
        side: 'rival',
        hp: 72,
        delta: -8,
        cause: 'early_late',
        tick: hit!.tick,
      },
    ]);
    expect(engine.state.racketHp.rival).toBe(72);
  });

  it('drains -12 on a shank and never adds a missed-return penalty for the lost point', () => {
    const engine = reachStrike('rival');
    (engine.state as MatchState).racketHp.rival = 80;
    const mishit = engine.applyMishit('rival');
    expect(mishit).not.toBeNull();

    const hitEvents = engine.drainEvents();
    expect(hitEvents[0]).toMatchObject({ type: 'hit', hit: { side: 'rival', grade: 'MISS' } });
    expect(hitEvents[1]).toEqual({
      type: 'racketHp',
      side: 'rival',
      hp: 68,
      delta: -12,
      cause: 'shank',
      tick: mishit!.tick,
    });
    expect(engine.state.racketHp.rival).toBe(68);

    const rest = stepUntilPoint(engine);
    const point = rest.find((event) => event.type === 'point');
    expect(point).toMatchObject({ type: 'point', winner: 'player' });
    if (point?.type === 'point') {
      expect(['net', 'own_half']).toContain(point.reason);
    }
    expect(
      rest.some(
        (event) =>
          event.type === 'racketHp' &&
          event.side === 'rival' &&
          event.cause === 'missed_return',
      ),
    ).toBe(false);
    expect(engine.state.racketHp.rival).toBe(68);
  });

  it('drains -12 when the receiver fails to return a valid ball', () => {
    const engine = new MatchEngine({ seed: 42, readyTicks: 1, pointPauseTicks: 1 });
    engine.step();
    const serveEvents = engine.drainEvents();
    expect(serveEvents).toEqual([{ type: 'serve', server: 'player', tick: 1 }]);
    expect(engine.state.racketHp).toEqual({ player: 100, rival: 100 });

    const events = stepUntilPoint(engine);
    const hpEvents = events.filter((event) => event.type === 'racketHp');
    expect(hpEvents).toEqual([
      {
        type: 'racketHp',
        side: 'rival',
        hp: 88,
        delta: -12,
        cause: 'missed_return',
        tick: hpEvents[0].tick,
      },
    ]);
    const point = events.find((event) => event.type === 'point');
    expect(point).toMatchObject({ type: 'point', winner: 'player' });
    if (point?.type === 'point') {
      expect(['floor', 'whiff']).toContain(point.reason);
    }
    expect(engine.state.racketHp).toEqual({ player: 100, rival: 88 });
  });

  it('applies missed-return drain to the player when serving receiver fails', () => {
    const engine = new MatchEngine({
      seed: 42,
      initialServer: 'rival',
      readyTicks: 1,
      pointPauseTicks: 1,
    });
    engine.step();
    engine.drainEvents();
    const events = stepUntilPoint(engine);
    expect(events.find((event) => event.type === 'racketHp')).toMatchObject({
      type: 'racketHp',
      side: 'player',
      hp: 88,
      delta: -12,
      cause: 'missed_return',
    });
    expect(events.find((event) => event.type === 'point')).toMatchObject({
      type: 'point',
      winner: 'rival',
    });
    expect(engine.state.racketHp).toEqual({ player: 88, rival: 100 });
  });

  it('never changes HP on auto-serves', () => {
    const engine = new MatchEngine({ seed: 3, readyTicks: 0, pointPauseTicks: 0 });
    engine.step();
    expect(engine.drainEvents()).toEqual([{ type: 'serve', server: 'player', tick: 1 }]);
    expect(engine.state.racketHp).toEqual({ player: 100, rival: 100 });
  });

  it('breaks the racket at 0 HP, awards the point immediately, and fires typed events', () => {
    for (const entry of [
      { hp: 4, grade: 'GOOD' as const, cause: 'good' },
      { hp: 2, grade: 'GOOD' as const, cause: 'good' },
    ]) {
      const engine = reachStrike('rival');
      (engine.state as MatchState).racketHp.rival = entry.hp;
      const hit = engine.applyHit({
        side: 'rival',
        aimTarget: { x: 0, z: 0.8 },
        shot: 'RETURN',
        grade: entry.grade,
      });
      expect(hit).not.toBeNull();
      const events = engine.drainEvents();
      expect(events.map((event) => event.type)).toEqual([
        'hit',
        'racketHp',
        'racketBreak',
        'point',
      ]);
      expect(events[1]).toMatchObject({
        type: 'racketHp',
        side: 'rival',
        hp: 0,
        delta: -entry.hp,
        cause: entry.cause,
        tick: hit!.tick,
      });
      expect(events[2]).toEqual({
        type: 'racketBreak',
        side: 'rival',
        tick: hit!.tick,
        cause: entry.cause,
      });
      expect(events[3]).toMatchObject({
        type: 'point',
        winner: 'player',
        reason: 'racket_break',
        score: { player: 1, rival: 0 },
        tick: hit!.tick,
      });
      expect(engine.state.phase).toBe('point');
      expect(engine.state.ball.live).toBe(false);
      expect(engine.state.racketHp.rival).toBe(0);
      expect(engine.state.lastPoint).toMatchObject({
        winner: 'player',
        loser: 'rival',
        reason: 'racket_break',
      });
    }
  });

  it('breaks on Smash cost when the grade change leaves positive HP', () => {
    const engine = reachStrike('rival');
    (engine.state as MatchState).racketHp.rival = 6;
    const hit = engine.applyHit({
      side: 'rival',
      aimTarget: { x: 0, z: 0.8 },
      shot: 'SMASH',
      grade: 'GOOD',
      tier: 'RIVAL_SMASH',
      power: 1,
    });
    expect(hit).not.toBeNull();
    const events = engine.drainEvents();
    expect(events.map((event) => event.type)).toEqual([
      'hit',
      'racketHp',
      'racketHp',
      'racketBreak',
      'point',
    ]);
    expect(events[1]).toMatchObject({ hp: 2, delta: -4, cause: 'good' });
    expect(events[2]).toMatchObject({ hp: 0, delta: -2, cause: 'smash_cost' });
    expect(events[3]).toEqual({
      type: 'racketBreak',
      side: 'rival',
      tick: hit!.tick,
      cause: 'smash_cost',
    });
    expect(events[4]).toMatchObject({ type: 'point', winner: 'player', reason: 'racket_break' });
  });

  it('breaks on a shank at 0 HP immediately (before the ball reaches a fault)', () => {
    const engine = reachStrike('rival');
    (engine.state as MatchState).racketHp.rival = 5;
    const mishit = engine.applyMishit('rival');
    expect(mishit).not.toBeNull();
    const events = engine.drainEvents();
    expect(events.map((event) => event.type)).toEqual([
      'hit',
      'racketHp',
      'racketBreak',
      'point',
    ]);
    expect(events[1]).toMatchObject({
      side: 'rival',
      hp: 0,
      delta: -5,
      cause: 'shank',
    });
    expect(events[2]).toEqual({
      type: 'racketBreak',
      side: 'rival',
      tick: mishit!.tick,
      cause: 'shank',
    });
    expect(events[3]).toMatchObject({
      type: 'point',
      winner: 'player',
      reason: 'racket_break',
    });
    expect(engine.state.phase).toBe('point');
    expect(engine.state.ball.live).toBe(false);
  });

  it('breaks on missed return, reports cause missed_return, and overrides the point reason', () => {
    const engine = new MatchEngine({ seed: 42, readyTicks: 1, pointPauseTicks: 1 });
    (engine.state as MatchState).racketHp.rival = 5;
    (engine.state as MatchState).racketHp.player = 64;
    engine.step();
    engine.drainEvents();

    const events = stepUntilPoint(engine);
    expect(
      events.filter((event) => event.type === 'racketHp').map((event) => event),
    ).toEqual([
      expect.objectContaining({
        type: 'racketHp',
        side: 'rival',
        hp: 0,
        delta: -5,
        cause: 'missed_return',
      }),
    ]);
    expect(events.find((event) => event.type === 'racketBreak')).toEqual({
      type: 'racketBreak',
      side: 'rival',
      tick: events.find((event) => event.type === 'racketBreak')!.tick,
      cause: 'missed_return',
    });
    expect(events.find((event) => event.type === 'point')).toMatchObject({
      type: 'point',
      winner: 'player',
      reason: 'racket_break',
      score: { player: 1, rival: 0 },
    });
    expect(engine.state.racketHp).toEqual({ player: 64, rival: 0 });
  });

  it('carries HP across points and resets only the broken racket on the next point', () => {
    const engine = new MatchEngine({ seed: 42, readyTicks: 1, pointPauseTicks: 1 });
    engine.step();
    engine.drainEvents();

    // First point: normal missed return (no break), HP carries into next point.
    const firstPoint = stepUntilPoint(engine);
    expect(firstPoint.some((event) => event.type === 'racketBreak')).toBe(false);
    expect(engine.state.racketHp.rival).toBe(88);
    const readyEvents = stepUntilReady(engine);
    expect(
      readyEvents.some(
        (event) => event.type === 'racketHp' && event.cause === 'break_reset',
      ),
    ).toBe(false);
    expect(engine.state.phase).toBe('ready');
    expect(engine.state.racketHp).toEqual({ player: 100, rival: 88 });

    // Second point: drain the rival to a break, then verify the next-point reset.
    (engine.state as MatchState).racketHp.player = 64;
    (engine.state as MatchState).racketHp.rival = 5;
    engine.drainEvents();
    engine.step();
    engine.drainEvents();
    const breakPoint = stepUntilPoint(engine);
    expect(breakPoint.find((event) => event.type === 'point')).toMatchObject({
      winner: 'player',
      reason: 'racket_break',
      score: { player: 2, rival: 0 },
    });
    expect(engine.state.racketHp).toEqual({ player: 64, rival: 0 });

    const resetEvents = stepUntilReady(engine);
    expect(resetEvents).toContainEqual({
      type: 'racketHp',
      side: 'rival',
      hp: 100,
      delta: 100,
      cause: 'break_reset',
      tick: engine.state.tick,
    });
    expect(
      resetEvents.some(
        (event) => event.type === 'racketHp' && event.side === 'player',
      ),
    ).toBe(false);
    expect(engine.state.phase).toBe('ready');
    expect(engine.state.racketHp).toEqual({ player: 64, rival: 100 });
  });

  it('does not reset a broken racket when the break ends the match', () => {
    const engine = new MatchEngine({
      seed: 42,
      readyTicks: 1,
      pointPauseTicks: 1,
      pointsToWin: 1,
    });
    (engine.state as MatchState).racketHp.rival = 5;
    engine.step();
    engine.drainEvents();

    const events = stepUntilPoint(engine);
    expect(events.find((event) => event.type === 'point')).toMatchObject({
      winner: 'player',
      reason: 'racket_break',
      score: { player: 1, rival: 0 },
    });
    expect(engine.state.winner).toBe('player');
    const endEvents: GameEvent[] = [];
    for (let tick = 0; tick < 200; tick += 1) {
      engine.step();
      endEvents.push(...engine.drainEvents());
      if (endEvents.some((event) => event.type === 'matchEnd')) {
        break;
      }
    }
    expect(endEvents.find((event) => event.type === 'matchEnd')).toMatchObject({
      type: 'matchEnd',
      winner: 'player',
    });
    expect(engine.state.phase).toBe('matchEnd');
    expect(engine.state.racketHp.rival).toBe(0);
    expect(
      endEvents.some(
        (event) => event.type === 'racketHp' && event.cause === 'break_reset',
      ),
    ).toBe(false);
  });

  it('resets both rackets to 100 on engine.reset with round_reset events', () => {
    const engine = reachStrike('rival');
    (engine.state as MatchState).racketHp.player = 40;
    (engine.state as MatchState).racketHp.rival = 50;
    engine.reset(77);
    expect(engine.state.racketHp).toEqual({ player: 100, rival: 100 });
    expect(engine.drainEvents()).toEqual([
      {
        type: 'racketHp',
        side: 'player',
        hp: 100,
        delta: 60,
        cause: 'round_reset',
        tick: 0,
      },
      {
        type: 'racketHp',
        side: 'rival',
        hp: 100,
        delta: 50,
        cause: 'round_reset',
        tick: 0,
      },
    ]);
  });

  it('resets both rackets on MatchSession.reset and delivers round_reset events', () => {
    const session = new MatchSession({ seed: 42, readyTicks: 1, pointPauseTicks: 1 });
    for (let frame = 0; frame < 120; frame += 1) {
      session.advance(1000 / 60);
      if (session.engine.state.phase === 'point') {
        break;
      }
    }
    expect(session.engine.state.racketHp.rival).toBeLessThan(100);
    (session.engine.state as MatchState).racketHp.player = 30;
    (session.engine.state as MatchState).racketHp.rival = 40;

    session.reset(42);
    expect(session.engine.state.racketHp).toEqual({ player: 100, rival: 100 });
    const events = session.advance(1000 / 60).events;
    const resets = events.filter(
      (event) => event.type === 'racketHp' && event.cause === 'round_reset',
    );
    expect(resets).toEqual([
      {
        type: 'racketHp',
        side: 'player',
        hp: 100,
        delta: 70,
        cause: 'round_reset',
        tick: 0,
      },
      {
        type: 'racketHp',
        side: 'rival',
        hp: 100,
        delta: 60,
        cause: 'round_reset',
        tick: 0,
      },
    ]);
  });

  it('takes no missed-return penalty on a point already lost by an EARLY/LATE fault', () => {
    const engine = reachStrike('player');
    (engine.state as MatchState).racketHp.player = 80;
    const hit = engine.applyHit({
      side: 'player',
      aimTarget: { x: 0, z: -0.8 },
      shot: 'RETURN',
      grade: 'EARLY',
    });
    expect(hit).not.toBeNull();
    const hitEvents = engine.drainEvents();
    expect(hitEvents.find((event) => event.type === 'racketHp')).toMatchObject({
      side: 'player',
      hp: 72,
      delta: -8,
      cause: 'early_late',
    });

    const rest = stepUntilPoint(engine);
    expect(
      rest.some(
        (event) =>
          event.type === 'racketHp' &&
          event.side === 'player' &&
          event.cause === 'missed_return',
      ),
    ).toBe(false);
    expect(engine.state.racketHp.player).toBe(72);
  });
});
