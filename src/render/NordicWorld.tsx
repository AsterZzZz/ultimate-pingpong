import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Fog,
  InstancedBufferAttribute,
  MeshToonMaterial,
  Object3D,
  PointsMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import type {
  AmbientLight,
  DirectionalLight,
  Fog as FogType,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  PointLight,
  Points,
  ShaderMaterial,
} from 'three';
import { useUiStore } from '../app/store';
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import { TABLE } from '../game/tuning';
import {
  computeDayNightInto,
  DAY_NIGHT,
  getDayNightSnapshot,
} from './dayNight';
import {
  createFireMaterial,
  createHouseMaterial,
  createMountainMaterial,
  createSkyMaterial,
  createSmokeMaterial,
  createWaterMaterial,
  resolveNordicTier,
  syncLightUniforms,
  writeScalarUniform,
} from './nordicShaders';
import {
  CLOUD_CLUSTERS,
  CLOUD_PUFFS,
  createBrazierLayout,
  createFireflySeeds,
  createMountainInstances,
  createPathPoints,
  createRockInstances,
  createSmokeSeeds,
  createTreeInstances,
  createVillageLayout,
  getCloudClusterCount,
  getNordicCounts,
  NORDIC_WORLD,
  sampleFireflyPosition,
  sampleTerrainBiome,
  sampleTerrainHeight,
} from './nordicLayout';
import { getToonRamp, PAPER } from './toon';
import { applyFlagWindShader, applyGrassWindShader, getWindStrength, getWindUniforms } from './wind';

/** Ground level for every terrain-sampled object. */
function groundAt(x: number, z: number): number {
  return TABLE.floorY + sampleTerrainHeight(x, z);
}

/**
 * Tolerant geometry merge (de-indexes and concatenates position/normal/uv).
 * `BufferGeometryUtils.mergeGeometries` returns null when parts disagree on
 * indexing (BoxGeometry is indexed, hand-built prisms are not), so the
 * one-off composite models use this instead.
 */
function mergeBufferGeometries(geometries: BufferGeometry[]): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  for (const geometry of geometries) {
    const position = geometry.attributes.position;
    const normal = geometry.attributes.normal;
    const uv = geometry.attributes.uv;
    const index = geometry.index;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 1) {
      const vi = index ? index.getX(i) : i;
      positions.push(position.getX(vi), position.getY(vi), position.getZ(vi));
      if (normal) {
        normals.push(normal.getX(vi), normal.getY(vi), normal.getZ(vi));
      }
      if (uv) {
        uvs.push(uv.getX(vi), uv.getY(vi));
      }
    }
  }
  const merged = new BufferGeometry();
  merged.setAttribute('position', new InstancedBufferAttribute(new Float32Array(positions), 3));
  if (normals.length > 0) {
    merged.setAttribute('normal', new InstancedBufferAttribute(new Float32Array(normals), 3));
  }
  if (uvs.length > 0) {
    merged.setAttribute('uv', new InstancedBufferAttribute(new Float32Array(uvs), 2));
  }
  return merged;
}

/**
 * Stepped rocky peak (TASK-021B): four stacked stone ledges so the mountain
 * reads as a stepped massif instead of a thin cone. Base geometry is 1 unit
 * tall with a 0.5-unit half-width; instances scale to [width, height, width].
 */
function createSteppedPeakGeometry(): BufferGeometry {
  const geoms: BufferGeometry[] = [];
  const steps = 4;
  const layerHeight = 1 / steps;
  for (let i = 0; i < steps; i += 1) {
    const half = 0.5 * (1 - i * 0.22);
    const box = new BoxGeometry(half * 2, layerHeight, half * 2);
    box.translate(0, -0.5 + i * layerHeight + layerHeight / 2, 0);
    geoms.push(box);
  }
  const merged = mergeBufferGeometries(geoms);
  for (const geometry of geoms) {
    geometry.dispose();
  }
  return merged;
}

/** Gabled roof prism (A-frame ridge along X) with eave overhang. */
function createRoofPrismGeometry(
  halfWidth: number,
  halfDepth: number,
  wallTop: number,
  apex: number,
): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    positions.push(x, y, z);
    normals.push(nx, ny, nz);
    uvs.push(0, 0);
  };
  const addQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
    n: [number, number, number],
  ) => {
    push(a[0], a[1], a[2], n[0], n[1], n[2]);
    push(b[0], b[1], b[2], n[0], n[1], n[2]);
    push(c[0], c[1], c[2], n[0], n[1], n[2]);
    push(b[0], b[1], b[2], n[0], n[1], n[2]);
    push(d[0], d[1], d[2], n[0], n[1], n[2]);
    push(c[0], c[1], c[2], n[0], n[1], n[2]);
  };
  // Two slopes (ridge along X at z=0, eaves at z=±halfDepth).
  const slopeLen = Math.hypot(apex - wallTop, halfDepth);
  const ny = halfDepth / slopeLen;
  const nz = (apex - wallTop) / slopeLen;
  addQuad(
    [-halfWidth, apex, 0],
    [halfWidth, apex, 0],
    [-halfWidth, wallTop, halfDepth],
    [halfWidth, wallTop, halfDepth],
    [0, ny, nz],
  );
  addQuad(
    [-halfWidth, apex, 0],
    [halfWidth, apex, 0],
    [-halfWidth, wallTop, -halfDepth],
    [halfWidth, wallTop, -halfDepth],
    [0, ny, -nz],
  );
  // Gable ends.
  addQuad(
    [-halfWidth, apex, 0],
    [-halfWidth, wallTop, halfDepth],
    [-halfWidth, wallTop, -halfDepth],
    [-halfWidth, wallTop, -halfDepth],
    [-1, 0, 0],
  );
  addQuad(
    [halfWidth, apex, 0],
    [halfWidth, wallTop, halfDepth],
    [halfWidth, wallTop, -halfDepth],
    [halfWidth, wallTop, -halfDepth],
    [1, 0, 0],
  );

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new InstancedBufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new InstancedBufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('uv', new InstancedBufferAttribute(new Float32Array(uvs), 2));
  return geometry;
}

