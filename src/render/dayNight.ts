/**
 * [B-01] Sun/moon day-night cycle (`TASK-021`, render-only).
 *
 * Pure deterministic presentation: `computeDayNightInto` maps elapsed
 * presentation time onto a cinematic sun-moon cycle — sun/moon directions and
 * intensities, warm firelight night grading, and fog/sky/cloud/water palettes —
 * and writes the result into a reusable state object with zero per-frame
 * allocations. No wall-clock reads, no physics, no DOM access.
 *
 * `NordicWorld.tsx` advances the shared snapshot every frame using the same
 * clamped-delta convention as the wind and god-ray clocks; other render
 * modules (e.g. `GodRays.tsx`) read `getDayNightSnapshot()` instead of
 * keeping a second copy of the clock. Nights are fire-warm (amber ambient +
 * brazier light), never white, and keep enough luminance for play.
 */

import type { ArenaPalette } from '../game/tuning';

export interface ArenaPaletteTints {
  /** Multipliers for fog, zenith, clouds, and hemisphere sky. */
  sky: [number, number, number];
  /** Multipliers for sun light and sun disc. */
  sun: [number, number, number];
  /** Multipliers for lake water and chimney smoke. */
  water: [number, number, number];
}

/**
 * TASK-014 alternate arena palettes (render-only). Applied after the base
 * day-night colors are computed; `classic` is an identity palette so the
 * default Nordic look is byte-for-byte unchanged. Night firelight (ambient,
 * hemisphere ground, moon) is never tinted, keeping nights warm and playable.
 */
export const ARENA_PALETTES: Record<ArenaPalette, ArenaPaletteTints> = {
  classic: {
    sky: [1, 1, 1],
    sun: [1, 1, 1],
    water: [1, 1, 1],
  },
  twilight: {
    sky: [0.88, 0.85, 1.15],
    sun: [1.02, 0.86, 1.03],
    water: [0.85, 0.95, 1.16],
  },
  ember: {
    sky: [1.14, 0.9, 0.78],
    sun: [1.08, 0.9, 0.72],
    water: [1.1, 0.94, 0.82],
  },
};

export const DAY_NIGHT = {
  /** Presentation delta clamp (ms), matching the wind and god-ray clocks. */
  maxFrameDeltaMs: 80,
  /** Duration of one full sun-moon cycle. */
  cycleSeconds: 300,
  /** Cycle phase (0..1) at elapsed 0: 0.25 = high noon, 0.75 = midnight. */
  startPhase: 0.18,
  sun: {
    maxIntensity: 2.0,
    /** Midday sun azimuth (radians), kept over the god-ray +X/+Z quadrant. */
    azimuthBase: 0.59,
    dayColor: '#fff3d6',
    duskColor: '#ff9d4d',
    discColor: '#fffbe8',
    discDuskColor: '#ffb066',
  },
  moon: {
    intensity: 0.5,
    color: '#d6e2ff',
  },
  ambient: {
    dayColor: '#ffffff',
    nightColor: '#ffb066',
    dayIntensity: 0.38,
    nightIntensity: 0.52,
  },
  hemisphere: {
    daySky: '#bcd9ea',
    dayGround: '#7fa86a',
    nightSky: '#6d5a7c',
    nightGround: '#3a2e40',
    dayIntensity: 0.78,
    nightIntensity: 0.5,
  },
  fog: {
    // TASK-022B: base range (the Fog Distance setting scales near/far live);
    // far 40 fully fades the terrain rim before the world edge.
    near: 11,
    far: 40,
    dayColor: '#a6d8ee',
    duskColor: '#e8965f',
    nightColor: '#10162a',
  },
  sky: {
    zenithDay: '#3f8fd8',
    zenithDusk: '#33407c',
    zenithNight: '#0b1024',
  },
  cloud: {
    dayColor: '#ffffff',
    duskColor: '#ffd9c2',
    nightColor: '#232c44',
  },
  water: {
    dayColor: '#2e7a86',
    nightColor: '#16283a',
  },
  smoke: {
    dayColor: '#cfd6dd',
    nightColor: '#8f8378',
  },
  stars: {
    maxOpacity: 0.8,
  },
  aurora: {
    maxIntensity: 0.5,
  },
  /** Night-only warm point-light multiplier (braziers + village). */
  warmLight: {
    maxIntensity: 1.6,
  },
} as const;

