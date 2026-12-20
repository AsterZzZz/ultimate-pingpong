import { RULES } from '../game/tuning';
import type { RacketState } from '../game/types';

export const SMASH_PULLBACK = 0.48;
export const SMASH_LUNGE = 0.12;

export function getRacketSwing(racket: RacketState, elapsed: number, phaseOffset: number): number {
  const hover = Math.sin(elapsed * 2.2 + phaseOffset) * 0.04;
  switch (racket.swing) {
    case 'windup':
      return -0.42 + hover;
    case 'strike':
      return 0.32 + hover * 0.4;
    case 'followThrough':
      return 0.58 + hover * 0.3;
    default:
      return hover;
  }
}

export function getSmashChargeRatio(racket: RacketState): number {
  if (racket.swing !== 'idle' && racket.swing !== 'windup') {
    return 0;
  }
  return Math.min(Math.max(racket.smashChargeMs / RULES.smashMaxChargeMs, 0), 1);
}

/** Visual pull-back distance (world units, along the side's away-from-table axis). */
export function getSmashPullback(racket: RacketState): number {
  return getSmashChargeRatio(racket) * SMASH_PULLBACK;
}

/** Forward lunge offset at the strike moment (world units, toward the table). */
export function getSmashLunge(racket: RacketState): number {
  return racket.swing === 'strike' ? SMASH_LUNGE : 0;
}

export function getRacketScale(racket: RacketState): number {
  return 1 + (racket.swing === 'followThrough' ? 0.04 : 0);
}
