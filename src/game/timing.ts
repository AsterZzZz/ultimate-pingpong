import { RULES, SIMULATION } from './tuning';
import type { TimingGrade } from './types';

/** Highest whole-tick offset that still falls inside each timing window. */
export const PERFECT_WINDOW_TICKS = Math.floor(
  (RULES.perfectWindowMs * SIMULATION.hz) / 1000,
);
export const GOOD_WINDOW_TICKS = Math.floor((RULES.goodWindowMs * SIMULATION.hz) / 1000);
export const VALID_WINDOW_TICKS = Math.floor((RULES.validWindowMs * SIMULATION.hz) / 1000);

export interface TimingResult {
  grade: TimingGrade;
  /** input tick minus ideal contact tick, in milliseconds (negative = early). */
  deltaMs: number;
  absDeltaMs: number;
}

export function ticksToMs(ticks: number): number {
  return (ticks * 1000) / SIMULATION.hz;
}

export function msToTicks(ms: number): number {
  return Math.round((ms * SIMULATION.hz) / 1000);
}

/** Grades a tick-stamped swing against the ideal contact tick. */
export function gradeTiming(inputTick: number, idealTick: number): TimingResult {
  const deltaTicks = inputTick - idealTick;
  const deltaMs = (deltaTicks * 1000) / SIMULATION.hz;
  const absDeltaMs = Math.abs(deltaMs);

  if (absDeltaMs <= RULES.perfectWindowMs) {
    return { grade: 'PERFECT', deltaMs, absDeltaMs };
  }
  if (absDeltaMs <= RULES.goodWindowMs) {
    return { grade: 'GOOD', deltaMs, absDeltaMs };
  }
  if (absDeltaMs <= RULES.validWindowMs) {
    return { grade: deltaMs < 0 ? 'EARLY' : 'LATE', deltaMs, absDeltaMs };
  }
  return { grade: 'MISS', deltaMs, absDeltaMs };
}

/** Smash power scales from 0.6 at minimum charge to 1.0 at full charge. */
export function smashPowerFromCharge(chargeMs: number): number {
  const span = Math.max(1, RULES.smashMaxChargeMs - RULES.smashMinChargeMs);
  const ratio = Math.min(Math.max((chargeMs - RULES.smashMinChargeMs) / span, 0), 1);
  return 0.6 + 0.4 * ratio;
}
