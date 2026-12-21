import { CAMERA, TABLE } from '../game/tuning';
import type { ImpactTier, MatchPhase, Vec3 } from '../game/types';

export type CameraScreen = 'menu' | 'match';

export type CameraShot =
  | 'SIDE_ISO'
  | 'MENU_SHOWCASE'
  | 'POINT_ORBIT'
  | 'PERFECT_PUNCH'
  | 'RIVAL_PUNCH'
  | 'IMPACT_CLOSE';

export interface CameraPose {
  position: Vec3;
  target: Vec3;
  fov: number;
}

export interface CameraFrameInput {
  screen: CameraScreen;
  phase: MatchPhase;
  paused: boolean;
  reducedMotion: boolean;
  impactActive: boolean;
  impactTier: ImpactTier;
  impactShank: boolean;
  impactSequence: number;
  contact: Readonly<Vec3>;
}

const MAX_FRAME_SECONDS = 0.1;

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

function smoothstep01(value: number): number {
  const x = clamp01(value);
  return x * x * (3 - 2 * x);
}

function lerp(a: number, b: number, alpha: number): number {
  return a + (b - a) * alpha;
}

function lerpVec(out: Vec3, a: Readonly<Vec3>, b: Readonly<Vec3>, alpha: number): void {
  out.x = lerp(a.x, b.x, alpha);
  out.y = lerp(a.y, b.y, alpha);
  out.z = lerp(a.z, b.z, alpha);
}

function copyVec(out: Vec3, source: Readonly<Vec3>): void {
  out.x = source.x;
  out.y = source.y;
  out.z = source.z;
}

function getBaseYaw(): number {
  const { position, target } = CAMERA.sideIso;
  return Math.atan2(position.z - target.z, position.x - target.x);
}

/**
 * Ball-safe screen rectangle check in NDC. Returns 0 while the ball is inside
 * the comfort rect and 1 by the edge of the safe rect (camera fully back on
 * SIDE_ISO), with a smooth blend in between.
 */
export function getBallSafetyBlend(ndcX: number, ndcY: number): number {
  const safety = CAMERA.safety;
  const overX = (Math.abs(ndcX) - safety.comfortX) / (safety.safeX - safety.comfortX);
  const overTop =
    (ndcY - safety.comfortMaxY) / (safety.safeMaxY - safety.comfortMaxY);
  const overBottom =
    (safety.comfortMinY - ndcY) / (safety.comfortMinY - safety.safeMinY);
  return smoothstep01(Math.max(0, overX, overTop, overBottom));
}

/**
 * Scenery clearance guard (`TASK-013`): keeps the camera above the floor and
 * lifts it over the table/net volume if a shot ever passes inside the padded
 * table footprint. Current shot poses already sit outside this volume; this
 * is a cheap allocation-free safety net (no raycasts). Returns true if moved.
 */
export const CAMERA_CLEARANCE = {
  minHeight: 0.55,
  tablePaddingX: 0.35,
  tablePaddingZ: 0.35,
  tableTopClearance: TABLE.topY + TABLE.netHeight + 0.55,
} as const;

export function applySceneryClearance(position: Vec3): boolean {
  let adjusted = false;
  if (position.y < CAMERA_CLEARANCE.minHeight) {
    position.y = CAMERA_CLEARANCE.minHeight;
    adjusted = true;
  }
  const overTableX =
    Math.abs(position.x) < TABLE.halfWidth + CAMERA_CLEARANCE.tablePaddingX;
  const overTableZ =
    Math.abs(position.z) < TABLE.halfLength + CAMERA_CLEARANCE.tablePaddingZ;
  if (overTableX && overTableZ && position.y < CAMERA_CLEARANCE.tableTopClearance) {
    position.y = CAMERA_CLEARANCE.tableTopClearance;
    adjusted = true;
  }
  return adjusted;
}

/** Blends a pose toward the default SIDE_ISO camera by `blend` in [0, 1]. */
export function pullPoseTowardBase(pose: CameraPose, blend: number): void {
  const alpha = clamp01(blend);
  if (alpha <= 0) {
    return;
  }
  lerpVec(pose.position, pose.position, CAMERA.sideIso.position, alpha);
  lerpVec(pose.target, pose.target, CAMERA.sideIso.target, alpha);
  pose.fov = lerp(pose.fov, CAMERA.sideIso.fov, alpha);
}

/**
 * [B-05] Camera Director — pure shot selection, smoothing, orbit timing, and
 * shake state. No Three.js, React, or DOM imports; `CameraRig` applies the
 * resulting pose to the R3F camera and enforces the ball-safe rectangle.
 *
 * Shots:
 * - SIDE_ISO: default side-isometric rally camera.
 * - MENU_SHOWCASE: slow orbit drift behind the menu.
 * - POINT_ORBIT: short arc after a point, continuing behind the result screen.
 * - IMPACT_CLOSE: hard cut under the monochrome freeze for SMASH and
 *   PERFECT_COUNTER, then a smooth return to SIDE_ISO.
 * - PERFECT_PUNCH / RIVAL_PUNCH: fast, uncut punch-ins (no cutaway).
 * - Reduced Motion keeps SIDE_ISO and disables shake/cutaways/punches.
 */
