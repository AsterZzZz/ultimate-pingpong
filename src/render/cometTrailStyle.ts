import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  ShaderMaterial,
} from 'three';

/**
 * [B-02] Fiery comet trail for Smash / heavy-strike balls (`TASK-020C`,
 * render-only). A billboarded procedural plume (white-hot head → orange →
 * magenta → violet fringe) plus an additive glowing head, fed by the existing
 * selective bloom. No textures, no per-frame allocations, deterministic
 * presentation time, frozen under Reduced Motion.
 */
export const COMET_TRAIL = {
  minSpeed: 0.6,
  fullSpeed: 9.5,
  lengthMin: 0.85,
  lengthMax: 1.95,
  width: 0.58,
  headSize: 0.82,
  heatMin: 0.75,
  heatMax: 1.25,
  /** HDR palette anchors (above the 1.05 bloom threshold for glow layers). */
  headCoreColor: [4.6, 3.2, 2.0] as const,
  headHaloColor: [3.4, 0.95, 0.2] as const,
  bodyOrange: [3.2, 0.85, 0.16] as const,
  bodyPink: [2.1, 0.3, 1.35] as const,
  tailViolet: [0.45, 0.55, 2.05] as const,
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

/** Pure speed/power mapping for the comet trail (length, intensity, heat). */
export function getCometTrailProfile(speed: number, power: number): CometTrailProfile {
  const s = Number.isFinite(speed) ? Math.max(speed, 0) : 0;
  const p = clamp01(power);
  const span = Math.max(COMET_TRAIL.fullSpeed - COMET_TRAIL.minSpeed, 1e-3);
  const t = clamp01((s - COMET_TRAIL.minSpeed) / span);
  return {
    visible: s >= COMET_TRAIL.minSpeed,
    length:
      COMET_TRAIL.lengthMin + (COMET_TRAIL.lengthMax - COMET_TRAIL.lengthMin) * t,
    intensity: 0.85 + 0.15 * p,
    heat: COMET_TRAIL.heatMin + (COMET_TRAIL.heatMax - COMET_TRAIL.heatMin) * p,
  };
}

/** Quad anchored at the head (uv.y = 0) and extending to the tail (uv.y = 1). */
export function createCometTrailGeometry(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(
      [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0],
      3,
    ),
  );
  geometry.setAttribute(
    'uv',
    new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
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
  if (y > 0.999) {
    discard;
  }

  float envelope = mix(0.95, 0.1, pow(y, 0.62));
  float flameWave = 0.86 + 0.14 * sin(y * 13.0 - uTime * 6.2);
  float width = envelope * flameWave;
  float sway = (fbm(vec2(y * 2.4 - uTime * 1.5, 4.1)) - 0.5) * 0.42 * y;
  float cx = x - sway;
  float radial = abs(cx) / max(width, 0.001);
  if (radial >= 1.0) {
    discard;
  }

  float body = pow(1.0 - radial, 1.5);
  float n = fbm(vec2(cx * 3.1 + 2.0, y * 5.2 - uTime * 4.4));
  float streaks = fbm(vec2(cx * 7.5, y * 2.1 - uTime * 5.4));
  float filaments = smoothstep(0.2, 0.82, body * 0.72 + n * 0.62 - y * 0.12);
  float taperFade = 1.0 - smoothstep(0.5, 1.0, y);
  float rootFade = smoothstep(0.0, 0.035, y);
  float alpha = body * filaments * taperFade * rootFade * (0.82 + 0.34 * streaks);

  float heat = exp(-y * 4.2) * smoothstep(0.15, 0.85, body);
  vec3 color = mix(vec3(0.45, 0.55, 2.05), vec3(2.1, 0.3, 1.35), smoothstep(0.03, 0.34, y));
  color = mix(
    color,
    vec3(3.2, 0.85, 0.16),
    smoothstep(0.12, 0.68, body) * (1.0 - smoothstep(0.4, 1.0, y))
  );
  color = mix(color, vec3(4.6, 3.2, 2.0), heat);
  color += vec3(3.2, 0.85, 0.16) * pow(body, 3.0) * (1.0 - y * 0.55);

  // Bright comet flecks / embers streaming down the tail.
  float fleckSeed = fbm(vec2(cx * 11.0, y * 8.0 - uTime * 7.0));
  float fleck = pow(max(fleckSeed - 0.7, 0.0) * 3.2, 2.4);
  color += vec3(4.6, 2.9, 1.6) * fleck;
  alpha = clamp(alpha + fleck * body * 0.45, 0.0, 1.0);

  if (alpha <= 0.002) {
    discard;
  }
  gl_FragColor = vec4(color * alpha * uOpacity * uHeat, 1.0);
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
    (halo * 0.5 + core * 1.15) *
    (1.0 - smoothstep(0.78, 1.0, r)) *
    (0.82 + 0.3 * flame) *
    wobble;
  vec3 color = mix(
    vec3(3.4, 0.95, 0.2),
    vec3(4.6, 3.2, 2.0),
    clamp(core * 0.9 + 0.12, 0.0, 1.0)
  );
  if (alpha <= 0.002) {
    discard;
  }
  gl_FragColor = vec4(color * alpha * uOpacity * uHeat, 1.0);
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
  });
}
