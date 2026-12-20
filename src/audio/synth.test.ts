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
    const samples = renderSfx('perfectClash', 22050);
    expect(samples.length).toBe(Math.floor(SFX_DURATION_SECONDS.perfectClash * 22050));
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
    expect(SFX_DURATION_SECONDS.counterClash).toBeGreaterThan(
      SFX_DURATION_SECONDS.perfectClash,
    );
  });

  it('renders crisp metallic perfect-hit clashes with bright high-frequency energy', () => {
    const sampleRate = 48000;
    for (const id of ['perfectClash', 'counterClash'] as const) {
      const samples = renderSfx(id, sampleRate);
      // Zero-crossing rate is a cheap brightness/crispness proxy: dense
      // inharmonic high partials cross far more often than the low paddle pop.
      let crossings = 0;
      for (let index = 1; index < samples.length; index += 1) {
        if ((samples[index - 1] < 0) !== (samples[index] < 0)) {
          crossings += 1;
        }
      }
      const crossingsPerSecond = crossings / (samples.length / sampleRate);
      expect(crossingsPerSecond).toBeGreaterThan(2000);
    }

    const pop = renderSfx('paddlePop', sampleRate);
    let popCrossings = 0;
    for (let index = 1; index < pop.length; index += 1) {
      if ((pop[index - 1] < 0) !== (pop[index] < 0)) {
        popCrossings += 1;
      }
    }
    const popRate = popCrossings / (pop.length / sampleRate);
    const clash = renderSfx('perfectClash', sampleRate);
    let clashCrossings = 0;
    for (let index = 1; index < clash.length; index += 1) {
      if ((clash[index - 1] < 0) !== (clash[index] < 0)) {
        clashCrossings += 1;
      }
    }
    expect(clashCrossings / (clash.length / sampleRate)).toBeGreaterThan(popRate * 2);
  });
});
