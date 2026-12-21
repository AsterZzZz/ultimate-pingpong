import { describe, expect, it } from 'vitest';
import { RepeatWrapping, SRGBColorSpace } from 'three';
import {
  generateFeltPixels,
  generateGrainPixels,
  generateGrassPixels,
  generateSheenPixels,
  generateStonePixels,
  getSurfaceTextures,
  resolveTextureTier,
  SURFACE_CONTRAST_BOUNDS,
  SURFACE_REPEATS,
  TEXTURE_TIERS,
} from './textures';

type PatternKey = 'felt' | 'grass' | 'grain' | 'sheen' | 'stone';

const GENERATORS: Record<PatternKey, (size: number) => Uint8Array> = {
  felt: generateFeltPixels,
  grass: generateGrassPixels,
  grain: generateGrainPixels,
  sheen: generateSheenPixels,
  stone: generateStonePixels,
};

function stats(data: Uint8Array) {
  let min = 255;
  let max = 0;
  let sum = 0;
  let opaque = true;
  let gray = true;
  for (let offset = 0; offset < data.length; offset += 4) {
    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];
    if (data[offset + 3] !== 255) {
      opaque = false;
    }
    if (r !== g || g !== b) {
      gray = false;
    }
    min = Math.min(min, r);
    max = Math.max(max, r);
    sum += r;
  }
  const count = data.length / 4;
  return { min: min / 255, max: max / 255, mean: sum / count / 255, opaque, gray };
}

describe('procedural surface textures (TASK-018)', () => {
  it('generates deterministic opaque grayscale RGBA buffers', () => {
    for (const [key, generate] of Object.entries(GENERATORS) as Array<
      [PatternKey, (size: number) => Uint8Array]
    >) {
      const first = generate(32);
      const second = generate(32);
      expect(first.length).toBe(32 * 32 * 4);
      expect(first).toEqual(second);
      const summary = stats(first);
      expect(summary.opaque, `${key} alpha`).toBe(true);
      expect(summary.gray, `${key} grayscale`).toBe(true);
    }
  });

  it('keeps every pattern inside its contrast-protection bounds', () => {
    for (const [key, generate] of Object.entries(GENERATORS) as Array<
      [PatternKey, (size: number) => Uint8Array]
    >) {
      const [minBound, maxBound] = SURFACE_CONTRAST_BOUNDS[key];
      for (const size of [32, 64, 128]) {
        const summary = stats(generate(size));
        expect(summary.min, `${key}@${size} min`).toBeGreaterThanOrEqual(minBound - 1 / 255);
        expect(summary.max, `${key}@${size} max`).toBeLessThanOrEqual(maxBound + 1 / 255);
        // Patterns must carry visible detail, not a flat fill.
        expect(summary.max - summary.min, `${key}@${size} detail`).toBeGreaterThan(0.03);
      }
    }
  });

  it('keeps hero-prop sheen and felt bright for gameplay readability', () => {
    const sheen = stats(generateSheenPixels(64));
    expect(sheen.min).toBeGreaterThanOrEqual(SURFACE_CONTRAST_BOUNDS.sheen[0] - 1 / 255);
    expect(sheen.mean).toBeGreaterThan(0.88);

    const felt = stats(generateFeltPixels(128));
    expect(felt.mean).toBeGreaterThan(0.85);
    expect(felt.min).toBeGreaterThanOrEqual(0.78);

    const grass = stats(generateGrassPixels(128));
    expect(grass.mean).toBeGreaterThan(0.86);
  });

  it('maps quality settings to low/high texture tiers', () => {
    expect(resolveTextureTier('auto')).toBe('high');
    expect(resolveTextureTier('high')).toBe('high');
    expect(resolveTextureTier('low')).toBe('low');
  });

  it('caches one texture set per tier and downscales the low tier', () => {
    const high = getSurfaceTextures('auto');
    expect(high).toBe(getSurfaceTextures('high'));
    expect(high.tier).toBe('high');

    const low = getSurfaceTextures('low');
    expect(low).toBe(getSurfaceTextures('low'));
    expect(low.tier).toBe('low');

    const highImage = high.felt.image as { width: number; height: number };
    const lowImage = low.felt.image as { width: number; height: number };
    expect(highImage.width).toBe(TEXTURE_TIERS.high.feltSize);
    expect(lowImage.width).toBe(TEXTURE_TIERS.low.feltSize);
    expect(lowImage.width).toBeLessThan(highImage.width);

    const highGrass = high.grassField.image as { width: number };
    const lowGrass = low.grassField.image as { width: number };
    expect(highGrass.width).toBe(TEXTURE_TIERS.high.grassSize);
    expect(lowGrass.width).toBe(TEXTURE_TIERS.low.grassSize);

    const highGrain = high.grainLeg.image as { width: number };
    const lowGrain = low.grainLeg.image as { width: number };
    expect(highGrain.width).toBe(TEXTURE_TIERS.high.grainSize);
    expect(lowGrain.width).toBe(TEXTURE_TIERS.low.grainSize);

    const highSheen = high.sheenBall.image as { width: number };
    const lowSheen = low.sheenBall.image as { width: number };
    expect(highSheen.width).toBe(TEXTURE_TIERS.high.sheenSize);
    expect(lowSheen.width).toBe(TEXTURE_TIERS.low.sheenSize);
  });

  it('configures tiled, mipmapped sRGB textures per surface', () => {
    const high = getSurfaceTextures('high');
    const low = getSurfaceTextures('low');

    const expectations: Array<
      [
        keyof Omit<ReturnType<typeof getSurfaceTextures>, 'tier'>,
        readonly [number, number],
      ]
    > = [
      ['felt', SURFACE_REPEATS.felt],
      ['grassField', SURFACE_REPEATS.grassField],
      ['grassPatch', SURFACE_REPEATS.grassPatch],
      ['grainLeg', SURFACE_REPEATS.grainLeg],
      ['grainApron', SURFACE_REPEATS.grainApron],
      ['sheenBall', SURFACE_REPEATS.sheen],
      ['sheenRacket', SURFACE_REPEATS.sheen],
    ];

    for (const [key, repeat] of expectations) {
      const texture = high[key];
      expect(texture.wrapS, `${key} wrapS`).toBe(RepeatWrapping);
      expect(texture.wrapT, `${key} wrapT`).toBe(RepeatWrapping);
      expect(texture.colorSpace, `${key} colorSpace`).toBe(SRGBColorSpace);
      expect(texture.generateMipmaps, `${key} mipmaps`).toBe(true);
      expect(texture.repeat.x, `${key} repeatX`).toBe(repeat[0]);
      expect(texture.repeat.y, `${key} repeatY`).toBe(repeat[1]);
      expect(texture.anisotropy, `${key} anisotropy`).toBe(TEXTURE_TIERS.high.anisotropy);
    }

    expect(low.sheenBall.anisotropy).toBe(TEXTURE_TIERS.low.anisotropy);
    expect(low.felt.anisotropy).toBe(TEXTURE_TIERS.low.anisotropy);
  });
});
