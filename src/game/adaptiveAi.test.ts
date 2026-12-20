import { describe, expect, it } from 'vitest';
import {
  AdaptiveDifficultyTracker,
  computeAdaptivePerformance,
  createAdaptiveAiProfile,
  updateAdaptiveDifficulty,
} from './adaptiveAi';
import { AI } from './tuning';
import type { GameEvent, HitEvent, Side } from './types';

function hitEvent(
  side: Side,
  grade: HitEvent['grade'] = 'GOOD',
  tier: HitEvent['tier'] = 'NORMAL',
): GameEvent {
  return {
    type: 'hit',
    hit: {
      tick: 0,
      side,
      shot: tier === 'SMASH' || tier === 'RIVAL_SMASH' ? 'SMASH' : 'RETURN',
      grade,
      tier,
      power: 0.5,
      contact: { x: 0, y: 0.5, z: 0 },
      aimTarget: { x: 0, y: 0, z: 0 },
      incomingSmash: false,
      aimPrecision: 0,
    },
  };
}

function pointEvent(winner: Side, score: Record<Side, number>): GameEvent {
  return { type: 'point', winner, reason: 'floor', score, tick: 0 };
}

function strikeZoneEvent(side: Side): GameEvent {
  return { type: 'strikeZone', side, tick: 0, intercept: { x: 0, y: 0.5, z: 1.95 } };
}

function serveEvent(server: Side): GameEvent {
  return { type: 'serve', server, tick: 0 };
}

describe('createAdaptiveAiProfile', () => {
  it('maps difficulty 0.15 and 0.95 to the adaptive parameter table endpoints', () => {
    const low = createAdaptiveAiProfile(AI.adaptive.minDifficulty);
    const high = createAdaptiveAiProfile(AI.adaptive.maxDifficulty);

    expect(low.skill).toBeCloseTo(0.15, 8);
    expect(high.skill).toBeCloseTo(0.95, 8);

    expect(low.reactionDelayTicks).toBe(Math.round((340 * 120) / 1000));
    expect(high.reactionDelayTicks).toBe(Math.round((90 * 120) / 1000));
    expect(low.missChance).toBeCloseTo(0.28, 8);
    expect(high.missChance).toBeCloseTo(0.04, 8);
    expect(low.maxSpeed).toBeCloseTo(2.0, 8);
    expect(high.maxSpeed).toBeCloseTo(4.5, 8);
    expect(low.predictionNoise).toBeCloseTo(0.35, 8);
    expect(high.predictionNoise).toBeCloseTo(0.03, 8);
    expect(low.smashChance).toBeCloseTo(0.05, 8);
    expect(high.smashChance).toBeCloseTo(0.55, 8);
    expect(low.cornerAggression).toBeCloseTo(0.15, 8);
    expect(high.cornerAggression).toBeCloseTo(0.85, 8);
  });

  it('interpolates monotonically between the endpoints', () => {
    const low = createAdaptiveAiProfile(0.15);
    const mid = createAdaptiveAiProfile(0.55);
    const high = createAdaptiveAiProfile(0.95);

    expect(mid.reactionDelayTicks).toBeLessThan(low.reactionDelayTicks);
    expect(mid.reactionDelayTicks).toBeGreaterThan(high.reactionDelayTicks);
    expect(mid.missChance).toBeLessThan(low.missChance);
    expect(mid.missChance).toBeGreaterThan(high.missChance);
    expect(mid.predictionNoise).toBeLessThan(low.predictionNoise);
    expect(mid.predictionNoise).toBeGreaterThan(high.predictionNoise);
    expect(mid.maxSpeed).toBeGreaterThan(low.maxSpeed);
    expect(mid.maxSpeed).toBeLessThan(high.maxSpeed);
    expect(mid.smashChance).toBeGreaterThan(low.smashChance);
    expect(mid.smashChance).toBeLessThan(high.smashChance);
    expect(mid.cornerAggression).toBeGreaterThan(low.cornerAggression);
    expect(mid.cornerAggression).toBeLessThan(high.cornerAggression);
  });

  it('clamps out-of-range difficulty and defaults to the 0.45 start', () => {
    expect(createAdaptiveAiProfile(-3).skill).toBeCloseTo(0.15, 8);
    expect(createAdaptiveAiProfile(3).skill).toBeCloseTo(0.95, 8);
    expect(createAdaptiveAiProfile(AI.adaptive.startDifficulty).skill).toBeCloseTo(0.45, 8);
    expect(AI.adaptive.startDifficulty).toBe(0.45);
  });
});

