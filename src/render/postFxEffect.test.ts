import { describe, expect, it } from 'vitest';
import { Vector2 } from 'three';
import {
  getChromaticAberration,
  getImpactRadialBlur,
  getPostFxActive,
  POST_FX,
  PostFXEffect,
  resolvePostFxTier,
} from './postFxEffect';

describe('post FX (TASK-020)', () => {
  it('resolves quality tiers with cheaper low-tier settings', () => {
    expect(resolvePostFxTier('auto')).toBe('high');
    expect(resolvePostFxTier('high')).toBe('high');
    expect(resolvePostFxTier('low')).toBe('low');

    expect(POST_FX.tiers.low.radialBlurTaps).toBeLessThan(
      POST_FX.tiers.high.radialBlurTaps,
    );
    expect(POST_FX.tiers.low.radialBlurTaps).toBeGreaterThan(0);
    expect(POST_FX.tiers.high.radialBlurTaps).toBeLessThanOrEqual(
      POST_FX.maxRadialBlurTaps,
    );
    expect(POST_FX.tiers.low.chromaticAberration).toBeLessThan(
      POST_FX.tiers.high.chromaticAberration,
    );
    expect(POST_FX.grade.contrast).toBeGreaterThan(1);
    expect(POST_FX.grade.contrast).toBeLessThan(1.1);
    expect(POST_FX.grade.saturation).toBeGreaterThan(1);
    expect(POST_FX.grade.saturation).toBeLessThan(1.12);
    expect(POST_FX.vignette.strength).toBeGreaterThan(0);
    expect(POST_FX.vignette.strength).toBeLessThan(0.3);
  });

  it('drives the impact radial blur timeline and disables it under Reduced Motion', () => {
    expect(getImpactRadialBlur('idle', 0.5, 'high', false)).toBe(0);
    expect(getImpactRadialBlur('freeze', 0, 'high', true)).toBe(0);
    expect(getImpactRadialBlur('burst', 0.2, 'high', true)).toBe(0);
    expect(getImpactRadialBlur('slomo', 0.2, 'high', true)).toBe(0);

    const freezeStart = getImpactRadialBlur('freeze', 0, 'high', false);
    const freezeEnd = getImpactRadialBlur('freeze', 1, 'high', false);
    const burstStart = getImpactRadialBlur('burst', 0, 'high', false);
    const burstMid = getImpactRadialBlur('burst', 0.5, 'high', false);
    const burstEnd = getImpactRadialBlur('burst', 1, 'high', false);
    const slomoStart = getImpactRadialBlur('slomo', 0, 'high', false);

    expect(freezeStart).toBeGreaterThan(freezeEnd);
    expect(freezeEnd).toBeGreaterThan(0);
    expect(burstStart).toBeGreaterThan(burstMid);
    expect(burstMid).toBeGreaterThan(burstEnd);
    expect(burstEnd).toBeCloseTo(0);
    expect(slomoStart).toBeGreaterThan(0);
    expect(slomoStart).toBeLessThan(burstStart);
    expect(burstStart).toBeLessThan(freezeStart);

    // Low tier scales displacement down; out-of-range progress clamps safely.
    const lowFreeze = getImpactRadialBlur('freeze', 0, 'low', false);
    expect(lowFreeze).toBeLessThan(freezeStart);
    expect(getImpactRadialBlur('freeze', -4, 'high', false)).toBe(freezeStart);
    expect(getImpactRadialBlur('burst', 9, 'high', false)).toBeCloseTo(0);
    expect(getImpactRadialBlur('freeze', Number.NaN, 'high', false)).toBe(freezeStart);
  });

  it('makes the whole pass inert under Reduced Motion and scales chromatic aberration by tier', () => {
    expect(getPostFxActive(false)).toBe(1);
    expect(getPostFxActive(true)).toBe(0);

    const high = getChromaticAberration('high', false);
    const low = getChromaticAberration('low', false);
    expect(high).toBeGreaterThan(0);
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(high);
    expect(getChromaticAberration('high', true)).toBe(0);
    expect(getChromaticAberration('low', true)).toBe(0);
  });

  it('syncs uniforms from the impact phase, focus UV, tier, and Reduced Motion', () => {
    const effect = new PostFXEffect();
    const focus = new Vector2(0.25, 0.75);

    effect.syncFromDirector(
      { phase: 'freeze', phaseProgress: 0.5 },
      focus,
      false,
      'high',
    );

    const uniform = (name: string) => effect.uniforms.get(name)?.value as number;
    const focusUniform = effect.uniforms.get('uFocus')?.value as Vector2;

    expect(uniform('uActive')).toBe(1);
    expect(uniform('uGrade')).toBe(POST_FX.tiers.high.grade);
    expect(uniform('uVignette')).toBe(POST_FX.tiers.high.vignette);
    expect(uniform('uCA')).toBeCloseTo(getChromaticAberration('high', false));
    expect(uniform('uTaps')).toBe(POST_FX.tiers.high.radialBlurTaps);
    expect(uniform('uImpactBlur')).toBeCloseTo(
      getImpactRadialBlur('freeze', 0.5, 'high', false),
    );
    expect(focusUniform.x).toBe(0.25);
    expect(focusUniform.y).toBe(0.75);

    // The effect copies the focus UV rather than aliasing it.
    focus.set(0.1, 0.2);
    expect(focusUniform.x).toBe(0.25);
    expect(focusUniform.y).toBe(0.75);

    // Low tier swaps tap count and lowers aberration.
    effect.syncFromDirector({ phase: 'idle', phaseProgress: 0 }, focus, false, 'low');
    expect(uniform('uTaps')).toBe(POST_FX.tiers.low.radialBlurTaps);
    expect(uniform('uCA')).toBeCloseTo(getChromaticAberration('low', false));
    expect(uniform('uImpactBlur')).toBe(0);

    // Reduced Motion zeroes every visual contribution.
    effect.syncFromDirector({ phase: 'freeze', phaseProgress: 0.25 }, focus, true, 'high');
    expect(uniform('uActive')).toBe(0);
    expect(uniform('uGrade')).toBe(0);
    expect(uniform('uVignette')).toBe(0);
    expect(uniform('uCA')).toBe(0);
    expect(uniform('uImpactBlur')).toBe(0);
  });
});
