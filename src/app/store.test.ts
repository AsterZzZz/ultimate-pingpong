import { beforeEach, describe, expect, it } from 'vitest';
import { AI, AUDIO } from '../game/tuning';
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
    expect(useUiStore.getState().aiIntensity).toBe(AI.adaptive.startDifficulty);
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

  it('defers pause toggles during an active impact and applies them when it ends', () => {
    useUiStore.getState().startMatch();
    useUiStore.getState().startImpact('PERFECT_COUNTER');

    useUiStore.getState().togglePause();
    expect(useUiStore.getState().paused).toBe(false);
    expect(useUiStore.getState().pauseRequested).toBe(true);

    useUiStore.getState().togglePause();
    expect(useUiStore.getState().pauseRequested).toBe(false);

    useUiStore.getState().togglePause();
    useUiStore.getState().endImpact();
    expect(useUiStore.getState().impactActive).toBe(false);
    expect(useUiStore.getState().paused).toBe(true);
    expect(useUiStore.getState().pauseRequested).toBe(false);
  });

  it('shows and clears impact callouts by id and resets on a new match', () => {
    useUiStore.getState().startMatch();
    useUiStore.getState().showImpactCallout('SMASH!', 'SMASH', 'player');
    const first = useUiStore.getState().callout;
    expect(first?.text).toBe('SMASH!');
    expect(first?.tier).toBe('SMASH');
    expect(first?.side).toBe('player');

    useUiStore.getState().showImpactCallout('RIVAL SMASH!', 'RIVAL_SMASH', 'rival');
    const second = useUiStore.getState().callout;
    expect(second?.id).not.toBe(first?.id);

    useUiStore.getState().clearImpactCallout(first!.id);
    expect(useUiStore.getState().callout?.id).toBe(second?.id);

    useUiStore.getState().clearImpactCallout(second!.id);
    expect(useUiStore.getState().callout).toBeNull();

    useUiStore.getState().startImpact('SMASH');
    useUiStore.getState().showImpactCallout('SMASH!', 'SMASH', 'player');
    useUiStore.getState().startMatch();
    expect(useUiStore.getState().impactActive).toBe(false);
    expect(useUiStore.getState().impactTier).toBeNull();
    expect(useUiStore.getState().callout).toBeNull();
    expect(useUiStore.getState().pauseRequested).toBe(false);
  });

  it('clamps audio volumes and preserves them across match restarts and menus', () => {
    expect(useUiStore.getState().masterVolume).toBe(AUDIO.defaults.masterVolume);
    expect(useUiStore.getState().sfxVolume).toBe(AUDIO.defaults.sfxVolume);

    useUiStore.getState().setMasterVolume(0.35);
    useUiStore.getState().setSfxVolume(2);
    expect(useUiStore.getState().masterVolume).toBe(0.35);
    expect(useUiStore.getState().sfxVolume).toBe(1);

    useUiStore.getState().startMatch();
    expect(useUiStore.getState().masterVolume).toBe(0.35);
    expect(useUiStore.getState().sfxVolume).toBe(1);

    useUiStore.getState().returnToMenu();
    expect(useUiStore.getState().masterVolume).toBe(0.35);
    expect(useUiStore.getState().sfxVolume).toBe(1);

    useUiStore.getState().setMasterVolume(-1);
    useUiStore.getState().setSfxVolume(Number.NaN);
    expect(useUiStore.getState().masterVolume).toBe(0);
    expect(useUiStore.getState().sfxVolume).toBe(0);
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
