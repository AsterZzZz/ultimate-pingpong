import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { AdditiveBlending, Color, DoubleSide } from 'three';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
import type { MatchSession } from '../game/matchSession';
import { TABLE } from '../game/tuning';
import { INK } from '../render/toon';
import { useUiStore } from './store';
import type { ImpactDirector } from './timeController';

const PRE_TICKS = 14;
const FADE_END_TICKS = -18;
const GAP = 0.18;
const HORIZONTAL_LENGTH = 1.25;
const VERTICAL_LENGTH = 1.0;
const CORE_THICKNESS = 0.05;
const GLOW_THICKNESS = 0.2;
const INK_THICKNESS = 0.11;
const INK_LENGTH_PAD = 0.03;

/** HDR gold for bloom; normal scene colors stay below the bloom threshold. */
const CORE_COLOR = new Color().setRGB(2.8, 2.0, 0.45);
const GLOW_COLOR = new Color().setRGB(0.95, 0.58, 0.12);

const DIRECTIONS = [
  { x: 1, y: 0, horizontal: true },
  { x: -1, y: 0, horizontal: true },
  { x: 0, y: 1, horizontal: false },
  { x: 0, y: -1, horizontal: false },
] as const;

/**
 * [B-08] Golden timing flash from the ball.
 * - Last 14 ticks before idealSwingTick: faint streak ramp-in.
 * - At idealSwingTick (±2 ticks): bright HDR vertical + horizontal flare.
 * - Fades out by tick -18, before physical contact at -30.
 * - Four bars with a clear centre gap leave the ball visible.
 * - Ink-backed bars keep the cross readable over bright sky/grass (TASK-011).
 * - Billboarded to the camera; bloom is driven by Effects.tsx.
 * - Hidden while paused or during an active impact sequence (hit-stop / slomo).
 */
export function TimingFlash({
  session,
  director,
}: {
  session: MatchSession;
  director: ImpactDirector;
}) {
  const sessionRef = useRef(session);
  const groupRef = useRef<Group>(null);
  const inkRefs = useRef<Array<Mesh | null>>([]);
  const inkMatRefs = useRef<Array<MeshBasicMaterial | null>>([]);
  const coreRefs = useRef<Array<Mesh | null>>([]);
  const glowRefs = useRef<Array<Mesh | null>>([]);
  const coreMatRefs = useRef<Array<MeshBasicMaterial | null>>([]);
  const glowMatRefs = useRef<Array<MeshBasicMaterial | null>>([]);
  const camera = useThree((state) => state.camera);

  useFrame(() => {
    const group = groupRef.current;
    if (!group) {
      return;
    }

    const ui = useUiStore.getState();
    if (ui.paused || ui.screen !== 'match' || director.active || !ui.timingFlash) {
      group.visible = false;
      return;
    }

    const activeSession = sessionRef.current;
    const player = activeSession.player;
    const state = activeSession.engine.state;
    const ideal = player.idealSwingTick;

    let intensity = 0;
    let lengthFactor = 0.62;

    if (player.timingCueVisible && ideal !== null) {
      const ticksLeft = ideal - state.tick;

      if (ticksLeft > 0 && ticksLeft <= PRE_TICKS) {
        const ramp = 1 - ticksLeft / PRE_TICKS;
        intensity = 0.46 * ramp * ramp;
        lengthFactor = 0.62 + 0.38 * ramp;
      } else if (ticksLeft <= 0 && ticksLeft >= FADE_END_TICKS) {
        if (ticksLeft >= -2) {
          intensity = 1;
          lengthFactor = 1;
        } else {
          const fadeSpan = Math.abs(FADE_END_TICKS) - 2;
          const fade = Math.min(
            Math.max(1 - (Math.abs(ticksLeft) - 2) / fadeSpan, 0),
            1,
          );
          intensity = fade * fade;
          lengthFactor = 0.82 + 0.18 * fade;
        }
      }
    }

    const visible = intensity > 0.01;
    group.visible = visible;
    if (!visible) {
      return;
    }

    const ball = state.ball.pos;
    group.position.set(ball.x, Math.max(ball.y, TABLE.ballRadius), ball.z);
    group.quaternion.copy(camera.quaternion);

    const coreOpacity = Math.min(intensity, 1);
    const glowOpacity = Math.min(intensity * 0.36, 1);
    const inkOpacity = Math.min(intensity * 0.55, 0.6);

    DIRECTIONS.forEach((direction, index) => {
      const length =
        (direction.horizontal ? HORIZONTAL_LENGTH : VERTICAL_LENGTH) * lengthFactor;
      const offset = GAP + length / 2;

      const ink = inkRefs.current[index];
      const core = coreRefs.current[index];
      const glow = glowRefs.current[index];
      if (ink) {
        const inkLength = length + INK_LENGTH_PAD;
        const inkOffset = GAP + inkLength / 2;
        ink.position.set(direction.x * inkOffset, direction.y * inkOffset, -0.002);
        ink.scale.set(
          direction.horizontal ? inkLength : INK_THICKNESS,
          direction.horizontal ? INK_THICKNESS : inkLength,
          1,
        );
      }
      if (core) {
        core.position.set(direction.x * offset, direction.y * offset, 0);
        core.scale.set(
          direction.horizontal ? length : CORE_THICKNESS,
          direction.horizontal ? CORE_THICKNESS : length,
          1,
        );
      }
      if (glow) {
        glow.position.set(direction.x * offset, direction.y * offset, -0.001);
        glow.scale.set(
          direction.horizontal ? length : GLOW_THICKNESS,
          direction.horizontal ? GLOW_THICKNESS : length,
          1,
        );
      }

      const inkMaterial = inkMatRefs.current[index];
      const coreMaterial = coreMatRefs.current[index];
      const glowMaterial = glowMatRefs.current[index];
      if (inkMaterial) {
        inkMaterial.opacity = inkOpacity;
      }
      if (coreMaterial) {
        coreMaterial.opacity = coreOpacity;
      }
      if (glowMaterial) {
        glowMaterial.opacity = glowOpacity;
      }
    });
  });

  return (
    <group ref={groupRef} visible={false}>
      {DIRECTIONS.map((_, index) => (
        <group key={index}>
          <mesh
            ref={(element) => {
              inkRefs.current[index] = element;
            }}
            frustumCulled={false}
            renderOrder={29}
          >
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial
              ref={(material) => {
                inkMatRefs.current[index] = material;
              }}
              color={INK}
              side={DoubleSide}
              transparent
              opacity={0}
              depthTest={false}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <mesh
            ref={(element) => {
              glowRefs.current[index] = element;
            }}
            frustumCulled={false}
            renderOrder={30}
          >
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial
              ref={(material) => {
                glowMatRefs.current[index] = material;
              }}
              color={GLOW_COLOR}
              side={DoubleSide}
              transparent
              opacity={0}
              blending={AdditiveBlending}
              depthTest={false}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <mesh
            ref={(element) => {
              coreRefs.current[index] = element;
            }}
            frustumCulled={false}
            renderOrder={31}
          >
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial
              ref={(material) => {
                coreMatRefs.current[index] = material;
              }}
              color={CORE_COLOR}
              side={DoubleSide}
              transparent
              opacity={0}
              blending={AdditiveBlending}
              depthTest={false}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}
