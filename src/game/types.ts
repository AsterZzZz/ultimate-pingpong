export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type Side = 'player' | 'rival';

export type MatchPhase = 'ready' | 'rally' | 'point' | 'matchEnd';

export type TimingGrade = 'PERFECT' | 'GOOD' | 'EARLY' | 'LATE' | 'MISS';

export type ShotType = 'RETURN' | 'SMASH';

export type RacketSwing = 'idle' | 'windup' | 'strike' | 'followThrough';

export interface RacketState {
  side: Side;
  pos: Vec3;
  vel: Vec3;
  target: Vec3;
  swing: RacketSwing;
  smashChargeMs: number;
}

export type PlayerCommand =
  | { type: 'aim'; target: Vec2 }
  | { type: 'swingDown'; atTick: number }
  | { type: 'smashDown'; atTick: number }
  | { type: 'smashUp'; atTick: number };

export interface AiProfile {
  /** Adaptive difficulty scalar D (0.15–0.95) or fixed baseline skill (0–1). */
  skill: number;
  reactionDelayTicks: number;
  missChance: number;
  weakChance: number;
  perfectChance: number;
  smashChance: number;
  /** Max perceived-intercept offset on the strike plane (world units, 0 = exact). */
  predictionNoise: number;
  /** Racket movement speed cap (world units per second). */
  maxSpeed: number;
  /** 0..1 bias toward corner/deep aim targets. */
  cornerAggression: number;
}

export type ImpactTier =
  | 'NORMAL'
  | 'PERFECT_RETURN'
  | 'SMASH'
  | 'PERFECT_COUNTER'
  | 'RIVAL_SMASH';

export type BounceSurface = 'table' | 'net' | 'floor';

export type PointReason =
  | 'out'
  | 'net'
  | 'floor'
  | 'second_bounce'
  | 'own_half'
  | 'whiff'
  | 'racket_break';

export type RacketHpCause =
  | 'perfect'
  | 'good'
  | 'early_late'
  | 'shank'
  | 'missed_return'
  | 'smash_cost'
  | 'break_reset'
  | 'round_reset';

export interface RacketHpState {
  player: number;
  rival: number;
}

export interface BallState {
  pos: Vec3;
  vel: Vec3;
  spin: Vec3;
  live: boolean;
  lastHitter: Side | null;
  bouncesSinceHit: number;
  lastBounceSide: Side | null;
  isSmash: boolean;
  strikeZonePassed: boolean;
  power: number;
  /** 0..1 precision of the last hit's reticle on the preferred aim marker. */
  aimPrecision: number;
}

export interface HitEvent {
  tick: number;
  side: Side;
  shot: ShotType;
  grade: TimingGrade;
  tier: ImpactTier;
  power: number;
  contact: Vec3;
  aimTarget: Vec3;
  incomingSmash: boolean;
  /** 0..1 preferred-marker precision captured at contact (0 = not on marker). */
  aimPrecision: number;
}

export interface HitInput {
  side: Side;
  /** Target on the opponent's half; x is lateral, z is depth/sign toward the opponent. */
  aimTarget: Vec2;
  shot: ShotType;
  grade?: TimingGrade;
  tier?: ImpactTier;
  power?: number;
  /** 0..1 preferred-marker precision at contact; raises rival miss chance. */
  aimPrecision?: number;
}

export interface PointResult {
  winner: Side;
  loser: Side;
  reason: PointReason;
  score: Record<Side, number>;
  rallyCount: number;
}

export interface MatchState {
  phase: MatchPhase;
  tick: number;
  seed: number;
  rngState: number;
  score: Record<Side, number>;
  server: Side;
  initialServer: Side;
  pointsToWin: number;
  /** Hits in the current rally, including the serve as hit 1. */
  rallyCount: number;
  longestRally: number;
  phaseTimerTicks: number;
  winner: Side | null;
  lastPoint: PointResult | null;
  ball: BallState;
  /** Current racket HP per side (0–`RACKET_HP.maxHp`); 0 = shattered until next point. */
  racketHp: RacketHpState;
}

export interface RacketHpEvent {
  type: 'racketHp';
  side: Side;
  hp: number;
  delta: number;
  cause: RacketHpCause;
  tick: number;
}

export interface RacketBreakEvent {
  type: 'racketBreak';
  side: Side;
  tick: number;
  cause: RacketHpCause;
}

export type GameEvent =
  | { type: 'serve'; server: Side; tick: number }
  | { type: 'strikeZone'; side: Side; tick: number; intercept: Vec3 }
  | {
      type: 'bounce';
      surface: BounceSurface;
      side: Side | null;
      pos: Vec3;
      tick: number;
    }
  | { type: 'hit'; hit: HitEvent }
  | { type: 'impactEnd'; tier: ImpactTier }
  | {
      type: 'point';
      winner: Side;
      reason: PointReason;
      score: Record<Side, number>;
      tick: number;
    }
  | {
      type: 'matchEnd';
      winner: Side;
      score: Record<Side, number>;
      tick: number;
    }
  | RacketHpEvent
  | RacketBreakEvent;
