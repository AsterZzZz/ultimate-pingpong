import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, MeshBasicMaterial, MeshToonMaterial, Object3D } from 'three';
import type { InstancedMesh } from 'three';
import { useUiStore } from '../app/store';
import { createRngState, nextRandom } from '../game/rng';
import { TABLE } from '../game/tuning';
import { getSurfaceTextures } from './textures';
import { getToonRamp, INK, PAPER } from './toon';
import { applyGrassWindShader, applyNetWindShader, getWindUniforms } from './wind';

const tableWidth = TABLE.halfWidth * 2;
const tableLength = TABLE.halfLength * 2;
const groundY = TABLE.floorY;
const lineY = TABLE.topY + 0.004;
const lineHeight = 0.008;
const netWidth = tableWidth + 0.22;
const netPostX = tableWidth / 2 + 0.11;
const netPostHeight = TABLE.netHeight + 0.08;
const TUFT_HEIGHT = 0.34;
const FLOWER_HEIGHT = 0.16;

const LINE_COLOR = '#fbf7ea';
const GRASS_TONES = ['#3f8f45', '#55a95b', '#6dbe6c'];

interface FieldInstance {
  x: number;
  z: number;
  scale: number;
  rotation: number;
  tone: number;
}

function createFieldInstances(
  count: number,
  seed: number,
  minRadius: number,
  maxRadius: number,
): FieldInstance[] {
  let rngState = createRngState(seed);
  const items: FieldInstance[] = [];
  let guard = 0;

  while (items.length < count && guard < count * 20) {
    guard += 1;
    const a = nextRandom(rngState);
    rngState = a.state;
    const b = nextRandom(rngState);
    rngState = b.state;
    const c = nextRandom(rngState);
    rngState = c.state;

    const angle = a.value * Math.PI * 2;
    const radius = minRadius + b.value * (maxRadius - minRadius);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius * 0.95;

    // Keep the table, legs, and strike-plane rackets clear.
    if (Math.abs(x) < 2.1 && Math.abs(z) < 2.8) {
      continue;
    }

    items.push({
      x,
      z,
      scale: 0.72 + c.value * 0.85,
      rotation: a.value * Math.PI * 2,
      tone: Math.min(2, Math.floor(b.value * 3)),
    });
  }

  return items;
}

const HILLS: { position: [number, number, number]; scale: [number, number, number]; color: string }[] = [
  { position: [15, groundY, -8], scale: [7, 3.2, 7], color: '#4f9b55' },
  { position: [21, groundY, 3], scale: [9, 4.2, 8], color: '#3f8a4b' },
  { position: [13, groundY, 10], scale: [6, 2.4, 6], color: '#67b56a' },
  { position: [3, groundY, -19], scale: [8, 2.8, 6], color: '#4f9b55' },
  { position: [-2, groundY, 20], scale: [9, 3.1, 7], color: '#3f8a4b' },
  { position: [27, groundY, -11], scale: [10, 4.8, 9], color: '#3f8a4b' },
];

const CLOUDS: { position: [number, number, number]; scale: number }[] = [
  { position: [17, 7.5, -11], scale: 1 },
  { position: [23, 8.6, 5], scale: 1.25 },
  { position: [11, 8.2, 13], scale: 0.9 },
  { position: [31, 9.4, -3], scale: 1.4 },
];

const NET_STRIPS = Array.from({ length: 21 }, (_, index) => {
  const span = tableWidth + 0.2;
  return -span / 2 + (index / 20) * span;
});

