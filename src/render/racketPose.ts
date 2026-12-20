import { RULES } from '../game/tuning';
import type { RacketState } from '../game/types';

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

export function getRacketScale(racket: RacketState): number {
  const charge = Math.min(Math.max(racket.smashChargeMs / RULES.smashMaxChargeMs, 0), 1);
  const follow = racket.swing === 'followThrough' ? 0.04 : 0;
  return 1 + charge * 0.14 + follow;
}
