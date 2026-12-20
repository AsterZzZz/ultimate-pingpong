import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Object3D,
  Quaternion,
  Vector3,
} from 'three';
import type { InstancedMesh, Mesh, MeshBasicMaterial, Quaternion as Quat } from 'three';
import type { ImpactDirector } from '../app/timeController';
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import { IMPACT } from '../game/tuning';
import {
  getAccentColor,
  getImpactStyle,
  GOLD_SPARK_HOT_RGB,
  GOLD_SPARK_WARM_RGB,
  MAX_SHARDS,
  MAX_SPARKS,
  MAX_SPEED_LINES,
} from './impactStyle';
import type { ImpactTierStyle } from './impactStyle';

const TAU = Math.PI * 2;
const PAPER_COLOR = new Color('#fff8e8');
const SPARK_HOT = new Color().setRGB(...GOLD_SPARK_HOT_RGB);
const SPARK_WARM = new Color().setRGB(...GOLD_SPARK_WARM_RGB);
const Z_AXIS = new Vector3(0, 0, 1);

interface BurstPool {
  shardPos: Float32Array;
  shardVel: Float32Array;
  shardRot: Float32Array;
  shardSpin: Float32Array;
  shardBaseScale: Float32Array;
  lineAngles: Float32Array;
  lineLength: Float32Array;
  lineRadius: Float32Array;
  sparkPos: Float32Array;
  sparkVel: Float32Array;
  sparkBaseLength: Float32Array;
  sparkWidth: Float32Array;
  sparkPhase: Float32Array;
}

interface BurstScratch {
  dummy: Object3D;
  origin: Vector3;
  right: Vector3;
  up: Vector3;
  tempColor: Color;
  tempQuat: Quaternion;
  tempVec: Vector3;
}

