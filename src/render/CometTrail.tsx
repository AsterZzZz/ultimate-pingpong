import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { PlaneGeometry, Vector3 } from 'three';
import type { BufferAttribute, Mesh, ShaderMaterial } from 'three';
import { useEffectiveReducedMotion } from '../app/useReducedMotion';
import type { MatchViewSession } from '../game/matchView';
import {
  COMET_TRAIL,
  createCometHeadMaterial,
  createCometTrailGeometry,
  createCometTrailMaterial,
  getCometTrailDuration,
  writeCometTrailProfile,
} from './cometTrailStyle';
import type { CometTrailProfile } from './cometTrailStyle';

const POINTS = COMET_TRAIL.ribbonPoints;
const CAPACITY = COMET_TRAIL.sampleCapacity;

interface TrailRuntime {
  samplePos: Float32Array;
  sampleTime: Float32Array;
  count: number;
  writeIndex: number;
  trailTime: number;
  lastSampleTime: number;
  active: boolean;
  ribbon: Float32Array;
  smooth: Float32Array;
  lastBallPos: Vector3;
  profile: CometTrailProfile;
}

function createTrailRuntime(): TrailRuntime {
  return {
    samplePos: new Float32Array(CAPACITY * 3),
    sampleTime: new Float32Array(CAPACITY),
    count: 0,
    writeIndex: 0,
    trailTime: 0,
    lastSampleTime: 0,
    active: false,
    ribbon: new Float32Array(POINTS * 3),
    smooth: new Float32Array(POINTS * 3),
    lastBallPos: new Vector3(),
    profile: { visible: false, length: 0, intensity: 0, heat: 0 },
  };
}

function pushTrailSample(
  runtime: TrailRuntime,
  x: number,
  y: number,
  z: number,
  time: number,
): void {
  const index = runtime.writeIndex * 3;
  runtime.samplePos[index] = x;
  runtime.samplePos[index + 1] = y;
  runtime.samplePos[index + 2] = z;
  runtime.sampleTime[runtime.writeIndex] = time;
  runtime.writeIndex = (runtime.writeIndex + 1) % CAPACITY;
  runtime.count = Math.min(runtime.count + 1, CAPACITY);
}

/**
 * [B-02] Flowing comet trail rendered for Smash / heavy-strike balls
 * (`TASK-020D`). Recent ball positions are sampled into a ring buffer and
 * rebuilt into a billboarded, tapered ribbon every frame, so direction changes
 * and bounces curve organically instead of snapping the trail angle. The head
 * glow billboards to the camera. Zero per-frame allocations (preallocated
 * buffers/scratch); history time advances only while the ball moves, so the
 * trail holds its shape during hit-stop freezes; flame time freezes under
 * Reduced Motion.
 */
