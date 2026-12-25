import { describe, expect, it } from 'vitest';
import {
  HP_CUE_DURATION_MS,
  planRacketBreakFeedback,
  planRacketHpFeedback,
} from './hpFeedback';
import type { RacketBreakEvent, RacketHpEvent } from '../game/types';

function hpEvent(overrides: Partial<RacketHpEvent> = {}): RacketHpEvent {
  return {
    type: 'racketHp',
    side: 'player',
    hp: 92,
    delta: -8,
    cause: 'early_late',
    tick: 120,
    ...overrides,
  };
}

describe('racket HP feedback plans (TASK-027)', () => {
  it('plans heal cues and polite announcements for PERFECT heals', () => {
    const plan = planRacketHpFeedback(
      hpEvent({ side: 'player', hp: 98, delta: 8, cause: 'perfect' }),
      90,
    );
    expect(plan.cue).toEqual({ text: '+8 HP', tone: 'heal', side: 'player' });
    expect(plan.callout).toBeNull();
    expect(plan.announcement).toEqual({
      text: 'Your racket healed 8 HP (98 HP).',
      urgent: false,
    });

    const rival = planRacketHpFeedback(
      hpEvent({ side: 'rival', hp: 100, delta: 4, cause: 'perfect' }),
      96,
    );
    expect(rival.cue).toEqual({ text: '+4 HP', tone: 'heal', side: 'rival' });
    expect(rival.announcement?.text).toBe('Rival racket healed 4 HP (100 HP).');
  });

  it('skips cues and announcements for a clamped PERFECT at full HP', () => {
    const plan = planRacketHpFeedback(
      hpEvent({ side: 'player', hp: 100, delta: 0, cause: 'perfect' }),
      100,
    );
    expect(plan).toEqual({ cue: null, callout: null, announcement: null });
  });

  it('plans drain cues and announcements for damage causes', () => {
    const early = planRacketHpFeedback(
      hpEvent({ hp: 84, delta: -8, cause: 'early_late' }),
      92,
    );
    expect(early.cue).toEqual({ text: '−8 HP', tone: 'drain', side: 'player' });
    expect(early.callout).toBeNull();
    expect(early.announcement).toEqual({
      text: 'Your racket took 8 damage (84 HP).',
      urgent: false,
    });

    const smashCost = planRacketHpFeedback(
      hpEvent({ side: 'rival', hp: 94, delta: -6, cause: 'smash_cost' }),
      100,
    );
    expect(smashCost.cue).toEqual({ text: '−6 HP', tone: 'drain', side: 'rival' });
    expect(smashCost.announcement?.text).toBe('Rival racket took 6 damage (94 HP).');

    const missed = planRacketHpFeedback(
      hpEvent({ hp: 76, delta: -12, cause: 'missed_return' }),
      88,
    );
    expect(missed.cue?.text).toBe('−12 HP');
  });

  it('raises a low-HP warning cue when crossing 30 HP (not on later damage)', () => {
    const crossing = planRacketHpFeedback(
      hpEvent({ hp: 28, delta: -12, cause: 'missed_return' }),
      40,
    );
    expect(crossing.cue).toEqual({
      text: 'RACKET LOW! −12 HP',
      tone: 'warning',
      side: 'player',
    });
    expect(crossing.announcement).toEqual({
      text: 'Your racket is low: 28 HP.',
      urgent: false,
    });

    const alreadyLow = planRacketHpFeedback(
      hpEvent({ hp: 16, delta: -12, cause: 'missed_return' }),
      28,
    );
    expect(alreadyLow.cue).toEqual({ text: '−12 HP', tone: 'drain', side: 'player' });
    expect(alreadyLow.announcement?.text).toBe('Your racket took 12 damage (16 HP).');

    // Healing above the threshold then dropping again warns once more.
    const healed = planRacketHpFeedback(
      hpEvent({ hp: 36, delta: 8, cause: 'perfect' }),
      28,
    );
    expect(healed.cue?.tone).toBe('heal');
    const again = planRacketHpFeedback(
      hpEvent({ hp: 24, delta: -12, cause: 'missed_return' }),
      36,
    );
    expect(again.cue?.tone).toBe('warning');
  });

  it('never warns when a hit takes HP straight to 0 (the break callout takes over)', () => {
    const plan = planRacketHpFeedback(
      hpEvent({ hp: 0, delta: -5, cause: 'shank' }),
      5,
    );
    expect(plan.cue).toEqual({ text: '−5 HP', tone: 'drain', side: 'player' });
    expect(plan.announcement?.text).toBe('Your racket took 5 damage (0 HP).');
  });

  it('plans reset/refill cues only when HP actually rises', () => {
    const reset = planRacketHpFeedback(
      hpEvent({ side: 'rival', hp: 100, delta: 100, cause: 'break_reset' }),
      0,
    );
    expect(reset.cue).toEqual({ text: '+100 HP', tone: 'reset', side: 'rival' });
    expect(reset.announcement?.text).toBe('Rival racket restored to 100 HP.');

    const noop = planRacketHpFeedback(
      hpEvent({ hp: 100, delta: 0, cause: 'round_reset' }),
      100,
    );
    expect(noop).toEqual({ cue: null, callout: null, announcement: null });
  });

  it('uses local-perspective and online "opponent" wording when requested (TASK-029)', () => {
    const ownRivalHeal = planRacketHpFeedback(
      hpEvent({ side: 'rival', hp: 80, delta: 8, cause: 'perfect' }),
      72,
      'rival',
      'opponent',
    );
    expect(ownRivalHeal.cue).toEqual({ text: '+8 HP', tone: 'heal', side: 'player' });
    expect(ownRivalHeal.announcement?.text).toBe('Your racket healed 8 HP (80 HP).');

    const opponentDamage = planRacketHpFeedback(
      hpEvent({ side: 'player', hp: 88, delta: -12, cause: 'missed_return' }),
      100,
      'rival',
      'opponent',
    );
    expect(opponentDamage.cue).toEqual({ text: '−12 HP', tone: 'drain', side: 'rival' });
    expect(opponentDamage.announcement?.text).toBe(
      'Opponent racket took 12 damage (88 HP).',
    );

    const ownBreak = planRacketBreakFeedback(
      { type: 'racketBreak', side: 'rival', tick: 1, cause: 'shank' },
      'rival',
      'opponent',
    );
    expect(ownBreak.callout.side).toBe('player');
    expect(ownBreak.announcement.text).toBe(
      'Your racket broke! Opponent wins the point.',
    );
    const opponentBreak = planRacketBreakFeedback(
      { type: 'racketBreak', side: 'player', tick: 2, cause: 'good' },
      'rival',
      'opponent',
    );
    expect(opponentBreak.announcement.text).toBe(
      'Opponent racket broke! You win the point.',
    );
  });

  it('plans the RACKET BROKE! callout and urgent SR announcement', () => {
    const playerBreak: RacketBreakEvent = {
      type: 'racketBreak',
      side: 'player',
      tick: 120,
      cause: 'shank',
    };
    expect(planRacketBreakFeedback(playerBreak)).toEqual({
      callout: { text: 'RACKET BROKE!', tone: 'danger', side: 'player' },
      announcement: {
        text: 'Your racket broke! Rival wins the point.',
        urgent: true,
      },
    });

    const rivalBreak: RacketBreakEvent = {
      type: 'racketBreak',
      side: 'rival',
      tick: 121,
      cause: 'good',
    };
    expect(planRacketBreakFeedback(rivalBreak)).toEqual({
      callout: { text: 'RACKET BROKE!', tone: 'danger', side: 'rival' },
      announcement: {
        text: 'Rival racket broke! You win the point.',
        urgent: true,
      },
    });
    expect(HP_CUE_DURATION_MS).toBeGreaterThanOrEqual(900);
  });
});