function hash01(value: number): number {
  const x = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function createBurstPool(): BurstPool {
  const pool: BurstPool = {
    shardPos: new Float32Array(MAX_SHARDS * 3),
    shardVel: new Float32Array(MAX_SHARDS * 3),
    shardRot: new Float32Array(MAX_SHARDS * 3),
    shardSpin: new Float32Array(MAX_SHARDS * 3),
    shardBaseScale: new Float32Array(MAX_SHARDS),
    lineAngles: new Float32Array(MAX_SPEED_LINES),
    lineLength: new Float32Array(MAX_SPEED_LINES),
    lineRadius: new Float32Array(MAX_SPEED_LINES),
    sparkPos: new Float32Array(MAX_SPARKS * 3),
    sparkVel: new Float32Array(MAX_SPARKS * 3),
    sparkBaseLength: new Float32Array(MAX_SPARKS),
    sparkWidth: new Float32Array(MAX_SPARKS),
    sparkPhase: new Float32Array(MAX_SPARKS),
  };

  for (let index = 0; index < MAX_SPEED_LINES; index += 1) {
    pool.lineAngles[index] =
      (index / MAX_SPEED_LINES) * TAU + (hash01(index * 3.17) - 0.5) * 0.4;
    pool.lineLength[index] = 0.32 + hash01(index * 9.31) * 0.42;
    pool.lineRadius[index] = 0.25 + hash01(index * 5.73) * 0.35;
  }

  return pool;
}

function createBurstScratch(): BurstScratch {
  return {
    dummy: new Object3D(),
    origin: new Vector3(),
    right: new Vector3(),
    up: new Vector3(),
    tempColor: new Color(),
    tempQuat: new Quaternion(),
    tempVec: new Vector3(),
  };
}

/** Elongated diamond spark, scaled along local X to point along its velocity. */
function createSparkGeometry(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute([0.5, 0, 0, 0, 0.24, 0, -0.5, 0, 0, 0, -0.24, 0], 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

function seedShards(
  pool: BurstPool,
  scratch: BurstScratch,
  shards: InstancedMesh,
  sequence: number,
  contact: Readonly<{ x: number; y: number; z: number }>,
  style: ImpactTierStyle,
  cameraQuaternion: Quat,
): void {
  scratch.right.set(1, 0, 0).applyQuaternion(cameraQuaternion);
  scratch.up.set(0, 1, 0).applyQuaternion(cameraQuaternion);

  const count = style.shardCount;
  for (let index = 0; index < MAX_SHARDS; index += 1) {
    const p = index * 3;
    if (index >= count) {
      pool.shardBaseScale[index] = 0;
      continue;
    }

    const seedBase = sequence * 19.7 + index * 7.13;
    const angle = (index / Math.max(count, 1)) * TAU + (hash01(seedBase) - 0.5) * 0.9;
    const speed = 1.7 + hash01(seedBase + 1.3) * 3.1;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    pool.shardPos[p] = contact.x + scratch.right.x * dx * 0.09 + scratch.up.x * dy * 0.09;
    pool.shardPos[p + 1] =
      contact.y + scratch.right.y * dx * 0.09 + scratch.up.y * dy * 0.09;
    pool.shardPos[p + 2] =
      contact.z + scratch.right.z * dx * 0.09 + scratch.up.z * dy * 0.09;

    pool.shardVel[p] = scratch.right.x * dx * speed + scratch.up.x * dy * speed;
    pool.shardVel[p + 1] =
      scratch.right.y * dx * speed +
      scratch.up.y * dy * speed +
      0.75 +
      hash01(seedBase + 2.1) * 0.9;
    pool.shardVel[p + 2] =
      scratch.right.z * dx * speed +
      scratch.up.z * dy * speed +
      (hash01(seedBase + 3.7) - 0.5) * 1.1;

    pool.shardRot[p] = hash01(seedBase + 4.2) * TAU;
    pool.shardRot[p + 1] = hash01(seedBase + 5.6) * TAU;
    pool.shardRot[p + 2] = hash01(seedBase + 6.9) * TAU;

    pool.shardSpin[p] = (hash01(seedBase + 8.1) - 0.5) * 22;
    pool.shardSpin[p + 1] = (hash01(seedBase + 9.4) - 0.5) * 22;
    pool.shardSpin[p + 2] = (hash01(seedBase + 10.8) - 0.5) * 22;

    const scale = 0.55 + hash01(seedBase + 12.3) * 0.75;
    pool.shardBaseScale[index] = scale * style.shardScale * (0.7 + hash01(index * 11.37) * 0.5);

    scratch.tempColor.copy(index % 2 === 0 ? getAccentColor(style) : PAPER_COLOR);
    shards.setColorAt(index, scratch.tempColor);
  }
}

/**
 * Seeds the pooled golden sparks in a ring around the contact, biased slightly
 * upward so gravity bends their outward flight into arcs.
 */
function seedSparks(
  pool: BurstPool,
  scratch: BurstScratch,
  sparks: InstancedMesh,
  sequence: number,
  contact: Readonly<{ x: number; y: number; z: number }>,
  count: number,
  cameraQuaternion: Quat,
): void {
  scratch.right.set(1, 0, 0).applyQuaternion(cameraQuaternion);
  scratch.up.set(0, 1, 0).applyQuaternion(cameraQuaternion);

  for (let index = 0; index < MAX_SPARKS; index += 1) {
    const p = index * 3;
    if (index >= count) {
      pool.sparkBaseLength[index] = 0;
      continue;
    }

    const seedBase = sequence * 31.3 + index * 9.17;
    const angle = (index / Math.max(count, 1)) * TAU + (hash01(seedBase) - 0.5) * 1.4;
    const speed = 2.2 + hash01(seedBase + 1.7) * 4.2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const radius = 0.04 + hash01(seedBase + 2.4) * 0.12;
    const depth = (hash01(seedBase + 3.1) - 0.5) * 0.5;

    pool.sparkPos[p] = contact.x + scratch.right.x * dx * radius + scratch.up.x * dy * radius;
    pool.sparkPos[p + 1] =
      contact.y + scratch.right.y * dx * radius + scratch.up.y * dy * radius;
    pool.sparkPos[p + 2] =
      contact.z + scratch.right.z * dx * radius + scratch.up.z * dy * radius;

    pool.sparkVel[p] = scratch.right.x * dx * speed + scratch.up.x * dy * speed;
    pool.sparkVel[p + 1] =
      scratch.right.y * dx * speed +
      scratch.up.y * dy * speed +
      0.55 +
      hash01(seedBase + 4.2) * 0.8;
    pool.sparkVel[p + 2] =
      scratch.right.z * dx * speed +
      scratch.up.z * dy * speed +
      depth +
      (hash01(seedBase + 5.3) - 0.5) * 0.9;

    pool.sparkBaseLength[index] = 0.16 + hash01(seedBase + 6.4) * 0.18;
    pool.sparkWidth[index] = 0.55 + hash01(seedBase + 7.5) * 0.65;
    pool.sparkPhase[index] = hash01(seedBase + 8.6) * TAU;

    scratch.tempColor.copy(index % 3 === 0 ? SPARK_WARM : SPARK_HOT);
    sparks.setColorAt(index, scratch.tempColor);
  }
}

/**
 * [B-06] Impact FX layer: pooled shatter shards, shockwave ring, radial speed
 * lines, and golden sparks (`TASK-020B`) fired at the start of the color burst.
 *
 * - Uses pre-allocated instanced pools; no per-frame allocations.
 * - Seeded deterministically per impact sequence from the Impact Director.
 * - Keeps animating briefly after hit-stop resumes (IMPACT.burstFxMs) while
 *   the monochrome/burst shader pass switches off.
 * - Golden sparks fire only on perfect hits (`sparkCount`) and are hidden
 *   under Reduced Motion.
 */
export function ImpactLayer({ director }: { director: ImpactDirector }) {
  const camera = useThree((state) => state.camera);
  const reducedMotion = useEffectiveReducedMotion();
  const shardsRef = useRef<InstancedMesh>(null);
  const linesRef = useRef<InstancedMesh>(null);
  const sparksRef = useRef<InstancedMesh>(null);
  const shockRef = useRef<Mesh>(null);
  const shockMatRef = useRef<MeshBasicMaterial>(null);
  const linesMatRef = useRef<MeshBasicMaterial>(null);
  const sparksMatRef = useRef<MeshBasicMaterial>(null);
  const sparkGeometry = useMemo(() => createSparkGeometry(), []);

  useEffect(() => () => sparkGeometry.dispose(), [sparkGeometry]);

  const poolRef = useRef<BurstPool>(createBurstPool());
  const scratchRef = useRef<BurstScratch>(createBurstScratch());

  const lastSequence = useRef(0);
  const startedBurst = useRef(false);
  const fxActive = useRef(false);
  const fxElapsedMs = useRef(0);
  const activeShards = useRef(0);
  const activeLines = useRef(0);
  const activeSparks = useRef(0);
  const styleRef = useRef<ImpactTierStyle>(getImpactStyle('NORMAL', false));

  useFrame((_, delta) => {
    const shards = shardsRef.current;
    const lines = linesRef.current;
    const sparks = sparksRef.current;
    const shock = shockRef.current;
    const shockMat = shockMatRef.current;
    const linesMat = linesMatRef.current;
    const sparksMat = sparksMatRef.current;
    if (!shards || !lines || !sparks || !shock || !shockMat || !linesMat || !sparksMat) {
      return;
    }

    const pool = poolRef.current;
    const scratch = scratchRef.current;
    const dtMs = Math.min(Math.max(delta * 1000, 0), 80);
    const dtSeconds = dtMs / 1000;
    const sequence = director.sequence;

    if (sequence !== lastSequence.current) {
      lastSequence.current = sequence;
      startedBurst.current = false;
      fxActive.current = false;
      const style = getImpactStyle(director.tier, director.shank);
      styleRef.current = style;
      seedShards(
        pool,
        scratch,
        shards,
        sequence,
        director.contact,
        style,
        camera.quaternion,
      );
      const sparkCount = reducedMotion ? 0 : style.sparkCount;
      seedSparks(
        pool,
        scratch,
        sparks,
        sequence,
        director.contact,
        sparkCount,
        camera.quaternion,
      );
      activeSparks.current = 0;
      sparks.visible = false;
      sparks.count = sparkCount;
      if (shards.instanceColor) {
        shards.instanceColor.needsUpdate = true;
      }
      shards.instanceMatrix.needsUpdate = true;
      if (sparks.instanceColor) {
        sparks.instanceColor.needsUpdate = true;
      }
    }

    const burstReady =
      lastSequence.current > 0 &&
      !startedBurst.current &&
      director.elapsed >= director.freezeDurationMs &&
      (director.active || director.elapsed > 0);

    if (burstReady) {
      startedBurst.current = true;
      fxActive.current = true;
      fxElapsedMs.current = 0;
      scratch.origin.copy(director.contact);
      const style = styleRef.current;
      activeShards.current = style.shardCount;
      activeLines.current = style.speedLineCount;
      activeSparks.current = reducedMotion ? 0 : style.sparkCount;
      const accent = getAccentColor(style);
      shockMat.color.copy(accent);
      linesMat.color.copy(accent);
      shards.visible = style.shardCount > 0;
      lines.visible = style.speedLineCount > 0;
      sparks.visible = activeSparks.current > 0;
      sparks.count = activeSparks.current;
      shock.visible = true;
      shards.count = style.shardCount;
      lines.count = style.speedLineCount;
    }

    if (!fxActive.current) {
      shards.visible = false;
      lines.visible = false;
      sparks.visible = false;
      shock.visible = false;
      return;
    }

    fxElapsedMs.current += dtMs;
    const progress = Math.min(fxElapsedMs.current / IMPACT.burstFxMs, 1);
    if (progress >= 1) {
      fxActive.current = false;
      shards.visible = false;
      lines.visible = false;
      sparks.visible = false;
      shock.visible = false;
      return;
    }

    const easeOut = 1 - (1 - progress) ** 3;
    const fade = (1 - progress) ** 2;

    // Shockwave ring (camera-facing).
    shock.visible = true;
    shock.position.copy(scratch.origin);
    shock.quaternion.copy(camera.quaternion);
    const shockScale = 0.16 + easeOut * 1.45 * styleRef.current.shardScale;
    shock.scale.set(shockScale, shockScale, 1);
    shockMat.opacity = fade * 0.9;

    // Camera-plane basis for billboarded speed lines and sparks.
    scratch.right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    scratch.up.set(0, 1, 0).applyQuaternion(camera.quaternion);

    // 3D radial speed lines.
    const lineCount = activeLines.current;
    lines.visible = lineCount > 0;
    if (lineCount > 0) {
      for (let index = 0; index < lineCount; index += 1) {
        const angle = pool.lineAngles[index];
        const radius =
          pool.lineRadius[index] + easeOut * (1.15 + pool.lineLength[index] * 1.8);
        const length = pool.lineLength[index] * (1 - progress * 0.45);
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);

        scratch.tempVec
          .copy(scratch.origin)
          .addScaledVector(scratch.right, dx * radius)
          .addScaledVector(scratch.up, dy * radius);
        scratch.dummy.position.copy(scratch.tempVec);
        scratch.tempQuat.setFromAxisAngle(Z_AXIS, angle);
        scratch.dummy.quaternion.copy(camera.quaternion).multiply(scratch.tempQuat);
        scratch.dummy.scale.set(0.032, length, 1);
        scratch.dummy.updateMatrix();
        lines.setMatrixAt(index, scratch.dummy.matrix);
      }
      lines.instanceMatrix.needsUpdate = true;
      linesMat.opacity = fade * 0.85;
    }

    // Golden sparks (perfect hits): outward arcs with gravity, drag, twinkle.
    const sparkCount = activeSparks.current;
    sparks.visible = sparkCount > 0;
    if (sparkCount > 0) {
      sparksMat.opacity = Math.min(fade * 1.3, 1);
      const sparkDrag = Math.max(1 - 2.1 * dtSeconds, 0);
      const sparkShrink =
        progress > 0.45 ? Math.max(1 - (progress - 0.45) / 0.55, 0) : 1;
      for (let index = 0; index < sparkCount; index += 1) {
        const p = index * 3;
        pool.sparkPos[p] += pool.sparkVel[p] * dtSeconds;
        pool.sparkPos[p + 1] += pool.sparkVel[p + 1] * dtSeconds;
        pool.sparkPos[p + 2] += pool.sparkVel[p + 2] * dtSeconds;
        pool.sparkVel[p] *= sparkDrag;
        pool.sparkVel[p + 1] = pool.sparkVel[p + 1] * sparkDrag - 6.4 * dtSeconds;
        pool.sparkVel[p + 2] *= sparkDrag;

        const vx =
          pool.sparkVel[p] * scratch.right.x +
          pool.sparkVel[p + 1] * scratch.right.y +
          pool.sparkVel[p + 2] * scratch.right.z;
        const vy =
          pool.sparkVel[p] * scratch.up.x +
          pool.sparkVel[p + 1] * scratch.up.y +
          pool.sparkVel[p + 2] * scratch.up.z;
        const angle = Math.atan2(vy, vx);
        const speed = Math.hypot(vx, vy);
        const stretch = Math.min(Math.max(0.55 + speed * 0.1, 0.55), 1.35);
        const twinkle = 0.68 + 0.32 * Math.sin(progress * 38 + pool.sparkPhase[index]);
        const scale = sparkShrink * twinkle;

        scratch.dummy.position.set(
          pool.sparkPos[p],
          pool.sparkPos[p + 1],
          pool.sparkPos[p + 2],
        );
        scratch.tempQuat.setFromAxisAngle(Z_AXIS, angle);
        scratch.dummy.quaternion.copy(camera.quaternion).multiply(scratch.tempQuat);
        scratch.dummy.scale.set(
          pool.sparkBaseLength[index] * stretch * scale,
          pool.sparkWidth[index] * scale,
          1,
        );
        scratch.dummy.updateMatrix();
        sparks.setMatrixAt(index, scratch.dummy.matrix);
      }
      sparks.instanceMatrix.needsUpdate = true;
    }

    // Tumbling shatter shards.
    const shardCount = activeShards.current;
    shards.visible = shardCount > 0;
    if (shardCount > 0) {
      const drag = Math.max(1 - 1.7 * dtSeconds, 0);
      const shrink = progress > 0.5 ? Math.max(1 - (progress - 0.5) / 0.5, 0) : 1;
      for (let index = 0; index < shardCount; index += 1) {
        const p = index * 3;
        pool.shardPos[p] += pool.shardVel[p] * dtSeconds;
        pool.shardPos[p + 1] += pool.shardVel[p + 1] * dtSeconds;
        pool.shardPos[p + 2] += pool.shardVel[p + 2] * dtSeconds;
        pool.shardVel[p] *= drag;
        pool.shardVel[p + 1] = pool.shardVel[p + 1] * drag - 4.8 * dtSeconds;
        pool.shardVel[p + 2] *= drag;

        pool.shardRot[p] += pool.shardSpin[p] * dtSeconds;
        pool.shardRot[p + 1] += pool.shardSpin[p + 1] * dtSeconds;
        pool.shardRot[p + 2] += pool.shardSpin[p + 2] * dtSeconds;

        scratch.dummy.position.set(
          pool.shardPos[p],
          pool.shardPos[p + 1],
          pool.shardPos[p + 2],
        );
        scratch.dummy.rotation.set(
          pool.shardRot[p],
          pool.shardRot[p + 1],
          pool.shardRot[p + 2],
        );
        scratch.dummy.scale.setScalar(pool.shardBaseScale[index] * shrink);
        scratch.dummy.updateMatrix();
        shards.setMatrixAt(index, scratch.dummy.matrix);
      }
      shards.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <mesh ref={shockRef} visible={false} frustumCulled={false} renderOrder={26}>
        <ringGeometry args={[0.78, 1, 40]} />
        <meshBasicMaterial
          ref={shockMatRef}
          transparent
          opacity={0}
          side={DoubleSide}
          blending={AdditiveBlending}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      <instancedMesh
        ref={linesRef}
        args={[undefined, undefined, MAX_SPEED_LINES]}
        visible={false}
        frustumCulled={false}
        renderOrder={27}
      >
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          ref={linesMatRef}
          transparent
          opacity={0}
          side={DoubleSide}
          blending={AdditiveBlending}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>

      <instancedMesh
        ref={shardsRef}
        args={[undefined, undefined, MAX_SHARDS]}
        visible={false}
        frustumCulled={false}
        renderOrder={28}
      >
        <boxGeometry args={[0.085, 0.04, 0.055]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      <instancedMesh
        ref={sparksRef}
        args={[undefined, undefined, MAX_SPARKS]}
        geometry={sparkGeometry}
        visible={false}
        frustumCulled={false}
        renderOrder={29}
      >
        <meshBasicMaterial
          ref={sparksMatRef}
          color="#ffffff"
          transparent
          opacity={0}
          side={DoubleSide}
          blending={AdditiveBlending}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
    </group>
  );
}