describe('adaptive performance and difficulty updates', () => {
  it('weights the five metrics 35/20/15/20/10', () => {
    const weights = AI.adaptive.weights;
    expect(
      weights.pointPressure +
        weights.returnRate +
        weights.rallyLength +
        weights.powerRate +
        weights.timingAccuracy,
    ).toBeCloseTo(1, 8);

    const zero = {
      pointPressure: 0,
      returnRate: 0,
      rallyLength: 0,
      powerRate: 0,
      timingAccuracy: 0,
    };
    expect(computeAdaptivePerformance(zero)).toBe(0);
    expect(
      computeAdaptivePerformance({
        pointPressure: 1,
        returnRate: 1,
        rallyLength: 1,
        powerRate: 1,
        timingAccuracy: 1,
      }),
    ).toBe(1);
    expect(computeAdaptivePerformance({ ...zero, pointPressure: 1 })).toBeCloseTo(0.35, 8);
    expect(computeAdaptivePerformance({ ...zero, returnRate: 1 })).toBeCloseTo(0.2, 8);
    expect(computeAdaptivePerformance({ ...zero, rallyLength: 1 })).toBeCloseTo(0.15, 8);
    expect(computeAdaptivePerformance({ ...zero, powerRate: 1 })).toBeCloseTo(0.2, 8);
    expect(computeAdaptivePerformance({ ...zero, timingAccuracy: 1 })).toBeCloseTo(0.1, 8);
  });

  it('applies a ±0.05 deadband around P = 0.5', () => {
    expect(updateAdaptiveDifficulty(0.45, 0.5)).toBe(0.45);
    expect(updateAdaptiveDifficulty(0.45, 0.55)).toBe(0.45);
    expect(updateAdaptiveDifficulty(0.45, 0.45)).toBe(0.45);
    expect(updateAdaptiveDifficulty(0.45, 0.56)).toBeGreaterThan(0.45);
    expect(updateAdaptiveDifficulty(0.45, 0.44)).toBeLessThan(0.45);
  });

  it('updates D by step 0.06 scaled by (P - 0.5) / 0.5', () => {
    expect(updateAdaptiveDifficulty(0.45, 1)).toBeCloseTo(0.51, 8);
    expect(updateAdaptiveDifficulty(0.45, 0)).toBeCloseTo(0.39, 8);
    expect(updateAdaptiveDifficulty(0.45, 0.75)).toBeCloseTo(0.48, 8);
    expect(updateAdaptiveDifficulty(0.45, 0.25)).toBeCloseTo(0.42, 8);
  });

  it('clamps D to 0.15–0.95', () => {
    expect(updateAdaptiveDifficulty(0.93, 1)).toBeCloseTo(0.95, 8);
    expect(updateAdaptiveDifficulty(0.17, 0)).toBeCloseTo(0.15, 8);
    expect(updateAdaptiveDifficulty(5, 0.5)).toBeCloseTo(0.95, 8);
    expect(updateAdaptiveDifficulty(-1, 0.5)).toBeCloseTo(0.15, 8);
  });
});

