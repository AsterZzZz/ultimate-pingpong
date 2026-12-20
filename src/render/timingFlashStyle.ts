import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  ShaderMaterial,
} from 'three';

/**
 * [B-08] Golden timing flash style (`TASK-020B`, render-only).
 *
 * Replaces the flat ink-backed bars with soft additive gradient beams and a
 * central halo: tapered HDR core + warm low-energy glow + lens-flare halo, no
 * ink outlines. Core/glow colors are HDR so selective bloom (`Effects.tsx`)
 * makes the cross flare dramatically; the glow stays below the bloom threshold
 * until it overlaps the core. All geometry shares one pre-built 4-beam buffer,
 * so the flash is three draw calls total.
 */
export const TIMING_FLASH = {
  preTicks: 14,
  holdTicks: 2,
  fadeEndTicks: -18,
  gap: 0.14,
  horizontalLength: 3.3,
  verticalLength: 2.3,
  glowWidth: 0.36,
  coreWidth: 0.062,
  haloSize: 1.05,
  preRampIntensity: 0.46,
  preRampMinLength: 0.62,
  /** Warm amber-gold outer glow (luminance stays under the 1.05 bloom cut). */
  glowColor: [1.75, 0.78, 0.14] as const,
  /** White-hot gold core, HDR for strong selective bloom. */
  coreColor: [5.2, 3.65, 1.3] as const,
  /** Amber-gold halo around the ball. */
  haloColor: [4.6, 2.85, 0.72] as const,
  glowIntensity: 0.95,
  coreIntensity: 1,
  haloIntensity: 0.9,
} as const;

export interface TimingFlashState {
  /** 0..1 overall opacity/intensity. */
  intensity: number;
  /** 0.62..1 visible beam length fraction (shortened during ramp/fade). */
  lengthFactor: number;
  /** 0..1 halo expansion factor. */
  haloFactor: number;
}

const IDLE_STATE: TimingFlashState = {
  intensity: 0,
  lengthFactor: TIMING_FLASH.preRampMinLength,
  haloFactor: 0,
};

/**
 * Pure tick-based timeline for the timing cue.
 * - `ticksLeft` in (0, preTicks]: quadratic pre-ramp toward the ball.
 * - `ticksLeft` in [-holdTicks, 0]: full flash.
 * - `ticksLeft` down to fadeEndTicks: quadratic fade out before contact.
 */
export function getTimingFlashState(ticksLeft: number): TimingFlashState {
  if (!Number.isFinite(ticksLeft)) {
    return IDLE_STATE;
  }

  if (ticksLeft > 0 && ticksLeft <= TIMING_FLASH.preTicks) {
    const ramp = 1 - ticksLeft / TIMING_FLASH.preTicks;
    return {
      intensity: TIMING_FLASH.preRampIntensity * ramp * ramp,
      lengthFactor:
        TIMING_FLASH.preRampMinLength +
        (1 - TIMING_FLASH.preRampMinLength) * ramp,
      haloFactor: 0.3 + 0.45 * ramp,
    };
  }

  if (ticksLeft <= 0 && ticksLeft >= TIMING_FLASH.fadeEndTicks) {
    if (ticksLeft >= -TIMING_FLASH.holdTicks) {
      return { intensity: 1, lengthFactor: 1, haloFactor: 1 };
    }
    const fadeSpan = Math.abs(TIMING_FLASH.fadeEndTicks) - TIMING_FLASH.holdTicks;
    const fade = Math.min(
      Math.max(1 - (Math.abs(ticksLeft) - TIMING_FLASH.holdTicks) / fadeSpan, 0),
      1,
    );
    return {
      intensity: fade * fade,
      lengthFactor: 0.82 + 0.18 * fade,
      haloFactor: fade,
    };
  }

  return IDLE_STATE;
}

export interface TimingFlashBeamSpec {
  dx: number;
  dy: number;
  length: number;
}

