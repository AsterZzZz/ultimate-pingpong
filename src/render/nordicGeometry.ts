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
 * Stepped rocky peak (TASK-021B): four stacked stone ledges so the mountain
 * reads as a stepped massif instead of a thin cone. Base geometry is 1 unit
 * tall with a 0.5-unit half-width; instances scale to [width, height, width].
 */
export function createSteppedPeakGeometry(): BufferGeometry {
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