export function CometTrail({ session }: { session: MatchViewSession }) {
  const sessionRef = useRef(session);
  const trailRef = useRef<Mesh>(null);
  const headRef = useRef<Mesh>(null);
  const runtimeRef = useRef<TrailRuntime>(createTrailRuntime());
  const camera = useThree((state) => state.camera);
  const reducedMotion = useEffectiveReducedMotion();

  const scratch = useRef({
    view: new Vector3(),
    tangent: new Vector3(),
    side: new Vector3(),
    cameraRight: new Vector3(),
  });

  const assets = useMemo(() => {
    const trailGeometry = createCometTrailGeometry(POINTS);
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

  useFrame(({ clock }, delta) => {
    const trail = trailRef.current;
    const head = headRef.current;
    if (!trail || !head) {
      return;
    }

    const runtime = runtimeRef.current;
    const ball = sessionRef.current.engine.state.ball;
    const speed = Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z);
    const profile = writeCometTrailProfile(speed, ball.power, runtime.profile);

    if (!(ball.live && ball.isSmash) || !profile.visible) {
      trail.visible = false;
      head.visible = false;
      runtime.active = false;
      runtime.count = 0;
      return;
    }

    const dtMs = Math.min(Math.max(delta * 1000, 0), COMET_TRAIL.maxFrameDeltaMs);
    const dtSeconds = dtMs / 1000;
    const duration = getCometTrailDuration(profile.length, speed);
    const elapsed = reducedMotion ? 0 : clock.getElapsedTime();
    const bx = ball.pos.x;
    const by = ball.pos.y;
    const bz = ball.pos.z;

    if (!runtime.active) {
      // Start a fresh trail seeded behind the ball along -velocity so the
      // smash reads immediately, even across a hit-stop freeze.
      runtime.active = true;
      runtime.count = 0;
      runtime.writeIndex = 0;
      runtime.trailTime = 0;
      runtime.lastSampleTime = 0;
      const steps = Math.min(
        CAPACITY,
        Math.max(2, Math.ceil(duration / COMET_TRAIL.sampleInterval) + 1),
      );
      for (let step = 0; step < steps; step += 1) {
        const time = -duration * (1 - step / (steps - 1));
        const age = -time;
        pushTrailSample(
          runtime,
          bx - ball.vel.x * age,
          by - ball.vel.y * age,
          bz - ball.vel.z * age,
          time,
        );
      }
      runtime.lastBallPos.set(bx, by, bz);
    } else {
      const moved = Math.hypot(
        bx - runtime.lastBallPos.x,
        by - runtime.lastBallPos.y,
        bz - runtime.lastBallPos.z,
      );
      if (moved > 0.0005) {
        runtime.trailTime += dtSeconds;
        runtime.lastBallPos.set(bx, by, bz);
        if (
          runtime.count === 0 ||
          runtime.trailTime - runtime.lastSampleTime >= COMET_TRAIL.sampleInterval
        ) {
          pushTrailSample(runtime, bx, by, bz, runtime.trailTime);
          runtime.lastSampleTime = runtime.trailTime;
        }
      }
    }

    // Sample the history at evenly spaced ages to build the ribbon centreline.
    const ribbon = runtime.ribbon;
    const oldestIndex = (runtime.writeIndex - runtime.count + CAPACITY * 2) % CAPACITY;
    const newestIndex = (runtime.writeIndex - 1 + CAPACITY) % CAPACITY;
    const oldestTime = runtime.count > 0 ? runtime.sampleTime[oldestIndex] : 0;
    const newestTime = runtime.count > 0 ? runtime.sampleTime[newestIndex] : 0;

    ribbon[0] = bx;
    ribbon[1] = by;
    ribbon[2] = bz;

    for (let point = 1; point < POINTS; point += 1) {
      const targetTime = runtime.trailTime - (point / (POINTS - 1)) * duration;
      const out = point * 3;
      if (runtime.count === 0 || targetTime <= oldestTime) {
        const source = oldestIndex * 3;
        ribbon[out] = runtime.samplePos[source];
        ribbon[out + 1] = runtime.samplePos[source + 1];
        ribbon[out + 2] = runtime.samplePos[source + 2];
        continue;
      }
      if (targetTime >= newestTime) {
        const source = newestIndex * 3;
        ribbon[out] = runtime.samplePos[source];
        ribbon[out + 1] = runtime.samplePos[source + 1];
        ribbon[out + 2] = runtime.samplePos[source + 2];
        continue;
      }

      let lowerIndex = oldestIndex;
      let upperIndex = oldestIndex;
      let lowerTime = oldestTime;
      let upperTime = newestTime;
      for (let k = 0; k < runtime.count - 1; k += 1) {
        const aIndex = (oldestIndex + k) % CAPACITY;
        const bIndex = (oldestIndex + k + 1) % CAPACITY;
        if (runtime.sampleTime[aIndex] <= targetTime && targetTime <= runtime.sampleTime[bIndex]) {
          lowerIndex = aIndex;
          upperIndex = bIndex;
          lowerTime = runtime.sampleTime[aIndex];
          upperTime = runtime.sampleTime[bIndex];
          break;
        }
      }
      const span = Math.max(upperTime - lowerTime, 1e-5);
      const mix = Math.min(Math.max((targetTime - lowerTime) / span, 0), 1);
      const a = lowerIndex * 3;
      const b = upperIndex * 3;
      ribbon[out] = runtime.samplePos[a] + (runtime.samplePos[b] - runtime.samplePos[a]) * mix;
      ribbon[out + 1] =
        runtime.samplePos[a + 1] +
        (runtime.samplePos[b + 1] - runtime.samplePos[a + 1]) * mix;
      ribbon[out + 2] =
        runtime.samplePos[a + 2] +
        (runtime.samplePos[b + 2] - runtime.samplePos[a + 2]) * mix;
    }

    // Smooth interior points to round off bounce corners into flowing bends.
    for (let pass = 0; pass < 2; pass += 1) {
      const source = pass === 0 ? ribbon : runtime.smooth;
      const target = pass === 0 ? runtime.smooth : ribbon;
      target[0] = source[0];
      target[1] = source[1];
      target[2] = source[2];
      const tail = (POINTS - 1) * 3;
      target[tail] = source[tail];
      target[tail + 1] = source[tail + 1];
      target[tail + 2] = source[tail + 2];
      for (let point = 1; point < POINTS - 1; point += 1) {
        const index = point * 3;
        target[index] =
          source[index] * 0.5 +
          (source[index - 3] + source[index + 3]) * 0.25;
        target[index + 1] =
          source[index + 1] * 0.5 +
          (source[index - 2] + source[index + 4]) * 0.25;
        target[index + 2] =
          source[index + 2] * 0.5 +
          (source[index - 1] + source[index + 5]) * 0.25;
      }
    }

    // Build camera-facing left/right ribbon vertices with a tapered width.
    const geometry = trail.geometry;
    const positionAttribute = geometry.getAttribute('position') as BufferAttribute;
    const positions = positionAttribute.array as Float32Array;
    const { view, tangent, side, cameraRight } = scratch.current;
    view.set(
      camera.position.x - bx,
      camera.position.y - by,
      camera.position.z - bz,
    );
    if (view.lengthSq() < 1e-6) {
      view.set(0, 0, 1);
    } else {
      view.normalize();
    }
    cameraRight.set(1, 0, 0).applyQuaternion(camera.quaternion);

    for (let point = 0; point < POINTS; point += 1) {
      const index = point * 3;
      const prev = point > 0 ? index - 3 : index;
      const next = point < POINTS - 1 ? index + 3 : index;
      tangent.set(
        ribbon[next] - ribbon[prev],
        ribbon[next + 1] - ribbon[prev + 1],
        ribbon[next + 2] - ribbon[prev + 2],
      );
      if (tangent.lengthSq() < 1e-8) {
        tangent.copy(cameraRight);
      } else {
        tangent.normalize();
      }
      side.crossVectors(tangent, view);
      if (side.lengthSq() < 1e-5) {
        side.copy(cameraRight);
      } else {
        side.normalize();
      }

      const u = point / (POINTS - 1);
      const swell = u < 0.18 ? 0.55 + 0.45 * (u / 0.18) : 1;
      const taper = Math.pow(1 - u, 0.72);
      const flicker = reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(elapsed * 9 + u * 8);
      const halfWidth =
        COMET_TRAIL.width * 0.5 * swell * taper * flicker;

      const out = point * 2 * 3;
      positions[out] = ribbon[index] - side.x * halfWidth;
      positions[out + 1] = ribbon[index + 1] - side.y * halfWidth;
      positions[out + 2] = ribbon[index + 2] - side.z * halfWidth;
      positions[out + 3] = ribbon[index] + side.x * halfWidth;
      positions[out + 4] = ribbon[index + 1] + side.y * halfWidth;
      positions[out + 5] = ribbon[index + 2] + side.z * halfWidth;
    }
    positionAttribute.needsUpdate = true;

    trail.visible = true;
    const trailMaterial = trail.material as ShaderMaterial;
    trailMaterial.uniforms.uTime.value = elapsed;
    trailMaterial.uniforms.uOpacity.value = profile.intensity;
    trailMaterial.uniforms.uHeat.value = profile.heat;

    head.visible = true;
    head.position.set(bx, by, bz);
    head.quaternion.copy(camera.quaternion);
    const speedFactor = Math.min(Math.max(speed / COMET_TRAIL.fullSpeed, 0), 1);
    const flicker = reducedMotion ? 1 : 0.94 + 0.08 * Math.sin(elapsed * 13);
    const headScale =
      COMET_TRAIL.headSize * (0.85 + 0.25 * speedFactor) * flicker;
    head.scale.setScalar(headScale);
    const headMaterial = head.material as ShaderMaterial;
    headMaterial.uniforms.uTime.value = elapsed;
    headMaterial.uniforms.uOpacity.value =
      profile.intensity * COMET_TRAIL.headIntensity;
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
