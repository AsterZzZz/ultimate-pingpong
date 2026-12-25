import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomClient, RoomClientPublicState } from '../net/roomClient';
import type { JoinedMessage, RoomState } from '../net/protocol';
import { OnlineLobby } from './OnlineLobby';

class StubClient {
  state: RoomClientPublicState = {
    status: 'idle',
    serverUrl: 'ws://127.0.0.1:8787/ws',
    room: null,
    joined: null,
    matchStart: null,
    matchSerial: 0,
    welcome: null,
    pingMs: null,
    error: null,
    opponentLeft: null,
    roomClosed: null,
    reconnectDeadline: null,
    opponentReconnectDeadline: null,
  };
  listeners = new Set<() => void>();
  createRoom = vi.fn(async () => undefined);
  joinRoom = vi.fn(async () => undefined);
  setReady = vi.fn();
  leaveRoom = vi.fn();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getPublicState = (): RoomClientPublicState => this.state;

  set(patch: Partial<RoomClientPublicState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener();
    }
  }

  asRoomClient(): RoomClient {
    return this as unknown as RoomClient;
  }
}

const joined: JoinedMessage = {
  v: 1,
  t: 'joined',
  code: 'K7M2QX',
  playerId: 'p1',
  token: 'tok',
  side: 'player',
  host: true,
};

function lobbyRoom(overrides: Partial<RoomState> = {}): RoomState {
  return {
    code: 'K7M2QX',
    phase: 'lobby',
    hostId: 'p1',
    paused: false,
    reconnectDeadline: null,
    players: [
      { id: 'p1', side: 'player', host: true, ready: false, connected: true, rematchReady: false },
    ],
    ...overrides,
  };
}