/** [B-01] Grassland arena, green table, white lines, white net, toon lighting. */
export function Arena() {
  const ramp = getToonRamp();
  // TASK-018: cached procedural surface textures, tiered by quality setting.
  const quality = useUiStore((state) => state.quality);
  const textures = getSurfaceTextures(quality);
  const tuftRef = useRef<InstancedMesh>(null);
  const flowerRef = useRef<InstancedMesh>(null);
  const tufts = useMemo(() => createFieldInstances(170, 20261220, 2.2, 12.5), []);
  const flowers = useMemo(() => createFieldInstances(46, 77123, 2.5, 9.5), []);

  // TASK-019: wind-shader grass/foliage sway and subtle net flutter, driven by
  // the shared wind uniforms updated once per frame in WindAmbient.
  const windUniforms = getWindUniforms();
  const tuftMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: '#ffffff', gradientMap: ramp });
    applyGrassWindShader(material, windUniforms, TUFT_HEIGHT);
    return material;
  }, [ramp, windUniforms]);
  const flowerMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: '#ffffff', gradientMap: ramp });
    applyGrassWindShader(material, windUniforms, FLOWER_HEIGHT);
    return material;
  }, [ramp, windUniforms]);
  const netStripMaterial = useMemo(() => {
    const material = new MeshBasicMaterial({
      color: PAPER,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    applyNetWindShader(material, windUniforms, 'strip', TABLE.netHeight);
    return material;
  }, [windUniforms]);
  const netTapeMaterial = useMemo(() => {
    const material = new MeshToonMaterial({ color: PAPER, gradientMap: ramp });
    applyNetWindShader(material, windUniforms, 'tape', TABLE.netHeight);
    return material;
  }, [ramp, windUniforms]);

  useLayoutEffect(() => {
    const dummy = new Object3D();

    const tuftMesh = tuftRef.current;
    if (tuftMesh) {
      tufts.forEach((tuft, index) => {
        dummy.position.set(tuft.x, groundY + 0.15 * tuft.scale, tuft.z);
        dummy.rotation.set(0, tuft.rotation, Math.sin(tuft.rotation) * 0.18);
        dummy.scale.set(tuft.scale, tuft.scale, tuft.scale);
        dummy.updateMatrix();
        tuftMesh.setMatrixAt(index, dummy.matrix);
        tuftMesh.setColorAt(index, new Color(GRASS_TONES[tuft.tone]));
      });
      tuftMesh.instanceMatrix.needsUpdate = true;
      if (tuftMesh.instanceColor) {
        tuftMesh.instanceColor.needsUpdate = true;
      }
    }

    const flowerMesh = flowerRef.current;
    if (flowerMesh) {
      flowers.forEach((flower, index) => {
        dummy.position.set(flower.x, groundY + 0.1, flower.z);
        dummy.rotation.set(0, flower.rotation, 0);
        dummy.scale.setScalar(0.75 + flower.scale * 0.45);
        dummy.updateMatrix();
        flowerMesh.setMatrixAt(index, dummy.matrix);
        flowerMesh.setColorAt(
          index,
          new Color(flower.tone === 0 ? '#fff6d8' : flower.tone === 1 ? '#ffd447' : '#ffb8c8'),
        );
      });
      flowerMesh.instanceMatrix.needsUpdate = true;
      if (flowerMesh.instanceColor) {
        flowerMesh.instanceColor.needsUpdate = true;
      }
    }
  }, [flowers, tufts]);

  return (
    <>
      <color attach="background" args={['#a6d8ee']} />
      <fog attach="fog" args={['#a6d8ee', 15, 34]} />
      <ambientLight intensity={0.38} />
      <hemisphereLight color="#e6f7ff" groundColor="#3f7a44" intensity={0.78} />
      <directionalLight position={[6, 9, 4]} intensity={1.95} color="#fff4dd" />

      {/* Grassland field (TASK-018: procedural grass speckle/patches) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, groundY, 0]}>
        <circleGeometry args={[36, 48]} />
        <meshToonMaterial color="#62b967" gradientMap={ramp} map={textures.grassField} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-2.6, groundY + 0.003, 2.8]}>
        <circleGeometry args={[4.4, 32]} />
        <meshToonMaterial color="#6dc472" gradientMap={ramp} map={textures.grassPatch} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[3.4, groundY + 0.004, -2.4]}>
        <circleGeometry args={[5.0, 32]} />
        <meshToonMaterial color="#58ae5e" gradientMap={ramp} map={textures.grassPatch} />
      </mesh>

      <instancedMesh
        ref={tuftRef}
        args={[undefined, undefined, tufts.length]}
        material={tuftMaterial}
      >
        <coneGeometry args={[0.075, TUFT_HEIGHT, 4]} />
      </instancedMesh>
      <instancedMesh
        ref={flowerRef}
        args={[undefined, undefined, flowers.length]}
        material={flowerMaterial}
      >
        <coneGeometry args={[0.05, FLOWER_HEIGHT, 5]} />
      </instancedMesh>

      {HILLS.map((hill, index) => (
        <mesh
          key={`hill-${index}`}
          position={hill.position}
          scale={hill.scale}
        >
          <sphereGeometry args={[1, 12, 8]} />
          <meshToonMaterial color={hill.color} gradientMap={ramp} />
        </mesh>
      ))}

      {CLOUDS.map((cloud, index) => (
        <group key={`cloud-${index}`} position={cloud.position} scale={cloud.scale}>
          <mesh position={[-0.65, 0, 0]}>
            <sphereGeometry args={[0.72, 10, 8]} />
            <meshToonMaterial color="#ffffff" gradientMap={ramp} />
          </mesh>
          <mesh position={[0, 0.18, 0]}>
            <sphereGeometry args={[0.95, 10, 8]} />
            <meshToonMaterial color="#ffffff" gradientMap={ramp} />
          </mesh>
          <mesh position={[0.75, 0, 0]}>
            <sphereGeometry args={[0.65, 10, 8]} />
            <meshToonMaterial color="#ffffff" gradientMap={ramp} />
          </mesh>
        </group>
      ))}

      {/* Table ground shadow */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, groundY + 0.008, 0]}
        scale={[1.25, 1.8, 1]}
      >
        <circleGeometry args={[1.35, 36]} />
        <meshBasicMaterial color={INK} transparent opacity={0.22} depthWrite={false} />
      </mesh>

      {/* Table legs */}
      {[-1, 1].map((xSign) =>
        [-1, 1].map((zSign) => (
          <mesh
            key={`leg-${xSign}-${zSign}`}
            position={[
              xSign * 0.68,
              (TABLE.topY - TABLE.thickness + groundY) / 2,
              zSign * 1.16,
            ]}
          >
            <boxGeometry args={[0.09, Math.abs(groundY) - TABLE.thickness, 0.09]} />
            <meshToonMaterial color="#2e4a7f" gradientMap={ramp} map={textures.grainLeg} />
          </mesh>
        )),
      )}

      {/* Green table body + darker apron (TASK-018: felt weave / grain) */}
      <mesh position={[0, -TABLE.thickness / 2, 0]}>
        <boxGeometry args={[tableWidth, TABLE.thickness, tableLength]} />
        <meshToonMaterial color="#22965d" gradientMap={ramp} map={textures.felt} />
      </mesh>
      <mesh position={[0, -TABLE.thickness - 0.035, 0]}>
        <boxGeometry args={[tableWidth - 0.12, 0.07, tableLength - 0.12]} />
        <meshToonMaterial color="#167347" gradientMap={ramp} map={textures.grainApron} />
      </mesh>

      {/* White table lines */}
      {[-1, 1].map((sign) => (
        <mesh
          key={`long-line-${sign}`}
          position={[sign * (TABLE.halfWidth - 0.0225), lineY, 0]}
        >
          <boxGeometry args={[0.045, lineHeight, tableLength]} />
          <meshBasicMaterial color={LINE_COLOR} />
        </mesh>
      ))}
      {[-1, 1].map((sign) => (
        <mesh
          key={`short-line-${sign}`}
          position={[0, lineY, sign * (TABLE.halfLength - 0.0225)]}
        >
          <boxGeometry args={[tableWidth, lineHeight, 0.045]} />
          <meshBasicMaterial color={LINE_COLOR} />
        </mesh>
      ))}
      <mesh position={[0, lineY, 0]}>
        <boxGeometry args={[0.028, lineHeight, tableLength]} />
        <meshBasicMaterial color={LINE_COLOR} />
      </mesh>

      {/* White net with posts and top tape */}
      <group>
        {[-1, 1].map((sign) => (
          <mesh
            key={`net-post-${sign}`}
            position={[sign * netPostX, netPostHeight / 2, 0]}
          >
            <cylinderGeometry args={[0.024, 0.024, netPostHeight, 10]} />
            <meshToonMaterial color={PAPER} gradientMap={ramp} />
          </mesh>
        ))}
        <mesh position={[0, TABLE.netHeight + 0.014, 0]} material={netTapeMaterial}>
          <boxGeometry args={[netWidth + 0.06, 0.032, 0.04, 18, 1, 1]} />
        </mesh>
        {NET_STRIPS.map((x, index) => (
          <mesh
            key={`net-v-${index}`}
            position={[x, TABLE.netHeight / 2, 0]}
            material={netStripMaterial}
          >
            <boxGeometry args={[0.007, TABLE.netHeight, 0.006, 1, 4, 1]} />
          </mesh>
        ))}
        {[0.28, 0.62].map((ratio) => (
          <mesh key={`net-h-${ratio}`} position={[0, TABLE.netHeight * ratio, 0]}>
            <boxGeometry args={[tableWidth + 0.2, 0.007, 0.006]} />
            <meshBasicMaterial
              color={PAPER}
              transparent
              opacity={0.8}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
    </>
  );
}
