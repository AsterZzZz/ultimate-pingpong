import type { ImpactTier } from './types';

const READY_DURATION_MS = 800;
const POINT_PAUSE_MS = 600;
const VALID_WINDOW_MS = 230;
const SWING_LEAD_MS = 250;

export interface ImpactTierTiming {
  /** Monochrome freeze (simulation paused) in real milliseconds. */
  freezeMs: number;
  /** Total hit-stop (freeze + color burst) in real milliseconds. */
  hitStopMs: number;
  /** Optional slow-motion follow-up after hit-stop (simulation slowed). */
  slomoMs: number;
  /** Simulation time scale during the slow-motion follow-up. */
  slomoScale: number;
  /** DOM callout banner text, or null for no callout. */
  callout: string | null;
}

export const SIMULATION = {
  hz: 120,
  fixedDt: 1 / 120,
  maxStepsPerFrame: 5,
  maxFrameDeltaMs: 250,
} as const;

export const TABLE = {
  halfWidth: 0.9,
  halfLength: 1.5,
  topY: 0,
  thickness: 0.08,
  netHeight: 0.18,
  floorY: -0.75,
  ballRadius: 0.05,
  strikeZoneZ: 1.95,
  strikeZoneMinY: 0,
  strikeZoneMaxY: 2.2,
  missLineZ: 3.5,
  worldBoundsX: 8,
  worldBoundsY: 8,
  worldBoundsZ: 8,
} as const;

export const PHYSICS = {
  gravity: 9.8,
  drag: 0.06,
  magnus: 0.012,
  spinDecay: 0.5,
  tableRestitution: 0.78,
  minTableBounceVy: 0.25,
  tableFriction: 0.9,
  spinBounceRetention: 0.7,
  serve: {
    originY: 0.55,
    originZ: 1.72,
    originSpreadX: 0.5,
    targetDepth: 0.7,
    targetSpreadX: 0.35,
    flightTime: 0.64,
  },
  hit: {
    returnFlightTime: 0.72,
    perfectReturnFlightTime: 0.68,
    weakReturnFlightTime: 0.84,
    smashFlightTimeMin: 0.46,
    smashFlightTimeMax: 0.58,
    counterFlightTime: 0.44,
    targetMaxX: 0.72,
    targetMinDepth: 0.4,
    targetMaxDepth: 1.25,
    errorMaxX: 0.22,
    errorMaxDepth: 0.3,
    errorTargetMaxX: 1.0,
    errorTargetMinDepth: 0.2,
    errorTargetMaxDepth: 1.62,
    netClearanceMargin: 0.08,
    weakNetClearanceMargin: 0.03,
    spinReturn: 1.4,
    spinPerfectReturn: 1.8,
    spinSmashBase: 2.2,
    spinSmashBonus: 1.2,
    spinCounter: 3.8,
    spinWeak: 0.8,
  },
} as const;

export const RULES = {
  pointsToWin: 7,
  serveAlternationPoints: 2,
  readyDurationMs: READY_DURATION_MS,
  pointPauseMs: POINT_PAUSE_MS,
  readyTicks: Math.round((READY_DURATION_MS * SIMULATION.hz) / 1000),
  pointPauseTicks: Math.round((POINT_PAUSE_MS * SIMULATION.hz) / 1000),
  perfectWindowMs: 50,
  goodWindowMs: 130,
  validWindowMs: VALID_WINDOW_MS,
  swingLeadMs: SWING_LEAD_MS,
  swingLeadTicks: Math.round((SWING_LEAD_MS * SIMULATION.hz) / 1000),
  smashMinChargeMs: 120,
  smashMaxChargeMs: 500,
} as const;

export const RACKET = {
  idleY: 0.75,
  minY: 0.15,
  maxY: 1.85,
  reachX: 1.7,
  contactRadius: 0.4,
  aimCounterSteer: 0.62,
  maxSpeed: 10.5,
  acceleration: 75,
  spring: 140,
  damping: 24,
  followThroughTicks: 14,
} as const;

/**
 * Impact Director timeline (real milliseconds) and callouts per impact tier.
 * Freeze + burst together equal the total hit-stop; Perfect Counter adds a
 * slow-motion beat after the hit-stop.
 */
export const IMPACT: {
  tiers: Record<ImpactTier, ImpactTierTiming>;
  calloutMs: number;
  burstFxMs: number;
} = {
  tiers: {
    NORMAL: {
      freezeMs: 0,
      hitStopMs: 20,
      slomoMs: 0,
      slomoScale: 1,
      callout: null,
    },
    PERFECT_RETURN: {
      freezeMs: 40,
      hitStopMs: 70,
      slomoMs: 0,
      slomoScale: 1,
      callout: 'PERFECT!',
    },
    SMASH: {
      freezeMs: 75,
      hitStopMs: 120,
      slomoMs: 0,
      slomoScale: 1,
      callout: 'SMASH!',
    },
    PERFECT_COUNTER: {
      freezeMs: 130,
      hitStopMs: 180,
      slomoMs: 140,
      slomoScale: 0.25,
      callout: 'PERFECT COUNTER!',
    },
    RIVAL_SMASH: {
      freezeMs: 35,
      hitStopMs: 55,
      slomoMs: 0,
      slomoScale: 1,
      callout: 'RIVAL SMASH!',
    },
  },
  calloutMs: 900,
  burstFxMs: 420,
};

export const AI = {
  baseSkill: 0.5,
  reactionDelayMsAtSkill0: 260,
  reactionDelayMsAtSkill1: 80,
  missChanceAtSkill0: 0.22,
  missChanceAtSkill1: 0.02,
  weakChanceAtSkill0: 0.28,
  weakChanceAtSkill1: 0.08,
  perfectChanceAtSkill0: 0.08,
  perfectChanceAtSkill1: 0.45,
  smashChanceAtSkill0: 0.05,
  smashChanceAtSkill1: 0.55,
  smashChargeMinTicks: 16,
  smashChargeMaxTicks: 60,
  aimMaxX: 0.6,
  aimMinDepth: 0.5,
  aimMaxDepth: 1.15,
} as const;
