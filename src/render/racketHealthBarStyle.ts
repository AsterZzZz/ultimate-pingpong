import { RACKET_HP_WARNING } from '../game/tuning';
import type { Side } from '../game/types';
import type { QualitySetting } from '../persistence/storage';

/**
 * [B-17] Racket HP liquid bar — pure layout / feel helpers (`TASK-026`).
 *
 * Render-only, deterministic, allocation-free presentation math used by
 * `RacketHealthBar.tsx`. Nothing here reads or mutates simulation physics:
 * the bar only consumes `MatchState.racketHp` and HP events through the store.
 */

export const RACKET_BAR = {
  /** Billboarded vial quad (world units). */
  width: 0.3,
  height: 0.88,
  /** Outward screen-side offset from the racket head (player +Z / rival -Z). */
  offsetZ: 0.62,
  offsetY: 0.03,
  /** Critically-ish damped follow spring so the bar tracks without jitter. */
  followStiffness: 120,
  followDamping: 22,
  /** Clamp frame dt so hitches / tab switches never explode the spring. */
  maxDeltaSeconds: 0.05,
  followSubstepSeconds: 1 / 60,
  /** Low-HP warning begins at or below this value. */
  lowHpThreshold: RACKET_HP_WARNING,
  lowHpCrackMin: 0.35,
  /** Visual transition durations (real ms). */
  healDurationMs: 620,
  damageDurationMs: 320,
  breakDurationMs: 520,
  refillDurationMs: 560,
  /** Fill smoothing rates (per second, exponential). */
  fillDrainRate: 10,
  fillHealRate: 7,
  /** Slosh response to lateral racket motion and impact impulses. */
  maxTilt: 0.42,
  maxWave: 0.5,
  maxImpulse: 1,
  tiltVelocityGain: 0.055,
  tiltAccelerationGain: 0.007,
  sloshStiffness: 85,
  sloshDamping: 13,
  waveStiffness: 60,
  waveDamping: 7,
  impulseDecay: 6,
  /** Shader bubble counts by quality tier. */
  lowQualityBubbles: 2,
  highQualityBubbles: 5,
} as const;

export interface RacketBarFollowState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  initialized: boolean;
}

export interface RacketBarSloshState {
  tilt: number;
  tiltVelocity: number;
  wave: number;
  waveVelocity: number;
  impulse: number;
  previousVelocityX: number;
  initialized: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

export function createRacketBarFollowState(): RacketBarFollowState {
  return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, initialized: false };
}

export function createRacketBarSloshState(): RacketBarSloshState {
  return {
    tilt: 0,
    tiltVelocity: 0,
    wave: 0,
    waveVelocity: 0,
    impulse: 0,
    previousVelocityX: 0,
    initialized: false,
  };
}

/** Snaps the follow spring immediately to a target (first frame / re-show). */
export function snapRacketBarFollow(
  state: RacketBarFollowState,
  x: number,
  y: number,
  z: number,
): void {
  state.x = finiteOr(x, 0);
  state.y = finiteOr(y, 0);
  state.z = finiteOr(z, 0);
  state.vx = 0;
  state.vy = 0;
  state.vz = 0;
  state.initialized = true;
}

/**
 * Advances the smoothed spring-follow anchor toward the target. Uses fixed
 * sub-steps so the integrator stays stable for all clamped frame deltas.
 */
