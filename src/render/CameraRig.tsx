import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { PerspectiveCamera, Vector3 } from 'three';
import type { Camera } from 'three';
import { useUiStore } from '../app/store';
import type { ImpactDirector } from '../app/timeController';
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import type { MatchSession } from '../game/matchSession';
import type { CameraDirector } from './cameraDirector';
import {
  applySceneryClearance,
  getBallSafetyBlend,
  pullPoseTowardBase,
} from './cameraDirector';
import type { CameraFrameInput } from './cameraDirector';

/**
 * [B-05] Camera Rig. Applies the pure Camera Director's shot pose to the R3F
 * camera each frame, then enforces the ball-safe screen rectangle by blending
 * the pose back toward SIDE_ISO whenever the live ball approaches the safe
 * NDC boundary. Hard cuts (IMPACT_CLOSE) happen only while the monochrome
 * impact frame covers the render; all other transitions are smooth.
 */
export function CameraRig({
  session,
  impact,
  director,
}: {
  session: MatchSession;
  impact: ImpactDirector;
  director: CameraDirector;
}) {
  const camera = useThree((state) => state.camera);
  const reducedMotion = useEffectiveReducedMotion();
  const position = useMemo(() => new Vector3(), []);
  const target = useMemo(() => new Vector3(), []);
  const ballNdc = useMemo(() => new Vector3(), []);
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
    const state = session.engine.state;
    const frameInput = frameInputRef.current;

    frameInput.screen = ui.screen;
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
