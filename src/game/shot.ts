import { solveBallisticVelocity } from './ballistics';
import { clamp } from './math';
import { PHYSICS, TABLE } from './tuning';
import type { ImpactTier, ShotType, Side, TimingGrade, Vec2, Vec3 } from './types';

export interface ShotRequest {
  from: Vec3;
  side: Side;
  aimTarget: Vec2;
  shot: ShotType;
  grade: TimingGrade;
  tier: ImpactTier;
  power: number;
  /** Seeded random values in [-1, 1]; only consumed for EARLY/LATE timings. */
  errorX: number;
  errorZ: number;
}

export interface ShotSolution {
  target: Vec3;
  velocity: Vec3;
  spin: Vec3;
  power: number;
  flightTime: number;
  isSmash: boolean;
  /** Gravity-only arc height where the ball crosses the net plane. */
  netClearanceY: number;
}

const NET_CLEARANCE_ITERATIONS = 12;

function getArcHeightAtNet(
  from: Vec3,
  target: Vec3,
  velocity: Vec3,
  flightTime: number,
  gravity: number,
): number {
  const dz = target.z - from.z;
  const fraction = Math.abs(dz) < 1e-9 ? 0 : clamp(-from.z / dz, 0, 1);
  const tNet = fraction * flightTime;
  return from.y + velocity.y * tNet - 0.5 * gravity * tNet * tNet;
}

/**
 * Arcade-assisted shot solver.
 * - GOOD/PERFECT: aim clamped to the legal target zone, arc raised if needed.
 * - EARLY/LATE: seeded placement error, slower weak return, wider bounds.
 * - SMASH: power scales speed and spin; arc still clears the net.
 * - PERFECT_COUNTER: fastest return, full power, no timing error.
 */
export function solveShot(request: ShotRequest): ShotSolution {
  const { from, side, aimTarget, shot, grade, tier, errorX, errorZ } = request;
  const weakTiming = grade === 'EARLY' || grade === 'LATE';

  let power = clamp(request.power, 0, 1);
  if (weakTiming) {
    power = clamp(power * 0.55, 0, 1);
  } else if (tier === 'PERFECT_COUNTER') {
    power = 1;
  } else if (tier === 'PERFECT_RETURN') {
    power = Math.max(power, 0.65);
  }

  const bounds = weakTiming
    ? {
        maxX: PHYSICS.hit.errorTargetMaxX,
        minDepth: PHYSICS.hit.errorTargetMinDepth,
        maxDepth: PHYSICS.hit.errorTargetMaxDepth,
      }
    : {
        maxX: PHYSICS.hit.targetMaxX,
        minDepth: PHYSICS.hit.targetMinDepth,
        maxDepth: PHYSICS.hit.targetMaxDepth,
      };

  let targetX = aimTarget.x;
  let depth = Math.abs(aimTarget.z);
  if (weakTiming) {
    targetX += errorX * PHYSICS.hit.errorMaxX;
    depth += errorZ * PHYSICS.hit.errorMaxDepth;
  }
  targetX = clamp(targetX, -bounds.maxX, bounds.maxX);
  depth = clamp(depth, bounds.minDepth, bounds.maxDepth);

  const target: Vec3 = {
    x: targetX,
    y: TABLE.topY + TABLE.ballRadius,
    z: (side === 'player' ? -1 : 1) * depth,
  };

  let flightTime: number;
  if (tier === 'PERFECT_COUNTER') {
    flightTime = PHYSICS.hit.counterFlightTime;
  } else if (shot === 'SMASH') {
    flightTime =
      PHYSICS.hit.smashFlightTimeMax -
      (PHYSICS.hit.smashFlightTimeMax - PHYSICS.hit.smashFlightTimeMin) * power;
  } else if (weakTiming) {
    flightTime = PHYSICS.hit.weakReturnFlightTime;
  } else if (tier === 'PERFECT_RETURN' || grade === 'PERFECT') {
    flightTime = PHYSICS.hit.perfectReturnFlightTime;
  } else {
    flightTime = PHYSICS.hit.returnFlightTime;
  }

  const clearanceMargin = weakTiming
    ? PHYSICS.hit.weakNetClearanceMargin
    : PHYSICS.hit.netClearanceMargin;
  const minNetY =
    TABLE.topY + TABLE.netHeight + TABLE.ballRadius + clearanceMargin;

  let velocity = solveBallisticVelocity(from, target, flightTime, PHYSICS.gravity);
  let netClearanceY = getArcHeightAtNet(from, target, velocity, flightTime, PHYSICS.gravity);

  for (
    let iteration = 0;
    iteration < NET_CLEARANCE_ITERATIONS && netClearanceY < minNetY;
    iteration += 1
  ) {
    flightTime *= 1.08;
    velocity = solveBallisticVelocity(from, target, flightTime, PHYSICS.gravity);
    netClearanceY = getArcHeightAtNet(from, target, velocity, flightTime, PHYSICS.gravity);
  }

  let spinMagnitude: number;
  if (tier === 'PERFECT_COUNTER') {
    spinMagnitude = PHYSICS.hit.spinCounter;
  } else if (weakTiming) {
    spinMagnitude = PHYSICS.hit.spinWeak;
  } else if (tier === 'PERFECT_RETURN' || grade === 'PERFECT') {
    spinMagnitude = PHYSICS.hit.spinPerfectReturn;
  } else if (shot === 'SMASH') {
    spinMagnitude = PHYSICS.hit.spinSmashBase + PHYSICS.hit.spinSmashBonus * power;
  } else {
    spinMagnitude = PHYSICS.hit.spinReturn;
  }

  const spin: Vec3 = {
    x: Math.sign(velocity.z) * spinMagnitude,
    y: 0,
    z: 0,
  };

  return {
    target,
    velocity,
    spin,
    power,
    flightTime,
    isSmash: shot === 'SMASH' || tier === 'PERFECT_COUNTER',
    netClearanceY,
  };
}
