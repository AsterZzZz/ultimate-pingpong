import type { QualitySetting } from '../persistence/storage';

/**
 * [B-06] Racket shatter debris/splash FX tuning (`TASK-027`).
 * Render-only pooled particle counts and timing; zero simulation coupling.
 */
export const RACKET_HP_FX = {
  maxShards: 24,
  maxDroplets: 20,
  highShards: 18,
  lowShards: 9,
  highDroplets: 14,
  lowDroplets: 7,
  durationMs: 640,
  maxDeltaSeconds: 0.08,
  shardGravity: 5.4,
  dropletGravity: 7.6,
  shardDrag: 1.8,
  dropletDrag: 1.3,
  ringStartScale: 0.14,
  ringEndScale: 1.02,
} as const;

export interface RacketHpFxCounts {
  shards: number;
  droplets: number;
}

/** Quality-tiered debris counts: low renders fewer shards/droplets. */
export function getRacketHpFxCounts(quality: QualitySetting): RacketHpFxCounts {
  const low = quality === 'low';
  return {
    shards: low ? RACKET_HP_FX.lowShards : RACKET_HP_FX.highShards,
    droplets: low ? RACKET_HP_FX.lowDroplets : RACKET_HP_FX.highDroplets,
  };
}

/** Deterministic 0..1 hash for seeded FX placement (no Math.random). */
export function racketFxHash(value: number): number {
  const x = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
