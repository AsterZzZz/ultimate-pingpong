import { describe, expect, it } from 'vitest';
import { CAMERA, TABLE } from '../game/tuning';
import {
  applySceneryClearance,
  CAMERA_CLEARANCE,
  CameraDirector,
  getBallSafetyBlend,
  pullPoseTowardBase,
} from './cameraDirector';
import type { CameraFrameInput, CameraPose } from './cameraDirector';

const CONTACT = { x: 0.2, y: 0.9, z: 1.95 };

function frame(overrides: Partial<CameraFrameInput> = {}): CameraFrameInput {
  return {
    screen: 'match',
    phase: 'rally',
    paused: false,
    reducedMotion: false,
    impactActive: false,
    impactTier: 'NORMAL',
    impactShank: false,
    impactSequence: 0,
    contact: CONTACT,
    ...overrides,
  };
}

function run(
  director: CameraDirector,
  input: CameraFrameInput,
  durationSeconds: number,
  stepSeconds = 1 / 60,
): void {
  const steps = Math.max(1, Math.round(durationSeconds / stepSeconds));
  for (let index = 0; index < steps; index += 1) {
    director.update(stepSeconds, input);
  }
}

function expectNearPose(pose: CameraPose, expected: CameraPose, tolerance = 1e-4): void {
  expect(pose.position.x).toBeCloseTo(expected.position.x, tolerance <= 1e-4 ? 3 : 2);
  expect(pose.position.y).toBeCloseTo(expected.position.y, tolerance <= 1e-4 ? 3 : 2);
  expect(pose.position.z).toBeCloseTo(expected.position.z, tolerance <= 1e-4 ? 3 : 2);
  expect(pose.target.x).toBeCloseTo(expected.target.x, 3);
  expect(pose.target.y).toBeCloseTo(expected.target.y, 3);
  expect(pose.target.z).toBeCloseTo(expected.target.z, 3);
  expect(pose.fov).toBeCloseTo(expected.fov, 2);
}

function sidePose(): CameraPose {
  return {
    position: { ...CAMERA.sideIso.position },
    target: { ...CAMERA.sideIso.target },
    fov: CAMERA.sideIso.fov,
  };
}

