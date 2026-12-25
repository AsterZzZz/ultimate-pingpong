import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import {
  Color,
  DoubleSide,
  Object3D,
  Quaternion,
  Vector3,
} from 'three';
import type { InstancedMesh, Mesh, MeshBasicMaterial } from 'three';
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import { useUiStore } from '../app/store';
import type { MatchViewSession } from '../game/matchView';
import type { Side } from '../game/types';
import { RACKET_BAR, getRacketHealthBarOffsetZ } from './racketHealthBarStyle';
import { RACKET_HP_FX, getRacketHpFxCounts, racketFxHash } from './racketHpFeedbackStyle';

const TAU = Math.PI * 2;
const SHARD_CRIMSON = new Color('#c8203a');
const SHARD_GLASS = new Color('#cfe2ff');
const SHARD_INK = new Color('#0b1020');
const SHARD_GOLD = new Color('#ffd447');
const DROPLET_CRIMSON = new Color('#e23a4c');
const DROPLET_LIGHT = new Color('#ff9a9f');
const RING_COLOR = new Color('#ff5a3c');
const SHARD_COLORS: readonly Color[] = [
  SHARD_CRIMSON,
  SHARD_GLASS,
  SHARD_INK,
  SHARD_GOLD,
];

interface ShardFxRuntime {
  matchId: number;
  lastPlayerBreaks: number;
  lastRivalBreaks: number;
  sequence: number;
  active: boolean;
  elapsedMs: number;
  origin: Vector3;
  shardPos: Float32Array;
  shardVel: Float32Array;
  shardRot: Float32Array;
  shardSpin: Float32Array;
  shardBaseScale: Float32Array;
  dropletPos: Float32Array;
  dropletVel: Float32Array;
  dropletBaseScale: Float32Array;
  shardCount: number;
  dropletCount: number;
  dummy: Object3D;
  right: Vector3;
  up: Vector3;
  tempColor: Color;
  tempQuat: Quaternion;
}

function createRuntime(): ShardFxRuntime {
  return {
    matchId: -1,
    lastPlayerBreaks: -1,
    lastRivalBreaks: -1,
    sequence: 0,
    active: false,
    elapsedMs: 0,
    origin: new Vector3(),
    shardPos: new Float32Array(RACKET_HP_FX.maxShards * 3),
    shardVel: new Float32Array(RACKET_HP_FX.maxShards * 3),
    shardRot: new Float32Array(RACKET_HP_FX.maxShards * 3),
    shardSpin: new Float32Array(RACKET_HP_FX.maxShards * 3),
    shardBaseScale: new Float32Array(RACKET_HP_FX.maxShards),
    dropletPos: new Float32Array(RACKET_HP_FX.maxDroplets * 3),
    dropletVel: new Float32Array(RACKET_HP_FX.maxDroplets * 3),
    dropletBaseScale: new Float32Array(RACKET_HP_FX.maxDroplets),
    shardCount: 0,
    dropletCount: 0,
    dummy: new Object3D(),
    right: new Vector3(),
    up: new Vector3(),
    tempColor: new Color(),
    tempQuat: new Quaternion(),
  };
}

