import type { ImpactTier } from './types';

const READY_DURATION_MS = 800;
const POINT_PAUSE_MS = 600;
const VALID_WINDOW_MS = 200;
const SWING_LEAD_MS = 250;
const TIMING_FLASH_LEAD_MS = 200;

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

export interface AudioBurstMix {
  boom: number;
  shatter: number;
  chime: number;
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
  // TASK-022: the world drops ~1.8 units below the floating giant's table;
  // the floor-bounce rule follows this level (rules unchanged).
  floorY: -2.55,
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
    errorMaxX: 0.2,
    errorMaxDepth: 0.27,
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

/** TASK-014: persisted variant settings and their tuning values. */
export type StartingAiLevel = 'rookie' | 'balanced' | 'veteran' | 'legend';
export type MatchLength = 'rapid' | 'standard' | 'marathon';
export type MatchFormat = 'single' | 'best-of-3';
export type ArenaPalette = 'classic' | 'twilight' | 'ember';

export const RULES = {
  pointsToWin: 7,
  /** TASK-014 match-stat variants (first to N points). */
  matchLengths: {
    rapid: 5,
    standard: 7,
    marathon: 11,
  } as Record<MatchLength, number>,
  /** TASK-014 best-of-3 hook: round wins needed to take the series. */
  seriesWinsNeeded: 2,
  serveAlternationPoints: 2,
  readyDurationMs: READY_DURATION_MS,
  pointPauseMs: POINT_PAUSE_MS,
  readyTicks: Math.round((READY_DURATION_MS * SIMULATION.hz) / 1000),
  pointPauseTicks: Math.round((POINT_PAUSE_MS * SIMULATION.hz) / 1000),
  perfectWindowMs: 45,
  goodWindowMs: 95,
  validWindowMs: VALID_WINDOW_MS,
  swingLeadMs: SWING_LEAD_MS,
  swingLeadTicks: Math.round((SWING_LEAD_MS * SIMULATION.hz) / 1000),
  /** How early the visual timing flash peaks before the ideal press tick. */
  timingFlashLeadMs: TIMING_FLASH_LEAD_MS,
  timingFlashLeadTicks: Math.round((TIMING_FLASH_LEAD_MS * SIMULATION.hz) / 1000),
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
  followThroughTicks: 10,
} as const;

/**
 * Racket HP durability (`TASK-025`, Act 2).
 * PERFECT contact heals +8 (clamped at 100); GOOD −4; EARLY/LATE −8;
 * shank or failed/no-contact return −12; valid Smash contact −6 extra
 * (PERFECT Smash = +2 net when not clamped). At 0 HP the racket shatters and
 * the opponent wins the point; the broken side starts the next point at 100.
 */
export const RACKET_HP = {
  maxHp: 100,
  perfectHeal: 8,
  goodCost: 4,
  earlyLateCost: 8,
  shankCost: 12,
  missedReturnCost: 12,
  smashCost: 6,
} as const;

/** Low-HP warning threshold (B-17 cracks/pulse, B-09 warning cue, SR notice). */
export const RACKET_HP_WARNING = 30;

/**
 * Preferred aim marker (`B-08`, TASK-008A/008B/008C).
 * A small gold diamond relocates to a deterministic random spot on the rival
 * half each player turn (seeded hash of match seed + turn). Landing the
 * reticle inside `markerOuterRadius` at the moment of a hit raises the rival's
 * miss chance by `AI.preferredMissBonusMin`..`Max` (5–10%), graded by distance
 * to the marker center. Spawn bounds stay inside the legal aim zone and within
 * `RACKET.contactRadius` after counter-steer (`|x| ≤ 0.58` → offset ≤ 0.36), so
 * aiming at the marker never makes the ball physically unreachable.
 */
export const AIM = {
  markerInnerRadius: 0.075,
  markerOuterRadius: 0.105,
  markerCoreSize: 0.045,
  spawnMinX: -0.58,
  spawnMaxX: 0.58,
  spawnMinDepth: 0.48,
  spawnMaxDepth: 1.18,
  moveDurationMs: 360,
  moveHopHeight: 0.28,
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

/**
 * Camera Director (`B-05`, TASK-007) shot poses, smoothing, shake, and the
 * ball-safe screen rectangle (NDC). Positions/targets are world-space.
 */
export const CAMERA = {
  sideIso: {
    position: { x: -5.1, y: 3.25, z: 0.35 },
    target: { x: 0, y: 0.3, z: 0 },
    fov: 40,
  },
  menuShowcase: {
    radius: 5.55,
    height: 3.05,
    angularSpeed: 0.12,
    startYawOffset: 0.24,
    target: { x: 0, y: 0.32, z: 0 },
    fov: 40,
  },
  pointOrbit: {
    angularSpeed: 0.45,
    resultAngularSpeed: 0.15,
    target: { x: 0, y: 0.3, z: 0 },
    fov: 40,
  },
  impactClose: {
    offset: { x: -2.3, y: 1.2, z: 0.75 },
    fov: 32,
    counterOffset: { x: -2.0, y: 1.05, z: 0.65 },
    counterFov: 30,
  },
  perfectPunch: {
    positionWeight: 0.15,
    targetWeight: 0.13,
    fov: 37.8,
  },
  rivalPunch: {
    position: { x: -3.2, y: 2.95, z: 2.2 },
    target: { x: 0, y: 0.35, z: -0.6 },
    fov: 37.5,
  },
  smoothingSeconds: {
    cutReturn: 0.08,
    punchAttack: 0.022,
    punchReturn: 0.1,
    orbitActive: 0.045,
    orbitReturn: 0.14,
    defaultReturn: 0.11,
    menu: 0.35,
  },
  safety: {
    /* Comfort NDC rect: blending toward SIDE_ISO begins here. */
    comfortX: 0.6,
    comfortMinY: -0.5,
    comfortMaxY: 0.54,
    /* Safe NDC rect: by this boundary the camera is fully back on SIDE_ISO. */
    safeX: 0.78,
    safeMinY: -0.68,
    safeMaxY: 0.72,
  },
  shake: {
    maxAmplitude: 0.08,
    durationMs: 180,
    frequencyHz: 30,
    normal: 0.012,
    perfectReturn: 0.024,
    smash: 0.06,
    perfectCounter: 0.082,
    rivalSmash: 0.04,
    shank: 0.014,
  },
  /**
   * TASK-023: developer free-fly camera (F3). Detaches from the shot
   * director for map inspection; presentation-only, never mutates physics.
   */
  debugFly: {
    moveSpeed: 7.5,
    boostMultiplier: 3,
    lookSensitivity: 0.0022,
    maxPitchRad: 1.45,
    fov: 55,
    bounds: {
      radius: 48,
      minY: -2.35,
      maxY: 40,
    },
  },
} as const;

/**
 * Audio Manager (`TASK-008`) graph, limiter, ducking, voice pools, charge
 * riser, and title-match burst mix. Recipe waveforms live in
 * `src/audio/synth.ts`.
 */
export const AUDIO: {
  masterHeadroom: number;
  defaults: { masterVolume: number; sfxVolume: number; musicVolume: number };
  limiter: { threshold: number; knee: number; ratio: number; attack: number; release: number };
  duck: { gain: number; smoothSeconds: number };
  voices: { sfx: number; ui: number };
  charge: {
    minFrequency: number;
    maxFrequency: number;
    minGain: number;
    maxGain: number;
    smoothSeconds: number;
  };
  burst: Record<ImpactTier, AudioBurstMix>;
  shankBurst: AudioBurstMix;
  /** Low paddle-body thump layer mixed under every valid hit (TASK-012). */
  hitThump: Record<ImpactTier, number>;
} = {
  masterHeadroom: 0.85,
  defaults: {
    masterVolume: 0.8,
    sfxVolume: 0.9,
    musicVolume: 0,
  },
  limiter: {
    threshold: -6,
    knee: 0,
    ratio: 20,
    attack: 0.002,
    release: 0.12,
  },
  duck: {
    gain: 0.28,
    smoothSeconds: 0.012,
  },
  voices: {
    sfx: 24,
    ui: 4,
  },
  charge: {
    minFrequency: 150,
    maxFrequency: 520,
    minGain: 0.035,
    maxGain: 0.11,
    smoothSeconds: 0.03,
  },
  burst: {
    NORMAL: { boom: 0.16, shatter: 0, chime: 0 },
    PERFECT_RETURN: { boom: 0.38, shatter: 0.24, chime: 0 },
    SMASH: { boom: 0.9, shatter: 0.72, chime: 0 },
    PERFECT_COUNTER: { boom: 0.72, shatter: 0.6, chime: 0.2 },
    RIVAL_SMASH: { boom: 0.55, shatter: 0.28, chime: 0 },
  },
  shankBurst: { boom: 0.12, shatter: 0.08, chime: 0 },
  hitThump: {
    NORMAL: 0.24,
    PERFECT_RETURN: 0.24,
    SMASH: 0.4,
    PERFECT_COUNTER: 0.34,
    RIVAL_SMASH: 0.36,
  },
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
  /** Extra absolute miss chance when the player hits from the preferred marker. */
  preferredMissBonusMin: 0.05,
  preferredMissBonusMax: 0.1,
  aimMaxX: 0.6,
  aimMinDepth: 0.5,
  aimMaxDepth: 1.15,
  /** TASK-014 starting AI intensity selector presets (scalar D). */
  startingLevels: {
    rookie: 0.25,
    balanced: 0.45,
    veteran: 0.7,
    legend: 0.9,
  } as Record<StartingAiLevel, number>,
  /**
   * Adaptive AI (`TASK-009`).
   * Scalar D starts at 0.45, stays within 0.15–0.95, and changes only at
   * point end: D' = clamp(D + step * clamp((P - 0.5) / 0.5, -1, 1)).
   * A ±deadband deadband around P = 0.5 holds D steady.
   */
  adaptive: {
    startDifficulty: 0.45,
    minDifficulty: 0.15,
    maxDifficulty: 0.95,
    step: 0.06,
    deadband: 0.05,
    pointWindow: 6,
    rallyLengthTargetHits: 8,
    weights: {
      pointPressure: 0.35,
      returnRate: 0.2,
      rallyLength: 0.15,
      powerRate: 0.2,
      timingAccuracy: 0.1,
    },
    pointPressureWeights: {
      recentWinRate: 0.6,
      scoreMargin: 0.4,
    },
    /** Parameter endpoints at D = 0.15 (low) and D = 0.95 (high). */
    parameters: {
      reactionDelayMs: { low: 340, high: 90 },
      maxSpeed: { low: 2.0, high: 4.5 },
      predictionNoise: { low: 0.35, high: 0.03 },
      errorRate: { low: 0.28, high: 0.04 },
      smashChance: { low: 0.05, high: 0.55 },
      cornerAggression: { low: 0.15, high: 0.85 },
    },
    weakRate: { low: 0.28, high: 0.08 },
    perfectRate: { low: 0.08, high: 0.45 },
  },
} as const;
