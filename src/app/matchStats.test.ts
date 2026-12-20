import { describe, expect, it } from 'vitest';
import type { HitEvent } from '../game/types';
import { createMatchStats, recordPlayerHit } from './matchStats';

function makeHit(overrides: Partial<HitEvent>): HitEvent {
  return {
    tick: 10,
    side: 'player',
    shot: 'RETURN',
    grade: 'PERFECT',
    tier: 'NORMAL',
    power: 0.8,
    contact: { x: 0, y: 0.8, z: 1.95 },
    aimTarget: { x: 0, y: 0, z: -0.8 },
    incomingSmash: false,
    aimPrecision: 0,
    ...overrides,
  };
}

describe('match stats', () => {
  it('counts player Perfect Counters and Smashes only', () => {
    const stats = createMatchStats();

    recordPlayerHit(stats, makeHit({ tier: 'PERFECT_COUNTER', incomingSmash: true }));
    recordPlayerHit(stats, makeHit({ tier: 'SMASH', shot: 'SMASH' }));
    recordPlayerHit(stats, makeHit({ tier: 'SMASH', shot: 'SMASH' }));
    recordPlayerHit(stats, makeHit({ tier: 'PERFECT_RETURN' }));
    recordPlayerHit(stats, makeHit({ tier: 'NORMAL' }));
    recordPlayerHit(stats, makeHit({ side: 'rival', tier: 'RIVAL_SMASH', shot: 'SMASH' }));
    recordPlayerHit(stats, makeHit({ side: 'rival', tier: 'SMASH', shot: 'SMASH' }));

    expect(stats).toEqual({ perfectCounters: 1, smashes: 2 });
  });

  it('creates fresh zeroed stats', () => {
    const first = createMatchStats();
    first.smashes += 3;
    expect(createMatchStats()).toEqual({ perfectCounters: 0, smashes: 0 });
  });
});
