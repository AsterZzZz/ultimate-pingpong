import { describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import {
  HOUSE_PARTS,
  LONGSHIP_SHIELD_SLOTS,
  createJaggedPeakGeometry,
  createLonghouseGeometry,
  createLongshipHullGeometry,
  createPalisadeGeometry,
  createRoofPrismGeometry,
  createTerrainGeometry,
} from './nordicGeometry';
import { NORDIC_WORLD } from './nordicLayout';

function isInstanced(attribute: unknown): boolean {
  if (typeof attribute !== 'object' || attribute === null) {
    return false;
  }
  return (attribute as { isInstancedBufferAttribute?: boolean }).isInstancedBufferAttribute === true;
}

/** Every non-degenerate triangle must wind the same way its normals face. */
function expectOutwardWinding(geometry: BufferGeometry): void {
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const index = geometry.index;
  const count = index ? index.count : position.count;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  const face = new Vector3();
  const stored = new Vector3();
  let checked = 0;
  for (let i = 0; i + 2 < count; i += 3) {
    const ia = index ? index.getX(i) : i;
    const ib = index ? index.getX(i + 1) : i + 1;
    const ic = index ? index.getX(i + 2) : i + 2;
    a.fromBufferAttribute(position, ia);
    b.fromBufferAttribute(position, ib);
    c.fromBufferAttribute(position, ic);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    face.crossVectors(ab, ac);
    if (face.lengthSq() < 1e-12) {
      continue;
    }
    stored.fromBufferAttribute(normal, ia);
    expect(face.dot(stored), `triangle ${i / 3} winding vs normal`).toBeGreaterThan(0);
    checked += 1;
  }
  expect(checked).toBeGreaterThan(0);
}

/**
 * TASK-021C regression guard: per-vertex data (position/normal/uv/color) must
 * use regular `BufferAttribute`s. Using `InstancedBufferAttribute` for them
 * makes three.js bind the attribute with a per-instance divisor and the mesh
 * collapses to a single vertex — the ground/village/towers became invisible.
 */
describe('Nordic world geometry attributes (TASK-021C)', () => {
  it('builds the terrain with regular vertex attributes', () => {
    const geometry = createTerrainGeometry();
    expect(geometry.attributes.position.count).toBeGreaterThan(1000);
    expect(isInstanced(geometry.attributes.position)).toBe(false);
    expect(isInstanced(geometry.attributes.normal)).toBe(false);
    expect(isInstanced(geometry.attributes.color)).toBe(false);
    expect(geometry.index).not.toBeNull();
    geometry.dispose();
  });

  it('builds the jagged peak with regular vertex attributes and unit bounds', () => {
    const geometry = createJaggedPeakGeometry();
    expect(isInstanced(geometry.attributes.position)).toBe(false);
    expect(isInstanced(geometry.attributes.normal)).toBe(false);
    expect(isInstanced(geometry.attributes.uv)).toBe(false);
    geometry.computeBoundingBox();
    const size = new Vector3();
    geometry.boundingBox!.getSize(size);
    // Unit height (-0.5..0.5) and a normalized ~unit footprint: the ridge
    // pattern is deliberately asymmetric, so one axis spans the full width.
    expect(size.y).toBeGreaterThan(0.95);
    expect(size.y).toBeLessThanOrEqual(1.05);
    expect(size.x).toBeGreaterThan(0.6);
    expect(size.x).toBeLessThanOrEqual(1.05);
    expect(size.z).toBeGreaterThan(0.6);
    expect(size.z).toBeLessThanOrEqual(1.05);
    expect(Math.max(size.x, size.z)).toBeGreaterThan(0.9);
    // Pointed apex: only a small slice of vertices sits at the very top.
    const position = geometry.attributes.position;
    let topVerts = 0;
    for (let i = 0; i < position.count; i += 1) {
      if (position.getY(i) > 0.499) {
        topVerts += 1;
      }
    }
    expect(topVerts).toBeGreaterThan(0);
    expect(topVerts).toBeLessThan(position.count / 3);
    geometry.dispose();
  });

  it('builds the longhouse and palisade with regular vertex attributes', () => {
    for (const geometry of [createLonghouseGeometry(), createPalisadeGeometry()]) {
      expect(isInstanced(geometry.attributes.position)).toBe(false);
      expect(isInstanced(geometry.attributes.normal)).toBe(false);
      expect(isInstanced(geometry.attributes.uv)).toBe(false);
      geometry.computeBoundingBox();
      const size = new Vector3();
      new Box3().copy(geometry.boundingBox!).getSize(size);
      expect(size.length()).toBeGreaterThan(0.2);
      geometry.dispose();
    }
  });
});

describe('house roof winding (TASK-022B fix)', () => {
  it('winds both roof slopes and both gable ends outward (no culled faces)', () => {
    const roof = createRoofPrismGeometry(0.53, 0.25, 0.17, 0.47);
    expectOutwardWinding(roof);
    roof.dispose();
  });

  it('winds every triangle of the merged longhouse outward', () => {
    const house = createLonghouseGeometry();
    expectOutwardWinding(house);
    house.dispose();
  });
});

describe('longhouse part tags + stone chimney (TASK-024)', () => {
  it('tags walls, roof, chimney, and trim separately with regular attributes', () => {
    const house = createLonghouseGeometry();
    const part = house.attributes.aPart;
    expect(part, 'aPart attribute').toBeDefined();
    expect(isInstanced(part)).toBe(false);
    const parts = new Set<number>();
    for (let i = 0; i < part.count; i += 1) {
      parts.add(part.getX(i));
    }
    expect([...parts].sort((a, b) => a - b)).toEqual([
      HOUSE_PARTS.wall,
      HOUSE_PARTS.roof,
      HOUSE_PARTS.chimney,
      HOUSE_PARTS.trim,
    ]);

    const chimney = NORDIC_WORLD.village.chimney;
    const chimneyTop = chimney.baseY + chimney.height + chimney.capHeight;
    const position = house.attributes.position;
    let chimneyVertices = 0;
    for (let i = 0; i < part.count; i += 1) {
      if (part.getX(i) !== HOUSE_PARTS.chimney) {
        continue;
      }
      chimneyVertices += 1;
      // Every stone-tagged vertex belongs to the chimney body/cap bounds and
      // rises above the roof slope (no stray roof fragments painted stone).
      expect(position.getX(i)).toBeGreaterThanOrEqual(chimney.x - chimney.width / 2 - chimney.capOverhang - 1e-4);
      expect(position.getX(i)).toBeLessThanOrEqual(chimney.x + chimney.width / 2 + chimney.capOverhang + 1e-4);
      expect(position.getZ(i)).toBeGreaterThanOrEqual(chimney.z - chimney.depth / 2 - chimney.capOverhang - 1e-4);
      expect(position.getZ(i)).toBeLessThanOrEqual(chimney.z + chimney.depth / 2 + chimney.capOverhang + 1e-4);
      expect(position.getY(i)).toBeGreaterThanOrEqual(chimney.baseY - 1e-4);
      expect(position.getY(i)).toBeLessThanOrEqual(chimneyTop + 1e-4);
    }
    expect(chimneyVertices).toBeGreaterThan(40);
    // The cap + body extend well above the roof apex (0.17 + 0.30 = 0.47).
    expect(chimneyTop).toBeGreaterThan(NORDIC_WORLD.village.wallBox[1] / 2 + NORDIC_WORLD.village.roofHeight + 0.08);
    house.dispose();
  });
});

describe('longship model (TASK-024)', () => {
  it('builds a slender open hull with regular attributes and separate shields', () => {
    const hull = createLongshipHullGeometry();
    expect(isInstanced(hull.attributes.position)).toBe(false);
    expect(isInstanced(hull.attributes.normal)).toBe(false);
    hull.computeBoundingBox();
    const size = new Vector3();
    hull.boundingBox!.getSize(size);
    // Long, narrow hull with an extended prow/tail (old hull was a 0.95 block).
    expect(size.x).toBeGreaterThan(1.4);
    expect(size.z).toBeLessThan(0.5);
    expect(size.x / size.z).toBeGreaterThan(3);
    // Waterline: hull depth stays centered around the group origin.
    expect(hull.boundingBox!.min.y).toBeLessThan(-0.05);
    expect(hull.boundingBox!.max.y).toBeLessThan(0.7);

    expect(LONGSHIP_SHIELD_SLOTS.length).toBe(10);
    for (const slot of LONGSHIP_SHIELD_SLOTS) {
      expect(Math.abs(slot.z)).toBeGreaterThan(0.1);
      expect(slot.y).toBeGreaterThan(0.05);
      expect(slot.y).toBeLessThan(0.3);
    }
    hull.dispose();
  });
});
