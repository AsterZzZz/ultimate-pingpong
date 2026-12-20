import { describe, expect, it } from 'vitest';
import { AiController, createAiProfile } from './ai';
import { MatchEngine } from './engine';
import { predictIntercept } from './prediction';
import { RACKET, TABLE } from './tuning';
import type { AiProfile, GameEvent, HitEvent } from './types';

const goodReturnProfile: Partial<AiProfile> = {
  reactionDelayTicks: 10,
  missChance: 0,
  weakChance: 0,
  perfectChance: 0,
  smashChance: 0,
};

interface RallyResult {
  engine: MatchEngine;
  ai: AiController;
  hit: HitEvent | null;
  events: GameEvent[];
  firstWindupTick: number | null;
  telegraphStartTick: number | null;
  telegraphFrames: number;
  telegraphMaxProgress: number;
  telegraphBeforeHit: boolean;
  telegraphAfterHit: boolean;
}

function runAiAgainstPlayerServe(
  aiSeed: number,
  profile: Partial<AiProfile>,
  maxTicks = 500,
): RallyResult {
  const engine = new MatchEngine({
    seed: 42,
    initialServer: 'player',
    readyTicks: 1,
    pointPauseTicks: 1,
  });
  const ai = new AiController({
    seed: aiSeed,
    profile: { ...goodReturnProfile, ...profile },
  });
  const events: GameEvent[] = [];

  engine.step();
  events.push(...engine.drainEvents());
  ai.update(engine);

  let hit: HitEvent | null = null;
  let firstWindupTick: number | null = null;
  let telegraphStartTick: number | null = null;
  let telegraphFrames = 0;
  let telegraphMaxProgress = 0;
  let telegraphBeforeHit = false;
  let telegraphAfterHit = false;

  for (let index = 0; index < maxTicks && hit === null; index += 1) {
    engine.step();
    const result = ai.update(engine);
    events.push(...engine.drainEvents());

    if (ai.racket.swing === 'windup' && firstWindupTick === null) {
      firstWindupTick = engine.state.tick;
    }
    if (ai.smashTelegraph) {
      telegraphFrames += 1;
      if (telegraphStartTick === null) {
        telegraphStartTick = engine.state.tick;
      }
      if (ai.smashTelegraphProgress > telegraphMaxProgress) {
        telegraphMaxProgress = ai.smashTelegraphProgress;
      }
      if (result.hit === null) {
        telegraphBeforeHit = true;
      }
    }
    if (result.hit) {
      hit = result.hit;
      telegraphAfterHit = ai.smashTelegraph;
    }
  }

  return {
    engine,
    ai,
    hit,
    events,
    firstWindupTick,
    telegraphStartTick,
    telegraphFrames,
    telegraphMaxProgress,
    telegraphBeforeHit,
    telegraphAfterHit,
  };
}

describe('createAiProfile', () => {
  it('derives monotonic baseline parameters from skill', () => {
    const low = createAiProfile(0);
    const high = createAiProfile(1);

    expect(low.skill).toBe(0);
    expect(high.skill).toBe(1);
    expect(low.reactionDelayTicks).toBeGreaterThan(high.reactionDelayTicks);
    expect(low.missChance).toBeGreaterThan(high.missChance);
    expect(low.weakChance).toBeGreaterThan(high.weakChance);
    expect(low.perfectChance).toBeLessThan(high.perfectChance);
    expect(low.smashChance).toBeLessThan(high.smashChance);
  });

  it('clamps skill to [0, 1]', () => {
    expect(createAiProfile(-3).skill).toBe(0);
    expect(createAiProfile(4).skill).toBe(1);
  });
});