describe('OnlineLobby (TASK-029, B-18)', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/');
  });

  it('prefills ?room=CODE, creates/joins rooms, and validates codes', async () => {
    window.history.replaceState({}, '', '/?room=k7m2qx');
    const client = new StubClient();
    const onBack = vi.fn();
    const { container, getByRole, getByLabelText } = render(
      <OnlineLobby client={client.asRoomClient()} onBack={onBack} />,
    );

    expect(container.querySelector('#online-title')?.textContent).toBe('PRIVATE ROOM');
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(container.textContent).toContain('ws://127.0.0.1:8787/ws');
    const input = getByLabelText('Room code') as HTMLInputElement;
    expect(input.value).toBe('K7M2QX');

    await act(async () => {
      fireEvent.click(getByRole('button', { name: 'Create Room' }));
    });
    expect(client.createRoom).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: 'bad' } });
    fireEvent.submit(input.closest('form')!);
    expect(container.textContent).toContain('6-character room code');
    expect(client.joinRoom).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'h3p9rt' } });
    expect(input.value).toBe('H3P9RT');
    await act(async () => {
      fireEvent.click(getByRole('button', { name: 'Join Room' }));
    });
    expect(client.joinRoom).toHaveBeenCalledWith('H3P9RT');

    act(() => {
      client.set({ error: { code: 'room_not_found', message: 'nope' } });
    });
    expect(container.querySelector('.online-error')?.textContent).toContain('Room not found');

    act(() => {
      client.set({ error: { code: 'server_offline', message: 'down' } });
    });
    expect(container.querySelector('.online-error')?.textContent).toContain('Room server offline');

    fireEvent.click(getByRole('button', { name: 'Back to Menu' }));
    expect(client.leaveRoom).toHaveBeenCalled();
    expect(onBack).toHaveBeenCalled();
  });

  it('shows the room code, join link, players, ready toggle, and lobby status', async () => {
    const client = new StubClient();
    client.set({
      status: 'connected',
      pingMs: 17,
      joined,
      room: lobbyRoom(),
    });
    const onBack = vi.fn();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });

    const { container, getByRole } = render(
      <OnlineLobby client={client.asRoomClient()} onBack={onBack} />,
    );
    expect(container.querySelector('[data-testid="room-code"]')?.textContent).toBe('K7M2QX');
    const invite = container.querySelector('.online-lobby__invite code')?.textContent ?? '';
    expect(invite).toContain('?room=K7M2QX');
    expect(container.textContent).toContain('Connected · 17 ms');
    expect(container.textContent).toContain('Waiting for an opponent');
    expect(container.textContent).toContain('Host');
    expect((getByRole('button', { name: 'Ready' }) as HTMLButtonElement).disabled).toBe(true);

    act(() => {
      client.set({
        room: lobbyRoom({
          players: [
            ...lobbyRoom().players,
            { id: 'p2', side: 'rival', host: false, ready: false, connected: true, rematchReady: false },
          ],
        }),
      });
    });
    expect(container.textContent).toContain('OPPONENT');
    expect(container.textContent).toContain('Guest · Orange side');
    const readyButton = getByRole('button', { name: 'Ready' }) as HTMLButtonElement;
    expect(readyButton.disabled).toBe(false);
    fireEvent.click(readyButton);
    expect(client.setReady).toHaveBeenCalledWith(true);

    act(() => {
      client.set({
        room: lobbyRoom({
          players: [
            { id: 'p1', side: 'player', host: true, ready: true, connected: true, rematchReady: false },
            { id: 'p2', side: 'rival', host: false, ready: false, connected: true, rematchReady: false },
          ],
        }),
      });
    });
    expect(container.textContent).toContain('Waiting for your opponent to ready up');
    expect(getByRole('button', { name: 'Cancel Ready' })).not.toBeNull();

    await act(async () => {
      fireEvent.click(getByRole('button', { name: 'Copy Join Link' }));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(container.textContent).toContain('Link Copied!');
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      expect.stringContaining('?room=K7M2QX'),
    );
    expect(container.textContent).toContain('Join link copied to clipboard.');

    // Both ready → server starting message.
    act(() => {
      client.set({
        room: lobbyRoom({
          players: [
            { id: 'p1', side: 'player', host: true, ready: true, connected: true, rematchReady: false },
            { id: 'p2', side: 'rival', host: false, ready: true, connected: true, rematchReady: false },
          ],
        }),
      });
    });
    expect(container.textContent).toContain('Both players ready');
  });

  it('handles opponent waiting/reconnecting states, closed rooms, and Escape to back', () => {
    const client = new StubClient();
    client.set({
      status: 'connected',
      joined,
      room: lobbyRoom({
        players: [
          ...lobbyRoom().players,
          { id: 'p2', side: 'rival', host: false, ready: false, connected: false, rematchReady: false },
        ],
      }),
    });
    const onBack = vi.fn();
    const { container } = render(
      <OnlineLobby client={client.asRoomClient()} onBack={onBack} />,
    );
    expect(container.textContent).toContain('reconnecting…');
    expect((container.querySelector('.online-lobby__actions button') as HTMLButtonElement).disabled).toBe(true);

    act(() => {
      client.set({
        room: lobbyRoom({ phase: 'ended' }),
      });
    });
    expect(container.textContent).toContain('Room ended.');

    act(() => {
      client.set({
        joined: null,
        room: null,
        roomClosed: { v: 1, t: 'roomClosed', code: 'K7M2QX', reason: 'host_left' },
      });
    });
    expect(container.textContent).toContain('Room K7M2QX closed');
    expect(container.textContent).toContain('host left');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(client.leaveRoom).toHaveBeenCalled();
    expect(onBack).toHaveBeenCalled();
  });

  it('handles the create/join offline rejection path gracefully', async () => {
    const client = new StubClient();
    client.createRoom = vi.fn(async () => {
      client.set({
        status: 'offline',
        error: { code: 'server_offline', message: 'down' },
      });
      throw new Error('offline');
    });
    const { container, getByRole } = render(
      <OnlineLobby client={client.asRoomClient()} onBack={vi.fn()} />,
    );
    await act(async () => {
      fireEvent.click(getByRole('button', { name: 'Create Room' }));
    });
    expect(container.querySelector('.online-error')?.textContent).toContain('Room server offline');
    expect((getByRole('button', { name: 'Create Room' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
