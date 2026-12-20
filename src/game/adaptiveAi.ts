import { clamp, lerp } from './math';
import { AI, SIMULATION } from './tuning';
import type { AiProfile, GameEvent, ImpactTier, Side } from './types';

export interface PerformanceMetrics {
  /** Recent point-win rate blended with normalized score margin. */
  pointPressure: number;
  /** Successful player returns / rallies requiring a return. */
  returnRate: number;
  /** Average rally hits normalized against the 8-hit target. */
  rallyLength: number;
  /** Perfect Returns + Smashes + Perfect Counters per player hit. */
  powerRate: number;
  /** GOOD + PERFECT rate across player hits. */
  timingAccuracy: number;
}

export interface AdaptivePointUpdate {
  metrics: PerformanceMetrics;
  performance: number;
  previousDifficulty: number;
  difficulty: number;
  delta: number;
}

const POWER_TIERS: ReadonlySet<ImpactTier> = new Set([
  'PERFECT_RETURN',
  'SMASH',
  'PERFECT_COUNTER',
]);

const NEUTRAL_METRICS: PerformanceMetrics = {
  pointPressure: 0.5,
  returnRate: 0.5,
  rallyLength: 0,
  powerRate: 0,
  timingAccuracy: 0,
};

/**
 * Maps the adaptive difficulty scalar D (0.15–0.95) to rival AI parameters.
 * Endpoints match the SPEC adaptive table: at D = 0.15 reaction 340 ms, speed
 * 2.0, prediction noise 0.35, error rate 0.28, smash chance 5%, corner
 * aggression 0.15; at D = 0.95 reaction 90 ms, speed 4.5, noise 0.03, error
 * rate 0.04, smash chance 55%, corner aggression 0.85.
 */
export function createAdaptiveAiProfile(difficulty: number): AiProfile {
  const adaptive = AI.adaptive;
  const d = clamp(difficulty, adaptive.minDifficulty, adaptive.maxDifficulty);
  const span = adaptive.maxDifficulty - adaptive.minDifficulty;
  const t = span > 0 ? (d - adaptive.minDifficulty) / span : 0;
  const params = adaptive.parameters;
  const reactionDelayMs = lerp(params.reactionDelayMs.low, params.reactionDelayMs.high, t);

  return {
    skill: d,
    reactionDelayTicks: Math.round((reactionDelayMs * SIMULATION.hz) / 1000),
    missChance: lerp(params.errorRate.low, params.errorRate.high, t),
    weakChance: lerp(adaptive.weakRate.low, adaptive.weakRate.high, t),
    perfectChance: lerp(adaptive.perfectRate.low, adaptive.perfectRate.high, t),
    smashChance: lerp(params.smashChance.low, params.smashChance.high, t),
    predictionNoise: lerp(params.predictionNoise.low, params.predictionNoise.high, t),
    maxSpeed: lerp(params.maxSpeed.low, params.maxSpeed.high, t),
    cornerAggression: lerp(
      params.cornerAggression.low,
      params.cornerAggression.high,
      t,
    ),
  };
}

/** Weighted player performance P in [0, 1] from the five per-point metrics. */
export function computeAdaptivePerformance(metrics: PerformanceMetrics): number {
  const weights = AI.adaptive.weights;
  const performance =
    metrics.pointPressure * weights.pointPressure +
    metrics.returnRate * weights.returnRate +
    metrics.rallyLength * weights.rallyLength +
    metrics.powerRate * weights.powerRate +
    metrics.timingAccuracy * weights.timingAccuracy;
  return clamp(performance, 0, 1);
}

/**
 * One point-end difficulty step: a ±deadband around P = 0.5 holds D steady;
 * otherwise D moves by up to `step` scaled by (P - 0.5) / 0.5 and clamps to
 * the [minDifficulty, maxDifficulty] bounds.
 */
export function updateAdaptiveDifficulty(current: number, performance: number): number {
  const adaptive = AI.adaptive;
  const clampedCurrent = clamp(current, adaptive.minDifficulty, adaptive.maxDifficulty);
  const clampedPerformance = clamp(performance, 0, 1);
  const offset = clampedPerformance - 0.5;
  if (Math.abs(offset) <= adaptive.deadband + 1e-9) {
    return clampedCurrent;
  }
  const normalized = clamp(offset / 0.5, -1, 1);
  return clamp(
    clampedCurrent + adaptive.step * normalized,
    adaptive.minDifficulty,
    adaptive.maxDifficulty,
  );
}

/**
 * Pure performance tracker for adaptive AI (`TASK-009`).
 *
 * Consumes the engine event stream (`serve`, `strikeZone`, `hit`, `point`).
 * Difficulty D only changes when a `point` event arrives; perception delay and
 * noise live in `AiController` via the mapped `AiProfile`, never in physics.
 */