export function updateRacketBarFollow(
  state: RacketBarFollowState,
  targetX: number,
  targetY: number,
  targetZ: number,
  dtSeconds: number,
): void {
  const tx = finiteOr(targetX, state.x);
  const ty = finiteOr(targetY, state.y);
  const tz = finiteOr(targetZ, state.z);
  if (!state.initialized) {
    snapRacketBarFollow(state, tx, ty, tz);
    return;
  }
  let remaining = clamp(finiteOr(dtSeconds, 0), 0, RACKET_BAR.maxDeltaSeconds);
  if (remaining <= 0) {
    return;
  }
  while (remaining > 1e-7) {
    const step = Math.min(remaining, RACKET_BAR.followSubstepSeconds);
    state.vx +=
      ((tx - state.x) * RACKET_BAR.followStiffness -
        state.vx * RACKET_BAR.followDamping) *
      step;
    state.vy +=
      ((ty - state.y) * RACKET_BAR.followStiffness -
        state.vy * RACKET_BAR.followDamping) *
      step;
    state.vz +=
      ((tz - state.z) * RACKET_BAR.followStiffness -
        state.vz * RACKET_BAR.followDamping) *
      step;
    state.x += state.vx * step;
    state.y += state.vy * step;
    state.z += state.vz * step;
    remaining -= step;
  }
}

/** Adds an impact impulse (damage / break / heal / refill) to the slosh. */
export function kickRacketBarSlosh(state: RacketBarSloshState, impulse: number): void {
  const kick = clamp(finiteOr(impulse, 0), -RACKET_BAR.maxImpulse, RACKET_BAR.maxImpulse);
  state.impulse = clamp(
    state.impulse + kick,
    -RACKET_BAR.maxImpulse,
    RACKET_BAR.maxImpulse,
  );
  state.waveVelocity = clamp(
    state.waveVelocity + kick * 15,
    -RACKET_BAR.maxWave * 12,
    RACKET_BAR.maxWave * 12,
  );
  state.tiltVelocity = clamp(
    state.tiltVelocity + kick * 9,
    -RACKET_BAR.maxTilt * 12,
    RACKET_BAR.maxTilt * 12,
  );
}

/**
 * Updates liquid slosh from lateral racket velocity/acceleration + impulse.
 * Reduced Motion drives tilt/wave/impulse back to a calm zero surface.
 */
export function updateRacketBarSlosh(
  state: RacketBarSloshState,
  dtSeconds: number,
  lateralVelocity: number,
  reducedMotion: boolean,
): void {
  const dt = clamp(finiteOr(dtSeconds, 0), 0, RACKET_BAR.maxDeltaSeconds);
  const velocityX = finiteOr(lateralVelocity, 0);
  if (reducedMotion) {
    const response = dt > 0 ? 1 - Math.exp(-18 * dt) : 0;
    state.tilt += (0 - state.tilt) * response;
    state.wave += (0 - state.wave) * response;
    state.tiltVelocity = 0;
    state.waveVelocity = 0;
    state.impulse = 0;
    state.previousVelocityX = velocityX;
    state.initialized = true;
    return;
  }

  const acceleration = state.initialized && dt > 0
    ? (velocityX - state.previousVelocityX) / dt
    : 0;
  state.previousVelocityX = velocityX;
  state.initialized = true;
  if (dt <= 0) {
    return;
  }

  const targetTilt = clamp(
    velocityX * RACKET_BAR.tiltVelocityGain +
      acceleration * RACKET_BAR.tiltAccelerationGain,
    -RACKET_BAR.maxTilt,
    RACKET_BAR.maxTilt,
  );
  let remaining = dt;
  while (remaining > 1e-7) {
    const step = Math.min(remaining, RACKET_BAR.followSubstepSeconds);
    state.tiltVelocity +=
      ((targetTilt - state.tilt) * RACKET_BAR.sloshStiffness -
        state.tiltVelocity * RACKET_BAR.sloshDamping) *
      step;
    state.tilt += state.tiltVelocity * step;
    state.tilt = clamp(state.tilt, -RACKET_BAR.maxTilt, RACKET_BAR.maxTilt);
    state.waveVelocity +=
      (-state.wave * RACKET_BAR.waveStiffness -
        state.waveVelocity * RACKET_BAR.waveDamping) *
      step;
    state.wave += state.waveVelocity * step;
    state.wave = clamp(state.wave, -RACKET_BAR.maxWave, RACKET_BAR.maxWave);
    remaining -= step;
  }
  state.impulse *= Math.exp(-RACKET_BAR.impulseDecay * dt);
  if (Math.abs(state.impulse) < 0.001) {
    state.impulse = 0;
  }
}

