import { TABLE } from '../game/tuning';
import { createRngState, nextRandom } from '../game/rng';
import type { NordicTier } from './nordicShaders';
import { NORDIC_PALETTE, resolveNordicTier } from './nordicShaders';

/**
 * [B-01] Nordic miniature world layout (`TASK-021`, reworked `TASK-021B`,
 * render-only).
 *
 * Deterministic, seeded placement data for the toy-scale Nordic diorama that
 * surrounds the giant's table. `TASK-021B` reworks the flat stone floor into
 * an **elevated biome terrain**: pure samplers (`sampleTerrainHeight`,
 * `sampleTerrainBiome`) derive height and surface color from seeded value
 * noise — flat only under the arena, rolling grass (subtle forest/sand
 * variation) all the way to the horizon, with the
 * lake pressed into a depression (so the water surface can never clip) and a
 * flattened village plateau. Every placement function reports horizontal
 * positions only; `NordicWorld.tsx` samples terrain height per object. Pure
 * math and typed arrays only — no Three.js, React, or DOM — and the same seed
 * always yields the same world.
 */

export const TERRAIN_MESH = {
  /** Terrain grid size (square, centered on the origin). */
  size: 36,
  /** Spacing between terrain vertices; shared by mesh + path sampling. */
  step: 1.5,
} as const;

