import { clamp } from './math';
import { RACKET, TABLE } from './tuning';
import type { RacketState, Side, Vec3 } from './types';

function strikePlaneZ(side: Side): number {
  return side === 'player' ? TABLE.strikeZoneZ : -TABLE.strikeZoneZ;
}

export function createRacket(side: Side): RacketState {
  const planeZ = strikePlaneZ(side);
  const pos: Vec3 = { x: 0, y: RACKET.idleY, z: planeZ };
  return {
    side,
    pos,
    vel: { x: 0, y: 0, z: 0 },
    target: { ...pos },
    swing: 'idle',
    smashChargeMs: 0,
  };
}

/**
 * True when the ball's strike-plane intercept overlaps the racket hitbox.
 * The racket and intercept share the same z plane, so reach is measured in x/y.
 */
export function isWithinRacketReach(racket: RacketState, intercept: Vec3): boolean {
  const dx = racket.pos.x - intercept.x;
  const dy = racket.pos.y - intercept.y;
  return Math.hypot(dx, dy) <= RACKET.contactRadius;
}

/**
 * Sets the racket's idle hover target on the strike plane. `idleX` lets the
 * player racket stay visually tied to the aim/counter-steer offset while no
 * ball is incoming (rival rackets omit it and hover centered).
 */
export function setRacketIdleTarget(racket: RacketState, idleX = 0): void {
  racket.target.x = clamp(idleX, -RACKET.reachX, RACKET.reachX);
  racket.target.y = RACKET.idleY;
  racket.target.z = strikePlaneZ(racket.side);
}

/**
 * Sets the racket's auto-position target from a predicted intercept point.
 * Passing null returns the racket to its centered idle hover on the strike plane.
 */
export function setRacketTarget(racket: RacketState, intercept: Vec3 | null): void {
  if (intercept) {
    racket.target.x = clamp(intercept.x, -RACKET.reachX, RACKET.reachX);
    racket.target.y = clamp(intercept.y, RACKET.minY, RACKET.maxY);
    racket.target.z = strikePlaneZ(racket.side);
    return;
  }
  setRacketIdleTarget(racket, 0);
}

/**
 * Steps bounded auto-position movement: spring-damper steering clamped by
 * acceleration and speed, with position clamped to the reachable zone.
 * `maxSpeed` lets the rival AI scale its movement cap with adaptive difficulty.
 */
export function stepRacket(
  racket: RacketState,
  dtSeconds: number,
  maxSpeed: number = RACKET.maxSpeed,
): void {
  if (dtSeconds <= 0) {
    return;
  }

  const speedCap = maxSpeed > 0 ? maxSpeed : RACKET.maxSpeed;

  let ax =
    (racket.target.x - racket.pos.x) * RACKET.spring - racket.vel.x * RACKET.damping;
  let ay =
    (racket.target.y - racket.pos.y) * RACKET.spring - racket.vel.y * RACKET.damping;

  const accelMagnitude = Math.hypot(ax, ay);
  if (accelMagnitude > RACKET.acceleration) {
    const scale = RACKET.acceleration / accelMagnitude;
    ax *= scale;
    ay *= scale;
  }

  racket.vel.x += ax * dtSeconds;
  racket.vel.y += ay * dtSeconds;

  const speed = Math.hypot(racket.vel.x, racket.vel.y);
  if (speed > speedCap) {
    const scale = speedCap / speed;
    racket.vel.x *= scale;
    racket.vel.y *= scale;
  }

  racket.pos.x += racket.vel.x * dtSeconds;
  racket.pos.y += racket.vel.y * dtSeconds;

  if (racket.pos.x < -RACKET.reachX) {
    racket.pos.x = -RACKET.reachX;
    if (racket.vel.x < 0) racket.vel.x = 0;
  } else if (racket.pos.x > RACKET.reachX) {
    racket.pos.x = RACKET.reachX;
    if (racket.vel.x > 0) racket.vel.x = 0;
  }

  if (racket.pos.y < RACKET.minY) {
    racket.pos.y = RACKET.minY;
    if (racket.vel.y < 0) racket.vel.y = 0;
  } else if (racket.pos.y > RACKET.maxY) {
    racket.pos.y = RACKET.maxY;
    if (racket.vel.y > 0) racket.vel.y = 0;
  }

  racket.pos.z = strikePlaneZ(racket.side);
  racket.vel.z = 0;
}
