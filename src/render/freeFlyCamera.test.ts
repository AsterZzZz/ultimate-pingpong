import { describe, expect, it } from 'vitest';
import { CAMERA } from '../game/tuning';
import { FLY_KEY_BINDINGS, FreeFlyCamera } from './freeFlyCamera';

const STEP = 0.1;
const MOVE_SPEED = CAMERA.debugFly.moveSpeed;
const BOOST = CAMERA.debugFly.boostMultiplier;
const SENSITIVITY = CAMERA.debugFly.lookSensitivity;

function enterDefault(fly: FreeFlyCamera): void {
  fly.enter({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
}

function advance(fly: FreeFlyCamera, steps: number): void {
  for (let index = 0; index < steps; index += 1) {
    fly.update(STEP);
  }
}

describe('FreeFlyCamera', () => {
  it('stays inert until entered and ignores unknown keys', () => {
    const fly = new FreeFlyCamera();
    fly.setKey('KeyW', true);
    fly.look(100, 100);
    fly.update(STEP);

    expect(fly.active).toBe(false);
    expect(fly.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(fly.yaw).toBe(0);
    expect(fly.pitch).toBe(0);
    expect(fly.setKey('KeyZ', true)).toBe(false);
    expect(fly.setKey('KeyW', false)).toBe(true);
    expect(FLY_KEY_BINDINGS.KeyQ).toBe('down');
  });

  it('captures the current pose and derives yaw/pitch from the view direction', () => {
    const fly = new FreeFlyCamera();
    fly.enter({ x: 2, y: 3, z: 4 }, { x: 5, y: 0, z: 0 });

    expect(fly.active).toBe(true);
    expect(fly.position).toEqual({ x: 2, y: 3, z: 4 });
    expect(fly.yaw).toBeCloseTo(-Math.PI / 2, 5);
    expect(fly.pitch).toBeCloseTo(0, 5);
    expect(fly.fov).toBe(CAMERA.debugFly.fov);

    const forward = fly.getForward({ x: 0, y: 0, z: 0 });
    expect(forward.x).toBeCloseTo(1, 5);
    expect(forward.y).toBeCloseTo(0, 5);
    expect(forward.z).toBeCloseTo(0, 5);
  });

  it('clamps the captured pitch when the source camera looks straight up or down', () => {
    const fly = new FreeFlyCamera();
    fly.enter({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    expect(fly.pitch).toBeCloseTo(CAMERA.debugFly.maxPitchRad, 5);

    fly.enter({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    expect(fly.pitch).toBeCloseTo(-CAMERA.debugFly.maxPitchRad, 5);
  });

  it('W/S fly along the view direction at base speed', () => {
    const fly = new FreeFlyCamera();
    enterDefault(fly);

    fly.setKey('KeyW', true);
    fly.update(STEP);
    expect(fly.position.x).toBeCloseTo(0, 6);
    expect(fly.position.y).toBeCloseTo(0, 6);
    expect(fly.position.z).toBeCloseTo(-MOVE_SPEED * STEP, 6);

    fly.setKey('KeyW', false);
    fly.setKey('KeyS', true);
    advance(fly, 2);
    expect(fly.position.z).toBeCloseTo(MOVE_SPEED * STEP, 6);
  });

  it('W follows the full look vector including pitch', () => {
    const fly = new FreeFlyCamera();
    enterDefault(fly);
    fly.pitch = Math.PI / 4;

    fly.setKey('KeyW', true);
    fly.update(STEP);

    const distance = MOVE_SPEED * STEP;
    expect(fly.position.x).toBeCloseTo(0, 6);
    expect(fly.position.y).toBeCloseTo(Math.SQRT1_2 * distance, 5);
    expect(fly.position.z).toBeCloseTo(-Math.SQRT1_2 * distance, 5);
  });

  it('A/D strafe along the horizontal right vector', () => {
    const fly = new FreeFlyCamera();
    enterDefault(fly);

    fly.setKey('KeyD', true);
    fly.update(STEP);
    expect(fly.position.x).toBeCloseTo(MOVE_SPEED * STEP, 6);
    expect(fly.position.z).toBeCloseTo(0, 6);

    fly.releaseAll();
    fly.setKey('KeyA', true);
    advance(fly, 2);
    expect(fly.position.x).toBeCloseTo(-MOVE_SPEED * STEP, 6);
    expect(fly.position.z).toBeCloseTo(0, 6);

    const right = fly.getRight({ x: 0, y: 0, z: 0 });
    expect(right.x).toBeCloseTo(1, 6);
    expect(right.y).toBe(0);
    expect(right.z).toBeCloseTo(0, 6);
  });

  it('Space/E ascend and C/Q descend along world Y', () => {
    const fly = new FreeFlyCamera();
    enterDefault(fly);
    fly.pitch = 0.5;

    fly.setKey('Space', true);
    fly.update(STEP);
    expect(fly.position.y).toBeCloseTo(MOVE_SPEED * STEP, 6);
    expect(fly.position.x).toBeCloseTo(0, 6);
    expect(fly.position.z).toBeCloseTo(0, 6);

    fly.releaseAll();
    fly.setKey('KeyQ', true);
    advance(fly, 2);
    expect(fly.position.y).toBeCloseTo(-MOVE_SPEED * STEP, 6);

    fly.releaseAll();
    fly.setKey('KeyE', true);
    fly.update(STEP);
    expect(fly.position.y).toBeCloseTo(0, 6);
    fly.setKey('KeyE', false);
    fly.setKey('KeyC', true);
    fly.update(STEP);
    expect(fly.position.y).toBeCloseTo(-MOVE_SPEED * STEP, 6);
  });

  it('normalizes diagonal input so W+D does not fly faster', () => {
    const fly = new FreeFlyCamera();
    enterDefault(fly);
    fly.setKey('KeyW', true);
    fly.setKey('KeyD', true);
    fly.update(STEP);

    const distance = Math.hypot(fly.position.x, fly.position.y, fly.position.z);
    expect(distance).toBeCloseTo(MOVE_SPEED * STEP, 6);
    expect(fly.position.x).toBeCloseTo(fly.position.z * -1, 6);
  });

  it('Shift boosts movement speed without exceeding the frame clamp', () => {
    const fly = new FreeFlyCamera();
    enterDefault(fly);
    fly.setKey('KeyW', true);
    fly.setKey('ShiftLeft', true);
    fly.update(5);

    expect(fly.position.z).toBeCloseTo(-MOVE_SPEED * BOOST * 0.1, 6);
  });

  it('mouse deltas look right/down, wrap yaw, and clamp pitch', () => {
    const fly = new FreeFlyCamera();
    enterDefault(fly);

    fly.look(100, 0);
    expect(fly.yaw).toBeCloseTo(-100 * SENSITIVITY, 6);
    expect(fly.getForward({ x: 0, y: 0, z: 0 }).x).toBeGreaterThan(0);

    fly.look(0, 100);
    expect(fly.pitch).toBeCloseTo(-100 * SENSITIVITY, 6);
    expect(fly.getForward({ x: 0, y: 0, z: 0 }).y).toBeLessThan(0);

    fly.look(0, 1e6);
    expect(fly.pitch).toBeCloseTo(-CAMERA.debugFly.maxPitchRad, 6);
    fly.look(0, -1e6);
    expect(fly.pitch).toBeCloseTo(CAMERA.debugFly.maxPitchRad, 6);

    fly.look(1e6, 0);
    expect(fly.yaw).toBeGreaterThanOrEqual(-Math.PI);
    expect(fly.yaw).toBeLessThanOrEqual(Math.PI);
    expect(Number.isFinite(fly.yaw)).toBe(true);

    fly.look(Number.NaN, 0);
    expect(Number.isFinite(fly.yaw)).toBe(true);
  });

  it('clamps the flight volume to the survey bounds', () => {
    const fly = new FreeFlyCamera();
    const bounds = CAMERA.debugFly.bounds;
    fly.enter({ x: 200, y: 200, z: 0 }, { x: 0, y: 0, z: -1 });
    expect(fly.position.x).toBeCloseTo(bounds.radius, 6);
    expect(fly.position.y).toBe(bounds.maxY);

    fly.enter({ x: 0, y: -200, z: 0 }, { x: 0, y: 0, z: -1 });
    expect(fly.position.y).toBe(bounds.minY);

    fly.enter({ x: bounds.radius - 0.1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    fly.setKey('KeyW', true);
    fly.update(STEP);
    expect(Math.hypot(fly.position.x, fly.position.z)).toBeCloseTo(bounds.radius, 6);
  });

  it('clears stale keys on exit and when re-entering', () => {
    const fly = new FreeFlyCamera();
    enterDefault(fly);
    fly.setKey('KeyW', true);
    fly.update(STEP);
    const movedTo = fly.position.z;

    fly.exit();
    expect(fly.active).toBe(false);
    expect(fly.isKeyDown('KeyW')).toBe(false);
    advance(fly, 5);
    expect(fly.position.z).toBe(movedTo);

    fly.setKey('KeyD', true);
    fly.enter({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
    expect(fly.isKeyDown('KeyD')).toBe(false);
    fly.update(STEP);
    expect(fly.position.x).toBe(0);
  });
});
