import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInitialUiState, useUiStore } from '../app/store';
import { DebugFlyOverlay } from './DebugFlyOverlay';

describe('DebugFlyOverlay', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useUiStore.setState(createInitialUiState());
  });

  afterEach(cleanup);

  it('shows the free-fly legend and exits debug fly mode from the button', () => {
    useUiStore.getState().startMatch();
    useUiStore.getState().setDebugFly(true);

    const { container, getByRole, getByText } = render(<DebugFlyOverlay />);
    const region = getByRole('region', { name: 'Debug free-fly camera' });
    expect(region.textContent).toContain('DEBUG FLY');
    expect(region.textContent).toContain('Move');
    expect(region.textContent).toContain('Look');
    expect(region.textContent).toContain('Boost');
    expect(container.querySelector('.debug-fly__status')?.textContent).toContain(
      'capture the mouse',
    );

    fireEvent.click(getByText('Exit Fly'));
    expect(useUiStore.getState().debugFly).toBe(false);
    // The match was paused on entry, so leaving debug fly resumes it.
    expect(useUiStore.getState().paused).toBe(false);
  });
});