export class CameraDirector {
  readonly pose: CameraPose = {
    position: { ...CAMERA.sideIso.position },
    target: { ...CAMERA.sideIso.target },
    fov: CAMERA.sideIso.fov,
  };

  private currentPosition: Vec3 = { ...CAMERA.sideIso.position };
  private currentTarget: Vec3 = { ...CAMERA.sideIso.target };
  private currentFov: number = CAMERA.sideIso.fov;
  private currentShot: CameraShot = 'SIDE_ISO';

  private desiredPosition: Vec3 = { ...CAMERA.sideIso.position };
  private desiredTarget: Vec3 = { ...CAMERA.sideIso.target };
  private desiredFov: number = CAMERA.sideIso.fov;

  private timeSeconds = 0;
  private orbitAngle = 0;
  private lastSequence = 0;
  private shakeAmplitude = 0;
  private shakeElapsedMs = 0;

  get shot(): CameraShot {
    return this.currentShot;
  }

  get elapsedSeconds(): number {
    return this.timeSeconds;
  }

  get orbit(): number {
    return this.orbitAngle;
  }

  reset(): void {
    copyVec(this.currentPosition, CAMERA.sideIso.position);
    copyVec(this.currentTarget, CAMERA.sideIso.target);
    this.currentFov = CAMERA.sideIso.fov;
    this.currentShot = 'SIDE_ISO';
    copyVec(this.pose.position, this.currentPosition);
    copyVec(this.pose.target, this.currentTarget);
    this.pose.fov = this.currentFov;
    this.timeSeconds = 0;
    this.orbitAngle = 0;
    this.lastSequence = 0;
    this.shakeAmplitude = 0;
    this.shakeElapsedMs = 0;
  }

  update(deltaSeconds: number, input: CameraFrameInput): CameraPose {
    if (input.paused && input.screen === 'match') {
      return this.pose;
    }

    const dt = Number.isFinite(deltaSeconds)
      ? Math.min(Math.max(deltaSeconds, 0), MAX_FRAME_SECONDS)
      : 0;

    if (dt > 0) {
      this.timeSeconds += dt;
    }

    if (input.impactSequence !== this.lastSequence) {
      this.lastSequence = input.impactSequence;
      this.shakeAmplitude = input.reducedMotion
        ? 0
        : this.getShakeAmplitude(input.impactTier, input.impactShank);
      this.shakeElapsedMs = 0;
    }

    const desiredShot = this.selectShot(input);
    const previousShot = this.currentShot;

    if (desiredShot === 'POINT_ORBIT' && previousShot !== 'POINT_ORBIT') {
      this.orbitAngle = 0;
    }
    if (desiredShot === 'POINT_ORBIT' && dt > 0) {
      const orbit = CAMERA.pointOrbit;
      const speed =
        input.phase === 'matchEnd' ? orbit.resultAngularSpeed : orbit.angularSpeed;
      this.orbitAngle += dt * speed;
    }

    this.writeDesiredPose(desiredShot, input);

    const tau = this.getSmoothing(desiredShot, previousShot);
    const snapping = desiredShot === 'IMPACT_CLOSE' && previousShot !== 'IMPACT_CLOSE';
    const alpha = snapping || tau <= 0 ? 1 : 1 - Math.exp(-dt / tau);

    lerpVec(this.currentPosition, this.currentPosition, this.desiredPosition, alpha);
    lerpVec(this.currentTarget, this.currentTarget, this.desiredTarget, alpha);
    this.currentFov = lerp(this.currentFov, this.desiredFov, alpha);
    this.currentShot = desiredShot;

    if (this.shakeAmplitude > 0 && dt > 0) {
      this.shakeElapsedMs += dt * 1000;
    }

    copyVec(this.pose.position, this.currentPosition);
    copyVec(this.pose.target, this.currentTarget);
    this.pose.fov = this.currentFov;

    if (!input.reducedMotion) {
      this.applyShake();
    }

    return this.pose;
  }

  private selectShot(input: CameraFrameInput): CameraShot {
    if (input.screen === 'menu') {
      return input.reducedMotion ? 'SIDE_ISO' : 'MENU_SHOWCASE';
    }
    if (input.phase === 'point' || input.phase === 'matchEnd') {
      return input.reducedMotion ? 'SIDE_ISO' : 'POINT_ORBIT';
    }
    if (input.impactActive && !input.reducedMotion) {
      switch (input.impactTier) {
        case 'SMASH':
        case 'PERFECT_COUNTER':
          return 'IMPACT_CLOSE';
        case 'RIVAL_SMASH':
          return 'RIVAL_PUNCH';
        case 'PERFECT_RETURN':
          return 'PERFECT_PUNCH';
        default:
          return 'SIDE_ISO';
      }
    }
    return 'SIDE_ISO';
  }

