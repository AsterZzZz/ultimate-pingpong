import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialUiState, useUiStore } from '../app/store';
import { MatchSession } from '../game/matchSession';
import type { OnlineOverlayInfo } from '../net/onlineUi';
import { MatchOverlay } from './MatchOverlay';

const session = new MatchSession();

function onlineInfo(overrides: Partial<OnlineOverlayInfo> = {}): OnlineOverlayInfo {
  return {
    ownSide: 'player',
    status: 'connected',
    pingMs: 31,
    room: {
      code: 'K7M2QX',
      phase: 'playing',
      hostId: 'p1',
      paused: false,
      reconnectDeadline: null,
      players: [
        { id: 'p1', side: 'player', host: true, ready: false, connected: true, rematchReady: false },
        { id: 'p2', side: 'rival', host: false, ready: false, connected: true, rematchReady: false },
      ],
    },
    joined: {
      v: 1,
      t: 'joined',
      code: 'K7M2QX',
      playerId: 'p1',
      token: 'tok',
      side: 'player',
      host: true,
    },
    opponentLeft: null,
    roomClosed: null,
    rematchReady: false,
    opponentRematchReady: false,
    connectionIssue: 'none',
    reconnectDeadline: null,
    onPauseToggle: vi.fn(),
    onRematch: vi.fn(),
    onLeave: vi.fn(),
    ...overrides,
  };
}

