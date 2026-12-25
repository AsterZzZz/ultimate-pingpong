import { describe, expect, it } from 'vitest';
import { MatchSession } from './matchSession';
import { nextRandom } from './rng';
import type { GameEvent, Side } from './types';

/**
 * Act 2 balance regression sweep (`TASK-031`).
 *
 * Drives deterministic scripted human timing profiles (pro / balanced / rookie)
 * against the adaptive rival AI and checks the racket-HP economy across full
 * first-to-7 matches: every match completes, HP stays in bounds, both sides can
 * break, and breaks stay a meaningful-but-not-constant share of points. Tuning
 * changes (`RACKET_HP`) should be reviewed against these numbers deliberately.
 */

interface BalanceProfile {
  name: string;
  sigmaMs: number;
  missChance: number;
  smashChance: number;
  aimSigma: number;
}

const PROFILES: BalanceProfile[] = [
  { name: 'pro', sigmaMs: 15, missChance: 0, smashChance: 0.35, aimSigma: 0.03 },
  { name: 'balanced', sigmaMs: 70, missChance: 0.08, smashChance: 0.18, aimSigma: 0.1 },
  { name: 'rookie', sigmaMs: 120, missChance: 0.2, smashChance: 0.1, aimSigma: 0.16 },
];
const SEEDS = [1, 2, 3, 4, 5];

interface BalanceStats {
  points: number;
  breaks: number;
  playerBreaks: number;
  rivalBreaks: number;
  breakPoints: number;
  perfect: number;
  good: number;
  earlyLate: number;
  shank: number;
  missedReturn: number;
  positiveHpEvents: number;
  negativeHpEvents: number;
  invalidHpEvents: number;
  rallies: number;
}

function emptyStats(): BalanceStats {
  return {
    points: 0,
    breaks: 0,
    playerBreaks: 0,
    rivalBreaks: 0,
    breakPoints: 0,
    perfect: 0,
    good: 0,
    earlyLate: 0,
    shank: 0,
    missedReturn: 0,
    positiveHpEvents: 0,
    negativeHpEvents: 0,
    invalidHpEvents: 0,
    rallies: 0,
  };
}

function gaussian(seed: number): { value: number; state: number } {
  let s = seed;
  let result: number | null = null;
  while (result === null) {
    const a = nextRandom(s);
    s = a.state;
    const u = a.value * 2 - 1;
    const b = nextRandom(s);
    s = b.state;
    const v = b.value * 2 - 1;
    const w = u * u + v * v;
    if (w > 0 && w < 1) {
      result = u * Math.sqrt((-2 * Math.log(w)) / w);
    }
  }
  return { value: result, state: s };
}

function collectEvent(event: GameEvent, stats: BalanceStats): void {
  if (event.type === 'hit') {
    if (event.hit.side === 'player') {
      if (event.hit.grade === 'PERFECT') stats.perfect += 1;
      else if (event.hit.grade === 'GOOD') stats.good += 1;
      else if (event.hit.grade === 'EARLY' || event.hit.grade === 'LATE') stats.earlyLate += 1;
      else stats.shank += 1;
    }
    stats.rallies += 1;
    return;
  }
  if (event.type === 'racketHp') {
    if (!Number.isFinite(event.hp) || event.hp < 0 || event.hp > 100) {
      stats.invalidHpEvents += 1;
    }
    if (event.delta > 0) stats.positiveHpEvents += 1;
    if (event.delta < 0) stats.negativeHpEvents += 1;
    if (event.cause === 'missed_return') stats.missedReturn += 1;
    if (event.cause === 'shank') stats.shank += 1;
    return;
  }
  if (event.type === 'racketBreak') {
    stats.breaks += 1;
    if (event.side === 'player') stats.playerBreaks += 1;
    else stats.rivalBreaks += 1;
    return;
  }
  if (event.type === 'point') {
    stats.points += 1;
    if (event.reason === 'racket_break') stats.breakPoints += 1;
  }
}

