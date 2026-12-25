import type { GameEvent, MatchPhase } from '../game/types';

/**
 * First-rally onboarding hints (TASK-011, `B-14`).
 *
 * Pure and deterministic: consumes typed engine events, tracks the three
 * skills the player learns in the opening points (timing, preferred marker,
 * Smash), and returns at most one non-blocking coach hint during rally play.
 * Hints retire as each skill is demonstrated or after ONBOARDING_MAX_POINTS
 * total points, so they never nag for the whole match.
 */

export type CoachHintId = 'timing' | 'marker' | 'smash' | 'hp';

export interface OnboardingState {
  playerReturns: number;
  markerHits: number;
  smashes: number;
  /** TASK-027: retires the HP hint once the player lands a PERFECT heal or breaks a racket. */
  hpLearned: boolean;
}

export interface CoachHint {
  id: CoachHintId;
  label: string;
  text: string;
}

export const ONBOARDING_MAX_POINTS = 3;

export const COACH_HINTS: Record<CoachHintId, CoachHint> = {
  timing: {
    id: 'timing',
    label: 'TIMING',
    text: 'Watch the gold cross flash from the ball — press Click / Space a beat after it appears.',
  },
  marker: {
    id: 'marker',
    label: 'AIM',
    text: 'Keep the reticle on the gold diamond when you hit — the rival is up to 10% more likely to miss.',
  },
  smash: {
    id: 'smash',
    label: 'SMASH',
    text: 'Hold RMB / Shift to pull the racket back, then release a beat after the gold flash fires.',
  },
  hp: {
    id: 'hp',
    label: 'HP',
    text: 'Each racket has 100 HP. PERFECT contact heals +8, mistimes drain it — at 0 HP your racket shatters and the point is lost.',
  },
};

export function createOnboardingState(): OnboardingState {
  return { playerReturns: 0, markerHits: 0, smashes: 0, hpLearned: false };
}

/** Updates onboarding progress from one engine event (pure; returns same ref when unchanged). */
export function recordOnboardingEvent(
  state: OnboardingState,
  event: GameEvent,
): OnboardingState {
  if (event.type === 'racketHp') {
    if (event.side === 'player' && event.cause === 'perfect' && !state.hpLearned) {
      return { ...state, hpLearned: true };
    }
    return state;
  }
  if (event.type === 'racketBreak') {
    if (event.side === 'player' && !state.hpLearned) {
      return { ...state, hpLearned: true };
    }
    return state;
  }
  if (event.type !== 'hit') {
    return state;
  }
  const hit = event.hit;
  if (hit.side !== 'player' || hit.grade === 'MISS') {
    return state;
  }
  return {
    ...state,
    playerReturns: state.playerReturns + 1,
    markerHits: state.markerHits + (hit.aimPrecision > 0 ? 1 : 0),
    smashes: state.smashes + (hit.tier === 'SMASH' ? 1 : 0),
  };
}

/** Returns the current first-rally coach hint, or null when none should show. */
export function getCoachHint(
  state: OnboardingState,
  context: { phase: MatchPhase; playerScore: number; rivalScore: number },
): CoachHint | null {
  if (context.phase !== 'rally') {
    return null;
  }
  if (context.playerScore + context.rivalScore >= ONBOARDING_MAX_POINTS) {
    return null;
  }
  if (state.playerReturns === 0) {
    return COACH_HINTS.timing;
  }
  if (state.markerHits === 0) {
    return COACH_HINTS.marker;
  }
  if (state.smashes === 0) {
    return COACH_HINTS.smash;
  }
  if (!state.hpLearned) {
    return COACH_HINTS.hp;
  }
  return null;
}
