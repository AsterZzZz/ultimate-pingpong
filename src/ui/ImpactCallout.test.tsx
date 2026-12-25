import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialUiState, useUiStore } from '../app/store';
import { IMPACT } from '../game/tuning';
import { ImpactCallout } from './ImpactCallout';

describe('ImpactCallout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useUiStore.setState(createInitialUiState());
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('renders the active callout with its tier class and clears after the callout window', () => {
    const { container } = render(<ImpactCallout />);
    expect(container.textContent).toBe('');

    act(() => {
      useUiStore.getState().showImpactCallout('PERFECT COUNTER!', 'PERFECT_COUNTER', 'player');
    });

    const banner = container.querySelector('.impact-callout__banner');
    expect(banner?.textContent).toBe('PERFECT COUNTER!');
    expect(banner?.className).toContain('impact-callout__banner--PERFECT_COUNTER');
    expect(banner?.className).toContain('impact-callout__banner--player');

    act(() => {
      vi.advanceTimersByTime(IMPACT.calloutMs + 1);
    });

    expect(useUiStore.getState().callout).toBeNull();
    expect(container.textContent).toBe('');
  });

  it('renders rival callouts with the rival side class', () => {
    const { container } = render(<ImpactCallout />);
    act(() => {
      useUiStore.getState().showImpactCallout('RIVAL SMASH!', 'RIVAL_SMASH', 'rival');
    });

    const banner = container.querySelector('.impact-callout__banner');
    expect(banner?.textContent).toBe('RIVAL SMASH!');
    expect(banner?.className).toContain('impact-callout__banner--RIVAL_SMASH');
    expect(banner?.className).toContain('impact-callout__banner--rival');
  });

  it('renders danger-toned RACKET BROKE! callouts and auto-clears HP cues (TASK-027)', () => {
    const { container } = render(<ImpactCallout />);
    act(() => {
      useUiStore.getState().showImpactCallout('RACKET BROKE!', 'RIVAL_SMASH', 'player', 'danger');
      useUiStore.getState().showHpCue('−12 HP', 'drain', 'rival');
    });

    const banner = container.querySelector('.impact-callout__banner');
    expect(banner?.textContent).toBe('RACKET BROKE!');
    expect(banner?.className).toContain('impact-callout__banner--tone-danger');
    const cue = container.querySelector('.hp-cue__banner');
    expect(cue?.textContent).toBe('−12 HP');
    expect(cue?.className).toContain('hp-cue__banner--drain');
    expect(cue?.className).toContain('hp-cue__banner--rival');
    expect(container.querySelector('.hp-cue')?.getAttribute('aria-hidden')).toBe('true');

    act(() => {
      vi.advanceTimersByTime(850);
    });
    // Still visible just before the main callout window ends.
    expect(useUiStore.getState().hpCue?.text).toBe('−12 HP');
    expect(useUiStore.getState().callout?.text).toBe('RACKET BROKE!');

    act(() => {
      vi.advanceTimersByTime(260);
    });
    expect(useUiStore.getState().hpCue).toBeNull();
    expect(container.querySelector('.hp-cue__banner')).toBeNull();
    expect(useUiStore.getState().callout).toBeNull();
  });
});
