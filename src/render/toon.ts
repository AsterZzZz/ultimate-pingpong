import { DataTexture, NearestFilter, RGBAFormat } from 'three';

export const INK = '#0b1020';
export const PAPER = '#fbf7ea';

let cachedToonRamp: DataTexture | null = null;

/**
 * 4-step cel-shading ramp shared by every MeshToonMaterial in the scene.
 * Nearest filtering keeps hard toon bands.
 */
export function getToonRamp(): DataTexture {
  if (cachedToonRamp) {
    return cachedToonRamp;
  }

  const steps = [92, 152, 214, 255];
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((value, index) => {
    data[index * 4] = value;
    data[index * 4 + 1] = value;
    data[index * 4 + 2] = value;
    data[index * 4 + 3] = 255;
  });

  const ramp = new DataTexture(data, steps.length, 1, RGBAFormat);
  ramp.minFilter = NearestFilter;
  ramp.magFilter = NearestFilter;
  ramp.generateMipmaps = false;
  ramp.needsUpdate = true;
  cachedToonRamp = ramp;
  return ramp;
}
