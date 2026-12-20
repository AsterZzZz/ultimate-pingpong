import { beforeEach, describe, expect, it } from 'vitest';
import { createInitialUiState, useUiStore } from './store';

describe('ui store', () => {
  beforeEach(() => {
    useUiStore.setState(createInitialUiState());
  });

  it('starts a match from the menu with fresh match values', () => {
    useUiStore.getState().startMatch();

    expect(useUiStore.getState().screen).toBe('match');
    expect(useUiStore.getState().playerScore).toBe(0);
    expect(useUiStore.getState().rivalScore).toBe(0);
    expect(useUiStore.getState().showControls).toBe(false);
  });

  it('returns to the menu and clears the controls overlay', () => {
    useUiStore.getState().startMatch();
    useUiStore.getState().toggleControls();
    expect(useUiStore.getState().showControls).toBe(true);

    useUiStore.getState().returnToMenu();

    expect(useUiStore.getState().screen).toBe('menu');
    expect(useUiStore.getState().showControls).toBe(false);
  });
});