function seedBurst(
  runtime: ShardFxRuntime,
  shards: InstancedMesh,
  droplets: InstancedMesh,
  side: Side,
  session: MatchViewSession,
  cameraQuaternion: Quaternion,
  reducedMotion: boolean,
  shardCount: number,
  dropletCount: number,
): void {
  const racket = side === 'player' ? session.player.racket : session.rival.racket;
  runtime.origin.set(
    racket.pos.x,
    racket.pos.y + RACKET_BAR.offsetY,
    racket.pos.z + getRacketHealthBarOffsetZ(side),
  );
  runtime.sequence += 1;
  runtime.elapsedMs = 0;
  runtime.active = true;
  runtime.shardCount = reducedMotion ? 0 : shardCount;
  runtime.dropletCount = reducedMotion ? 0 : dropletCount;

  const { right, up, dummy, tempColor, tempQuat } = runtime;
  right.set(1, 0, 0).applyQuaternion(cameraQuaternion);
  up.set(0, 1, 0).applyQuaternion(cameraQuaternion);
  const seq = runtime.sequence;

  for (let index = 0; index < RACKET_HP_FX.maxShards; index += 1) {
    const p = index * 3;
    if (index >= runtime.shardCount) {
      runtime.shardBaseScale[index] = 0;
      continue;
    }
    const seed = seq * 17.3 + index * 9.17;
    const angle = (index / Math.max(runtime.shardCount, 1)) * TAU + (racketFxHash(seed) - 0.5) * 1.1;
    const speed = 1.7 + racketFxHash(seed + 1.4) * 2.9;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    runtime.shardPos[p] = runtime.origin.x + right.x * dx * 0.05 + up.x * dy * 0.05;
    runtime.shardPos[p + 1] =
      runtime.origin.y + right.y * dx * 0.05 + up.y * dy * 0.05;
    runtime.shardPos[p + 2] =
      runtime.origin.z + right.z * dx * 0.05 + up.z * dy * 0.05;
    runtime.shardVel[p] = right.x * dx * speed + up.x * dy * speed;
    runtime.shardVel[p + 1] =
      right.y * dx * speed + up.y * dy * speed + 1.1 + racketFxHash(seed + 2.6) * 1.2;
    runtime.shardVel[p + 2] =
      right.z * dx * speed + up.z * dy * speed + (racketFxHash(seed + 3.8) - 0.5) * 1.2;
    runtime.shardRot[p] = racketFxHash(seed + 4.1) * TAU;
    runtime.shardRot[p + 1] = racketFxHash(seed + 5.3) * TAU;
    runtime.shardRot[p + 2] = racketFxHash(seed + 6.7) * TAU;
    runtime.shardSpin[p] = (racketFxHash(seed + 7.9) - 0.5) * 24;
    runtime.shardSpin[p + 1] = (racketFxHash(seed + 8.6) - 0.5) * 24;
    runtime.shardSpin[p + 2] = (racketFxHash(seed + 9.2) - 0.5) * 24;
    runtime.shardBaseScale[index] = 0.65 + racketFxHash(seed + 10.5) * 0.8;
    tempColor.copy(SHARD_COLORS[index % SHARD_COLORS.length]);
    shards.setColorAt(index, tempColor);
  }

  for (let index = 0; index < RACKET_HP_FX.maxDroplets; index += 1) {
    const p = index * 3;
    if (index >= runtime.dropletCount) {
      runtime.dropletBaseScale[index] = 0;
      continue;
    }
    const seed = seq * 23.9 + index * 11.41;
    const angle = (index / Math.max(runtime.dropletCount, 1)) * TAU + (racketFxHash(seed) - 0.5) * 1.4;
    const speed = 1.2 + racketFxHash(seed + 1.7) * 2.5;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    runtime.dropletPos[p] = runtime.origin.x + right.x * dx * 0.04 + up.x * dy * 0.04;
    runtime.dropletPos[p + 1] =
      runtime.origin.y + right.y * dx * 0.04 + up.y * dy * 0.04;
    runtime.dropletPos[p + 2] =
      runtime.origin.z + right.z * dx * 0.04 + up.z * dy * 0.04;
    runtime.dropletVel[p] = right.x * dx * speed + up.x * dy * speed;
    runtime.dropletVel[p + 1] =
      right.y * dx * speed + up.y * dy * speed + 1.4 + racketFxHash(seed + 2.9) * 1.4;
    runtime.dropletVel[p + 2] =
      right.z * dx * speed + up.z * dy * speed + (racketFxHash(seed + 3.3) - 0.5) * 0.9;
    runtime.dropletBaseScale[index] = 0.7 + racketFxHash(seed + 4.8) * 0.75;
    tempColor.copy(index % 2 === 0 ? DROPLET_CRIMSON : DROPLET_LIGHT);
    droplets.setColorAt(index, tempColor);
  }

  if (shards.instanceColor) {
    shards.instanceColor.needsUpdate = true;
  }
  if (droplets.instanceColor) {
    droplets.instanceColor.needsUpdate = true;
  }
  dummy.rotation.set(0, 0, 0);
  tempQuat.identity();
}