export interface DayNightState {
  elapsed: number;
  /** Sun elevation: 1 = overhead, < 0 = below the horizon. */
  sunElevation: number;
  sunDir: [number, number, number];
  sunColor: [number, number, number];
  sunIntensity: number;
  sunDiscColor: [number, number, number];
  sunDiscBright: number;
  moonDir: [number, number, number];
  moonColor: [number, number, number];
  moonIntensity: number;
  /** Phase weights: night + day + dusk = 1 (clamped). */
  night: number;
  day: number;
  dusk: number;
  ambientColor: [number, number, number];
  ambientIntensity: number;
  hemiSky: [number, number, number];
  hemiGround: [number, number, number];
  hemiIntensity: number;
  fogColor: [number, number, number];
  zenithColor: [number, number, number];
  cloudColor: [number, number, number];
  waterColor: [number, number, number];
  smokeColor: [number, number, number];
  starsOpacity: number;
  auroraIntensity: number;
  warmLightIntensity: number;
}

function hexToRgb01(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Writes `mix(a, b, t)` into `out` (reused array, no allocation). */
function lerpRgb(
  out: [number, number, number],
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): void {
  out[0] = lerpNumber(a[0], b[0], t);
  out[1] = lerpNumber(a[1], b[1], t);
  out[2] = lerpNumber(a[2], b[2], t);
}

const SUN_DAY = hexToRgb01(DAY_NIGHT.sun.dayColor);
const SUN_DUSK = hexToRgb01(DAY_NIGHT.sun.duskColor);
const SUN_DISC_DAY = hexToRgb01(DAY_NIGHT.sun.discColor);
const SUN_DISC_DUSK = hexToRgb01(DAY_NIGHT.sun.discDuskColor);
const MOON_COLOR = hexToRgb01(DAY_NIGHT.moon.color);
const AMBIENT_DAY = hexToRgb01(DAY_NIGHT.ambient.dayColor);
const AMBIENT_NIGHT = hexToRgb01(DAY_NIGHT.ambient.nightColor);
const HEMI_SKY_DAY = hexToRgb01(DAY_NIGHT.hemisphere.daySky);
const HEMI_SKY_NIGHT = hexToRgb01(DAY_NIGHT.hemisphere.nightSky);
const HEMI_GROUND_DAY = hexToRgb01(DAY_NIGHT.hemisphere.dayGround);
const HEMI_GROUND_NIGHT = hexToRgb01(DAY_NIGHT.hemisphere.nightGround);
const FOG_DAY = hexToRgb01(DAY_NIGHT.fog.dayColor);
const FOG_DUSK = hexToRgb01(DAY_NIGHT.fog.duskColor);
const FOG_NIGHT = hexToRgb01(DAY_NIGHT.fog.nightColor);
const ZENITH_DAY = hexToRgb01(DAY_NIGHT.sky.zenithDay);
const ZENITH_DUSK = hexToRgb01(DAY_NIGHT.sky.zenithDusk);
const ZENITH_NIGHT = hexToRgb01(DAY_NIGHT.sky.zenithNight);
const CLOUD_DAY = hexToRgb01(DAY_NIGHT.cloud.dayColor);
const CLOUD_DUSK = hexToRgb01(DAY_NIGHT.cloud.duskColor);
const CLOUD_NIGHT = hexToRgb01(DAY_NIGHT.cloud.nightColor);
const WATER_DAY = hexToRgb01(DAY_NIGHT.water.dayColor);
const WATER_NIGHT = hexToRgb01(DAY_NIGHT.water.nightColor);
const SMOKE_DAY = hexToRgb01(DAY_NIGHT.smoke.dayColor);
const SMOKE_NIGHT = hexToRgb01(DAY_NIGHT.smoke.nightColor);

const TWO_PI = Math.PI * 2;
/** Reused scratch for the day -> dusk -> night color mixes (no per-frame allocation). */
const duskToneScratch: [number, number, number] = [0, 0, 0];

function tintRgbInPlace(
  rgb: [number, number, number],
  tint: readonly [number, number, number],
): void {
  rgb[0] = clamp01(rgb[0] * tint[0]);
  rgb[1] = clamp01(rgb[1] * tint[1]);
  rgb[2] = clamp01(rgb[2] * tint[2]);
}

function applyArenaPalette(out: DayNightState, palette: ArenaPalette): void {
  if (palette === 'classic') {
    return;
  }
  const tints = ARENA_PALETTES[palette];
  tintRgbInPlace(out.fogColor, tints.sky);
  tintRgbInPlace(out.zenithColor, tints.sky);
  tintRgbInPlace(out.cloudColor, tints.sky);
  tintRgbInPlace(out.hemiSky, tints.sky);
  tintRgbInPlace(out.sunColor, tints.sun);
  tintRgbInPlace(out.sunDiscColor, tints.sun);
  tintRgbInPlace(out.waterColor, tints.water);
  tintRgbInPlace(out.smokeColor, tints.water);
}

function sunDirection(u: number, out: [number, number, number]): void {
  const elevation = Math.sin(u * TWO_PI);
  const azimuth = TWO_PI * (u - 0.25) + DAY_NIGHT.sun.azimuthBase;
  const cosEl = Math.cos(elevation);
  out[0] = Math.cos(azimuth) * cosEl;
  out[1] = Math.sin(elevation);
  out[2] = Math.sin(azimuth) * cosEl;
}

/** Fresh state object pre-filled with the cycle at elapsed 0. */
export function createDayNightState(): DayNightState {
  const state: DayNightState = {
    elapsed: 0,
    sunElevation: 0,
    sunDir: [0, 0, 0],
    sunColor: [0, 0, 0],
    sunIntensity: 0,
    sunDiscColor: [0, 0, 0],
    sunDiscBright: 0,
    moonDir: [0, 0, 0],
    moonColor: [0, 0, 0],
    moonIntensity: 0,
    night: 0,
    day: 0,
    dusk: 0,
    ambientColor: [0, 0, 0],
    ambientIntensity: 0,
    hemiSky: [0, 0, 0],
    hemiGround: [0, 0, 0],
    hemiIntensity: 0,
    fogColor: [0, 0, 0],
    zenithColor: [0, 0, 0],
    cloudColor: [0, 0, 0],
    waterColor: [0, 0, 0],
    smokeColor: [0, 0, 0],
    starsOpacity: 0,
    auroraIntensity: 0,
    warmLightIntensity: 0,
  };
  computeDayNightInto(0, state);
  return state;
}

/**
 * Computes the day-night state for `elapsedSeconds` of presentation time and
 * writes it into `out`. `phaseOffset` (0..1) shifts the cycle phase and is
 * only used by the DEV time-of-day seek hook. `palette` applies the persisted
 * arena palette tint (TASK-014) without allocations.
 */
export function computeDayNightInto(
  elapsedSeconds: number,
  out: DayNightState,
  phaseOffset = 0,
  palette: ArenaPalette = 'classic',
): DayNightState {
  const cycle = DAY_NIGHT.cycleSeconds;
  const uRaw = elapsedSeconds / cycle + DAY_NIGHT.startPhase + phaseOffset;
  const u = uRaw - Math.floor(uRaw);
  const uMoon = u + 0.5 >= 1 ? u - 0.5 : u + 0.5;

  out.elapsed = elapsedSeconds;
  const elevation = Math.sin(u * TWO_PI);
  out.sunElevation = elevation;
  sunDirection(u, out.sunDir);
  sunDirection(uMoon, out.moonDir);

  // Night below -0.16 elevation, day above 0.16, warm dusk band between.
  out.night = 1 - smoothstep(-0.16, -0.05, elevation);
  out.day = smoothstep(-0.02, 0.16, elevation);
  out.dusk = clamp01(1 - out.night - out.day);

  out.sunIntensity = DAY_NIGHT.sun.maxIntensity * smoothstep(-0.06, 0.22, elevation);
  out.sunDiscBright = smoothstep(-0.1, 0.05, elevation);
  lerpRgb(out.sunColor, SUN_DAY, SUN_DUSK, 1 - out.day);
  lerpRgb(out.sunDiscColor, SUN_DISC_DAY, SUN_DISC_DUSK, out.day);

  out.moonIntensity = DAY_NIGHT.moon.intensity * out.night;
  out.moonColor[0] = MOON_COLOR[0];
  out.moonColor[1] = MOON_COLOR[1];
  out.moonColor[2] = MOON_COLOR[2];

  // Night lighting is fire-warm: amber ambient + warm hemisphere, never white.
  out.ambientIntensity = lerpNumber(
    DAY_NIGHT.ambient.dayIntensity,
    DAY_NIGHT.ambient.nightIntensity,
    out.night,
  );
  lerpRgb(out.ambientColor, AMBIENT_DAY, AMBIENT_NIGHT, out.night);
  out.hemiIntensity = lerpNumber(
    DAY_NIGHT.hemisphere.dayIntensity,
    DAY_NIGHT.hemisphere.nightIntensity,
    out.night,
  );
  lerpRgb(out.hemiSky, HEMI_SKY_DAY, HEMI_SKY_NIGHT, out.night);
  lerpRgb(out.hemiGround, HEMI_GROUND_DAY, HEMI_GROUND_NIGHT, out.night);

  // Fog/zenith/clouds run day -> dusk -> night so sunsets get orange haze.
  const duskTone = duskToneScratch;
  lerpRgb(duskTone, FOG_DAY, FOG_DUSK, out.dusk);
  lerpRgb(out.fogColor, duskTone, FOG_NIGHT, out.night);
  lerpRgb(duskTone, ZENITH_DAY, ZENITH_DUSK, out.dusk);
  lerpRgb(out.zenithColor, duskTone, ZENITH_NIGHT, out.night);
  lerpRgb(duskTone, CLOUD_DAY, CLOUD_DUSK, out.dusk);
  lerpRgb(out.cloudColor, duskTone, CLOUD_NIGHT, out.night);

  lerpRgb(out.waterColor, WATER_DAY, WATER_NIGHT, out.night);
  lerpRgb(out.smokeColor, SMOKE_DAY, SMOKE_NIGHT, out.night);

  out.starsOpacity = DAY_NIGHT.stars.maxOpacity * out.night * (1 - out.dusk * 0.7);
  out.auroraIntensity = DAY_NIGHT.aurora.maxIntensity * out.night;
  out.warmLightIntensity = DAY_NIGHT.warmLight.maxIntensity * out.night;

  applyArenaPalette(out, palette);

  return out;
}

/** Shared snapshot advanced once per frame by `NordicWorld`. */
const snapshot = createDayNightState();

export function getDayNightSnapshot(): DayNightState {
  return snapshot;
}

/** Sun brightness as a 0..1 factor of the midday maximum (god-ray gate). */
export function getSunLightFactor(state: DayNightState = snapshot): number {
  return state.sunIntensity / DAY_NIGHT.sun.maxIntensity;
}

/**
 * Fog near/far for a `fogDistance` multiplier (the persisted Fog Distance
 * setting, TASK-022B). 1 = base range; larger values push the fog further.
 */
export function getFogRange(fogDistance: number): { near: number; far: number } {
  const scale = Number.isFinite(fogDistance) && fogDistance > 0 ? fogDistance : 1;
  return {
    near: DAY_NIGHT.fog.near * scale,
    far: DAY_NIGHT.fog.far * scale,
  };
}

/** Writes fog near/far in place (helper avoids direct mutation lint rules). */
export function writeFogRange(fog: { near: number; far: number }, fogDistance: number): void {
  const range = getFogRange(fogDistance);
  fog.near = range.near;
  fog.far = range.far;
}
