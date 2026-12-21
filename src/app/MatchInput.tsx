import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Raycaster, Vector2 } from 'three';
import { raycastAimTarget } from '../game/aim';
import type { MatchSession } from '../game/matchSession';
import { useUiStore } from './store';

function isInteractiveTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.closest('button, input, textarea, select, a') !== null
  );
}

/**
 * Live mouse + keyboard adapter.
 * - Mouse move: camera ray → reticle plane → clamped aim target.
 * - LMB / Space: tick-stamped Return swing.
 * - RMB / Shift: tick-stamped Smash hold/release.
 * - Esc / P: pause toggle.
 * - Window blur / hidden tab: releases a held smash and auto-pauses
 *   (deferred while an impact sequence is active).
 * - TASK-023: all gameplay input is suppressed while debug free-fly owns the
 *   camera; entering it releases a held Smash so no charge sticks across modes.
 */
export function MatchInput({ session }: { session: MatchSession }) {
  const camera = useThree((state) => state.camera);
  const domElement = useThree((state) => state.gl.domElement);
  const debugFly = useUiStore((state) => state.debugFly);

  useEffect(() => {
    if (!debugFly || useUiStore.getState().screen !== 'match') {
      return;
    }
    session.queuePlayerCommand({ type: 'smashUp', atTick: session.nextTick });
  }, [debugFly, session]);

  useEffect(() => {
    const raycaster = new Raycaster();
    const ndc = new Vector2();

    const gameplayActive = (): boolean => {
      const ui = useUiStore.getState();
      return (
        ui.screen === 'match' &&
        !ui.paused &&
        !ui.debugFly &&
        ui.phase !== 'matchEnd'
      );
    };

    const onPointerMove = (event: PointerEvent) => {
      const ui = useUiStore.getState();
      if (
        !gameplayActive() ||
        ui.impactActive ||
        session.engine.state.phase === 'matchEnd'
      ) {
        // Keep the reticle stable while impact cutaways move the camera
        // (raycasting uses the current camera pose), but allow aiming during
        // ready/point/idle so the racket keeps following the cursor.
        return;
      }

      const rect = domElement.getBoundingClientRect();
      const nx = (event.clientX - rect.left) / rect.width;
      const ny = (event.clientY - rect.top) / rect.height;
      if (nx < 0 || nx > 1 || ny < 0 || ny > 1) {
        return;
      }

      ndc.set(nx * 2 - 1, -(ny * 2 - 1));
      raycaster.setFromCamera(ndc, camera);
      const target = raycastAimTarget(
        raycaster.ray.origin,
        raycaster.ray.direction,
        'player',
      );
      if (target) {
        session.player.setAim(target);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!gameplayActive()) {
        return;
      }

      const tick = session.nextTick;
      if (event.button === 0) {
        session.queuePlayerCommand({ type: 'swingDown', atTick: tick });
      } else if (event.button === 2) {
        event.preventDefault();
        session.queuePlayerCommand({ type: 'smashDown', atTick: tick });
      }
    };

    const onPointerUp = (event: PointerEvent) => {
      if (event.button !== 2 || !gameplayActive()) {
        return;
      }
      session.queuePlayerCommand({ type: 'smashUp', atTick: session.nextTick });
    };

    const onContextMenu = (event: MouseEvent) => {
      if (gameplayActive()) {
        event.preventDefault();
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const ui = useUiStore.getState();
      if (ui.screen !== 'match' || ui.debugFly) {
        return;
      }

      if (event.code === 'Escape' || event.code === 'KeyP') {
        if (ui.phase !== 'matchEnd') {
          event.preventDefault();
          ui.togglePause();
        }
        return;
      }

      if (!gameplayActive() || event.repeat || isInteractiveTarget(event.target)) {
        return;
      }

      const tick = session.nextTick;
      if (event.code === 'Space') {
        event.preventDefault();
        session.queuePlayerCommand({ type: 'swingDown', atTick: tick });
      } else if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
        event.preventDefault();
        session.queuePlayerCommand({ type: 'smashDown', atTick: tick });
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== 'ShiftLeft' && event.code !== 'ShiftRight') {
        return;
      }
      if (!gameplayActive()) {
        return;
      }
      session.queuePlayerCommand({ type: 'smashUp', atTick: session.nextTick });
    };

    const pauseForFocusLoss = () => {
      const ui = useUiStore.getState();
      if (
        ui.screen !== 'match' ||
        ui.paused ||
        ui.debugFly ||
        ui.phase === 'matchEnd' ||
        session.engine.state.phase === 'matchEnd'
      ) {
        return;
      }
      session.queuePlayerCommand({ type: 'smashUp', atTick: session.nextTick });
      // A pause requested during an impact sequence is deferred by the store
      // until the sequence ends; avoid cancelling an existing request.
      if (!ui.pauseRequested) {
        ui.togglePause();
      }
    };

    const onBlur = () => pauseForFocusLoss();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        pauseForFocusLoss();
      }
    };

    domElement.addEventListener('pointermove', onPointerMove);
    domElement.addEventListener('pointerdown', onPointerDown);
    domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      domElement.removeEventListener('pointermove', onPointerMove);
      domElement.removeEventListener('pointerdown', onPointerDown);
      domElement.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [camera, domElement, session]);

  return null;
}
