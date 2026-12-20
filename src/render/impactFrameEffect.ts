import { BlendFunction, Effect } from 'postprocessing';
import { Color, Uniform, Vector2 } from 'three';
import type { ImpactDirector } from '../app/timeController';
import { getAccentColor, getImpactStyle } from './impactStyle';

const fragmentShader = /* glsl */ `
uniform float uStrength;
uniform float uFreeze;
uniform float uBurst;
uniform float uFreezeProgress;
uniform float uBurstProgress;
uniform float uLines;
uniform float uFlash;
uniform vec2 uFocus;
uniform vec3 uAccent;

float lumaAt(const in vec2 p) {
  return dot(texture2D(inputBuffer, clamp(p, 0.0, 1.0)).rgb, vec3(0.2126, 0.7152, 0.0722));
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 color = inputColor.rgb;

  if (uStrength <= 0.0001) {
    outputColor = vec4(color, inputColor.a);
    return;
  }

  // Monochrome impact frame: posterized duotone, ink edges, radial speed lines.
  if (uFreeze > 0.001) {
    float l = dot(color, vec3(0.2126, 0.7152, 0.0722));
    float poster = floor(clamp(l, 0.0, 1.0) * 4.0 + 0.5) / 4.0;
    float contrast = smoothstep(0.08, 0.92, poster);

    vec2 px = texelSize * 1.5;
    float lR = lumaAt(uv + vec2(px.x, 0.0));
    float lL = lumaAt(uv - vec2(px.x, 0.0));
    float lU = lumaAt(uv + vec2(0.0, px.y));
    float lD = lumaAt(uv - vec2(0.0, px.y));
    float edge = smoothstep(0.08, 0.34, abs(lR - lL) + abs(lU - lD));

    vec3 mono = mix(vec3(0.035, 0.045, 0.075), vec3(0.985, 0.97, 0.92), contrast);
    mono = mix(mono, vec3(0.02, 0.025, 0.045), edge * 0.88);

    // Brief white snap as the frame lands.
    float snap = (1.0 - smoothstep(0.0, 0.35, uFreezeProgress)) * 0.5;
    mono = mix(mono, vec3(1.0), snap);

    vec2 d = uv - uFocus;
    d.x *= aspect;
    float r = length(d);
    float a = atan(d.y, d.x);
    float spokes = smoothstep(0.55, 0.98, sin(a * 44.0 + sin(a * 5.0) * 2.0));
    float drift = 0.15 * uFreezeProgress;
    float ring = smoothstep(0.12 + drift, 0.42 + drift, r) * (1.0 - smoothstep(0.78, 1.12, r));
    float linesMask = spokes * ring * uLines;
    mono = mix(mono, vec3(1.0), linesMask * 0.85);

    float vignette = smoothstep(1.3, 0.35, r * 1.1);
    mono *= mix(0.7, 1.0, vignette);

    color = mix(color, mono, uFreeze);
  }

  // Color burst: scene color returns with an accent flash that decays.
  if (uBurst > 0.001) {
    float decay = 1.0 - uBurstProgress;
    float flash = decay * decay * uFlash;
    color = mix(color, vec3(1.0), flash * 0.7);
    color += uAccent * flash * 0.45;
  }

  outputColor = vec4(color, inputColor.a);
}
`;

/**
 * [B-06] Fullscreen post-processing effect for the monochrome impact frame
 * and color-burst flash. Runs inside the existing EffectComposer buffer.
 */
export class ImpactFrameEffect extends Effect {
  constructor() {
    super('ImpactFrameEffect', fragmentShader, {
      blendFunction: BlendFunction.SRC,
      uniforms: new Map<string, Uniform>([
        ['uStrength', new Uniform(0)],
        ['uFreeze', new Uniform(0)],
        ['uBurst', new Uniform(0)],
        ['uFreezeProgress', new Uniform(0)],
        ['uBurstProgress', new Uniform(0)],
        ['uLines', new Uniform(0)],
        ['uFlash', new Uniform(0)],
        ['uFocus', new Uniform(new Vector2(0.5, 0.5))],
        ['uAccent', new Uniform(new Color('#f5f1e6'))],
      ]),
    });
  }

  /**
   * Syncs every uniform from the Impact Director and the projected contact UV.
   * Call once per frame before the composer renders (stays allocation-free).
   */
  syncFromDirector(director: ImpactDirector, focusUv: Vector2, reducedMotion: boolean): void {
    const phase = director.phase;
    const shaderActive = phase === 'freeze' || phase === 'burst';
    const style = getImpactStyle(director.tier, director.shank);

    const strength = this.uniforms.get('uStrength');
    const freeze = this.uniforms.get('uFreeze');
    const burst = this.uniforms.get('uBurst');
    const freezeProgress = this.uniforms.get('uFreezeProgress');
    const burstProgress = this.uniforms.get('uBurstProgress');
    const lines = this.uniforms.get('uLines');
    const flash = this.uniforms.get('uFlash');
    const focus = this.uniforms.get('uFocus');
    const accent = this.uniforms.get('uAccent');

    if (strength) strength.value = shaderActive ? 1 : 0;
    if (freeze) freeze.value = phase === 'freeze' ? 1 : 0;
    if (burst) burst.value = phase === 'burst' ? 1 : 0;
    if (freezeProgress) freezeProgress.value = director.phaseProgress;
    if (burstProgress) burstProgress.value = director.phaseProgress;
    if (lines) lines.value = reducedMotion ? 0 : style.freezeLines;
    if (flash) flash.value = style.flash * (reducedMotion ? 0.35 : 1);
    if (focus) focus.value.copy(focusUv);
    if (accent) accent.value.copy(getAccentColor(style));
  }
}
