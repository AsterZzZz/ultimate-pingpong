import { IMPACT } from '../game/tuning';
import type { HitEvent, ImpactTier, Side, TimingGrade, Vec3 } from '../game/types';

export type ImpactPhase = 'idle' | 'freeze' | 'burst' | 'slomo';

export interface ImpactUpdateResult {
  /** True on the frame the sequence returns to idle. */
  finished: boolean;
  /** Tier of the sequence that just finished, when `finished` is true. */
  finishedTier: ImpactTier | null;
}

/**
 * [B-06] Impact Director — presentation Time Controller.
 *
 * Owns the real-millisecond impact timeline per tier:
 *   idle -> freeze (monochrome, sim paused) -> burst (color, sim paused)
 *        -> [slomo for PERFECT_COUNTER] -> idle
 *
 * Pure TypeScript: consumes frame delta in ms, contains no Three.js, React,
 * or DOM imports, and never mutates simulation state. The simulation is held
 * by returning a zero (or slow-motion) delta to the session driver.
 */
export class ImpactDirector {
  /** World-space contact point of the current/previous impact (do not mutate). */
  readonly contact: Vec3 = { x: 0, y: 0, z: 0 };

  private currentPhase: ImpactPhase = 'idle';
  private currentTier: ImpactTier = 'NORMAL';
  private currentSide: Side = 'player';
  private currentGrade: TimingGrade = 'GOOD';
  private currentShank = false;
  private freezeMs = 0;
  private hitStopMs = 0;
  private slomoMs = 0;
  private slomoScale = 1;
  private elapsedMs = 0;
  private sequenceId = 0;
  // TASK-013: reused frame result (zero-GC hot loop).
  private readonly updateResult: ImpactUpdateResult = {
    finished: false,
    finishedTier: null,
  };

  get phase(): ImpactPhase {
    return this.currentPhase;
  }

  get active(): boolean {
    return this.currentPhase !== 'idle';
  }

  get tier(): ImpactTier {
    return this.currentTier;
  }

  get side(): Side {
    return this.currentSide;
  }

  get grade(): TimingGrade {
    return this.currentGrade;
  }

  /** True when the hit was a mistimed shank (grade MISS). */
  get shank(): boolean {
    return this.currentShank;
  }

  /** Increments on every accepted trigger so FX can detect a new impact. */
  get sequence(): number {
    return this.sequenceId;
  }

  get elapsed(): number {
    return this.elapsedMs;
  }

  get freezeDurationMs(): number {
    return this.freezeMs;
  }

  get hitStopDurationMs(): number {
    return this.hitStopMs;
  }

  get slomoDurationMs(): number {
    return this.slomoMs;
  }

  get simulationScale(): number {
    switch (this.currentPhase) {
      case 'freeze':
      case 'burst':
        return 0;
      case 'slomo':
        return this.slomoScale;
      default:
        return 1;
    }
  }

  /** Progress inside the current phase, 0..1 (0 while idle). */
  get phaseProgress(): number {
    switch (this.currentPhase) {
      case 'freeze':
        return this.freezeMs > 0 ? clamp01(this.elapsedMs / this.freezeMs) : 1;
      case 'burst': {
        const burstMs = this.hitStopMs - this.freezeMs;
        return burstMs > 0 ? clamp01((this.elapsedMs - this.freezeMs) / burstMs) : 1;
      }
      case 'slomo':
        return this.slomoMs > 0
          ? clamp01((this.elapsedMs - this.hitStopMs) / this.slomoMs)
          : 1;
      default:
        return 0;
    }
  }

  /** Progress across the whole sequence (freeze + burst + slomo), 0..1. */
  get overallProgress(): number {
    const total = this.totalDurationMs();
    return total > 0 ? clamp01(this.elapsedMs / total) : 0;
  }

  /** Whether this tier requests a cinematic camera cutaway (TASK-007). */
  get requestsCutaway(): boolean {
    return this.currentTier === 'SMASH' || this.currentTier === 'PERFECT_COUNTER';
  }

  /**
   * Starts the presentation timeline for a resolved hit event.
   * Ignores triggers while a sequence is already active.
   */
  trigger(hit: HitEvent): boolean {
    if (this.active) {
      return false;
    }

    const timing = IMPACT.tiers[hit.tier];
    this.currentTier = hit.tier;
    this.currentSide = hit.side;
    this.currentGrade = hit.grade;
    this.currentShank = hit.grade === 'MISS';
    this.contact.x = hit.contact.x;
    this.contact.y = hit.contact.y;
    this.contact.z = hit.contact.z;
    this.freezeMs = Math.min(Math.max(timing.freezeMs, 0), timing.hitStopMs);
    this.hitStopMs = Math.max(timing.hitStopMs, this.freezeMs);
    this.slomoMs = Math.max(timing.slomoMs, 0);
    this.slomoScale = timing.slomoMs > 0 ? timing.slomoScale : 1;
    this.elapsedMs = 0;
    this.sequenceId += 1;
    this.recomputePhase();
    return true;
  }

  /**
   * Advances the real-millisecond timeline. Call once per rendered frame before
   * scaling the simulation delta.
   */
  update(deltaMs: number): ImpactUpdateResult {
    const result = this.updateResult;
    if (!this.active) {
      result.finished = false;
      result.finishedTier = null;
      return result;
    }

    if (Number.isFinite(deltaMs) && deltaMs > 0) {
      this.elapsedMs += deltaMs;
    }

    const total = this.totalDurationMs();
    if (this.elapsedMs >= total) {
      const finishedTier = this.currentTier;
      this.elapsedMs = total;
      this.currentPhase = 'idle';
      result.finished = true;
      result.finishedTier = finishedTier;
      return result;
    }

    this.recomputePhase();
    result.finished = false;
    result.finishedTier = null;
    return result;
  }

  /** Frame delta (ms) to pass to the simulation after this frame's `update`. */
  getSimulationDelta(frameDeltaMs: number): number {
    if (!Number.isFinite(frameDeltaMs) || frameDeltaMs <= 0) {
      return 0;
    }
    return frameDeltaMs * this.simulationScale;
  }

  reset(): void {
    this.currentPhase = 'idle';
    this.elapsedMs = 0;
    this.currentTier = 'NORMAL';
    this.currentSide = 'player';
    this.currentGrade = 'GOOD';
    this.currentShank = false;
    this.freezeMs = 0;
    this.hitStopMs = 0;
    this.slomoMs = 0;
    this.slomoScale = 1;
  }

  private totalDurationMs(): number {
    return this.hitStopMs + this.slomoMs;
  }

  private recomputePhase(): void {
    if (this.elapsedMs < this.freezeMs) {
      this.currentPhase = 'freeze';
    } else if (this.elapsedMs < this.hitStopMs) {
      this.currentPhase = 'burst';
    } else if (this.elapsedMs < this.hitStopMs + this.slomoMs) {
      this.currentPhase = 'slomo';
    } else {
      this.currentPhase = 'idle';
    }
  }
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}
