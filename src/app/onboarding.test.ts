import { describe, expect, it } from 'vitest';
import type { GameEvent, HitEvent } from '../game/types';
import {
  COACH_HINTS,
  ONBOARDING_MAX_POINTS,
  createOnboardingState,
  getCoachHint,
  recordOnboardingEvent,
} from './onboarding';

function makeHit(overrides: Partial<HitEvent> = {}): GameEvent {
  const hit: HitEvent = {
    tick: 120,
    side: 'player',
    shot: 'RETURN',
    grade: 'GOOD',
    tier: 'NORMAL',
    power: 0.45,
    contact: { x: 0, y: 0.2, z: 1.95 },
    aimTarget: { x: 0, y: 0, z: -0.8 },
    incomingSmash: false,
    aimPrecision: 0,
    ...overrides,
  };
  return { type: 'hit', hit };
}

describe('first-rally onboarding', () => {
  it('starts empty', () => {
    expect(createOnboardingState()).toEqual({
      playerReturns: 0,
      markerHits: 0,
      smashes: 0,
    });
  });

  it('records only valid player hits and ignores rival or mistimed hits', () => {
    const initial = createOnboardingState();
    expect(recordOnboardingEvent(initial, { type: 'serve', server: 'player', tick: 1 })).toBe(
      initial,
    );
    expect(recordOnboardingEvent(initial, makeHit({ side: 'rival' }))).toBe(initial);
    expect(recordOnboardingEvent(initial, makeHit({ grade: 'MISS' }))).toBe(initial);

    const first = recordOnboardingEvent(initial, makeHit());
    expect(first).toEqual({ playerReturns: 1, markerHits: 0, smashes: 0 });

    const marker = recordOnboardingEvent(
      first,
      makeHit({ aimPrecision: 0.8, tier: 'SMASH' }),
    );
    expect(marker).toEqual({ playerReturns: 2, markerHits: 1, smashes: 1 });
    expect(first).toEqual({ playerReturns: 1, markerHits: 0, smashes: 0 });
  });

  it('walks timing -> marker -> smash and then retires', () => {
    const context = { phase: 'rally' as const, playerScore: 0, rivalScore: 0 };
    const initial = createOnboardingState();
    expect(getCoachHint(initial, context)).toEqual(COACH_HINTS.timing);

    const returned = { playerReturns: 1, markerHits: 0, smashes: 0 };
    expect(getCoachHint(returned, context)).toEqual(COACH_HINTS.marker);

    const marked = { playerReturns: 1, markerHits: 1, smashes: 0 };
    expect(getCoachHint(marked, context)).toEqual(COACH_HINTS.smash);

    const complete = { playerReturns: 2, markerHits: 1, smashes: 1 };
    expect(getCoachHint(complete, context)).toBeNull();
  });

  it('shows hints only during rally play and stops after the opening points', () => {
    const initial = createOnboardingState();
    expect(getCoachHint(initial, { phase: 'ready', playerScore: 0, rivalScore: 0 })).toBeNull();
    expect(getCoachHint(initial, { phase: 'point', playerScore: 0, rivalScore: 0 })).toBeNull();
    expect(getCoachHint(initial, { phase: 'matchEnd', playerScore: 0, rivalScore: 0 })).toBeNull();

    expect(
      getCoachHint(initial, {
        phase: 'rally',
        playerScore: 0,
        rivalScore: ONBOARDING_MAX_POINTS - 1,
      }),
    ).toEqual(COACH_HINTS.timing);
    expect(
      getCoachHint(initial, {
        phase: 'rally',
        playerScore: ONBOARDING_MAX_POINTS,
        rivalScore: 0,
      }),
    ).toBeNull();
  });
});
