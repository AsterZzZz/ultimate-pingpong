import { Component, useRef, type ReactNode } from 'react';
import { useFocusTrap } from '../ui/useFocusTrap';
import { useUiStore } from './store';

/**
 * [B-16] WebGL 2 unavailable fallback (`TASK-015`). Shown when the capability
 * probe fails or the renderer throws during startup. Offers a retry that
 * re-probes support so enabling hardware acceleration does not require a
 * manual refresh (though a refresh also works).
 */
export function WebGLFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="webgl-fallback">
      <section
        className="webgl-fallback__card"
        aria-labelledby="webgl-fallback-title"
      >
        <p className="eyebrow">GRAPHICS UNAVAILABLE</p>
        <h1 className="match-modal__title" id="webgl-fallback-title">
          WEBGL 2 REQUIRED
        </h1>
        <p className="webgl-fallback__copy">
          Ultimate Pingpong renders its 3D arena with WebGL 2. Enable hardware
          acceleration or open the game in a current version of Chrome, Edge,
          or Firefox, then try again.
        </p>
        <button className="btn btn--primary" type="button" onClick={onRetry}>
          Try Again
        </button>
      </section>
    </main>
  );
}

/**
 * [B-16] WebGL context-lost overlay (`TASK-015`). Sits above every screen and
 * modal while `contextLost` is true. The match is frozen by the simulation and
 * input gates; Three.js restores the renderer when the browser fires
 * `webglcontextrestored`, which clears the flag and removes this overlay.
 */
export function ContextLostOverlay() {
  const sectionRef = useRef<HTMLElement>(null);
  const contextLost = useUiStore((state) => state.contextLost);
  // TASK-016: the alertdialog owns keyboard focus while rendering is lost.
  useFocusTrap(sectionRef, contextLost);
  if (!contextLost) {
    return null;
  }
  return (
    <div className="modal-backdrop context-lost-backdrop">
      <section
        ref={sectionRef}
        className="match-modal context-lost"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="context-lost-title"
        aria-describedby="context-lost-copy"
      >
        <p className="eyebrow">RENDERING PAUSED</p>
        <h2 className="match-modal__title" id="context-lost-title">
          GRAPHICS INTERRUPTED
        </h2>
        <p className="match-modal__meta" id="context-lost-copy">
          The browser lost the WebGL rendering context. The match is paused and
          resumes automatically as soon as rendering is restored.
        </p>
        <div className="match-modal__actions">
          <button
            className="btn btn--primary"
            type="button"
            onClick={() => window.location.reload()}
            autoFocus
          >
            Reload Page
          </button>
        </div>
      </section>
    </div>
  );
}

interface SceneErrorBoundaryProps {
  children: ReactNode;
  onRetry?: () => void;
}

interface SceneErrorBoundaryState {
  failed: boolean;
}

/**
 * [B-16] Catches startup/runtime errors thrown by the R3F Canvas (for example
 * a WebGL context that reports support but fails to initialize) and swaps in
 * the same B-16 fallback screen instead of a blank page.
 */
export class SceneErrorBoundary extends Component<
  SceneErrorBoundaryProps,
  SceneErrorBoundaryState
> {
  state: SceneErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): SceneErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    console.error('Ultimate Pingpong: 3D renderer failed to start.', error);
  }

  private handleRetry = (): void => {
    this.props.onRetry?.();
    this.setState({ failed: false });
  };

  render(): ReactNode {
    if (this.state.failed) {
      return <WebGLFallback onRetry={this.handleRetry} />;
    }
    return this.props.children;
  }
}
