import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInitialUiState, useUiStore } from '../app/store';
import { MatchOverlay } from './MatchOverlay';

describe('MatchOverlay pause volume controls', () => {
  beforeEach(() => {
    useUiStore.setState(createInitialUiState());
    useUiStore.setState({ screen: 'match', paused: true });
  });

  afterEach(cleanup);

  it('renders Master and SFX volume sliders and updates the store', () => {
    const { container } = render(<MatchOverlay />);

    const master = container.querySelector(
      'input[aria-label="Master Volume"]',
    ) as HTMLInputElement | null;
    const sfx = container.querySelector(
      'input[aria-label="SFX Volume"]',
    ) as HTMLInputElement | null;
    expect(master).not.toBeNull();
    expect(sfx).not.toBeNull();
    expect(master?.value).toBe('0.8');
    expect(sfx?.value).toBe('0.9');

    fireEvent.change(master!, { target: { value: '0.45' } });
    fireEvent.change(sfx!, { target: { value: '0.6' } });

    expect(useUiStore.getState().masterVolume).toBeCloseTo(0.45, 5);
    expect(useUiStore.getState().sfxVolume).toBeCloseTo(0.6, 5);
    expect(container.textContent).toContain('45%');
    expect(container.textContent).toContain('60%');
  });

  it('keeps volume sliders out of the pause UI when not paused', () => {
    useUiStore.setState({ paused: false });
    const { container } = render(<MatchOverlay />);
    expect(container.querySelectorAll('input[type="range"]')).toHaveLength(0);
  });

  it('shows the final AI level on the result overlay', () => {
    useUiStore.setState({
      paused: false,
      phase: 'matchEnd',
      winner: 'player',
      playerScore: 7,
      rivalScore: 4,
      longestRally: 11,
      aiIntensity: 0.62,
    });
    const { container } = render(<MatchOverlay />);
    expect(container.textContent).toContain('VICTORY!');
    expect(container.textContent).toContain('Longest rally: 11 hits');
    expect(container.textContent).toContain('Final AI level: 62%');
  });
});
