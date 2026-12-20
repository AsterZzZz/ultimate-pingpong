import { beforeEach, describe, expect, it } from 'vitest';
import { AI } from '../game/tuning';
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
    expect(useUiStore.getState().aiIntensity).toBe(AI.baseSkill);
    expect(useUiStore.getState().paused).toBe(false);
  });

  it('increments matchId on every start and preserves it when returning to the menu', () => {
    useUiStore.getState().startMatch();
    const firstMatchId = useUiStore.getState().matchId;
    expect(firstMatchId).toBe(1);

    useUiStore.getState().returnToMenu();
    expect(useUiStore.getState().screen).toBe('menu');
    expect(useUiStore.getState().matchId).toBe(firstMatchId);

    useUiStore.getState().startMatch();
    expect(useUiStore.getState().matchId).toBe(firstMatchId + 1);
  });

  it('returns to the menu and clears the controls overlay and pause state', () => {
    useUiStore.getState().startMatch();
    useUiStore.getState().toggleControls();
    useUiStore.getState().togglePause();
    expect(useUiStore.getState().showControls).toBe(true);
    expect(useUiStore.getState().paused).toBe(true);

    useUiStore.getState().returnToMenu();

    expect(useUiStore.getState().screen).toBe('menu');
    expect(useUiStore.getState().showControls).toBe(false);
    expect(useUiStore.getState().paused).toBe(false);
  });

  it('syncs match snapshots without disturbing pause or screen state', () => {
    useUiStore.getState().startMatch();
    useUiStore.getState().togglePause();

    useUiStore.getState().syncMatchSnapshot({
      phase: 'point',
      playerScore: 3,
      rivalScore: 2,
      rallyCount: 6,
      server: 'rival',
      aiIntensity: 0.72,
      longestRally: 9,
      winner: null,
      lastPoint: {
        winner: 'player',
        loser: 'rival',
        reason: 'floor',
        score: { player: 3, rival: 2 },
        rallyCount: 6,
      },
    });

    const state = useUiStore.getState();
    expect(state.screen).toBe('match');
    expect(state.paused).toBe(true);
    expect(state.phase).toBe('point');
    expect(state.playerScore).toBe(3);
    expect(state.rivalScore).toBe(2);
    expect(state.rallyCount).toBe(6);
    expect(state.server).toBe('rival');
    expect(state.aiIntensity).toBe(0.72);
    expect(state.longestRally).toBe(9);
    expect(state.lastPoint?.reason).toBe('floor');
  });
});