export const NORDIC_WORLD = {
  seed: 20261221,
  tiers: {
    high: {
      heroPeaks: 1,
      mountains: 12,
      backdropPeaks: 3,
      forestClusters: 5,
      treesPerClusterMax: 10,
      singleTrees: 8,
      rocks: 22,
      palisade: 22,
      fireflies: 24,
      smokeStreams: 3,
      smokePerStream: 14,
      tufts: 220,
      flowers: 60,
      bushes: 26,
      vegRocks: 20,
    },
    low: {
      heroPeaks: 1,
      mountains: 8,
      backdropPeaks: 2,
      forestClusters: 3,
      treesPerClusterMax: 8,
      singleTrees: 4,
      rocks: 12,
      palisade: 12,
      fireflies: 8,
      smokeStreams: 2,
      smokePerStream: 10,
      tufts: 90,
      flowers: 24,
      bushes: 12,
      vegRocks: 8,
    },
  } as Readonly<Record<NordicTier, NordicCounts>>,
  /** Terrain shaping (heights are relative to the flat play level). */
  terrain: {
    /** Radius of the guaranteed-flat arena plateau under the table. */
    flatRadius: 4.5,
    /** Radius at which the outer rim reaches its full height. */
    rimRadius: 24,
    /** Outer rim elevation (the mountains stand on this). */
    rimHeight: 2.4,
    /** Rolling hill amplitude between the arena and the rim. */
    hillHeight: 1.6,
    /** Hill noise spatial scale. */
    hillScale: 0.1,
    /** How far the lakebed is pressed below the play level. */
    lakeDepth: 0.14,
    /** Terrain fades to play level between these radii (no edge cliff). */
    edgeFadeStart: 32,
    edgeFadeEnd: 36,
  },
  mountain: {
    // TASK-022C: wide-based jagged pyramidal peaks — mountains may overlap each
    // other (continuous rugged range) but never trees or structures. Colour is
    // terrain grass green on the lower slopes fading to white snow above.
    minRadius: 10.5,
    maxRadius: 14.5,
    backdropRadiusMin: 15.0,
    backdropRadiusMax: 19.5,
    heightMin: 4.2,
    heightMax: 6.6,
    backdropHeightMin: 7.4,
    backdropHeightMax: 10.2,
    widthMin: 5.5,
    widthMax: 8.0,
    backdropWidthMin: 8.0,
    backdropWidthMax: 11.5,
    /** Height fraction where the grass green fades into white snow. */
    snowFractionMin: 0.2,
    snowFractionMax: 0.34,
    /** Keep-out radius around the arena/camera orbit (footprint edge). */
    orbitKeepOut: 5.8,
    /** Clearance added beyond half-width for structures / trees. */
    structureMargin: 1.5,
    heroPeak: {
      // Fixed prominent peak, screen-left of the default view (the camera
      // looks toward +X, so screen-left is the -Z side).
      angle: -1.12,
      radius: 12.8,
      height: 8.4,
      width: 8.5,
      snowFraction: 0.26,
    },
    /** Lake azimuth (radians) and the exclusion span kept open for the bay. */
    lakeAzimuth: Math.atan2(2.6, 11.6),
    lakeExclusionSpan: 0.7,
  },
  lake: {
    center: [11.6, 0, 2.6] as const,
    radius: 3.05,
    waterY: TABLE.floorY + 0.035,
  },
  village: {
    center: [8.0, 0, -1.2] as const,
    radius: 1.7,
    /** Village plateau flattening radii (full inside, none outside). */
    flattenInner: 1.9,
    flattenOuter: 2.9,
    /** House base wall box (scaled per house). */
    wallBox: [0.95, 0.34, 0.44] as const,
    /** Roof height above the wall top. */
    roofHeight: 0.3,
    roofOverhang: 0.055,
    /** Stone chimney (house-local coords; shared by geometry + shader + smoke). */
    chimney: {
      x: 0.27,
      z: 0.1,
      baseY: 0.21,
      width: 0.13,
      depth: 0.13,
      height: 0.34,
      capHeight: 0.04,
      capOverhang: 0.025,
    },
    /** Direction from village center to the lake (radians). */
    lakeDirection: Math.atan2(2.6 - -1.2, 11.6 - 8.0),
  },
  trees: { minRadius: 5.5, maxRadius: 11.6, clusterMin: 1.3, clusterMax: 2.2 },
  rocks: { minRadius: 4.8, maxRadius: 11.5 },
  fireflies: {
    center: [9.8, 0, 0.7] as const,
    radius: 3.2,
    minY: 0.15,
    maxY: 1.5,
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
  heroPeaks: number;
  mountains: number;
  backdropPeaks: number;
  forestClusters: number;
  treesPerClusterMax: number;
  singleTrees: number;
  rocks: number;
  palisade: number;
  fireflies: number;
  smokeStreams: number;
  smokePerStream: number;
  tufts: number;
  flowers: number;
  bushes: number;
  vegRocks: number;
}

export interface MountainInstance {
  x: number;
  z: number;
  /** Peak width at the base (world units). */
  width: number;
  /** Peak height above its terrain base (world units). */
  height: number;
  rotation: number;
  seed: number;
  /** Height fraction where the grass-green lower slope fades to white snow. */
  snowFraction: number;
  /** True for the fixed prominent hero peak on the left of the view. */
  hero: boolean;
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
  z: Float32Array;
  /** Chimney-top rise above the house's terrain base. */
  rise: Float32Array;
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

export interface PathPoint {
  x: number;
  z: number;
  y: number;
}

export interface VegetationLayout {
  /** Grass tufts (grass biome, wind-sway). */
  tufts: ScatterInstance[];
  /** Alpine flowers (grass biome). */
  flowers: ScatterInstance[];
  /** Low bushes (grass/forest zones). */
  bushes: ScatterInstance[];
  /** Small scattered stones (grass accents). */
  rocks: RockInstance[];
}

// ---------------------------------------------------------------------------
// Deterministic value noise (self-contained; mirrors the texture hash style).
// ---------------------------------------------------------------------------

function hash2(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smooth01(value: number): number {
  return value * value * (3 - 2 * value);
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return smooth01(t);
}

function valueNoise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = smooth01(x - xi);
  const zf = smooth01(z - zi);
  const a = hash2(xi, zi);
  const b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1);
  const d = hash2(xi + 1, zi + 1);
  return a + (b - a) * xf + (c - a) * zf + (a - b - c + d) * xf * zf;
}

function fbm2(x: number, z: number, octaves: number): number {
  let value = 0;
  let amplitude = 0.5;
  let fx = x;
  let fz = z;
  for (let i = 0; i < octaves; i += 1) {
    value += amplitude * valueNoise(fx, fz);
    fx = fx * 2.03 + 17.1;
    fz = fz * 2.03 + 9.2;
    amplitude *= 0.5;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Terrain: elevation + biomes (the TASK-021B "world is too flat" fix).
// ---------------------------------------------------------------------------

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

/** Raw elevation (rim + hills − lake) before the village flattening. */
function rawTerrainHeight(x: number, z: number, r: number): number {
  const terrain = NORDIC_WORLD.terrain;
  const rim = smoothstep(terrain.flatRadius, terrain.rimRadius, r) * terrain.rimHeight;
  const hillMask = smoothstep(terrain.flatRadius, terrain.flatRadius + 5, r);
  const hills =
    fbm2(x * terrain.hillScale + 7.3, z * terrain.hillScale + 2.9, 3) *
    terrain.hillHeight *
    hillMask;
  const lakeD = Math.hypot(x - NORDIC_WORLD.lake.center[0], z - NORDIC_WORLD.lake.center[2]);
  // The lake is a true basin: its drop cancels the surrounding terrain and
  // presses the bed below the water level so the surface can never clip.
  const cancel = smoothstep(NORDIC_WORLD.lake.radius + 1.8, NORDIC_WORLD.lake.radius, lakeD);
  const drop = (rim + hills + terrain.lakeDepth) * cancel;
  let height = rim + hills - drop;
  height *= 1 - smoothstep(terrain.edgeFadeStart, terrain.edgeFadeEnd, r);
  return height;
}

/** Village plateau level (fixed at module init; the village always sits flat). */
const VILLAGE_GROUND = rawTerrainHeight(
  NORDIC_WORLD.village.center[0],
  NORDIC_WORLD.village.center[2],
  Math.hypot(NORDIC_WORLD.village.center[0], NORDIC_WORLD.village.center[2]),
);

/**
 * Terrain elevation relative to the flat play level: 0 under the arena,
 * rolling hills beyond, rising rim toward the mountains, a depressed lakebed,
 * and a flattened village plateau. World Y is `TABLE.floorY + height`.
 */
export function sampleTerrainHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r <= NORDIC_WORLD.terrain.flatRadius) {
    return 0;
  }
  const raw = rawTerrainHeight(x, z, r);
  const village = NORDIC_WORLD.village;
  const vd = Math.hypot(x - village.center[0], z - village.center[2]);
  const flatten = 1 - smoothstep(village.flattenInner, village.flattenOuter, vd);
  return raw + (VILLAGE_GROUND - raw) * flatten;
}

/**
 * Height of the rendered terrain mesh at (x, z): interpolation over the same
 * grid triangles as `createTerrainGeometry`. TASK-024: the dirt path samples
 * this (not the analytic field) so the coarser terrain mesh can never rise
 * above the ribbon and swallow it.
 */
export function sampleTerrainMeshHeight(x: number, z: number): number {
  const { size, step } = TERRAIN_MESH;
  const cells = Math.round((size * 2) / step);
  const gx = Math.min(cells - 1e-6, Math.max(0, (x + size) / step));
  const gz = Math.min(cells - 1e-6, Math.max(0, (z + size) / step));
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const x0 = -size + ix * step;
  const z0 = -size + iz * step;
  const x1 = Math.min(size, x0 + step);
  const z1 = Math.min(size, z0 + step);
  const h00 = sampleTerrainHeight(x0, z0);
  const h10 = sampleTerrainHeight(x1, z0);
  const h01 = sampleTerrainHeight(x0, z1);
  const h11 = sampleTerrainHeight(x1, z1);
  // createTerrainGeometry splits cells along the (x1, z1) diagonal:
  // triangle (a, c, b) covers fx + fz <= 1, triangle (b, c, d) the rest.
  if (fx + fz <= 1) {
    return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
  }
  return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
}

/** Approximate slope magnitude (for ground-clutter placement). */
export function sampleTerrainSlope(x: number, z: number): number {
  const step = 0.35;
  const dx = sampleTerrainHeight(x + step, z) - sampleTerrainHeight(x - step, z);
  const dz = sampleTerrainHeight(x, z + step) - sampleTerrainHeight(x, z - step);
  return Math.hypot(dx, dz) / (2 * step);
}

// TASK-022C: the terrain grass palette is the single source of green — the
// mountain shader picks the same entries (NORDIC_PALETTE.grassA/grassB) so
// the slopes match the grass floor exactly.
export const BIOME_GRASS_A: [number, number, number] = [NORDIC_PALETTE.grassA[0], NORDIC_PALETTE.grassA[1], NORDIC_PALETTE.grassA[2]];
export const BIOME_GRASS_B: [number, number, number] = [NORDIC_PALETTE.grassB[0], NORDIC_PALETTE.grassB[1], NORDIC_PALETTE.grassB[2]];
const BIOME_GRASS_FOREST: [number, number, number] = [0.24, 0.47, 0.26];
const BIOME_SAND: [number, number, number] = [0.78, 0.71, 0.54];
const BIOME_LAKEBED_A: [number, number, number] = [0.18, 0.42, 0.45];
const BIOME_LAKEBED_B: [number, number, number] = [0.13, 0.3, 0.34];

function lerpColor(
  out: [number, number, number],
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): void {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
}

/**
 * Surface color for the terrain at (x, z): normal grass to the horizon
 * (TASK-024: no elevation/slope rock or snow gradient), with subtle grass-tone
 * and forest-floor variation, sand ringing the lake shore, and a water-colored
 * lakebed. Writes into `out` (0..1 RGB, pre-lighting base colors).
 */
export function sampleTerrainBiome(
  x: number,
  z: number,
  out: [number, number, number],
): void {
  const lake = NORDIC_WORLD.lake;
  const lakeD = Math.hypot(x - lake.center[0], z - lake.center[2]);
  if (lakeD <= lake.radius + 0.05) {
    // Depressed lakebed, painted water-colored so nothing can ever clip.
    const depth = lakeD / lake.radius;
    lerpColor(out, BIOME_LAKEBED_A, BIOME_LAKEBED_B, depth);
    return;
  }

  const n1 = fbm2(x * 0.31 + 1.7, z * 0.31 + 4.1, 2);
  const forest = fbm2(x * 0.22 + 21.0, z * 0.22 + 7.0, 2);

  // Grass everywhere (lowlands, hills, and the outer rim alike).
  lerpColor(out, BIOME_GRASS_A, BIOME_GRASS_B, n1);
  if (forest > 0.55) {
    lerpColor(out, out, BIOME_GRASS_FOREST, smoothstep(0.55, 0.8, forest) * 0.7);
  }

  // Sand ring hugging the lake shore.
  const sand = 1 - smoothstep(lake.radius + 0.25, lake.radius + 1.15, lakeD);
  if (sand > 0) {
    lerpColor(out, out, BIOME_SAND, sand);
  }
}

// ---------------------------------------------------------------------------
// Layout generators
// ---------------------------------------------------------------------------

export function getNordicCounts(tier: NordicTier): NordicCounts {
  return NORDIC_WORLD.tiers[tier];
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

function inMountainLakeSector(angle: number): boolean {
  const azimuth = NORDIC_WORLD.mountain.lakeAzimuth;
  const halfSpan = NORDIC_WORLD.mountain.lakeExclusionSpan / 2;
  let delta = Math.abs(angle - azimuth) % (Math.PI * 2);
  if (delta > Math.PI) {
    delta = Math.PI * 2 - delta;
  }
  return delta < halfSpan;
}

/**
 * True when a peak footprint centered at (x, z) with base `width` would clip
 * the arena orbit, a torch tower, the village, the lake/dock/longship, or the
 * dirt path (TASK-022C: mountains may overlap EACH OTHER but never structures).
 */
function mountainHitsStructure(x: number, z: number, width: number): boolean {
  const half = width / 2;
  if (Math.hypot(x, z) - half < NORDIC_WORLD.mountain.orbitKeepOut) {
    return true;
  }
  for (const brazier of NORDIC_WORLD.braziers) {
    if (
      Math.hypot(x - brazier.position[0], z - brazier.position[2]) <
      half + NORDIC_WORLD.mountain.structureMargin
    ) {
      return true;
    }
  }
  const village = NORDIC_WORLD.village;
  if (Math.hypot(x - village.center[0], z - village.center[2]) < half + village.radius + 1.0) {
    return true;
  }
  const lake = NORDIC_WORLD.lake;
  if (Math.hypot(x - lake.center[0], z - lake.center[2]) < half + lake.radius + 0.6) {
    return true;
  }
  for (const point of createPathPoints()) {
    if (Math.hypot(x - point.x, z - point.z) < half + 0.5) {
      return true;
    }
  }
  return false;
}

/**
 * Jagged pyramidal peaks closing the horizon (TASK-022B/022C): one fixed hero
 * peak on the left of the default view, a front ring of wide-based regular
 * peaks, and taller backdrop peaks behind. Peaks may overlap one another for
 * a continuous rugged range, but every footprint is kept clear of the lake
 * sector, the arena orbit, the torch towers, the village, the lake, and the
 * path.
 */
export function createMountainInstances(
  tier: NordicTier,
  seed: number = NORDIC_WORLD.seed,
): MountainInstance[] {
  const counts = getNordicCounts(tier);
  const next = createSampler(seed + 1);
  const items: MountainInstance[] = [];
  const mountain = NORDIC_WORLD.mountain;
  let guard = 0;

  // Fixed prominent hero peak (screen-left of the default camera).
  const hero = mountain.heroPeak;
  for (let i = 0; i < counts.heroPeaks; i += 1) {
    items.push({
      x: Math.cos(hero.angle) * hero.radius,
      z: Math.sin(hero.angle) * hero.radius,
      width: hero.width,
      height: hero.height,
      rotation: next() * Math.PI * 2,
      seed: next(),
      snowFraction: hero.snowFraction,
      hero: true,
    });
  }

  const total = counts.mountains + counts.backdropPeaks + counts.heroPeaks;

  const pushPeak = (backdrop: boolean) => {
    let placed = false;
    for (let attempt = 0; attempt < 64 && !placed; attempt += 1) {
      const angle = next() * Math.PI * 2;
      if (inMountainLakeSector(angle)) {
        continue;
      }
      const radius = backdrop
        ? span(next, mountain.backdropRadiusMin, mountain.backdropRadiusMax)
        : span(next, mountain.minRadius, mountain.maxRadius);
      const height = backdrop
        ? span(next, mountain.backdropHeightMin, mountain.backdropHeightMax)
        : span(next, mountain.heightMin, mountain.heightMax);
      const width = backdrop
        ? span(next, mountain.backdropWidthMin, mountain.backdropWidthMax)
        : span(next, mountain.widthMin, mountain.widthMax);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      // Overlapping other peaks is fine; clipping structures is not.
      if (mountainHitsStructure(x, z, width)) {
        continue;
      }
      items.push({
        x,
        z,
        width,
        height,
        rotation: next() * Math.PI * 2,
        seed: next(),
        snowFraction: span(next, mountain.snowFractionMin, mountain.snowFractionMax),
        hero: false,
      });
      placed = true;
    }
  };

  while (items.length < total && guard < 600) {
    guard += 1;
    const backdrop = items.length >= counts.heroPeaks + counts.mountains;
    pushPeak(backdrop);
  }
  return items;
}

/** True when (x, z) sits inside a mountain's footprint (plus margin). */
function nearMountain(
  x: number,
  z: number,
  mountains: readonly MountainInstance[],
  margin: number,
): boolean {
  return mountains.some(
    (mountain) => Math.hypot(x - mountain.x, z - mountain.z) < mountain.width / 2 + margin,
  );
}

/** True when (x, z) lies inside the dirt-path corridor (TASK-024). */
function nearPath(
  x: number,
  z: number,
  path: readonly PathPoint[],
  margin: number,
): boolean {
  return path.some((point) => Math.hypot(x - point.x, z - point.z) < margin);
}

/**
 * Forest zones: trees cluster around seeded grove centers (plus a few lone
 * trees), kept clear of the table, lake, village, braziers, the path corridor,
 * and the mountain footprints (TASK-022: no more trees swallowed by rock).
 */
export function createTreeInstances(
  tier: NordicTier,
  seed: number = NORDIC_WORLD.seed,
): ScatterInstance[] {
  const counts = getNordicCounts(tier);
  const mountains = createMountainInstances(tier, seed);
  const path = createPathPoints();
  const next = createSampler(seed + 2);
  const items: ScatterInstance[] = [];
  let guard = 0;

  const pushTree = (x: number, z: number) => {
    if (
      inTable(x, z) ||
      inLake(x, z, 0.9) ||
      inVillage(x, z, 0.6) ||
      inBrazier(x, z) ||
      nearPath(x, z, path, 0.55) ||
      nearMountain(x, z, mountains, 0.6)
    ) {
      return;
    }
    items.push({
      x,
      z,
      scale: span(next, 0.6, 1.5),
      rotation: next() * Math.PI * 2,
      seed: next(),
    });
  };

  // Grove clusters.
  let clusters = 0;
  while (clusters < counts.forestClusters && guard < counts.forestClusters * 30) {
    guard += 1;
    const angle = next() * Math.PI * 2;
    const radius = span(next, NORDIC_WORLD.trees.minRadius, NORDIC_WORLD.trees.maxRadius);
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    if (
      inLake(cx, cz, 1.6) ||
      inVillage(cx, cz, 1.2) ||
      inBrazier(cx, cz) ||
      nearPath(cx, cz, path, 0.8) ||
      nearMountain(cx, cz, mountains, 0.9)
    ) {
      continue;
    }
    const count = span(next, 5, counts.treesPerClusterMax);
    for (let i = 0; i < count; i += 1) {
      const treeAngle = next() * Math.PI * 2;
      const treeDist =
        Math.sqrt(next()) * span(next, NORDIC_WORLD.trees.clusterMin, NORDIC_WORLD.trees.clusterMax);
      pushTree(cx + Math.cos(treeAngle) * treeDist, cz + Math.sin(treeAngle) * treeDist);
    }
    clusters += 1;
  }

  // Lone trees scattered for natural breaks.
  guard = 0;
  while (items.length < counts.forestClusters * 6 + counts.singleTrees && guard < 600) {
    guard += 1;
    const angle = next() * Math.PI * 2;
    const radius = span(next, NORDIC_WORLD.trees.minRadius, NORDIC_WORLD.trees.maxRadius);
    pushTree(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  return items;
}

/** Boulders scattered closer to the arena, clear of the lake/village/table. */
export function createRockInstances(
  tier: NordicTier,
  seed: number = NORDIC_WORLD.seed,
): RockInstance[] {
  const counts = getNordicCounts(tier);
  const mountains = createMountainInstances(tier, seed);
  const path = createPathPoints();
  const next = createSampler(seed + 3);
  const items: RockInstance[] = [];
  let guard = 0;

  while (items.length < counts.rocks && guard < counts.rocks * 30) {
    guard += 1;
    const angle = next() * Math.PI * 2;
    const radius = span(next, NORDIC_WORLD.rocks.minRadius, NORDIC_WORLD.rocks.maxRadius);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (
      inTable(x, z) ||
      inLake(x, z, 0.6) ||
      inVillage(x, z, 0.4) ||
      inBrazier(x, z) ||
      nearPath(x, z, path, 0.35) ||
      nearMountain(x, z, mountains, 0.5)
    ) {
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
 * Biome-aware ground clutter (TASK-022): grass tufts and alpine flowers on
 * the grass lowlands, low bushes in grass/forest zones, and small accent
 * stones — everything terrain-sampled by the component and kept clear of the
 * lake, village, table, braziers, path corridor, and mountain footprints.
 */
export function createVegetationInstances(
  tier: NordicTier,
  seed: number = NORDIC_WORLD.seed,
): VegetationLayout {
  const counts = getNordicCounts(tier);
  const mountains = createMountainInstances(tier, seed);
  const path = createPathPoints();
  const next = createSampler(seed + 7);
  const layout: VegetationLayout = { tufts: [], flowers: [], bushes: [], rocks: [] };
  const biome: [number, number, number] = [0, 0, 0];
  let guard = 0;

  const candidate = (
    minRadius: number,
    maxRadius: number,
  ): [number, number, number, number, number] | null => {
    const angle = next() * Math.PI * 2;
    const radius = span(next, minRadius, maxRadius);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (
      inTable(x, z) ||
      inLake(x, z, 0.7) ||
      inVillage(x, z, 0.7) ||
      inBrazier(x, z) ||
      nearPath(x, z, path, 0.32) ||
      nearMountain(x, z, mountains, 0.5)
    ) {
      return null;
    }
    sampleTerrainBiome(x, z, biome);
    const height = sampleTerrainHeight(x, z);
    const slope = sampleTerrainSlope(x, z);
    const grassy = biome[1] > biome[0] && biome[1] > biome[2];
    const rocky = biome[2] >= biome[1];
    return [x, z, height, slope, grassy ? 1 : rocky ? 2 : 0];
  };

  const total =
    counts.tufts + counts.flowers + counts.bushes + counts.vegRocks;
  while (guard < total * 40) {
    guard += 1;
    const wantsTuft = layout.tufts.length < counts.tufts;
    const wantsFlower = !wantsTuft && layout.flowers.length < counts.flowers;
    const wantsBush = !wantsTuft && !wantsFlower && layout.bushes.length < counts.bushes;
    const wantsRock = layout.rocks.length < counts.vegRocks;
    if (!wantsTuft && !wantsFlower && !wantsBush && !wantsRock) {
      break;
    }
    const spot = candidate(3.2, 11.2);
    if (!spot) {
      continue;
    }
    const [x, z, height, slope, kind] = spot;
    if (wantsRock) {
      // Stones prefer rocky ground but accent grass too.
      if (kind === 2 || (kind === 1 && next() > 0.7)) {
        layout.rocks.push({
          x,
          z,
          scaleX: span(next, 0.08, 0.2),
          scaleY: span(next, 0.06, 0.14),
          scaleZ: span(next, 0.08, 0.2),
          rotation: next() * Math.PI * 2,
          seed: next(),
        });
      }
      continue;
    }
    if (kind !== 1 || height > 2.4 || slope > 0.45) {
      continue; // tufts/flowers/bushes only on gentle grass
    }
    if (wantsTuft) {
      layout.tufts.push({
        x,
        z,
        scale: span(next, 0.6, 1.5),
        rotation: next() * Math.PI * 2,
        seed: next(),
      });
    } else if (wantsFlower) {
      layout.flowers.push({
        x,
        z,
        scale: span(next, 0.7, 1.3),
        rotation: next() * Math.PI * 2,
        seed: next(),
      });
    } else if (wantsBush && next() > 0.35) {
      layout.bushes.push({
        x,
        z,
        scale: span(next, 0.7, 1.6),
        rotation: next() * Math.PI * 2,
        seed: next(),
      });
    }
  }
  return layout;
}

/**
 * Viking village at the lake shore: one great hall + three longhouses + two
 * huts facing the center, a palisade arc open toward the lake, a plank dock,
 * and a moored longship. Horizontal positions only — the component samples
 * the terrain height under every house/post.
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
      // Y rotation: local +X must point along the radial `toLake` vector.
      rotation: -toLake,
    });
  }

  // Moored broadside at the end of the dock: local +X runs along the shore
  // tangent, local +Z faces the village/dock.
  const shipRadius = 2.95;
  return {
    houses,
    palisade,
    dock,
    ship: {
      x: center[0] + Math.cos(toLake) * shipRadius,
      z: center[2] + Math.sin(toLake) * shipRadius,
      rotation: (3 * Math.PI) / 2 - toLake,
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
 * emitting `smokePerStream` puffs. `rise` is the chimney height above the
 * house's terrain base (the component adds the sampled terrain height).
 */
export function createSmokeSeeds(
  tier: NordicTier,
  village: VillageLayout,
  seed: number = NORDIC_WORLD.seed,
): SmokeSeeds {
  const counts = getNordicCounts(tier);
  const next = createSampler(seed + 5);
  const [, wallH] = NORDIC_WORLD.village.wallBox;
  const chimney = NORDIC_WORLD.village.chimney;
  // House instances sit at ground + wallH/2, so the chimney top above ground
  // is (wallH/2 + local top) scaled; puffs start at the actual chimney.
  const chimneyTopAboveGround = wallH / 2 + chimney.baseY + chimney.height + chimney.capHeight;
  const chimneys = [...village.houses]
    .sort((a, b) => b.scale - a.scale)
    .slice(0, counts.smokeStreams);
  const count = chimneys.length * counts.smokePerStream;
  const seeds: SmokeSeeds = {
    count,
    x: new Float32Array(count),
    z: new Float32Array(count),
    rise: new Float32Array(count),
    phase: new Float32Array(count),
    seed: new Float32Array(count),
  };

  for (let stream = 0; stream < chimneys.length; stream += 1) {
    const house = chimneys[stream];
    const cos = Math.cos(house.rotation);
    const sin = Math.sin(house.rotation);
    const offsetX = chimney.x * house.scale;
    const offsetZ = chimney.z * house.scale;
    for (let puff = 0; puff < counts.smokePerStream; puff += 1) {
      const index = stream * counts.smokePerStream + puff;
      seeds.x[index] = house.x + offsetX * cos + offsetZ * sin;
      seeds.z[index] = house.z - offsetX * sin + offsetZ * cos;
      seeds.rise[index] = chimneyTopAboveGround * house.scale;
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
 * geometry attribute array). `baseY` is the terrain level under the swarm.
 */
export function sampleFireflyPosition(
  elapsedSeconds: number,
  seeds: FireflySeeds,
  index: number,
  positions: Float32Array,
  offset: number,
  baseY: number,
): void {
  const phase = seeds.phase[index];
  const freq = seeds.freq[index];
  const amp = seeds.amp[index];
  positions[offset] = seeds.x0[index] + Math.sin(elapsedSeconds * freq + phase) * amp;
  positions[offset + 1] =
    baseY + seeds.y0[index] + Math.sin(elapsedSeconds * freq * 0.55 + phase * 1.7) * amp * 0.55;
  positions[offset + 2] = seeds.z0[index] + Math.cos(elapsedSeconds * freq * 0.8 + phase) * amp;
}

/**
 * Dirt path from the village gate toward the arena edge, sampled along the
 * terrain (the component builds a ribbon from these points).
 */
export function createPathPoints(): PathPoint[] {
  const center = NORDIC_WORLD.village.center;
  const end: [number, number] = [3.6, -0.55];
  const dirX = end[0] - center[0];
  const dirZ = end[1] - center[2];
  const length = Math.hypot(dirX, dirZ);
  const points: PathPoint[] = [];
  const segments = 26;
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const startT = 1.75 / length;
    const along = startT + t * (1 - startT);
    // Slight seeded wiggle for a worn-trail feel.
    const wiggle = (i === 0 || i === segments ? 0 : valueNoise(3.1 + t * 9.0, 7.7) - 0.5) * 0.22;
    const nx = -dirZ / length;
    const nz = dirX / length;
    const x = center[0] + dirX * along + nx * wiggle;
    const z = center[2] + dirZ * along + nz * wiggle;
    // TASK-024: follow the rendered terrain triangles and sit clearly above
    // them (the old analytic +0.03 was buried up to ~0.4 under the mesh).
    points.push({ x, z, y: sampleTerrainMeshHeight(x, z) + 0.08 });
  }
  return points;
}

export const CLOUD_PUFFS: { offset: [number, number, number]; radius: number }[] = [
  { offset: [-0.65, 0, 0], radius: 0.72 },
  { offset: [0, 0.18, 0], radius: 0.95 },
  { offset: [0.75, 0, 0], radius: 0.65 },
];

export const CLOUD_CLUSTERS: { position: [number, number, number]; scale: number }[] = [
  { position: [17, 9.5, -11], scale: 1 },
  { position: [23, 10.6, 5], scale: 1.25 },
  { position: [11, 10.2, 13], scale: 0.9 },
  { position: [31, 11.4, -3], scale: 1.4 },
];

export function getCloudClusterCount(tier: NordicTier): number {
  return tier === 'high' ? CLOUD_CLUSTERS.length : 2;
}

export { resolveNordicTier };
