import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInitialUiState, useUiStore } from '../app/store';
import { MainMenu } from './MainMenu';

describe('MainMenu', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useUiStore.setState(createInitialUiState());
  });

  afterEach(cleanup);

  it('shows local best-streak records and opens the settings panel', () => {
    useUiStore.setState({ bestStreak: 4, wins: 5, matchesPlayed: 7 });
    const { container, getByText } = render(<MainMenu />);

    expect(container.querySelector('.menu-records')?.textContent).toContain('Best Streak');
    expect(container.querySelector('.menu-records__value')?.textContent).toBe('4');
    expect(container.textContent).toContain('5 / 7');
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    fireEvent.click(getByText('Settings'));
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(container.querySelector('input[aria-label="Master Volume"]')).not.toBeNull();
    expect(container.querySelector('input[aria-label="Reduced Motion"]')).not.toBeNull();

    fireEvent.click(getByText('Close'));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('opens the online lobby from Play Online (TASK-029)', () => {
    const { getByText } = render(<MainMenu />);
    fireEvent.click(getByText('Play Online'));
    expect(useUiStore.getState().screen).toBe('online');
    expect(useUiStore.getState().matchMode).toBe('local');
  });

  it('closes the settings panel with Escape', () => {
    const { container, getByText } = render(<MainMenu />);
    fireEvent.click(getByText('Settings'));
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('opens how-to-play with serve guidance and closes on Escape', () => {
    const { container, getByText } = render(<MainMenu />);
    fireEvent.click(getByText('How to Play'));
    expect(container.textContent).toContain('Timing is everything');
    expect(container.textContent).toContain('Serve');
    expect(container.textContent).toContain('alternates every two points');
    expect(container.textContent).toContain('Racket HP');
    expect(container.textContent).toContain('100 HP');
    expect(container.textContent).toContain('At 0 HP the racket shatters');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('moves focus into modals and restores it to the opening button on close', () => {
    const { getByText } = render(<MainMenu />);

    const settingsButton = getByText('Settings');
    fireEvent.click(settingsButton);
    expect(document.activeElement?.textContent).toBe('Close');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.activeElement).toBe(settingsButton);

    const controlsButton = getByText('How to Play');
    fireEvent.click(controlsButton);
    expect(document.activeElement?.textContent).toBe('Close');
    fireEvent.click(getByText('Close'));
    expect(document.activeElement).toBe(controlsButton);
  });
});
