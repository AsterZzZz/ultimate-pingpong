import { RACKET_HP } from './tuning';
import type {
  ImpactTier,
  PointReason,
  RacketHpCause,
  RacketHpState,
  ShotType,
  Side,
  TimingGrade,
} from './types';

export const RACKET_HP_SIDES: readonly Side[] = ['player', 'rival'];

export interface RacketHpDelta {
  cause: RacketHpCause;
  /** Signed HP change before clamping. */
  delta: number;
}

export interface RacketHpChange {
  hp: number;
  /** Actual signed HP change after clamping (old → new). */
  delta: number;
  broke: boolean;
}

export function createRacketHpState(): RacketHpState {
  return { player: RACKET_HP.maxHp, rival: RACKET_HP.maxHp };
}

export function clampRacketHp(hp: number): number {
  if (!Number.isFinite(hp)) {
    return 0;
  }
  return Math.min(Math.max(hp, 0), RACKET_HP.maxHp);
}

/** Primary HP change for a graded contact (before any Smash surcharge). */
export function getGradeHpDelta(grade: TimingGrade): RacketHpDelta {
  switch (grade) {
    case 'PERFECT':
      return { cause: 'perfect', delta: RACKET_HP.perfectHeal };
    case 'GOOD':
      return { cause: 'good', delta: -RACKET_HP.goodCost };
    case 'EARLY':
    case 'LATE':
      return { cause: 'early_late', delta: -RACKET_HP.earlyLateCost };
    case 'MISS':
      return { cause: 'shank', delta: -RACKET_HP.shankCost };
  }
}

/**
 * A Smash surcharge applies only to a valid Smash contact (resolved SMASH or
 * RIVAL_SMASH tier). EARLY/LATE Smashes are downgraded to RETURN before tier
 * resolution, so they never pay the surcharge.
 */
export function isSmashContact(shot: ShotType, tier: ImpactTier): boolean {
  return shot === 'SMASH' && (tier === 'SMASH' || tier === 'RIVAL_SMASH');
}

/** Point reasons where the loser failed to make contact/return the ball. */
export function isMissedReturnReason(reason: PointReason): boolean {
  return reason === 'whiff' || reason === 'second_bounce' || reason === 'floor';
}

/** Applies a requested delta with [0, maxHp] clamping and reports the break state. */
export function applyRacketHpChange(currentHp: number, requestedDelta: number): RacketHpChange {
  const safeCurrent = clampRacketHp(currentHp);
  const requested = Number.isFinite(requestedDelta) ? requestedDelta : 0;
  const hp = clampRacketHp(safeCurrent + requested);
  return {
    hp,
    delta: hp - safeCurrent,
    broke: hp <= 0,
  };
}
