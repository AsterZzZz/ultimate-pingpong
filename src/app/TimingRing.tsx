import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { DoubleSide } from 'three';
import type { Group, MeshBasicMaterial } from 'three';
import { PERFECT_WINDOW_TICKS } from '../game/timing';
import type { MatchSession } from '../game/matchSession';
import { RULES } from '../game/tuning';
import { INK } from '../render/toon';

const INNER_RADIUS = 0.22;
const OUTER_RADIUS = 0.84;
const MAX_SCALE_TICKS = 110;

/**
 * [B-08] Strike-zone timing rings + smash charge ring.
 * - Outer ring contracts onto the inner ring at `idealSwingTick`.
 * - Cyan = approaching, gold = PERFECT window, vermilion = past PERFECT.
 * - Hidden once the player swings or contact resolves.
 * - A small gold ring on the racket grows while charging a Smash.
 * - Ink backing rings keep the readout legible over the bright grassland sky.
 */
export function TimingRing({ session }: { session: MatchSession }) {
  const groupRef = useRef<Group>(null);
  const outerRingRef = useRef<Group>(null);
  const outerMaterialRef = useRef<MeshBasicMaterial>(null);
  const innerMaterialRef = useRef<MeshBasicMaterial>(null);
  const chargeGroupRef = useRef<Group>(null);
  const chargeMaterialRef = useRef<MeshBasicMaterial>(null);
  const camera = useThree((state) => state.camera);
  const sessionRef = useRef(session);

  useFrame(() => {
    const activeSession = sessionRef.current;
    const player = activeSession.player;
    const state = activeSession.engine.state;

    const timingGroup = groupRef.current;
    if (timingGroup) {
      const intercept = player.interceptPoint;
      const idealSwingTick = player.idealSwingTick;
      const visible =
        player.timingRingVisible && intercept !== null && idealSwingTick !== null;

      timingGroup.visible = visible;

      if (visible && intercept && idealSwingTick !== null) {
        timingGroup.position.set(intercept.x, intercept.y, intercept.z);
        timingGroup.quaternion.copy(camera.quaternion);

        const ticksLeft = idealSwingTick - state.tick;
        const progress = Math.min(Math.max(ticksLeft / MAX_SCALE_TICKS, 0), 1);
        const outerRadius =
          INNER_RADIUS + (OUTER_RADIUS - INNER_RADIUS) * progress;

        if (outerRingRef.current) {
          outerRingRef.current.scale.setScalar(outerRadius);
        }

        let color = '#1de0d2';
        if (Math.abs(ticksLeft) <= PERFECT_WINDOW_TICKS) {
          color = '#ffd447';
        } else if (ticksLeft < -PERFECT_WINDOW_TICKS) {
          color = '#ff5a3c';
        }
        outerMaterialRef.current?.color.set(color);
        innerMaterialRef.current?.color.set(color);
      }
    }

    const chargeGroup = chargeGroupRef.current;
    if (chargeGroup) {
      const chargeMs = player.racket.smashChargeMs;
      const chargeRatio = Math.min(Math.max(chargeMs / RULES.smashMaxChargeMs, 0), 1);
      const visible = chargeMs > 0;
      chargeGroup.visible = visible;

      if (visible) {
        chargeGroup.position.set(
          player.racket.pos.x,
          player.racket.pos.y,
          player.racket.pos.z,
        );
        chargeGroup.quaternion.copy(camera.quaternion);
        chargeGroup.scale.setScalar(0.9 + chargeRatio * 0.45);
        chargeMaterialRef.current?.color.set(
          chargeRatio >= 1 ? '#f5f1e6' : '#ffd447',
        );
      }
    }
  });

  return (
    <>
      <group ref={groupRef} visible={false}>
        <mesh renderOrder={20}>
          <ringGeometry args={[INNER_RADIUS - 0.018, INNER_RADIUS + 0.052, 56]} />
          <meshBasicMaterial
            color={INK}
            side={DoubleSide}
            transparent
            opacity={0.5}
            depthTest={false}
            depthWrite={false}
          />
        </mesh>
        <mesh renderOrder={21}>
          <ringGeometry args={[INNER_RADIUS, INNER_RADIUS + 0.03, 56]} />
          <meshBasicMaterial
            ref={innerMaterialRef}
            color="#1de0d2"
            side={DoubleSide}
            transparent
            opacity={0.96}
            depthTest={false}
            depthWrite={false}
          />
        </mesh>

        <group ref={outerRingRef} scale={OUTER_RADIUS}>
          <mesh renderOrder={22}>
            <ringGeometry args={[0.9, 1.07, 56]} />
            <meshBasicMaterial
              color={INK}
              side={DoubleSide}
              transparent
              opacity={0.48}
              depthTest={false}
              depthWrite={false}
            />
          </mesh>
          <mesh renderOrder={23}>
            <ringGeometry args={[0.95, 1, 56]} />
            <meshBasicMaterial
              ref={outerMaterialRef}
              color="#1de0d2"
              side={DoubleSide}
              transparent
              opacity={0.92}
              depthTest={false}
              depthWrite={false}
            />
          </mesh>
        </group>
      </group>

      <group ref={chargeGroupRef} visible={false}>
        <mesh renderOrder={24}>
          <ringGeometry args={[0.4, 0.54, 40]} />
          <meshBasicMaterial
            color={INK}
            side={DoubleSide}
            transparent
            opacity={0.45}
            depthTest={false}
            depthWrite={false}
          />
        </mesh>
        <mesh renderOrder={25}>
          <ringGeometry args={[0.46, 0.5, 40]} />
          <meshBasicMaterial
            ref={chargeMaterialRef}
            color="#ffd447"
            side={DoubleSide}
            transparent
            opacity={0.95}
            depthTest={false}
            depthWrite={false}
          />
        </mesh>
      </group>
    </>
  );
}
