import { Color, DoubleSide, NormalBlending, ShaderMaterial } from 'three';

/**
 * [B-04] Rival Smash telegraph aura style (`TASK-020D`).
 *
 * Restores the original readable hex-ring silhouette (saturated red core glow
 * + counter-rotating inner/outer hex rings + ink backing) and adds extra flare
 * with HDR additive glow duplicates, a soft radial bloom halo, and slightly
 * larger pulse/scale. The additive red layers sit above the 1.05 bloom cut so
 * selective bloom gives the aura a glowing halo while the normal-blended hex
 * rings and ink backing keep it crisp over bright grass.
 */
export const RIVAL_AURA = {
  coreHex: '#ff2f1e',
  ringHex: '#ff1b12',
  outerHex: '#d10f0c',
  coreRadius: 0.47,
  ringRadii: [0.48, 0.6, 6] as const,
  outerRadii: [0.7, 0.76, 6] as const,
  inkRadii: [0.455, 0.62, 6] as const,
  inkOpacity: 0.35,
  glowCoreRadius: 0.51,
  glowRingRadii: [0.47, 0.63, 6] as const,
  glowOuterRadii: [0.69, 0.8, 6] as const,
  haloSize: 1.18,
  baseScale: 0.95,
  progressScale: 0.15,
  pulseScale: 0.1,
  /**
   * HDR red glow colors: luminance > 1.05 for selective bloom, with near-zero
   * green/blue so tone mapping keeps the glow unmistakably red (not orange).
   */
  glowCoreColor: [5.6, 0.06, 0.03] as const,
  glowRingColor: [5.4, 0.05, 0.025] as const,
  glowOuterColor: [4.9, 0.05, 0.02] as const,
  haloColor: [5.2, 0.05, 0.02] as const,
} as const;

export const RIVAL_AURA_CORE_COLOR = new Color(RIVAL_AURA.coreHex);
export const RIVAL_AURA_RING_COLOR = new Color(RIVAL_AURA.ringHex);
export const RIVAL_AURA_OUTER_COLOR = new Color(RIVAL_AURA.outerHex);
export const RIVAL_AURA_GLOW_CORE_COLOR = new Color().setRGB(
  ...RIVAL_AURA.glowCoreColor,
);
export const RIVAL_AURA_GLOW_RING_COLOR = new Color().setRGB(
  ...RIVAL_AURA.glowRingColor,
);
export const RIVAL_AURA_GLOW_OUTER_COLOR = new Color().setRGB(
  ...RIVAL_AURA.glowOuterColor,
);
export const RIVAL_AURA_HALO_COLOR = new Color().setRGB(...RIVAL_AURA.haloColor);

export const RIVAL_AURA_HALO_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const RIVAL_AURA_HALO_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r >= 1.0) {
    discard;
  }
  float breathe = 0.88 + 0.12 * sin(uTime * 11.0) * sin(uTime * 4.3 + 1.1);
  float glow = exp(-r * r * 3.4) * (1.0 - smoothstep(0.72, 1.0, r));
  float hot = exp(-r * r * 14.0) * 0.55;
  float intensity = clamp((glow + hot) * uOpacity * breathe, 0.0, 1.0);
  if (intensity <= 0.002) {
    discard;
  }
  gl_FragColor = vec4(uColor, intensity);
}
`;

export function createRivalAuraHaloMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: RIVAL_AURA_HALO_VERTEX_SHADER,
    fragmentShader: RIVAL_AURA_HALO_FRAGMENT_SHADER,
    uniforms: {
      uColor: { value: RIVAL_AURA_HALO_COLOR.clone() },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    blending: NormalBlending,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
  });
}

/** Re-export for tests: HDR additive glow colors stay red-dominant. */
export function getRivalAuraGlowColors(): readonly (readonly [number, number, number])[] {
  return [
    RIVAL_AURA.glowCoreColor,
    RIVAL_AURA.glowRingColor,
    RIVAL_AURA.glowOuterColor,
    RIVAL_AURA.haloColor,
  ];
}
