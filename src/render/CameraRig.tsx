import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Euler, PerspectiveCamera, Vector3 } from 'three';
import type { Camera } from 'three';
import { useUiStore } from '../app/store';
import type { ImpactDirector } from '../app/timeController';
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import type { MatchViewSession } from '../game/matchView';
import type { CameraDirector } from './cameraDirector';
import {
  applySceneryClearance,
  getBallSafetyBlend,
  pullPoseTowardBase,
} from './cameraDirector';
import type { CameraFrameInput } from './cameraDirector';
import type { FreeFlyCamera } from './freeFlyCamera';

/**
 * [B-05] Camera Rig. Applies the pure Camera Director's shot pose to the R3F
 * camera each frame, then enforces the ball-safe screen rectangle by blending
 * the pose back toward SIDE_ISO whenever the live ball approaches the safe
 * NDC boundary. Hard cuts (IMPACT_CLOSE) happen only while the monochrome
 * impact frame covers the render; all other transitions are smooth.
 *
 * TASK-023: while debug free-fly is active the rig bypasses shot selection,
 * ball-safety, and scenery clearance, and applies the FreeFlyCamera pose
 * (yaw/pitch first person) instead. The director resumes untouched on exit.
 */
export function CameraRig({
  session,
  impact,
  director,
  fly,
}: {
  session: MatchViewSession;
  impact: ImpactDirector;
  director: CameraDirector;
  fly: FreeFlyCamera;
}) {
  const camera = useThree((state) => state.camera);
  const reducedMotion = useEffectiveReducedMotion();
  const position = useMemo(() => new Vector3(), []);
  const target = useMemo(() => new Vector3(), []);
  const ballNdc = useMemo(() => new Vector3(), []);
  const viewDirection = useMemo(() => new Vector3(), []);
  const flyEuler = useMemo(() => new Euler(0, 0, 0, 'YXZ'), []);
  // TASK-013: reusable frame input (no per-frame object allocation).
  const frameInputRef = useRef<CameraFrameInput>({
    screen: 'menu',
    phase: 'ready',
    paused: false,
    reducedMotion: false,
    impactActive: false,
    impactTier: 'NORMAL',
    impactShank: false,
    impactSequence: 0,
    contact: impact.contact,
  });

  useFrame((_, delta) => {
    const ui = useUiStore.getState();

    if (ui.debugFly) {
      if (!fly.active) {
        camera.getWorldDirection(viewDirection);
        fly.enter(camera.position, viewDirection);
      }
      fly.update(delta);
      applyFlyPose(camera, fly, flyEuler);
      return;
    }
    if (fly.active) {
      fly.exit();
    }

    const state = session.engine.state;
    const frameInput = frameInputRef.current;

    frameInput.screen = ui.screen === 'match' ? 'match' : 'menu';
    frameInput.phase = state.phase;
    frameInput.paused = ui.paused;
    frameInput.reducedMotion = reducedMotion;
    frameInput.impactActive = impact.active;
    frameInput.impactTier = impact.tier;
    frameInput.impactShank = impact.shank;
    frameInput.impactSequence = impact.sequence;
    frameInput.contact = impact.contact;
    director.update(delta, frameInput);

    applyPose(camera, director.pose, position, target);

    if (
      ui.screen === 'match' &&
      state.phase === 'rally' &&
      state.ball.live
    ) {
      const ball = state.ball.pos;
      ballNdc.set(ball.x, ball.y, ball.z).project(camera);
      const blend = getBallSafetyBlend(ballNdc.x, ballNdc.y);
      if (blend > 0.0005) {
        pullPoseTowardBase(director.pose, blend);
        applyPose(camera, director.pose, position, target);
      }
    }
  });

  return null;
}

function applyFlyPose(camera: Camera, fly: FreeFlyCamera, euler: Euler): void {
  camera.position.set(fly.position.x, fly.position.y, fly.position.z);
  euler.set(fly.pitch, fly.yaw, 0, 'YXZ');
  camera.quaternion.setFromEuler(euler);

  const perspective = camera as PerspectiveCamera;
  if (perspective.isPerspectiveCamera && perspective.fov !== fly.fov) {
    perspective.fov = fly.fov;
    perspective.updateProjectionMatrix();
  }
}

function applyPose(
  camera: Camera,
  pose: CameraDirector['pose'],
  position: Vector3,
  target: Vector3,
): void {
  position.set(pose.position.x, pose.position.y, pose.position.z);
  applySceneryClearance(position);
  target.set(pose.target.x, pose.target.y, pose.target.z);
  camera.position.copy(position);
  camera.lookAt(target);

  const perspective = camera as PerspectiveCamera;
  if (perspective.isPerspectiveCamera) {
    if (perspective.fov !== pose.fov) {
      perspective.fov = pose.fov;
      perspective.updateProjectionMatrix();
    }
  }
}
