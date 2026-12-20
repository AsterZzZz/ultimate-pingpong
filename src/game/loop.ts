import { SIMULATION } from './tuning';

export interface FixedStepResult {
  /** Number of fixed simulation steps executed during this advance. */
  steps: number;
  /** Interpolation factor in [0, 1) for rendering between simulation ticks. */
  alpha: number;
}

/**
 * Accumulates real frame time and runs a fixed 120 Hz simulation.
 * Caps catch-up work to avoid the spiral-of-death after long frame hitches.
 */
export class FixedStepAccumulator {
  private accumulatorSeconds = 0;

  reset(): void {
    this.accumulatorSeconds = 0;
  }

  advance(frameDeltaMs: number, step: (dtSeconds: number) => void): FixedStepResult {
    const stepSeconds = SIMULATION.fixedDt;

    if (!Number.isFinite(frameDeltaMs) || frameDeltaMs <= 0) {
      return { steps: 0, alpha: this.getAlpha() };
    }

    const clampedMs = Math.min(frameDeltaMs, SIMULATION.maxFrameDeltaMs);
    this.accumulatorSeconds += clampedMs / 1000;

    let steps = 0;
    while (
      this.accumulatorSeconds + 1e-9 >= stepSeconds &&
      steps < SIMULATION.maxStepsPerFrame
    ) {
      step(stepSeconds);
      this.accumulatorSeconds -= stepSeconds;
      steps += 1;
    }

    if (steps === SIMULATION.maxStepsPerFrame && this.accumulatorSeconds >= stepSeconds) {
      // Drop the excess backlog, preserving only the sub-step remainder for interpolation.
      this.accumulatorSeconds %= stepSeconds;
    }

    if (this.accumulatorSeconds < 0) {
      this.accumulatorSeconds = 0;
    }

    return { steps, alpha: this.getAlpha() };
  }

  private getAlpha(): number {
    const alpha = this.accumulatorSeconds / SIMULATION.fixedDt;
    return Math.min(Math.max(alpha, 0), 1);
  }
}
