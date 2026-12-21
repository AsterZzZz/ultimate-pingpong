import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  ShaderMaterial,
} from 'three';

/**
 * [B-02] Flowing comet trail for Smash / heavy-strike balls (`TASK-020D`,
 * render-only).
 *
 * Replaces the rigid velocity-aligned quad from TASK-020C with a history-
 * sampled ribbon: `CometTrail.tsx` keeps recent ball positions and rebuilds a
 * camera-facing ribbon along that path, so direction changes/bounces bend and
 * flow instead of flipping instantaneously. Colors are intentionally dimmer —
 * only a subtle head core crosses the bloom threshold; the orange/magenta/
 * violet body stays below it for a smoky fire trail rather than a white glare.
 * No textures; deterministic presentation time; frozen under Reduced Motion.
 */
export const COMET_TRAIL = {
  minSpeed: 0.6,
  fullSpeed: 9.5,
  lengthMin: 0.85,
  lengthMax: 1.95,
  width: 0.5,
  headSize: 0.68,
  headIntensity: 0.55,
  intensityMin: 0.55,
  intensityMax: 0.72,
  heatMin: 0.55,
  heatMax: 0.9,
  ribbonPoints: 14,
  sampleCapacity: 48,
  sampleInterval: 0.012,
  minTrailDuration: 0.1,
  maxTrailDuration: 0.32,
  maxFrameDeltaMs: 80,
  /** Dim flame palette: only headCore crosses the 1.05 bloom cut. */
  headCoreColor: [1.7, 1.1, 0.62] as const,
  headHaloColor: [1.15, 0.36, 0.08] as const,
  bodyOrange: [1.35, 0.36, 0.07] as const,
  bodyPink: [0.82, 0.14, 0.52] as const,
  tailViolet: [0.2, 0.24, 0.82] as const,
} as const;

export interface CometTrailProfile {
  visible: boolean;
  length: number;
  intensity: number;
  heat: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(Math.max(value, 0), 1);
}

/**
 * Writes the speed/power profile into `out` (no allocation; used per frame by
 * `CometTrail` in `TASK-013`).
 */
export function writeCometTrailProfile(
  speed: number,
  power: number,
  out: CometTrailProfile,
): CometTrailProfile {
  const s = Number.isFinite(speed) ? Math.max(speed, 0) : 0;
  const p = clamp01(power);
  const span = Math.max(COMET_TRAIL.fullSpeed - COMET_TRAIL.minSpeed, 1e-3);
  const t = clamp01((s - COMET_TRAIL.minSpeed) / span);
  out.visible = s >= COMET_TRAIL.minSpeed;
  out.length =
    COMET_TRAIL.lengthMin + (COMET_TRAIL.lengthMax - COMET_TRAIL.lengthMin) * t;
  out.intensity =
    COMET_TRAIL.intensityMin +
    (COMET_TRAIL.intensityMax - COMET_TRAIL.intensityMin) * p;
  out.heat = COMET_TRAIL.heatMin + (COMET_TRAIL.heatMax - COMET_TRAIL.heatMin) * p;
  return out;
}

/** Pure speed/power mapping for the comet trail (length, intensity, heat). */
export function getCometTrailProfile(speed: number, power: number): CometTrailProfile {
  return writeCometTrailProfile(speed, power, {
    visible: false,
    length: 0,
    intensity: 0,
    heat: 0,
  });
}

/** Converts the desired world-space trail length to a sampled history span. */
export function getCometTrailDuration(length: number, speed: number): number {
  const s = Number.isFinite(speed)
    ? Math.max(speed, COMET_TRAIL.minSpeed)
    : COMET_TRAIL.minSpeed;
  const target = Number.isFinite(length) ? Math.max(length, 0) : 0;
  return Math.min(
    Math.max(target / s, COMET_TRAIL.minTrailDuration),
    COMET_TRAIL.maxTrailDuration,
  );
}

/**
 * Preallocated ribbon geometry: `pointCount` pairs of left/right vertices.
 * uv.x is 0/1 across the ribbon, uv.y runs 0 (head at the ball) → 1 (tail).
 * Positions are rewritten in world space each frame.
 */
