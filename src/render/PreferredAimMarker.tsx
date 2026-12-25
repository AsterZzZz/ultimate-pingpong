import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
import { isAimAligned } from '../game/aim';
import type { MatchViewSession } from '../game/matchView';
import { AIM, TABLE } from '../game/tuning';
import { INK } from './toon';

const GOLD = '#ffd447';
const MARKER_Y = TABLE.topY + 0.014;
const PING_Y = TABLE.topY + 0.011;

interface MarkerAnimationState {
  initialized: boolean;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  currentX: number;
  currentZ: number;
  moveElapsedMs: number;
  moving: boolean;
  pingElapsedMs: number;
  pingActive: boolean;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/**
 * [B-08] Preferred mouse position marker (`TASK-008A`–`008C`).
 *
 * A compact gold diamond relocates to a deterministic random spot on the
 * rival half each player turn. Landing the reticle on it while hitting raises
 * the rival's miss chance by 5–10% (graded by aim precision). When the turn
 * changes the marker hops in an arc to the new spot, spins once, and leaves a
 * landing ripple; it pulses and brightens while the reticle is on it.
 */
export function PreferredAimMarker({ session }: { session: MatchViewSession }) {
  const sessionRef = useRef(session);
  const markerRef = useRef<Group>(null);
  const ringMatRef = useRef<MeshBasicMaterial>(null);
  const coreMatRef = useRef<MeshBasicMaterial>(null);
  const pingRef = useRef<Mesh>(null);
  const pingMatRef = useRef<MeshBasicMaterial>(null);
  const animRef = useRef<MarkerAnimationState>({
    initialized: false,
    fromX: 0,
    fromZ: 0,
    toX: 0,
    toZ: 0,
    currentX: 0,
    currentZ: 0,
    moveElapsedMs: 0,
    moving: false,
    pingElapsedMs: 0,
    pingActive: false,
  });

  useFrame(({ clock }, delta) => {
    const activeSession = sessionRef.current;
    const aim = activeSession.player.aim;
    const marker = activeSession.player.preferredMarker;
    const state = animRef.current;

    if (!state.initialized) {
      state.initialized = true;
      state.fromX = marker.x;
      state.fromZ = marker.z;
      state.toX = marker.x;
      state.toZ = marker.z;
      state.currentX = marker.x;
      state.currentZ = marker.z;
      state.moving = false;
      state.moveElapsedMs = 0;
      state.pingActive = false;
      state.pingElapsedMs = 0;
    } else if (marker.x !== state.toX || marker.z !== state.toZ) {
      // Start the hop from wherever the marker currently is (handles
      // retargeting mid-flight).
      state.fromX = state.currentX;
      state.fromZ = state.currentZ;
      state.toX = marker.x;
      state.toZ = marker.z;
      state.moveElapsedMs = 0;
      state.moving = true;
      state.pingElapsedMs = 0;
      state.pingActive = true;
    }

    const durationMs = AIM.moveDurationMs;
    if (state.moving) {
      state.moveElapsedMs += delta * 1000;
      if (state.moveElapsedMs >= durationMs) {
        state.moveElapsedMs = durationMs;
        state.moving = false;
      }
    }

    const progress = state.moving
      ? Math.min(Math.max(state.moveElapsedMs / durationMs, 0), 1)
      : 1;
    const eased = easeInOutCubic(progress);
    const x = state.moving ? state.fromX + (state.toX - state.fromX) * eased : state.toX;
    const z = state.moving ? state.fromZ + (state.toZ - state.fromZ) * eased : state.toZ;
    state.currentX = x;
    state.currentZ = z;

    if (state.pingActive) {
      state.pingElapsedMs += delta * 1000;
      if (state.pingElapsedMs >= durationMs * 1.35) {
        state.pingActive = false;
      }
    }

    const aligned = isAimAligned(aim, marker);
    const elapsed = clock.getElapsedTime();
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.8);
    const hop = state.moving ? Math.sin(Math.PI * progress) * AIM.moveHopHeight : 0;
    const flightScale = state.moving ? 1 + Math.sin(Math.PI * progress) * 0.28 : 1;

    const markerGroup = markerRef.current;
    if (markerGroup) {
      markerGroup.position.set(x, MARKER_Y + hop, z);
      markerGroup.rotation.y = state.moving ? eased * Math.PI * 2 : 0;
      markerGroup.scale.setScalar(
        (aligned ? 1.1 + pulse * 0.08 : 0.96 + pulse * 0.04) * flightScale,
      );
    }
    if (ringMatRef.current) {
      ringMatRef.current.opacity = aligned ? 1 : 0.78 + pulse * 0.18;
    }
    if (coreMatRef.current) {
      coreMatRef.current.opacity = aligned ? 1 : 0.72 + pulse * 0.16;
    }

    const ping = pingRef.current;
    const pingMat = pingMatRef.current;
    if (ping && pingMat) {
      ping.visible = state.pingActive;
      if (state.pingActive) {
        const pingProgress = Math.min(
          state.pingElapsedMs / (durationMs * 1.35),
          1,
        );
        ping.position.set(state.toX, PING_Y, state.toZ);
        ping.scale.setScalar(0.7 + pingProgress * 2.5);
        pingMat.opacity = (1 - pingProgress) * 0.7;
      }
    }
  });

  return (
    <>
      <group ref={markerRef}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]}>
          <ringGeometry
            args={[
              AIM.markerInnerRadius - 0.018,
              AIM.markerOuterRadius + 0.022,
              4,
              1,
              Math.PI / 4,
            ]}
          />
          <meshBasicMaterial color={INK} transparent opacity={0.68} depthWrite={false} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry
            args={[AIM.markerInnerRadius, AIM.markerOuterRadius, 4, 1, Math.PI / 4]}
          />
          <meshBasicMaterial
            ref={ringMatRef}
            color={GOLD}
            transparent
            opacity={0.85}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[0, 0.002, 0]} rotation={[0, Math.PI / 4, 0]}>
          <boxGeometry args={[AIM.markerCoreSize + 0.018, 0.008, AIM.markerCoreSize + 0.018]} />
          <meshBasicMaterial color={INK} transparent opacity={0.6} depthWrite={false} />
        </mesh>
        <mesh position={[0, 0.005, 0]} rotation={[0, Math.PI / 4, 0]}>
          <boxGeometry args={[AIM.markerCoreSize, 0.01, AIM.markerCoreSize]} />
          <meshBasicMaterial
            ref={coreMatRef}
            color={GOLD}
            transparent
            opacity={0.85}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Landing ripple at the destination while the marker hops. */}
      <mesh ref={pingRef} visible={false} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}>
        <ringGeometry args={[0.085, 0.11, 4, 1, Math.PI / 4]} />
        <meshBasicMaterial
          ref={pingMatRef}
          color={GOLD}
          transparent
          opacity={0}
          depthWrite={false}
        />
      </mesh>
    </>
  );
}
