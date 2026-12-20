import { describe, expect, it } from 'vitest';
import { IMPACT } from '../game/tuning';
import type { HitEvent, ImpactTier } from '../game/types';
import { ImpactDirector } from './timeController';

function hit(overrides: Partial<HitEvent> = {}): HitEvent {
  return {
    tick: 120,
    side: 'player',
    shot: 'RETURN',
    grade: 'PERFECT',
    tier: 'PERFECT_RETURN',
    power: 0.8,
    contact: { x: 0.1, y: 0.6, z: 1.5 },
    aimTarget: { x: 0.2, y: 0.05, z: -0.8 },
    incomingSmash: false,
    aimPrecision: 0,
    ...overrides,
  };
}

describe('ImpactDirector', () => {
  it('matches the spec durations and callouts per tier', () => {
    const expected: Record<
      ImpactTier,
      { freezeMs: number; hitStopMs: number; slomoMs: number; callout: string | null }
    > = {
      NORMAL: { freezeMs: 0, hitStopMs: 20, slomoMs: 0, callout: null },
      PERFECT_RETURN: { freezeMs: 40, hitStopMs: 70, slomoMs: 0, callout: 'PERFECT!' },
      SMASH: { freezeMs: 75, hitStopMs: 120, slomoMs: 0, callout: 'SMASH!' },
      PERFECT_COUNTER: {
        freezeMs: 130,
        hitStopMs: 180,
        slomoMs: 140,
        callout: 'PERFECT COUNTER!',
      },
      RIVAL_SMASH: { freezeMs: 35, hitStopMs: 55, slomoMs: 0, callout: 'RIVAL SMASH!' },
    };

    for (const tier of Object.keys(expected) as ImpactTier[]) {
      const timing = IMPACT.tiers[tier];
      expect(timing.freezeMs).toBe(expected[tier].freezeMs);
      expect(timing.hitStopMs).toBe(expected[tier].hitStopMs);
      expect(timing.slomoMs).toBe(expected[tier].slomoMs);
      expect(timing.callout).toBe(expected[tier].callout);
    }
    expect(IMPACT.tiers.PERFECT_COUNTER.slomoScale).toBe(0.25);
  });

  it('runs NORMAL with no freeze and a 20 ms hit-stop that pauses simulation', () => {
    const director = new ImpactDirector();
    expect(director.trigger(hit({ tier: 'NORMAL', grade: 'GOOD' }))).toBe(true);

    expect(director.active).toBe(true);
    expect(director.phase).toBe('burst');
    expect(director.sequence).toBe(1);
    expect(director.getSimulationDelta(16)).toBe(0);

    const mid = director.update(10);
    expect(mid.finished).toBe(false);
    expect(director.phase).toBe('burst');
    expect(director.phaseProgress).toBeCloseTo(0.5, 5);

    const end = director.update(10);
    expect(end.finished).toBe(true);
    expect(end.finishedTier).toBe('NORMAL');
    expect(director.active).toBe(false);
    expect(director.phase).toBe('idle');
    expect(director.getSimulationDelta(16)).toBe(16);
  });

  it('advances PERFECT_COUNTER through freeze, burst, and 0.25x slomo', () => {
    const director = new ImpactDirector();
    director.trigger(
      hit({ tier: 'PERFECT_COUNTER', grade: 'PERFECT' }),
    );

    expect(director.phase).toBe('freeze');
    expect(director.requestsCutaway).toBe(true);
    expect(director.contact).toEqual({ x: 0.1, y: 0.6, z: 1.5 });

    director.update(65);
    expect(director.phase).toBe('freeze');
    expect(director.phaseProgress).toBeCloseTo(0.5, 5);
    expect(director.getSimulationDelta(20)).toBe(0);

    director.update(65); // elapsed 130 -> burst begins
    expect(director.phase).toBe('burst');
    expect(director.phaseProgress).toBeCloseTo(0, 5);

    director.update(25); // elapsed 155, 25/50 into burst
    expect(director.phase).toBe('burst');
    expect(director.phaseProgress).toBeCloseTo(0.5, 5);

    director.update(25); // elapsed 180 -> slomo begins
    expect(director.phase).toBe('slomo');
    expect(director.simulationScale).toBe(0.25);
    expect(director.getSimulationDelta(16)).toBeCloseTo(4, 5);

    director.update(70); // elapsed 250, halfway through 140 ms slomo
    expect(director.phase).toBe('slomo');
    expect(director.phaseProgress).toBeCloseTo(0.5, 5);
    expect(director.getSimulationDelta(16)).toBeCloseTo(4, 5);

    const end = director.update(70);
    expect(end.finished).toBe(true);
    expect(end.finishedTier).toBe('PERFECT_COUNTER');
    expect(director.active).toBe(false);
  });

  it('ignores triggers while a sequence is already active', () => {
    const director = new ImpactDirector();
    expect(director.trigger(hit({ tier: 'SMASH', shot: 'SMASH' }))).toBe(true);
    expect(director.trigger(hit({ tier: 'RIVAL_SMASH', side: 'rival' }))).toBe(false);
    expect(director.sequence).toBe(1);
    expect(director.tier).toBe('SMASH');
    expect(director.side).toBe('player');
  });

  it('flags mistimed contacts as shanks and only requests cutaways for player power shots', () => {
    const shankDirector = new ImpactDirector();
    shankDirector.trigger(hit({ tier: 'NORMAL', grade: 'MISS' }));
    expect(shankDirector.shank).toBe(true);
    expect(shankDirector.grade).toBe('MISS');
    expect(shankDirector.requestsCutaway).toBe(false);

    const smashDirector = new ImpactDirector();
    smashDirector.trigger(hit({ tier: 'SMASH', shot: 'SMASH' }));
    expect(smashDirector.shank).toBe(false);
    expect(smashDirector.requestsCutaway).toBe(true);

    const rivalDirector = new ImpactDirector();
    rivalDirector.trigger(hit({ tier: 'RIVAL_SMASH', side: 'rival', shot: 'SMASH' }));
    expect(rivalDirector.requestsCutaway).toBe(false);
  });

  it('resets to idle without rewinding the sequence counter', () => {
    const director = new ImpactDirector();
    director.trigger(hit({ tier: 'PERFECT_RETURN' }));
    director.update(10);
    director.reset();

    expect(director.active).toBe(false);
    expect(director.phase).toBe('idle');
    expect(director.elapsed).toBe(0);
    expect(director.sequence).toBe(1);
    expect(director.getSimulationDelta(16)).toBe(16);
  });
});
