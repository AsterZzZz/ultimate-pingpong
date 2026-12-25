import { describe, expect, it } from 'vitest';
import {
  RACKET_BAR,
  approachRacketBarFill,
  createRacketBarFollowState,
  createRacketBarSloshState,
  decayRacketBarTimer,
  getLowHpCrackIntensity,
  getRacketBarBubbleCount,
  getRacketBarDetail,
  getRacketBarFill,
  getRacketBarPhase,
  getRacketHealthBarOffsetZ,
  isRacketBarVisible,
  kickRacketBarSlosh,
  snapRacketBarFollow,
  updateRacketBarFollow,
  updateRacketBarSlosh,
} from './racketHealthBarStyle';

describe('Racket HP bar pure helpers (TASK-026, B-17)', () => {
  it('maps HP to fill and low-HP crack intensity', () => {
    expect(getRacketBarFill(100)).toBe(1);
    expect(getRacketBarFill(50)).toBe(0.5);
    expect(getRacketBarFill(0)).toBe(0);
    expect(getRacketBarFill(-20)).toBe(0);
    expect(getRacketBarFill(250)).toBe(1);
    expect(getRacketBarFill(Number.NaN)).toBe(0);

    expect(getLowHpCrackIntensity(100)).toBe(0);
    expect(getLowHpCrackIntensity(31)).toBe(0);
    expect(getLowHpCrackIntensity(30)).toBeCloseTo(RACKET_BAR.lowHpCrackMin, 8);
    expect(getLowHpCrackIntensity(15)).toBeGreaterThan(getLowHpCrackIntensity(30));
    expect(getLowHpCrackIntensity(0)).toBe(1);
    expect(getLowHpCrackIntensity(-5)).toBe(1);
  });

  it('offsets the vials outward from the ball path on each side', () => {
    expect(getRacketHealthBarOffsetZ('player')).toBe(RACKET_BAR.offsetZ);
    expect(getRacketHealthBarOffsetZ('rival')).toBe(-RACKET_BAR.offsetZ);
    expect(getRacketHealthBarOffsetZ('player')).toBeGreaterThan(0);
    expect(getRacketHealthBarOffsetZ('rival')).toBeLessThan(0);
  });

  it('is visible only during an active match (not menu, result, or debug fly)', () => {
    expect(isRacketBarVisible('match', 'ready', false)).toBe(true);
    expect(isRacketBarVisible('match', 'rally', false)).toBe(true);
    expect(isRacketBarVisible('match', 'point', false)).toBe(true);
    expect(isRacketBarVisible('match', 'matchEnd', false)).toBe(false);
    expect(isRacketBarVisible('menu', 'ready', false)).toBe(false);
    expect(isRacketBarVisible('match', 'rally', true)).toBe(false);
  });

  it('tiers bubbles and shader detail by quality preset', () => {
    expect(getRacketBarDetail('auto')).toBe(1);
    expect(getRacketBarDetail('high')).toBe(1);
    expect(getRacketBarDetail('low')).toBe(0);
    expect(getRacketBarBubbleCount(getRacketBarDetail('low'))).toBe(
      RACKET_BAR.lowQualityBubbles,
    );
    expect(getRacketBarBubbleCount(getRacketBarDetail('auto'))).toBe(
      RACKET_BAR.highQualityBubbles,
    );
    expect(getRacketBarBubbleCount(getRacketBarDetail('low'))).toBeLessThan(
      getRacketBarBubbleCount(getRacketBarDetail('high')),
    );
  });

  it('snaps and smoothly follows its target with a stable spring', () => {
    const state = createRacketBarFollowState();
    updateRacketBarFollow(state, 1, 2, 3, 1 / 60);
    expect(state).toMatchObject({ x: 1, y: 2, z: 3, vx: 0, vy: 0, vz: 0, initialized: true });

    snapRacketBarFollow(state, 0, 0, 0);
    const startX = state.x;
    updateRacketBarFollow(state, 2, 0, 0, 1 / 60);
    expect(state.x).toBeGreaterThan(startX);
    expect(state.x).toBeLessThan(2);
    expect(state.vx).toBeGreaterThan(0);

    // Large/hitch deltas are clamped and sub-stepped, never exploding.
    for (let frame = 0; frame < 120; frame += 1) {
      updateRacketBarFollow(state, 2, 0, 0, 0.5);
      expect(Number.isFinite(state.x)).toBe(true);
    }
    expect(state.x).toBeGreaterThan(1.8);
    expect(state.x).toBeLessThanOrEqual(2.05);
    expect(Math.abs(state.vx)).toBeLessThan(1);
    // Zero-dt and non-finite inputs remain safe.
    snapRacketBarFollow(state, 1, 1, 1);
    updateRacketBarFollow(state, Number.NaN, Number.NaN, Number.NaN, 1 / 60);
    expect(state).toMatchObject({ x: 1, y: 1, z: 1 });
  });

  it('sloshes toward lateral racket velocity and dampens impulses', () => {
    const state = createRacketBarSloshState();
    updateRacketBarSlosh(state, 1 / 60, 0, false);
    for (let frame = 0; frame < 30; frame += 1) {
      updateRacketBarSlosh(state, 1 / 60, 6, false);
    }
    expect(state.tilt).toBeGreaterThan(0.05);
    expect(state.tilt).toBeLessThanOrEqual(RACKET_BAR.maxTilt);
    expect(Math.abs(state.wave)).toBeLessThanOrEqual(RACKET_BAR.maxWave);

    kickRacketBarSlosh(state, 1);
    expect(state.impulse).toBeGreaterThan(0);
    expect(Math.abs(state.waveVelocity)).toBeGreaterThan(0);
    let previousImpulse = state.impulse;
    for (let frame = 0; frame < 120; frame += 1) {
      updateRacketBarSlosh(state, 1 / 60, 0, false);
      expect(state.impulse).toBeLessThanOrEqual(previousImpulse);
      previousImpulse = state.impulse;
    }
    expect(Math.abs(state.impulse)).toBeLessThan(0.01);

    kickRacketBarSlosh(state, 5);
    expect(state.impulse).toBeLessThanOrEqual(RACKET_BAR.maxImpulse);
    kickRacketBarSlosh(state, -5);
    expect(state.impulse).toBeGreaterThanOrEqual(-RACKET_BAR.maxImpulse);
  });

  it('damps slosh to a calm surface under Reduced Motion', () => {
    const state = createRacketBarSloshState();
    for (let frame = 0; frame < 20; frame += 1) {
      updateRacketBarSlosh(state, 1 / 60, 8, false);
    }
    kickRacketBarSlosh(state, 1);
    expect(Math.abs(state.tilt)).toBeGreaterThan(0);
    for (let frame = 0; frame < 60; frame += 1) {
      updateRacketBarSlosh(state, 1 / 60, 8, true);
    }
    expect(Math.abs(state.tilt)).toBeLessThan(0.001);
    expect(Math.abs(state.wave)).toBeLessThan(0.001);
    expect(Math.abs(state.tiltVelocity)).toBeLessThan(0.0001);
    expect(Math.abs(state.waveVelocity)).toBeLessThan(0.0001);
    expect(state.impulse).toBe(0);
  });

  it('smooths fill toward the HP target and decays transition timers', () => {
    expect(approachRacketBarFill(1, 0.5, 1 / 60, false)).toBeLessThan(1);
    expect(approachRacketBarFill(1, 0.5, 1 / 60, false)).toBeGreaterThan(0.5);
    expect(approachRacketBarFill(0.5, 0.5, 1 / 60, false)).toBe(0.5);
    expect(approachRacketBarFill(0.5, Number.NaN, 1 / 60, false)).toBe(0.5);
    expect(approachRacketBarFill(0.5, 1, 0, false)).toBe(0.5);

    let fill = 1;
    for (let frame = 0; frame < 120; frame += 1) {
      fill = approachRacketBarFill(fill, 0, 1 / 60, false);
    }
    expect(fill).toBeLessThan(0.02);
    let calmFill = 1;
    for (let frame = 0; frame < 120; frame += 1) {
      calmFill = approachRacketBarFill(calmFill, 0, 1 / 60, true);
    }
    expect(calmFill).toBeLessThan(0.02);

    expect(decayRacketBarTimer(1, 0, 500)).toBe(1);
    expect(decayRacketBarTimer(1, 0.05, 500)).toBeCloseTo(0.9, 8);
    // Frame deltas are clamped to maxDeltaSeconds, so a huge hitch is safe.
    expect(decayRacketBarTimer(1, 10, 500)).toBeCloseTo(0.9, 8);
    expect(decayRacketBarTimer(0.05, 0.05, 500)).toBe(0);
    expect(decayRacketBarTimer(0, 0.016, 500)).toBe(0);
    expect(decayRacketBarTimer(0.5, Number.NaN, 500)).toBe(0.5);
  });

  it('uses distinct deterministic shader phases per side', () => {
    expect(getRacketBarPhase('player')).not.toBe(getRacketBarPhase('rival'));
    expect(getRacketBarPhase('player')).toBe(getRacketBarPhase('player'));
  });
});
