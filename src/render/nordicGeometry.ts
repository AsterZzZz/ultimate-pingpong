import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { TABLE } from '../game/tuning';
import {
  NORDIC_WORLD,
  TERRAIN_MESH,
  sampleTerrainBiome,
  sampleTerrainHeight,
} from './nordicLayout';

/** Vertex part tags for the merged longhouse (TASK-024). */
export const HOUSE_PARTS = {
  wall: 0,
  roof: 1,
  chimney: 2,
  trim: 3,
} as const;

/** Tags a geometry's vertices with a house part id before merging. */
function tagPart(geometry: BufferGeometry, part: number): BufferGeometry {
  const count = geometry.attributes.position.count;
  const values = new Float32Array(count);
  values.fill(part);
  geometry.setAttribute('aPart', new BufferAttribute(values, 1));
  return geometry;
}

/**
 * Tolerant geometry merge (de-indexes and concatenates position/normal/uv,
 * plus the optional house `aPart` tag). `BufferGeometryUtils.mergeGeometries`
 * returns null when parts disagree on indexing (BoxGeometry is indexed,
 * hand-built prisms are not), so the one-off composite models use this.
 */
export function mergeBufferGeometries(geometries: BufferGeometry[]): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const parts: number[] = [];
  const hasNormals = geometries.some((geometry) => geometry.attributes.normal);
  const hasUvs = geometries.some((geometry) => geometry.attributes.uv);
  const hasParts = geometries.some((geometry) => geometry.attributes.aPart);
  for (const geometry of geometries) {
    const position = geometry.attributes.position;
    const normal = geometry.attributes.normal;
    const uv = geometry.attributes.uv;
    const part = geometry.attributes.aPart;
    const index = geometry.index;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 1) {
      const vi = index ? index.getX(i) : i;
      positions.push(position.getX(vi), position.getY(vi), position.getZ(vi));
      if (hasNormals) {
        normals.push(
          normal ? normal.getX(vi) : 0,
          normal ? normal.getY(vi) : 1,
          normal ? normal.getZ(vi) : 0,
        );
      }
      if (hasUvs) {
        uvs.push(uv ? uv.getX(vi) : 0, uv ? uv.getY(vi) : 0);
      }
      if (hasParts) {
        parts.push(part ? part.getX(vi) : 0);
      }
    }
  }
  const merged = new BufferGeometry();
  merged.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  if (hasNormals) {
    merged.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  }
  if (hasUvs) {
    merged.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  }
  if (hasParts) {
    merged.setAttribute('aPart', new BufferAttribute(new Float32Array(parts), 1));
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
 * Viking longhouse (TASK-021B, reworked TASK-024): plank walls, overhanging
 * gabled roof with a snow-capped ridge, correctly oriented eave beams, framed
 * doors on the long sides, and a prominent stone chimney with a cap.
 *
 * Every vertex carries an `aPart` tag (wall / roof / chimney / trim) so the
 * house shader can address each material without brittle bounding-box masks.
 * Walls are centered at the origin so the house shader's window masks match.
 */
export function createLonghouseGeometry(): BufferGeometry {
  const village = NORDIC_WORLD.village;
  const [wallWidth, wallHeight, wallDepth] = village.wallBox;
  const wallHalf = wallHeight / 2;
  const roofApex = wallHalf + village.roofHeight;
  const halfWidth = wallWidth / 2 + village.roofOverhang;
  const halfDepth = wallDepth / 2 + 0.03;
  const { chimney } = village;

  const geoms: BufferGeometry[] = [];

  // Walls.
  geoms.push(tagPart(new BoxGeometry(wallWidth, wallHeight, wallDepth), HOUSE_PARTS.wall));

  // Roof prism + ridge beam running along the ridge (local X).
  geoms.push(
    tagPart(
      createRoofPrismGeometry(halfWidth, halfDepth, wallHalf, roofApex),
      HOUSE_PARTS.roof,
    ),
  );
  const ridge = new BoxGeometry(halfWidth * 2 - 0.06, 0.045, 0.07);
  ridge.translate(0, roofApex + 0.004, 0);
  geoms.push(tagPart(ridge, HOUSE_PARTS.trim));

  // Eave beams under both long overhangs (also along local X).
  for (const side of [-1, 1]) {
    const eave = new BoxGeometry(wallWidth + 0.05, 0.04, 0.045);
    eave.translate(0, wallHalf - 0.012, side * (halfDepth - 0.02));
    geoms.push(tagPart(eave, HOUSE_PARTS.trim));
  }

  // Stone chimney body + overhanging cap, tall enough to clear the ridge.
  const chimneyBody = new BoxGeometry(chimney.width, chimney.height, chimney.depth);
  chimneyBody.translate(
    chimney.x,
    chimney.baseY + chimney.height / 2,
    chimney.z,
  );
  geoms.push(tagPart(chimneyBody, HOUSE_PARTS.chimney));
  const chimneyCap = new BoxGeometry(
    chimney.width + chimney.capOverhang * 2,
    chimney.capHeight,
    chimney.depth + chimney.capOverhang * 2,
  );
  chimneyCap.translate(
    chimney.x,
    chimney.baseY + chimney.height + chimney.capHeight / 2,
    chimney.z,
  );
  geoms.push(tagPart(chimneyCap, HOUSE_PARTS.chimney));

  // Framed doors on both long sides (±Z), matching the shader's door glow mask.
  const frameZ = wallDepth / 2 + 0.007;
  for (const side of [-1, 1]) {
    for (const jambSide of [-1, 1]) {
      const jamb = new BoxGeometry(0.028, 0.3, 0.022);
      jamb.translate(jambSide * 0.135, -0.02, side * frameZ);
      geoms.push(tagPart(jamb, HOUSE_PARTS.trim));
    }
    const lintel = new BoxGeometry(0.298, 0.036, 0.022);
    lintel.translate(0, 0.142, side * frameZ);
    geoms.push(tagPart(lintel, HOUSE_PARTS.trim));
  }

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

const LONGSHIP = {
  halfLength: 0.52,
  halfBeam: 0.2,
  // TASK-024: dry interior sole sits above the lake surface (local y ≈ -0.02
  // once mounted) and the taller gunwales give the hull real freeboard.
  midshipGunwaleY: 0.16,
  endGunwaleY: 0.32,
  midshipKeelY: -0.1,
  endKeelY: -0.035,
  deckY: 0.045,
  stations: 12,
} as const;

/** Bilge profile: [beam fraction, depth fraction] from keel to gunwale. */
const LONGSHIP_BILGE: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.55, 0.34],
  [0.88, 0.7],
  [1, 1],
];

