import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInitialUiState, useUiStore } from '../app/store';
import { MatchSession } from '../game/matchSession';
import { MatchOverlay } from './MatchOverlay';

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
      useUiStore.setState({ onboarding: { playerReturns: 1, markerHits: 0, smashes: 0 } });
    });
    rerender(<MatchOverlay session={session} />);
    expect(container.querySelector('.coach-hint--marker')?.textContent).toContain('gold diamond');

    act(() => {
      useUiStore.setState({ onboarding: { playerReturns: 1, markerHits: 1, smashes: 0 } });
    });
    rerender(<MatchOverlay session={session} />);
    expect(container.querySelector('.coach-hint--smash')?.textContent).toContain('RMB / Shift');

    act(() => {
      useUiStore.setState({ onboarding: { playerReturns: 2, markerHits: 1, smashes: 1 } });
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
});
