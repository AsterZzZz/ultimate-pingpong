import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { BackSide } from 'three';
import type { Group, Mesh } from 'three';
import { useUiStore } from '../app/store';
import type { MatchSession } from '../game/matchSession';
import { TABLE } from '../game/tuning';
import { getSurfaceTextures } from './textures';
import { getToonRamp, INK } from './toon';

const TRAIL_COUNT = 5;

/** [B-02] White toon ping-pong ball, ink outline, speed trail, and table shadow. */
export function Ball({ session }: { session: MatchSession }) {
  const sessionRef = useRef(session);
  const ballRef = useRef<Group>(null);
  const shadowRef = useRef<Mesh>(null);
  const trailRefs = useRef<Array<Mesh | null>>([]);
  const ramp = getToonRamp();
  // TASK-018: high-floor sheen map keeps the ball bright and readable.
  const quality = useUiStore((state) => state.quality);
  const textures = getSurfaceTextures(quality);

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
    // Smash/heavy balls use the fiery comet trail (`CometTrail`, TASK-020C).
    const trailVisible = ball.live && speed > 0.9 && !ball.isSmash;

    for (let index = 0; index < TRAIL_COUNT; index += 1) {
      const trailMesh = trailRefs.current[index];
      if (!trailMesh) {
        continue;
      }
      trailMesh.visible = trailVisible;
      if (trailVisible) {
        const lag = (index + 1) * 0.024;
        trailMesh.position.set(
          ball.pos.x - ball.vel.x * lag,
          Math.max(ball.pos.y - ball.vel.y * lag, TABLE.ballRadius),
          ball.pos.z - ball.vel.z * lag,
        );
        trailMesh.scale.setScalar(Math.max(0.78 - index * 0.13, 0.22));
      }
    }
  });

  return (
    <>
      <mesh ref={shadowRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <circleGeometry args={[0.13, 24]} />
        <meshBasicMaterial color="#0c2a19" transparent opacity={0.34} depthWrite={false} />
      </mesh>

      {Array.from({ length: TRAIL_COUNT }, (_, index) => (
        <mesh
          key={index}
          ref={(element) => {
            trailRefs.current[index] = element;
          }}
          visible={false}
        >
          <sphereGeometry args={[0.06, 12, 12]} />
          <meshBasicMaterial
            color="#fff4c8"
            transparent
            opacity={0.24 - index * 0.038}
            depthWrite={false}
          />
        </mesh>
      ))}

      <group ref={ballRef}>
        <mesh scale={1.12}>
          <sphereGeometry args={[0.074, 20, 20]} />
          <meshBasicMaterial color={INK} side={BackSide} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.074, 24, 24]} />
          <meshToonMaterial color="#ffffff" gradientMap={ramp} map={textures.sheenBall} />
        </mesh>
      </group>
    </>
  );
}
