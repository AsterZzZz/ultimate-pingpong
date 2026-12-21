import { BlendFunction, Effect } from 'postprocessing';
import { Uniform, Vector2 } from 'three';
import type { ImpactPhase } from '../app/timeController';
import type { QualitySetting } from '../persistence/storage';
import { resolvePerformanceTier } from './performance';

/**
 * [B-06] Post FX (`TASK-020`, render-only).
 *
 * One full-screen effect inside the existing `EffectComposer` that runs
 * before selective bloom and the impact-frame pass:
 * - subtle color grading (saturation, contrast, warm highlights),
 * - soft edge vignette,
 * - edge-weighted chromatic aberration,
 * - impact radial blur around the projected contact point during the
 *   freeze/burst/slomo impact sequence.
 *
 * Quality picks the radial-blur tap budget and chromatic-aberration strength;
 * Reduced Motion makes the entire effect a no-op (early return in shader), so
 * bloom + the monochrome impact frame keep their existing Reduced Motion
 * behavior. Never allocates in `syncFromDirector` and never touches simulation.
 */

export type PostFxTier = 'high' | 'low';

export interface PostFxTierConfig {
  /** Multiplier for grading/vignette (0..1). */
  grade: number;
  /** Multiplier for the vignette strength. */
  vignette: number;
  /** Multiplier for chromatic-aberration offset. */
  chromaticAberration: number;
  /** Radial-blur sample count (center tap is extra). */
  radialBlurTaps: number;
}

export interface PostFxDirectorState {
  phase: ImpactPhase;
  phaseProgress: number;
}

export const POST_FX = {
  tiers: {
    high: {
      grade: 1,
      vignette: 1,
      chromaticAberration: 1,
      radialBlurTaps: 6,
    },
    low: {
      grade: 1,
      vignette: 1,
      chromaticAberration: 0.6,
      radialBlurTaps: 3,
    },
  } as Readonly<Record<PostFxTier, PostFxTierConfig>>,
  maxRadialBlurTaps: 6,
  grade: {
    contrast: 1.04,
    saturation: 1.05,
    warm: [1.016, 1.004, 0.982] as const,
  },
  vignette: {
    strength: 0.18,
    inner: 0.34,
    outer: 0.92,
    horizontalScale: 1.12,
  },
  chromaticAberration: {
    /** UV offset factor at the screen edge (multiplied by centered UV). */
    edgeOffset: 0.0018,
  },
  radialBlur: {
    /** Maximum radial sample displacement during freeze (fraction of focus distance). */
    freeze: 0.055,
    /** Decaying burst follow-through. */
    burst: 0.034,
    /** Gentle slow-motion follow-through (Perfect Counter). */
    slomo: 0.014,
    /** Low tier scales down radial displacement as well as tap count. */
    lowScale: 0.72,
  },
} as const;

const fragmentShader = /* glsl */ `
uniform float uActive;
uniform float uGrade;
uniform float uVignette;
uniform float uCA;
uniform float uImpactBlur;
uniform float uTaps;
uniform vec2 uFocus;

vec3 sampleScene(const in vec2 p) {
  return texture2D(inputBuffer, clamp(p, vec2(0.0), vec2(1.0))).rgb;
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 color = inputColor.rgb;

  if (uActive <= 0.0001) {
    outputColor = vec4(color, inputColor.a);
    return;
  }

  // Impact radial blur: pull samples toward the contact point for a zoom smear.
  if (uImpactBlur > 0.0001) {
    vec2 delta = uv - uFocus;
    vec3 accum = color;
    float total = 1.0;
    int taps = int(uTaps + 0.5);
    for (int i = 1; i <= POSTFX_MAX_TAPS; i++) {
      if (i > taps) {
        break;
      }
      float t = float(i) / float(taps);
      vec2 p = uv - delta * (t * uImpactBlur);
      float weight = 1.0 - 0.6 * t;
      accum += sampleScene(p) * weight;
      total += weight;
    }
    color = accum / total;
  }

  // Subtle edge-weighted chromatic aberration.
  if (uCA > 0.0001) {
    vec2 centered = uv - 0.5;
    vec2 offset = centered * uCA;
    vec3 shifted = color;
    shifted.r = sampleScene(uv + offset).r;
    shifted.b = sampleScene(uv - offset).b;
    color = mix(color, shifted, 0.85);
  }

  // Gentle grading: saturation, contrast, then a slight warm highlight tint.
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(luma), color, mix(1.0, POSTFX_SATURATION, uGrade));
  color = (color - 0.5) * mix(1.0, POSTFX_CONTRAST, uGrade) + 0.5;
  color *= mix(vec3(1.0), POSTFX_WARM, uGrade);
  color = max(color, vec3(0.0));

  // Soft edge vignette, slightly wider horizontally.
  vec2 vpos = (uv - 0.5) * vec2(POSTFX_VIG_HORIZONTAL, 1.0);
  float vignette = smoothstep(POSTFX_VIG_INNER, POSTFX_VIG_OUTER, length(vpos));
  color *= 1.0 - POSTFX_VIGNETTE_STRENGTH * uVignette * vignette;

  outputColor = vec4(color, inputColor.a);
}
`;

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

