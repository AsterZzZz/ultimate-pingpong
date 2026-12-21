import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { TABLE } from '../game/tuning';
import { NORDIC_WORLD, sampleTerrainBiome, sampleTerrainHeight } from './nordicLayout';

/**
 * Tolerant geometry merge (de-indexes and concatenates position/normal/uv).
 * `BufferGeometryUtils.mergeGeometries` returns null when parts disagree on
 * indexing (BoxGeometry is indexed, hand-built prisms are not), so the
 * one-off composite models use this instead.
 */
export function mergeBufferGeometries(geometries: BufferGeometry[]): BufferGeometry {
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
  merged.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  if (normals.length > 0) {
    merged.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  }
  if (uvs.length > 0) {
    merged.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  }
  return merged;
}

/**
 * Sharp jagged pyramidal peak (TASK-022B): a radial ridge/ravine mesh with a
 * pointed apex, curved ridges and deep gullies, replacing the boxy stepped
 * peaks. Local footprint spans roughly ±0.5 in X/Z and y ∈ [-0.5, 0.5] so
 * instances scale to [width, height, width] with the base on the terrain.
 * Non-indexed triangles give flat facets for crisp cel bands.
 */
export function createJaggedPeakGeometry(): BufferGeometry {
  const segments = 18;
  const rings = 7;
  const topT = 0.88;

  const hash = (a: number, b: number): number => {
    let h = (a * 374761393 + b * 668265263 + 97) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };

  const ringPoints: [number, number, number][][] = [];
  let maxRadius = 0.0001;

  for (let ring = 0; ring <= rings; ring += 1) {
    const t = (ring / rings) * topT;
    const profile = Math.pow(1 - t, 1.22);
    const points: [number, number, number][] = [];
    for (let a = 0; a < segments; a += 1) {
      const theta = (a / segments) * Math.PI * 2;
      // Ridge/ravine pattern: five main ridges around, bent with height so
      // they curve down the slope; a secondary set adds irregularity.
      const bend = (hash(a, 7) - 0.5) * 0.5 * (1 - t);
      const warped = theta + bend;
      const ridgePhase = 0.55 + (hash(a, 3) - 0.5) * 0.3;
      const primary = 0.5 + 0.5 * Math.cos(warped * 5 + ridgePhase);
      const secondary = 0.5 + 0.5 * Math.cos(warped * 9 + 2.1);
      const jag = hash(a, ring * 5 + 11) - 0.5;
      const ridge = Math.min(1, Math.max(0, primary * 0.74 + secondary * 0.18 + jag * 0.22));
      // Ravines cut deep (0.55) up to the ridge crests (1.11); flares at base.
      const radial = profile * (0.55 + 0.56 * ridge) * (1 + (1 - t) * 0.12);
      const x = Math.cos(theta) * radial;
      const z = Math.sin(theta) * radial;
      const y =
        -0.5 +
        t +
        (ridge - 0.5) * 0.09 * Math.sin(Math.PI * Math.min(1, t * 1.15)) +
        jag * 0.035;
      maxRadius = Math.max(maxRadius, Math.hypot(x, z));
      points.push([x, y, z]);
    }
    ringPoints.push(points);
  }

  // Normalize the footprint to a 0.5 half-width.
  const normalize = 0.5 / maxRadius;
  for (const ring of ringPoints) {
    for (const point of ring) {
      point[0] *= normalize;
      point[2] *= normalize;
    }
  }

  const apex: [number, number, number] = [0.035, 0.5, -0.02];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const pushTriangle = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    u2: number,
    v2: number,
  ) => {
    const ax = p1[0] - p0[0];
    const ay = p1[1] - p0[1];
    const az = p1[2] - p0[2];
    const bx = p2[0] - p0[0];
    const by = p2[1] - p0[1];
    const bz = p2[2] - p0[2];
    let nx = ay * bz - az * by;
    let ny = az * bx - ax * bz;
    let nz = ax * by - ay * bx;
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length;
    ny /= length;
    nz /= length;
    positions.push(...p0, ...p1, ...p2);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(u0, v0, u1, v1, u2, v2);
  };

  for (let ring = 0; ring < rings; ring += 1) {
    const lower = ringPoints[ring];
    const upper = ringPoints[ring + 1];
    const vLower = ring / rings;
    const vUpper = (ring + 1) / rings;
    for (let a = 0; a < segments; a += 1) {
      const b = (a + 1) % segments;
      const uA = a / segments;
      const uB = (a + 1) / segments;
      pushTriangle(lower[a], upper[a], lower[b], uA, vLower, uA, vUpper, uB, vLower);
      pushTriangle(lower[b], upper[a], upper[b], uB, vLower, uA, vUpper, uB, vUpper);
    }
  }

  const top = ringPoints[rings];
  const vTop = rings / rings;
  for (let a = 0; a < segments; a += 1) {
    const b = (a + 1) % segments;
    pushTriangle(top[a], apex, top[b], a / segments, vTop, a / segments, 1, b / segments, vTop);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  return geometry;
}

/** Gabled roof prism (A-frame ridge along X) with eave overhang. */
export function createRoofPrismGeometry(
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
  // Two slopes (ridge along X at z=0, eaves at z=±halfDepth). Winding matters:
  // every quad must be counter-clockwise seen from outside or it is
  // back-face culled (TASK-022B roof fix — the +Z slope and -X gable were
  // inverted, leaving roofs half-missing).
  const slopeLen = Math.hypot(apex - wallTop, halfDepth);
  const ny = halfDepth / slopeLen;
  const nz = (apex - wallTop) / slopeLen;
  addQuad(
    [-halfWidth, wallTop, halfDepth],
    [halfWidth, wallTop, halfDepth],
    [-halfWidth, apex, 0],
    [halfWidth, apex, 0],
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
    [-halfWidth, wallTop, -halfDepth],
    [-halfWidth, wallTop, halfDepth],
    [-halfWidth, wallTop, halfDepth],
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
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  return geometry;
}

/**
 * Viking longhouse (TASK-021B): plank walls, overhanging gabled roof with a
 * ridge beam, eave beams, framed doors on both gables, and a stone chimney.
 * Walls are centered at the origin so the house shader's window masks match.
 */
export function createLonghouseGeometry(): BufferGeometry {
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
export function createPalisadeGeometry(): BufferGeometry {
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
export function createBrazierTowerGeometry(): BufferGeometry {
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
export function createLongshipHullGeometry(): BufferGeometry {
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
export function createTerrainGeometry(): BufferGeometry {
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
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Fired-bowl flame height above the tower base. */
