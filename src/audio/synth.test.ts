import { describe, expect, it } from 'vitest';
import { renderSfx, SFX_DURATION_SECONDS, SFX_IDS } from './synth';

function peak(samples: Float32Array): number {
  let max = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const value = Math.abs(samples[index]);
    if (value > max) {
      max = value;
    }
  }
  return max;
}

describe('synthesized SFX recipes', () => {
  it('renders every recipe as finite, normalized, audible samples', () => {
    const sampleRate = 48000;
    for (const id of SFX_IDS) {
      const samples = renderSfx(id, sampleRate);
      expect(samples).toBeInstanceOf(Float32Array);
      expect(samples.length).toBe(Math.max(1, Math.floor(SFX_DURATION_SECONDS[id] * sampleRate)));
      for (let index = 0; index < samples.length; index += 1) {
        expect(Number.isFinite(samples[index])).toBe(true);
      }
      const max = peak(samples);
      expect(max).toBeGreaterThan(0.2);
      expect(max).toBeLessThanOrEqual(1);
    }
  });

  it('scales durations with the context sample rate', () => {
    const samples = renderSfx('perfectChime', 22050);
    expect(samples.length).toBe(Math.floor(SFX_DURATION_SECONDS.perfectChime * 22050));
    expect(peak(samples)).toBeLessThanOrEqual(1);
  });

  it('is deterministic across renders and fades out at the tail', () => {
    for (const id of SFX_IDS) {
      const first = renderSfx(id, 44100);
      const second = renderSfx(id, 44100);
      expect(first).toEqual(second);
      expect(first[first.length - 1]).toBeCloseTo(0, 5);
    }
  });

  it('gives UI clicks a shorter tail than match fanfares', () => {
    expect(SFX_DURATION_SECONDS.uiClick).toBeLessThan(0.1);
    expect(SFX_DURATION_SECONDS.matchWin).toBeGreaterThan(0.8);
    expect(SFX_DURATION_SECONDS.counterChime).toBeGreaterThan(
      SFX_DURATION_SECONDS.perfectChime,
    );
  });
});
