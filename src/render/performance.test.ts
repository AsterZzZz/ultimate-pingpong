import { describe, expect, it } from 'vitest';
import {
  ADAPTIVE_DPR,
  AdaptiveDprGovernor,
  capPresetToDevice,
  getEffectiveDpr,
  getInitialDpr,
  getQualityPreset,
  QUALITY_PRESETS,
  resolvePerformanceTier,
} from './performance';

describe('performance presets and adaptive DPR (TASK-013)', () => {
  it('defines tiered presets with lower ceilings on low quality', () => {
    expect(resolvePerformanceTier('auto')).toBe('high');
    expect(resolvePerformanceTier('high')).toBe('high');
    expect(resolvePerformanceTier('low')).toBe('low');
    expect(getQualityPreset('auto')).toBe(QUALITY_PRESETS.auto);

    const auto = QUALITY_PRESETS.auto;
    const high = QUALITY_PRESETS.high;
    const low = QUALITY_PRESETS.low;

    expect(high.multisampling).toBeGreaterThan(low.multisampling);
    expect(low.multisampling).toBe(0);
    expect(low.dprMax).toBe(1);
    expect(high.dprMax).toBe(2);
    expect(auto.dprMax).toBe(2);
    expect(low.dprMin).toBeLessThan(low.dprMax);
    expect(auto.dprMin).toBeLessThan(high.dprMin);
    expect(low.impactResolutionScale).toBeLessThan(high.impactResolutionScale);
    expect(high.impactResolutionScale).toBeLessThan(1);
    expect(auto.adaptiveDpr).toBe(true);
  });

  it('starts at device DPR clamped into the preset range', () => {
    expect(getInitialDpr(QUALITY_PRESETS.high, 2.5)).toBe(2);
    expect(getInitialDpr(QUALITY_PRESETS.high, 1.5)).toBe(1.5);
    expect(getInitialDpr(QUALITY_PRESETS.high, 0.5)).toBe(1);
    expect(getInitialDpr(QUALITY_PRESETS.auto, 1.25)).toBe(1.25);
    expect(getInitialDpr(QUALITY_PRESETS.auto, 0.5)).toBe(0.75);
    expect(getInitialDpr(QUALITY_PRESETS.low, 2)).toBe(1);
    expect(getInitialDpr(QUALITY_PRESETS.low, 0.8)).toBe(0.8);
    expect(getInitialDpr(QUALITY_PRESETS.high, Number.NaN)).toBe(1);
    expect(getInitialDpr(QUALITY_PRESETS.high, 0)).toBe(1);
  });

  it('caps the DPR ceiling to the display without supersampling', () => {
    const high = QUALITY_PRESETS.high;
    const auto = QUALITY_PRESETS.auto;
    const low = QUALITY_PRESETS.low;

    expect(capPresetToDevice(high, 1).dprMax).toBe(1);
    expect(capPresetToDevice(high, 1).dprMin).toBe(high.dprMin);
    expect(capPresetToDevice(high, 2)).toBe(high);
    expect(capPresetToDevice(high, 1.5).dprMax).toBe(1.5);
    expect(capPresetToDevice(high, 1.5).dprMin).toBe(high.dprMin);
    expect(capPresetToDevice(auto, 1).dprMax).toBe(1);
    expect(capPresetToDevice(auto, 2)).toBe(auto);
    expect(capPresetToDevice(auto, 1.5).dprMax).toBe(1.5);
    expect(capPresetToDevice(low, 2)).toBe(low);
    expect(capPresetToDevice(low, 0.5).dprMax).toBe(low.dprMin);
  });

  it('scales renderer DPR down during impacts with a hard floor', () => {
    const high = QUALITY_PRESETS.high;
    const low = QUALITY_PRESETS.low;

    expect(getEffectiveDpr(2, high, false)).toBe(2);
    expect(getEffectiveDpr(2, high, true)).toBe(1.7);
    expect(getEffectiveDpr(1.5, high, true)).toBeCloseTo(1.275, 2);
    expect(getEffectiveDpr(1, low, true)).toBe(0.75);
    expect(getEffectiveDpr(0.6, low, true)).toBe(0.5);
    expect(getEffectiveDpr(0.5, low, false)).toBe(0.5);
    expect(getEffectiveDpr(Number.NaN, low, false)).toBe(low.dprMin);
  });

  it('downshifts under sustained slow frames and respects the min bound', () => {
    const preset = QUALITY_PRESETS.auto;
    const governor = new AdaptiveDprGovernor(preset, 1.25);

    let last: number | null = null;
    for (let frame = 0; frame < ADAPTIVE_DPR.sampleWindowFrames; frame += 1) {
      last = governor.sample(25);
    }
    expect(last).toBe(1.1);
    expect(governor.dpr).toBe(1.1);

    let changes = 0;
    for (let frame = 0; frame < ADAPTIVE_DPR.sampleWindowFrames * 20; frame += 1) {
      if (governor.sample(25) !== null) {
        changes += 1;
      }
    }
    expect(changes).toBeGreaterThanOrEqual(3);
    expect(governor.dpr).toBe(preset.dprMin);
  });

  it('upshifts after cooldown when frames are consistently fast', () => {
    const preset = QUALITY_PRESETS.auto;
    const governor = new AdaptiveDprGovernor(preset, 1);

    for (let frame = 0; frame < ADAPTIVE_DPR.sampleWindowFrames; frame += 1) {
      governor.sample(26);
    }
    expect(governor.dpr).toBe(0.85);

    // First fast window only consumes cooldown; no immediate oscillation.
    for (let frame = 0; frame < ADAPTIVE_DPR.sampleWindowFrames; frame += 1) {
      expect(governor.sample(12)).toBeNull();
    }
    expect(governor.dpr).toBe(0.85);

    let upscaled = false;
    for (let frame = 0; frame < ADAPTIVE_DPR.sampleWindowFrames * 4; frame += 1) {
      if (governor.sample(12) !== null) {
        upscaled = true;
      }
    }
    expect(upscaled).toBe(true);
    expect(governor.dpr).toBeGreaterThan(0.85);
    expect(governor.dpr).toBeLessThanOrEqual(preset.dprMax);
  });

  it('ignores outliers, invalid samples, and steady frames', () => {
    const preset = QUALITY_PRESETS.high;
    const governor = new AdaptiveDprGovernor(preset, 2);

    expect(governor.sample(0)).toBeNull();
    expect(governor.sample(-4)).toBeNull();
    expect(governor.sample(Number.NaN)).toBeNull();
    expect(governor.sample(Number.POSITIVE_INFINITY)).toBeNull();
    expect(governor.sample(ADAPTIVE_DPR.maxSampleMs + 1)).toBeNull();

    for (let frame = 0; frame < ADAPTIVE_DPR.sampleWindowFrames * 4; frame += 1) {
      expect(governor.sample(1000 / 60)).toBeNull();
    }
    expect(governor.dpr).toBe(2);

    governor.reset(1.25);
    expect(governor.dpr).toBe(1.25);
    expect(governor.sample(16.67)).toBeNull();
  });

  it('respects a non-adaptive preset and clamps constructor DPR', () => {
    const fixed = {
      ...QUALITY_PRESETS.high,
      adaptiveDpr: false,
      dprMin: 1,
      dprMax: 1.5,
    };
    const governor = new AdaptiveDprGovernor(fixed, 9);
    expect(governor.dpr).toBe(1.5);
    for (let frame = 0; frame < ADAPTIVE_DPR.sampleWindowFrames * 3; frame += 1) {
      expect(governor.sample(40)).toBeNull();
    }
    expect(governor.dpr).toBe(1.5);
  });
});
