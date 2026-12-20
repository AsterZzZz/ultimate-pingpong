import { describe, expect, it } from 'vitest';
import {
  getMatchWinner,
  getReceiver,
  getTableSide,
  judgeTableBounce,
  judgeTerminalFault,
  otherSide,
  resolveImpactTier,
  serverForPoint,
} from './rules';

describe('side helpers', () => {
  it('maps sides and table halves', () => {
    expect(otherSide('player')).toBe('rival');
    expect(otherSide('rival')).toBe('player');
    expect(getReceiver('player')).toBe('rival');
    expect(getTableSide(0.5)).toBe('player');
    expect(getTableSide(-0.5)).toBe('rival');
  });
});

describe('serverForPoint', () => {
  it('alternates service every two points starting with the initial server', () => {
    const servers = Array.from({ length: 9 }, (_, totalPoints) => serverForPoint(totalPoints));
    expect(servers).toEqual([
      'player',
      'player',
      'rival',
      'rival',
      'player',
      'player',
      'rival',
      'rival',
      'player',
    ]);
  });

  it('flips the order when the rival serves first', () => {
    expect(serverForPoint(0, 'rival')).toBe('rival');
    expect(serverForPoint(1, 'rival')).toBe('rival');
    expect(serverForPoint(2, 'rival')).toBe('player');
    expect(serverForPoint(3, 'rival')).toBe('player');
  });
});

describe('getMatchWinner', () => {
  it('requires a player to reach the points target', () => {
    expect(getMatchWinner({ player: 6, rival: 5 }, 7)).toBeNull();
    expect(getMatchWinner({ player: 7, rival: 0 }, 7)).toBe('player');
    expect(getMatchWinner({ player: 4, rival: 7 }, 7)).toBe('rival');
  });
});

describe('judgeTableBounce', () => {
  it('allows the first bounce on the receiver half', () => {
    expect(judgeTableBounce('player', 'rival', 1)).toBeNull();
  });

  it('penalizes a bounce on the hitter own half', () => {
    expect(judgeTableBounce('player', 'player', 1)).toEqual({
      winner: 'rival',
      reason: 'own_half',
    });
  });

  it('awards the point to the hitter after a second bounce on the receiver half', () => {
    expect(judgeTableBounce('player', 'rival', 2)).toEqual({
      winner: 'player',
      reason: 'second_bounce',
    });
    expect(judgeTableBounce('rival', 'player', 2)).toEqual({
      winner: 'rival',
      reason: 'second_bounce',
    });
  });
});

describe('resolveImpactTier', () => {
  it('maps player perfect timings and smashes to their tiers', () => {
    expect(resolveImpactTier('player', 'RETURN', 'PERFECT', false)).toBe('PERFECT_RETURN');
    expect(resolveImpactTier('player', 'RETURN', 'PERFECT', true)).toBe('PERFECT_COUNTER');
    expect(resolveImpactTier('player', 'RETURN', 'GOOD', true)).toBe('NORMAL');
    expect(resolveImpactTier('player', 'SMASH', 'GOOD', false)).toBe('SMASH');
    expect(resolveImpactTier('player', 'SMASH', 'PERFECT', true)).toBe('SMASH');
  });

  it('maps rival smashes to the telegraph tier', () => {
    expect(resolveImpactTier('rival', 'SMASH', 'GOOD', false)).toBe('RIVAL_SMASH');
    expect(resolveImpactTier('rival', 'SMASH', 'PERFECT', true)).toBe('RIVAL_SMASH');
    expect(resolveImpactTier('rival', 'RETURN', 'PERFECT', true)).toBe('NORMAL');
  });

  it('never qualifies weak or missed timings', () => {
    expect(resolveImpactTier('player', 'SMASH', 'EARLY', true)).toBe('NORMAL');
    expect(resolveImpactTier('player', 'SMASH', 'LATE', true)).toBe('NORMAL');
    expect(resolveImpactTier('player', 'RETURN', 'PERFECT', true)).not.toBe('NORMAL');
    expect(resolveImpactTier('player', 'RETURN', 'MISS', true)).toBe('NORMAL');
    expect(resolveImpactTier('rival', 'SMASH', 'MISS', false)).toBe('NORMAL');
  });
});

describe('judgeTerminalFault', () => {
  it('awards net and out faults to the opponent of the last hitter', () => {
    expect(judgeTerminalFault('net', 'player', false)).toEqual({ winner: 'rival', reason: 'net' });
    expect(judgeTerminalFault('out', 'rival', false)).toEqual({ winner: 'player', reason: 'out' });
  });

  it('awards a valid-bounce whiff to the last hitter', () => {
    expect(judgeTerminalFault('whiff', 'player', true)).toEqual({
      winner: 'player',
      reason: 'whiff',
    });
  });

  it('distinguishes a missed return floor from a shot that never landed', () => {
    expect(judgeTerminalFault('floor', 'player', true)).toEqual({
      winner: 'player',
      reason: 'floor',
    });
    expect(judgeTerminalFault('floor', 'player', false)).toEqual({
      winner: 'rival',
      reason: 'out',
    });
  });
});
