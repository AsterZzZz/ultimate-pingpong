import { describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import {
  createLonghouseGeometry,
  createPalisadeGeometry,
  createSteppedPeakGeometry,
  createTerrainGeometry,
} from './nordicGeometry';

function isInstanced(attribute: unknown): boolean {
  if (typeof attribute !== 'object' || attribute === null) {
    return false;
  }
  return (attribute as { isInstancedBufferAttribute?: boolean }).isInstancedBufferAttribute === true;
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

  it('builds the stepped peak with regular vertex attributes and a sane box', () => {
    const geometry = createSteppedPeakGeometry();
    expect(isInstanced(geometry.attributes.position)).toBe(false);
    expect(isInstanced(geometry.attributes.normal)).toBe(false);
    expect(isInstanced(geometry.attributes.uv)).toBe(false);
    geometry.computeBoundingBox();
    const size = new Vector3();
    geometry.boundingBox!.getSize(size);
    expect(size.y).toBeGreaterThan(0.9);
    expect(size.x).toBeGreaterThan(0.9);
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
