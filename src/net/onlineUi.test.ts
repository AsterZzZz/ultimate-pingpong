import { describe, expect, it } from 'vitest';
import type { RoomClientPublicState } from './roomClient';
import {
  buildOnlineOverlayInfo,
  describeOnlineStatus,
  describeRoomError,
  type OnlineOverlayCallbacks,
} from './onlineUi';
import type { RoomState } from './protocol';

const callbacks: OnlineOverlayCallbacks = {
  onPauseToggle: () => undefined,
  onRematch: () => undefined,
  onLeave: () => undefined,
};

function room(overrides: Partial<RoomState> = {}): RoomState {
  return {
    code: 'K7M2QX',
    phase: 'lobby',
    hostId: 'p1',
    paused: false,
    reconnectDeadline: null,
    players: [
      { id: 'p1', side: 'player', host: true, ready: false, connected: true, rematchReady: false },
      { id: 'p2', side: 'rival', host: false, ready: false, connected: true, rematchReady: false },
    ],
    ...overrides,
  };
}

function state(overrides: Partial<RoomClientPublicState> = {}): RoomClientPublicState {
  return {
    status: 'connected',
    serverUrl: 'ws://127.0.0.1:8787/ws',
    room: room(),
    joined: {
      v: 1,
      t: 'joined',
      code: 'K7M2QX',
      playerId: 'p1',
      token: 'tok',
      side: 'player',
      host: true,
    },
    matchStart: null,
    matchSerial: 0,
    welcome: null,
    pingMs: 18,
    error: null,
    opponentLeft: null,
    roomClosed: null,
    reconnectDeadline: null,
    opponentReconnectDeadline: null,
    ...overrides,
  };
}

describe('online overlay view-model helpers (TASK-029)', () => {
  it('returns null until a seat is joined', () => {
    expect(buildOnlineOverlayInfo(state({ joined: null, room: null }), callbacks)).toBeNull();
  });

  it('projects own/opponent info, rematch flags, and callbacks', () => {
    const info = buildOnlineOverlayInfo(
      state({
        room: room({
          phase: 'ended',
          players: [
            { id: 'p1', side: 'player', host: true, ready: false, connected: true, rematchReady: true },
            { id: 'p2', side: 'rival', host: false, ready: false, connected: true, rematchReady: false },
          ],
        }),
        opponentLeft: { v: 1, t: 'opponentLeft', side: 'rival', forfeit: true },
      }),
      callbacks,
    );
    expect(info).toMatchObject({
      ownSide: 'player',
      status: 'connected',
      pingMs: 18,
      rematchReady: true,
      opponentRematchReady: false,
      connectionIssue: 'none',
      reconnectDeadline: null,
    });
    expect(info?.opponentLeft?.forfeit).toBe(true);
    expect(info?.onPauseToggle).toBe(callbacks.onPauseToggle);
    expect(info?.onLeave).toBe(callbacks.onLeave);
  });

  it('derives reconnect countdowns for self and opponent disconnects', () => {
    const selfReconnect = buildOnlineOverlayInfo(
      state({ status: 'reconnecting', reconnectDeadline: 12_000 }),
      callbacks,
    );
    expect(selfReconnect).toMatchObject({
      connectionIssue: 'self_reconnecting',
      reconnectDeadline: 12_000,
    });
    expect(describeOnlineStatus(selfReconnect!)).toBe('RECONNECTING');

    const selfDisconnected = buildOnlineOverlayInfo(
      state({ status: 'disconnected' }),
      callbacks,
    );
    expect(selfDisconnected?.connectionIssue).toBe('self_disconnected');
    expect(describeOnlineStatus(selfDisconnected!)).toBe('DISCONNECTED');

    const opponentWaiting = buildOnlineOverlayInfo(
      state({
        room: room({
          phase: 'playing',
          paused: true,
          reconnectDeadline: 999,
          players: [
            { id: 'p1', side: 'player', host: true, ready: false, connected: true, rematchReady: false },
            { id: 'p2', side: 'rival', host: false, ready: false, connected: false, rematchReady: false },
          ],
        }),
        opponentReconnectDeadline: 33_000,
      }),
      callbacks,
    );
    expect(opponentWaiting).toMatchObject({
      connectionIssue: 'opponent_waiting',
      reconnectDeadline: 33_000,
    });
    expect(describeOnlineStatus(opponentWaiting!)).toBe('OPPONENT RECONNECTING');

    const paused = buildOnlineOverlayInfo(
      state({ room: room({ phase: 'playing', paused: true }) }),
      callbacks,
    );
    expect(paused?.connectionIssue).toBe('none');
    expect(describeOnlineStatus(paused!)).toBe('PAUSED');
    expect(describeOnlineStatus(buildOnlineOverlayInfo(state(), callbacks)!)).toBe(
      'ONLINE · 18 ms',
    );
    expect(
      describeOnlineStatus(
        buildOnlineOverlayInfo(state({ pingMs: null }), callbacks)!,
      ),
    ).toBe('ONLINE');
  });

  it('maps room error codes to actionable copy', () => {
    expect(describeRoomError('room_not_found')).toContain('Room not found');
    expect(describeRoomError('room_full')).toContain('full');
    expect(describeRoomError('server_offline')).toContain('Room server offline');
    expect(describeRoomError('version_mismatch')).toContain('versions do not match');
    expect(describeRoomError('invalid_code')).toContain('6-character');
    expect(describeRoomError('rate_limited')).toContain('Too many');
    expect(describeRoomError('unknown_code')).toContain('Room server error');
  });
});