/**
 * Viking longhouse (TASK-021B): plank walls, overhanging gabled roof with a
 * ridge beam, eave beams, framed doors on both gables, and a stone chimney.
 * Walls are centered at the origin so the house shader's window masks match.
 */
function createLonghouseGeometry(): BufferGeometry {
  const wallHalf = 0.17;
  const roofApex = 0.47;
  const halfWidth = 0.475 + NORDIC_WORLD.village.roofOverhang;
  const halfDepth = 0.22 + 0.03;
  const roof = createRoofPrismGeometry(halfWidth, halfDepth, wallHalf, roofApex);
  const ridge = new BoxGeometry(0.06, 0.05, 0.46);
  ridge.translate(0, roofApex - 0.01, 0);
  const eaves = new BoxGeometry(1.0, 0.035, 0.05);
  eaves.translate(0, wallHalf - 0.045, 0);
  const chimney = new BoxGeometry(0.09, 0.2, 0.09);
  chimney.translate(0.17, 0.36, 0.06);
  const doorJambs = new BoxGeometry(0.02, 0.3, 0.02);
  doorJambs.translate(0, -0.02, 0);
  const doorLintel = new BoxGeometry(0.26, 0.025, 0.02);
  doorLintel.translate(0, 0.12, 0);
  const geoms = [
    new BoxGeometry(0.95, wallHalf * 2, 0.44),
    roof,
    ridge,
    eaves,
    chimney,
    doorJambs,
    doorLintel,
  ];
  const merged = mergeBufferGeometries(geoms);
  for (const geometry of geoms) {
    geometry.dispose();
  }
  return merged;
}

/** Pointed palisade log: tapered shaft with a carved cone tip. */
function createPalisadeGeometry(): BufferGeometry {
  const shaft = new CylinderGeometry(0.05, 0.062, 0.5, 7);
  shaft.translate(0, 0.25, 0);
  const tip = new ConeGeometry(0.058, 0.16, 7);
  tip.translate(0, 0.58, 0);
  const merged = mergeBufferGeometries([shaft, tip]);
  shaft.dispose();
  tip.dispose();
  return merged;
}

/**
 * Stone torch tower (TASK-021B): stepped plinth, carved column with two
 * torus rings, and a wide fire bowl with a rim. Local origin at the ground.
 */
function createBrazierTowerGeometry(): BufferGeometry {
  const plinth = new BoxGeometry(0.52, 0.16, 0.52);
  plinth.translate(0, 0.08, 0);
  const plinthCap = new BoxGeometry(0.4, 0.06, 0.4);
  plinthCap.translate(0, 0.19, 0);
  const base = new BoxGeometry(0.34, 0.2, 0.34);
  base.translate(0, 0.32, 0);
  const column = new CylinderGeometry(0.09, 0.125, 0.8, 12);
  column.translate(0, 0.82, 0);
  const ringLow = new TorusGeometry(0.115, 0.024, 8, 14);
  ringLow.rotateX(Math.PI / 2);
  ringLow.translate(0, 0.55, 0);
  const ringHigh = new TorusGeometry(0.105, 0.02, 8, 14);
  ringHigh.rotateX(Math.PI / 2);
  ringHigh.translate(0, 1.05, 0);
  const bowl = new SphereGeometry(0.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  bowl.translate(0, 1.22, 0);
  const rim = new TorusGeometry(0.3, 0.035, 8, 16);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, 1.5, 0);
  const geoms = [plinth, plinthCap, base, column, ringLow, ringHigh, bowl, rim];
  const merged = mergeBufferGeometries(geoms);
  for (const geometry of geoms) {
    geometry.dispose();
  }
  return merged;
}

/** Longship hull: extruded V-cross-section with raised gunwales. */
function createLongshipHullGeometry(): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(0.45, 0.36);
  shape.lineTo(0.44, 0.26);
  shape.lineTo(0.38, 0.16);
  shape.lineTo(0.24, 0.06);
  shape.lineTo(0, 0.0);
  shape.lineTo(-0.24, 0.06);
  shape.lineTo(-0.38, 0.16);
  shape.lineTo(-0.44, 0.26);
  shape.lineTo(-0.45, 0.36);
  shape.lineTo(0.45, 0.36);
  const geometry = new ExtrudeGeometry(shape, { depth: 0.95, bevelEnabled: false });
  geometry.rotateY(Math.PI / 2);
  geometry.translate(-0.475, 0, 0);
  return geometry;
}

/**
 * Elevated biome terrain (TASK-021B): a square grid over the world circle
 * with per-vertex height + biome color from the pure samplers, and analytic
 * normals from finite differences. Flat under the arena, rolling hills
 * beyond, rising rim under the mountains, lake basin pressed below water.
 */
