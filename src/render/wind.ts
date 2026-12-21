import type { Material } from 'three';
import { createRngState, nextRandom } from '../game/rng';
import type { QualitySetting } from '../persistence/storage';
import { resolvePerformanceTier } from './performance';

/**
 * [B-01] Wind & ambient motion (`TASK-019`, render-only).
 *
 * One shared wind clock drives:
 * - instanced grass/foliage vertex-shader sway (`applyGrassWindShader`),
 * - subtle net strip/top-tape flutter (`applyNetWindShader`),
 * - arena pennant flags (`applyFlagWindShader`),
 * - CPU-animated drifting leaves and dust motes (`sampleLeafPose`/`sampleMotePose`).
 *
 * Everything is a pure, deterministic function of elapsed presentation time
 * and seeded spawn data: no wall-clock reads, no physics/simulation access,
 * no per-frame allocations, and no network/external assets. Quality selects
 * particle counts; Reduced Motion sets wind strength to 0 and hides the
 * drifting particles.
 */

export type WindTier = 'high' | 'low';

export interface WindUniforms {
  uWindTime: { value: number };
  uWindStrength: { value: number };
}

export const WIND = {
  /** Simulation-free presentation delta clamp for the shared wind clock. */
  maxFrameDeltaMs: 80,
  gust: {
    base: 0.62,
    amount: 0.38,
    freq: 0.37,
    spatial: 0.16,
  },
  grass: {
    freq: 1.85,
    detailFreq: 3.1,
    amp: 0.07,
    detailAmp: 0.026,
    zRatio: 0.35,
    phaseX: 0.7,
    phaseZ: 0.45,
  },
  net: {
    freq: 1.7,
    detailFreq: 3.4,
    amp: 0.016,
    detailAmp: 0.006,
    spatial: 2.1,
    zRatio: 0.3,
    height: 0.18,
  },
  flag: {
    freq: 2.6,
    amp: 0.075,
    detailAmp: 0.026,
    rippleFreq: 7.5,
    yDetail: 0.35,
  },
  leaves: {
    seed: 20261220,
    // TASK-022: volumes shifted down with the lowered world (floorY -2.55).
    volume: { minX: -9, maxX: 11, minZ: -8, maxZ: 8, minY: -1.75, maxY: 2.6 },
    driftMin: 0.42,
    driftMax: 0.95,
    zDriftRatio: 0.22,
    swayAmp: 0.65,
    swayFreqMin: 0.65,
    swayFreqMax: 1.35,
    bobAmp: 0.22,
    bobFreqMin: 0.8,
    bobFreqMax: 1.6,
    spinMin: 0.7,
    spinMax: 2.3,
    sizeMin: 0.07,
    sizeMax: 0.14,
  },
  motes: {
    seed: 51877,
    volume: { minX: -7, maxX: 9, minZ: -6.5, maxZ: 6.5, minY: -1.6, maxY: 1.8 },
    driftMin: 0.12,
    driftMax: 0.3,
    riseMin: 0.05,
    riseMax: 0.14,
    swayAmp: 0.35,
    swayFreqMin: 0.45,
    swayFreqMax: 0.95,
    bobAmp: 0.12,
    bobFreqMin: 0.7,
    bobFreqMax: 1.4,
    sizeMin: 0.018,
    sizeMax: 0.038,
  },
} as const;

export const WIND_TIERS: Record<WindTier, { leaves: number; motes: number }> = {
  high: { leaves: 28, motes: 40 },
  low: { leaves: 10, motes: 14 },
};

export const WIND_LEAF_COLORS = ['#5fae52', '#8ccf5a', '#d9c24a', '#4f9b55'] as const;

export interface LeafSeeds {
  count: number;
  x0: Float32Array;
  y0: Float32Array;
  z0: Float32Array;
  drift: Float32Array;
  phase: Float32Array;
  swayFreq: Float32Array;
  bobFreq: Float32Array;
  spinX: Float32Array;
  spinY: Float32Array;
  spinZ: Float32Array;
  size: Float32Array;
  colorIndex: Uint8Array;
}

