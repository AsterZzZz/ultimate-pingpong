import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OnlineOverlayInfo } from '../net/onlineUi';
import { OnlineConnectionOverlay, OnlineStatusChip } from './OnlineStatusChip';

afterEach(cleanup);

function info(overrides: Partial<OnlineOverlayInfo> = {}): OnlineOverlayInfo {
  return {
    ownSide: 'player',
    status: 'connected',
    pingMs: 24,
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

describe('OnlineStatusChip & connection overlay (TASK-029, B-18)', () => {
  it('shows ping/RTT, pause, and reconnect states as an accessible status', () => {
    const { container, rerender } = render(<OnlineStatusChip online={info()} />);
    expect(container.querySelector('.online-chip')?.textContent).toContain('ONLINE · 24 ms');
    expect(container.querySelector('.online-chip')?.getAttribute('role')).toBe('status');
    expect(container.querySelector('.online-chip__dot')).not.toBeNull();
    // TASK-031: ping refreshes are visual-only; the live region announces ONLINE.
    expect(container.querySelector('.online-chip .sr-only')?.textContent).toBe('ONLINE');
    rerender(<OnlineStatusChip online={info({ pingMs: 180 })} />);
    expect(container.querySelector('.online-chip')?.textContent).toContain('ONLINE · 180 ms');
    expect(container.querySelector('.online-chip .sr-only')?.textContent).toBe('ONLINE');

    rerender(<OnlineStatusChip online={info({ room: { ...info().room!, paused: true } })} />);
    expect(container.textContent).toContain('PAUSED');
    expect(container.querySelector('.online-chip .sr-only')?.textContent).toBe('PAUSED');
    rerender(<OnlineStatusChip online={info({ connectionIssue: 'opponent_waiting' })} />);
    expect(container.textContent).toContain('OPPONENT RECONNECTING');
    expect(container.querySelector('.online-chip--warning')).not.toBeNull();
    rerender(<OnlineStatusChip online={info({ connectionIssue: 'self_disconnected' })} />);
    expect(container.textContent).toContain('DISCONNECTED');
    expect(container.querySelector('.online-chip--danger')).not.toBeNull();
  });

  it('renders nothing without a connection issue', () => {
    const { container } = render(<OnlineConnectionOverlay online={info()} />);
    expect(container.textContent).toBe('');
  });

  it('shows a reconnect countdown while the local socket is retrying', () => {
    const { container } = render(
      <OnlineConnectionOverlay
        online={info({
          status: 'reconnecting',
          connectionIssue: 'self_reconnecting',
          reconnectDeadline: Date.now() + 12_000,
        })}
      />,
    );
    const dialog = container.querySelector('.online-wait');
    expect(dialog?.getAttribute('role')).toBe('alertdialog');
    expect(container.textContent).toContain('RECONNECTING');
    expect(container.textContent).toMatch(/\d+s/);
    expect(container.querySelector('button')).toBeNull();
    // TASK-031: the modal takes focus so keyboard/SR users stay in the overlay.
    expect(document.activeElement).toBe(dialog);
  });

  it('shows the opponent waiting countdown and self-disconnected leave action', () => {
    const { container, rerender } = render(
      <OnlineConnectionOverlay
        online={info({
          connectionIssue: 'opponent_waiting',
          reconnectDeadline: Date.now() + 9_000,
        })}
      />,
    );
    expect(container.textContent).toContain('OPPONENT DISCONNECTED');
    expect(container.textContent).toContain('forfeit win');

    const onLeave = vi.fn();
    rerender(
      <OnlineConnectionOverlay
        online={info({ connectionIssue: 'self_disconnected', onLeave })}
      />,
    );
    expect(container.textContent).toContain('DISCONNECTED');
    const leaveButton = container.querySelector('button')!;
    expect(document.activeElement).toBe(leaveButton);
    fireEvent.click(leaveButton);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });
});
