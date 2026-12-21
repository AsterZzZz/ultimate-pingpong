import { TABLE } from '../game/tuning';
import { createRngState, nextRandom } from '../game/rng';
import type { NordicTier } from './nordicShaders';
import { resolveNordicTier } from './nordicShaders';

/**
 * [B-01] Nordic miniature world layout (`TASK-021`, render-only).
 *
 * Deterministic, seeded placement data for the toy-scale Nordic diorama that
 * surrounds the giant's table: snow-capped fjord mountains, a lake with a
 * longship, a viking village (longhouses, palisade, dock), pine forests,
 * boulders, corner braziers, chimney-smoke and firefly seeds. Pure math and
 * typed arrays only — no Three.js, React, or DOM — and the same seed always
 * yields the same world. Everything stays outside the 5.55-unit menu camera
 * orbit and clear of the table sightlines; the lake keeps its mountain sector
 * open so the village/lake bay reads from the default side-isometric camera.
 */

export const NORDIC_WORLD = {
  seed: 20261221,
  tiers: {
    high: {
      mountains: 14,
      backdropPeaks: 2,
      trees: 44,
      rocks: 26,
      palisade: 20,
      fireflies: 24,
      smokeStreams: 3,
      smokePerStream: 14,
    },
    low: {
      mountains: 9,
      backdropPeaks: 1,
      trees: 20,
      rocks: 12,
      palisade: 12,
      fireflies: 8,
      smokeStreams: 2,
      smokePerStream: 10,
    },
  } as Readonly<Record<NordicTier, NordicCounts>>,
  mountain: {
    minRadius: 9.4,
    maxRadius: 15.2,
    backdropRadiusMin: 15.6,
    backdropRadiusMax: 17.4,
    heightMin: 1.7,
    heightMax: 3.3,
    backdropHeightMin: 4.3,
    backdropHeightMax: 5.4,
    widthMin: 1.3,
    widthMax: 2.3,
    backdropWidthMin: 2.0,
    backdropWidthMax: 3.0,
    /** Snow line as a fraction of peak height above the ground plane. */
    snowFractionMin: 0.55,
    snowFractionMax: 0.8,
    /** Lake azimuth (radians) and the exclusion span kept open for the bay. */
    lakeAzimuth: Math.atan2(2.6, 11.6),
    lakeExclusionSpan: 0.9,
  },
  lake: {
    center: [11.6, 0, 2.6] as const,
    radius: 3.05,
    waterY: TABLE.floorY + 0.035,
  },
  village: {
    center: [8.0, 0, -1.2] as const,
    radius: 1.7,
    /** House base wall box (scaled per house). */
    wallBox: [0.95, 0.34, 0.44] as const,
    roofCone: [0.5, 0.3] as const,
    roofScale: [1.06, 0.8, 0.62] as const,
    /** Direction from village center to the lake (radians). */
    lakeDirection: Math.atan2(2.6 - -1.2, 11.6 - 8.0),
  },
  trees: { minRadius: 6.2, maxRadius: 13.2 },
  rocks: { minRadius: 4.6, maxRadius: 12.4 },
  fireflies: {
    center: [9.8, 0, 0.7] as const,
    radius: 3.2,
    minY: TABLE.floorY + 0.15,
    maxY: TABLE.floorY + 1.5,
    driftMin: 0.5,
    driftMax: 1.5,
    freqMin: 0.35,
    freqMax: 0.9,
  },
  braziers: [
    { position: [6.5, 0, 4.7] as const },
    { position: [6.5, 0, -4.7] as const },
    { position: [-6.5, 0, 4.7] as const },
    { position: [-6.5, 0, -4.7] as const },
  ],
} as const;

export interface NordicCounts {
  mountains: number;
  backdropPeaks: number;
  trees: number;
  rocks: number;
  palisade: number;
  fireflies: number;
  smokeStreams: number;
  smokePerStream: number;
}

export interface MountainInstance {
  position: [number, number, number];
  scale: [number, number, number];
  rotation: number;
  seed: number;
  /** World-space snow line for the per-instance cap blend. */
  snowLine: number;
}

export interface ScatterInstance {
  x: number;
  z: number;
  scale: number;
  rotation: number;
  seed: number;
}

export interface RockInstance {
  x: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotation: number;
  seed: number;
}

export interface HousePlacement {
  x: number;
  z: number;
  rotation: number;
  scale: number;
  seed: number;
  /** 1 = glowing windows, 0 = plain hut. */
  windows: number;
}

export interface VillageLayout {
  houses: HousePlacement[];
  palisade: { x: number; z: number }[];
  dock: { x: number; z: number; rotation: number }[];
  ship: { x: number; z: number; rotation: number };
}

