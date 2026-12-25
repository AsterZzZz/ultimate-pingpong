import { describe, expect, it } from 'vitest';
import {
  RACKET_HP_FX,
  getRacketHpFxCounts,
  racketFxHash,
} from './racketHpFeedbackStyle';

describe('racket HP shatter FX helpers (TASK-027)', () => {
  it('tiers debris counts by quality preset', () => {
    const high = getRacketHpFxCounts('auto');
    const highExplicit = getRacketHpFxCounts('high');
    const low = getRacketHpFxCounts('low');
    expect(high).toEqual({
      shards: RACKET_HP_FX.highShards,
      droplets: RACKET_HP_FX.highDroplets,
    });
    expect(highExplicit).toEqual(high);
    expect(low.shards).toBeLessThan(high.shards);
    expect(low.droplets).toBeLessThan(high.droplets);
    expect(low.shards).toBeGreaterThan(0);
    expect(high.shards).toBeLessThanOrEqual(RACKET_HP_FX.maxShards);
    expect(high.droplets).toBeLessThanOrEqual(RACKET_HP_FX.maxDroplets);
  });

  it('produces a deterministic 0..1 hash stream', () => {
    const values = [0, 1, 2, 3.5, 17.3, 99].map((value) => racketFxHash(value));
    for (const value of values) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    expect(racketFxHash(17.3)).toBe(racketFxHash(17.3));
    expect(new Set(values).size).toBeGreaterThan(3);
  });
});
