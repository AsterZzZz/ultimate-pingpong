import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, Mesh } from 'three';
import type { MatchSession } from '../game/matchSession';
import { RULES, TABLE } from '../game/tuning';
import type { RacketState } from '../game/types';

const tableWidth = TABLE.halfWidth * 2;
const tableLength = TABLE.halfLength * 2;

function swingTilt(racket: RacketState, elapsed: number, phaseOffset: number): number {
  const hover = Math.sin(elapsed * 2.2 + phaseOffset) * 0.035;
  switch (racket.swing) {
    case 'windup':
      return -0.38 + hover;
    case 'strike':
      return 0.34 + hover;
    case 'followThrough':
      return 0.62 + hover * 0.5;
    default:
      return hover;
  }
}

/**
 * Live placeholder match scene for the TASK-004 debug loop.
 * Reads session state directly in useFrame (no per-frame React state).
 * Toon-shaded hero assets replace these placeholders in TASK-005.
 */
export function MatchScene({ session }: { session: MatchSession }) {
  const ballRef = useRef<Group>(null);
  const ballShadowRef = useRef<Mesh>(null);
  const playerRacketRef = useRef<Group>(null);
  const rivalRacketRef = useRef<Group>(null);
  const aimRef = useRef<Group>(null);
  const sessionRef = useRef(session);

  useFrame(({ clock }) => {
    const activeSession = sessionRef.current;
    const elapsed = clock.getElapsedTime();
    const state = activeSession.engine.state;
    const ball = state.ball;

    if (ballRef.current) {
      ballRef.current.position.set(
        ball.pos.x,
        Math.max(ball.pos.y, TABLE.ballRadius),
        ball.pos.z,
      );
      ballRef.current.rotation.y = elapsed * 1.4;
    }

    if (ballShadowRef.current) {
      const overTable =
        Math.abs(ball.pos.x) <= TABLE.halfWidth &&
        Math.abs(ball.pos.z) <= TABLE.halfLength;
      const visible = ball.live && overTable;
      ballShadowRef.current.visible = visible;
      if (visible) {
        const height = Math.max(ball.pos.y - TABLE.ballRadius, 0);
        const scale = 0.55 + height * 0.55;
        ballShadowRef.current.position.set(ball.pos.x, TABLE.topY + 0.011, ball.pos.z);
        ballShadowRef.current.scale.set(scale, scale, scale);
      }
    }

    const updateRacketVisual = (
      group: Group | null,
      racket: RacketState,
      phaseOffset: number,
    ) => {
      if (!group) {
        return;
      }
      group.position.set(racket.pos.x, racket.pos.y, racket.pos.z);
      group.rotation.x = swingTilt(racket, elapsed, phaseOffset);
      group.rotation.z = Math.sin(elapsed * 1.8 + phaseOffset) * 0.04;
      const charge = Math.min(
        Math.max(racket.smashChargeMs / RULES.smashMaxChargeMs, 0),
        1,
      );
      const smashPose = racket.swing === 'followThrough' ? 0.06 : 0;
      group.scale.setScalar(1 + charge * 0.14 + smashPose);
    };

    updateRacketVisual(playerRacketRef.current, activeSession.player.racket, 0);
    updateRacketVisual(rivalRacketRef.current, activeSession.rival.racket, Math.PI);

    if (aimRef.current) {
      aimRef.current.position.set(
        activeSession.player.aim.x,
        TABLE.topY + 0.014,
        activeSession.player.aim.z,
      );
    }
  });

  return (
    <>
      <color attach="background" args={['#0e1230']} />
      <fog attach="fog" args={['#0e1230', 8, 17]} />
      <ambientLight intensity={0.9} />
      <directionalLight position={[3, 6, 4]} intensity={2.3} color="#fff4dd" />
      <pointLight position={[-4, 2, -3]} intensity={24} color="#ff5a3c" distance={13} />
      <pointLight position={[4, 2, 3]} intensity={18} color="#2ee6d6" distance={13} />

      {/* [B-01] Arena, table, and net placeholder */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, TABLE.floorY, 0]}>
        <circleGeometry args={[12, 48]} />
        <meshToonMaterial color="#111735" />
      </mesh>
      <mesh position={[0, -TABLE.thickness / 2, 0]}>
        <boxGeometry args={[tableWidth, TABLE.thickness, tableLength]} />
        <meshToonMaterial color="#f4f0e6" />
      </mesh>
      {[-1, 1].map((sideSign) => (
        <group key={sideSign}>
          {[-1, 1].map((xSign) => (
            <mesh key={xSign} position={[xSign * 0.68, -0.4, sideSign * 1.15]}>
              <boxGeometry args={[0.08, 0.7, 0.08]} />
              <meshToonMaterial color="#262d60" />
            </mesh>
          ))}
        </group>
      ))}
      <mesh position={[0, TABLE.netHeight / 2, 0]}>
        <boxGeometry args={[tableWidth + 0.2, TABLE.netHeight, 0.03]} />
        <meshBasicMaterial color="#080a14" />
      </mesh>
      {[-1, 1].map((xSign) => (
        <mesh
          key={xSign}
          position={[xSign * (TABLE.halfWidth + 0.11), TABLE.netHeight / 2, 0]}
        >
          <boxGeometry args={[0.035, TABLE.netHeight + 0.05, 0.06]} />
          <meshBasicMaterial color="#080a14" />
        </mesh>
      ))}

      {/* [B-02] Live ball placeholder + table shadow */}
      <mesh ref={ballShadowRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <circleGeometry args={[0.11, 24]} />
        <meshBasicMaterial color="#04060f" transparent opacity={0.34} depthWrite={false} />
      </mesh>
      <group ref={ballRef}>
        <mesh>
          <sphereGeometry args={[0.072, 24, 24]} />
          <meshStandardMaterial
            color="#ffd447"
            emissive="#ffb300"
            emissiveIntensity={0.35}
            roughness={0.35}
          />
        </mesh>
      </group>

      {/* [B-03] Player racket placeholder */}
      <group ref={playerRacketRef}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.35, 0.35, 0.06, 32]} />
          <meshToonMaterial color="#2ee6d6" />
        </mesh>
        <mesh position={[0, -0.4, 0]}>
          <boxGeometry args={[0.075, 0.46, 0.075]} />
          <meshToonMaterial color="#080a14" />
        </mesh>
      </group>

      {/* [B-04] Rival racket placeholder */}
      <group ref={rivalRacketRef}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.38, 0.38, 0.06, 6]} />
          <meshToonMaterial color="#ff5a3c" />
        </mesh>
        <mesh position={[0, -0.41, 0]}>
          <boxGeometry args={[0.075, 0.46, 0.075]} />
          <meshToonMaterial color="#080a14" />
        </mesh>
      </group>

      {/* [B-08] Aim reticle on rival half */}
      <group ref={aimRef} position={[0, TABLE.topY + 0.014, -0.8]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.14, 0.018, 10, 32]} />
          <meshBasicMaterial color="#2ee6d6" />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.035, 16]} />
          <meshBasicMaterial color="#f5f1e6" />
        </mesh>
      </group>
    </>
  );
}
