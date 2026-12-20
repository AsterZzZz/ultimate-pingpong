import { describe, expect, it } from 'vitest';
import { FixedStepAccumulator } from './loop';
import { SIMULATION } from './tuning';

describe('FixedStepAccumulator', () => {
  it('runs two 120 Hz steps per 60 FPS frame', () => {
    const accumulator = new FixedStepAccumulator();
    let calls = 0;
    const result = accumulator.advance(1000 / 60, () => {
      calls += 1;
    });

    expect(result.steps).toBe(2);
    expect(calls).toBe(2);
    expect(result.alpha).toBeGreaterThanOrEqual(0);
    expect(result.alpha).toBeLessThan(1e-6);
  });

  it('accumulates fractional frames and reports render alpha', () => {
    const accumulator = new FixedStepAccumulator();
    let calls = 0;
    const step = () => {
      calls += 1;
    };

    for (let frame = 0; frame < 144; frame += 1) {
      accumulator.advance(1000 / 144, step);
    }
    expect(calls).toBe(SIMULATION.hz);

    const halfStep = accumulator.advance(SIMULATION.fixedDt * 1000 * 0.5, step);
    expect(halfStep.steps).toBe(0);
    expect(halfStep.alpha).toBeCloseTo(0.5, 5);
  });

  it('caps catch-up work after a long frame and does not spiral', () => {
    const accumulator = new FixedStepAccumulator();
    let calls = 0;
    const step = () => {
      calls += 1;
    };

    const longFrame = accumulator.advance(10_000, step);
    expect(longFrame.steps).toBe(SIMULATION.maxStepsPerFrame);
    expect(calls).toBe(SIMULATION.maxStepsPerFrame);
    expect(longFrame.alpha).toBeGreaterThanOrEqual(0);
    expect(longFrame.alpha).toBeLessThan(1);

    const normalFrame = accumulator.advance(1000 / 60, step);
    expect(normalFrame.steps).toBe(2);
  });

  it('ignores zero, negative, and non-finite frame deltas', () => {
    const accumulator = new FixedStepAccumulator();
    let calls = 0;
    const step = () => {
      calls += 1;
    };

    expect(accumulator.advance(0, step).steps).toBe(0);
    expect(accumulator.advance(-16, step).steps).toBe(0);
    expect(accumulator.advance(Number.NaN, step).steps).toBe(0);
    expect(accumulator.advance(Number.POSITIVE_INFINITY, step).steps).toBe(0);
    expect(calls).toBe(0);
  });
});
