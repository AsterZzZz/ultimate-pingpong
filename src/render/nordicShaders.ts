import {
  AdditiveBlending,
  BackSide,
  Color,
  DoubleSide,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import type { DataTexture } from 'three';
import { DAY_NIGHT } from './dayNight';
import type { DayNightState } from './dayNight';
import { resolvePerformanceTier } from './performance';
import { WIND_COMMON_GLSL } from './wind';
import type { WindUniforms } from './wind';

/**
 * [B-01] Nordic world shaders (`TASK-021`, render-only).
 *
 * Custom cel materials for the miniature Nordic environment, all sampling the
 * shared 4-step toon ramp: sky dome (gradient + sun/moon discs + grid stars +
 * wind-scrolled aurora), snow-capped rocky mountains, cel water with analytic
 * normals and a sun glint, glowing-window village houses, cel fire, warm brazier
 * glow, and chimney smoke puffs. Scene materials include the ACES tone-mapping
 * + output color-space chunks like the built-in toon materials, so they can
 * never cross the 1.05 selective-bloom threshold; the additive fire/glow
 * materials skip tone mapping (god-ray convention) and are authored raw ≤ 1.0.
 */

/** Authored-brightness guardrails for the selective-bloom contract. */
export const NORDIC_CAPS = {
  /** toneMapped:false additive materials: raw output must stay ≤ this. */
  emissiveRawMax: 1.0,
  /** Tone-mapped scene materials: raw pre-ACES ceiling (can never bloom). */
  litRawMax: 2.6,
} as const;

export type NordicTier = 'high' | 'low';

export function resolveNordicTier(quality: import('../persistence/storage').QualitySetting): NordicTier {
  return resolvePerformanceTier(quality);
}

/** Star grid density per tier (fraction of direction cells that are stars). */
export const NORDIC_STAR_DENSITY: Record<NordicTier, number> = {
  high: 0.008,
  low: 0.0035,
};

export const NORDIC_PALETTE = {
  // TASK-022C: the mountain green is the exact terrain grass palette
  // (nordicLayout's BIOME_GRASS_A/B reference these same entries) fading to
  // white snow on the upper slopes.
  grassA: [0.365, 0.64, 0.373],
  grassB: [0.298, 0.57, 0.322],
  snow: [0.95, 0.97, 0.99],
  wallA: [0.42, 0.3, 0.2],
  wallB: [0.32, 0.23, 0.15],
  roofA: [0.29, 0.22, 0.15],
  roofB: [0.22, 0.16, 0.11],
  trimA: [0.28, 0.19, 0.12],
  trimB: [0.2, 0.13, 0.08],
  chimneyA: [0.52, 0.53, 0.56],
  chimneyB: [0.34, 0.35, 0.39],
  windowWarm: '#ffb45c',
  foam: [0.9, 0.95, 0.98],
  flameCore: [1.0, 0.86, 0.45],
  flameMid: [1.0, 0.5, 0.14],
  flameTip: [0.9, 0.2, 0.06],
  star: [0.85, 0.92, 1.0],
  auroraA: [0.25, 0.85, 0.65],
  auroraB: [0.55, 0.4, 0.95],
  smokeNightWarm: [0.7, 0.58, 0.46],
} as const;

function vec3Glsl(value: readonly number[]): string {
  return `vec3(${value[0].toFixed(3)}, ${value[1].toFixed(3)}, ${value[2].toFixed(3)})`;
}

/** Noise helpers shared by the sky/mountain shaders. */
const NOISE_GLSL = /* glsl */ `
float hash21(const in vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float hash13(const in vec3 p3) {
  vec3 p = fract(p3 * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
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
`;

/** Shared toon lighting block for the custom cel materials. */
const TOON_LIGHT_GLSL = /* glsl */ `
uniform sampler2D uRamp;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform float uMoonIntensity;
uniform vec3 uAmbientColor;
uniform float uAmbientIntensity;

float toonBand(float ndl) {
  return texture2D(uRamp, vec2(ndl * 0.5 + 0.5, 0.5)).r;
}

vec3 toonLight(vec3 baseColor, vec3 normal) {
  float ndlSun = max(dot(normal, uSunDir), 0.0);
  float ndlMoon = max(dot(normal, uMoonDir), 0.0);
  return baseColor * (uAmbientColor * uAmbientIntensity
    + uSunColor * uSunIntensity * toonBand(ndlSun)
    + uMoonColor * uMoonIntensity * toonBand(ndlMoon));
}
`;

const TONEMAP_TAIL = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

// `common` already pulls in `colorspace_pars_fragment` (r187); only the
// tone-mapping pars need an explicit include.
const FRAGMENT_PARS = /* glsl */ `
#include <common>
#include <tonemapping_pars_fragment>
`;

export const SKY_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldDir;

void main() {
  // Dome is centered on the camera: local position IS the view direction.
  vWorldDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const SKY_FRAGMENT_SHADER = /* glsl */ `
${FRAGMENT_PARS}
${NOISE_GLSL}
uniform vec3 uSunDir;
uniform vec3 uSunDiscColor;
uniform float uSunDiscBright;
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform vec3 uZenithColor;
uniform vec3 uHorizonColor;
uniform float uNight;
uniform float uStars;
uniform float uAurora;
uniform float uStarDensity;
uniform float uWindTime;
uniform float uWindStrength;
varying vec3 vWorldDir;

void main() {
  vec3 dir = normalize(vWorldDir);
  float up = max(dir.y, 0.0);
  vec3 color = mix(uHorizonColor, uZenithColor, pow(up, 0.55));

  // Sun disc + soft halo (authored so the tone-mapped total stays sub-bloom).
  float dSun = dot(dir, uSunDir);
  float disc = smoothstep(0.99966, 0.9998, dSun);
  float glow = pow(max(dSun, 0.0), 260.0) * 0.5 + pow(max(dSun, 0.0), 64.0) * 0.2;
  color += uSunDiscColor * (disc + glow) * uSunDiscBright;

  // Cel moon: hash craters + banded shade.
  float dMoon = dot(dir, uMoonDir);
  float mDisc = smoothstep(0.99978, 0.9999, dMoon);
  if (mDisc > 0.0) {
    vec3 mLocal = normalize(dir - uMoonDir * dMoon);
    float crater = step(0.84, hash13(floor(mLocal * 42.0))) * 0.2;
    float shade = step(mLocal.y, -0.12) * 0.22;
    color += uMoonColor * mDisc * (1.0 - crater - shade) * uNight;
  }

  // Toon "gem" stars on a coarse direction grid, fading in at night.
  vec3 cell = floor(dir * 90.0);
  float h = hash13(cell);
  float star = step(1.0 - uStarDensity, h) * smoothstep(0.02, 0.12, dir.y);
  float twinkle = 0.75 + 0.25 * sin(uWindTime * 2.4 + h * 47.0) * uWindStrength;
  color += vec3(0.85, 0.92, 1.0) * star * twinkle * uStars;

  // Aurora curtains over the far horizon; hidden under Reduced Motion.
  float t = dir.y + 0.34;
  if (t > 0.0 && uAurora > 0.0) {
    float c = (dir.x / t) * 0.55 - uWindTime * 0.035 * uWindStrength;
    float s = (dir.z / t) * 1.1;
    float n = fbm(vec2(c, s));
    float curtain = smoothstep(0.42, 0.78, n)
      * smoothstep(0.0, 0.4, t)
      * (1.0 - smoothstep(0.55, 0.95, abs(c)));
    vec3 aurCol = mix(vec3(0.25, 0.85, 0.65), vec3(0.55, 0.4, 0.95), fbm(vec2(c + 3.7, s * 0.6)));
    color += aurCol * curtain * uAurora * uWindStrength;
  }

  gl_FragColor = vec4(color, 1.0);
  ${TONEMAP_TAIL}
}
`;

export const MOUNTAIN_VERTEX_SHADER = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec3 aData;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vSeed;
varying float vSnowLine;

void main() {
  vec3 worldPos = (instanceMatrix * vec4(position, 1.0)).xyz;
  // Non-uniform instance scale: divide the normal by the per-axis scale
  // before rotating, so facet light follows the true surface orientation.
  vec3 scaleComp = vec3(
    length(instanceMatrix[0].xyz),
    length(instanceMatrix[1].xyz),
    length(instanceMatrix[2].xyz)
  );
  vec3 nScaled = normal / max(scaleComp, vec3(0.0001));
  vec3 worldNormal = normalize(mat3(instanceMatrix) * nScaled);
  vWorldPos = worldPos;
  vWorldNormal = worldNormal;
  vSeed = aData.x;
  // World Y where the green lower slope fades into white snow.
  vSnowLine = aData.y;
  vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const MOUNTAIN_FRAGMENT_SHADER = /* glsl */ `
${FRAGMENT_PARS}
#include <fog_pars_fragment>
${NOISE_GLSL}
${TOON_LIGHT_GLSL}
uniform vec3 uHemiSky;
uniform vec3 uHemiGround;
uniform float uHemiIntensity;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vSeed;
varying float vSnowLine;

// Mirrors three's built-in MeshToonMaterial lighting (gradient ramp lookup
// at dotNL*0.5+0.5, hemisphere + ambient indirect, Lambert 1/PI) so the
// mountain's grass green renders with the same color as the terrain grass.
vec3 mountainLight(vec3 baseColor, vec3 normal) {
  float sunCoord = clamp(dot(normal, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
  float moonCoord = clamp(dot(normal, uMoonDir) * 0.5 + 0.5, 0.0, 1.0);
  float sunBand = texture2D(uRamp, vec2(sunCoord, 0.5)).r;
  float moonBand = texture2D(uRamp, vec2(moonCoord, 0.5)).r;
  vec3 hemi = mix(uHemiGround, uHemiSky, 0.5 + 0.5 * normal.y) * uHemiIntensity;
  vec3 light = uAmbientColor * uAmbientIntensity + hemi
    + uSunColor * uSunIntensity * sunBand
    + uMoonColor * uMoonIntensity * moonBand;
  return baseColor * light * 0.31830988618;
}

void main() {
  vec3 n = normalize(vWorldNormal);
  float bandNoise = fbm(vWorldPos.xz * 0.85 + vSeed * 9.0);
  float streak = fbm(vec2((vWorldPos.x + vWorldPos.z) * 1.3 + vSeed * 3.0, vWorldPos.y * 0.3 + vSeed));
  // Grass green on the lower slopes -> white snow on the upper slopes
  // (TASK-022C: no dark rock; green to white like the terrain grass).
  float boundary = vSnowLine + (streak - 0.5) * 1.1;
  float snowAmount = smoothstep(boundary - 0.55, boundary + 0.75, vWorldPos.y + (bandNoise - 0.5) * 0.6);
  vec3 grass = mix(${vec3Glsl(NORDIC_PALETTE.grassB)}, ${vec3Glsl(NORDIC_PALETTE.grassA)}, smoothstep(0.25, 0.8, bandNoise));
  vec3 snow = mix(${vec3Glsl(NORDIC_PALETTE.snow)}, vec3(0.86, 0.9, 0.96), smoothstep(0.55, 0.9, streak) * 0.35);
  vec3 base = mix(grass, snow, snowAmount);

  vec3 lit = mountainLight(base, n);
  gl_FragColor = vec4(lit, 1.0);
  #include <fog_fragment>
  ${TONEMAP_TAIL}
}
`;

export const WATER_VERTEX_SHADER = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uWindTime;
uniform float uWindStrength;
varying vec3 vWorldPos;

float waveHeight(vec3 p) {
  return (
    sin(p.x * 2.3 + uWindTime * 1.35) * 0.045
    + sin(p.z * 3.1 - uWindTime * 1.05) * 0.04
    + sin((p.x + p.z) * 1.7 + uWindTime * 0.8) * 0.03
  ) * uWindStrength;
}

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  worldPos.y += waveHeight(worldPos.xyz);
  vWorldPos = worldPos.xyz;
  vec4 mvPosition = viewMatrix * worldPos;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const WATER_FRAGMENT_SHADER = /* glsl */ `
${FRAGMENT_PARS}
#include <fog_pars_fragment>
${TOON_LIGHT_GLSL}
uniform vec3 uWaterColor;
uniform vec2 uLakeCenter;
uniform float uLakeRadius;
uniform float uWindTime;
uniform float uWindStrength;
varying vec3 vWorldPos;

float waveHeight(vec3 p) {
  return (
    sin(p.x * 2.3 + uWindTime * 1.35) * 0.045
    + sin(p.z * 3.1 - uWindTime * 1.05) * 0.04
    + sin((p.x + p.z) * 1.7 + uWindTime * 0.8) * 0.03
  ) * uWindStrength;
}

void main() {
  // Analytic normal from the same wave field (no tangent noise needed).
  float hx = (cos(vWorldPos.x * 2.3 + uWindTime * 1.35) * 0.1035
    + cos((vWorldPos.x + vWorldPos.z) * 1.7 + uWindTime * 0.8) * 0.051) * uWindStrength;
  float hz = (cos(vWorldPos.z * 3.1 - uWindTime * 1.05) * 0.124
    + cos((vWorldPos.x + vWorldPos.z) * 1.7 + uWindTime * 0.8) * 0.051) * uWindStrength;
  vec3 n = normalize(vec3(-hx, 1.0, -hz));

  float dist = length(vWorldPos.xz - uLakeCenter);
  float toShore = clamp(dist / uLakeRadius, 0.0, 1.0);

  vec3 lit = toonLight(uWaterColor, n);
  // Cel-quantized sun glint, plus a faint moon glint at night.
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float spec = pow(max(dot(n, normalize(uSunDir + viewDir)), 0.0), 26.0);
  lit += uSunColor * uSunIntensity * (floor(spec * 3.0) / 3.0) * 0.85;
  float specM = pow(max(dot(n, normalize(uMoonDir + viewDir)), 0.0), 32.0) * uMoonIntensity * 0.7;
  lit += uMoonColor * specM;

  // Deeper center, foam rim hugging the shore.
  lit *= 0.82 + 0.18 * toShore;
  float foam = smoothstep(0.9, 1.0, toShore)
    * (0.65 + 0.35 * sin(vWorldPos.x * 9.0 + uWindTime * 2.2) * uWindStrength);
  lit = mix(lit, ${vec3Glsl(NORDIC_PALETTE.foam)}, foam * 0.75);

  gl_FragColor = vec4(lit, 1.0);
  #include <fog_fragment>
  ${TONEMAP_TAIL}
}
`;

export const HOUSE_VERTEX_SHADER = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec3 aData;
attribute float aPart;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocal;
varying float vPart;
varying float vSeed;
varying float vWindows;

void main() {
  vec3 worldPos = (instanceMatrix * vec4(position, 1.0)).xyz;
  vWorldPos = worldPos;
  vWorldNormal = normalize(mat3(instanceMatrix) * normal);
  vLocal = position;
  vPart = aPart;
  vSeed = aData.x;
  vWindows = aData.y;
  vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const HOUSE_WALL_FRAGMENT_SHADER = /* glsl */ `
${FRAGMENT_PARS}
${NOISE_GLSL}
#include <fog_pars_fragment>
${TOON_LIGHT_GLSL}
uniform float uNight;
uniform vec3 uWarmWindow;
uniform float uWallHalf;
uniform float uRoofApex;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vLocal;
varying float vPart;
varying float vSeed;
varying float vWindows;

void main() {
  vec3 n = normalize(vWorldNormal);
  vec3 lit;

  // TASK-024: explicit per-vertex part tags replace the bounding-box chimney
  // mask (which also painted a stone rectangle onto the roof slope).
  if (vPart > 2.5) {
    // Dark timber trim: ridge beam, eave beams, door frames.
    vec3 trim = mix(${vec3Glsl(NORDIC_PALETTE.trimA)}, ${vec3Glsl(NORDIC_PALETTE.trimB)}, fract(vSeed * 3.17));
    float grain = 0.9 + 0.1 * step(0.5, fract(vLocal.x * 18.0 + vLocal.y * 5.0 + vSeed));
    lit = toonLight(trim * grain, n);
  } else if (vPart > 1.5) {
    // Coursed stone chimney (TASK-024): staggered blocks + dark mortar.
    float courseV = vLocal.y * 15.0;
    float course = floor(courseV);
    float stagger = mod(course, 2.0) * 0.5;
    float brickU = (vLocal.x + vLocal.z) * 24.0 + stagger + vSeed * 13.0;
    float blockTone = hash21(vec2(floor(brickU), course) + vSeed * 19.0);
    vec3 stoneBase = mix(${vec3Glsl(NORDIC_PALETTE.chimneyA)}, ${vec3Glsl(NORDIC_PALETTE.chimneyB)}, 0.2 + 0.6 * blockTone);
    float mortar = max(step(fract(courseV), 0.16), step(fract(brickU), 0.12));
    stoneBase = mix(stoneBase, ${vec3Glsl(NORDIC_PALETTE.chimneyB)} * 0.55, mortar * 0.75);
    lit = toonLight(stoneBase, n);
  } else if (vPart > 0.5) {
    // Roof: banded thatch with snow clinging to the ridge.
    vec3 base = mix(${vec3Glsl(NORDIC_PALETTE.roofA)}, ${vec3Glsl(NORDIC_PALETTE.roofB)}, fract(vSeed * 5.17));
    base *= 0.9 + 0.1 * step(0.5, fract(vLocal.y * 7.0 + vSeed * 3.0));
    lit = toonLight(base, n);
    float snow = smoothstep(uRoofApex - 0.09, uRoofApex, vLocal.y) * smoothstep(0.45, 0.85, n.y);
    lit = mix(lit, toonLight(${vec3Glsl(NORDIC_PALETTE.snow)}, n), snow);
  } else {
    // Walls: timber planks with warm door/window glow at night.
    vec3 base = mix(${vec3Glsl(NORDIC_PALETTE.wallA)}, ${vec3Glsl(NORDIC_PALETTE.wallB)}, fract(vSeed * 7.31));
    base *= 0.9 + 0.1 * step(0.5, fract(vLocal.y * 6.0 + vSeed));
    lit = toonLight(base, n);

    float glowMask = 0.0;
    if (vWindows > 0.5) {
      float nz = abs(n.z);
      float nx = abs(n.x);
      float door = step(0.5, nz) * step(abs(vLocal.x), 0.13)
        * step(vLocal.y, -0.02) * step(-uWallHalf, vLocal.y);
      float winZ = fract(vSeed * 13.7) * 0.3 - 0.15;
      float win = step(0.5, nx) * step(0.02, vLocal.y) * step(vLocal.y, 0.12)
        * (1.0 - smoothstep(0.015, 0.045, abs(vLocal.z - winZ)));
      glowMask = door + win;
    }
    lit = mix(lit, uWarmWindow, glowMask * uNight * 0.92);
  }

  gl_FragColor = vec4(lit, 1.0);
  #include <fog_fragment>
  ${TONEMAP_TAIL}
}
`;

export const FIRE_VERTEX_SHADER = /* glsl */ `
#include <common>
attribute float aSeed;
uniform float uWindTime;
uniform float uWindStrength;
varying vec2 vUv;
varying float vSeed;

void main() {
  vUv = uv;
  vSeed = aSeed;
  float height = position.y;
  float swayWeight = clamp(height + 0.25, 0.0, 0.5) * 1.6;
  float sway = (sin(uWindTime * 3.1 + aSeed * 31.0) * 0.12
    + sin(uWindTime * 5.3 + aSeed * 17.0) * 0.08) * swayWeight * uWindStrength;
  float flicker = 1.0 + (0.1 * sin(uWindTime * 9.7 + aSeed * 23.0)
    + 0.06 * sin(uWindTime * 13.1 + aSeed * 7.0)) * uWindStrength;
  vec3 p = position;
  p.xz *= flicker;
  p.x += sway;
  p.z += sway * 0.7;
  vec3 worldPos = (instanceMatrix * vec4(p, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`;

export const FIRE_FRAGMENT_SHADER = /* glsl */ `
uniform float uWindTime;
uniform float uWindStrength;
varying vec2 vUv;
varying float vSeed;

void main() {
  float t = vUv.y;
  vec3 col = mix(${vec3Glsl(NORDIC_PALETTE.flameCore)}, ${vec3Glsl(NORDIC_PALETTE.flameMid)}, smoothstep(0.12, 0.5, t));
  col = mix(col, ${vec3Glsl(NORDIC_PALETTE.flameTip)}, smoothstep(0.55, 1.0, t));
  col = floor(col * 3.0) / 3.0;
  float flick = 0.82 + 0.18 * sin(uWindTime * 8.3 + vSeed * 29.0) * uWindStrength;
  float alpha = smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.5, 0.92, t)) * flick * 0.95;
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

export const SMOKE_VERTEX_SHADER = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
${WIND_COMMON_GLSL}
attribute float aPhase;
attribute float aSeed;
varying float vLife;

void main() {
  float t = fract(uWindTime * 0.14 + aPhase);
  float rise = t * 1.5;
  float spread = 0.3 + t * 0.75;
  float gust = windGustFactor(aSeed * 6.0);
  vec2 drift = vec2(
    (sin(uWindTime * 0.9 + aSeed * 23.0) + 0.45 * sin(uWindTime * 1.7 + aSeed * 11.0)) * spread * gust,
    (cos(uWindTime * 0.8 + aSeed * 19.0)) * spread * 0.6 * gust
  ) * uWindStrength;
  float size = 0.22 + t * 1.35;
  vec3 worldPos = vec3(instanceMatrix[3].xyz)
    + vec3(drift.x, rise, drift.y)
    + position * size;
  vLife = t;
  vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

export const SMOKE_FRAGMENT_SHADER = /* glsl */ `
${FRAGMENT_PARS}
#include <fog_pars_fragment>
uniform vec3 uSmokeColor;
varying float vLife;

void main() {
  float alpha = smoothstep(0.0, 0.08, vLife) * (1.0 - smoothstep(0.6, 0.95, vLife)) * 0.5;
  if (alpha < 0.01) {
    discard;
  }
  gl_FragColor = vec4(uSmokeColor, alpha);
  #include <fog_fragment>
  ${TONEMAP_TAIL}
}
`;

export interface LightUniforms {
  uRamp: { value: DataTexture };
  uSunDir: { value: Vector3 };
  uSunColor: { value: Color };
  uSunIntensity: { value: number };
  uMoonDir: { value: Vector3 };
  uMoonColor: { value: Color };
  uMoonIntensity: { value: number };
  uAmbientColor: { value: Color };
  uAmbientIntensity: { value: number };
  uHemiSky: { value: Color };
  uHemiGround: { value: Color };
  uHemiIntensity: { value: number };
}

/**
 * Fog uniforms for custom ShaderMaterials. Built-in materials get these from
 * `UniformsLib.fog` via their shader template; ShaderMaterials must register
 * them explicitly or the renderer's `refreshFogUniforms` throws on every
 * frame (TASK-021 fix).
 */
export function createFogUniforms(): {
  fogColor: { value: Color };
  fogNear: { value: number };
  fogFar: { value: number };
} {
  return {
    fogColor: { value: new Color() },
    fogNear: { value: 1 },
    fogFar: { value: 1000 },
  };
}

export function createLightUniforms(ramp: DataTexture): LightUniforms {
  return {
    uRamp: { value: ramp },
    uSunDir: { value: new Vector3() },
    uSunColor: { value: new Color() },
    uSunIntensity: { value: 0 },
    uMoonDir: { value: new Vector3() },
    uMoonColor: { value: new Color() },
    uMoonIntensity: { value: 0 },
    uAmbientColor: { value: new Color() },
    uAmbientIntensity: { value: 0 },
    uHemiSky: { value: new Color() },
    uHemiGround: { value: new Color() },
    uHemiIntensity: { value: 0 },
  };
}

/** Allocation-free per-frame copy of the day-night state into light uniforms. */
export function syncLightUniforms(material: ShaderMaterial, state: DayNightState): void {
  const uniforms = material.uniforms;
  uniforms.uSunDir.value.set(state.sunDir[0], state.sunDir[1], state.sunDir[2]);
  uniforms.uSunColor.value.setRGB(state.sunColor[0], state.sunColor[1], state.sunColor[2]);
  uniforms.uSunIntensity.value = state.sunIntensity;
  uniforms.uMoonDir.value.set(state.moonDir[0], state.moonDir[1], state.moonDir[2]);
  uniforms.uMoonColor.value.setRGB(state.moonColor[0], state.moonColor[1], state.moonColor[2]);
  uniforms.uMoonIntensity.value = state.moonIntensity;
  uniforms.uAmbientColor.value.setRGB(
    state.ambientColor[0],
    state.ambientColor[1],
    state.ambientColor[2],
  );
  uniforms.uAmbientIntensity.value = state.ambientIntensity;
  uniforms.uHemiSky.value.setRGB(state.hemiSky[0], state.hemiSky[1], state.hemiSky[2]);
  uniforms.uHemiGround.value.setRGB(
    state.hemiGround[0],
    state.hemiGround[1],
    state.hemiGround[2],
  );
  uniforms.uHemiIntensity.value = state.hemiIntensity;
}

/**
 * Writes a scalar uniform through a helper: the eslint immutability rule
 * permits method calls on traced values but not direct assignments.
 */
export function writeScalarUniform(uniform: { value: number }, value: number): void {
  uniform.value = value;
}

export function createSkyMaterial(tier: NordicTier, windUniforms: WindUniforms): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uSunDir: { value: new Vector3(0, 1, 0) },
      uSunDiscColor: { value: new Color(DAY_NIGHT.sun.discColor) },
      uSunDiscBright: { value: 1 },
      uMoonDir: { value: new Vector3(0, 1, 0) },
      uMoonColor: { value: new Color(DAY_NIGHT.moon.color) },
      uZenithColor: { value: new Color(DAY_NIGHT.sky.zenithDay) },
      uHorizonColor: { value: new Color(DAY_NIGHT.fog.dayColor) },
      uNight: { value: 0 },
      uStars: { value: 0 },
      uAurora: { value: 0 },
      uStarDensity: { value: NORDIC_STAR_DENSITY[tier] },
      uWindTime: windUniforms.uWindTime,
      uWindStrength: windUniforms.uWindStrength,
    },
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
}

export function createMountainMaterial(ramp: DataTexture): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...createLightUniforms(ramp), ...createFogUniforms() },
    vertexShader: MOUNTAIN_VERTEX_SHADER,
    fragmentShader: MOUNTAIN_FRAGMENT_SHADER,
    fog: true,
  });
}

export function createWaterMaterial(ramp: DataTexture, windUniforms: WindUniforms): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      ...createLightUniforms(ramp),
      ...createFogUniforms(),
      uWaterColor: { value: new Color(DAY_NIGHT.water.dayColor) },
      uLakeCenter: { value: new Vector2() },
      uLakeRadius: { value: 1 },
      uWindTime: windUniforms.uWindTime,
      uWindStrength: windUniforms.uWindStrength,
    },
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    fog: true,
  });
}

export function createHouseMaterial(ramp: DataTexture): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      ...createLightUniforms(ramp),
      ...createFogUniforms(),
      uNight: { value: 0 },
      uWarmWindow: { value: new Color(NORDIC_PALETTE.windowWarm) },
      uWallHalf: { value: 0.17 },
      uRoofApex: { value: 0.47 },
    },
    vertexShader: HOUSE_VERTEX_SHADER,
    fragmentShader: HOUSE_WALL_FRAGMENT_SHADER,
    fog: true,
  });
}

export function createFireMaterial(windUniforms: WindUniforms): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uWindTime: windUniforms.uWindTime,
      uWindStrength: windUniforms.uWindStrength,
    },
    vertexShader: FIRE_VERTEX_SHADER,
    fragmentShader: FIRE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    toneMapped: false,
    fog: false,
  });
}

export function createSmokeMaterial(windUniforms: WindUniforms): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      ...createFogUniforms(),
      uSmokeColor: { value: new Color(DAY_NIGHT.smoke.dayColor) },
      uWindTime: windUniforms.uWindTime,
      uWindStrength: windUniforms.uWindStrength,
    },
    vertexShader: SMOKE_VERTEX_SHADER,
    fragmentShader: SMOKE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    fog: true,
  });
}
