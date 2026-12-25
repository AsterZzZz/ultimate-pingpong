import { describe, expect, it } from 'vitest';
import {
  ARENA_PALETTES,
  computeDayNightInto,
  createDayNightState,
  DAY_NIGHT,
  getDayNightSnapshot,
  getFogRange,
  getSunLightFactor,
  writeFogRange,
} from './dayNight';

function at(elapsedSeconds: number, phaseOffset = 0) {
  return computeDayNightInto(elapsedSeconds, createDayNightState(), phaseOffset);
}

function closeEnough(a: number, b: number, epsilon = 1e-6): void {
  expect(Math.abs(a - b)).toBeLessThanOrEqual(epsilon);
}

describe('day-night cycle (TASK-021)', () => {
  it('is deterministic: identical inputs produce identical states', () => {
    const first = at(123.456);
    const second = at(123.456);
    expect(second).toEqual(first);
  });

  it('wraps cleanly at the cycle boundary', () => {
    const before = at(DAY_NIGHT.cycleSeconds - 1);
    const after = at(DAY_NIGHT.cycleSeconds + 123);
    const reference = at(123);
    closeEnough(after.sunElevation, reference.sunElevation);
    closeEnough(after.night, reference.night);
    expect(before).not.toEqual(reference);
  });

  it('starts in daylight (late morning) at elapsed 0', () => {
    const state = at(0);
    expect(state.day).toBe(1);
    expect(state.night).toBe(0);
    expect(state.sunIntensity).toBeCloseTo(DAY_NIGHT.sun.maxIntensity, 5);
    expect(state.sunElevation).toBeGreaterThan(0.5);
  });

  it('reaches full night with the sun off and warm lights on', () => {
    // Midnight sits at phase 0.75; startPhase 0.18 => 0.57 of a cycle in.
    const state = at(0.57 * DAY_NIGHT.cycleSeconds);
    expect(state.night).toBe(1);
    expect(state.sunIntensity).toBe(0);
    expect(state.moonIntensity).toBeCloseTo(DAY_NIGHT.moon.intensity, 5);
    expect(state.warmLightIntensity).toBeCloseTo(DAY_NIGHT.warmLight.maxIntensity, 5);
    expect(state.starsOpacity).toBeGreaterThan(0.7);
    expect(state.auroraIntensity).toBeGreaterThan(0.4);
  });

  it('keeps night fire-warm, never white, and bright enough to play', () => {
    const state = at(0.57 * DAY_NIGHT.cycleSeconds);
    // Warm amber ambient: red channel dominates blue.
    expect(state.ambientColor[0]).toBeGreaterThan(state.ambientColor[2]);
    // Playable luminance floor at night.
    expect(state.ambientIntensity).toBeGreaterThanOrEqual(0.4);
    expect(state.hemiIntensity).toBeGreaterThanOrEqual(0.4);
    // Moon light is a subdued accent, not the main light.
    expect(state.moonIntensity).toBeLessThan(state.warmLightIntensity);
  });

  it('keeps sun and moon directions normalized throughout the cycle', () => {
    for (let t = 0; t < DAY_NIGHT.cycleSeconds; t += 37) {
      const state = at(t);
      const sunLength = Math.hypot(...state.sunDir);
      const moonLength = Math.hypot(...state.moonDir);
      closeEnough(sunLength, 1, 1e-4);
      closeEnough(moonLength, 1, 1e-4);
    }
  });

  it('passes through a warm dusk band between day and night', () => {
    // Dusk peaks where elevation is in (-0.16, 0.16) with day ≈ 0: with
    // startPhase 0.18, that lands at cycle phase ≈ 0.503 (t ≈ 0.323 × cycle).
    const dusk = at(0.323 * DAY_NIGHT.cycleSeconds);
    expect(dusk.dusk).toBeGreaterThan(0.5);
    expect(dusk.day).toBeLessThan(0.1);
    expect(dusk.night).toBeLessThan(0.1);
    expect(dusk.sunColor[0]).toBeGreaterThan(dusk.sunColor[2]);
  });

  it('applies the phase offset used by the DEV seek hook', () => {
    const base = at(30);
    const shifted = at(30, 0.25);
    const reference = at(30 + 0.25 * DAY_NIGHT.cycleSeconds);
    closeEnough(shifted.sunElevation, reference.sunElevation);
    closeEnough(shifted.night, reference.night);
    expect(shifted.night).not.toBe(base.night);
  });

  it('shares one snapshot object for cross-module reads', () => {
    const first = getDayNightSnapshot();
    const second = getDayNightSnapshot();
    expect(second).toBe(first);
  });

  it('reports the sun light factor in [0, 1] (god-ray gate)', () => {
    expect(getSunLightFactor(at(0))).toBeCloseTo(1, 5);
    expect(getSunLightFactor(at(0.57 * DAY_NIGHT.cycleSeconds))).toBe(0);
    for (let t = 0; t < DAY_NIGHT.cycleSeconds; t += 41) {
      const factor = getSunLightFactor(at(t));
      expect(factor).toBeGreaterThanOrEqual(0);
      expect(factor).toBeLessThanOrEqual(1);
    }
  });

  it('scales fog near/far by the Fog Distance setting (TASK-022B)', () => {
    expect(getFogRange(1)).toEqual({ near: DAY_NIGHT.fog.near, far: DAY_NIGHT.fog.far });
    expect(getFogRange(1.5)).toEqual({
      near: DAY_NIGHT.fog.near * 1.5,
      far: DAY_NIGHT.fog.far * 1.5,
    });
    // Junk falls back to the base range.
    expect(getFogRange(Number.NaN)).toEqual({
      near: DAY_NIGHT.fog.near,
      far: DAY_NIGHT.fog.far,
    });
    const fog = { near: 0, far: 0 };
    writeFogRange(fog, 0.65);
    expect(fog.near).toBeCloseTo(DAY_NIGHT.fog.near * 0.65, 6);
    expect(fog.far).toBeCloseTo(DAY_NIGHT.fog.far * 0.65, 6);
  });

  it('applies TASK-014 arena palettes after the base cycle', () => {
    // Classic is an identity palette: the default look is unchanged.
    const base = at(37);
    const classic = computeDayNightInto(37, createDayNightState(), 0, 'classic');
    expect(classic).toEqual(base);
    expect(ARENA_PALETTES.classic.sky).toEqual([1, 1, 1]);

    const twilight = computeDayNightInto(37, createDayNightState(), 0, 'twilight');
    const ember = computeDayNightInto(37, createDayNightState(), 0, 'ember');
    // Palettes tint sky/fog/sun/water while keeping firelit ambient untouched.
    expect(twilight.fogColor).not.toEqual(base.fogColor);
    expect(ember.fogColor).not.toEqual(base.fogColor);
    expect(twilight.fogColor).not.toEqual(ember.fogColor);
    expect(twilight.zenithColor).not.toEqual(base.zenithColor);
    expect(ember.sunColor).not.toEqual(base.sunColor);
    expect(twilight.sunIntensity).toBe(base.sunIntensity);
    expect(twilight.night).toBe(base.night);
    expect(twilight.ambientColor).toEqual(base.ambientColor);
    expect(twilight.hemiGround).toEqual(base.hemiGround);

    // Every palette color stays a valid normalized RGB; night stays warm.
    for (const palette of ['classic', 'twilight', 'ember'] as const) {
      for (const elapsed of [0, 0.323, 0.57]) {
        const state = computeDayNightInto(
          elapsed * DAY_NIGHT.cycleSeconds,
          createDayNightState(),
          0,
          palette,
        );
        for (const color of [
          state.fogColor,
          state.zenithColor,
          state.cloudColor,
          state.hemiSky,
          state.sunColor,
          state.sunDiscColor,
          state.waterColor,
          state.smokeColor,
        ]) {
          for (const channel of color) {
            expect(channel).toBeGreaterThanOrEqual(0);
            expect(channel).toBeLessThanOrEqual(1);
          }
        }
      }
    }
    // Firelit nights stay warm under every palette (ambient is never tinted).
    for (const palette of ['classic', 'twilight', 'ember'] as const) {
      const night = computeDayNightInto(
        0.57 * DAY_NIGHT.cycleSeconds,
        createDayNightState(),
        0,
        palette,
      );
      expect(night.ambientColor[0]).toBeGreaterThan(night.ambientColor[2]);
    }
  });
});
