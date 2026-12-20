import { describe, expect, it } from 'vitest';
import {
  gradeTiming,
  msToTicks,
  smashPowerFromCharge,
  ticksToMs,
  VALID_WINDOW_TICKS,
} from './timing';

describe('gradeTiming', () => {
  it('grades perfect offsets up to 6 ticks (50 ms)', () => {
    expect(gradeTiming(100, 100)).toMatchObject({ grade: 'PERFECT', deltaMs: 0 });
    expect(gradeTiming(106, 100).grade).toBe('PERFECT');
    expect(gradeTiming(106, 100).absDeltaMs).toBeCloseTo(50, 8);
    expect(gradeTiming(94, 100)).toMatchObject({ grade: 'PERFECT', deltaMs: -50 });
  });

  it('grades good offsets up to 15 ticks (125 ms)', () => {
    expect(gradeTiming(107, 100).grade).toBe('GOOD');
    expect(gradeTiming(115, 100).grade).toBe('GOOD');
    expect(gradeTiming(93, 100).grade).toBe('GOOD');
    expect(gradeTiming(85, 100).grade).toBe('GOOD');
    expect(gradeTiming(115, 100).deltaMs).toBeGreaterThan(0);
    expect(gradeTiming(85, 100).deltaMs).toBeLessThan(0);
  });

  it('grades early and late offsets from 16 to 27 ticks', () => {
    expect(gradeTiming(116, 100)).toMatchObject({ grade: 'LATE' });
    expect(gradeTiming(127, 100)).toMatchObject({ grade: 'LATE' });
    expect(gradeTiming(84, 100)).toMatchObject({ grade: 'EARLY' });
    expect(gradeTiming(73, 100)).toMatchObject({ grade: 'EARLY' });
    expect(gradeTiming(127, 100).absDeltaMs).toBeCloseTo(225, 8);
  });

  it('grades offsets beyond 27 ticks as miss', () => {
    expect(gradeTiming(128, 100)).toMatchObject({ grade: 'MISS' });
    expect(gradeTiming(72, 100)).toMatchObject({ grade: 'MISS' });
    expect(gradeTiming(200, 100).grade).toBe('MISS');
  });

  it('reports tick/ms conversions and the late-window tick count', () => {
    expect(msToTicks(50)).toBe(6);
    expect(msToTicks(125)).toBe(15);
    expect(ticksToMs(6)).toBeCloseTo(50, 8);
    expect(VALID_WINDOW_TICKS).toBe(27);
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