export interface MoteSeeds {
  count: number;
  x0: Float32Array;
  y0: Float32Array;
  z0: Float32Array;
  drift: Float32Array;
  rise: Float32Array;
  phase: Float32Array;
  swayFreq: Float32Array;
  bobFreq: Float32Array;
  size: Float32Array;
}

export interface LeafPose {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scale: number;
}

export interface MotePose {
  x: number;
  y: number;
  z: number;
  scale: number;
}

export function resolveWindTier(quality: QualitySetting): WindTier {
  return resolvePerformanceTier(quality);
}

/** Reduced Motion disables all wind motion (strength 0). */
export function getWindStrength(reducedMotion: boolean): number {
  return reducedMotion ? 0 : 1;
}

let cachedWindUniforms: WindUniforms | null = null;

/**
 * Shared wind uniforms updated once per frame by `WindAmbient`. Cached like
 * `getToonRamp`/`getSurfaceTextures` so every patched material and the
 * ambient particle component read the same clock.
 */
export function getWindUniforms(): WindUniforms {
  if (!cachedWindUniforms) {
    cachedWindUniforms = {
      uWindTime: { value: 0 },
      uWindStrength: { value: getWindStrength(false) },
    };
  }
  return cachedWindUniforms;
}

function clampNumber(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** Positive modulo wrap into [min, max). */
export function wrapRange(value: number, min: number, max: number): number {
  const span = max - min;
  if (span <= 0) {
    return min;
  }
  return min + ((((value - min) % span) + span) % span);
}

/** Soft gust envelope shared by the grass/net/flag shaders (always > 0). */
export function getWindGust(elapsedSeconds: number, spatial = 0): number {
  return (
    WIND.gust.base + WIND.gust.amount * Math.sin(elapsedSeconds * WIND.gust.freq + spatial)
  );
}

/** Pure mirror of the grass vertex-shader sway (for tests/tuning). */
export function getGrassWindSway(
  elapsedSeconds: number,
  phase: number,
  spatial = 0,
  strength = 1,
): number {
  if (strength === 0) {
    return 0;
  }
  const gust = getWindGust(elapsedSeconds, spatial);
  return (
    (Math.sin(elapsedSeconds * WIND.grass.freq + phase) * WIND.grass.amp +
      Math.sin(elapsedSeconds * WIND.grass.detailFreq + phase * 1.7) *
        WIND.grass.detailAmp) *
    gust *
    strength
  );
}

function createSampler(seed: number): () => number {
  let rngState = createRngState(seed);
  return () => {
    const step = nextRandom(rngState);
    rngState = step.state;
    return step.value;
  };
}

function span(next: () => number, min: number, max: number): number {
  return min + next() * (max - min);
}

/** Deterministic leaf spawn table (seeded; same inputs → same seeds). */
export function createLeafSeeds(
  count: number,
  seed: number = WIND.leaves.seed,
): LeafSeeds {
  const safeCount = Math.max(0, Math.trunc(count));
  const seeds: LeafSeeds = {
    count: safeCount,
    x0: new Float32Array(safeCount),
    y0: new Float32Array(safeCount),
    z0: new Float32Array(safeCount),
    drift: new Float32Array(safeCount),
    phase: new Float32Array(safeCount),
    swayFreq: new Float32Array(safeCount),
    bobFreq: new Float32Array(safeCount),
    spinX: new Float32Array(safeCount),
    spinY: new Float32Array(safeCount),
    spinZ: new Float32Array(safeCount),
    size: new Float32Array(safeCount),
    colorIndex: new Uint8Array(safeCount),
  };
  const next = createSampler(seed);
  const volume = WIND.leaves.volume;
  const yLow = volume.minY + WIND.leaves.bobAmp;
  const yHigh = Math.max(yLow, volume.maxY - WIND.leaves.bobAmp);

  for (let index = 0; index < safeCount; index += 1) {
    seeds.x0[index] = span(next, volume.minX, volume.maxX);
    seeds.y0[index] = span(next, yLow, yHigh);
    seeds.z0[index] = span(next, volume.minZ, volume.maxZ);
    seeds.drift[index] = span(next, WIND.leaves.driftMin, WIND.leaves.driftMax);
    seeds.phase[index] = next() * Math.PI * 2;
    seeds.swayFreq[index] = span(
      next,
      WIND.leaves.swayFreqMin,
      WIND.leaves.swayFreqMax,
    );
    seeds.bobFreq[index] = span(next, WIND.leaves.bobFreqMin, WIND.leaves.bobFreqMax);
    seeds.spinX[index] = (next() < 0.5 ? -1 : 1) * span(next, WIND.leaves.spinMin, WIND.leaves.spinMax);
    seeds.spinY[index] = (next() < 0.5 ? -1 : 1) * span(next, WIND.leaves.spinMin, WIND.leaves.spinMax);
    seeds.spinZ[index] = (next() < 0.5 ? -1 : 1) * span(next, WIND.leaves.spinMin, WIND.leaves.spinMax);
    seeds.size[index] = span(next, WIND.leaves.sizeMin, WIND.leaves.sizeMax);
    seeds.colorIndex[index] = Math.min(
      WIND_LEAF_COLORS.length - 1,
      Math.floor(next() * WIND_LEAF_COLORS.length),
    );
  }

  return seeds;
}

/** Deterministic dust-mote spawn table (seeded; same inputs → same seeds). */
export function createMoteSeeds(
  count: number,
  seed: number = WIND.motes.seed,
): MoteSeeds {
  const safeCount = Math.max(0, Math.trunc(count));
  const seeds: MoteSeeds = {
    count: safeCount,
    x0: new Float32Array(safeCount),
    y0: new Float32Array(safeCount),
    z0: new Float32Array(safeCount),
    drift: new Float32Array(safeCount),
    rise: new Float32Array(safeCount),
    phase: new Float32Array(safeCount),
    swayFreq: new Float32Array(safeCount),
    bobFreq: new Float32Array(safeCount),
    size: new Float32Array(safeCount),
  };
  const next = createSampler(seed);
  const volume = WIND.motes.volume;

  for (let index = 0; index < safeCount; index += 1) {
    seeds.x0[index] = span(next, volume.minX, volume.maxX);
    seeds.y0[index] = span(next, volume.minY, volume.maxY);
    seeds.z0[index] = span(next, volume.minZ, volume.maxZ);
    seeds.drift[index] = span(next, WIND.motes.driftMin, WIND.motes.driftMax);
    seeds.rise[index] = span(next, WIND.motes.riseMin, WIND.motes.riseMax);
    seeds.phase[index] = next() * Math.PI * 2;
    seeds.swayFreq[index] = span(next, WIND.motes.swayFreqMin, WIND.motes.swayFreqMax);
    seeds.bobFreq[index] = span(next, WIND.motes.bobFreqMin, WIND.motes.bobFreqMax);
    seeds.size[index] = span(next, WIND.motes.sizeMin, WIND.motes.sizeMax);
  }

  return seeds;
}

/**
 * Writes a leaf's deterministic pose at `elapsedSeconds` into `out` (no
 * allocation). Leaves drift downwind (+X), sway, bob, and tumble, wrapping
 * horizontally inside the leaf volume and staying inside vertical bounds.
 */
export function sampleLeafPose(
  elapsedSeconds: number,
  seeds: LeafSeeds,
  index: number,
  out: LeafPose,
): LeafPose {
  const volume = WIND.leaves.volume;
  const phase = seeds.phase[index];
  const swayFreq = seeds.swayFreq[index];
  const drift = seeds.drift[index];

  out.x = wrapRange(
    seeds.x0[index] +
      elapsedSeconds * drift +
      Math.sin(elapsedSeconds * swayFreq + phase) * WIND.leaves.swayAmp,
    volume.minX,
    volume.maxX,
  );
  out.z = wrapRange(
    seeds.z0[index] +
      elapsedSeconds * drift * WIND.leaves.zDriftRatio +
      Math.sin(elapsedSeconds * swayFreq * 0.7 + phase * 1.3) *
        WIND.leaves.swayAmp *
        0.55,
    volume.minZ,
    volume.maxZ,
  );
  out.y = clampNumber(
    seeds.y0[index] +
      Math.sin(elapsedSeconds * seeds.bobFreq[index] + phase) * WIND.leaves.bobAmp,
    volume.minY,
    volume.maxY,
  );
  out.rotX = phase + elapsedSeconds * seeds.spinX[index];
  out.rotY = phase * 1.7 + elapsedSeconds * seeds.spinY[index];
  out.rotZ = elapsedSeconds * seeds.spinZ[index];
  out.scale =
    seeds.size[index] * (0.88 + 0.12 * Math.sin(elapsedSeconds * 1.7 + phase));
  return out;
}

/**
 * Writes a dust mote's deterministic pose at `elapsedSeconds` into `out` (no
 * allocation). Motes drift slowly downwind and rise, wrapping inside bounds.
 */
export function sampleMotePose(
  elapsedSeconds: number,
  seeds: MoteSeeds,
  index: number,
  out: MotePose,
): MotePose {
  const volume = WIND.motes.volume;
  const phase = seeds.phase[index];
  const swayFreq = seeds.swayFreq[index];
  const drift = seeds.drift[index];

  out.x = wrapRange(
    seeds.x0[index] +
      elapsedSeconds * drift +
      Math.sin(elapsedSeconds * swayFreq + phase) * WIND.motes.swayAmp,
    volume.minX,
    volume.maxX,
  );
  out.z = wrapRange(
    seeds.z0[index] +
      elapsedSeconds * drift * 0.6 +
      Math.cos(elapsedSeconds * swayFreq * 0.8 + phase * 1.4) *
        WIND.motes.swayAmp *
        0.8,
    volume.minZ,
    volume.maxZ,
  );
  out.y = wrapRange(
    seeds.y0[index] +
      elapsedSeconds * seeds.rise[index] +
      Math.sin(elapsedSeconds * seeds.bobFreq[index] + phase) * WIND.motes.bobAmp,
    volume.minY,
    volume.maxY,
  );
  out.scale =
    seeds.size[index] * (0.85 + 0.15 * Math.sin(elapsedSeconds * 1.9 + phase));
  return out;
}

function glslFloat(value: number): string {
  const text = String(value);
  return text.includes('.') || text.includes('e') || text.includes('E') ? text : `${text}.0`;
}

/** Shared GLSL declarations injected before `#include <begin_vertex>`. */
export const WIND_COMMON_GLSL = `
uniform float uWindTime;
uniform float uWindStrength;

float windGustFactor(float spatial) {
  return ${glslFloat(WIND.gust.base)} + ${glslFloat(WIND.gust.amount)} * sin(uWindTime * ${glslFloat(WIND.gust.freq)} + spatial);
}
`;

interface WindShaderPatch {
  cacheKey: string;
  vertexBody: string;
}

function patchWindMaterial(
  material: Material,
  uniforms: WindUniforms,
  patch: WindShaderPatch,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uniforms.uWindTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_COMMON_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${patch.vertexBody}`);
  };
  material.customProgramCacheKey = () => patch.cacheKey;
  material.needsUpdate = true;
}

/**
 * Grass/foliage sway: bends instanced cone tips downwind with a per-instance
 * phase from the instance translation and a shared soft gust envelope. Base
 * vertices are pinned (weight follows local height squared).
 */
export function applyGrassWindShader(
  material: Material,
  uniforms: WindUniforms,
  height: number,
): void {
  const safeHeight = height > 0 ? height : 1;
  const halfHeight = safeHeight / 2;
  const vertexBody = `
    #ifdef USE_INSTANCING
      float windPhase = instanceMatrix[3].x * ${glslFloat(WIND.grass.phaseX)} + instanceMatrix[3].z * ${glslFloat(WIND.grass.phaseZ)};
      float windWeight = clamp((position.y + ${glslFloat(halfHeight)}) / ${glslFloat(safeHeight)}, 0.0, 1.0);
      windWeight *= windWeight;
      float windGust = windGustFactor(instanceMatrix[3].z * ${glslFloat(WIND.gust.spatial)});
      float windSway = (sin(uWindTime * ${glslFloat(WIND.grass.freq)} + windPhase) * ${glslFloat(WIND.grass.amp)} + sin(uWindTime * ${glslFloat(WIND.grass.detailFreq)} + windPhase * 1.7) * ${glslFloat(WIND.grass.detailAmp)}) * windWeight * windGust * uWindStrength;
      transformed.x += windSway;
      transformed.z += windSway * ${glslFloat(WIND.grass.zRatio)};
    #endif
  `;
  patchWindMaterial(material, uniforms, {
    cacheKey: `wind-grass-${glslFloat(safeHeight)}`,
    vertexBody,
  });
}

export type NetFlutterMode = 'strip' | 'tape';

/**
 * Subtle net flutter: strips stay pinned at the table (height-weighted),
 * while the top tape bends gently across the span. Displacement is in the
 * depth axis with a slight lateral component.
 */
export function applyNetWindShader(
  material: Material,
  uniforms: WindUniforms,
  mode: NetFlutterMode,
  height: number = WIND.net.height,
): void {
  const safeHeight = height > 0 ? height : 1;
  const weightGlsl =
    mode === 'strip'
      ? `float windWeight = clamp(position.y / ${glslFloat(safeHeight)} + 0.5, 0.0, 1.0);\n      windWeight *= windWeight;`
      : 'float windWeight = 1.0;';
  // TASK-013: net strips are instanced; include the instance translation in
  // the spatial phase so each strip flutters out of step with its neighbors.
  const baseXGlsl =
    mode === 'strip'
      ? `float windBaseX = position.x;
    #ifdef USE_INSTANCING
      windBaseX += instanceMatrix[3].x;
    #endif`
      : 'float windBaseX = position.x;';
  const vertexBody = `
    ${weightGlsl}
    ${baseXGlsl}
    float windPhase = windBaseX * ${glslFloat(WIND.net.spatial)};
    float windGust = windGustFactor(windBaseX * ${glslFloat(WIND.gust.spatial)});
    float windWave = (sin(uWindTime * ${glslFloat(WIND.net.freq)} + windPhase) * ${glslFloat(WIND.net.amp)} + sin(uWindTime * ${glslFloat(WIND.net.detailFreq)} + windPhase * 1.9) * ${glslFloat(WIND.net.detailAmp)}) * windWeight * windGust * uWindStrength;
    transformed.z += windWave;
    transformed.x += windWave * ${glslFloat(WIND.net.zRatio)};
  `;
  patchWindMaterial(material, uniforms, {
    cacheKey: `wind-net-${mode}`,
    vertexBody,
  });
}

/**
 * Pennant flag flutter: cloth is pinned at the pole edge (local -X), waves
 * along local Z with a traveling ripple, and lifts slightly with the gust.
 */
export function applyFlagWindShader(
  material: Material,
  uniforms: WindUniforms,
  width: number,
): void {
  const safeWidth = width > 0 ? width : 1;
  const halfWidth = safeWidth / 2;
  const vertexBody = `
    float windWeight = clamp((position.x + ${glslFloat(halfWidth)}) / ${glslFloat(safeWidth)}, 0.0, 1.0);
    windWeight *= windWeight;
    float windPhase = uWindTime * ${glslFloat(WIND.flag.freq)} + (position.x + ${glslFloat(halfWidth)}) * ${glslFloat(WIND.flag.rippleFreq)} + position.y * 2.4;
    float windGust = windGustFactor(position.y * ${glslFloat(WIND.gust.spatial)});
    float windWave = (sin(windPhase) * ${glslFloat(WIND.flag.amp)} + sin(windPhase * 1.9 + 1.7) * ${glslFloat(WIND.flag.detailAmp)}) * windWeight * windGust * uWindStrength;
    transformed.z += windWave;
    transformed.y += cos(windPhase * 0.7) * windWave * ${glslFloat(WIND.flag.yDetail)};
  `;
  patchWindMaterial(material, uniforms, {
    cacheKey: `wind-flag-${glslFloat(safeWidth)}`,
    vertexBody,
  });
}
