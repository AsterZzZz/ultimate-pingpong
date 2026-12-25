import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { BackSide, Object3D } from 'three';
import type { Group, InstancedMesh, Mesh } from 'three';
import { useUiStore } from '../app/store';
import type { MatchViewSession } from '../game/matchView';
import { TABLE } from '../game/tuning';
import { getSurfaceTextures } from './textures';
import { getToonRamp, INK } from './toon';

const TRAIL_COUNT = 5;

/** [B-02] White toon ping-pong ball, ink outline, instanced speed trail, table shadow. */
export function Ball({ session }: { session: MatchViewSession }) {
  const sessionRef = useRef(session);
  const ballRef = useRef<Group>(null);
  const shadowRef = useRef<Mesh>(null);
  const trailRef = useRef<InstancedMesh>(null);
  const trailDummyRef = useRef(new Object3D());
  const ramp = getToonRamp();
  // TASK-018: high-floor sheen map keeps the ball bright and readable.
  const quality = useUiStore((state) => state.quality);
  const textures = useMemo(() => getSurfaceTextures(quality), [quality]);

  useFrame(({ clock }) => {
    const activeSession = sessionRef.current;
    const ball = activeSession.engine.state.ball;
    const elapsed = clock.getElapsedTime();

    if (ballRef.current) {
      ballRef.current.position.set(
        ball.pos.x,
        Math.max(ball.pos.y, TABLE.ballRadius),
        ball.pos.z,
      );
      ballRef.current.rotation.y = elapsed * 1.6;
    }

    if (shadowRef.current) {
      const overTable =
        Math.abs(ball.pos.x) <= TABLE.halfWidth &&
        Math.abs(ball.pos.z) <= TABLE.halfLength;
      const visible = ball.live && overTable;
      shadowRef.current.visible = visible;
      if (visible) {
        const height = Math.max(ball.pos.y - TABLE.ballRadius, 0);
        const scale = 0.65 + height * 0.6;
        shadowRef.current.position.set(ball.pos.x, TABLE.topY + 0.011, ball.pos.z);
        shadowRef.current.scale.setScalar(scale);
      }
    }

    const speed = Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z);
    // Smash/heavy balls use the flowing comet trail (`CometTrail`, TASK-020C).
    const trailVisible = ball.live && speed > 0.9 && !ball.isSmash;
    const trail = trailRef.current;
    if (trail) {
      // TASK-013: one instanced mesh renders all five trail puffs.
      trail.visible = trailVisible;
      if (trailVisible) {
        const dummy = trailDummyRef.current;
        for (let index = 0; index < TRAIL_COUNT; index += 1) {
          const lag = (index + 1) * 0.024;
          dummy.position.set(
            ball.pos.x - ball.vel.x * lag,
            Math.max(ball.pos.y - ball.vel.y * lag, TABLE.ballRadius),
            ball.pos.z - ball.vel.z * lag,
          );
          dummy.scale.setScalar(Math.max(0.78 - index * 0.13, 0.22));
          dummy.updateMatrix();
          trail.setMatrixAt(index, dummy.matrix);
        }
        trail.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <>
      <mesh ref={shadowRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <circleGeometry args={[0.13, 24]} />
        <meshBasicMaterial color="#0c2a19" transparent opacity={0.34} depthWrite={false} />
      </mesh>

      <instancedMesh
        ref={trailRef}
        args={[undefined, undefined, TRAIL_COUNT]}
        visible={false}
        frustumCulled={false}
      >
        <sphereGeometry args={[0.06, 12, 12]} />
        <meshBasicMaterial
          color="#fff4c8"
          transparent
          opacity={0.22}
          depthWrite={false}
        />
      </instancedMesh>

      <group ref={ballRef}>
        <mesh scale={1.14}>
          <sphereGeometry args={[0.074, 20, 20]} />
          <meshBasicMaterial color={INK} side={BackSide} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.074, 24, 24]} />
          {/* TASK-021: warm paper-white keeps the ball popping on stone/night. */}
          <meshToonMaterial color="#fffdf2" gradientMap={ramp} map={textures.sheenBall} />
        </mesh>
      </group>
    </>
  );
}