describe('CameraDirector', () => {
  it('starts on the SIDE_ISO default pose during rally', () => {
    const director = new CameraDirector();
    director.update(1 / 60, frame());
    expect(director.shot).toBe('SIDE_ISO');
    expectNearPose(director.pose, sidePose());
  });

  it('snaps to IMPACT_CLOSE for SMASH under the freeze, then returns smoothly', () => {
    const director = new CameraDirector();
    const active = frame({
      impactActive: true,
      impactTier: 'SMASH',
      impactSequence: 1,
    });

    director.update(1 / 60, active);
    expect(director.shot).toBe('IMPACT_CLOSE');
    expect(director.pose.position.x).toBeCloseTo(
      CONTACT.x + CAMERA.impactClose.offset.x,
      2,
    );
    expect(director.pose.position.y).toBeCloseTo(
      CONTACT.y + CAMERA.impactClose.offset.y,
      1,
    );
    expect(director.pose.position.z).toBeCloseTo(
      CONTACT.z + CAMERA.impactClose.offset.z,
      1,
    );
    expect(director.pose.target.x).toBeCloseTo(CONTACT.x, 5);
    expect(director.pose.fov).toBe(CAMERA.impactClose.fov);

    run(director, active, 0.1);
    expect(director.shot).toBe('IMPACT_CLOSE');

    director.update(1 / 60, frame({ impactSequence: 1 }));
    expect(director.shot).toBe('SIDE_ISO');
    // Still returning (smooth blend, not a hard cut).
    expect(director.pose.position.x).toBeGreaterThan(CAMERA.sideIso.position.x);
    expect(director.pose.position.x).toBeLessThan(
      CONTACT.x + CAMERA.impactClose.offset.x,
    );

    run(director, frame({ impactSequence: 1 }), 1.5);
    expectNearPose(director.pose, sidePose());
  });

  it('uses the closer PERFECT_COUNTER lens for a counter cutaway', () => {
    const director = new CameraDirector();
    director.update(
      1 / 60,
      frame({
        impactActive: true,
        impactTier: 'PERFECT_COUNTER',
        impactSequence: 1,
      }),
    );

    expect(director.shot).toBe('IMPACT_CLOSE');
    expect(director.pose.fov).toBe(CAMERA.impactClose.counterFov);
    expect(director.pose.position.x).toBeCloseTo(
      CONTACT.x + CAMERA.impactClose.counterOffset.x,
      5,
    );
  });

  it('punches in smoothly for PERFECT_RETURN without a hard cut', () => {
    const director = new CameraDirector();
    const active = frame({
      impactActive: true,
      impactTier: 'PERFECT_RETURN',
      impactSequence: 1,
    });

    director.update(1 / 60, active);
    expect(director.shot).toBe('PERFECT_PUNCH');
    expect(director.pose.fov).toBeLessThan(CAMERA.sideIso.fov);
    expect(director.pose.fov).toBeGreaterThan(CAMERA.perfectPunch.fov);
    expect(director.pose.position.x).toBeGreaterThan(CAMERA.sideIso.position.x);
    expect(director.pose.position.x).toBeLessThan(0);

    run(director, active, 0.3);
    expect(director.pose.fov).toBeCloseTo(CAMERA.perfectPunch.fov, 1);

    run(director, frame({ impactSequence: 1 }), 1);
    expect(director.shot).toBe('SIDE_ISO');
    expectNearPose(director.pose, sidePose());
  });

  it('performs an uncut behind-view punch-in for RIVAL_SMASH', () => {
    const director = new CameraDirector();
    const active = frame({
      impactActive: true,
      impactTier: 'RIVAL_SMASH',
      impactSequence: 1,
    });

    director.update(1 / 60, active);
    expect(director.shot).toBe('RIVAL_PUNCH');
    expect(director.pose.position.x).not.toBeCloseTo(CAMERA.rivalPunch.position.x, 2);
    expect(director.pose.position.x).toBeGreaterThan(CAMERA.sideIso.position.x);

    run(director, active, 0.25);
    expect(director.pose.position.x).toBeCloseTo(CAMERA.rivalPunch.position.x, 1);
    expect(director.pose.position.z).toBeCloseTo(CAMERA.rivalPunch.position.z, 1);
    expect(director.pose.fov).toBeCloseTo(CAMERA.rivalPunch.fov, 1);
  });

  it('keeps SIDE_ISO for NORMAL hits with a small decaying shake kick', () => {
    const director = new CameraDirector();
    const active = frame({
      impactActive: true,
      impactTier: 'NORMAL',
      impactSequence: 1,
    });

    run(director, active, 0.08);
    expect(director.shot).toBe('SIDE_ISO');
    const base = sidePose();
    const deviation = Math.hypot(
      director.pose.position.x - base.position.x,
      director.pose.position.y - base.position.y,
      director.pose.position.z - base.position.z,
    );
    expect(deviation).toBeGreaterThan(0);
    expect(deviation).toBeLessThanOrEqual(CAMERA.shake.maxAmplitude);

    run(director, active, 0.4);
    expectNearPose(director.pose, sidePose());
  });

  it('disables shake and cutaways under Reduced Motion', () => {
    const director = new CameraDirector();
    const active = frame({
      reducedMotion: true,
      impactActive: true,
      impactTier: 'PERFECT_COUNTER',
      impactSequence: 1,
    });

    run(director, active, 0.2);
    expect(director.shot).toBe('SIDE_ISO');
    expectNearPose(director.pose, sidePose());

    const menu = frame({ screen: 'menu', reducedMotion: true });
    run(director, menu, 1);
    expect(director.shot).toBe('SIDE_ISO');
    expectNearPose(director.pose, sidePose());
  });

  it('orbits slowly after a point and continues behind the result screen', () => {
    const director = new CameraDirector();
    const orbitInput = frame({ phase: 'point' });
    run(director, orbitInput, 0.3);

    expect(director.shot).toBe('POINT_ORBIT');
    expect(director.orbit).toBeGreaterThan(0.05);
    const orbitPosition = { ...director.pose.position };
    expect(
      Math.hypot(
        orbitPosition.x - CAMERA.sideIso.position.x,
        orbitPosition.z - CAMERA.sideIso.position.z,
      ),
    ).toBeGreaterThan(0.3);

    const resultInput = frame({ phase: 'matchEnd' });
    const orbitBeforeResult = director.orbit;
    run(director, resultInput, 0.6);
    expect(director.shot).toBe('POINT_ORBIT');
    expect(director.orbit).toBeGreaterThan(orbitBeforeResult);
    expect(director.pose.position.z).not.toBeCloseTo(orbitPosition.z, 2);

    run(director, frame({ phase: 'rally' }), 1.2);
    expect(director.shot).toBe('SIDE_ISO');
    expectNearPose(director.pose, sidePose());
  });

  it('drifts around the table behind the menu and returns for a match', () => {
    const director = new CameraDirector();
    const menuInput = frame({ screen: 'menu' });
    run(director, menuInput, 1.5);

    expect(director.shot).toBe('MENU_SHOWCASE');
    const early = { ...director.pose.position };
    expect(early.y).toBeCloseTo(CAMERA.menuShowcase.height, 2);
    expect(
      Math.hypot(early.x - CAMERA.menuShowcase.target.x, early.z - CAMERA.menuShowcase.target.z),
    ).toBeCloseTo(CAMERA.menuShowcase.radius, 1);

    run(director, menuInput, 2);
    expect(
      Math.hypot(director.pose.position.x - early.x, director.pose.position.z - early.z),
    ).toBeGreaterThan(0.2);

    run(director, frame({ screen: 'match' }), 1.5);
    expect(director.shot).toBe('SIDE_ISO');
    expectNearPose(director.pose, sidePose());
  });

  it('holds the camera pose while paused', () => {
    const director = new CameraDirector();
    run(director, frame({ phase: 'point' }), 0.3);
    const before = { ...director.pose.position };

    run(director, frame({ phase: 'point', paused: true }), 0.5);
    expect(director.pose.position).toEqual(before);

    run(director, frame({ phase: 'point' }), 0.1);
    expect(director.pose.position).not.toEqual(before);
  });

  it('resets to the default side-isometric pose', () => {
    const director = new CameraDirector();
    run(
      director,
      frame({ impactActive: true, impactTier: 'SMASH', impactSequence: 1 }),
      0.2,
    );
    director.reset();
    expect(director.shot).toBe('SIDE_ISO');
    expect(director.orbit).toBe(0);
    expectNearPose(director.pose, sidePose());
  });
});