export function createCometTrailGeometry(
  pointCount: number = COMET_TRAIL.ribbonPoints,
): BufferGeometry {
  const points = Math.max(2, Math.floor(pointCount));
  const positions = new Float32Array(points * 2 * 3);
  const uvs = new Float32Array(points * 2 * 2);
  const indices: number[] = [];

  for (let index = 0; index < points; index += 1) {
    const v = index / (points - 1);
    const base = index * 2;
    uvs[base * 2] = 0;
    uvs[base * 2 + 1] = v;
    uvs[(base + 1) * 2] = 1;
    uvs[(base + 1) * 2 + 1] = v;
    if (index < points - 1) {
      const a = base;
      const b = base + 1;
      const c = base + 2;
      const d = base + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new BufferGeometry();
  const positionAttribute = new BufferAttribute(positions, 3);
  positionAttribute.setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', positionAttribute);
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

const COMET_NOISE_GLSL = /* glsl */ `
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return v;
}
`;

export const COMET_TRAIL_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const COMET_TRAIL_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform float uHeat;
varying vec2 vUv;
${COMET_NOISE_GLSL}
void main() {
  float y = clamp(vUv.y, 0.0, 1.0);
  float x = (vUv.x - 0.5) * 2.0;
  float radial = abs(x);
  float body = pow(max(1.0 - radial, 0.0), 1.7);

  float n = fbm(vec2(x * 2.8 + 2.0, y * 5.5 - uTime * 4.2));
  float streaks = fbm(vec2(x * 6.5, y * 2.4 - uTime * 5.6));
  float filaments = smoothstep(0.16, 0.78, body * 0.75 + n * 0.55 - y * 0.1);
  float taperFade = 1.0 - smoothstep(0.55, 1.0, y);
  float rootFade = smoothstep(0.0, 0.03, y);
  float alpha = body * filaments * taperFade * rootFade * (0.72 + 0.4 * streaks);

  float heat = exp(-y * 4.4) * smoothstep(0.15, 0.85, body);
  vec3 color = mix(vec3(0.2, 0.24, 0.82), vec3(0.82, 0.14, 0.52), smoothstep(0.04, 0.38, y));
  color = mix(
    color,
    vec3(1.35, 0.36, 0.07),
    smoothstep(0.12, 0.68, body) * (1.0 - smoothstep(0.4, 1.0, y))
  );
  color = mix(color, vec3(1.7, 1.1, 0.62), heat * 0.85);
  color += vec3(1.35, 0.36, 0.07) * pow(body, 3.0) * (1.0 - y * 0.55);

  // Dim ember flecks streaming down the tail.
  float fleckSeed = fbm(vec2(x * 9.0, y * 8.0 - uTime * 6.5));
  float fleck = pow(max(fleckSeed - 0.74, 0.0) * 3.2, 2.4);
  color += vec3(1.6, 0.85, 0.35) * fleck * 0.8;
  alpha = clamp(alpha + fleck * body * 0.32, 0.0, 1.0);

  if (alpha <= 0.002) {
    discard;
  }
  gl_FragColor = vec4(color * alpha * uOpacity * mix(0.75, 1.05, uHeat), 1.0);
}
`;

export const COMET_HEAD_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform float uHeat;
varying vec2 vUv;
${COMET_NOISE_GLSL}
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r >= 1.0) {
    discard;
  }
  float wobble =
    0.88 + 0.12 * sin(uTime * 12.0) + 0.06 * sin(uTime * 19.7);
  float halo = exp(-r * r * 3.8);
  float core = exp(-r * r * 22.0);
  float flame = fbm(vec2(vUv.x * 4.0 + 3.0, vUv.y * 4.5 - uTime * 3.2));
  float alpha =
    (halo * 0.42 + core * 0.95) *
    (1.0 - smoothstep(0.72, 1.0, r)) *
    (0.82 + 0.3 * flame) *
    wobble;
  vec3 color = mix(
    vec3(1.15, 0.36, 0.08),
    vec3(1.7, 1.1, 0.62),
    clamp(core * 0.9 + 0.1, 0.0, 1.0)
  );
  if (alpha <= 0.002) {
    discard;
  }
  gl_FragColor = vec4(color * alpha * uOpacity * 0.75, 1.0);
}
`;

export function createCometTrailMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: COMET_TRAIL_VERTEX_SHADER,
    fragmentShader: COMET_TRAIL_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uHeat: { value: 1 },
    },
    transparent: true,
    blending: AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
    fog: false,
  });
}

export function createCometHeadMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: COMET_TRAIL_VERTEX_SHADER,
    fragmentShader: COMET_HEAD_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uHeat: { value: 1 },
    },
    transparent: true,
    blending: AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
    fog: false,
  });
}