function simulateMatch(profile: BalanceProfile, seed: number): BalanceStats {
  const session = new MatchSession({
    seed,
    pointsToWin: 7,
    readyTicks: 12,
    pointPauseTicks: 12,
  });
  let rngState = (seed * 2654435761) >>> 0;
  const stats = emptyStats();
  let scheduledIncoming = false;
  let scheduledRally = -1;

  for (let frame = 0; frame < 120 * 60 * 12; frame += 1) {
    const state = session.engine.state;
    if (state.phase === 'matchEnd') {
      break;
    }
    const nextTick = session.nextTick;
    const player = session.player;

    if (player.awaitingContact && !player.swingTaken && player.idealSwingTick !== null) {
      if (!scheduledIncoming || scheduledRally !== state.rallyCount) {
        scheduledIncoming = true;
        scheduledRally = state.rallyCount;
        const aimNoise = gaussian(rngState);
        rngState = aimNoise.state;
        session.queuePlayerCommand({
          type: 'aim',
          target: {
            x: player.preferredMarker.x + aimNoise.value * profile.aimSigma,
            z: player.preferredMarker.z + aimNoise.value * 0.25 * profile.aimSigma,
          },
        });
        const timeNoise = gaussian(rngState);
        rngState = timeNoise.state;
        const jitterTicks = Math.round((timeNoise.value * profile.sigmaMs) / (1000 / 120));
        const idealTick = player.idealSwingTick;
        const pressTick = Math.max(nextTick, idealTick + jitterTicks);
        const missRoll = nextRandom(rngState);
        rngState = missRoll.state;
        if (missRoll.value >= profile.missChance) {
          const smashRoll = nextRandom(rngState);
          rngState = smashRoll.state;
          const canSmash =
            smashRoll.value < profile.smashChance &&
            idealTick - nextTick > 8 &&
            pressTick > idealTick - 8;
          if (canSmash) {
            const downTick = Math.max(nextTick, idealTick - 40);
            session.queuePlayerCommand({ type: 'smashDown', atTick: downTick });
            session.queuePlayerCommand({
              type: 'smashUp',
              atTick: Math.max(downTick + 1, pressTick),
            });
          } else {
            session.queuePlayerCommand({ type: 'swingDown', atTick: pressTick });
          }
        }
      }
    } else if (!player.awaitingContact) {
      scheduledIncoming = false;
      scheduledRally = -1;
    }

    const result = session.advance(1000 / 120);
    for (let index = 0; index < result.events.length; index += 1) {
      collectEvent(result.events[index], stats);
    }
  }
  return stats;
}

describe('Act 2 racket HP balance sweep (TASK-031)', () => {
  it('keeps the HP economy bounded, active, and deterministic across timing profiles', () => {
    const aggregate = emptyStats();
    let matches = 0;
    const sidesBroken = new Set<Side>();

    for (const profile of PROFILES) {
      for (const seed of SEEDS) {
        matches += 1;
        const stats = simulateMatch(profile, seed);
        expect(stats.points).toBeGreaterThanOrEqual(7);
        expect(stats.invalidHpEvents).toBe(0);
        aggregate.points += stats.points;
        aggregate.breaks += stats.breaks;
        aggregate.playerBreaks += stats.playerBreaks;
        aggregate.rivalBreaks += stats.rivalBreaks;
        aggregate.breakPoints += stats.breakPoints;
        aggregate.perfect += stats.perfect;
        aggregate.good += stats.good;
        aggregate.earlyLate += stats.earlyLate;
        aggregate.shank += stats.shank;
        aggregate.missedReturn += stats.missedReturn;
        aggregate.positiveHpEvents += stats.positiveHpEvents;
        aggregate.negativeHpEvents += stats.negativeHpEvents;
        aggregate.rallies += stats.rallies;
        if (stats.playerBreaks > 0) sidesBroken.add('player');
        if (stats.rivalBreaks > 0) sidesBroken.add('rival');
      }
    }

    expect(matches).toBe(PROFILES.length * SEEDS.length);
    // Breaks are impactful (around one per match) but never dominate scoring.
    const breaksPerMatch = aggregate.breaks / matches;
    expect(breaksPerMatch).toBeGreaterThan(0.5);
    expect(breaksPerMatch).toBeLessThan(2.5);
    const breakPointShare = aggregate.breakPoints / aggregate.points;
    expect(breakPointShare).toBeGreaterThan(0.05);
    expect(breakPointShare).toBeLessThan(0.35);
    // Both rackets can shatter, and heals + drains both happen regularly.
    expect(sidesBroken.size).toBe(2);
    expect(aggregate.positiveHpEvents).toBeGreaterThan(0);
    expect(aggregate.negativeHpEvents).toBeGreaterThan(0);
    expect(aggregate.perfect).toBeGreaterThan(0);
    expect(aggregate.good).toBeGreaterThan(0);
    expect(aggregate.earlyLate).toBeGreaterThan(0);
    expect(aggregate.shank).toBeGreaterThan(0);
    expect(aggregate.missedReturn).toBeGreaterThan(0);
    // Deterministic replay of the same profile + seed.
    expect(simulateMatch(PROFILES[1], SEEDS[0])).toEqual(
      simulateMatch(PROFILES[1], SEEDS[0]),
    );
  });
});
