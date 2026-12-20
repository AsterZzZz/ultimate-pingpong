import { Color } from 'three';
import type { ImpactTier } from '../game/types';

export interface ImpactTierStyle {
  /** Accent hex shared by the burst shader, shards, shockwave, and callout. */
  accentHex: string;
  /** Number of pooled shatter pieces fired during the color burst. */
  shardCount: number;
  /** Number of pooled 3D radial speed lines fired during the color burst. */
  speedLineCount: number;
  /** Number of pooled golden sparks fired on perfect hits (`TASK-020B`). */
  sparkCount: number;
  /** Strength of the radial speed lines inside the monochrome freeze shader. */
  freezeLines: number;
  /** Strength of the color-burst flash in the impact shader. */
  flash: number;
  /** Scale multiplier for shards. */
  shardScale: number;
}

/**
 * Per-tier presentation styling for the Impact Director FX (`B-06` / `B-09`).
 * Durations and callout text live in `IMPACT` in `src/game/tuning.ts`.
 */
export const IMPACT_STYLES: Record<ImpactTier, ImpactTierStyle> = {
  NORMAL: {
    accentHex: '#f5f1e6',
    shardCount: 0,
    speedLineCount: 0,
    sparkCount: 0,
    freezeLines: 0,
    flash: 0.12,
    shardScale: 0.6,
  },
  PERFECT_RETURN: {
    accentHex: '#ffd447',
    shardCount: 8,
    speedLineCount: 5,
    sparkCount: 22,
    freezeLines: 0.55,
    flash: 0.55,
    shardScale: 0.9,
  },
  SMASH: {
    accentHex: '#2ee6d6',
    shardCount: 16,
    speedLineCount: 8,
    sparkCount: 0,
    freezeLines: 0.75,
    flash: 0.85,
    shardScale: 1.05,
  },
  PERFECT_COUNTER: {
    accentHex: '#ffd447',
    shardCount: 20,
    speedLineCount: 11,
    sparkCount: 38,
    freezeLines: 1,
    flash: 1,
    shardScale: 1.18,
  },
  RIVAL_SMASH: {
    accentHex: '#ff5a3c',
    shardCount: 9,
    speedLineCount: 4,
    sparkCount: 0,
    freezeLines: 0.35,
    flash: 0.55,
    shardScale: 0.9,
  },
};

/** Muted ink accent for mistimed shanks (grade MISS); no callout. */
export const SHANK_STYLE: ImpactTierStyle = {
  accentHex: '#8b93a8',
  shardCount: 4,
  speedLineCount: 0,
  sparkCount: 0,
  freezeLines: 0,
  flash: 0.12,
  shardScale: 0.75,
};

export const MAX_SHARDS = 24;
export const MAX_SPEED_LINES = 12;
export const MAX_SPARKS = 40;

/** HDR golden spark colors (above the 1.05 bloom threshold). */
export const GOLD_SPARK_HOT_RGB = [4.4, 3.2, 1.15] as const;
export const GOLD_SPARK_WARM_RGB = [3.1, 1.65, 0.28] as const;

const accentColors = new Map<string, Color>(
  [...Object.values(IMPACT_STYLES), SHANK_STYLE].map((style) => [
    style.accentHex,
    new Color(style.accentHex),
  ]),
);

export function getImpactStyle(tier: ImpactTier, shank: boolean): ImpactTierStyle {
  return shank ? SHANK_STYLE : IMPACT_STYLES[tier];
}

export function getAccentColor(style: ImpactTierStyle): Color {
  return accentColors.get(style.accentHex) ?? accentColors.get('#f5f1e6')!;
}