export class AdaptiveDifficultyTracker {
  private currentDifficulty: number;
  private currentMetrics: PerformanceMetrics = { ...NEUTRAL_METRICS };
  private currentPerformance = 0.5;
  private recentPointWins: boolean[] = [];
  private lastScore: Record<Side, number> = { player: 0, rival: 0 };
  private playerReturnOpportunities = 0;
  private successfulPlayerReturns = 0;
  private completedPoints = 0;
  private totalRallyHits = 0;
  private rallyHits = 0;
  private playerHits = 0;
  private playerPowerHits = 0;
  private playerTimedHits = 0;

  constructor(initialDifficulty: number = AI.adaptive.startDifficulty) {
    this.currentDifficulty = clamp(
      initialDifficulty,
      AI.adaptive.minDifficulty,
      AI.adaptive.maxDifficulty,
    );
  }

  get difficulty(): number {
    return this.currentDifficulty;
  }

  get performance(): number {
    return this.currentPerformance;
  }

  get metrics(): PerformanceMetrics {
    return { ...this.currentMetrics };
  }

  reset(initialDifficulty: number = AI.adaptive.startDifficulty): void {
    this.currentDifficulty = clamp(
      initialDifficulty,
      AI.adaptive.minDifficulty,
      AI.adaptive.maxDifficulty,
    );
    this.currentMetrics = { ...NEUTRAL_METRICS };
    this.currentPerformance = 0.5;
    this.recentPointWins = [];
    this.lastScore = { player: 0, rival: 0 };
    this.playerReturnOpportunities = 0;
    this.successfulPlayerReturns = 0;
    this.completedPoints = 0;
    this.totalRallyHits = 0;
    this.rallyHits = 0;
    this.playerHits = 0;
    this.playerPowerHits = 0;
    this.playerTimedHits = 0;
  }

  /**
   * Feeds one engine event. Returns the point update only for `point` events;
   * every other event accumulates metrics without touching D.
   */
  processEvent(event: GameEvent): AdaptivePointUpdate | null {
    switch (event.type) {
      case 'serve':
        this.rallyHits = 1;
        return null;

      case 'strikeZone':
        if (event.side === 'player') {
          this.playerReturnOpportunities += 1;
        }
        return null;

      case 'hit':
        this.rallyHits += 1;
        if (event.hit.side === 'player') {
          this.playerHits += 1;
          if (POWER_TIERS.has(event.hit.tier)) {
            this.playerPowerHits += 1;
          }
          if (event.hit.grade === 'GOOD' || event.hit.grade === 'PERFECT') {
            this.playerTimedHits += 1;
          }
          if (event.hit.grade !== 'MISS') {
            this.successfulPlayerReturns += 1;
          }
        }
        return null;

      case 'point':
        return this.recordPoint(event.winner, event.score);

      default:
        return null;
    }
  }

  private recordPoint(winner: Side, score: Record<Side, number>): AdaptivePointUpdate {
    const adaptive = AI.adaptive;

    this.recentPointWins.push(winner === 'player');
    if (this.recentPointWins.length > adaptive.pointWindow) {
      this.recentPointWins.shift();
    }
    this.lastScore = { player: score.player, rival: score.rival };

    this.totalRallyHits += this.rallyHits;
    this.completedPoints += 1;
    this.rallyHits = 0;

    this.currentMetrics = this.computeMetrics();
    this.currentPerformance = computeAdaptivePerformance(this.currentMetrics);
    const previousDifficulty = this.currentDifficulty;
    this.currentDifficulty = updateAdaptiveDifficulty(
      previousDifficulty,
      this.currentPerformance,
    );

    return {
      metrics: { ...this.currentMetrics },
      performance: this.currentPerformance,
      previousDifficulty,
      difficulty: this.currentDifficulty,
      delta: this.currentDifficulty - previousDifficulty,
    };
  }

  private computeMetrics(): PerformanceMetrics {
    const adaptive = AI.adaptive;
    const window = this.recentPointWins;
    const wins = window.filter(Boolean).length;
    const recentWinRate = window.length > 0 ? wins / window.length : 0.5;

    const totalScore = this.lastScore.player + this.lastScore.rival;
    const marginNorm =
      totalScore > 0
        ? clamp(
            0.5 + (0.5 * (this.lastScore.player - this.lastScore.rival)) / totalScore,
            0,
            1,
          )
        : 0.5;
    const ppWeights = adaptive.pointPressureWeights;
    const pointPressure = clamp(
      recentWinRate * ppWeights.recentWinRate + marginNorm * ppWeights.scoreMargin,
      0,
      1,
    );

    const returnRate =
      this.playerReturnOpportunities > 0
        ? clamp(this.successfulPlayerReturns / this.playerReturnOpportunities, 0, 1)
        : 0.5;
    const rallyLength =
      this.completedPoints > 0
        ? clamp(
            this.totalRallyHits / this.completedPoints / adaptive.rallyLengthTargetHits,
            0,
            1,
          )
        : 0;
    const powerRate =
      this.playerHits > 0 ? clamp(this.playerPowerHits / this.playerHits, 0, 1) : 0;
    const timingAccuracy =
      this.playerHits > 0 ? clamp(this.playerTimedHits / this.playerHits, 0, 1) : 0;

    return {
      pointPressure,
      returnRate,
      rallyLength,
      powerRate,
      timingAccuracy,
    };
  }
}