describe('AiController', () => {
  it('waits for its reaction delay, auto-positions, and returns a player serve', () => {
    const result = runAiAgainstPlayerServe(7, {});

    expect(result.firstWindupTick).toBe(1 + goodReturnProfile.reactionDelayTicks!);
    expect(result.hit).toMatchObject({
      side: 'rival',
      shot: 'RETURN',
      grade: 'GOOD',
      tier: 'NORMAL',
    });
    expect(result.hit?.aimTarget.z).toBeGreaterThan(0);
    expect(result.engine.state.ball.lastHitter).toBe('rival');
    expect(result.engine.state.rallyCount).toBe(2);
    expect(result.ai.racket.target.z).toBe(-TABLE.strikeZoneZ);
    expect(result.ai.racket.swing).toBe('followThrough');
  });

  it('returns the ball with PERFECT timing and a RIVAL_SMASH telegraph when planned', () => {
    const result = runAiAgainstPlayerServe(11, {
      perfectChance: 1,
      smashChance: 1,
    });

    expect(result.hit).toMatchObject({
      side: 'rival',
      shot: 'SMASH',
      grade: 'PERFECT',
      tier: 'RIVAL_SMASH',
    });
    expect(result.hit?.power).toBeGreaterThan(0.6);
    expect(result.hit?.power).toBeLessThanOrEqual(1);
    expect(result.engine.state.ball.isSmash).toBe(true);
    expect(result.engine.state.ball.lastHitter).toBe('rival');

    // Red-aura telegraph window: active from plan selection until contact.
    expect(result.telegraphBeforeHit).toBe(true);
    expect(result.telegraphAfterHit).toBe(false);
    expect(result.telegraphStartTick).toBe(result.firstWindupTick);
    expect(result.telegraphFrames).toBeGreaterThan(10);
    expect(result.telegraphMaxProgress).toBeGreaterThan(0.5);
    expect(result.ai.smashTelegraph).toBe(false);
  });

  it('does not telegraph a normal return or a planned miss', () => {
    const normal = runAiAgainstPlayerServe(7, { smashChance: 0 });
    expect(normal.hit?.shot).toBe('RETURN');
    expect(normal.telegraphFrames).toBe(0);
    expect(normal.telegraphBeforeHit).toBe(false);
    expect(normal.ai.smashTelegraph).toBe(false);

    const missed = runAiAgainstPlayerServe(3, {
      missChance: 1,
      smashChance: 1,
    });
    expect(missed.hit).not.toBeNull();
    expect(missed.telegraphFrames).toBe(0);
    expect(missed.telegraphBeforeHit).toBe(false);
    expect(missed.ai.smashTelegraph).toBe(false);
  });

  it('returns a weak shot on EARLY/LATE timing', () => {
    const result = runAiAgainstPlayerServe(13, {
      weakChance: 1,
    });

    expect(result.hit).not.toBeNull();
    expect(['EARLY', 'LATE']).toContain(result.hit?.grade);
    expect(result.hit).toMatchObject({
      side: 'rival',
      shot: 'RETURN',
      tier: 'NORMAL',
    });
    expect(result.hit?.power).toBeLessThan(0.45);
    expect(result.engine.state.ball.lastHitter).toBe('rival');
  });

  it('shanks the ball and concedes the point when its plan misses', () => {
    const engine = new MatchEngine({
      seed: 42,
      initialServer: 'player',
      readyTicks: 1,
      pointPauseTicks: 1,
    });
    const ai = new AiController({
      seed: 3,
      profile: { ...goodReturnProfile, missChance: 1 },
    });
    const events: GameEvent[] = [];
    const hits: HitEvent[] = [];

    engine.step();
    events.push(...engine.drainEvents());
    ai.update(engine);

    for (let index = 0; index < 600 && engine.state.phase === 'rally'; index += 1) {
      engine.step();
      const result = ai.update(engine);
      events.push(...engine.drainEvents());
      if (result.hit) {
        hits.push(result.hit);
      }
    }

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      side: 'rival',
      grade: 'MISS',
      tier: 'NORMAL',
      shot: 'RETURN',
    });

    const point = events.find((event) => event.type === 'point');
    expect(point).toMatchObject({
      type: 'point',
      winner: 'player',
      score: { player: 1, rival: 0 },
    });
    if (point?.type === 'point') {
      expect(['net', 'own_half']).toContain(point.reason);
    }
  });

  it('only starts tracking the intercept after reacting', () => {
    const engine = new MatchEngine({
      seed: 42,
      initialServer: 'player',
      readyTicks: 1,
    });
    const ai = new AiController({
      seed: 5,
      profile: { ...goodReturnProfile, reactionDelayTicks: 12 },
    });

    engine.step();
    engine.drainEvents();
    const prediction = predictIntercept(engine.state.ball, 'rival');
    expect(prediction).not.toBeNull();

    ai.update(engine);
    expect(ai.racket.target).toMatchObject({ x: 0, y: RACKET.idleY, z: -TABLE.strikeZoneZ });

    for (let index = 0; index < 11; index += 1) {
      engine.step();
      ai.update(engine);
      engine.drainEvents();
      if (engine.state.tick < 13) {
        expect(ai.racket.target.x).toBe(0);
      }
    }

    engine.step();
    ai.update(engine);
    engine.drainEvents();

    if (prediction) {
      expect(ai.racket.target.x).toBeCloseTo(
        Math.min(Math.max(prediction.position.x, -RACKET.reachX), RACKET.reachX),
        8,
      );
      expect(ai.racket.target.y).toBeCloseTo(
        Math.min(Math.max(prediction.position.y, RACKET.minY), RACKET.maxY),
        8,
      );
    }
  });

  it('is deterministic for the same seed and profile', () => {
    const first = runAiAgainstPlayerServe(21, {});
    const second = runAiAgainstPlayerServe(21, {});

    expect(first.hit).toEqual(second.hit);
    expect(first.events).toEqual(second.events);
  });
});
