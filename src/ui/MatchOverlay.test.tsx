import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInitialUiState, useUiStore } from '../app/store';
import { MatchSession } from '../game/matchSession';
import { MatchOverlay } from './MatchOverlay';
import { getFocusableElements } from './useFocusTrap';

const session = new MatchSession();

describe('MatchOverlay UX', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useUiStore.setState(createInitialUiState());
    useUiStore.setState({ screen: 'match', paused: true });
  });

  afterEach(cleanup);

  it('renders Master and SFX volume sliders and updates the store', () => {
    const { container } = render(<MatchOverlay session={session} />);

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
    const { container } = render(<MatchOverlay session={session} />);
    expect(container.querySelectorAll('input[type="range"]')).toHaveLength(0);
  });

  it('renders settings toggles and quality in the pause panel and updates the store', () => {
    const { container } = render(<MatchOverlay session={session} />);

    const reduced = container.querySelector(
      'input[aria-label="Reduced Motion"]',
    ) as HTMLInputElement | null;
    const timingFlash = container.querySelector(
      'input[aria-label="Timing Flash"]',
    ) as HTMLInputElement | null;
    const quality = container.querySelector(
      'select[aria-label="Quality"]',
    ) as HTMLSelectElement | null;
    const reticleSize = container.querySelector(
      'input[aria-label="Reticle Size"]',
    ) as HTMLInputElement | null;
    const reticleStyle = container.querySelector(
      'select[aria-label="Reticle Style"]',
    ) as HTMLSelectElement | null;
    const coachHints = container.querySelector(
      'input[aria-label="Coach Hints"]',
    ) as HTMLInputElement | null;

    expect(reduced).not.toBeNull();
    expect(timingFlash).not.toBeNull();
    expect(quality).not.toBeNull();
    expect(reticleSize).not.toBeNull();
    expect(reticleStyle).not.toBeNull();
    expect(coachHints).not.toBeNull();
    expect(reduced?.checked).toBe(false);
    expect(timingFlash?.checked).toBe(true);
    expect(quality?.value).toBe('auto');
    expect(reticleSize?.value).toBe('1');
    expect(reticleStyle?.value).toBe('minimal');
    expect(coachHints?.checked).toBe(true);

    fireEvent.click(reduced!);
    fireEvent.click(timingFlash!);
    fireEvent.change(quality!, { target: { value: 'low' } });
    fireEvent.change(reticleSize!, { target: { value: '1.3' } });
    fireEvent.change(reticleStyle!, { target: { value: 'bold' } });
    fireEvent.click(coachHints!);

    expect(useUiStore.getState().reducedMotion).toBe(true);
    expect(useUiStore.getState().timingFlash).toBe(false);
    expect(useUiStore.getState().quality).toBe('low');
    expect(useUiStore.getState().reticleSize).toBe(1.3);
    expect(useUiStore.getState().reticleStyle).toBe('bold');
    expect(useUiStore.getState().coachHints).toBe(false);
    expect(container.textContent).toContain('130%');
  });

  it('resumes, restarts, and quits from the pause panel', () => {
    const { container } = render(<MatchOverlay session={session} />);

    const panel = () => {
      const dialog = container.querySelector('.pause-panel');
      expect(dialog).not.toBeNull();
      return within(dialog as HTMLElement);
    };

    fireEvent.click(panel().getByText('Restart Match'));
    expect(useUiStore.getState().screen).toBe('match');
    expect(useUiStore.getState().matchId).toBe(1);
    expect(useUiStore.getState().paused).toBe(false);

    act(() => {
      useUiStore.setState({ paused: true });
    });
    fireEvent.click(panel().getByText('Resume'));
    expect(useUiStore.getState().paused).toBe(false);

    act(() => {
      useUiStore.setState({ paused: true });
    });
    fireEvent.click(panel().getByText('Quit to Menu'));
    expect(useUiStore.getState().screen).toBe('menu');
  });

  it('shows the serve hint while ready and hides it while paused', () => {
    useUiStore.setState({ paused: false, phase: 'ready', server: 'rival' });
    const { container, rerender } = render(<MatchOverlay session={session} />);
    expect(container.querySelector('.serve-hint')?.textContent).toContain(
      'RIVAL SERVE · AUTO-SERVE',
    );

    act(() => {
      useUiStore.setState({ paused: true });
    });
    rerender(<MatchOverlay session={session} />);
    expect(container.querySelector('.serve-hint')).toBeNull();
  });

  it('renders the READY cue with the serve sweep bar and accessible label', () => {
    useUiStore.setState({
      paused: false,
      phase: 'ready',
      server: 'player',
      matchId: 2,
      playerScore: 1,
      rivalScore: 0,
    });
    const { container } = render(<MatchOverlay session={session} />);
    const cue = container.querySelector('.ready-cue');
    expect(cue?.textContent).toContain('READY');
    expect(cue?.textContent).toContain('YOUR SERVE · AUTO-SERVE');
    expect(cue?.getAttribute('role')).toBe('status');
    expect(cue?.getAttribute('aria-label')).toContain('Your serve');
    const sweep = container.querySelector('.ready-cue__sweep') as HTMLElement | null;
    expect(sweep).not.toBeNull();
    expect(sweep?.style.animationDuration).toBe('800ms');
  });

  it('shows first-rally coach hints and advances as skills are demonstrated', () => {
    useUiStore.setState({ paused: false, phase: 'rally', impactActive: false });
    const { container, rerender } = render(<MatchOverlay session={session} />);

    expect(container.querySelector('.coach-hint--timing')?.textContent).toContain('gold cross');

    act(() => {
      useUiStore.setState({
        onboarding: { playerReturns: 1, markerHits: 0, smashes: 0, hpLearned: false },
      });
    });
    rerender(<MatchOverlay session={session} />);
    expect(container.querySelector('.coach-hint--marker')?.textContent).toContain('gold diamond');

    act(() => {
      useUiStore.setState({
        onboarding: { playerReturns: 1, markerHits: 1, smashes: 0, hpLearned: false },
      });
    });
    rerender(<MatchOverlay session={session} />);
    expect(container.querySelector('.coach-hint--smash')?.textContent).toContain('RMB / Shift');

    act(() => {
      useUiStore.setState({
        onboarding: { playerReturns: 2, markerHits: 1, smashes: 1, hpLearned: false },
      });
    });
    rerender(<MatchOverlay session={session} />);
    expect(container.querySelector('.coach-hint--hp')?.textContent).toContain('100 HP');

    act(() => {
      useUiStore.setState({
        onboarding: { playerReturns: 2, markerHits: 1, smashes: 1, hpLearned: true },
      });
    });
    rerender(<MatchOverlay session={session} />);
    expect(container.querySelector('.coach-hint')).toBeNull();
  });

  it('hides the coach hint during impact, pause, and non-rally phases', () => {
    useUiStore.setState({ paused: false, phase: 'rally', impactActive: false });
    const { container, rerender } = render(<MatchOverlay session={session} />);
    expect(container.querySelector('.coach-hint')).not.toBeNull();

    act(() => {
      useUiStore.setState({ impactActive: true });
    });
    rerender(<MatchOverlay session={session} />);
    expect(container.querySelector('.coach-hint')).toBeNull();

    act(() => {
      useUiStore.setState({ impactActive: false, phase: 'ready' });
    });
    rerender(<MatchOverlay session={session} />);
    expect(container.querySelector('.coach-hint')).toBeNull();

    act(() => {
      useUiStore.setState({ phase: 'rally', paused: true });
    });
    rerender(<MatchOverlay session={session} />);
    expect(container.querySelector('.coach-hint')).toBeNull();
  });

  it('hides the coach hint when coach hints are disabled in settings', () => {
    useUiStore.setState({ paused: false, phase: 'rally', impactActive: false });
    const { container, rerender } = render(<MatchOverlay session={session} />);
    expect(container.querySelector('.coach-hint')).not.toBeNull();

    act(() => {
      useUiStore.setState({ coachHints: false });
    });
    rerender(<MatchOverlay session={session} />);
    expect(container.querySelector('.coach-hint')).toBeNull();
  });

  it('shows match stats and a new best streak on the result overlay', () => {
    useUiStore.setState({
      paused: false,
      phase: 'matchEnd',
      winner: 'player',
      playerScore: 7,
      rivalScore: 4,
      longestRally: 11,
      aiIntensity: 0.62,
      perfectCounters: 3,
      smashes: 8,
      bestStreak: 4,
      newBestStreak: true,
    });
    const { container } = render(<MatchOverlay session={session} />);
    expect(container.textContent).toContain('VICTORY!');
    expect(container.textContent).toContain('7 — 4');
    expect(container.textContent).toContain('Perfect Counters 3 · Smashes 8');
    expect(container.textContent).toContain('Longest Rally 11 · Final AI Level 62%');
    expect(container.textContent).toContain('NEW BEST STREAK: 4');
  });

  it('shows rival victory and the existing best streak after a loss', () => {
    useUiStore.setState({
      paused: false,
      phase: 'matchEnd',
      winner: 'rival',
      playerScore: 3,
      rivalScore: 7,
      longestRally: 6,
      aiIntensity: 0.5,
      perfectCounters: 1,
      smashes: 2,
      bestStreak: 4,
      newBestStreak: false,
    });
    const { container } = render(<MatchOverlay session={session} />);
    expect(container.textContent).toContain('RIVAL WINS');
    expect(container.textContent).toContain('BEST STREAK: 4');
    expect(container.textContent).not.toContain('NEW BEST STREAK');
  });

  it('starts a rematch and returns to the main menu from the result overlay', () => {
    useUiStore.setState({
      paused: false,
      phase: 'matchEnd',
      winner: 'player',
      playerScore: 7,
      rivalScore: 4,
    });
    const { getByText } = render(<MatchOverlay session={session} />);

    fireEvent.click(getByText('Rematch'));
    expect(useUiStore.getState().paused).toBe(false);
    expect(useUiStore.getState().matchId).toBe(1);

    act(() => {
      useUiStore.setState({
        phase: 'matchEnd',
        winner: 'player',
        playerScore: 7,
        rivalScore: 4,
      });
    });
    fireEvent.click(getByText('Main Menu'));
    expect(useUiStore.getState().screen).toBe('menu');
  });

  it('keeps Tab focus cycling inside the pause modal (TASK-016)', () => {
    const { container } = render(<MatchOverlay session={session} />);
    const dialog = container.querySelector('.pause-panel') as HTMLElement | null;
    expect(dialog).not.toBeNull();
    const focusable = getFocusableElements(dialog as HTMLElement);
    expect(focusable.length).toBeGreaterThan(2);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    // Resume opens with focus; Shift+Tab wraps to the last control.
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);

    // Tab from the last control wraps back to the first.
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    // Focus that escapes the dialog is recaptured on the next Tab.
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
  });

  it('renders TASK-014 variant selectors in settings and updates the store', () => {
    const { container } = render(<MatchOverlay session={session} />);
    const startingAi = container.querySelector(
      'select[aria-label="Starting AI"]',
    ) as HTMLSelectElement | null;
    const matchLength = container.querySelector(
      'select[aria-label="Match Length"]',
    ) as HTMLSelectElement | null;
    const matchFormat = container.querySelector(
      'select[aria-label="Match Format"]',
    ) as HTMLSelectElement | null;
    const arenaPalette = container.querySelector(
      'select[aria-label="Arena Palette"]',
    ) as HTMLSelectElement | null;

    expect(startingAi?.value).toBe('balanced');
    expect(matchLength?.value).toBe('standard');
    expect(matchFormat?.value).toBe('single');
    expect(arenaPalette?.value).toBe('classic');

    fireEvent.change(startingAi!, { target: { value: 'legend' } });
    fireEvent.change(matchLength!, { target: { value: 'marathon' } });
    fireEvent.change(matchFormat!, { target: { value: 'best-of-3' } });
    fireEvent.change(arenaPalette!, { target: { value: 'twilight' } });

    const state = useUiStore.getState();
    expect(state.startingAi).toBe('legend');
    expect(state.matchLength).toBe('marathon');
    expect(state.matchFormat).toBe('best-of-3');
    expect(state.arenaPalette).toBe('twilight');
  });

  it('shows best-of-3 round progress with Next Round between rounds', () => {
    useUiStore.setState({
      paused: false,
      phase: 'matchEnd',
      winner: 'player',
      matchFormat: 'best-of-3',
      seriesRoundsPlayer: 1,
      seriesRoundsRival: 0,
      seriesWinner: null,
      playerScore: 7,
      rivalScore: 4,
      longestRally: 8,
      aiIntensity: 0.64,
      perfectCounters: 2,
      smashes: 4,
    });
    const { container, getByText } = render(<MatchOverlay session={session} />);
    expect(container.textContent).toContain('BEST OF 3 · ROUND 1');
    expect(container.textContent).toContain('ROUND WON!');
    expect(container.textContent).toContain('ROUNDS · 1 — 0');
    expect(container.querySelector('.match-result__streak')).toBeNull();
    expect(container.textContent).not.toContain('Rematch');

    fireEvent.click(getByText('Next Round'));
    const state = useUiStore.getState();
    expect(state.screen).toBe('match');
    expect(state.matchId).toBe(1);
    expect(state.matchFormat).toBe('best-of-3');
    expect(state.seriesRoundsPlayer).toBe(1);
    expect(state.seriesRoundsRival).toBe(0);
    expect(state.winner).toBeNull();
    expect(state.phase).toBe('ready');
  });

  it('shows the series result and Rematch after the deciding round', () => {
    useUiStore.setState({
      paused: false,
      phase: 'matchEnd',
      winner: 'player',
      matchFormat: 'best-of-3',
      seriesRoundsPlayer: 2,
      seriesRoundsRival: 1,
      seriesWinner: 'player',
      playerScore: 7,
      rivalScore: 3,
      longestRally: 10,
      aiIntensity: 0.7,
      perfectCounters: 1,
      smashes: 6,
      bestStreak: 2,
      newBestStreak: true,
    });
    const { container, getByText } = render(<MatchOverlay session={session} />);
    expect(container.textContent).toContain('SERIES COMPLETE · BEST OF 3');
    expect(container.textContent).toContain('VICTORY!');
    expect(container.textContent).toContain('SERIES WON · 2 — 1');
    expect(container.textContent).toContain('NEW BEST STREAK: 2');
    expect(container.textContent).not.toContain('Next Round');

    fireEvent.click(getByText('Rematch'));
    const state = useUiStore.getState();
    expect(state.matchId).toBe(1);
    expect(state.seriesRoundsPlayer).toBe(0);
    expect(state.seriesRoundsRival).toBe(0);
    expect(state.seriesWinner).toBeNull();
  });
});
