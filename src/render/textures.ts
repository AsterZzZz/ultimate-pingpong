import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import type { QualitySetting } from '../persistence/storage';
import { resolvePerformanceTier } from './performance';

/**
 * [B-01/B-02/B-03/B-04] Procedural surface textures (`TASK-018`).
 *
 * Every texture is generated deterministically in memory (no DOM canvas, no
 * network, no external assets), cached once per quality tier, and used as a
 * grayscale multiplier so the existing toon palette stays in control.
 *
 * Contrast protection: luminance stays inside the bounds below, so textures
 * add surface detail without darkening the ball/rackets or swallowing the
 * untextured gold preferred marker and aim reticle.
 */

export type TextureQualityTier = 'high' | 'low';

export interface TextureTierConfig {
  feltSize: number;
  grassSize: number;
  grainSize: number;
  sheenSize: number;
  anisotropy: number;
}

export const TEXTURE_TIERS: Record<TextureQualityTier, TextureTierConfig> = {
  high: { feltSize: 128, grassSize: 128, grainSize: 64, sheenSize: 64, anisotropy: 4 },
  low: { feltSize: 64, grassSize: 64, grainSize: 32, sheenSize: 32, anisotropy: 1 },
};

/** Allowed luminance multiplier range per pattern (readability guardrail). */
export const SURFACE_CONTRAST_BOUNDS: Record<
  'felt' | 'grass' | 'grain' | 'sheen' | 'stone',
  readonly [number, number]
> = {
  // Table felt must stay bright enough for the white ball and lines to pop.
  felt: [0.8, 1.0],
  // Grass speckle must not turn into dark noise behind the ball.
  grass: [0.76, 1.0],
  // Wood/rubber grain on legs and apron.
  grain: [0.78, 1.0],
  // Ball/racket sheen keeps a high floor so hero props stay bright.
  sheen: [0.86, 1.0],
  // Stone plateau stays light enough for the white ball to pop.
  stone: [0.72, 1.0],
};

/** UV tiling per surface. */
export const SURFACE_REPEATS = {
  felt: [3, 5],
  grassField: [14, 14],
  grassPatch: [2.5, 2.5],
  grainLeg: [1, 3],
  grainApron: [6, 1],
  sheen: [1, 1],
  stoneField: [10, 10],
} as const;

export interface SurfaceTextureSet {
  tier: TextureQualityTier;
  /** Green table body felt weave. */
  felt: DataTexture;
  /** Large grassland ground. */
  grassField: DataTexture;
  /** Lighter/darker grass patch circles. */
  grassPatch: DataTexture;
  /** Table leg wood/rubber grain. */
  grainLeg: DataTexture;
  /** Table apron grain. */
  grainApron: DataTexture;
  /** Ball sheen band. */
  sheenBall: DataTexture;
  /** Racket blade sheen band. */
  sheenRacket: DataTexture;
  /** Stone plateau blotches + cracks (TASK-021). */
  stoneField: DataTexture;
}

/** Deterministic periodic hash in [0, 1) for texel coordinates. */
function hash2D(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function clamp01(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function writeGrayPixel(
  data: Uint8Array,
  offset: number,
  luminance: number,
  bounds: readonly [number, number],
): void {
  const level = Math.round(clamp01(luminance, bounds[0], bounds[1]) * 255);
  data[offset] = level;
  data[offset + 1] = level;
  data[offset + 2] = level;
  data[offset + 3] = 255;
}

/**
 * Table felt: plain-weave threads (rounded shading across each thread, darker
 * under-threads) plus fine fiber grain. Threads count scales with `size` so
 * each tier shows the same weave density.
 */
export function generateFeltPixels(size: number): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const cell = Math.max(2, size / 16);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const threadX = Math.floor(x / cell);
      const threadY = Math.floor(y / cell);
      const over = (threadX + threadY) % 2 === 0;
      const across = over ? (y % cell) / cell : (x % cell) / cell;
      const rounded = Math.sin(Math.PI * across);
      const fiber = (hash2D(x, y, 17) - 0.5) * 0.03;
      const luminance = over ? 0.9 + rounded * 0.07 + fiber : 0.84 + rounded * 0.05 + fiber;
      writeGrayPixel(data, (y * size + x) * 4, luminance, SURFACE_CONTRAST_BOUNDS.felt);
    }
  }

  return data;
}

/**
 * Grass: soft mottled noise for patchiness plus fine speckle blades. All
 * noise is periodic over the tile, so repeating seams stay invisible.
 */
export function generateGrassPixels(size: number): Uint8Array {
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      // Low-frequency periodic mottling.
      const mottle =
        Math.sin((u + v) * Math.PI * 2 * 2 + Math.sin(v * Math.PI * 2) * 1.4) * 0.035 +
        Math.sin((u - v) * Math.PI * 2 * 3) * 0.02;
      // Fine speckle noise.
      const speckle = (hash2D(x, y, 41) - 0.5) * 0.07;
      // Occasional brighter blade flecks.
      const fleck = hash2D(x, y, 97) > 0.965 ? 0.07 : 0;
      const luminance = 0.92 + mottle + speckle + fleck;
      writeGrayPixel(data, (y * size + x) * 4, luminance, SURFACE_CONTRAST_BOUNDS.grass);
    }
  }

  return data;
}

/**
 * Wood/rubber grain: wavy vertical bands (periodic in both axes) with a fine
 * pore grain. Used on the table legs and apron with palette-preserving tint.
 */