function createTerrainGeometry(): BufferGeometry {
  const size = 36;
  const step = 1.5;
  const cells = Math.round((size * 2) / step);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const grid: Array<number | null>[] = [];
  const biome: [number, number, number] = [0, 0, 0];

  for (let iy = 0; iy <= cells; iy += 1) {
    const row: Array<number | null> = [];
    for (let ix = 0; ix <= cells; ix += 1) {
      const wx = -size + ix * step;
      const wz = -size + iy * step;
      if (Math.hypot(wx, wz) > size) {
        row.push(null);
        continue;
      }
      const h = sampleTerrainHeight(wx, wz);
      const dx = sampleTerrainHeight(wx + 0.4, wz) - sampleTerrainHeight(wx - 0.4, wz);
      const dz = sampleTerrainHeight(wx, wz + 0.4) - sampleTerrainHeight(wx, wz - 0.4);
      const nx = -dx / 0.8;
      const nz = -dz / 0.8;
      const length = Math.hypot(nx, 1, nz);
      positions.push(wx, TABLE.floorY + h, wz);
      normals.push(nx / length, 1 / length, nz / length);
      sampleTerrainBiome(wx, wz, biome);
      colors.push(biome[0], biome[1], biome[2]);
      row.push(positions.length / 3 - 1);
    }
    grid.push(row);
  }

  const indices: number[] = [];
  for (let iy = 0; iy < cells; iy += 1) {
    for (let ix = 0; ix < cells; ix += 1) {
      const a = grid[iy][ix];
      const b = grid[iy][ix + 1];
      const c = grid[iy + 1][ix];
      const d = grid[iy + 1][ix + 1];
      if (a !== null && b !== null && c !== null) {
        indices.push(a, c, b);
      }
      if (b !== null && c !== null && d !== null) {
        indices.push(b, c, d);
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new InstancedBufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new InstancedBufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('color', new InstancedBufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Fired-bowl flame height above the tower base. */
const BRAZIER_FLAME_Y = 1.5;
/** Warm point-light height above the tower base. */
const BRAZIER_LIGHT_Y = 1.65;

/**
 * [B-01] Nordic miniature world + sun/moon day-night rig (`TASK-021`,
 * reworked `TASK-021B`, render-only).
 *
 * The giant's table stands on a flat grassy plateau inside an elevated biome
 * terrain: rolling grass lowlands with forest groves and rock outcrops,
 * high-country snow blends, a lake basin pressed below the water, a flattened
 * village plateau, and a ring of huge stepped snow-capped mountains closing
 * the horizon. The village is a detailed viking settlement (gabled
 * longhouses with glowing windows, pointed-log palisade, plank dock, a
 * longship with shields and dragon head, and a dirt path toward the arena),
 * lit at night by carved stone torch towers with cel flames.
 *
 * Presentation-only: the day-night snapshot is advanced once per frame from a
 * clamped frame delta (`computeDayNightInto`), lights/fog/sky/materials are
 * updated in place (zero allocations), and the shared wind clock drives all
 * ambient motion. Quality tiers count geometry/particles; Reduced Motion
 * freezes sway, hides smoke/fireflies/aurora, and keeps the cycle (lighting
 * change is not motion).
 */
export function NordicWorld() {
  const quality = useUiStore((state) => state.quality);
  const tier = resolveNordicTier(quality);
  const reducedMotion = useEffectiveReducedMotion();
  const strength = getWindStrength(reducedMotion);
  const windUniforms = getWindUniforms();
  const ramp = getToonRamp();
  const scene = useThree((state) => state.scene);
  const counts = getNordicCounts(tier);
  const mountainCount = counts.mountains + counts.backdropPeaks;

  // Seeded, deterministic layout data (pure module, no per-frame allocation).
  const layout = useMemo(
    () => ({
      mountains: createMountainInstances(tier),
      trees: createTreeInstances(tier),
      rocks: createRockInstances(tier),
      village: createVillageLayout(tier),
      braziers: createBrazierLayout(),
      path: createPathPoints(),
    }),
    [tier],
  );
  const smokeSeeds = useMemo(() => createSmokeSeeds(tier, layout.village), [tier, layout]);
  const fireflySeeds = useMemo(() => createFireflySeeds(tier), [tier]);
  const cloudClusters = useMemo(
    () => CLOUD_CLUSTERS.slice(0, getCloudClusterCount(tier)),
    [tier],
  );
  const cloudPuffCount = cloudClusters.length * CLOUD_PUFFS.length;
  const fireflyBaseY = useMemo(
    () => groundAt(NORDIC_WORLD.fireflies.center[0], NORDIC_WORLD.fireflies.center[2]),
    [],
  );

  // Cel materials + custom shader materials (all allocation-free per frame).
  const skyMaterial = useMemo(() => createSkyMaterial(tier, windUniforms), [tier, windUniforms]);
  const mountainMaterial = useMemo(() => createMountainMaterial(ramp), [ramp]);
  const waterMaterial = useMemo(() => createWaterMaterial(ramp, windUniforms), [ramp, windUniforms]);
  const houseMaterial = useMemo(() => createHouseMaterial(ramp), [ramp]);
  const fireMaterial = useMemo(() => createFireMaterial(windUniforms), [windUniforms]);
  const smokeMaterial = useMemo(() => createSmokeMaterial(windUniforms), [windUniforms]);
  const cloudMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#ffffff', gradientMap: ramp }),
    [ramp],
  );
  const stoneMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#757c87', gradientMap: ramp }),
    [ramp],
  );
  const timberMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#4e3828', gradientMap: ramp }),
    [ramp],
  );
  const trunkMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#5a4030', gradientMap: ramp }),
    [ramp],
  );
  const hullMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#4a3626', gradientMap: ramp }),
    [ramp],
  );
  const pathMaterial = useMemo(
    () => new MeshToonMaterial({ color: '#8a6f52', gradientMap: ramp }),
    [ramp],
  );
  const terrainMaterial = useMemo(
    () => new MeshToonMaterial({ vertexColors: true, gradientMap: ramp }),
    [ramp],
  );
  const foliageMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: '#2f6b46', gradientMap: ramp });
    applyGrassWindShader(material, windUniforms, 0.55);
    return material;
  }, [ramp, windUniforms]);
  const sailMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: PAPER, gradientMap: ramp, side: DoubleSide });
    applyFlagWindShader(material, windUniforms, 0.36);
    return material;
  }, [ramp, windUniforms]);
  const fireflyMaterial = useMemo(
    () =>
      new PointsMaterial({
        color: '#ffc46b',
        size: 0.07,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [],
  );

  // One-off geometries (procedural; disposed on unmount).
  const terrainGeometry = useMemo(() => createTerrainGeometry(), []);
  const peakGeometry = useMemo(() => {
    const geometry = createSteppedPeakGeometry();
    const data = new Float32Array(mountainCount * 3);
    layout.mountains.forEach((mountain, index) => {
      const baseY = groundAt(mountain.x, mountain.z);
      data[index * 3] = mountain.seed;
      data[index * 3 + 1] = baseY + mountain.height * mountain.snowFraction;
      data[index * 3 + 2] = 0;
    });
    geometry.setAttribute('aData', new InstancedBufferAttribute(data, 3));
    return geometry;
  }, [layout, mountainCount]);
  const houseGeometry = useMemo(() => {
    const geometry = createLonghouseGeometry();
    const data = new Float32Array(layout.village.houses.length * 3);
    layout.village.houses.forEach((house, index) => {
      data[index * 3] = house.seed;
      data[index * 3 + 1] = house.windows;
      data[index * 3 + 2] = 0;
    });
    geometry.setAttribute('aData', new InstancedBufferAttribute(data, 3));
    return geometry;
  }, [layout]);
  const palisadeGeometry = useMemo(() => createPalisadeGeometry(), []);
  const towerGeometry = useMemo(() => createBrazierTowerGeometry(), []);
  const hullGeometry = useMemo(() => createLongshipHullGeometry(), []);
  const shieldGeometry = useMemo(() => new CylinderGeometry(0.05, 0.05, 0.02, 10), []);
  const pathGeometry = useMemo(() => {
    const points = layout.path;
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    const width = 0.11;
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz) || 1;
      const nx = -dz / length;
      const nz = dx / length;
      const base = positions.length / 3;
      positions.push(a.x + nx * width, TABLE.floorY + a.y, a.z + nz * width);
      positions.push(a.x - nx * width, TABLE.floorY + a.y, a.z - nz * width);
      positions.push(b.x + nx * width, TABLE.floorY + b.y, b.z + nz * width);
      positions.push(b.x - nx * width, TABLE.floorY + b.y, b.z - nz * width);
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new InstancedBufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('normal', new InstancedBufferAttribute(new Float32Array(normals), 3));
    geometry.setIndex(indices);
    return geometry;
  }, [layout]);
  const smokeGeometry = useMemo(() => {
    const geometry = new SphereGeometry(0.09, 6, 5);
    geometry.setAttribute('aPhase', new InstancedBufferAttribute(smokeSeeds.phase.slice(), 1));
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(smokeSeeds.seed.slice(), 1));
    return geometry;
  }, [smokeSeeds]);
  const flameGeometry = useMemo(() => {
    const geometry = new ConeGeometry(0.17, 0.5, 6);
    const seeds = new Float32Array([0.13, 0.47, 0.71, 0.92]);
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 1));
    return geometry;
  }, []);
  const flameCoreGeometry = useMemo(() => new ConeGeometry(0.09, 0.34, 6), []);
  const fireflyGeometry = useMemo(() => {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      'position',
      new InstancedBufferAttribute(new Float32Array(fireflySeeds.count * 3), 3),
    );
    return geometry;
  }, [fireflySeeds]);

  const mountainRef = useRef<InstancedMesh>(null);
  const waterRef = useRef<Mesh>(null);
  const skyRef = useRef<Mesh>(null);
  const houseRef = useRef<InstancedMesh>(null);
  const palisadeRef = useRef<InstancedMesh>(null);
  const dockRef = useRef<InstancedMesh>(null);
  const shieldRef = useRef<InstancedMesh>(null);
  const trunkRef = useRef<InstancedMesh>(null);
  const foliageRef = useRef<InstancedMesh>(null);
  const rockRef = useRef<InstancedMesh>(null);
  const cloudRef = useRef<InstancedMesh>(null);
  const towerRef = useRef<InstancedMesh>(null);
  const flameRef = useRef<InstancedMesh>(null);
  const flameCoreRef = useRef<InstancedMesh>(null);
  const smokeRef = useRef<InstancedMesh>(null);
  const fireflyRef = useRef<Points>(null);
  const shipRef = useRef<Group>(null);
  const sunLightRef = useRef<DirectionalLight>(null);
  const moonLightRef = useRef<DirectionalLight>(null);
  const ambientRef = useRef<AmbientLight>(null);
  const hemiRef = useRef<HemisphereLight>(null);
  const brazierLightRefs = useRef<Array<PointLight | null>>([]);

  const elapsedRef = useRef(0);
  const phaseOffsetRef = useRef(0);

  // DEV-only: seek the cycle phase for browser smoke tests.
  useEffect(() => {
    if (!import.meta.env.DEV) {
      return undefined;
    }
    window.__ultimatePingpongDayNight = {
      seek(phase: number) {
        const cycle = DAY_NIGHT.cycleSeconds;
        const u = (elapsedRef.current / cycle + DAY_NIGHT.startPhase) % 1;
        phaseOffsetRef.current = phase - u;
      },
      state() {
        const snapshot = getDayNightSnapshot();
        return {
          elapsed: elapsedRef.current,
          phaseOffset: phaseOffsetRef.current,
          night: snapshot.night,
          day: snapshot.day,
          dusk: snapshot.dusk,
          sunIntensity: snapshot.sunIntensity,
          fog: [...snapshot.fogColor],
        };
      },
    };
    return () => {
      delete window.__ultimatePingpongDayNight;
    };
  }, []);

  // Static instance matrices (written once, TASK-013 instancing pattern).
  useLayoutEffect(() => {
    const dummy = new Object3D();

    const writeInstances = (
      mesh: InstancedMesh | null,
      count: number,
      write: (index: number) => void,
    ) => {
      if (!mesh) {
        return;
      }
      mesh.count = count;
      for (let index = 0; index < count; index += 1) {
        write(index);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    };

    writeInstances(mountainRef.current, mountainCount, (index) => {
      const mountain = layout.mountains[index];
      const baseY = groundAt(mountain.x, mountain.z);
      dummy.position.set(mountain.x, baseY + mountain.height / 2, mountain.z);
      dummy.rotation.set(0, mountain.rotation, 0);
      dummy.scale.set(mountain.width, mountain.height, mountain.width);
      dummy.updateMatrix();
      mountainRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(houseRef.current, layout.village.houses.length, (index) => {
      const house = layout.village.houses[index];
      dummy.position.set(house.x, groundAt(house.x, house.z) + 0.17 * house.scale, house.z);
      dummy.rotation.set(0, house.rotation, 0);
      dummy.scale.setScalar(house.scale);
      dummy.updateMatrix();
      houseRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(palisadeRef.current, layout.village.palisade.length, (index) => {
      const post = layout.village.palisade[index];
      dummy.position.set(post.x, groundAt(post.x, post.z), post.z);
      dummy.rotation.set(0, palisadeAngle(post.x), 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      palisadeRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(dockRef.current, layout.village.dock.length, (index) => {
      const plank = layout.village.dock[index];
      const y = Math.max(NORDIC_WORLD.lake.waterY + 0.05, groundAt(plank.x, plank.z) + 0.06);
      dummy.position.set(plank.x, y, plank.z);
      dummy.rotation.set(0, plank.rotation, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      dockRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(trunkRef.current, layout.trees.length, (index) => {
      const tree = layout.trees[index];
      dummy.position.set(tree.x, groundAt(tree.x, tree.z) + 0.15 * tree.scale, tree.z);
      dummy.rotation.set(0, tree.rotation, 0);
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      trunkRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(foliageRef.current, layout.trees.length, (index) => {
      const tree = layout.trees[index];
      dummy.position.set(tree.x, groundAt(tree.x, tree.z) + 0.575 * tree.scale, tree.z);
      dummy.rotation.set(0, tree.rotation, 0);
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      foliageRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(rockRef.current, layout.rocks.length, (index) => {
      const rock = layout.rocks[index];
      dummy.position.set(rock.x, groundAt(rock.x, rock.z) + rock.scaleY * 0.3, rock.z);
      dummy.rotation.set(rock.rotation, rock.rotation * 0.7, rock.rotation * 0.4);
      dummy.scale.set(rock.scaleX, rock.scaleY, rock.scaleZ);
      dummy.updateMatrix();
      rockRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(cloudRef.current, cloudPuffCount, (index) => {
      const cluster = cloudClusters[Math.floor(index / CLOUD_PUFFS.length)];
      const puff = CLOUD_PUFFS[index % CLOUD_PUFFS.length];
      dummy.position.set(
        cluster.position[0] + puff.offset[0] * cluster.scale,
        cluster.position[1] + puff.offset[1] * cluster.scale,
        cluster.position[2] + puff.offset[2] * cluster.scale,
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(puff.radius * cluster.scale);
      dummy.updateMatrix();
      cloudRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(towerRef.current, layout.braziers.length, (index) => {
      const brazier = layout.braziers[index];
      dummy.position.set(brazier.position[0], groundAt(brazier.position[0], brazier.position[2]), brazier.position[2]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      towerRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(flameRef.current, layout.braziers.length, (index) => {
      const brazier = layout.braziers[index];
      dummy.position.set(
        brazier.position[0],
        groundAt(brazier.position[0], brazier.position[2]) + BRAZIER_FLAME_Y,
        brazier.position[2],
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      flameRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(flameCoreRef.current, layout.braziers.length, (index) => {
      const brazier = layout.braziers[index];
      dummy.position.set(
        brazier.position[0],
        groundAt(brazier.position[0], brazier.position[2]) + BRAZIER_FLAME_Y - 0.04,
        brazier.position[2],
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      flameCoreRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(smokeRef.current, smokeSeeds.count, (index) => {
      dummy.position.set(
        smokeSeeds.x[index],
        groundAt(smokeSeeds.x[index], smokeSeeds.z[index]) + smokeSeeds.rise[index],
        smokeSeeds.z[index],
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      smokeRef.current?.setMatrixAt(index, dummy.matrix);
    });

    writeInstances(shieldRef.current, 10, (index) => {
      const side = index % 2 === 0 ? 1 : -1;
      const t = (Math.floor(index / 2) - 2) * 0.16;
      dummy.position.set(t, 0.24, side * 0.445);
      dummy.rotation.set(-side * 1.35, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      shieldRef.current?.setMatrixAt(index, dummy.matrix);
      const colors = ['#b3402a', '#3f6fb5', '#d9b36a'];
      shieldRef.current?.setColorAt(index, new Color(colors[index % 3]));
    });
  }, [layout, smokeSeeds, cloudClusters, cloudPuffCount, mountainCount, peakGeometry]);

  // Dispose GPU resources created in useMemo on unmount.
  useEffect(() => {
    return () => {
      skyMaterial.dispose();
      mountainMaterial.dispose();
      waterMaterial.dispose();
      houseMaterial.dispose();
      fireMaterial.dispose();
      smokeMaterial.dispose();
      cloudMaterial.dispose();
      stoneMaterial.dispose();
      timberMaterial.dispose();
      trunkMaterial.dispose();
      hullMaterial.dispose();
      pathMaterial.dispose();
      terrainMaterial.dispose();
      foliageMaterial.dispose();
      sailMaterial.dispose();
      fireflyMaterial.dispose();
      terrainGeometry.dispose();
      peakGeometry.dispose();
      houseGeometry.dispose();
      palisadeGeometry.dispose();
      towerGeometry.dispose();
      hullGeometry.dispose();
      shieldGeometry.dispose();
      pathGeometry.dispose();
      smokeGeometry.dispose();
      flameGeometry.dispose();
      flameCoreGeometry.dispose();
      fireflyGeometry.dispose();
    };
  }, [
    skyMaterial,
    mountainMaterial,
    waterMaterial,
    houseMaterial,
    fireMaterial,
    smokeMaterial,
    cloudMaterial,
    stoneMaterial,
    timberMaterial,
    trunkMaterial,
    hullMaterial,
    pathMaterial,
    terrainMaterial,
    foliageMaterial,
    sailMaterial,
    fireflyMaterial,
    terrainGeometry,
    peakGeometry,
    houseGeometry,
    palisadeGeometry,
    towerGeometry,
    hullGeometry,
    shieldGeometry,
    pathGeometry,
    smokeGeometry,
    flameGeometry,
    flameCoreGeometry,
    fireflyGeometry,
  ]);

  useFrame((_, delta) => {
    const dtMs = Math.min(Math.max(delta * 1000, 0), DAY_NIGHT.maxFrameDeltaMs);
    elapsedRef.current += dtMs / 1000;
    const state = getDayNightSnapshot();
    computeDayNightInto(elapsedRef.current, state, phaseOffsetRef.current);

    // Scene background + fog follow the cycle (reused Color instance in place).
    const fog = scene.fog as FogType | null;
    if (fog instanceof Fog) {
      fog.color.setRGB(state.fogColor[0], state.fogColor[1], state.fogColor[2]);
    }
    const background = scene.background as Color | null;
    if (background instanceof Color) {
      background.setRGB(state.fogColor[0], state.fogColor[1], state.fogColor[2]);
    }

    // Sun + moon directional lights (positioned along -dir toward the origin).
    const sunLight = sunLightRef.current;
    if (sunLight) {
      sunLight.position.set(
        -state.sunDir[0] * 25,
        -state.sunDir[1] * 25,
        -state.sunDir[2] * 25,
      );
      sunLight.color.setRGB(state.sunColor[0], state.sunColor[1], state.sunColor[2]);
      sunLight.intensity = state.sunIntensity;
    }
    const moonLight = moonLightRef.current;
    if (moonLight) {
      moonLight.position.set(
        -state.moonDir[0] * 30,
        -state.moonDir[1] * 30,
        -state.moonDir[2] * 30,
      );
      moonLight.color.setRGB(state.moonColor[0], state.moonColor[1], state.moonColor[2]);
      moonLight.intensity = state.moonIntensity;
    }

    // Warm fire ambience at night (never white, never pitch dark).
    const ambient = ambientRef.current;
    if (ambient) {
      ambient.color.setRGB(state.ambientColor[0], state.ambientColor[1], state.ambientColor[2]);
      ambient.intensity = state.ambientIntensity;
    }
    const hemi = hemiRef.current;
    if (hemi) {
      hemi.color.setRGB(state.hemiSky[0], state.hemiSky[1], state.hemiSky[2]);
      hemi.groundColor.setRGB(state.hemiGround[0], state.hemiGround[1], state.hemiGround[2]);
      hemi.intensity = state.hemiIntensity;
    }
    for (const light of brazierLightRefs.current) {
      if (light) {
        light.intensity = state.warmLightIntensity;
      }
    }

    // Cel materials: light uniforms + per-phase palette uniforms. Materials
    // are read through mesh refs (the eslint immutability rule disallows
    // mutating hook-created values directly).
    const mountainMat = mountainRef.current?.material as ShaderMaterial | undefined;
    const waterMat = waterRef.current?.material as ShaderMaterial | undefined;
    const houseMat = houseRef.current?.material as ShaderMaterial | undefined;
    const skyMat = skyRef.current?.material as ShaderMaterial | undefined;
    const smokeMat = smokeRef.current?.material as ShaderMaterial | undefined;
    const cloudMat = cloudRef.current?.material as MeshToonMaterial | undefined;

    if (mountainMat) {
      syncLightUniforms(mountainMat, state);
    }
    if (waterMat) {
      syncLightUniforms(waterMat, state);
      waterMat.uniforms.uWaterColor.value.setRGB(
        state.waterColor[0],
        state.waterColor[1],
        state.waterColor[2],
      );
    }
    if (houseMat) {
      syncLightUniforms(houseMat, state);
      writeScalarUniform(houseMat.uniforms.uNight, state.night);
    }
    if (skyMat) {
      const sky = skyMat.uniforms;
      sky.uSunDir.value.set(state.sunDir[0], state.sunDir[1], state.sunDir[2]);
      sky.uSunDiscColor.value.setRGB(
        state.sunDiscColor[0],
        state.sunDiscColor[1],
        state.sunDiscColor[2],
      );
      writeScalarUniform(sky.uSunDiscBright, state.sunDiscBright);
      sky.uMoonDir.value.set(state.moonDir[0], state.moonDir[1], state.moonDir[2]);
      sky.uZenithColor.value.setRGB(state.zenithColor[0], state.zenithColor[1], state.zenithColor[2]);
      sky.uHorizonColor.value.setRGB(state.fogColor[0], state.fogColor[1], state.fogColor[2]);
      writeScalarUniform(sky.uNight, state.night);
      writeScalarUniform(sky.uStars, state.starsOpacity);
      writeScalarUniform(sky.uAurora, state.auroraIntensity);
    }
    if (smokeMat) {
      smokeMat.uniforms.uSmokeColor.value.setRGB(
        state.smokeColor[0],
        state.smokeColor[1],
        state.smokeColor[2],
      );
    }
    if (cloudMat) {
      cloudMat.color.setRGB(state.cloudColor[0], state.cloudColor[1], state.cloudColor[2]);
    }

    // Fireflies drift near the village at night (hidden under Reduced Motion).
    const fireflies = fireflyRef.current;
    if (fireflies) {
      const fireflyMat = fireflies.material as PointsMaterial;
      const fireflyGeo = fireflies.geometry as BufferGeometry;
      const visible = state.night > 0.02 && strength > 0;
      fireflies.visible = visible;
      fireflyMat.opacity = state.night;
      if (visible) {
        const positions = fireflyGeo.attributes.position.array as Float32Array;
        for (let index = 0; index < fireflySeeds.count; index += 1) {
          sampleFireflyPosition(
            windUniforms.uWindTime.value,
            fireflySeeds,
            index,
            positions,
            index * 3,
            fireflyBaseY,
          );
        }
        fireflyGeo.attributes.position.needsUpdate = true;
      }
    }

    // Longship: gentle wind bob (frozen under Reduced Motion).
    const ship = shipRef.current;
    if (ship) {
      ship.position.y =
        NORDIC_WORLD.lake.waterY +
        0.02 +
        Math.sin(windUniforms.uWindTime.value * 0.8) * 0.02 * strength;
      ship.rotation.z = Math.sin(windUniforms.uWindTime.value * 0.5) * 0.03 * strength;
    }
  });

  const brazierLightCount = tier === 'high' ? 4 : 2;
  const ship = layout.village.ship;

  return (
    <>
      {/* Day-night rig: background, fog, sun/moon, warm ambience, fire lights */}
      <color attach="background" args={['#a6d8ee']} />
      <fog attach="fog" args={['#a6d8ee', DAY_NIGHT.fog.near, DAY_NIGHT.fog.far]} />
      <ambientLight ref={ambientRef} intensity={0.38} />
      <hemisphereLight ref={hemiRef} color="#e6f7ff" groundColor="#7fa86a" intensity={0.78} />
      <directionalLight ref={sunLightRef} position={[-6, -9, -4]} intensity={1.95} color="#fff3d6" />
      <directionalLight ref={moonLightRef} position={[0, -30, 0]} intensity={0} color="#d6e2ff" />
      {layout.braziers.slice(0, brazierLightCount).map((brazier, index) => (
        <pointLight
          key={index}
          ref={(light) => {
            brazierLightRefs.current[index] = light;
          }}
          position={[
            brazier.position[0],
            groundAt(brazier.position[0], brazier.position[2]) + BRAZIER_LIGHT_Y,
            brazier.position[2],
          ]}
          color="#ff9a3c"
          intensity={0}
          distance={13}
          decay={1}
        />
      ))}

      {/* Sky dome: gradient, sun/moon discs, stars, aurora */}
      <mesh ref={skyRef} material={skyMaterial} frustumCulled={false} renderOrder={-10}>
        <sphereGeometry args={[60, 24, 16]} />
      </mesh>

      {/* Elevated biome terrain (TASK-021B) */}
      <mesh geometry={terrainGeometry} material={terrainMaterial} frustumCulled={false} />

      {/* Stepped snow-capped mountains closing the horizon */}
      <instancedMesh
        ref={mountainRef}
        args={[undefined, undefined, mountainCount]}
        geometry={peakGeometry}
        material={mountainMaterial}
        frustumCulled={false}
      />

      {/* Fjord lake with cel waves (terrain dips below it, TASK-021B) */}
      <mesh
        ref={waterRef}
        material={waterMaterial}
        position={[
          NORDIC_WORLD.lake.center[0],
          NORDIC_WORLD.lake.waterY,
          NORDIC_WORLD.lake.center[2],
        ]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <circleGeometry args={[NORDIC_WORLD.lake.radius + 0.1, 40]} />
      </mesh>

      {/* Viking village: gabled longhouses, pointed-log palisade, dock, path */}
      <instancedMesh
        ref={houseRef}
        args={[undefined, undefined, layout.village.houses.length]}
        geometry={houseGeometry}
        material={houseMaterial}
        frustumCulled={false}
      />
      <instancedMesh
        ref={palisadeRef}
        args={[undefined, undefined, layout.village.palisade.length]}
        geometry={palisadeGeometry}
        material={timberMaterial}
        frustumCulled={false}
      />
      <instancedMesh
        ref={dockRef}
        args={[undefined, undefined, layout.village.dock.length]}
        material={timberMaterial}
        frustumCulled={false}
      >
        <boxGeometry args={[0.52, 0.07, 0.16]} />
      </instancedMesh>
      <mesh geometry={pathGeometry} material={pathMaterial} frustumCulled={false} />

      {/* Moored longship with shields, dragon head, and wind-fluttered sail */}
      <group
        ref={shipRef}
        position={[ship.x, NORDIC_WORLD.lake.waterY + 0.02, ship.z]}
        rotation={[0, ship.rotation, 0]}
      >
        <mesh geometry={hullGeometry} material={hullMaterial} position={[0, -0.06, 0]} />
        <instancedMesh
          ref={shieldRef}
          args={[undefined, undefined, 10]}
          geometry={shieldGeometry}
          material={timberMaterial}
          frustumCulled={false}
        />
        {/* Dragon-head prow */}
        <mesh position={[0.42, 0.28, 0]} material={hullMaterial}>
          <torusGeometry args={[0.16, 0.05, 8, 12, Math.PI / 2]} />
        </mesh>
        <mesh position={[0.5, 0.45, 0]} rotation={[0, 0, -Math.PI / 2 + 0.22]} material={hullMaterial}>
          <coneGeometry args={[0.07, 0.34, 6]} />
        </mesh>
        {/* Curled stern tail */}
        <mesh position={[-0.42, 0.3, 0]} rotation={[0, 0, Math.PI / 2]} material={hullMaterial}>
          <torusGeometry args={[0.16, 0.05, 8, 12, Math.PI / 2]} />
        </mesh>
        <mesh position={[0.05, 0.55, 0]} material={timberMaterial}>
          <cylinderGeometry args={[0.022, 0.022, 0.52, 8]} />
        </mesh>
        <mesh position={[0.05, 0.72, 0]} rotation={[0, 0, Math.PI / 2]} material={timberMaterial}>
          <cylinderGeometry args={[0.016, 0.016, 0.46, 6]} />
        </mesh>
        <mesh position={[0.16, 0.5, 0]} material={sailMaterial}>
          <planeGeometry args={[0.36, 0.32]} />
        </mesh>
        <mesh position={[-0.05, 0.3, 0.44]} rotation={[0.5, 0, 0]} material={timberMaterial}>
          <boxGeometry args={[0.02, 0.02, 0.34]} />
        </mesh>
        <mesh position={[-0.05, 0.1, 0.55]} rotation={[0.9, 0, 0]} material={timberMaterial}>
          <boxGeometry args={[0.03, 0.14, 0.06]} />
        </mesh>
      </group>

      {/* Pine forest (clustered groves) */}
      <instancedMesh
        ref={trunkRef}
        args={[undefined, undefined, layout.trees.length]}
        material={trunkMaterial}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.03, 0.05, 0.3, 5]} />
      </instancedMesh>
      <instancedMesh
        ref={foliageRef}
        args={[undefined, undefined, layout.trees.length]}
        material={foliageMaterial}
        frustumCulled={false}
      >
        <coneGeometry args={[0.25, 0.55, 6]} />
      </instancedMesh>

      {/* Boulders */}
      <instancedMesh
        ref={rockRef}
        args={[undefined, undefined, layout.rocks.length]}
        material={stoneMaterial}
        frustumCulled={false}
      >
        <icosahedronGeometry args={[0.5, 0]} />
      </instancedMesh>

      {/* Clouds (tinted by the cycle) */}
      <instancedMesh
        ref={cloudRef}
        args={[undefined, undefined, cloudPuffCount]}
        material={cloudMaterial}
        frustumCulled={false}
      >
        <sphereGeometry args={[1, 10, 8]} />
      </instancedMesh>

      {/* Carved stone torch towers with cel flames */}
      <instancedMesh
        ref={towerRef}
        args={[undefined, undefined, layout.braziers.length]}
        geometry={towerGeometry}
        material={stoneMaterial}
        frustumCulled={false}
      />
      <instancedMesh
        ref={flameRef}
        args={[undefined, undefined, layout.braziers.length]}
        geometry={flameGeometry}
        material={fireMaterial}
        frustumCulled={false}
        renderOrder={3}
      />
      <instancedMesh
        ref={flameCoreRef}
        args={[undefined, undefined, layout.braziers.length]}
        geometry={flameCoreGeometry}
        material={fireMaterial}
        frustumCulled={false}
        renderOrder={3}
      />

      {/* Chimney smoke (hidden under Reduced Motion) */}
      <group visible={!reducedMotion}>
        <instancedMesh
          ref={smokeRef}
          args={[undefined, undefined, smokeSeeds.count]}
          geometry={smokeGeometry}
          material={smokeMaterial}
          frustumCulled={false}
          renderOrder={2}
        />
      </group>

      {/* Fireflies (hidden under Reduced Motion) */}
      <points
        ref={fireflyRef}
        geometry={fireflyGeometry}
        material={fireflyMaterial}
        visible={false}
        frustumCulled={false}
        renderOrder={3}
      />
    </>
  );
}

/** Deterministic per-post angle so palisade logs never line up visually. */
function palisadeAngle(x: number): number {
  return ((Math.trunc(x * 97.13) % 628) / 100);
}
