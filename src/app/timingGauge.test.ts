import { describe, expect, it } from 'vitest';
import { PERFECT_WINDOW_TICKS } from '../game/timing';
import { RULES } from '../game/tuning';
import { TIMING_FLASH } from '../render/timingFlashStyle';
import { getTimingGaugeState, TIMING_GAUGE } from './timingGauge';

const SPAN = RULES.timingFlashLeadTicks + TIMING_FLASH.preTicks;

describe('getTimingGaugeState', () => {
  it('matches the golden flash approach span', () => {
    expect(TIMING_GAUGE.spanTicks).toBe(SPAN);
    expect(SPAN).toBeGreaterThan(PERFECT_WINDOW_TICKS);
  });

  it('stays hidden until the golden flash sequence starts', () => {
    expect(getTimingGaugeState(100, 100 - SPAN - 1, true, true).visible).toBe(false);
    expect(getTimingGaugeState(100, 100 - SPAN, true, true)).toMatchObject({
      visible: true,
      position: 0,
      perfect: false,
    });
  });

  it('is hidden for non-golden balls, a resolved cue, or no ideal tick', () => {
    expect(getTimingGaugeState(100, 100, true, false).visible).toBe(false);
    expect(getTimingGaugeState(100, 100, false, true).visible).toBe(false);
    expect(getTimingGaugeState(null, 100, true, true).visible).toBe(false);
  });

  it('sweeps the slider through the gold centre at the ideal press', () => {
    const start = getTimingGaugeState(100, 100 - SPAN, true, true);
    const mid = getTimingGaugeState(100, 100, true, true);
    const end = getTimingGaugeState(100, 100 + SPAN, true, true);

    expect(start.position).toBeCloseTo(0, 5);
    expect(mid.position).toBeCloseTo(0.5, 5);
    expect(end.position).toBeCloseTo(1, 5);
    expect(mid.perfect).toBe(true);
    expect(start.perfect).toBe(false);
  });

  it('marks the gold centre only inside the PERFECT window and clamps edges', () => {
    expect(getTimingGaugeState(100, 100 + PERFECT_WINDOW_TICKS, true, true).perfect).toBe(true);
    expect(getTimingGaugeState(100, 100 - PERFECT_WINDOW_TICKS, true, true).perfect).toBe(true);
    expect(getTimingGaugeState(100, 100 + PERFECT_WINDOW_TICKS + 1, true, true).perfect).toBe(false);

    expect(getTimingGaugeState(100, 100 - SPAN - 10, true, true).position).toBe(0);
    expect(getTimingGaugeState(100, 100 + SPAN + 10, true, true).position).toBe(1);
  });
});