export function generateGrainPixels(size: number): Uint8Array {
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const warp = Math.sin(v * Math.PI * 2 * 2) * 1.5;
      const bands = Math.sin(u * Math.PI * 2 * 5 + warp);
      const fine = Math.sin(u * Math.PI * 2 * 11 + warp * 2.2) * 0.025;
      const pore = (hash2D(x, y, 63) - 0.5) * 0.03;
      const luminance = 0.9 + bands * 0.065 + fine + pore;
      writeGrayPixel(data, (y * size + x) * 4, luminance, SURFACE_CONTRAST_BOUNDS.grain);
    }
  }

  return data;
}

/**
 * Ball/racket sheen: a soft diagonal highlight band plus a thinner secondary
 * streak and very light surface grain. Keeps a high luminance floor so the
 * white ball and bright rackets never read as dirty or dull.
 */
export function generateSheenPixels(size: number): Uint8Array {
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const mainPhase = (u + v * 0.35) % 1;
      const mainDist = Math.min(
        Math.abs(mainPhase - 0.3),
        1 - Math.abs(mainPhase - 0.3),
      );
      const mainBand = Math.max(0, 1 - mainDist / 0.17) ** 2;
      const secondaryPhase = (u + v * 0.35 + 0.55) % 1;
      const secondaryDist = Math.min(
        Math.abs(secondaryPhase - 0.3),
        1 - Math.abs(secondaryPhase - 0.3),
      );
      const secondaryBand = Math.max(0, 1 - secondaryDist / 0.08) ** 2;
      const grain = (hash2D(x, y, 131) - 0.5) * 0.02;
      const luminance = 0.89 + mainBand * 0.105 + secondaryBand * 0.045 + grain;
      writeGrayPixel(data, (y * size + x) * 4, luminance, SURFACE_CONTRAST_BOUNDS.sheen);
    }
  }

  return data;
}

/**
 * Stone plateau (TASK-021): soft blotchy rock patches with hairline cracks.
 * Deterministic like every other surface generator.
 */
export function generateStonePixels(size: number): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const blobScale = Math.max(2, size / 24);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const bx = Math.floor(x / blobScale);
      const by = Math.floor(y / blobScale);
      const blob = hash2D(bx, by, 417) * 0.5 + hash2D(bx + 3, by + 7, 911) * 0.5;
      const speckle = (hash2D(x, y, 53) - 0.5) * 0.08;
      const crackY = hash2D(Math.floor(x / 5), 0, 29);
      const crack = Math.max(0, 1 - Math.abs(y / size - crackY) / 0.015) * 0.42;
      const luminance = 0.9 + (blob - 0.5) * 0.14 + speckle - crack;
      writeGrayPixel(data, (y * size + x) * 4, luminance, SURFACE_CONTRAST_BOUNDS.stone);
    }
  }

  return data;
}

function createTexture(
  data: Uint8Array,
  size: number,
  repeat: readonly [number, number],
  anisotropy: number,
): DataTexture {
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(repeat[0], repeat[1]);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  texture.colorSpace = SRGBColorSpace;
  texture.name = `surface-${repeat[0]}x${repeat[1]}`;
  texture.needsUpdate = true;
  return texture;
}

function createTextureSet(tier: TextureQualityTier): SurfaceTextureSet {
  const config = TEXTURE_TIERS[tier];
  const feltData = generateFeltPixels(config.feltSize);
  const grassData = generateGrassPixels(config.grassSize);
  const grainData = generateGrainPixels(config.grainSize);
  const sheenData = generateSheenPixels(config.sheenSize);

  return {
    tier,
    felt: createTexture(feltData, config.feltSize, SURFACE_REPEATS.felt, config.anisotropy),
    grassField: createTexture(
      grassData,
      config.grassSize,
      SURFACE_REPEATS.grassField,
      config.anisotropy,
    ),
    grassPatch: createTexture(
      grassData,
      config.grassSize,
      SURFACE_REPEATS.grassPatch,
      config.anisotropy,
    ),
    grainLeg: createTexture(
      grainData,
      config.grainSize,
      SURFACE_REPEATS.grainLeg,
      config.anisotropy,
    ),
    grainApron: createTexture(
      grainData,
      config.grainSize,
      SURFACE_REPEATS.grainApron,
      config.anisotropy,
    ),
    sheenBall: createTexture(sheenData, config.sheenSize, SURFACE_REPEATS.sheen, config.anisotropy),
    sheenRacket: createTexture(
      sheenData,
      config.sheenSize,
      SURFACE_REPEATS.sheen,
      config.anisotropy,
    ),
    stoneField: createTexture(
      generateStonePixels(config.grassSize),
      config.grassSize,
      SURFACE_REPEATS.stoneField,
      config.anisotropy,
    ),
  };
}

const textureSetCache = new Map<TextureQualityTier, SurfaceTextureSet>();

export function resolveTextureTier(quality: QualitySetting): TextureQualityTier {
  return resolvePerformanceTier(quality);
}

/**
 * Returns the cached procedural texture set for the requested quality tier.
 * Textures are generated once per tier and reused across every mount.
 */
export function getSurfaceTextures(quality: QualitySetting): SurfaceTextureSet {
  const tier = resolveTextureTier(quality);
  const cached = textureSetCache.get(tier);
  if (cached) {
    return cached;
  }
  const created = createTextureSet(tier);
  textureSetCache.set(tier, created);
  return created;
}