  private getSmoothing(desiredShot: CameraShot, previousShot: CameraShot): number {
    const s = CAMERA.smoothingSeconds;
    if (desiredShot === 'IMPACT_CLOSE') {
      return 0;
    }
    if (previousShot === 'IMPACT_CLOSE') {
      return s.cutReturn;
    }
    if (desiredShot === 'RIVAL_PUNCH' || desiredShot === 'PERFECT_PUNCH') {
      return s.punchAttack;
    }
    if (previousShot === 'RIVAL_PUNCH' || previousShot === 'PERFECT_PUNCH') {
      return s.punchReturn;
    }
    if (desiredShot === 'POINT_ORBIT') {
      return previousShot === 'POINT_ORBIT' ? 0 : s.orbitActive;
    }
    if (previousShot === 'POINT_ORBIT') {
      return s.orbitReturn;
    }
    if (desiredShot === 'MENU_SHOWCASE') {
      return previousShot === 'MENU_SHOWCASE' ? 0.18 : s.menu;
    }
    return s.defaultReturn;
  }

  private writeDesiredPose(shot: CameraShot, input: CameraFrameInput): void {
    const side = CAMERA.sideIso;
    switch (shot) {
      case 'MENU_SHOWCASE': {
        const menu = CAMERA.menuShowcase;
        const yaw =
          getBaseYaw() + menu.startYawOffset + this.timeSeconds * menu.angularSpeed;
        this.desiredPosition.x = menu.target.x + Math.cos(yaw) * menu.radius;
        this.desiredPosition.y = menu.height;
        this.desiredPosition.z = menu.target.z + Math.sin(yaw) * menu.radius;
        copyVec(this.desiredTarget, menu.target);
        this.desiredFov = menu.fov;
        break;
      }
      case 'POINT_ORBIT': {
        const orbit = CAMERA.pointOrbit;
        const radius = Math.hypot(side.position.x, side.position.z);
        const yaw = getBaseYaw() + this.orbitAngle;
        this.desiredPosition.x = orbit.target.x + Math.cos(yaw) * radius;
        this.desiredPosition.y = side.position.y;
        this.desiredPosition.z = orbit.target.z + Math.sin(yaw) * radius;
        copyVec(this.desiredTarget, orbit.target);
        this.desiredFov = orbit.fov;
        break;
      }
      case 'IMPACT_CLOSE': {
        const close = CAMERA.impactClose;
        const isCounter = input.impactTier === 'PERFECT_COUNTER';
        const offset = isCounter ? close.counterOffset : close.offset;
        this.desiredPosition.x = input.contact.x + offset.x;
        this.desiredPosition.y = input.contact.y + offset.y;
        this.desiredPosition.z = input.contact.z + offset.z;
        copyVec(this.desiredTarget, input.contact);
        this.desiredFov = isCounter ? close.counterFov : close.fov;
        break;
      }
      case 'PERFECT_PUNCH': {
        const punch = CAMERA.perfectPunch;
        lerpVec(
          this.desiredPosition,
          side.position,
          input.contact,
          punch.positionWeight,
        );
        lerpVec(this.desiredTarget, side.target, input.contact, punch.targetWeight);
        this.desiredFov = punch.fov;
        break;
      }
      case 'RIVAL_PUNCH': {
        const punch = CAMERA.rivalPunch;
        copyVec(this.desiredPosition, punch.position);
        copyVec(this.desiredTarget, punch.target);
        this.desiredFov = punch.fov;
        break;
      }
      case 'SIDE_ISO':
      default:
        copyVec(this.desiredPosition, side.position);
        copyVec(this.desiredTarget, side.target);
        this.desiredFov = side.fov;
        break;
    }
  }

  private getShakeAmplitude(tier: ImpactTier, shank: boolean): number {
    const shake = CAMERA.shake;
    if (shank) {
      return shake.shank;
    }
    switch (tier) {
      case 'SMASH':
        return shake.smash;
      case 'PERFECT_COUNTER':
        return shake.perfectCounter;
      case 'RIVAL_SMASH':
        return shake.rivalSmash;
      case 'PERFECT_RETURN':
        return shake.perfectReturn;
      default:
        return shake.normal;
    }
  }

  private applyShake(): void {
    if (this.shakeAmplitude <= 0) {
      return;
    }

    const shake = CAMERA.shake;
    const progress = this.shakeElapsedMs / shake.durationMs;
    if (progress >= 1) {
      this.shakeAmplitude = 0;
      return;
    }

    const decay = (1 - progress) ** 2;
    const amplitude =
      Math.min(this.shakeAmplitude, shake.maxAmplitude) * decay;
    const t = this.shakeElapsedMs / 1000;
    const omega = Math.PI * 2 * shake.frequencyHz;

    this.pose.position.x += Math.sin(omega * t) * amplitude;
    this.pose.position.y += Math.sin(omega * t * 1.27) * amplitude * 0.8;
    this.pose.position.z += Math.sin(omega * t * 0.83) * amplitude * 0.6;
  }
}
