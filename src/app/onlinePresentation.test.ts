import { describe, expect, it } from 'vitest';
import type { HitEvent } from '../game/types';
import {
  mapEventForAudio,
  mapHitForPresentation,
  mapSideToLocal,
} from './onlinePresentation';

function hit(overrides: Partial<HitEvent> = {}): HitEvent {
  return {
    tick: 100,
    side: 'player',
    shot: 'RETURN',
    grade: 'GOOD',
    tier: 'NORMAL',
    power: 0.45,
    contact: { x: 0, y: 0.5, z: 1.9 },
    aimTarget: { x: 0, y: 0, z: -0.8 },
    incomingSmash: false,
    aimPrecision: 0,
    ...overrides,
  };
}

describe('online presentation-side mapping (TASK-029)', () => {
  it('maps server sides to local perspective', () => {
    expect(mapSideToLocal('player', 'player')).toBe('player');
    expect(mapSideToLocal('rival', 'player')).toBe('rival');
    expect(mapSideToLocal('rival', 'rival')).toBe('player');
    expect(mapSideToLocal('player', 'rival')).toBe('rival');
  });

  it('gives the rival-side human the full perfect/smash cinematic tiers', () => {
    const ownPerfectReturn = mapHitForPresentation(
      hit({ side: 'rival', grade: 'PERFECT', tier: 'NORMAL' }),
      'rival',
    );
    expect(ownPerfectReturn).toMatchObject({
      side: 'player',
      tier: 'PERFECT_RETURN',
    });

    const ownPerfectCounter = mapHitForPresentation(
      hit({ side: 'rival', grade: 'PERFECT', incomingSmash: true, tier: 'NORMAL' }),
      'rival',
    );
    expect(ownPerfectCounter).toMatchObject({
      side: 'player',
      tier: 'PERFECT_COUNTER',
    });

    const ownSmash = mapHitForPresentation(
      hit({ side: 'rival', shot: 'SMASH', grade: 'GOOD', tier: 'RIVAL_SMASH' }),
      'rival',
    );
    expect(ownSmash).toMatchObject({ side: 'player', tier: 'SMASH' });

    const opponentSmash = mapHitForPresentation(
      hit({ side: 'player', shot: 'SMASH', grade: 'GOOD', tier: 'SMASH' }),
      'rival',
    );
    expect(opponentSmash).toMatchObject({ side: 'rival', tier: 'RIVAL_SMASH' });

    const playerOwnSmash = mapHitForPresentation(
      hit({ side: 'player', shot: 'SMASH', grade: 'GOOD', tier: 'SMASH' }),
      'player',
    );
    expect(playerOwnSmash).toMatchObject({ side: 'player', tier: 'SMASH' });
  });

  it('maps side-bearing audio events for local win/serve feedback', () => {
    expect(
      mapEventForAudio({ type: 'serve', server: 'rival', tick: 1 }, 'rival'),
    ).toEqual({ type: 'serve', server: 'player', tick: 1 });
    expect(
      mapEventForAudio(
        {
          type: 'point',
          winner: 'player',
          reason: 'out',
          score: { player: 1, rival: 0 },
          tick: 2,
        },
        'rival',
      ),
    ).toMatchObject({ type: 'point', winner: 'rival' });
    expect(
      mapEventForAudio(
        {
          type: 'matchEnd',
          winner: 'player',
          score: { player: 7, rival: 2 },
          tick: 3,
        },
        'rival',
      ),
    ).toMatchObject({ type: 'matchEnd', winner: 'rival' });
    const bounce = {
      type: 'bounce' as const,
      surface: 'table' as const,
      side: 'rival' as const,
      pos: { x: 0, y: 0, z: 0 },
      tick: 4,
    };
    expect(mapEventForAudio(bounce, 'rival')).toBe(bounce);
  });
});
