import { describe, expect, it } from 'vitest';
import {
  gradeTiming,
  msToTicks,
  smashPowerFromCharge,
  ticksToMs,
  VALID_WINDOW_TICKS,
} from './timing';

describe('gradeTiming', () => {
  it('grades perfect offsets up to 5 ticks (41.7 ms)', () => {
    expect(gradeTiming(100, 100)).toMatchObject({ grade: 'PERFECT', deltaMs: 0 });
    expect(gradeTiming(105, 100).grade).toBe('PERFECT');
    expect(gradeTiming(105, 100).absDeltaMs).toBeCloseTo(41.666667, 5);
    expect(gradeTiming(95, 100).grade).toBe('PERFECT');
    expect(gradeTiming(95, 100).deltaMs).toBeCloseTo(-41.666667, 5);
  });

  it('grades good offsets from 6 to 11 ticks (50–91.7 ms)', () => {
    expect(gradeTiming(106, 100).grade).toBe('GOOD');
    expect(gradeTiming(111, 100).grade).toBe('GOOD');
    expect(gradeTiming(94, 100).grade).toBe('GOOD');
    expect(gradeTiming(89, 100).grade).toBe('GOOD');
    expect(gradeTiming(111, 100).deltaMs).toBeGreaterThan(0);
    expect(gradeTiming(89, 100).deltaMs).toBeLessThan(0);
    expect(gradeTiming(111, 100).absDeltaMs).toBeCloseTo(91.666667, 5);
  });

  it('grades early and late offsets from 12 to 24 ticks (100–200 ms)', () => {
    expect(gradeTiming(112, 100)).toMatchObject({ grade: 'LATE' });
    expect(gradeTiming(124, 100)).toMatchObject({ grade: 'LATE' });
    expect(gradeTiming(88, 100)).toMatchObject({ grade: 'EARLY' });
    expect(gradeTiming(76, 100)).toMatchObject({ grade: 'EARLY' });
    expect(gradeTiming(124, 100).absDeltaMs).toBeCloseTo(200, 8);
    expect(gradeTiming(76, 100).absDeltaMs).toBeCloseTo(200, 8);
  });

  it('grades offsets beyond 24 ticks as miss', () => {
    expect(gradeTiming(125, 100)).toMatchObject({ grade: 'MISS' });
    expect(gradeTiming(75, 100)).toMatchObject({ grade: 'MISS' });
    expect(gradeTiming(200, 100).grade).toBe('MISS');
  });

  it('reports tick/ms conversions and the late-window tick count', () => {
    expect(msToTicks(45)).toBe(5);
    expect(msToTicks(95)).toBe(11);
    expect(ticksToMs(4)).toBeCloseTo(33.333333, 5);
    expect(VALID_WINDOW_TICKS).toBe(24);
  });
});

describe('smashPowerFromCharge', () => {
  it('scales from 0.6 at minimum charge to 1.0 at full charge', () => {
    expect(smashPowerFromCharge(120)).toBeCloseTo(0.6, 8);
    expect(smashPowerFromCharge(310)).toBeCloseTo(0.8, 8);
    expect(smashPowerFromCharge(500)).toBeCloseTo(1, 8);
    expect(smashPowerFromCharge(0)).toBeCloseTo(0.6, 8);
    expect(smashPowerFromCharge(999)).toBeCloseTo(1, 8);
  });
});