describe('camera safe rectangle', () => {
  it('does not blend at screen center and fully blends at the safe boundary', () => {
    expect(getBallSafetyBlend(0, 0)).toBe(0);
    expect(getBallSafetyBlend(CAMERA.safety.comfortX, 0)).toBe(0);
    expect(getBallSafetyBlend(CAMERA.safety.safeX, 0)).toBe(1);
    expect(getBallSafetyBlend(0.95, 0)).toBe(1);
    expect(getBallSafetyBlend(0.69, 0)).toBeCloseTo(0.5, 2);
    expect(getBallSafetyBlend(0, CAMERA.safety.safeMaxY)).toBe(1);
    expect(getBallSafetyBlend(0, CAMERA.safety.safeMinY)).toBe(1);
    expect(getBallSafetyBlend(0, CAMERA.safety.safeMinY - 0.1)).toBe(1);
  });

  it('pulls a displaced pose toward SIDE_ISO proportionally to the blend', () => {
    const pose: CameraPose = {
      position: { x: 1, y: 1, z: 1 },
      target: { x: 0, y: 1, z: 0 },
      fov: 30,
    };
    pullPoseTowardBase(pose, 1);
    expectNearPose(pose, sidePose(), 0);

    const partial: CameraPose = {
      position: { x: 1, y: 1, z: 1 },
      target: { x: 0, y: 1, z: 0 },
      fov: 30,
    };
    pullPoseTowardBase(partial, 0.5);
    expect(partial.position.x).toBeCloseTo((1 + CAMERA.sideIso.position.x) / 2, 5);
    expect(partial.position.y).toBeCloseTo((1 + CAMERA.sideIso.position.y) / 2, 5);
    expect(partial.fov).toBeCloseTo((30 + CAMERA.sideIso.fov) / 2, 5);
  });

  it('keeps the camera clear of the floor and table/net volume (TASK-013)', () => {
    const low = { x: -5, y: -1, z: 0 };
    expect(applySceneryClearance(low)).toBe(true);
    expect(low.y).toBe(CAMERA_CLEARANCE.minHeight);
    expect(applySceneryClearance(low)).toBe(false);

    const inside = { x: 0, y: 0.2, z: 0 };
    expect(applySceneryClearance(inside)).toBe(true);
    expect(inside.y).toBe(CAMERA_CLEARANCE.tableTopClearance);
    expect(inside.y).toBeGreaterThan(TABLE.topY + TABLE.netHeight);
    expect(CAMERA_CLEARANCE.tableTopClearance).toBeGreaterThan(
      CAMERA_CLEARANCE.minHeight,
    );

    const outsideTable = { x: TABLE.halfWidth + 1, y: 0.9, z: 0 };
    expect(applySceneryClearance(outsideTable)).toBe(false);
    expect(outsideTable.y).toBe(0.9);
  });
});
