import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  ShaderMaterial,
} from 'three';

/**
 * [B-04] Rival Smash telegraph aura style (`TASK-020C`, render-only).
 *
 * Replaces the flat hex rings + ink backing with a single billboarded
 * procedural fire shader: translucent rising flame tongues with noise-driven
 * sway/filaments, a violet-magenta fringe, red-orange body, HDR yellow-white
 * core, a soft racket halo, and drifting embers. Additive + toneMapped off so
 * selective bloom makes it glow like the timing flare; no ink or hard rings.
 */
export const RIVAL_AURA = {
  width: 1.5,
  height: 1.85,
  baseScale: 0.94,
  progressScale: 0.18,
  pulseScale: 0.06,
  seed: 3.7,
  /** HDR fire palette anchors (core/halo bloom above the 1.05 threshold). */
  coreColor: [4.4, 1.65, 0.4] as const,
  bodyColor: [2.6, 0.42, 0.12] as const,
  tipColor: [1.35, 0.18, 0.5] as const,
  violetColor: [0.8, 0.16, 1.25] as const,
  haloColor: [1.9, 0.22, 0.08] as const,
  emberColor: [4.2, 2.0, 0.7] as const,
} as const;

/** Centered billboard quad: uv.x across, uv.y bottom→top (flame rise). */
export function createRivalAuraGeometry(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(
      [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0],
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

export const RIVAL_AURA_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const RIVAL_AURA_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform float uProgress;
uniform float uSeed;
varying vec2 vUv;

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
    p = p * 2.03 + vec2(13.7, 7.9);
    a *= 0.5;
  }
  return v;
}

void main() {
  float t = uTime * (0.9 + 0.55 * uProgress);
  float x = (vUv.x - 0.5) * 2.0;
  float root = 0.16;
  float fy = (vUv.y - root) / (1.0 - root);
  if (fy < 0.0 || fy > 1.0) {
    discard;
  }

  // Soft radial glow hugging the racket.
  vec2 centered = (vUv - 0.5) * 2.0;
  float r = length(centered * vec2(1.0, 0.92));
  float halo = exp(-r * r * 3.2);

  // Layered rising flame tongues.
  float n1 = fbm(vec2(x * 2.2 + uSeed, fy * 2.6 - t * 1.9));
  float n2 = fbm(vec2(x * 4.6 - uSeed * 1.7, fy * 4.8 - t * 3.1));
  float sway = (fbm(vec2(fy * 2.1 - t * 1.25, 7.7 + uSeed)) - 0.5) * 0.55 * fy;
  float cx = x - sway - 0.1 * sin(fy * 8.0 - t * 4.0) * fy;
  float width =
    mix(0.78, 0.16, smoothstep(0.02, 0.92, fy)) * (0.72 + 0.36 * n1);
  float tongue = 1.0 - smoothstep(width * 0.35, width, abs(cx));
  tongue *= smoothstep(0.0, 0.1, fy);
  tongue *= 1.0 - smoothstep(0.68, 1.0, fy);
  tongue *=
    smoothstep(0.26, 0.78, n1 * 0.65 + n2 * 0.45 + tongue * 0.2);

  // Hot inner core nearer the base / center.
  float coreField =
    (1.0 - smoothstep(0.0, 0.55, abs(cx))) *
    (1.0 - smoothstep(0.0, 0.62, fy)) *
    smoothstep(0.3, 0.8, n2);

  // Rising ember flecks.
  float emberSeed = fbm(vec2(cx * 9.0, fy * 9.0 - t * 4.5));
  float ember =
    pow(max(emberSeed - 0.72, 0.0) * 3.6, 2.0) * smoothstep(0.05, 0.2, fy);

  float alpha =
    halo * 0.32 * (0.7 + 0.5 * n1) +
    tongue * 0.85 +
    coreField * 0.55 +
    ember * 0.7;
  alpha *= uIntensity;
  if (alpha <= 0.003) {
    discard;
  }

  vec3 color = mix(
    vec3(0.8, 0.16, 1.25),
    vec3(1.35, 0.18, 0.5),
    smoothstep(0.1, 0.55, fy)
  );
  color = mix(color, vec3(2.6, 0.42, 0.12), smoothstep(0.15, 0.7, tongue));
  color = mix(color, vec3(4.4, 1.65, 0.4), coreField);
  color = mix(color, vec3(1.9, 0.22, 0.08), halo * 0.55);
  color += vec3(4.2, 2.0, 0.7) * ember;
  gl_FragColor = vec4(color * alpha, 1.0);
}
`;

export function createRivalAuraMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: RIVAL_AURA_VERTEX_SHADER,
    fragmentShader: RIVAL_AURA_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uProgress: { value: 0 },
      uSeed: { value: RIVAL_AURA.seed },
    },
    transparent: true,
    blending: AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
  });
}
