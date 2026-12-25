import { describe, expect, it } from 'vitest';
import { createAdaptiveAiProfile } from './adaptiveAi';
import { MatchSession } from './matchSession';
import { AI } from './tuning';
import type { GameEvent } from './types';

function advanceFrames(session: MatchSession, frames: number, events: GameEvent[] = []): GameEvent[] {
  for (let index = 0; index < frames; index += 1) {
    events.push(...session.advance(1000 / 60).events);
  }
  return events;
}

function runNoInputSession(seed: number, frames: number) {
  const session = new MatchSession({
    seed,
    readyTicks: 1,
    pointPauseTicks: 1,
    aiSkill: 0.5,
  });
  const events = advanceFrames(session, frames);
  return { state: session.engine.state, events };
}

describe('MatchSession', () => {
  it('advances the fixed-step engine, player, and rival and returns ordered events', () => {
    const session = new MatchSession({
      seed: 42,
      readyTicks: 1,
      pointPauseTicks: 1,
      aiSkill: 1,
    });

    const events = advanceFrames(session, 30);

    expect(events.some((event) => event.type === 'serve')).toBe(true);
    expect(session.currentTick).toBeGreaterThanOrEqual(55);
    expect(session.nextTick).toBe(session.currentTick + 1);
  });

  it('queues player commands on the current player controller', () => {
    const session = new MatchSession({ seed: 42 });
    session.queuePlayerCommand({ type: 'aim', target: { x: 9, z: -9 } });
    expect(session.player.aim).toEqual({ x: 0.72, z: -1.25 });
  });

  it('plays a complete first-to-7 match with no player input', () => {
    const session = new MatchSession({
      seed: 99,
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

    const state = session.engine.state;
    expect(state.phase).toBe('matchEnd');
    expect(Math.max(state.score.player, state.score.rival)).toBe(7);
    expect(state.winner).not.toBeNull();
    expect(events.filter((event) => event.type === 'matchEnd')).toHaveLength(1);
    expect(events.filter((event) => event.type === 'point').length).toBeGreaterThanOrEqual(7);
    expect(events.filter((event) => event.type === 'serve').length).toBeGreaterThanOrEqual(7);
  });

  it('resets to a fresh ready state and new controllers', () => {
    const session = new MatchSession({
      seed: 42,
      readyTicks: 1,
      pointPauseTicks: 1,
    });
    advanceFrames(session, 20);

    const oldEngine = session.engine;
    const oldPlayer = session.player;
    const oldRival = session.rival;

    session.reset(123);

    expect(session.engine).not.toBe(oldEngine);
    expect(session.player).not.toBe(oldPlayer);
    expect(session.rival).not.toBe(oldRival);
    expect(session.engine.state.phase).toBe('ready');
    expect(session.engine.state.tick).toBe(0);
    expect(session.engine.state.seed).toBe(123);
    expect(session.currentTick).toBe(0);
    expect(session.nextTick).toBe(1);
  });

  it('is deterministic for the same seed and diverges for a different seed', () => {
    const a = runNoInputSession(123, 240);
    const b = runNoInputSession(123, 240);
    const c = runNoInputSession(456, 240);

    expect(a.state).toEqual(b.state);
    expect(a.events).toEqual(b.events);
    expect(a.state).not.toEqual(c.state);
  });
});

describe('MatchSession adaptive AI', () => {
  it('starts adaptive sessions at D = 0.45 with a matching rival profile', () => {
    const session = new MatchSession({ seed: 42 });
    expect(session.adaptive).not.toBeNull();
    expect(session.adaptive?.difficulty).toBeCloseTo(AI.adaptive.startDifficulty, 8);
    expect(session.rival.profile).toEqual(
      createAdaptiveAiProfile(AI.adaptive.startDifficulty),
    );
  });

  it('updates rival intensity only at point end and clamps the scalar', () => {
    const session = new MatchSession({
      seed: 99,
      readyTicks: 1,
      pointPauseTicks: 1,
    });
    const events: GameEvent[] = [];
    let firstPointTick: number | null = null;

    for (
      let frame = 0;
      frame < 60 * 30 && firstPointTick === null;
      frame += 1
    ) {
      const frameEvents = session.advance(1000 / 60).events;
      events.push(...frameEvents);
      const point = frameEvents.find((event) => event.type === 'point');
      if (point) {
        firstPointTick = point.tick;
      }
    }

    expect(firstPointTick).not.toBeNull();
    const difficulty = session.adaptive?.difficulty ?? 0;
    expect(difficulty).toBeGreaterThanOrEqual(AI.adaptive.minDifficulty);
    expect(difficulty).toBeLessThanOrEqual(AI.adaptive.maxDifficulty);
    expect(session.rival.profile.skill).toBeCloseTo(difficulty, 8);
    // With no player input the rival wins points, so the rival eases off.
    expect(difficulty).toBeLessThan(AI.adaptive.startDifficulty);

    const afterFirstPoint = session.rival.profile;
    const secondWave: GameEvent[] = [];
    for (let frame = 0; frame < 60 * 30; frame += 1) {
      secondWave.push(...session.advance(1000 / 60).events);
      if (secondWave.some((event) => event.type === 'hit')) {
        break;
      }
    }
    // Non-point events do not remap the profile mid-rally.
    expect(session.rival.profile).toEqual(afterFirstPoint);
  });

  it('keeps fixed-skill sessions non-adaptive when aiSkill is explicit', () => {
    const session = new MatchSession({
      seed: 42,
      readyTicks: 1,
      pointPauseTicks: 1,
      aiSkill: 0.5,
    });
    const events: GameEvent[] = [];

    for (let frame = 0; frame < 60 * 30; frame += 1) {
      events.push(...session.advance(1000 / 60).events);
      if (events.some((event) => event.type === 'point')) {
        break;
      }
    }

    expect(session.adaptive).toBeNull();
    expect(events.some((event) => event.type === 'point')).toBe(true);
    expect(session.rival.profile.skill).toBe(0.5);
  });

  it('resets adaptive difficulty with the match reset', () => {
    const session = new MatchSession({
      seed: 99,
      readyTicks: 1,
      pointPauseTicks: 1,
    });
    const events: GameEvent[] = [];

    for (let frame = 0; frame < 60 * 30; frame += 1) {
      events.push(...session.advance(1000 / 60).events);
      if (events.some((event) => event.type === 'point')) {
        break;
      }
    }
    expect(session.adaptive?.difficulty).not.toBeCloseTo(AI.adaptive.startDifficulty, 8);

    session.reset(99);
    expect(session.adaptive?.difficulty).toBeCloseTo(AI.adaptive.startDifficulty, 8);
    expect(session.rival.profile.skill).toBeCloseTo(AI.adaptive.startDifficulty, 8);
  });

  it('is deterministic for adaptive matches with the same seed', () => {
    const run = () => {
      const session = new MatchSession({
        seed: 321,
        readyTicks: 1,
        pointPauseTicks: 1,
      });
      const events: GameEvent[] = [];
      for (let frame = 0; frame < 60 * 120; frame += 1) {
        events.push(...session.advance(1000 / 60).events);
        if (events.filter((event) => event.type === 'point').length >= 3) {
          break;
        }
      }
      return {
        events,
        difficulty: session.adaptive?.difficulty,
        profile: session.rival.profile,
        state: session.engine.state,
      };
    };

    const a = run();
    const b = run();
    expect(a.events).toEqual(b.events);
    expect(a.difficulty).toBe(b.difficulty);
    expect(a.profile).toEqual(b.profile);
    expect(a.state).toEqual(b.state);
  });
});

describe('MatchSession TASK-014 variants', () => {
  it('applies a custom starting AI intensity on reset', () => {
    const session = new MatchSession({ seed: 42, readyTicks: 1, pointPauseTicks: 1 });
    session.setInitialDifficulty(AI.startingLevels.legend);
    session.reset(42);
    expect(session.adaptive?.difficulty).toBeCloseTo(AI.startingLevels.legend, 8);
    expect(session.rival.profile).toEqual(createAdaptiveAiProfile(AI.startingLevels.legend));
  });

  it('clamps and ignores invalid starting difficulty selections', () => {
    const session = new MatchSession({ seed: 42 });
    session.setInitialDifficulty(5);
    session.reset(42);
    expect(session.adaptive?.difficulty).toBe(AI.adaptive.maxDifficulty);

    session.setInitialDifficulty(Number.NaN);
    session.reset(42);
    expect(session.adaptive?.difficulty).toBe(AI.adaptive.maxDifficulty);

    session.setInitialDifficulty(-1);
    session.reset(42);
    expect(session.adaptive?.difficulty).toBe(AI.adaptive.minDifficulty);
  });

  it('plays a custom points-to-win match (first to 5)', () => {
    const session = new MatchSession({
      seed: 99,
      readyTicks: 1,
      pointPauseTicks: 1,
      aiSkill: 0.5,
    });
    session.setPointsToWin(5);
    session.reset(99);
    expect(session.engine.state.pointsToWin).toBe(5);

    for (
      let frame = 0;
      frame < 60 * 240 && session.engine.state.phase !== 'matchEnd';
      frame += 1
    ) {
      session.advance(1000 / 60);
    }
    const state = session.engine.state;
    expect(state.phase).toBe('matchEnd');
    expect(Math.max(state.score.player, state.score.rival)).toBe(5);
  });

  it('ignores invalid points targets and clamps zero to one', () => {
    const session = new MatchSession({ seed: 42 });
    session.setPointsToWin(Number.NaN);
    session.reset(42);
    expect(session.engine.state.pointsToWin).toBe(7);

    session.setPointsToWin(0);
    session.reset(42);
    expect(session.engine.state.pointsToWin).toBe(1);
  });
});