describe('AdaptiveDifficultyTracker', () => {
  it('starts at 0.45 and never changes D outside a point event', () => {
    const tracker = new AdaptiveDifficultyTracker();
    expect(tracker.difficulty).toBeCloseTo(0.45, 8);

    expect(tracker.processEvent(serveEvent('rival'))).toBeNull();
    expect(tracker.processEvent(strikeZoneEvent('player'))).toBeNull();
    expect(tracker.processEvent(hitEvent('player', 'PERFECT', 'PERFECT_COUNTER'))).toBeNull();
    expect(tracker.processEvent(hitEvent('rival', 'GOOD', 'NORMAL'))).toBeNull();
    expect(tracker.difficulty).toBeCloseTo(0.45, 8);
  });

  it('computes all five metrics from the event stream at point end', () => {
    const tracker = new AdaptiveDifficultyTracker();

    tracker.processEvent(serveEvent('rival'));
    tracker.processEvent(strikeZoneEvent('player')); // opportunity 1
    tracker.processEvent(hitEvent('player', 'GOOD', 'PERFECT_RETURN')); // return 1, power 1, timed 1
    tracker.processEvent(hitEvent('rival', 'GOOD', 'NORMAL'));
    tracker.processEvent(strikeZoneEvent('player')); // opportunity 2
    tracker.processEvent(hitEvent('player', 'EARLY', 'NORMAL')); // return 2
    tracker.processEvent(hitEvent('rival', 'EARLY', 'NORMAL'));
    tracker.processEvent(strikeZoneEvent('player')); // opportunity 3
    tracker.processEvent(hitEvent('player', 'MISS', 'NORMAL')); // mishit: no return
    const update = tracker.processEvent(pointEvent('player', { player: 1, rival: 0 }));

    expect(update).not.toBeNull();
    if (!update) return;

    // 6 rally hits: serve (1) + five hits. Player returns 2/3, power 1/3,
    // timed 1/3, recent win rate 1, score margin 1.
    expect(update.metrics.pointPressure).toBeCloseTo(1, 8);
    expect(update.metrics.returnRate).toBeCloseTo(2 / 3, 8);
    expect(update.metrics.rallyLength).toBeCloseTo(6 / 8, 8);
    expect(update.metrics.powerRate).toBeCloseTo(1 / 3, 8);
    expect(update.metrics.timingAccuracy).toBeCloseTo(1 / 3, 8);

    const expectedPerformance =
      0.35 * 1 + 0.2 * (2 / 3) + 0.15 * (6 / 8) + 0.2 * (1 / 3) + 0.1 * (1 / 3);
    expect(update.performance).toBeCloseTo(expectedPerformance, 8);
    expect(update.previousDifficulty).toBeCloseTo(0.45, 8);
    expect(update.difficulty).toBeCloseTo(
      updateAdaptiveDifficulty(0.45, expectedPerformance),
      8,
    );
    expect(update.delta).toBeCloseTo(update.difficulty - 0.45, 8);
    expect(tracker.difficulty).toBeCloseTo(update.difficulty, 8);
    expect(tracker.performance).toBeCloseTo(expectedPerformance, 8);
    expect(tracker.metrics).toEqual(update.metrics);
  });

  it('holds D steady when performance sits inside the deadband', () => {
    const tracker = new AdaptiveDifficultyTracker();

    // Serve + point for the player: P = .35*1 + .2*.5 + .15*(1/8) = .46875.
    tracker.processEvent(serveEvent('player'));
    const update = tracker.processEvent(pointEvent('player', { player: 1, rival: 0 }));

    expect(update?.performance).toBeCloseTo(0.46875, 8);
    expect(update?.delta).toBe(0);
    expect(tracker.difficulty).toBeCloseTo(0.45, 8);
  });

  it('raises D for dominant player play and lower-bounds it when the player struggles', () => {
    const strong = new AdaptiveDifficultyTracker();
    for (let point = 1; point <= 80; point += 1) {
      strong.processEvent(serveEvent('rival'));
      strong.processEvent(strikeZoneEvent('player'));
      strong.processEvent(hitEvent('player', 'PERFECT', 'PERFECT_RETURN'));
      strong.processEvent(pointEvent('player', { player: point, rival: 0 }));
      expect(strong.difficulty).toBeLessThanOrEqual(AI.adaptive.maxDifficulty + 1e-12);
      expect(strong.difficulty).toBeGreaterThanOrEqual(AI.adaptive.minDifficulty - 1e-12);
    }
    expect(strong.difficulty).toBeCloseTo(AI.adaptive.maxDifficulty, 8);

    const weak = new AdaptiveDifficultyTracker();
    for (let point = 1; point <= 80; point += 1) {
      weak.processEvent(serveEvent('rival'));
      weak.processEvent(strikeZoneEvent('player'));
      weak.processEvent(pointEvent('rival', { player: 0, rival: point }));
      expect(weak.difficulty).toBeGreaterThanOrEqual(AI.adaptive.minDifficulty - 1e-12);
    }
    expect(weak.difficulty).toBeCloseTo(AI.adaptive.minDifficulty, 8);
  });

  it('is deterministic and resets back to the initial scalar and metrics', () => {
    const run = () => {
      const tracker = new AdaptiveDifficultyTracker();
      const updates = [];
      for (let point = 1; point <= 4; point += 1) {
        tracker.processEvent(serveEvent(point % 2 === 0 ? 'player' : 'rival'));
        tracker.processEvent(strikeZoneEvent('player'));
        tracker.processEvent(
          hitEvent('player', point % 2 === 0 ? 'PERFECT' : 'GOOD', 'NORMAL'),
        );
        updates.push(
          tracker.processEvent(
            pointEvent(point % 2 === 0 ? 'player' : 'rival', {
              player: Math.ceil(point / 2),
              rival: Math.floor(point / 2),
            }),
          ),
        );
      }
      return { tracker, updates };
    };

    const first = run();
    const second = run();
    expect(first.updates).toEqual(second.updates);
    expect(first.tracker.difficulty).toBe(second.tracker.difficulty);

    first.tracker.reset();
    expect(first.tracker.difficulty).toBeCloseTo(0.45, 8);
    expect(first.tracker.performance).toBe(0.5);
    expect(first.tracker.metrics).toEqual({
      pointPressure: 0.5,
      returnRate: 0.5,
      rallyLength: 0,
      powerRate: 0,
      timingAccuracy: 0,
    });
  });
});
