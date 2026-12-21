import { useSyncExternalStore } from 'react';
import { useUiStore } from '../app/store';

function subscribePointerLock(onChange: () => void): () => void {
  document.addEventListener('pointerlockchange', onChange);
  return () => document.removeEventListener('pointerlockchange', onChange);
}

function getPointerLockedSnapshot(): boolean {
  const element = document.pointerLockElement;
  return element instanceof HTMLCanvasElement && element.isConnected;
}

function usePointerLocked(): boolean {
  return useSyncExternalStore(
    subscribePointerLock,
    getPointerLockedSnapshot,
    () => false,
  );
}

/**
 * [B-15] Debug free-fly overlay (TASK-023). Replaces the menu/HUD while the
 * free camera is active: control legend, pointer-lock status, centre
 * crosshair, and an exit button for when the pointer is not captured.
 */
export function DebugFlyOverlay() {
  const setDebugFly = useUiStore((state) => state.setDebugFly);
  const pointerLocked = usePointerLocked();

  return (
    <div
      className="debug-fly"
      role="region"
      aria-label="Debug free-fly camera"
    >
      <div className="debug-fly__top">
        <p className="debug-fly__badge">
          <span className="debug-fly__dot" aria-hidden="true" />
          DEBUG FLY
          <span className="debug-fly__badge-sub">FREE CAMERA</span>
        </p>
        <p className="debug-fly__status" role="status">
          {pointerLocked
            ? 'Mouse captured — press Esc or F3 to exit'
            : 'Click the view to capture the mouse, or drag to look'}
        </p>
      </div>

      <div className="debug-fly__crosshair" aria-hidden="true" />

      <div className="debug-fly__bottom">
        <ul className="debug-fly__legend" aria-label="Fly controls">
          <li>
            <kbd>W</kbd>
            <kbd>A</kbd>
            <kbd>S</kbd>
            <kbd>D</kbd>
            <span>Move</span>
          </li>
          <li>
            <kbd>Mouse</kbd>
            <span>Look</span>
          </li>
          <li>
            <kbd>Space</kbd>
            <kbd>E</kbd>
            <span>Up</span>
          </li>
          <li>
            <kbd>C</kbd>
            <kbd>Q</kbd>
            <span>Down</span>
          </li>
          <li>
            <kbd>Shift</kbd>
            <span>Boost</span>
          </li>
        </ul>

        <div className="debug-fly__actions">
          <span className="debug-fly__exit-hint">
            <kbd>F3</kbd> / <kbd>Esc</kbd> exit
          </span>
          <button
            className="btn btn--ghost debug-fly__exit"
            type="button"
            onClick={() => setDebugFly(false)}
          >
            Exit Fly
          </button>
        </div>
      </div>
    </div>
  );
}