function longshipHalfBeam(x: number): number {
  const t = Math.min(1, Math.abs(x) / LONGSHIP.halfLength);
  return Math.max(
    0.008,
    LONGSHIP.halfBeam * Math.pow(Math.max(0, 1 - Math.pow(t, 2.2)), 0.72),
  );
}

function longshipGunwaleY(x: number): number {
  const t = Math.min(1, Math.abs(x) / LONGSHIP.halfLength);
  return LONGSHIP.midshipGunwaleY + (LONGSHIP.endGunwaleY - LONGSHIP.midshipGunwaleY) * Math.pow(t, 2.2);
}

function longshipKeelY(x: number): number {
  const t = Math.min(1, Math.abs(x) / LONGSHIP.halfLength);
  return LONGSHIP.midshipKeelY + (LONGSHIP.endKeelY - LONGSHIP.midshipKeelY) * Math.pow(t, 2);
}

/**
 * Shield slots along both gunwales: five per side, from stern to bow. Shared
 * with `NordicWorld` so the instanced shields follow the TASK-024 hull.
 */
export const LONGSHIP_SHIELD_SLOTS: ReadonlyArray<{ x: number; y: number; z: number }> = (() => {
  const slots: { x: number; y: number; z: number }[] = [];
  for (const side of [-1, 1]) {
    for (const x of [-0.34, -0.17, 0, 0.17, 0.34]) {
      slots.push({
        x,
        y: longshipGunwaleY(x) - 0.05,
        z: side * (longshipHalfBeam(x) + 0.018),
      });
    }
  }
  return slots;
})();

type Point3 = [number, number, number];

