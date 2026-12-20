import { describe, expect, it } from 'vitest';
import type { ImpactTier } from '../game/types';
import {
  getAccentColor,
  getImpactStyle,
  IMPACT_STYLES,
  MAX_SHARDS,
  MAX_SPEED_LINES,
  SHANK_STYLE,
} from './impactStyle';

describe('impact presentation styles', () => {
  it('keeps every tier pool demand within the pre-allocated pools', () => {
    for (const style of Object.values(IMPACT_STYLES)) {
      expect(style.shardCount).toBeGreaterThanOrEqual(0);
      expect(style.shardCount).toBeLessThanOrEqual(MAX_SHARDS);
      expect(style.speedLineCount).toBeGreaterThanOrEqual(0);
      expect(style.speedLineCount).toBeLessThanOrEqual(MAX_SPEED_LINES);
      expect(style.freezeLines).toBeGreaterThanOrEqual(0);
      expect(style.freezeLines).toBeLessThanOrEqual(1);
      expect(style.flash).toBeGreaterThanOrEqual(0);
      expect(style.flash).toBeLessThanOrEqual(1);
    }
  });

  it('gives NORMAL no shards and Perfect Counter the strongest FX', () => {
    expect(IMPACT_STYLES.NORMAL.shardCount).toBe(0);
    for (const tier of Object.keys(IMPACT_STYLES) as ImpactTier[]) {
      if (tier === 'PERFECT_COUNTER') {
        continue;
      }
      expect(IMPACT_STYLES.PERFECT_COUNTER.freezeLines).toBeGreaterThanOrEqual(
        IMPACT_STYLES[tier].freezeLines,
      );
      expect(IMPACT_STYLES.PERFECT_COUNTER.shardCount).toBeGreaterThanOrEqual(
        IMPACT_STYLES[tier].shardCount,
      );
    }
  });

  it('keeps NORMAL/shank bursts clean and scales density with tier', () => {
    expect(IMPACT_STYLES.NORMAL.speedLineCount).toBe(0);
    expect(SHANK_STYLE.speedLineCount).toBe(0);
    expect(IMPACT_STYLES.SMASH.shardCount).toBeGreaterThan(
      IMPACT_STYLES.PERFECT_RETURN.shardCount,
    );
    expect(IMPACT_STYLES.PERFECT_COUNTER.shardCount).toBeGreaterThan(
      IMPACT_STYLES.SMASH.shardCount,
    );
    expect(IMPACT_STYLES.PERFECT_COUNTER.speedLineCount).toBeGreaterThan(
      IMPACT_STYLES.PERFECT_RETURN.speedLineCount,
    );
  });

  it('swaps in the muted shank style and resolves accent colors', () => {
    expect(getImpactStyle('NORMAL', true)).toBe(SHANK_STYLE);
    expect(getImpactStyle('SMASH', false)).toBe(IMPACT_STYLES.SMASH);
    expect(getAccentColor(SHANK_STYLE).getHexString()).toBe('8b93a8');
  });
});