export interface SmokeSeeds {
  count: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  phase: Float32Array;
  seed: Float32Array;
}

export interface FireflySeeds {
  count: number;
  x0: Float32Array;
  y0: Float32Array;
  z0: Float32Array;
  phase: Float32Array;
  freq: Float32Array;
  amp: Float32Array;
}

function createSampler(seed: number): () => number {
  let state = createRngState(seed);
  return () => {
    const step = nextRandom(state);
    state = step.state;
    return step.value;
  };
}

function span(next: () => number, min: number, max: number): number {
  return min + next() * (max - min);
}

function inLake(x: number, z: number, margin: number): boolean {
  const dx = x - NORDIC_WORLD.lake.center[0];
  const dz = z - NORDIC_WORLD.lake.center[2];
  return Math.hypot(dx, dz) < NORDIC_WORLD.lake.radius + margin;
}

function inVillage(x: number, z: number, margin: number): boolean {
  const dx = x - NORDIC_WORLD.village.center[0];
  const dz = z - NORDIC_WORLD.village.center[2];
  return Math.hypot(dx, dz) < NORDIC_WORLD.village.radius + margin;
}

function inTable(x: number, z: number): boolean {
  return Math.abs(x) < 2.4 && Math.abs(z) < 3.1;
}

function inBrazier(x: number, z: number): boolean {
  return NORDIC_WORLD.braziers.some(
    (brazier) => Math.hypot(x - brazier.position[0], z - brazier.position[2]) < 1.0,
  );
}

function inMountainLakeSector(angle: number): boolean {
  const azimuth = NORDIC_WORLD.mountain.lakeAzimuth;
  const halfSpan = NORDIC_WORLD.mountain.lakeExclusionSpan / 2;
  let delta = Math.abs(angle - azimuth) % (Math.PI * 2);
  if (delta > Math.PI) {
    delta = Math.PI * 2 - delta;
  }
  return delta < halfSpan;
}

export function getNordicCounts(tier: NordicTier): NordicCounts {
  return NORDIC_WORLD.tiers[tier];
}

/**
 * Snow-capped mountain ring: cone peaks around the arena with two taller
 * backdrop peaks, excluding the lake sector. Cone base geometry is radius
 * 0.5 × height 1, so `scale` is [width, height, width].
 */
export function createMountainInstances(
  tier: NordicTier,
  seed: number = NORDIC_WORLD.seed,
): MountainInstance[] {
  const counts = getNordicCounts(tier);
  const next = createSampler(seed + 1);
  const items: MountainInstance[] = [];
  let guard = 0;

  const pushPeak = (backdrop: boolean) => {
    let angle = next() * Math.PI * 2;
    let attempts = 0;
    while (inMountainLakeSector(angle) && attempts < 24) {
      angle = next() * Math.PI * 2;
      attempts += 1;
    }
    const radius = backdrop
      ? span(next, NORDIC_WORLD.mountain.backdropRadiusMin, NORDIC_WORLD.mountain.backdropRadiusMax)
      : span(next, NORDIC_WORLD.mountain.minRadius, NORDIC_WORLD.mountain.maxRadius);
    const height = backdrop
      ? span(next, NORDIC_WORLD.mountain.backdropHeightMin, NORDIC_WORLD.mountain.backdropHeightMax)
      : span(next, NORDIC_WORLD.mountain.heightMin, NORDIC_WORLD.mountain.heightMax);
    const width = backdrop
      ? span(next, NORDIC_WORLD.mountain.backdropWidthMin, NORDIC_WORLD.mountain.backdropWidthMax)
      : span(next, NORDIC_WORLD.mountain.widthMin, NORDIC_WORLD.mountain.widthMax);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const snowFraction = span(
      next,
      NORDIC_WORLD.mountain.snowFractionMin,
      NORDIC_WORLD.mountain.snowFractionMax,
    );
    items.push({
      position: [x, TABLE.floorY + height / 2, z],
      scale: [width, height, width],
      rotation: next() * Math.PI * 2,
      seed: next(),
      snowLine: TABLE.floorY + height * snowFraction,
    });
  };

  while (items.length < counts.mountains + counts.backdropPeaks && guard < 400) {
    guard += 1;
    pushPeak(items.length < counts.backdropPeaks);
  }
  return items;
}

/** Pine trees scattered in a ring, kept clear of the table, lake, and village. */
export function createTreeInstances(
  tier: NordicTier,
  seed: number = NORDIC_WORLD.seed,
): ScatterInstance[] {
  const counts = getNordicCounts(tier);
  const next = createSampler(seed + 2);
  const items: ScatterInstance[] = [];
  let guard = 0;

  while (items.length < counts.trees && guard < counts.trees * 30) {
    guard += 1;
    const angle = next() * Math.PI * 2;
    const radius = span(next, NORDIC_WORLD.trees.minRadius, NORDIC_WORLD.trees.maxRadius);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (inTable(x, z) || inLake(x, z, 0.7) || inVillage(x, z, 0.5) || inBrazier(x, z)) {
      continue;
    }
    items.push({
      x,
      z,
      scale: span(next, 0.6, 1.35),
      rotation: next() * Math.PI * 2,
      seed: next(),
    });
  }
  return items;
}