describe('MatchOverlay online mode (TASK-029, B-18)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useUiStore.setState(createInitialUiState());
    useUiStore.setState({
      screen: 'match',
      matchMode: 'online',
      phase: 'ready',
      server: 'player',
      playerScore: 2,
      rivalScore: 1,
      playerHp: 84,
      rivalHp: 76,
    });
  });

  afterEach(cleanup);

  it('replaces the AI meter with the online chip, relabels the opponent, and routes pause', () => {
    const online = onlineInfo();
    useUiStore.setState({ server: 'rival' });
    const { container } = render(<MatchOverlay session={session} online={online} />);

    expect(container.querySelector('.online-chip')?.textContent).toContain('ONLINE · 31 ms');
    expect(container.querySelector('.ai-meter')).toBeNull();
    expect(container.querySelector('.coach-hint')).toBeNull();
    expect(container.querySelector('.score-hud__side--rival .score-hud__label')?.textContent).toBe(
      'OPPONENT',
    );
    expect(container.querySelector('.serve-hint')?.textContent).toContain('OPPONENT SERVE');
    const live = container.querySelector('.score-hud .sr-only[aria-live="polite"]');
    expect(live?.textContent).toContain('Score: you 2, opponent 1.');
    expect(live?.textContent).toContain('Opponent serve.');
    expect(live?.textContent).toContain('Your racket 84 HP, opponent racket 76 HP.');

    const pause = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Pause',
    );
    expect(pause).not.toBeUndefined();
    fireEvent.click(pause!);
    expect(online.onPauseToggle).toHaveBeenCalledTimes(1);
    expect(online.onPauseToggle).toHaveBeenCalledWith(true);
    // Local pause state is owned by server snapshots in online mode.
    expect(useUiStore.getState().paused).toBe(false);

    const leave = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Leave Match',
    );
    fireEvent.click(leave!);
    expect(online.onLeave).toHaveBeenCalledTimes(1);
  });

  it('remaps HP for the rival-side human perspective in the HUD/SR summary', () => {
    useUiStore.setState({ playerHp: 70, rivalHp: 45, playerScore: 1, rivalScore: 3 });
    const online = onlineInfo({ ownSide: 'rival' });
    const { container } = render(<MatchOverlay session={session} online={online} />);
    const live = container.querySelector('.score-hud .sr-only[aria-live="polite"]');
    expect(live?.textContent).toContain('Score: you 1, opponent 3.');
    expect(live?.textContent).toContain('Your racket 45 HP, opponent racket 70 HP.');
  });

  it('uses the online pause branch and suppresses pause behind a connection overlay', () => {
    useUiStore.setState({ paused: true });
    const online = onlineInfo();
    const { container, rerender } = render(
      <MatchOverlay session={session} online={online} />,
    );
    const panel = container.querySelector('.pause-panel') as HTMLElement;
    expect(panel.textContent).toContain('ONLINE MATCH PAUSED');
    expect(panel.textContent).not.toContain('Restart Match');
    fireEvent.click(within(panel).getByRole('button', { name: 'Resume' }));
    expect(online.onPauseToggle).toHaveBeenCalledTimes(1);
    expect(online.onPauseToggle).toHaveBeenCalledWith(false);
    fireEvent.click(within(panel).getByRole('button', { name: 'Leave Match (Forfeit)' }));
    expect(online.onLeave).toHaveBeenCalledTimes(1);

    rerender(
      <MatchOverlay
        session={session}
        online={onlineInfo({
          connectionIssue: 'opponent_waiting',
          reconnectDeadline: Date.now() + 10_000,
        })}
      />,
    );
    expect(container.querySelector('.pause-panel')).toBeNull();
    expect(container.querySelector('.online-wait')?.textContent).toContain(
      'OPPONENT DISCONNECTED',
    );
    expect(container.querySelector('.online-chip')?.textContent).toContain(
      'OPPONENT RECONNECTING',
    );
  });

  it('renders the online result screen with Rematch/Leave and forfeit states', () => {
    useUiStore.setState({
      phase: 'matchEnd',
      winner: 'player',
      playerScore: 7,
      rivalScore: 4,
      perfectCounters: 2,
      smashes: 3,
      longestRally: 9,
      paused: false,
    });
    const online = onlineInfo();
    const { container, rerender } = render(
      <MatchOverlay session={session} online={online} />,
    );
    const result = container.querySelector('.match-result--online') as HTMLElement;
    expect(result.textContent).toContain('ONLINE MATCH');
    expect(result.textContent).toContain('VICTORY!');
    expect(result.textContent).toContain('YOU 7 — 4 OPPONENT');
    expect(result.textContent).toContain('Perfect Counters 2 · Smashes 3');
    expect(result.textContent).toContain('Longest Rally 9');
    expect(result.textContent).not.toContain('Final AI Level');
    expect(result.textContent).not.toContain('BEST STREAK');
    fireEvent.click(within(result).getByRole('button', { name: 'Rematch' }));
    expect(online.onRematch).toHaveBeenCalledTimes(1);
    fireEvent.click(within(result).getByRole('button', { name: 'Leave' }));
    expect(online.onLeave).toHaveBeenCalledTimes(1);

    rerender(
      <MatchOverlay
        session={session}
        online={onlineInfo({ rematchReady: true })}
      />,
    );
    const waiting = container.querySelector('.match-result--online') as HTMLElement;
    const rematch = within(waiting).getByRole('button', { name: 'Waiting for Opponent…' });
    expect((rematch as HTMLButtonElement).disabled).toBe(true);
    expect(waiting.textContent).toContain('You are ready for a rematch');

    rerender(
      <MatchOverlay
        session={session}
        online={onlineInfo({
          opponentLeft: { v: 1, t: 'opponentLeft', side: 'rival', forfeit: true },
        })}
      />,
    );
    const forfeit = container.querySelector('.match-result--online') as HTMLElement;
    expect(forfeit.textContent).toContain('ONLINE MATCH · FORFEIT');
    expect(forfeit.textContent).toContain('Opponent left — victory by forfeit.');
    expect(within(forfeit).queryByRole('button', { name: /Rematch/ })).toBeNull();
    expect(within(forfeit).getByRole('button', { name: 'Leave' })).not.toBeNull();
  });

  it('shows DEFEAT and local defeat audio/labels for a loss', () => {
    useUiStore.setState({ phase: 'matchEnd', winner: 'rival', playerScore: 2, rivalScore: 7 });
    const { container } = render(
      <MatchOverlay session={session} online={onlineInfo()} />,
    );
    const result = container.querySelector('.match-result--online') as HTMLElement;
    expect(result.textContent).toContain('DEFEAT');
    expect(result.textContent).toContain('YOU 2 — 7 OPPONENT');
  });
});