/** HP → normalized vial fill (0..1). */
export function getRacketBarFill(hp: number): number {
  return clamp(finiteOr(hp, 0) / 100, 0, 1);
}

/**
 * Hairline crack intensity: 0 above 30 HP, at least 0.35 at exactly 30 HP,
 * rising to 1 at 0 HP.
 */
export function getLowHpCrackIntensity(hp: number): number {
  const safe = finiteOr(hp, 0);
  if (safe > RACKET_BAR.lowHpThreshold) {
    return 0;
  }
  const normalized = clamp((RACKET_BAR.lowHpThreshold - safe) / RACKET_BAR.lowHpThreshold, 0, 1);
  return RACKET_BAR.lowHpCrackMin + (1 - RACKET_BAR.lowHpCrackMin) * normalized;
}

/** Outward screen-side anchor offset for a side's vial. */
export function getRacketHealthBarOffsetZ(side: Side): number {
  return side === 'player' ? RACKET_BAR.offsetZ : -RACKET_BAR.offsetZ;
}

/** Visible during ready/rally/point in a match, hidden on menu/debug-fly/result. */
export function isRacketBarVisible(
  screen: 'menu' | 'match',
  phase: string,
  debugFly: boolean,
): boolean {
  return screen === 'match' && !debugFly && phase !== 'matchEnd';
}

/** Quality tier: 1 = full bubbles/effects (auto/high), 0 = reduced (low). */
export function getRacketBarDetail(quality: QualitySetting): number {
  return quality === 'low' ? 0 : 1;
}

export function getRacketBarBubbleCount(detail: number): number {
  return detail < 0.5
    ? RACKET_BAR.lowQualityBubbles
    : RACKET_BAR.highQualityBubbles;
}

/** Smoothly approaches the target fill; reduced-motion uses the same calm ramp. */
export function approachRacketBarFill(
  current: number,
  target: number,
  dtSeconds: number,
  reducedMotion: boolean,
): number {
  const safeCurrent = clamp(finiteOr(current, 0), 0, 1);
  const safeTarget = clamp(finiteOr(target, safeCurrent), 0, 1);
  if (safeTarget === safeCurrent) {
    return safeTarget;
  }
  const dt = clamp(finiteOr(dtSeconds, 0), 0, RACKET_BAR.maxDeltaSeconds);
  if (dt <= 0) {
    return safeCurrent;
  }
  const rate = safeTarget < safeCurrent ? RACKET_BAR.fillDrainRate : RACKET_BAR.fillHealRate;
  const response = reducedMotion ? Math.min(1, rate * dt * 1.6) : 1 - Math.exp(-rate * dt);
  const next = safeCurrent + (safeTarget - safeCurrent) * response;
  return Math.abs(safeTarget - next) < 0.0005 ? safeTarget : next;
}

/** Linearly decays a 0..1 transition timer by real elapsed seconds. */
export function decayRacketBarTimer(
  timer: number,
  dtSeconds: number,
  durationMs: number,
): number {
  const safeTimer = clamp(finiteOr(timer, 0), 0, 1);
  if (safeTimer <= 0) {
    return 0;
  }
  const dt = clamp(finiteOr(dtSeconds, 0), 0, RACKET_BAR.maxDeltaSeconds);
  const durationSeconds = Math.max(durationMs, 1) / 1000;
  const next = safeTimer - dt / durationSeconds;
  return next <= 0.0005 ? 0 : next;
}

/** Stable deterministic side phase for shader bubbles/waves. */
export function getRacketBarPhase(side: Side): number {
  return side === 'player' ? 0.37 : 2.71;
}