/** Boulders scattered closer to the arena, clear of the lake/village/table. */
export function createRockInstances(
  tier: NordicTier,
  seed: number = NORDIC_WORLD.seed,
): RockInstance[] {
  const counts = getNordicCounts(tier);
  const next = createSampler(seed + 3);
  const items: RockInstance[] = [];
  let guard = 0;

  while (items.length < counts.rocks && guard < counts.rocks * 30) {
    guard += 1;
    const angle = next() * Math.PI * 2;
    const radius = span(next, NORDIC_WORLD.rocks.minRadius, NORDIC_WORLD.rocks.maxRadius);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (inTable(x, z) || inLake(x, z, 0.6) || inVillage(x, z, 0.4) || inBrazier(x, z)) {
      continue;
    }
    items.push({
      x,
      z,
      scaleX: span(next, 0.14, 0.3),
      scaleY: span(next, 0.1, 0.22),
      scaleZ: span(next, 0.14, 0.3),
      rotation: next() * Math.PI * 2,
      seed: next(),
    });
  }
  return items;
}

/**
 * Viking village at the lake shore: one great hall + three longhouses + two
 * huts facing the center, a palisade arc open toward the lake, a plank dock,
 * and a moored longship.
 */
export function createVillageLayout(
  tier: NordicTier,
  seed: number = NORDIC_WORLD.seed,
): VillageLayout {
  const counts = getNordicCounts(tier);
  const next = createSampler(seed + 4);
  const center = NORDIC_WORLD.village.center;
  const toLake = NORDIC_WORLD.village.lakeDirection;

  const houses: HousePlacement[] = [
    { x: 0, z: 0, rotation: 0, scale: 1, seed: next(), windows: 1 },
  ];
  const houseAngles = [-0.9, 0.35, 1.55];
  for (const angle of houseAngles) {
    const radius = span(next, 1.05, 1.45);
    houses.push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      rotation: angle + Math.PI,
      scale: span(next, 0.68, 0.8),
      seed: next(),
      windows: 1,
    });
  }
  const hutAngles = [2.6, -1.7];
  for (const angle of hutAngles) {
    const radius = span(next, 1.15, 1.55);
    houses.push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      rotation: angle + Math.PI,
      scale: span(next, 0.48, 0.56),
      seed: next(),
      windows: 0,
    });
  }
  for (const house of houses) {
    house.x += center[0];
    house.z += center[2];
    house.rotation += next() * 0.2 - 0.1;
  }

  // Palisade arc: posts around the village, skipping the lake-facing gap.
  const palisadeRadius = NORDIC_WORLD.village.radius + 0.12;
  const palisade: { x: number; z: number }[] = [];
  const step = (Math.PI * 2) / 48;
  for (let i = 0; i < 48 && palisade.length < counts.palisade; i += 1) {
    const angle = i * step + next() * 0.02;
    let delta = Math.abs(angle - toLake) % (Math.PI * 2);
    if (delta > Math.PI) {
      delta = Math.PI * 2 - delta;
    }
    if (delta < 0.95) {
      continue;
    }
    palisade.push({
      x: center[0] + Math.cos(angle) * palisadeRadius,
      z: center[2] + Math.sin(angle) * palisadeRadius,
    });
  }

  const dock: { x: number; z: number; rotation: number }[] = [];
  for (let i = 0; i < 3; i += 1) {
    const radius = 1.75 + i * 0.42;
    dock.push({
      x: center[0] + Math.cos(toLake) * radius,
      z: center[2] + Math.sin(toLake) * radius,
      rotation: toLake,
    });
  }

  const shipRadius = 2.95;
  return {
    houses,
    palisade,
    dock,
    ship: {
      x: center[0] + Math.cos(toLake) * shipRadius,
      z: center[2] + Math.sin(toLake) * shipRadius,
      rotation: toLake + Math.PI,
    },
  };
}

/** Fixed corner braziers framing the arena (always four; lights tier down). */
export function createBrazierLayout(): ReadonlyArray<{
  position: readonly [number, number, number];
}> {
  return NORDIC_WORLD.braziers;
}

/**
 * Chimney-smoke seeds: `smokeStreams` chimneys (the largest houses) each
 * emitting `smokePerStream` puffs. Per-puff base position is the chimney top.
 */
