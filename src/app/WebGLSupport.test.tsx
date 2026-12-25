import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialUiState, useUiStore } from './store';
import {
  ContextLostOverlay,
  SceneErrorBoundary,
  WebGLFallback,
} from './WebGLSupport';

describe('WebGL support UI (B-16)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useUiStore.setState(createInitialUiState());
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('explains the WebGL 2 requirement and retries when asked', () => {
    const onRetry = vi.fn();
    const { getByText, getByRole } = render(<WebGLFallback onRetry={onRetry} />);

    expect(getByRole('heading', { name: 'WEBGL 2 REQUIRED' })).toBeTruthy();
    expect(getByText(/WebGL 2/)).toBeTruthy();

    fireEvent.click(getByText('Try Again'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows the context-lost overlay only while the store flag is set', () => {
    const { container, rerender } = render(<ContextLostOverlay />);
    expect(container.querySelector('[role="alertdialog"]')).toBeNull();

    useUiStore.getState().setContextLost(true);
    rerender(<ContextLostOverlay />);
    const dialog = container.querySelector('[role="alertdialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('GRAPHICS INTERRUPTED');
    expect(dialog?.textContent).toContain('resumes automatically');
    expect(dialog?.textContent).toContain('Reload Page');
    // TASK-016: the alertdialog takes focus on its primary action.
    expect(document.activeElement?.textContent).toContain('Reload Page');

    useUiStore.getState().setContextLost(false);
    rerender(<ContextLostOverlay />);
    expect(container.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('catches scene startup errors and swaps to the fallback with retry', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    let explode = true;
    function SceneChild() {
      if (explode) {
        throw new Error('renderer failed to start');
      }
      return <p>scene ready</p>;
    }
    const onRetry = vi.fn();

    const { getByText, queryByText } = render(
      <SceneErrorBoundary onRetry={onRetry}>
        <SceneChild />
      </SceneErrorBoundary>,
    );

    expect(getByText('WEBGL 2 REQUIRED')).toBeTruthy();
    expect(queryByText('scene ready')).toBeNull();

    explode = false;
    fireEvent.click(getByText('Try Again'));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(getByText('scene ready')).toBeTruthy();
    expect(consoleError).toHaveBeenCalled();
  });
});
