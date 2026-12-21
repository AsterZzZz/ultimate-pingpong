import { useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { FreeFlyCamera } from '../render/freeFlyCamera';
import { FLY_KEY_BINDINGS } from '../render/freeFlyCamera';
import { useUiStore } from './store';

const TOGGLE_CODES = new Set(['F3', 'Backquote']);
const MAX_MOUSE_DELTA = 250;

function clampMouseDelta(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(Math.max(value, -MAX_MOUSE_DELTA), MAX_MOUSE_DELTA);
}

function requestPointerLock(element: HTMLElement): void {
  if (document.pointerLockElement === element) {
    return;
  }
  try {
    const request = element.requestPointerLock() as unknown as
      | Promise<void>
      | undefined;
    if (request && typeof request.catch === 'function') {
      request.catch(() => {
        // Pointer lock can be denied (embedded/headless contexts); the
        // drag-to-look fallback in this component still works.
      });
    }
  } catch {
    // Older browsers throw synchronously when pointer lock is unavailable.
  }
}

function exitPointerLock(element: HTMLElement): void {
  if (document.pointerLockElement === element) {
    document.exitPointerLock();
  }
}

/**
 * [B-05] Debug free-fly input (TASK-023). F3 (or Backquote) toggles the
 * detached camera, capturing the pointer for mouse look; WASD/Space/E/C/Q
 * move and Shift boosts. Escape or releasing pointer lock exits. Listens only
 * to DOM input and feeds the pure `FreeFlyCamera`; never touches simulation.
 */
export function DebugFlyInput({ fly }: { fly: FreeFlyCamera }) {
  const domElement = useThree((state) => state.gl.domElement);
  const debugFly = useUiStore((state) => state.debugFly);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const hadPointerLock = useRef(false);

  const contextLost = useUiStore((state) => state.contextLost);

  // TASK-015: drop held flight keys if the rendering context is lost so the
  // camera does not drift when it freezes.
  useEffect(() => {
    if (contextLost) {
      fly.releaseAll();
      drag.current = null;
    }
  }, [contextLost, fly]);

  // Mode transitions: clear held keys and capture/release the pointer.
  useEffect(() => {
    fly.releaseAll();
    drag.current = null;
    if (debugFly) {
      const active = document.activeElement;
      if (active instanceof HTMLElement) {
        active.blur();
      }
      return;
    }
    hadPointerLock.current = false;
    exitPointerLock(domElement);
  }, [debugFly, domElement, fly]);

  useEffect(() => {
    const leaveDebugFly = () => {
      const ui = useUiStore.getState();
      ui.setDebugFly(false);
      exitPointerLock(domElement);
    };

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === domElement;
      if (locked) {
        hadPointerLock.current = true;
        return;
      }
      const wasLocked = hadPointerLock.current;
      hadPointerLock.current = false;
      if (wasLocked && useUiStore.getState().debugFly) {
        // Escape (or any browser-forced unlock) leaves free-fly mode.
        leaveDebugFly();
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const ui = useUiStore.getState();
      // TASK-015: ignore camera mode changes while the WebGL context is lost
      // (the B-16 overlay owns the screen until rendering is restored).
      if (ui.contextLost) {
        return;
      }

      if (
        TOGGLE_CODES.has(event.code) &&
        !event.repeat &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        event.preventDefault();
        if (ui.debugFly) {
          leaveDebugFly();
        } else {
          ui.setDebugFly(true);
          fly.releaseAll();
          drag.current = null;
          requestPointerLock(domElement);
        }
        return;
      }

      if (!ui.debugFly) {
        return;
      }

      if (event.code === 'Escape') {
        event.preventDefault();
        leaveDebugFly();
        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (FLY_KEY_BINDINGS[event.code] !== undefined) {
        event.preventDefault();
        fly.setKey(event.code, true);
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (FLY_KEY_BINDINGS[event.code] !== undefined) {
        fly.setKey(event.code, false);
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      const ui = useUiStore.getState();
      if (!ui.debugFly || ui.contextLost) {
        return;
      }
      if (event.button !== 0 && event.button !== 2) {
        return;
      }
      event.preventDefault();
      drag.current = { x: event.clientX, y: event.clientY };
      requestPointerLock(domElement);
    };

    const onPointerUp = () => {
      drag.current = null;
    };

    const onMouseMove = (event: MouseEvent) => {
      if (!useUiStore.getState().debugFly) {
        return;
      }
      if (document.pointerLockElement === domElement) {
        fly.look(clampMouseDelta(event.movementX), clampMouseDelta(event.movementY));
        return;
      }
      const last = drag.current;
      if (!last) {
        return;
      }
      const dx = clampMouseDelta(event.clientX - last.x);
      const dy = clampMouseDelta(event.clientY - last.y);
      last.x = event.clientX;
      last.y = event.clientY;
      fly.look(dx, dy);
    };

    const onContextMenu = (event: MouseEvent) => {
      if (useUiStore.getState().debugFly) {
        event.preventDefault();
      }
    };

    const releaseInputs = () => {
      fly.releaseAll();
      drag.current = null;
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        releaseInputs();
      }
    };

    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('mousemove', onMouseMove);
    domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('blur', releaseInputs);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('mousemove', onMouseMove);
      domElement.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('blur', releaseInputs);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      fly.releaseAll();
      drag.current = null;
      exitPointerLock(domElement);
    };
  }, [domElement, fly]);

  return null;
}