export const TIMING_FLASH_BEAMS: readonly TimingFlashBeamSpec[] = [
  { dx: 1, dy: 0, length: TIMING_FLASH.horizontalLength },
  { dx: -1, dy: 0, length: TIMING_FLASH.horizontalLength },
  { dx: 0, dy: 1, length: TIMING_FLASH.verticalLength },
  { dx: 0, dy: -1, length: TIMING_FLASH.verticalLength },
];

export const TIMING_FLASH_BEAM_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const TIMING_FLASH_BEAM_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uLength;
uniform float uSharpness;
uniform float uHeadBoost;
varying vec2 vUv;
void main() {
  float u = vUv.x / max(uLength, 0.05);
  if (u > 1.0) {
    discard;
  }
  float x = clamp(u, 0.0, 1.0);
  float cross = (vUv.y - 0.5) * 2.0;
  float taper = mix(1.0, 2.8, pow(x, 0.85));
  float profile = exp(-cross * cross * taper * taper * uSharpness);
  float ends = smoothstep(0.0, 0.045, x) * pow(1.0 - x, 1.2);
  float head = exp(-x * 2.4) * uHeadBoost;
  float intensity = profile * ends * (0.42 + head) * uOpacity;
  if (intensity <= 0.001) {
    discard;
  }
  gl_FragColor = vec4(uColor * intensity, 1.0);
}
`;

export const TIMING_FLASH_HALO_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const TIMING_FLASH_HALO_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uCoreBoost;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p * vec2(1.0, 1.28));
  float halo = exp(-r * r * 5.2);
  float core = exp(-r * r * 34.0);
  float lens = exp(-abs(p.y) * 24.0) * exp(-abs(p.x) * 3.0) * 0.22 * uCoreBoost;
  float intensity = (halo * 0.34 + core * 1.05 + lens) * uOpacity;
  if (intensity <= 0.001) {
    discard;
  }
  gl_FragColor = vec4(uColor * intensity, 1.0);
}
`;

export type TimingFlashLayer = 'glow' | 'core' | 'halo';

/**
 * Builds one BufferGeometry containing all four beams, with uv.x running from
 * the centre gap (0) to the beam tip (1) and uv.y across the beam width (0..1).
 */
export function createTimingFlashBeamGeometry(width: number): BufferGeometry {
  const half = width / 2;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const beam of TIMING_FLASH_BEAMS) {
    const px = -beam.dy;
    const py = beam.dx;
    const sx = beam.dx * TIMING_FLASH.gap;
    const sy = beam.dy * TIMING_FLASH.gap;
    const ex = sx + beam.dx * beam.length;
    const ey = sy + beam.dy * beam.length;
    const base = positions.length / 3;

    positions.push(
      sx - px * half,
      sy - py * half,
      0,
      ex - px * half,
      ey - py * half,
      0,
      ex + px * half,
      ey + py * half,
      0,
      sx + px * half,
      sy + py * half,
      0,
    );
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

export function createTimingFlashMaterial(layer: TimingFlashLayer): ShaderMaterial {
  const color = new Color();
  if (layer === 'halo') {
    color.setRGB(...TIMING_FLASH.haloColor);
  } else if (layer === 'core') {
    color.setRGB(...TIMING_FLASH.coreColor);
  } else {
    color.setRGB(...TIMING_FLASH.glowColor);
  }

  const isHalo = layer === 'halo';
  const isCore = layer === 'core';

  return new ShaderMaterial({
    vertexShader: isHalo
      ? TIMING_FLASH_HALO_VERTEX_SHADER
      : TIMING_FLASH_BEAM_VERTEX_SHADER,
    fragmentShader: isHalo
      ? TIMING_FLASH_HALO_FRAGMENT_SHADER
      : TIMING_FLASH_BEAM_FRAGMENT_SHADER,
    uniforms: isHalo
      ? {
          uColor: { value: color },
          uOpacity: { value: 0 },
          uCoreBoost: { value: 1 },
        }
      : {
          uColor: { value: color },
          uOpacity: { value: 0 },
          uLength: { value: 1 },
          uSharpness: { value: isCore ? 5.2 : 2.1 },
          uHeadBoost: { value: isCore ? 1.45 : 0.65 },
        },
    transparent: true,
    blending: AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
  });
}
