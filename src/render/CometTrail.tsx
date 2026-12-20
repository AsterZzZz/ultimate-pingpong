import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Matrix4, PlaneGeometry, Vector3 } from 'three';
import type { Mesh, ShaderMaterial } from 'three';
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import type { MatchSession } from '../game/matchSession';
import {
  COMET_TRAIL,
  createCometHeadMaterial,
  createCometTrailGeometry,
  createCometTrailMaterial,
  getCometTrailProfile,
} from './cometTrailStyle';

/**
 * [B-02] Fiery comet trail rendered for Smash / heavy-strike balls
 * (`TASK-020C`). The plume is billboarded around the velocity axis so it
 * always trails directly behind the ball; the head glow billboards to the
 * camera. Zero per-frame allocations; hidden for normal returns, and the
 * flame animation freezes under Reduced Motion.
 */
export function CometTrail({ session }: { session: MatchSession }) {
  const sessionRef = useRef(session);
  const trailRef = useRef<Mesh>(null);
  const headRef = useRef<Mesh>(null);
  const camera = useThree((state) => state.camera);
  const reducedMotion = useEffectiveReducedMotion();

  const assets = useMemo(() => {
    const trailGeometry = createCometTrailGeometry();
    const headGeometry = new PlaneGeometry(1, 1);
    const trail = createCometTrailMaterial();
    const head = createCometHeadMaterial();
    return { trailGeometry, headGeometry, trail, head };
  }, []);

  useEffect(
    () => () => {
      assets.trailGeometry.dispose();
      assets.headGeometry.dispose();
      assets.trail.dispose();
      assets.head.dispose();
    },
    [assets],
  );

  const scratch = useRef({
    back: new Vector3(),
    view: new Vector3(),
    right: new Vector3(),
    normal: new Vector3(),
    ballPos: new Vector3(),
    basis: new Matrix4(),
  });

  useFrame(({ clock }) => {
    const trail = trailRef.current;
    const head = headRef.current;
    if (!trail || !head) {
      return;
    }

    const ball = sessionRef.current.engine.state.ball;
    const visible = ball.live && ball.isSmash;
    if (!visible) {
      trail.visible = false;
      head.visible = false;
      return;
    }

    const speed = Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z);
    const profile = getCometTrailProfile(speed, ball.power);
    if (!profile.visible) {
      trail.visible = false;
      head.visible = false;
      return;
    }

    const { back, view, right, normal, ballPos, basis } = scratch.current;
    back.set(-ball.vel.x, -ball.vel.y, -ball.vel.z).normalize();
    ballPos.set(ball.pos.x, ball.pos.y, ball.pos.z);
    view.copy(camera.position).sub(ballPos);
    if (view.lengthSq() < 1e-6) {
      view.set(0, 0, 1);
    } else {
      view.normalize();
    }

    right.crossVectors(back, view);
    if (right.lengthSq() < 1e-4) {
      right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      right.addScaledVector(back, -right.dot(back));
      if (right.lengthSq() < 1e-4) {
        right.set(0, 0, 1);
      }
    }
    right.normalize();
    normal.crossVectors(right, back).normalize();
    basis.makeBasis(right, back, normal);

    const elapsed = reducedMotion ? 0 : clock.getElapsedTime();

    trail.visible = true;
    trail.position.copy(ballPos);
    trail.quaternion.setFromRotationMatrix(basis);
    trail.scale.set(COMET_TRAIL.width, profile.length, 1);
    const trailMaterial = trail.material as ShaderMaterial;
    trailMaterial.uniforms.uTime.value = elapsed;
    trailMaterial.uniforms.uOpacity.value = profile.intensity;
    trailMaterial.uniforms.uHeat.value = profile.heat;

    head.visible = true;
    head.position.copy(ballPos);
    head.quaternion.copy(camera.quaternion);
    const speedFactor = Math.min(Math.max(speed / COMET_TRAIL.fullSpeed, 0), 1);
    const flicker = reducedMotion ? 1 : 0.94 + 0.08 * Math.sin(elapsed * 13);
    const headScale =
      COMET_TRAIL.headSize * (0.85 + 0.25 * speedFactor) * flicker;
    head.scale.setScalar(headScale);
    const headMaterial = head.material as ShaderMaterial;
    headMaterial.uniforms.uTime.value = elapsed;
    headMaterial.uniforms.uOpacity.value = profile.intensity;
    headMaterial.uniforms.uHeat.value = profile.heat;
  });

  return (
    <group>
      <mesh
        ref={trailRef}
        geometry={assets.trailGeometry}
        material={assets.trail}
        visible={false}
        frustumCulled={false}
        renderOrder={18}
      />
      <mesh
        ref={headRef}
        geometry={assets.headGeometry}
        material={assets.head}
        visible={false}
        frustumCulled={false}
        renderOrder={19}
      />
    </group>
  );
}
