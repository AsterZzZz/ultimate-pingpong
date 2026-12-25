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
      hpLearned: false,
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
    expect(first).toEqual({
      playerReturns: 1,
      markerHits: 0,
      smashes: 0,
      hpLearned: false,
    });

    const marker = recordOnboardingEvent(
      first,
      makeHit({ aimPrecision: 0.8, tier: 'SMASH' }),
    );
    expect(marker).toEqual({
      playerReturns: 2,
      markerHits: 1,
      smashes: 1,
      hpLearned: false,
    });
    expect(first).toEqual({
      playerReturns: 1,
      markerHits: 0,
      smashes: 0,
      hpLearned: false,
    });
  });

  it('retires the HP hint on a player PERFECT heal or racket break (TASK-027)', () => {
    const initial = createOnboardingState();
    const rivalHeal: GameEvent = {
      type: 'racketHp',
      side: 'rival',
      hp: 100,
      delta: 8,
      cause: 'perfect',
      tick: 10,
    };
    expect(recordOnboardingEvent(initial, rivalHeal)).toBe(initial);

    const playerDamage: GameEvent = {
      type: 'racketHp',
      side: 'player',
      hp: 92,
      delta: -8,
      cause: 'early_late',
      tick: 11,
    };
    expect(recordOnboardingEvent(initial, playerDamage)).toBe(initial);

    const perfectHeal: GameEvent = {
      type: 'racketHp',
      side: 'player',
      hp: 100,
      delta: 8,
      cause: 'perfect',
      tick: 12,
    };
    expect(recordOnboardingEvent(initial, perfectHeal).hpLearned).toBe(true);

    const broke: GameEvent = {
      type: 'racketBreak',
      side: 'player',
      tick: 13,
      cause: 'shank',
    };
    expect(recordOnboardingEvent(initial, broke).hpLearned).toBe(true);
    const rivalBroke: GameEvent = {
      type: 'racketBreak',
      side: 'rival',
      tick: 14,
      cause: 'good',
    };
    expect(recordOnboardingEvent(initial, rivalBroke)).toBe(initial);
  });

  it('walks timing -> marker -> smash -> hp and then retires', () => {
    const context = { phase: 'rally' as const, playerScore: 0, rivalScore: 0 };
    const initial = createOnboardingState();
    expect(getCoachHint(initial, context)).toEqual(COACH_HINTS.timing);

    const returned = {
      playerReturns: 1,
      markerHits: 0,
      smashes: 0,
      hpLearned: false,
    };
    expect(getCoachHint(returned, context)).toEqual(COACH_HINTS.marker);

    const marked = {
      playerReturns: 1,
      markerHits: 1,
      smashes: 0,
      hpLearned: false,
    };
    expect(getCoachHint(marked, context)).toEqual(COACH_HINTS.smash);

    const smashed = {
      playerReturns: 2,
      markerHits: 1,
      smashes: 1,
      hpLearned: false,
    };
    expect(getCoachHint(smashed, context)).toEqual(COACH_HINTS.hp);
    expect(COACH_HINTS.hp.text).toContain('100 HP');
    expect(COACH_HINTS.hp.text).toContain('0 HP');

    const complete = {
      playerReturns: 2,
      markerHits: 1,
      smashes: 1,
      hpLearned: true,
    };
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
