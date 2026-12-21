import { CAMERA } from '../game/tuning';
import type { Vec3 } from '../game/types';

const MAX_FRAME_SECONDS = 0.1;
const FULL_TURN = Math.PI * 2;

export type FlyAction =
  | 'forward'
  | 'backward'
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'boost';

/**
 * TASK-023 key map for the free-fly debug camera: WASD planar flight,
 * Space/E up, C/Q down, Shift boost. Ctrl is deliberately unused because
 * Ctrl+W would close the browser tab.
 */
export const FLY_KEY_BINDINGS: Readonly<Record<string, FlyAction>> = {
  KeyW: 'forward',
  KeyS: 'backward',
  KeyA: 'left',
  KeyD: 'right',
  Space: 'up',
  KeyE: 'up',
  KeyC: 'down',
  KeyQ: 'down',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function wrapAngle(angle: number): number {
  if (!Number.isFinite(angle)) {
    return 0;
  }
  return ((((angle + Math.PI) % FULL_TURN) + FULL_TURN) % FULL_TURN) - Math.PI;
}

/**
 * [B-05] Pure free-fly debug camera (TASK-023). Yaw/pitch first-person flight
 * in world units: W/S move along the view direction (including its vertical
 * component), A/D strafe, Space/E and C/Q fly straight up/down, Shift boosts.
 * Position is clamped to a generous survey volume around the Nordic world.
 * No Three.js, React, or DOM imports — `CameraRig` applies the pose and
 * `DebugFlyInput` feeds tick-independent keyboard/mouse deltas.
 */
export class FreeFlyCamera {
  readonly position: Vec3 = { x: 0, y: 0, z: 0 };
  yaw = 0;
  pitch = 0;
  active = false;

  private readonly pressed = new Set<string>();

  get fov(): number {
    return CAMERA.debugFly.fov;
  }

  /** Captures the current camera pose and starts free flight. */
  enter(position: Readonly<Vec3>, direction: Readonly<Vec3>): void {
    this.position.x = position.x;
    this.position.y = position.y;
    this.position.z = position.z;
    this.clampToBounds();

    const length = Math.hypot(direction.x, direction.y, direction.z);
    if (length > 1e-6) {
      const dx = direction.x / length;
      const dy = direction.y / length;
      const dz = direction.z / length;
      this.yaw = wrapAngle(Math.atan2(-dx, -dz));
      this.pitch = clamp(
        Math.asin(clamp(dy, -1, 1)),
        -CAMERA.debugFly.maxPitchRad,
        CAMERA.debugFly.maxPitchRad,
      );
    } else {
      this.yaw = 0;
      this.pitch = 0;
    }

    this.pressed.clear();
    this.active = true;
  }

  /** Leaves free flight; the shot director takes the camera back. */
  exit(): void {
    this.active = false;
    this.pressed.clear();
  }

  /** Tracks a held key; returns true when the key belongs to the fly camera. */
  setKey(code: string, down: boolean): boolean {
    if (FLY_KEY_BINDINGS[code] === undefined) {
      return false;
    }
    if (down) {
      this.pressed.add(code);
    } else {
      this.pressed.delete(code);
    }
    return true;
  }

  isKeyDown(code: string): boolean {
    return this.pressed.has(code);
  }

  releaseAll(): void {
    this.pressed.clear();
  }

  /** Applies a raw mouse delta in pixels (right = look right, down = look down). */
  look(deltaX: number, deltaY: number): void {
    if (!this.active || !Number.isFinite(deltaX) || !Number.isFinite(deltaY)) {
      return;
    }
    const { lookSensitivity, maxPitchRad } = CAMERA.debugFly;
    this.yaw = wrapAngle(this.yaw - deltaX * lookSensitivity);
    this.pitch = clamp(this.pitch - deltaY * lookSensitivity, -maxPitchRad, maxPitchRad);
  }

  /** Moves by the held keys for `deltaSeconds` (clamped, allocation-free). */
  update(deltaSeconds: number): void {
    if (!this.active) {
      return;
    }
    const dt = Number.isFinite(deltaSeconds)
      ? clamp(deltaSeconds, 0, MAX_FRAME_SECONDS)
      : 0;
    if (dt <= 0) {
      return;
    }

    const forward = (this.isKeyDown('KeyW') ? 1 : 0) - (this.isKeyDown('KeyS') ? 1 : 0);
    const strafe = (this.isKeyDown('KeyD') ? 1 : 0) - (this.isKeyDown('KeyA') ? 1 : 0);
    const up = this.isKeyDown('Space') || this.isKeyDown('KeyE') ? 1 : 0;
    const down = this.isKeyDown('KeyC') || this.isKeyDown('KeyQ') ? 1 : 0;
    const vertical = up - down;
    if (forward === 0 && strafe === 0 && vertical === 0) {
      return;
    }

    const cosPitch = Math.cos(this.pitch);
    const forwardX = -Math.sin(this.yaw) * cosPitch;
    const forwardY = Math.sin(this.pitch);
    const forwardZ = -Math.cos(this.yaw) * cosPitch;
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    let vx = forwardX * forward + rightX * strafe;
    let vy = forwardY * forward + vertical;
    let vz = forwardZ * forward + rightZ * strafe;
    const length = Math.hypot(vx, vy, vz);
    if (length > 1) {
      vx /= length;
      vy /= length;
      vz /= length;
    }

    const boosted = this.isKeyDown('ShiftLeft') || this.isKeyDown('ShiftRight');
    const speed =
      CAMERA.debugFly.moveSpeed *
      (boosted ? CAMERA.debugFly.boostMultiplier : 1) *
      dt;
    this.position.x += vx * speed;
    this.position.y += vy * speed;
    this.position.z += vz * speed;
    this.clampToBounds();
  }

  /** Writes the unit view direction derived from yaw/pitch into `out`. */
  getForward(out: Vec3): Vec3 {
    const cosPitch = Math.cos(this.pitch);
    out.x = -Math.sin(this.yaw) * cosPitch;
    out.y = Math.sin(this.pitch);
    out.z = -Math.cos(this.yaw) * cosPitch;
    return out;
  }

  /** Writes the horizontal right vector derived from yaw into `out`. */
  getRight(out: Vec3): Vec3 {
    out.x = Math.cos(this.yaw);
    out.y = 0;
    out.z = -Math.sin(this.yaw);
    return out;
  }

  private clampToBounds(): void {
    const { radius, minY, maxY } = CAMERA.debugFly.bounds;
    const horizontal = Math.hypot(this.position.x, this.position.z);
    if (horizontal > radius) {
      const scale = radius / horizontal;
      this.position.x *= scale;
      this.position.z *= scale;
    }
    this.position.y = clamp(this.position.y, minY, maxY);
  }
}
