import type { QualitySetting } from '../persistence/storage';

/**
 * [B-01] Performance presets and adaptive DPR (`TASK-013`, render-only).
 *
 * One place owns the quality-tier decisions used by the Canvas DPR range,
 * 3D quality resolvers, and the post-processing composer:
 * - `auto` / `high`: full procedural textures, 6 god-ray cards, full wind
 *   particles, 4x composer MSAA, DPR ceiling 2.
 * - `low`: low-tier textures/god rays/wind/post-FX, no composer MSAA, DPR
 *   ceiling 1.
 *
 * `AdaptiveDpr` samples frame time and nudges DPR inside the preset range to
 * hold the 60 FPS target, and briefly scales renderer resolution down while
 * an impact sequence is active so the fullscreen impact pass costs less.
 * Pure TypeScript: no DOM/Three imports, deterministic and unit-testable.
 */

export type PerformanceTier = 'high' | 'low';

export interface QualityPreset {
  tier: PerformanceTier;
  /** Minimum / maximum adaptive DPR. */
  dprMin: number;
  dprMax: number;
  /** Whether frame-time adaptation may move DPR inside the range. */
  adaptiveDpr: boolean;
  /** MSAA samples for the EffectComposer buffers (0 = off). */
  multisampling: number;
  /** Multiplier applied to renderer DPR during an active impact sequence. */
  impactResolutionScale: number;
}

export const QUALITY_PRESETS: Readonly<Record<QualitySetting, QualityPreset>> = {
  auto: {
    tier: 'high',
    dprMin: 0.75,
    dprMax: 2,
    adaptiveDpr: true,
    multisampling: 4,
    impactResolutionScale: 0.85,
  },
  high: {
    tier: 'high',
    dprMin: 1,
    dprMax: 2,
    adaptiveDpr: true,
    multisampling: 4,
    impactResolutionScale: 0.85,
  },
  low: {
    tier: 'low',
    dprMin: 0.65,
    dprMax: 1,
    adaptiveDpr: true,
    multisampling: 0,
    impactResolutionScale: 0.75,
  },
};

export const ADAPTIVE_DPR = {
  /** Frames per measurement window (~0.67 s at 60 FPS). */
  sampleWindowFrames: 40,
  /** Smoothed frame time above this (ms) lowers DPR (≈51 FPS). */
  downshiftFrameMs: 19.5,
  /** Smoothed frame time below this (ms) allows raising DPR (≈62 FPS). */
  upshiftFrameMs: 16.2,
  /** Per-window DPR changes. */
  decreaseStep: 0.15,
  increaseStep: 0.1,
  /** Windows to wait after a downshift before allowing upscaling. */
  upshiftCooldownWindows: 2,
  /** Ignore tab-switch/hitch outliers outside this frame-time band (ms). */
  minSampleMs: 1,
  maxSampleMs: 100,
  /** EMA weight for each frame-time sample. */
  emaAlpha: 0.1,
  /** Lowest DPR allowed even after impact/time scaling. */
  floorDpr: 0.5,
} as const;

export function getQualityPreset(quality: QualitySetting): QualityPreset {
  return QUALITY_PRESETS[quality] ?? QUALITY_PRESETS.auto;
}

export function resolvePerformanceTier(quality: QualitySetting): PerformanceTier {
  return getQualityPreset(quality).tier;
}

function roundDpr(value: number): number {
  return Math.round(value * 100) / 100;
}

function sanitizeDeviceDpr(devicePixelRatio: number): number {
  return Number.isFinite(devicePixelRatio) && devicePixelRatio > 0
    ? devicePixelRatio
    : 1;
}

/**
 * Caps the preset's DPR ceiling to the display's device pixel ratio (never
 * below the preset's own floor), matching R3F's `[min, max]` Canvas behavior
 * and avoiding supersampling above the display on 1x monitors.
 */
export function capPresetToDevice(
  preset: QualityPreset,
  devicePixelRatio = 1,
): QualityPreset {
  const device = sanitizeDeviceDpr(devicePixelRatio);
  const dprMax = roundDpr(Math.min(preset.dprMax, Math.max(device, preset.dprMin)));
  if (dprMax === preset.dprMax) {
    return preset;
  }
  return { ...preset, dprMax };
}

/** Starting DPR: device pixel ratio clamped into the preset range. */
export function getInitialDpr(
  preset: QualityPreset,
  devicePixelRatio = 1,
): number {
  const device = sanitizeDeviceDpr(devicePixelRatio);
  return roundDpr(Math.min(Math.max(device, preset.dprMin), preset.dprMax));
}

/** Renderer DPR for the current impact state (brief downscale during impacts). */
export function getEffectiveDpr(
  baseDpr: number,
  preset: QualityPreset,
  impactActive: boolean,
): number {
  const base = Number.isFinite(baseDpr) ? baseDpr : preset.dprMin;
  const scaled = impactActive ? base * preset.impactResolutionScale : base;
  return roundDpr(Math.max(scaled, ADAPTIVE_DPR.floorDpr));
}

/**
 * Frame-time-driven DPR governor. Deterministic: feed it frame deltas in ms
 * and it returns a new DPR whenever it crosses a threshold, otherwise null.
 * Long hitches/tab switches are ignored; downscaling has hysteresis so it
 * does not oscillate around the target frame time.
 */
export class AdaptiveDprGovernor {
  private readonly preset: QualityPreset;
  private current: number;
  private emaMs = 1000 / 60;
  private framesInWindow = 0;
  private cooldownWindows = 0;

  constructor(
    preset: QualityPreset,
    initialDpr: number = getInitialDpr(preset),
  ) {
    this.preset = preset;
    this.current = roundDpr(
      Math.min(Math.max(initialDpr, preset.dprMin), preset.dprMax),
    );
  }

  get dpr(): number {
    return this.current;
  }

  reset(initialDpr: number = getInitialDpr(this.preset)): void {
    this.current = roundDpr(
      Math.min(Math.max(initialDpr, this.preset.dprMin), this.preset.dprMax),
    );
    this.emaMs = 1000 / 60;
    this.framesInWindow = 0;
    this.cooldownWindows = 0;
  }

  sample(frameDeltaMs: number): number | null {
    if (
      !this.preset.adaptiveDpr ||
      !Number.isFinite(frameDeltaMs) ||
      frameDeltaMs < ADAPTIVE_DPR.minSampleMs ||
      frameDeltaMs > ADAPTIVE_DPR.maxSampleMs
    ) {
      return null;
    }

    this.emaMs += (frameDeltaMs - this.emaMs) * ADAPTIVE_DPR.emaAlpha;
    this.framesInWindow += 1;
    if (this.framesInWindow < ADAPTIVE_DPR.sampleWindowFrames) {
      return null;
    }
    this.framesInWindow = 0;

    if (this.emaMs > ADAPTIVE_DPR.downshiftFrameMs) {
      const next = roundDpr(
        Math.max(this.preset.dprMin, this.current - ADAPTIVE_DPR.decreaseStep),
      );
      this.cooldownWindows = ADAPTIVE_DPR.upshiftCooldownWindows;
      if (next < this.current) {
        this.current = next;
        return next;
      }
      return null;
    }

    if (this.emaMs < ADAPTIVE_DPR.upshiftFrameMs) {
      if (this.cooldownWindows > 0) {
        this.cooldownWindows -= 1;
        return null;
      }
      const next = roundDpr(
        Math.min(this.preset.dprMax, this.current + ADAPTIVE_DPR.increaseStep),
      );
      if (next > this.current) {
        this.current = next;
        return next;
      }
    }

    return null;
  }
}