export function createSmokeSeeds(
  tier: NordicTier,
  village: VillageLayout,
  seed: number = NORDIC_WORLD.seed,
): SmokeSeeds {
  const counts = getNordicCounts(tier);
  const next = createSampler(seed + 5);
  const [, wallH] = NORDIC_WORLD.village.wallBox;
  const [, roofH] = NORDIC_WORLD.village.roofCone;
  const roofScaleY = NORDIC_WORLD.village.roofScale[1];
  const chimneys = [...village.houses]
    .sort((a, b) => b.scale - a.scale)
    .slice(0, counts.smokeStreams);
  const count = chimneys.length * counts.smokePerStream;
  const seeds: SmokeSeeds = {
    count,
    x: new Float32Array(count),
    y: new Float32Array(count),
    z: new Float32Array(count),
    phase: new Float32Array(count),
    seed: new Float32Array(count),
  };

  for (let stream = 0; stream < chimneys.length; stream += 1) {
    const house = chimneys[stream];
    const apexY = TABLE.floorY + (wallH + roofH * roofScaleY) * house.scale;
    for (let puff = 0; puff < counts.smokePerStream; puff += 1) {
      const index = stream * counts.smokePerStream + puff;
      seeds.x[index] = house.x;
      seeds.y[index] = apexY;
      seeds.z[index] = house.z;
      seeds.phase[index] = puff / counts.smokePerStream;
      seeds.seed[index] = next();
    }
  }
  return seeds;
}

/** Deterministic firefly spawn table near the village and lake shore. */
export function createFireflySeeds(
  tier: NordicTier,
  seed: number = NORDIC_WORLD.seed,
): FireflySeeds {
  const counts = getNordicCounts(tier);
  const next = createSampler(seed + 6);
  const seeds: FireflySeeds = {
    count: counts.fireflies,
    x0: new Float32Array(counts.fireflies),
    y0: new Float32Array(counts.fireflies),
    z0: new Float32Array(counts.fireflies),
    phase: new Float32Array(counts.fireflies),
    freq: new Float32Array(counts.fireflies),
    amp: new Float32Array(counts.fireflies),
  };

  for (let index = 0; index < counts.fireflies; index += 1) {
    const angle = next() * Math.PI * 2;
    const radius = Math.sqrt(next()) * NORDIC_WORLD.fireflies.radius;
    seeds.x0[index] = NORDIC_WORLD.fireflies.center[0] + Math.cos(angle) * radius;
    seeds.z0[index] = NORDIC_WORLD.fireflies.center[2] + Math.sin(angle) * radius;
    seeds.y0[index] = span(next, NORDIC_WORLD.fireflies.minY, NORDIC_WORLD.fireflies.maxY);
    seeds.phase[index] = next() * Math.PI * 2;
    seeds.freq[index] = span(next, NORDIC_WORLD.fireflies.freqMin, NORDIC_WORLD.fireflies.freqMax);
    seeds.amp[index] = span(next, NORDIC_WORLD.fireflies.driftMin, NORDIC_WORLD.fireflies.driftMax);
  }
  return seeds;
}

/**
 * Writes firefly `index`'s position for `elapsedSeconds` of wind time into
 * `positions` at `offset` (allocation-free; `positions` is the live points
 * geometry attribute array).
 */
export function sampleFireflyPosition(
  elapsedSeconds: number,
  seeds: FireflySeeds,
  index: number,
  positions: Float32Array,
  offset: number,
): void {
  const phase = seeds.phase[index];
  const freq = seeds.freq[index];
  const amp = seeds.amp[index];
  positions[offset] = seeds.x0[index] + Math.sin(elapsedSeconds * freq + phase) * amp;
  positions[offset + 1] =
    seeds.y0[index] + Math.sin(elapsedSeconds * freq * 0.55 + phase * 1.7) * amp * 0.55;
  positions[offset + 2] = seeds.z0[index] + Math.cos(elapsedSeconds * freq * 0.8 + phase) * amp;
}

export const CLOUD_PUFFS: { offset: [number, number, number]; radius: number }[] = [
  { offset: [-0.65, 0, 0], radius: 0.72 },
  { offset: [0, 0.18, 0], radius: 0.95 },
  { offset: [0.75, 0, 0], radius: 0.65 },
];

export const CLOUD_CLUSTERS: { position: [number, number, number]; scale: number }[] = [
  { position: [17, 7.5, -11], scale: 1 },
  { position: [23, 8.6, 5], scale: 1.25 },
  { position: [11, 8.2, 13], scale: 0.9 },
  { position: [31, 9.4, -3], scale: 1.4 },
];

export function getCloudClusterCount(tier: NordicTier): number {
  return tier === 'high' ? CLOUD_CLUSTERS.length : 2;
}

export { resolveNordicTier };
