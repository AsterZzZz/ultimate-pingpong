import { AdditiveBlending, Color, DoubleSide, ShaderMaterial } from 'three';
import type { QualitySetting } from '../persistence/storage';
import { resolvePerformanceTier } from './performance';

/**
 * [B-01] God rays (`TASK-020`, render-only).
 *
 * Additive sun-shaft cards with scrolling procedural noise. Every card is a
 * camera-facing plane positioned in the air off the sunlit side of the arena;
 * the shader draws a tapered, wispy beam along the card's local X axis.
 *
 * - Pure deterministic presentation: the only time input is the clamped frame
 *   delta accumulated by `GodRays.tsx`, never simulation time or wall clock.
 * - Zero extra render targets and no screen-space pass: six additive quads at
 *   most (three on the low tier) keep the cost well below a half-res pass.
 * - Reduced Motion hides every card (`getGodRayStrength` returns 0).
 * - Colors stay below the 1.05 selective-bloom threshold so only the HDR
 *   timing flash and impact accents bloom.
 */

export type GodRayTier = 'high' | 'low';

export interface GodRayCard {
  /** World-space card center; kept outside the menu/point camera orbit. */
  position: readonly [number, number, number];
  /** Plane width along the beam axis (world units). */
  length: number;
  /** Plane height across the beam (world units). */
  thickness: number;
  /** Screen-plane rotation around the view axis (radians, positive tilts up-right). */
  angle: number;
  /** Deterministic noise/phase seed in [0, 1). */
  seed: number;
  /** Warm sun-shaft tint; kept below the selective bloom threshold. */
  color: string;
  /** Peak additive contribution. */
  intensity: number;
  /** Per-card noise scroll multiplier. */
  speed: number;
}

export const GOD_RAY_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const GOD_RAY_FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uIntensity;
uniform vec3 uColor;
varying vec2 vUv;

float hash21(const in vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float valueNoise(const in vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(const in vec2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  vec2 q = p;
  for (int i = 0; i < 3; i++) {
    value += amplitude * valueNoise(q);
    q = q * 2.03 + vec2(17.1, 9.2);
    amplitude *= 0.5;
  }
  return value;
}

void main() {
  // Local X runs along the beam from the near end (0) to the far end (1).
  float along = vUv.x;
  float across = vUv.y * 2.0 - 1.0;

  float scroll = uTime * (0.42 + uSeed * 0.3) + uSeed * 23.0;
  float broad = fbm(vec2(along * 2.6 - scroll, across * 1.35 + uSeed * 11.0));
  float fine = valueNoise(vec2(along * 7.5 - scroll * 1.45, across * 2.4 + uSeed * 7.0));
  float wisps = smoothstep(0.24, 0.86, broad * 0.72 + fine * 0.46);

  float envelope = smoothstep(0.02, 0.26, along) * (1.0 - smoothstep(0.74, 0.99, along));
  float width = mix(0.34, 0.68, along);
  float wobble = (broad - 0.5) * 0.26;
  float crossSection = 1.0 - smoothstep(width * 0.32, width, abs(across + wobble));
  crossSection *= 1.0 - smoothstep(0.76, 1.0, abs(across));

  float breath = 0.9 + 0.1 * sin(uTime * 0.55 + uSeed * 31.0);
  float alpha = envelope * crossSection * wisps * uIntensity * breath;
  if (alpha <= 0.0005) {
    discard;
  }

  vec3 color = uColor * (0.88 + broad * 0.24);
  gl_FragColor = vec4(color, alpha);
}
`;

export const GOD_RAYS = {
  /** Presentation delta clamp (ms), matching the wind clock. */
  maxFrameDeltaMs: 80,
  tierCards: {
    high: 6,
    low: 3,
  } as Readonly<Record<GodRayTier, number>>,
} as const;

/**
 * Six deterministic shafts around the sunlit right/back quarter of the arena.
 * Card centers stay outside the 5.55-unit menu/point orbit so the camera never
 * passes through a card; the first three entries are the low-tier subset.
 */
export const GOD_RAY_CARDS: readonly GodRayCard[] = [
  {
    position: [5.8, 1.15, 3.2],
    length: 9.4,
    thickness: 2.8,
    angle: 0.58,
    seed: 0.11,
    color: '#ffe8b4',
    intensity: 0.24,
    speed: 0.9,
  },
  {
    position: [5.2, 0.75, 4.4],
    length: 8.2,
    thickness: 2.4,
    angle: 0.66,
    seed: 0.43,
    color: '#ffdf9c',
    intensity: 0.2,
    speed: 1.05,
  },
  {
    position: [6.9, 0.55, 2.8],
    length: 8.8,
    thickness: 2.6,
    angle: 0.54,
    seed: 0.77,
    color: '#fff0c8',
    intensity: 0.18,
    speed: 0.78,
  },
  {
    position: [6.6, 1.0, 1.8],
    length: 8.6,
    thickness: 2.3,
    angle: 0.62,
    seed: 0.29,
    color: '#ffe2a6',
    intensity: 0.19,
    speed: 0.96,
  },
  {
    position: [7.4, 1.4, 3.8],
    length: 10.2,
    thickness: 3.1,
    angle: 0.5,
    seed: 0.61,
    color: '#ffedb8',
    intensity: 0.15,
    speed: 0.72,
  },
  {
    position: [4.9, 1.35, 4.9],
    length: 8.4,
    thickness: 2.2,
    angle: 0.7,
    seed: 0.91,
    color: '#ffe6ad',
    intensity: 0.16,
    speed: 1.12,
  },
];

export function resolveGodRayTier(quality: QualitySetting): GodRayTier {
  return resolvePerformanceTier(quality);
}

export function getGodRayCardCount(tier: GodRayTier): number {
  return GOD_RAYS.tierCards[tier];
}

export function getGodRayCards(tier: GodRayTier): readonly GodRayCard[] {
  return GOD_RAY_CARDS.slice(0, getGodRayCardCount(tier));
}

/** Reduced Motion disables god rays entirely. */
export function getGodRayStrength(reducedMotion: boolean): number {
  return reducedMotion ? 0 : 1;
}

/** Builds one additive shader material per card (uniforms updated per frame). */
export function createGodRayMaterial(card: GodRayCard): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: card.seed },
      uIntensity: { value: card.intensity },
      uColor: { value: new Color(card.color) },
    },
    vertexShader: GOD_RAY_VERTEX_SHADER,
    fragmentShader: GOD_RAY_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: AdditiveBlending,
    side: DoubleSide,
    toneMapped: false,
    // TASK-021: the shaft shader has no fog chunks; fog:true would make the
    // renderer refresh a missing fogColor uniform every frame.
    fog: false,
  });
}