export function resolvePostFxTier(quality: QualitySetting): PostFxTier {
  return resolvePerformanceTier(quality);
}

/** Reduced Motion disables the whole post-FX layer (0 = inert). */
export function getPostFxActive(reducedMotion: boolean): number {
  return reducedMotion ? 0 : 1;
}

/**
 * Pure radial-blur timeline: strongest during the monochrome freeze, decaying
 * through the color burst and slomo follow-through; zero while idle or under
 * Reduced Motion.
 */
export function getImpactRadialBlur(
  phase: ImpactPhase,
  phaseProgress: number,
  tier: PostFxTier,
  reducedMotion: boolean,
): number {
  if (reducedMotion) {
    return 0;
  }
  const progress = clamp01(Number.isFinite(phaseProgress) ? phaseProgress : 0);
  const tierScale = tier === 'low' ? POST_FX.radialBlur.lowScale : 1;

  switch (phase) {
    case 'freeze':
      return POST_FX.radialBlur.freeze * tierScale * (1 - 0.35 * progress);
    case 'burst': {
      const decay = 1 - progress;
      return POST_FX.radialBlur.burst * tierScale * decay * decay;
    }
    case 'slomo':
      return POST_FX.radialBlur.slomo * tierScale * (1 - progress);
    default:
      return 0;
  }
}

export function getChromaticAberration(
  tier: PostFxTier,
  reducedMotion: boolean,
): number {
  if (reducedMotion) {
    return 0;
  }
  return POST_FX.chromaticAberration.edgeOffset * POST_FX.tiers[tier].chromaticAberration;
}

/**
 * [B-06] Composite post-FX effect: grading, vignette, chromatic aberration,
 * and impact radial blur in a single sample pass. Inert when `uActive` is 0.
 */
export class PostFXEffect extends Effect {
  constructor() {
    super('PostFXEffect', fragmentShader, {
      blendFunction: BlendFunction.SRC,
      defines: new Map<string, string>([
        ['POSTFX_MAX_TAPS', String(POST_FX.maxRadialBlurTaps)],
        ['POSTFX_CONTRAST', POST_FX.grade.contrast.toFixed(4)],
        ['POSTFX_SATURATION', POST_FX.grade.saturation.toFixed(4)],
        [
          'POSTFX_WARM',
          `vec3(${POST_FX.grade.warm.map((value) => value.toFixed(4)).join(', ')})`,
        ],
        ['POSTFX_VIG_INNER', POST_FX.vignette.inner.toFixed(4)],
        ['POSTFX_VIG_OUTER', POST_FX.vignette.outer.toFixed(4)],
        ['POSTFX_VIG_HORIZONTAL', POST_FX.vignette.horizontalScale.toFixed(4)],
        ['POSTFX_VIGNETTE_STRENGTH', POST_FX.vignette.strength.toFixed(4)],
      ]),
      uniforms: new Map<string, Uniform>([
        ['uActive', new Uniform(0)],
        ['uGrade', new Uniform(0)],
        ['uVignette', new Uniform(0)],
        ['uCA', new Uniform(0)],
        ['uImpactBlur', new Uniform(0)],
        ['uTaps', new Uniform(POST_FX.tiers.high.radialBlurTaps)],
        ['uFocus', new Uniform(new Vector2(0.5, 0.5))],
      ]),
    });
  }

  /**
   * Syncs every uniform from the Impact Director, projected contact UV,
   * Reduced Motion, and quality tier. Allocation-free; call once per frame.
   */
  syncFromDirector(
    director: PostFxDirectorState,
    focusUv: Vector2,
    reducedMotion: boolean,
    tier: PostFxTier,
  ): void {
    const active = getPostFxActive(reducedMotion);
    const config = POST_FX.tiers[tier];

    const uActive = this.uniforms.get('uActive');
    const uGrade = this.uniforms.get('uGrade');
    const uVignette = this.uniforms.get('uVignette');
    const uCA = this.uniforms.get('uCA');
    const uImpactBlur = this.uniforms.get('uImpactBlur');
    const uTaps = this.uniforms.get('uTaps');
    const uFocus = this.uniforms.get('uFocus');

    if (uActive) uActive.value = active;
    if (uGrade) uGrade.value = active * config.grade;
    if (uVignette) uVignette.value = active * config.vignette;
    if (uCA) {
      uCA.value = active * getChromaticAberration(tier, reducedMotion);
    }
    if (uTaps) uTaps.value = config.radialBlurTaps;
    if (uImpactBlur) {
      uImpactBlur.value = getImpactRadialBlur(
        director.phase,
        director.phaseProgress,
        tier,
        reducedMotion,
      );
    }
    if (uFocus) uFocus.value.copy(focusUv);
  }
}
