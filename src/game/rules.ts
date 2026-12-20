import { RULES } from './tuning';
import type {
  ImpactTier,
  PointReason,
  ShotType,
  Side,
  TimingGrade,
} from './types';

export interface PointOutcome {
  winner: Side;
  reason: PointReason;
}

export type TerminalFault = 'net' | 'floor' | 'out' | 'whiff';

export function otherSide(side: Side): Side {
  return side === 'player' ? 'rival' : 'player';
}

export function getReceiver(lastHitter: Side): Side {
  return otherSide(lastHitter);
}

/** Player defends +Z; rival defends -Z. */
export function getTableSide(z: number): Side {
  return z > 0 ? 'player' : 'rival';
}

/** Serve alternates every two points, starting with `initialServer`. */
export function serverForPoint(totalPoints: number, initialServer: Side = 'player'): Side {
  const points = Math.max(0, Math.trunc(totalPoints));
  const serviceBlock = Math.floor(points / RULES.serveAlternationPoints);
  return serviceBlock % 2 === 0 ? initialServer : otherSide(initialServer);
}

export function getMatchWinner(
  score: Record<Side, number>,
  pointsToWin: number,
): Side | null {
  if (score.player >= pointsToWin) {
    return 'player';
  }
  if (score.rival >= pointsToWin) {
    return 'rival';
  }
  return null;
}

/**
 * Maps a resolved hit to its presentation/impact tier.
 * Weak timings never qualify; rival smashes get the telegraph tier.
 */
export function resolveImpactTier(
  side: Side,
  shot: ShotType,
  grade: TimingGrade,
  incomingSmash: boolean,
): ImpactTier {
  if (grade === 'EARLY' || grade === 'LATE' || grade === 'MISS') {
    return 'NORMAL';
  }
  if (side === 'rival') {
    return shot === 'SMASH' ? 'RIVAL_SMASH' : 'NORMAL';
  }
  if (shot === 'SMASH') {
    return 'SMASH';
  }
  if (grade === 'PERFECT' && incomingSmash) {
    return 'PERFECT_COUNTER';
  }
  if (grade === 'PERFECT') {
    return 'PERFECT_RETURN';
  }
  return 'NORMAL';
}

/**
 * Own-half bounce is an immediate fault.
 * A second bounce on the receiver's half means the receiver failed to return.
 */
export function judgeTableBounce(
  lastHitter: Side,
  bounceSide: Side,
  bouncesSinceHit: number,
): PointOutcome | null {
  if (bouncesSinceHit <= 0) {
    return null;
  }
  if (bounceSide === lastHitter) {
    return { winner: otherSide(lastHitter), reason: 'own_half' };
  }
  if (bouncesSinceHit >= 2) {
    return { winner: lastHitter, reason: 'second_bounce' };
  }
  return null;
}

/**
 * Resolves terminal faults.
 * - net / out: fault of the last hitter -> point to the opponent.
 * - whiff: valid bounce, receiver failed to return -> point to the last hitter.
 * - floor: valid bounce -> receiver failed; otherwise the shot was out.
 */
export function judgeTerminalFault(
  fault: TerminalFault,
  lastHitter: Side,
  validBounce: boolean,
): PointOutcome {
  switch (fault) {
    case 'net':
      return { winner: otherSide(lastHitter), reason: 'net' };
    case 'out':
      return { winner: otherSide(lastHitter), reason: 'out' };
    case 'whiff':
      return { winner: lastHitter, reason: 'whiff' };
    case 'floor':
      return validBounce
        ? { winner: lastHitter, reason: 'floor' }
        : { winner: otherSide(lastHitter), reason: 'out' };
  }
}
