import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Raycaster, Vector2 } from 'three';
import { raycastAimTarget } from '../game/aim';
import type { OnlineMatchSession } from '../net/onlineMatchSession';
import type { RoomClient } from '../net/roomClient';
import { useUiStore } from './store';

function isInteractiveTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.closest('button, input, textarea, select, a') !== null
  );
}

/**
 * Online input adapter (`TASK-029`): same mouse/keyboard controls as
 * `MatchInput`, but aim/swing/smash commands go through the local-prediction
 * `OnlineMatchSession` to the room server, and Esc/P toggles the authoritative
 * online pause via `pauseRequest`.
 */
export function OnlineMatchInput({
  client,
  session,
}: {
  client: RoomClient;
  session: OnlineMatchSession;
}) {
  const camera = useThree((state) => state.camera);
  const domElement = useThree((state) => state.gl.domElement);

  useEffect(() => {
    return useUiStore.subscribe((state, previous) => {
      if (state.screen !== 'match' || state.matchMode !== 'online') {
        return;
      }
      const interrupted =
        (!previous.debugFly && state.debugFly) ||
        (!previous.paused && state.paused) ||
        (!previous.contextLost && state.contextLost);
      if (interrupted) {
        session.queuePlayerCommand({ type: 'smashUp', atTick: 0 });
      }
    });
  }, [session]);

  useEffect(() => {
    const raycaster = new Raycaster();
    const ndc = new Vector2();

    const gameplayActive = (): boolean => {
      const ui = useUiStore.getState();
      return (
        ui.screen === 'match' &&
        ui.matchMode === 'online' &&
        !ui.paused &&
        !ui.contextLost &&
        !ui.debugFly &&
        ui.phase !== 'matchEnd' &&
        client.status === 'connected' &&
        client.room?.phase === 'playing' &&
        Boolean(client.joined)
      );
    };

    const onPointerMove = (event: PointerEvent) => {
      const ui = useUiStore.getState();
      if (!gameplayActive() || ui.impactActive) {
        return;
      }
      const ownSide = client.joined?.side;
      if (!ownSide) {
        return;
      }
      const rect = domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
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
        ownSide,
      );
      if (target) {
        session.setAim(target);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!gameplayActive()) {
        return;
      }
      if (event.button === 0) {
        session.queuePlayerCommand({ type: 'swingDown', atTick: 0 });
      } else if (event.button === 2) {
        event.preventDefault();
        session.queuePlayerCommand({ type: 'smashDown', atTick: 0 });
      }
    };

    const releaseSmash = (): void => {
      const ui = useUiStore.getState();
      if (
        ui.screen !== 'match' ||
        ui.matchMode !== 'online' ||
        ui.debugFly ||
        ui.contextLost
      ) {
        return;
      }
      session.queuePlayerCommand({ type: 'smashUp', atTick: 0 });
    };

    const onPointerUp = (event: PointerEvent) => {
      if (event.button === 2) {
        releaseSmash();
      }
    };

    const onPointerCancel = () => {
      releaseSmash();
    };

    const onContextMenu = (event: MouseEvent) => {
      if (gameplayActive()) {
        event.preventDefault();
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const ui = useUiStore.getState();
      if (
        ui.screen !== 'match' ||
        ui.matchMode !== 'online' ||
        ui.debugFly ||
        ui.contextLost
      ) {
        return;
      }

      if (event.code === 'Escape' || event.code === 'KeyP') {
        if (
          !event.repeat &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey &&
          ui.phase !== 'matchEnd' &&
          client.status === 'connected' &&
          client.room?.phase === 'playing'
        ) {
          event.preventDefault();
          releaseSmash();
          client.requestPause(!ui.paused);
        }
        return;
      }

      if (
        !gameplayActive() ||
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isInteractiveTarget(event.target)
      ) {
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        session.queuePlayerCommand({ type: 'swingDown', atTick: 0 });
      } else if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
        event.preventDefault();
        session.queuePlayerCommand({ type: 'smashDown', atTick: 0 });
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== 'ShiftLeft' && event.code !== 'ShiftRight') {
        return;
      }
      releaseSmash();
    };

    const onBlur = () => {
      releaseSmash();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        releaseSmash();
      }
    };

    domElement.addEventListener('pointermove', onPointerMove);
    domElement.addEventListener('pointerdown', onPointerDown);
    domElement.addEventListener('contextmenu', onContextMenu);
    globalThis.addEventListener('pointerup', onPointerUp);
    globalThis.addEventListener('pointercancel', onPointerCancel);
    globalThis.addEventListener('keydown', onKeyDown);
    globalThis.addEventListener('keyup', onKeyUp);
    globalThis.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      domElement.removeEventListener('pointermove', onPointerMove);
      domElement.removeEventListener('pointerdown', onPointerDown);
      domElement.removeEventListener('contextmenu', onContextMenu);
      globalThis.removeEventListener('pointerup', onPointerUp);
      globalThis.removeEventListener('pointercancel', onPointerCancel);
      globalThis.removeEventListener('keydown', onKeyDown);
      globalThis.removeEventListener('keyup', onKeyUp);
      globalThis.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [camera, domElement, session, client]);

  return null;
}