/**
 * [B-06] Racket shatter debris + blood splash FX (`TASK-027`).
 *
 * Watches the store's per-side racket-break counters and fires a pooled burst
 * at the broken side's vial: glass/ink/gold/crimson shards, blood droplets,
 * and an expanding warning ring. Zero per-frame allocations; deterministic
 * seeded placement; quality-tiered counts; Reduced Motion keeps only the ring
 * (debris hidden).
 */
export function RacketHpFeedbackLayer({ session }: { session: MatchViewSession }) {
  const sessionRef = useRef(session);
  const camera = useThree((state) => state.camera);
  const reducedMotion = useEffectiveReducedMotion();
  const shardsRef = useRef<InstancedMesh>(null);
  const dropletsRef = useRef<InstancedMesh>(null);
  const ringRef = useRef<Mesh>(null);
  const ringMatRef = useRef<MeshBasicMaterial>(null);
  const runtimeRef = useRef<ShardFxRuntime | null>(null);
  const quality = useUiStore((state) => state.quality);

  useFrame((_, delta) => {
    const shards = shardsRef.current;
    const droplets = dropletsRef.current;
    const ring = ringRef.current;
    const ringMat = ringMatRef.current;
    if (!shards || !droplets || !ring || !ringMat) {
      return;
    }
    if (!runtimeRef.current) {
      runtimeRef.current = createRuntime();
    }
    const runtime = runtimeRef.current;
    const store = useUiStore.getState();
    const dtMs = Math.min(Math.max(delta * 1000, 0), RACKET_HP_FX.maxDeltaSeconds * 1000);
    const dtSeconds = dtMs / 1000;

    const visible =
      store.screen === 'match' && !store.debugFly && store.phase !== 'matchEnd';
    if (!visible || store.matchId !== runtime.matchId) {
      runtime.matchId = store.matchId;
      runtime.lastPlayerBreaks = store.playerHpFx.breaks;
      runtime.lastRivalBreaks = store.rivalHpFx.breaks;
      runtime.active = false;
      shards.visible = false;
      droplets.visible = false;
      ring.visible = false;
      return;
    }

    let breakSide: Side | null = null;
    if (store.playerHpFx.breaks !== runtime.lastPlayerBreaks) {
      runtime.lastPlayerBreaks = store.playerHpFx.breaks;
      breakSide = 'player';
    }
    if (store.rivalHpFx.breaks !== runtime.lastRivalBreaks) {
      runtime.lastRivalBreaks = store.rivalHpFx.breaks;
      breakSide = 'rival';
    }
    if (breakSide) {
      const counts = getRacketHpFxCounts(quality);
      seedBurst(
        runtime,
        shards,
        droplets,
        breakSide,
        sessionRef.current,
        camera.quaternion,
        reducedMotion,
        counts.shards,
        counts.droplets,
      );
      ringMat.color.copy(RING_COLOR);
    }

    if (!runtime.active) {
      shards.visible = false;
      droplets.visible = false;
      ring.visible = false;
      return;
    }

    runtime.elapsedMs += dtMs;
    const progress = Math.min(runtime.elapsedMs / RACKET_HP_FX.durationMs, 1);
    if (progress >= 1) {
      runtime.active = false;
      shards.visible = false;
      droplets.visible = false;
      ring.visible = false;
      return;
    }
    const easeOut = 1 - (1 - progress) ** 3;
    const fade = (1 - progress) ** 2;

    // Expanding shatter ring (camera-facing).
    ring.visible = true;
    ring.position.copy(runtime.origin);
    ring.quaternion.copy(camera.quaternion);
    const ringScale =
      RACKET_HP_FX.ringStartScale +
      easeOut * (RACKET_HP_FX.ringEndScale - RACKET_HP_FX.ringStartScale);
    ring.scale.set(ringScale, ringScale, 1);
    ringMat.opacity = fade * 0.72;

    const { dummy } = runtime;

    const dropletCount = runtime.dropletCount;
    droplets.visible = dropletCount > 0;
    if (dropletCount > 0) {
      droplets.count = dropletCount;
      (droplets.material as MeshBasicMaterial).opacity = Math.min(fade * 1.4, 1);
      const drag = Math.max(1 - RACKET_HP_FX.dropletDrag * dtSeconds, 0);
      const shrink = Math.max(1 - progress * 0.85, 0);
      for (let index = 0; index < dropletCount; index += 1) {
        const p = index * 3;
        runtime.dropletPos[p] += runtime.dropletVel[p] * dtSeconds;
        runtime.dropletPos[p + 1] += runtime.dropletVel[p + 1] * dtSeconds;
        runtime.dropletPos[p + 2] += runtime.dropletVel[p + 2] * dtSeconds;
        runtime.dropletVel[p] *= drag;
        runtime.dropletVel[p + 1] =
          runtime.dropletVel[p + 1] * drag - RACKET_HP_FX.dropletGravity * dtSeconds;
        runtime.dropletVel[p + 2] *= drag;
        dummy.position.set(
          runtime.dropletPos[p],
          runtime.dropletPos[p + 1],
          runtime.dropletPos[p + 2],
        );
        dummy.quaternion.copy(camera.quaternion);
        dummy.scale.setScalar(runtime.dropletBaseScale[index] * shrink);
        dummy.updateMatrix();
        droplets.setMatrixAt(index, dummy.matrix);
      }
      droplets.instanceMatrix.needsUpdate = true;
    }

    const shardCount = runtime.shardCount;
    shards.visible = shardCount > 0;
    if (shardCount > 0) {
      shards.count = shardCount;
      const drag = Math.max(1 - RACKET_HP_FX.shardDrag * dtSeconds, 0);
      const shrink = progress > 0.55 ? Math.max(1 - (progress - 0.55) / 0.45, 0) : 1;
      for (let index = 0; index < shardCount; index += 1) {
        const p = index * 3;
        runtime.shardPos[p] += runtime.shardVel[p] * dtSeconds;
        runtime.shardPos[p + 1] += runtime.shardVel[p + 1] * dtSeconds;
        runtime.shardPos[p + 2] += runtime.shardVel[p + 2] * dtSeconds;
        runtime.shardVel[p] *= drag;
        runtime.shardVel[p + 1] =
          runtime.shardVel[p + 1] * drag - RACKET_HP_FX.shardGravity * dtSeconds;
        runtime.shardVel[p + 2] *= drag;
        runtime.shardRot[p] += runtime.shardSpin[p] * dtSeconds;
        runtime.shardRot[p + 1] += runtime.shardSpin[p + 1] * dtSeconds;
        runtime.shardRot[p + 2] += runtime.shardSpin[p + 2] * dtSeconds;
        dummy.position.set(
          runtime.shardPos[p],
          runtime.shardPos[p + 1],
          runtime.shardPos[p + 2],
        );
        dummy.rotation.set(
          runtime.shardRot[p],
          runtime.shardRot[p + 1],
          runtime.shardRot[p + 2],
        );
        dummy.scale.setScalar(runtime.shardBaseScale[index] * shrink);
        dummy.updateMatrix();
        shards.setMatrixAt(index, dummy.matrix);
      }
      shards.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <mesh ref={ringRef} visible={false} frustumCulled={false} renderOrder={25}>
        <ringGeometry args={[0.78, 1, 36]} />
        <meshBasicMaterial
          ref={ringMatRef}
          color="#ff5a3c"
          transparent
          opacity={0}
          side={DoubleSide}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <instancedMesh
        ref={dropletsRef}
        args={[undefined, undefined, RACKET_HP_FX.maxDroplets]}
        visible={false}
        frustumCulled={false}
        renderOrder={26}
      >
        <octahedronGeometry args={[0.035, 0]} />
        <meshBasicMaterial
          color="#ffffff"
          transparent
          opacity={0.95}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh
        ref={shardsRef}
        args={[undefined, undefined, RACKET_HP_FX.maxShards]}
        visible={false}
        frustumCulled={false}
        renderOrder={27}
      >
        <boxGeometry args={[0.085, 0.035, 0.02]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} depthTest={false} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}
