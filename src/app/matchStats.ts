import type { HitEvent } from '../game/types';

export interface MatchStats {
  perfectCounters: number;
  smashes: number;
}

export function createMatchStats(): MatchStats {
  return { perfectCounters: 0, smashes: 0 };
}

/** Accumulates player-only result stats for the B-13 match result screen. */
export function recordPlayerHit(stats: MatchStats, hit: HitEvent): void {
  if (hit.side !== 'player') {
    return;
  }
  if (hit.tier === 'PERFECT_COUNTER') {
    stats.perfectCounters += 1;
  } else if (hit.tier === 'SMASH') {
    stats.smashes += 1;
  }
}