/** Open-top clinker hull shell (outer + inner faces + gunwale rails). */
function createLongshipShellGeometry(): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const pushTriangle = (a: Point3, b: Point3, c: Point3) => {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length;
    ny /= length;
    nz /= length;
    positions.push(...a, ...b, ...c);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(0, 0, 0, 0, 0, 0);
  };

  const pushQuad = (a: Point3, b: Point3, c: Point3, d: Point3, flip: boolean) => {
    if (flip) {
      pushTriangle(a, c, b);
      pushTriangle(a, d, c);
    } else {
      pushTriangle(a, b, c);
      pushTriangle(a, c, d);
    }
  };

  const outer: Point3[][][] = [];
  const inner: Point3[][][] = [];
  for (let i = 0; i <= LONGSHIP.stations; i += 1) {
    const x = -LONGSHIP.halfLength + (2 * LONGSHIP.halfLength * i) / LONGSHIP.stations;
    const beam = longshipHalfBeam(x);
    const keel = longshipKeelY(x);
    const gunwale = longshipGunwaleY(x);
    const outerSides: Point3[][] = [];
    const innerSides: Point3[][] = [];
    for (const side of [-1, 1]) {
      outerSides.push(
        LONGSHIP_BILGE.map(([beamFraction, depthFraction]) => [
          x,
          keel + (gunwale - keel) * depthFraction,
          side * beam * beamFraction,
        ]),
      );
      innerSides.push(
        LONGSHIP_BILGE.map(([beamFraction, depthFraction]) => [
          x,
          LONGSHIP.deckY + (gunwale - LONGSHIP.deckY) * depthFraction,
          side * beam * 0.84 * beamFraction,
        ]),
      );
    }
    outer.push(outerSides);
    inner.push(innerSides);
  }

  for (let i = 0; i < LONGSHIP.stations; i += 1) {
    for (let s = 0; s < 2; s += 1) {
      const flipOuter = s === 1; // left side (-Z) reverses winding
      for (let k = 0; k < LONGSHIP_BILGE.length - 1; k += 1) {
        pushQuad(
          outer[i][s][k],
          outer[i + 1][s][k],
          outer[i + 1][s][k + 1],
          outer[i][s][k + 1],
          flipOuter,
        );
        pushQuad(
          inner[i][s][k],
          inner[i + 1][s][k],
          inner[i + 1][s][k + 1],
          inner[i][s][k + 1],
          !flipOuter,
        );
      }
      // Gunwale rail joining the outer and inner top edges.
      const top = LONGSHIP_BILGE.length - 1;
      pushQuad(
        outer[i][s][top],
        outer[i + 1][s][top],
        inner[i + 1][s][top],
        inner[i][s][top],
        flipOuter,
      );
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  return geometry;
}

/**
 * Longship (TASK-024): slender open-top clinker hull with curved gunwales,
 * raised dragon-head prow, curled stern tail, and a proper waterline.
 * Shields, mast, yard, sail, and steering oar are mounted by `NordicWorld`.
 */
export function createLongshipHullGeometry(): BufferGeometry {
  const shell = createLongshipShellGeometry();

  const prow = new TubeGeometry(
    new CatmullRomCurve3([
      new Vector3(0.47, 0.18, 0),
      new Vector3(0.56, 0.29, 0),
      new Vector3(0.65, 0.42, 0),
      new Vector3(0.76, 0.48, 0),
    ]),
    14,
    0.024,
    6,
    false,
  );
  const head = new ConeGeometry(0.06, 0.18, 5);
  head.rotateZ(-Math.PI / 2);
  head.translate(0.83, 0.49, 0);

  const tail = new TubeGeometry(
    new CatmullRomCurve3([
      new Vector3(-0.47, 0.18, 0),
      new Vector3(-0.56, 0.3, 0),
      new Vector3(-0.66, 0.43, 0),
      new Vector3(-0.7, 0.53, 0),
      new Vector3(-0.64, 0.59, 0),
      new Vector3(-0.58, 0.55, 0),
    ]),
    16,
    0.024,
    6,
    false,
  );

  const geoms = [shell, prow, head, tail];
  const merged = mergeBufferGeometries(geoms);
  for (const geometry of geoms) {
    geometry.dispose();
  }
  return merged;
}

/**
 * Elevated biome terrain (TASK-021B): a square grid over the world circle
 * with per-vertex height + biome color from the pure samplers, and analytic
 * normals from finite differences. Flat under the arena, rolling hills
 * beyond, rising rim under the mountains, lake basin pressed below water.
 */
export function createTerrainGeometry(): BufferGeometry {
  const { size, step } = TERRAIN_MESH;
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
