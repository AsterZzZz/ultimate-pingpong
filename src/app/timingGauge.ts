import { PERFECT_WINDOW_TICKS } from '../game/timing';
import { RULES } from '../game/tuning';
import { TIMING_FLASH } from '../render/timingFlashStyle';

/**
 * [B-07] Bottom timing gauge (`TASK-020F`, presentation-only).
 *
 * A companion to the `B-08` timing flash: a horizontal bar at the bottom of the
 * HUD whose slider sweeps from left to right and reaches the gold centre at
 * `idealSwingTick`. It appears at the same tick the golden flash sequence
 * starts (the flash peak sits `RULES.timingFlashLeadTicks` before the ideal
 * press, with a `TIMING_FLASH.preTicks` quadratic pre-ramp), and stays visible
 * until the player swings or the incoming ball resolves.
 */
export const TIMING_GAUGE = {
  /**
   * Ticks the slider spends travelling from the far edge to the centre, equal
   * to the golden flash's approach window (lead + pre-ramp). At the ideal
   * press `ticksLeft = 0`, so the slider sits dead-centre.
   */
  spanTicks: RULES.timingFlashLeadTicks + TIMING_FLASH.preTicks,
} as const;

export interface TimingGaugeState {
  /** Whether the gauge should be rendered this tick. */
  visible: boolean;
  /** Slider position along the bar: 0 (left) .. 0.5 (centre/gold) .. 1 (right). */
  position: number;
  /** True when the slider is inside the PERFECT timing window (gold centre). */
  perfect: boolean;
}

/**
 * Pure tick-based state for the bottom timing gauge.
 *
 * `golden` is false when the incoming ball is a rival Smash (the flash turns
 * red); the gauge only accompanies the golden flash sequence.
 */
export function getTimingGaugeState(
  idealSwingTick: number | null,
  currentTick: number,
  timingCueVisible: boolean,
  golden: boolean,
): TimingGaugeState {
  if (!golden || !timingCueVisible || idealSwingTick === null) {
    return { visible: false, position: 0.5, perfect: false };
  }

  const ticksLeft = idealSwingTick - currentTick;
  if (ticksLeft > TIMING_GAUGE.spanTicks) {
    // The golden flash sequence has not started yet.
    return { visible: false, position: 0, perfect: false };
  }

  const ratio = Math.min(Math.max(ticksLeft / TIMING_GAUGE.spanTicks, -1), 1);
  return {
    visible: true,
    position: 0.5 - 0.5 * ratio,
    perfect: Math.abs(ticksLeft) <= PERFECT_WINDOW_TICKS,
  };
}
