import { RACKET_HP_WARNING } from '../game/tuning';
import type { RacketBreakEvent, RacketHpEvent, Side } from '../game/types';

/**
 * Pure wording/planning helpers for racket HP presentation feedback
 * (`TASK-027`, `B-09` callouts + HP cue strip + SR announcements).
 * Never mutates simulation state.
 */

export type HpCueTone = 'heal' | 'drain' | 'warning' | 'reset';
export type ImpactCalloutTone = 'default' | 'danger' | 'warning';

export interface HpCuePlan {
  text: string;
  tone: HpCueTone;
  side: Side;
}

export interface HpCalloutPlan {
  text: string;
  tone: ImpactCalloutTone;
  side: Side;
}

export interface HpAnnouncementPlan {
  text: string;
  urgent: boolean;
}

export interface RacketHpFeedbackPlan {
  cue: HpCuePlan | null;
  callout: HpCalloutPlan | null;
  announcement: HpAnnouncementPlan | null;
}

export interface RacketBreakFeedbackPlan {
  callout: HpCalloutPlan;
  announcement: HpAnnouncementPlan;
}

/** How long the small +HP / −HP cue strip stays on screen (ms). */
export const HP_CUE_DURATION_MS = 1100;

const EMPTY_PLAN: RacketHpFeedbackPlan = {
  cue: null,
  callout: null,
  announcement: null,
};

function sideLabel(isOwn: boolean, opponentWording: 'rival' | 'opponent' = 'rival'): string {
  if (isOwn) {
    return 'Your racket';
  }
  return opponentWording === 'opponent' ? 'Opponent racket' : 'Rival racket';
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Builds the visual cue + SR announcement for one `racketHp` event.
 * `previousHp` is the HP before the event, used to detect crossing the low-HP
 * threshold (30 HP) for the warning cue.
 */
export function planRacketHpFeedback(
  event: RacketHpEvent,
  previousHp: number,
  ownSide: Side = 'player',
  opponentWording: 'rival' | 'opponent' = 'rival',
): RacketHpFeedbackPlan {
  const side: Side = event.side === ownSide ? 'player' : 'rival';
  const label = sideLabel(side === 'player', opponentWording);
  const hp = finiteOr(event.hp, 0);
  const delta = finiteOr(event.delta, 0);
  const previous = finiteOr(previousHp, hp - delta);
  const crossedLow =
    hp > 0 && hp <= RACKET_HP_WARNING && previous > RACKET_HP_WARNING;

  if (event.cause === 'perfect') {
    if (delta > 0) {
      return {
        cue: { text: `+${delta} HP`, tone: 'heal', side },
        callout: null,
        announcement: {
          text: `${label} healed ${delta} HP (${hp} HP).`,
          urgent: false,
        },
      };
    }
    return EMPTY_PLAN;
  }

  if (event.cause === 'break_reset' || event.cause === 'round_reset') {
    if (delta > 0) {
      return {
        cue: { text: `+${delta} HP`, tone: 'reset', side },
        callout: null,
        announcement: {
          text: `${label} restored to ${hp} HP.`,
          urgent: false,
        },
      };
    }
    return EMPTY_PLAN;
  }

  if (delta < 0) {
    const damage = -delta;
    return {
      cue: crossedLow
        ? { text: `RACKET LOW! −${damage} HP`, tone: 'warning', side }
        : { text: `−${damage} HP`, tone: 'drain', side },
      callout: null,
      announcement: crossedLow
        ? { text: `${label} is low: ${hp} HP.`, urgent: false }
        : { text: `${label} took ${damage} damage (${hp} HP).`, urgent: false },
    };
  }

  return EMPTY_PLAN;
}

/** Builds the big `RACKET BROKE!` callout + urgent SR announcement. */
export function planRacketBreakFeedback(
  event: RacketBreakEvent,
  ownSide: Side = 'player',
  opponentWording: 'rival' | 'opponent' = 'rival',
): RacketBreakFeedbackPlan {
  const side: Side = event.side === ownSide ? 'player' : 'rival';
  const label = sideLabel(side === 'player', opponentWording);
  return {
    callout: { text: 'RACKET BROKE!', tone: 'danger', side },
    announcement: {
      text:
        side === 'player'
          ? `${label} broke! ${opponentWording === 'opponent' ? 'Opponent wins' : 'Rival wins'} the point.`
          : `${label} broke! You win the point.`,
      urgent: true,
    },
  };
}
