const READY_DURATION_MS = 800;
const POINT_PAUSE_MS = 600;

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
  missLineZ: 2.65,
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
    smashFlightTime: 0.5,
    targetMaxX: 0.72,
    targetMinDepth: 0.4,
    targetMaxDepth: 1.25,
    spinReturn: 1.4,
    spinSmash: 3.2,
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
  validWindowMs: 230,
  smashMinChargeMs: 120,
  smashMaxChargeMs: 500,
} as const;
