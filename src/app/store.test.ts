import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AI, AUDIO } from '../game/tuning';
import { loadRecords, loadSettings } from '../persistence/storage';
import { createHydratedUiState, createInitialUiState, useUiStore } from './store';

describe('ui store', () => {
  beforeEach(() => {
    window.localStorage.clear();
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

  it('handles HP cues, callout tones, and SR announcements (TASK-027)', () => {
    useUiStore.getState().startMatch();
    useUiStore.getState().showImpactCallout('RACKET BROKE!', 'RIVAL_SMASH', 'player', 'danger');
    expect(useUiStore.getState().callout).toMatchObject({
      text: 'RACKET BROKE!',
      tier: 'RIVAL_SMASH',
      side: 'player',
      tone: 'danger',
    });
    useUiStore.getState().showImpactCallout('SMASH!', 'SMASH', 'player');
    expect(useUiStore.getState().callout?.tone).toBe('default');

    useUiStore.getState().showHpCue('RACKET LOW! −12 HP', 'warning', 'player');
    const cue = useUiStore.getState().hpCue;
    expect(cue).toMatchObject({
      text: 'RACKET LOW! −12 HP',
      tone: 'warning',
      side: 'player',
    });
    useUiStore.getState().clearHpCue(-1);
    expect(useUiStore.getState().hpCue).toBe(cue);
    useUiStore.getState().clearHpCue(cue!.id);
    expect(useUiStore.getState().hpCue).toBeNull();

    useUiStore.getState().announceHp('Your racket healed 8 HP (92 HP).');
    expect(useUiStore.getState().hpAnnouncement).toMatchObject({
      text: 'Your racket healed 8 HP (92 HP).',
      urgent: false,
    });
    useUiStore.getState().announceHp('Your racket broke! Rival wins the point.', true);
    expect(useUiStore.getState().hpAnnouncement).toMatchObject({
      text: 'Your racket broke! Rival wins the point.',
      urgent: true,
    });
    expect(useUiStore.getState().hpAnnounceSeq).toBe(2);

    useUiStore.getState().startMatch();
    expect(useUiStore.getState().hpCue).toBeNull();
    expect(useUiStore.getState().hpAnnouncement).toBeNull();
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
      pointsToWin: 7,
      longestRally: 9,
      winner: null,
      lastPoint: {
        winner: 'player',
        loser: 'rival',
        reason: 'floor',
        score: { player: 3, rival: 2 },
        rallyCount: 6,
      },
      perfectCounters: 1,
      smashes: 4,
      onboarding: { playerReturns: 2, markerHits: 1, smashes: 0, hpLearned: false },
      playerHp: 84,
      rivalHp: 100,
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
    expect(state.pointsToWin).toBe(7);
    expect(state.longestRally).toBe(9);
    expect(state.perfectCounters).toBe(1);
    expect(state.smashes).toBe(4);
    expect(state.onboarding).toEqual({
      playerReturns: 2,
      markerHits: 1,
      smashes: 0,
      hpLearned: false,
    });
    expect(state.playerHp).toBe(84);
    expect(state.rivalHp).toBe(100);
    expect(state.lastPoint?.reason).toBe('floor');
  });

  it('tracks racket HP and event-driven B-17 feedback counters (TASK-026)', () => {
    useUiStore.getState().startMatch();
    expect(useUiStore.getState().playerHp).toBe(100);
    expect(useUiStore.getState().rivalHp).toBe(100);

    useUiStore.getState().recordRacketHpEvent({
      type: 'racketHp',
      side: 'player',
      hp: 92,
      delta: -8,
      cause: 'early_late',
      tick: 10,
    });
    let state = useUiStore.getState();
    expect(state.playerHp).toBe(92);
    expect(state.playerHpFx).toMatchObject({ damages: 1, lastDamage: 8, heals: 0 });

    useUiStore.getState().recordRacketHpEvent({
      type: 'racketHp',
      side: 'player',
      hp: 100,
      delta: 8,
      cause: 'perfect',
      tick: 11,
    });
    state = useUiStore.getState();
    expect(state.playerHp).toBe(100);
    expect(state.playerHpFx).toMatchObject({ heals: 1, lastHeal: 8, damages: 1 });

    // PERFECT at full HP still emits a heal cue with delta 0.
    useUiStore.getState().recordRacketHpEvent({
      type: 'racketHp',
      side: 'player',
      hp: 100,
      delta: 0,
      cause: 'perfect',
      tick: 12,
    });
    expect(useUiStore.getState().playerHpFx.heals).toBe(2);

    useUiStore.getState().recordRacketHpEvent({
      type: 'racketHp',
      side: 'rival',
      hp: 94,
      delta: -6,
      cause: 'smash_cost',
      tick: 13,
    });
    state = useUiStore.getState();
    expect(state.rivalHp).toBe(94);
    expect(state.rivalHpFx).toMatchObject({ damages: 1, lastDamage: 6 });

    useUiStore.getState().recordRacketHpEvent({
      type: 'racketHp',
      side: 'rival',
      hp: 0,
      delta: -94,
      cause: 'shank',
      tick: 14,
    });
    useUiStore.getState().recordRacketHpEvent({
      type: 'racketBreak',
      side: 'rival',
      tick: 14,
      cause: 'shank',
    });
    state = useUiStore.getState();
    expect(state.rivalHp).toBe(0);
    expect(state.rivalHpFx).toMatchObject({ damages: 2, breaks: 1 });

    // Round reset with delta 0 does not fire a refill cue; a real refill does.
    useUiStore.getState().recordRacketHpEvent({
      type: 'racketHp',
      side: 'player',
      hp: 100,
      delta: 0,
      cause: 'round_reset',
      tick: 15,
    });
    expect(useUiStore.getState().playerHpFx.resets).toBe(0);
    useUiStore.getState().recordRacketHpEvent({
      type: 'racketHp',
      side: 'rival',
      hp: 100,
      delta: 100,
      cause: 'break_reset',
      tick: 16,
    });
    state = useUiStore.getState();
    expect(state.rivalHp).toBe(100);
    expect(state.rivalHpFx.resets).toBe(1);

    // A new match restarts HP and feedback counters.
    useUiStore.getState().startMatch();
    state = useUiStore.getState();
    expect(state.playerHp).toBe(100);
    expect(state.rivalHp).toBe(100);
    expect(state.playerHpFx).toEqual({
      heals: 0,
      damages: 0,
      breaks: 0,
      resets: 0,
      lastHeal: 0,
      lastDamage: 0,
    });
  });

  it('transitions between menu, online lobby, online match, and local match (TASK-029)', () => {
    useUiStore.getState().startMatch();
    const localMatchId = useUiStore.getState().matchId;
    expect(useUiStore.getState().matchMode).toBe('local');

    useUiStore.getState().openOnlineLobby();
    expect(useUiStore.getState().screen).toBe('online');
    expect(useUiStore.getState().matchMode).toBe('local');
    expect(useUiStore.getState().matchId).toBe(localMatchId);
    expect(useUiStore.getState().playerScore).toBe(0);

    useUiStore.getState().enterOnlineMatch();
    let state = useUiStore.getState();
    expect(state.screen).toBe('match');
    expect(state.matchMode).toBe('online');
    expect(state.matchId).toBe(localMatchId + 1);
    expect(state.playerScore).toBe(0);
    expect(state.rivalScore).toBe(0);
    expect(state.paused).toBe(false);
    expect(state.winner).toBeNull();
    expect(state.aiIntensity).toBe(0);

    useUiStore.getState().syncMatchSnapshot({
      phase: 'rally',
      playerScore: 2,
      rivalScore: 1,
      rallyCount: 3,
      server: 'rival',
      aiIntensity: 0,
      pointsToWin: 7,
      longestRally: 3,
      winner: null,
      lastPoint: null,
      perfectCounters: 1,
      smashes: 2,
      onboarding: { playerReturns: 0, markerHits: 0, smashes: 0, hpLearned: false },
      playerHp: 80,
      rivalHp: 64,
    });
    state = useUiStore.getState();
    expect(state.playerScore).toBe(2);
    expect(state.matchMode).toBe('online');

    useUiStore.getState().returnToMenu();
    state = useUiStore.getState();
    expect(state.screen).toBe('menu');
    expect(state.matchMode).toBe('local');
    expect(state.playerScore).toBe(0);
    expect(state.playerHp).toBe(100);

    useUiStore.getState().startMatch();
    expect(useUiStore.getState().screen).toBe('match');
    expect(useUiStore.getState().matchMode).toBe('local');
  });

  it('resets first-rally onboarding progress on a new match or menu return', () => {
    useUiStore.getState().startMatch();
    useUiStore.setState({
      onboarding: { playerReturns: 3, markerHits: 2, smashes: 1, hpLearned: true },
    });

    useUiStore.getState().startMatch();
    expect(useUiStore.getState().onboarding).toEqual({
      playerReturns: 0,
      markerHits: 0,
      smashes: 0,
      hpLearned: false,
    });

    useUiStore.setState({
      onboarding: { playerReturns: 1, markerHits: 1, smashes: 0, hpLearned: false },
    });
    useUiStore.getState().returnToMenu();
    expect(useUiStore.getState().onboarding).toEqual({
      playerReturns: 0,
      markerHits: 0,
      smashes: 0,
      hpLearned: false,
    });
  });

  it('persists settings toggles, quality, and volumes across restart/menu and rehydration', () => {
    useUiStore.getState().setMasterVolume(0.4);
    useUiStore.getState().setSfxVolume(0.55);
    useUiStore.getState().toggleReducedMotion();
    useUiStore.getState().toggleTimingFlash();
    useUiStore.getState().setQuality('low');
    useUiStore.getState().setReticleStyle('bold');
    useUiStore.getState().setReticleSize(0.5);
    useUiStore.getState().toggleCoachHints();
    useUiStore.getState().setFogDistance(1.2);

    expect(useUiStore.getState().reticleSize).toBe(0.6);
    expect(loadSettings()).toMatchObject({
      masterVolume: 0.4,
      sfxVolume: 0.55,
      reducedMotion: true,
      timingFlash: false,
      quality: 'low',
      reticleStyle: 'bold',
      reticleSize: 0.6,
      coachHints: false,
      fogDistance: 1.2,
    });

    useUiStore.getState().startMatch();
    expect(useUiStore.getState().reducedMotion).toBe(true);
    expect(useUiStore.getState().timingFlash).toBe(false);
    expect(useUiStore.getState().quality).toBe('low');
    expect(useUiStore.getState().reticleStyle).toBe('bold');
    expect(useUiStore.getState().reticleSize).toBe(0.6);
    expect(useUiStore.getState().coachHints).toBe(false);
    expect(useUiStore.getState().fogDistance).toBe(1.2);

    useUiStore.getState().returnToMenu();
    expect(useUiStore.getState().reducedMotion).toBe(true);
    expect(useUiStore.getState().timingFlash).toBe(false);
    expect(useUiStore.getState().quality).toBe('low');
    expect(useUiStore.getState().reticleStyle).toBe('bold');
    expect(useUiStore.getState().reticleSize).toBe(0.6);
    expect(useUiStore.getState().coachHints).toBe(false);
    expect(useUiStore.getState().fogDistance).toBe(1.2);

    const hydrated = createHydratedUiState();
    expect(hydrated.masterVolume).toBeCloseTo(0.4, 5);
    expect(hydrated.sfxVolume).toBeCloseTo(0.55, 5);
    expect(hydrated.reducedMotion).toBe(true);
    expect(hydrated.timingFlash).toBe(false);
    expect(hydrated.quality).toBe('low');
    expect(hydrated.reticleStyle).toBe('bold');
    expect(hydrated.reticleSize).toBe(0.6);
    expect(hydrated.coachHints).toBe(false);
    expect(hydrated.fogDistance).toBe(1.2);
  });

  it('defaults the reticle to minimal style at 100% and clamps size updates', () => {
    expect(useUiStore.getState().reticleStyle).toBe('minimal');
    expect(useUiStore.getState().reticleSize).toBe(1);
    expect(useUiStore.getState().coachHints).toBe(true);
    expect(useUiStore.getState().fogDistance).toBe(1);

    useUiStore.getState().setFogDistance(99);
    expect(useUiStore.getState().fogDistance).toBe(1.35);
    useUiStore.getState().setFogDistance(0);
    expect(useUiStore.getState().fogDistance).toBe(0.65);
    useUiStore.getState().setFogDistance(Number.NaN);
    expect(useUiStore.getState().fogDistance).toBe(1);

    useUiStore.getState().setReticleSize(9);
    expect(useUiStore.getState().reticleSize).toBe(1.6);
    useUiStore.getState().setReticleSize(Number.NaN);
    expect(useUiStore.getState().reticleSize).toBe(1);
  });

  it('tracks win streaks, local records, and match stats across matches', () => {
    const win = {
      winner: 'player' as const,
      playerScore: 7,
      rivalScore: 4,
      longestRally: 11,
      finalAiIntensity: 0.62,
      perfectCounters: 3,
      smashes: 8,
    };

    useUiStore.getState().startMatch();
    useUiStore.getState().recordMatchResult(win);
    let state = useUiStore.getState();
    expect(state.winStreak).toBe(1);
    expect(state.bestStreak).toBe(1);
    expect(state.newBestStreak).toBe(true);
    expect(state.wins).toBe(1);
    expect(state.matchesPlayed).toBe(1);
    expect(state.perfectCounters).toBe(3);
    expect(state.smashes).toBe(8);

    useUiStore.getState().startMatch();
    state = useUiStore.getState();
    expect(state.newBestStreak).toBe(false);
    expect(state.winStreak).toBe(1);
    expect(state.perfectCounters).toBe(0);
    expect(state.smashes).toBe(0);

    useUiStore.getState().recordMatchResult(win);
    state = useUiStore.getState();
    expect(state.winStreak).toBe(2);
    expect(state.bestStreak).toBe(2);
    expect(state.newBestStreak).toBe(true);
    expect(state.wins).toBe(2);
    expect(state.matchesPlayed).toBe(2);

    useUiStore.getState().startMatch();
    useUiStore.getState().recordMatchResult({
      ...win,
      winner: 'rival',
      playerScore: 3,
      rivalScore: 7,
    });
    state = useUiStore.getState();
    expect(state.winStreak).toBe(0);
    expect(state.bestStreak).toBe(2);
    expect(state.newBestStreak).toBe(false);
    expect(state.wins).toBe(2);
    expect(state.matchesPlayed).toBe(3);
    expect(loadRecords()).toMatchObject({
      winStreak: 0,
      bestStreak: 2,
      matchesPlayed: 3,
      wins: 2,
    });
    expect(createHydratedUiState().bestStreak).toBe(2);
  });

  it('pauses an active match in debug fly mode and restores the prior state on exit', () => {
    useUiStore.getState().startMatch();
    useUiStore.getState().setDebugFly(true);
    let state = useUiStore.getState();
    expect(state.debugFly).toBe(true);
    expect(state.paused).toBe(true);

    // Pause toggles are ignored while the free-fly camera owns the session.
    useUiStore.getState().togglePause();
    expect(useUiStore.getState().paused).toBe(true);

    useUiStore.getState().toggleDebugFly();
    state = useUiStore.getState();
    expect(state.debugFly).toBe(false);
    expect(state.paused).toBe(false);
  });

  it('keeps an already paused match paused after leaving debug fly mode', () => {
    useUiStore.getState().startMatch();
    useUiStore.getState().togglePause();
    expect(useUiStore.getState().paused).toBe(true);

    useUiStore.getState().setDebugFly(true);
    expect(useUiStore.getState().paused).toBe(true);
    useUiStore.getState().setDebugFly(false);
    expect(useUiStore.getState().paused).toBe(true);
    expect(useUiStore.getState().debugFly).toBe(false);
  });

  it('preserves a deferred pause request across debug fly and leaves the menu unpaused', () => {
    useUiStore.getState().startMatch();
    useUiStore.getState().startImpact('SMASH');
    useUiStore.getState().togglePause();
    expect(useUiStore.getState().pauseRequested).toBe(true);

    useUiStore.getState().setDebugFly(true);
    expect(useUiStore.getState().paused).toBe(true);
    expect(useUiStore.getState().pauseRequested).toBe(false);

    useUiStore.getState().setDebugFly(false);
    expect(useUiStore.getState().paused).toBe(false);
    expect(useUiStore.getState().pauseRequested).toBe(true);

    useUiStore.getState().returnToMenu();
    useUiStore.getState().setDebugFly(true);
    expect(useUiStore.getState().debugFly).toBe(true);
    expect(useUiStore.getState().paused).toBe(false);
  });

  it('freezes pause and debug-fly controls while the WebGL context is lost', () => {
    useUiStore.getState().startMatch();
    useUiStore.getState().setContextLost(true);
    expect(useUiStore.getState().contextLost).toBe(true);

    useUiStore.getState().togglePause();
    expect(useUiStore.getState().paused).toBe(false);

    useUiStore.getState().setDebugFly(true);
    expect(useUiStore.getState().debugFly).toBe(false);

    // Context-loss state is environmental and survives restarts/menu changes.
    useUiStore.getState().startMatch();
    expect(useUiStore.getState().contextLost).toBe(true);
    useUiStore.getState().returnToMenu();
    expect(useUiStore.getState().contextLost).toBe(true);

    useUiStore.getState().setContextLost(false);
    expect(useUiStore.getState().contextLost).toBe(false);
    useUiStore.getState().startMatch();
    useUiStore.getState().togglePause();
    expect(useUiStore.getState().paused).toBe(true);
  });

  it('keeps applying settings when storage writes fail', () => {
    const setItemSpy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('quota exceeded');
      });
    try {
      useUiStore.getState().setMasterVolume(0.3);
      expect(useUiStore.getState().masterVolume).toBeCloseTo(0.3, 5);
      useUiStore.getState().startMatch();
      expect(useUiStore.getState().masterVolume).toBeCloseTo(0.3, 5);
      expect(useUiStore.getState().screen).toBe('match');
    } finally {
      setItemSpy.mockRestore();
    }
  });

  it('hydrates with defaults when localStorage reads throw', () => {
    const getItemSpy = vi
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(() => {
        throw new Error('storage denied');
      });
    try {
      const hydrated = createHydratedUiState();
      expect(hydrated.masterVolume).toBe(AUDIO.defaults.masterVolume);
      expect(hydrated.sfxVolume).toBe(AUDIO.defaults.sfxVolume);
      expect(hydrated.bestStreak).toBe(0);
      expect(hydrated.fogDistance).toBe(1);
    } finally {
      getItemSpy.mockRestore();
    }
  });

  it('persists TASK-014 variants and applies them on match start', () => {
    useUiStore.getState().setStartingAi('legend');
    useUiStore.getState().setArenaPalette('twilight');
    useUiStore.getState().setMatchLength('marathon');
    useUiStore.getState().setMatchFormat('best-of-3');

    expect(loadSettings()).toMatchObject({
      startingAi: 'legend',
      arenaPalette: 'twilight',
      matchLength: 'marathon',
      matchFormat: 'best-of-3',
    });

    useUiStore.getState().startMatch();
    let state = useUiStore.getState();
    expect(state.aiIntensity).toBe(AI.startingLevels.legend);
    expect(state.pointsToWin).toBe(11);
    expect(state.matchFormat).toBe('best-of-3');
    expect(state.arenaPalette).toBe('twilight');
    expect(state.seriesRoundsPlayer).toBe(0);
    expect(state.seriesRoundsRival).toBe(0);
    expect(state.seriesWinner).toBeNull();

    // Settings reset to the neutral defaults sanitize bad writes.
    useUiStore.getState().setStartingAi('grandmaster' as never);
    useUiStore.getState().setArenaPalette('neon' as never);
    useUiStore.getState().setMatchLength('eternal' as never);
    useUiStore.getState().setMatchFormat('best-of-99' as never);
    state = useUiStore.getState();
    expect(state.startingAi).toBe('balanced');
    expect(state.arenaPalette).toBe('classic');
    expect(state.matchLength).toBe('standard');
    expect(state.matchFormat).toBe('single');

    const hydrated = createHydratedUiState();
    expect(hydrated.startingAi).toBe('balanced');
    expect(hydrated.pointsToWin).toBe(7);
  });

  it('hydrates TASK-014 variant settings and derives starting values', () => {
    useUiStore.getState().setStartingAi('veteran');
    useUiStore.getState().setMatchLength('rapid');
    const hydrated = createHydratedUiState();
    expect(hydrated.startingAi).toBe('veteran');
    expect(hydrated.aiIntensity).toBeCloseTo(AI.startingLevels.veteran, 8);
    expect(hydrated.matchLength).toBe('rapid');
    expect(hydrated.pointsToWin).toBe(5);
  });

  it('runs a best-of-3 series and records records only when the series is decided', () => {
    const result = {
      winner: 'player' as const,
      playerScore: 7,
      rivalScore: 4,
      longestRally: 9,
      finalAiIntensity: 0.6,
      perfectCounters: 2,
      smashes: 5,
    };
    useUiStore.getState().setMatchFormat('best-of-3');
    useUiStore.getState().startMatch();
    const firstMatchId = useUiStore.getState().matchId;

    // Round 1: player wins — series 1-0, records untouched.
    useUiStore.getState().recordMatchResult(result);
    let state = useUiStore.getState();
    expect(state.seriesRoundsPlayer).toBe(1);
    expect(state.seriesRoundsRival).toBe(0);
    expect(state.seriesWinner).toBeNull();
    expect(state.winner).toBe('player');
    expect(state.winStreak).toBe(0);
    expect(state.matchesPlayed).toBe(0);
    expect(loadRecords().matchesPlayed).toBe(0);

    // Next Round resets the round but keeps the series score.
    useUiStore.getState().startNextRound();
    state = useUiStore.getState();
    expect(state.matchId).toBe(firstMatchId + 1);
    expect(state.seriesRoundsPlayer).toBe(1);
    expect(state.seriesRoundsRival).toBe(0);
    expect(state.seriesWinner).toBeNull();
    expect(state.winner).toBeNull();
    expect(state.paused).toBe(false);
    expect(state.screen).toBe('match');

    // Round 2: rival wins — series 1-1, still no record.
    useUiStore.getState().recordMatchResult({
      ...result,
      winner: 'rival',
      playerScore: 3,
      rivalScore: 7,
    });
    state = useUiStore.getState();
    expect(state.seriesRoundsPlayer).toBe(1);
    expect(state.seriesRoundsRival).toBe(1);
    expect(state.seriesWinner).toBeNull();
    expect(state.matchesPlayed).toBe(0);

    // Round 3: player wins — series 2-1, series decided and recorded.
    useUiStore.getState().startNextRound();
    useUiStore.getState().recordMatchResult(result);
    state = useUiStore.getState();
    expect(state.seriesRoundsPlayer).toBe(2);
    expect(state.seriesRoundsRival).toBe(1);
    expect(state.seriesWinner).toBe('player');
    expect(state.winner).toBe('player');
    expect(state.winStreak).toBe(1);
    expect(state.matchesPlayed).toBe(1);
    expect(state.wins).toBe(1);
    expect(state.newBestStreak).toBe(true);
    expect(loadRecords()).toMatchObject({ matchesPlayed: 1, wins: 1, winStreak: 1 });

    // A fresh match starts a new series.
    useUiStore.getState().startMatch();
    state = useUiStore.getState();
    expect(state.seriesRoundsPlayer).toBe(0);
    expect(state.seriesRoundsRival).toBe(0);
    expect(state.seriesWinner).toBeNull();
  });

  it('keeps single-match behavior unchanged when matchFormat is single', () => {
    useUiStore.getState().startMatch();
    useUiStore.getState().recordMatchResult({
      winner: 'player',
      playerScore: 7,
      rivalScore: 2,
      longestRally: 5,
      finalAiIntensity: 0.55,
      perfectCounters: 1,
      smashes: 3,
    });
    const state = useUiStore.getState();
    expect(state.seriesRoundsPlayer).toBe(0);
    expect(state.seriesWinner).toBeNull();
    expect(state.matchesPlayed).toBe(1);
    expect(state.wins).toBe(1);
  });
});
