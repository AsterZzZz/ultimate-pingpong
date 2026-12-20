import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group } from 'three';

/**
 * Placeholder scene for TASK-001.
 * The real toon-shaded arena, rackets, and ball replace this in TASK-005.
 */
export function PlaceholderScene() {
  const ballRef = useRef<Group>(null);
  const playerRacketRef = useRef<Group>(null);
  const rivalRacketRef = useRef<Group>(null);

  useFrame(({ clock }) => {
    const elapsed = clock.getElapsedTime();

    if (ballRef.current) {
      ballRef.current.position.y = 0.72 + Math.sin(elapsed * 2.2) * 0.16;
      ballRef.current.rotation.y = elapsed * 0.8;
    }

    if (playerRacketRef.current) {
      playerRacketRef.current.position.x = Math.sin(elapsed * 0.9) * 0.35;
    }

    if (rivalRacketRef.current) {
      rivalRacketRef.current.position.x = Math.sin(elapsed * 0.9 + Math.PI) * 0.35;
    }
  });

  return (
    <>
      <color attach="background" args={['#0e1230']} />
      <fog attach="fog" args={['#0e1230', 7, 14]} />
      <ambientLight intensity={0.85} />
      <directionalLight position={[3, 6, 4]} intensity={2.4} color="#fff4dd" />
      <pointLight position={[-4, 2, -3]} intensity={22} color="#ff5a3c" distance={12} />
      <pointLight position={[4, 2, 3]} intensity={18} color="#2ee6d6" distance={12} />

      {/* [B-01] Arena and table placeholder */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.14, 0]}>
        <circleGeometry args={[10, 48]} />
        <meshToonMaterial color="#141a3d" />
      </mesh>
      <mesh position={[0, -0.06, 0]}>
        <boxGeometry args={[2.1, 0.12, 3.8]} />
        <meshToonMaterial color="#f4f0e6" />
      </mesh>
      <mesh position={[0, 0.11, 0]}>
        <boxGeometry args={[2.16, 0.12, 0.035]} />
        <meshBasicMaterial color="#080a14" />
      </mesh>

      {/* [B-02] Ball placeholder */}
      <group ref={ballRef} position={[0, 0.72, 0.5]}>
        <mesh>
          <sphereGeometry args={[0.085, 24, 24]} />
          <meshToonMaterial color="#ffd447" />
        </mesh>
      </group>

      {/* [B-03] Player racket placeholder */}
      <group ref={playerRacketRef} position={[0, 0.75, 2.35]} rotation={[0.25, 0, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.34, 0.34, 0.05, 32]} />
          <meshToonMaterial color="#2ee6d6" />
        </mesh>
        <mesh position={[0, -0.38, 0]}>
          <boxGeometry args={[0.07, 0.42, 0.07]} />
          <meshToonMaterial color="#080a14" />
        </mesh>
      </group>

      {/* [B-04] Rival racket placeholder */}
      <group ref={rivalRacketRef} position={[0, 0.75, -2.35]} rotation={[-0.25, 0, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.34, 0.34, 0.05, 6]} />
          <meshToonMaterial color="#ff5a3c" />
        </mesh>
        <mesh position={[0, -0.38, 0]}>
          <boxGeometry args={[0.07, 0.42, 0.07]} />
          <meshToonMaterial color="#080a14" />
        </mesh>
      </group>
    </>
  );
}
