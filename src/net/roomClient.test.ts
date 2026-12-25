// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket as WsWebSocket } from 'ws';
import { startRoomServer } from '../../server/wsServer';
import type { RoomServerHandle } from '../../server/wsServer';
import {
  RoomClient,
  buildJoinLink,
  readRoomCodeFromSearch,
  readRoomServerOverride,
  resolveRoomServerUrl,
} from './roomClient';

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 4000,
  label = 'condition',
): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error(`Timed out waiting for ${label}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('RoomClient URL and link helpers (TASK-029)', () => {
  it('derives the room server URL from the page host and honours overrides', () => {
    expect(resolveRoomServerUrl({ protocol: 'http:', hostname: '192.168.1.20' })).toBe(
      'ws://192.168.1.20:8787/ws',
    );
    expect(resolveRoomServerUrl({ protocol: 'https:', hostname: 'example.test' })).toBe(
      'wss://example.test:8787/ws',
    );
    expect(resolveRoomServerUrl({ protocol: 'http:', hostname: 'pc' }, 'ws://override:9000/ws')).toBe(
      'ws://override:9000/ws',
    );
    expect(resolveRoomServerUrl({})).toBe('ws://127.0.0.1:8787/ws');
  });

  it('builds and parses ?room=CODE join links', () => {
    expect(
      buildJoinLink('k7m2qx', { origin: 'http://192.168.1.20', pathname: '/ultimate-pingpong/' }),
    ).toBe('http://192.168.1.20/ultimate-pingpong/?room=K7M2QX');
    expect(readRoomCodeFromSearch('?room=k7m2qx')).toBe('K7M2QX');
    expect(readRoomCodeFromSearch('?foo=1&room=H3P9RT')).toBe('H3P9RT');
    expect(readRoomCodeFromSearch('?room=bad')).toBeNull();
    expect(readRoomCodeFromSearch('')).toBeNull();

    // Runtime ?ws= override is preserved in invite links (single-port proxy hosting).
    expect(
      buildJoinLink('K7M2QX', {
        origin: 'http://192.168.1.20',
        pathname: '/ultimate-pingpong/',
        search: '?ws=ws%3A%2F%2F192.168.1.20%2Fws',
      }),
    ).toBe(
      'http://192.168.1.20/ultimate-pingpong/?room=K7M2QX&ws=ws%3A%2F%2F192.168.1.20%2Fws',
    );
  });

  it('reads runtime ?ws= overrides and rejects non-WebSocket schemes', () => {
    expect(readRoomServerOverride('?ws=ws%3A%2F%2F192.168.1.20%2Fws')).toBe(
      'ws://192.168.1.20/ws',
    );
    expect(readRoomServerOverride('?ws=wss%3A%2F%2Fpingpong.example.com%2Fws')).toBe(
      'wss://pingpong.example.com/ws',
    );
    expect(readRoomServerOverride('?ws=ws://127.0.0.1:8787/ws')).toBe(
      'ws://127.0.0.1:8787/ws',
    );
    expect(readRoomServerOverride('?ws=http%3A%2F%2F192.168.1.20%2Fws')).toBeNull();
    expect(readRoomServerOverride('?ws=not-a-url')).toBeNull();
    expect(readRoomServerOverride('?foo=1')).toBeNull();
    expect(readRoomServerOverride('')).toBeNull();
  });
});

describe('RoomClient over a real room server (TASK-029)', () => {
  let server: RoomServerHandle | null = null;
  const clients: RoomClient[] = [];
  let latestSockets: WsWebSocket[] = [];

  afterEach(async () => {
    for (const client of clients) {
      client.leaveRoom();
    }
    clients.length = 0;
    latestSockets = [];
    if (server) {
      await server.close();
      server = null;
    }
    await delay(20);
  });

  const createClient = (url: string, reconnectGraceMs = 2_000): RoomClient => {
    const client = new RoomClient({
      serverUrl: url,
      reconnectGraceMs,
      connectTimeoutMs: 2_000,
      socketFactory: (target) => {
        const socket = new WsWebSocket(target);
        latestSockets.push(socket);
        return socket as unknown as WebSocket;
      },
    });
    clients.push(client);
    return client;
  };

  const startServer = async (options: {
    code?: string;
    reconnectGraceMs?: number;
    simulationIntervalMs?: number;
  } = {}): Promise<string> => {
    server = await startRoomServer({
      port: 0,
      host: '127.0.0.1',
      simulationIntervalMs: options.simulationIntervalMs ?? 0,
      housekeepingIntervalMs: 0,
      heartbeatIntervalMs: 60_000,
      managerOptions: {
        pointsToWin: 2,
        readyTicks: 1,
        pointPauseTicks: 1,
        reconnectGraceMs: options.reconnectGraceMs ?? 5_000,
        roomTtlMs: 60_000,
        heartbeatTimeoutMs: 600_000,
        generateCode: () => options.code ?? 'K7M2QX',
        generateSeed: () => 20261225,
      },
    });
    return `ws://127.0.0.1:${server.port}/ws`;
  };

  it('supports create/join/ready, ping RTT, server errors, pause, and leave forfeit', async () => {
    const url = await startServer({ simulationIntervalMs: 8 });
    const host = createClient(url);
    const guest = createClient(url);
    const extra = createClient(url);

    await host.createRoom();
    await waitFor(() => host.joined?.code === 'K7M2QX', 3000, 'host joined');
    expect(host.room?.players).toHaveLength(1);
    expect(host.room?.phase).toBe('lobby');

    await guest.joinRoom('bad');
    expect(guest.error?.code).toBe('invalid_code');
    await guest.joinRoom('ZZZZZZ');
    await waitFor(() => guest.error?.code === 'room_not_found', 3000, 'room_not_found');
    await guest.joinRoom(' k7m2qx ');
    await waitFor(() => guest.joined?.side === 'rival', 3000, 'guest joined');
    expect(guest.room?.players).toHaveLength(2);

    await extra.joinRoom('K7M2QX');
    await waitFor(() => extra.error?.code === 'room_full', 3000, 'room_full');

    host.pingNow();
    await waitFor(() => host.pingMs !== null, 3000, 'ping pong');
    expect(host.pingMs).toBeGreaterThanOrEqual(0);

    host.setReady(true);
    await waitFor(
      () => host.room?.players.find((player) => player.id === host.joined?.playerId)?.ready === true,
      3000,
      'host ready',
    );
    expect(host.matchStart).toBeNull();
    guest.setReady(true);
    await waitFor(() => host.matchStart !== null, 3000, 'match start');
    expect(host.matchSerial).toBe(1);
    expect(host.matchStart).toMatchObject({ seed: 20261225, pointsToWin: 2 });
    await waitFor(() => host.room?.phase === 'playing', 3000, 'playing room');
    await waitFor(() => host.pendingSnapshots.length > 0, 3000, 'initial snapshot');
    const initial = host.pendingSnapshots[0].snapshot;
    expect(initial).toMatchObject({ seq: 1, tick: 0, phase: 'ready' });
    expect(host.pendingEvents.some((entry) => entry.envelope.event.type === 'racketHp')).toBe(
      true,
    );

    // TASK-031 performance: 30 Hz snapshots queue for the match controller and
    // must not notify React/UI subscribers (event-driven HUD, no per-frame state).
    let notifications = 0;
    const unsubscribe = host.subscribe(() => {
      notifications += 1;
    });
    const snapshotsBefore = host.pendingSnapshots.length;
    await waitFor(
      () => host.pendingSnapshots.length > snapshotsBefore,
      2000,
      'live snapshots',
    );
    unsubscribe();
    expect(notifications).toBeLessThanOrEqual(2);

    host.requestPauseToggle();
    await waitFor(() => host.room?.paused === true, 3000, 'server pause');
    await waitFor(
      () =>
        host.pendingSnapshots.length > 0 &&
        host.pendingSnapshots[host.pendingSnapshots.length - 1].snapshot.paused === true,
      3000,
      'paused snapshot',
    );
    await waitFor(() => guest.room?.paused === true, 3000, 'guest sees pause');
    guest.requestPauseToggle();
    await waitFor(() => host.room?.paused === false, 3000, 'server resume');

    host.leaveRoom();
    await waitFor(
      () => guest.getPublicState().opponentLeft?.forfeit === true,
      3000,
      'opponent left forfeit notice',
    );
    expect(host.status).toBe('idle');
  });

  it('auto-reconnects with the seat token and resumes the same side', async () => {
    const url = await startServer();
    const host = createClient(url);
    const guest = createClient(url, 2_000);
    await host.createRoom();
    await waitFor(() => host.joined !== null, 3000, 'host joined');
    await guest.joinRoom(host.joined?.code ?? '');
    await waitFor(() => guest.joined?.side === 'rival', 3000, 'guest joined');
    const guestPlayerId = guest.joined?.playerId;
    host.pingNow();
    await waitFor(() => host.pingMs !== null, 3000, 'host ping');
    guest.pingNow();
    await waitFor(() => guest.pingMs !== null, 3000, 'guest ping');
    host.setReady(true);
    guest.setReady(true);
    await waitFor(() => host.matchStart !== null && guest.matchStart !== null, 3000, 'match start');

    // Abruptly drop the guest's socket (not an intentional leave).
    const guestSocket = latestSockets[latestSockets.length - 1];
    guestSocket.close();
    await waitFor(() => guest.status === 'reconnecting', 3000, 'guest reconnecting');
    expect(guest.getPublicState().reconnectDeadline).not.toBeNull();
    await waitFor(() => host.room?.paused === true, 3000, 'host sees disconnect pause');
    expect(host.room?.reconnectDeadline).not.toBeNull();

    await waitFor(() => guest.status === 'connected', 4000, 'guest reconnected');
    expect(guest.joined?.playerId).toBe(guestPlayerId);
    expect(guest.joined?.side).toBe('rival');
    await waitFor(() => host.room?.paused === false, 3000, 'host sees reconnect resume');
    expect(host.room?.players.every((player) => player.connected)).toBe(true);
  });

  it('marks the client disconnected when recalculation exceeds its grace window', async () => {
    const url = await startServer({ reconnectGraceMs: 5_000 });
    const client = createClient(url, 80);
    await client.createRoom();
    await waitFor(() => client.joined !== null, 3000, 'joined');
    await client.connect();
    const socket = latestSockets[latestSockets.length - 1];
    socket.close();
    await waitFor(() => client.status === 'reconnecting', 3000, 'reconnecting');
    await waitFor(() => client.status === 'disconnected', 3000, 'disconnected after grace');
    expect(client.error?.code).toBe('server_offline');
    expect(client.getPublicState().reconnectDeadline).toBeNull();
  });

  it('surfaces room_closed when the host leaves the lobby', async () => {
    const url = await startServer();
    const host = createClient(url);
    const guest = createClient(url);
    await host.createRoom();
    await waitFor(() => host.joined !== null, 3000, 'host joined');
    await guest.joinRoom(host.joined?.code ?? '');
    await waitFor(() => guest.joined !== null, 3000, 'guest joined');
    host.leaveRoom();
    await waitFor(() => guest.getPublicState().roomClosed?.reason === 'host_left', 3000, 'room closed');
    expect(guest.getPublicState().room).toBeNull();
    expect(guest.getPublicState().joined).toBeNull();
  });

  it('reports server_offline when no room server is reachable', async () => {
    const unreachable = new RoomClient({
      serverUrl: 'ws://127.0.0.1:1/ws',
      connectTimeoutMs: 400,
      reconnectGraceMs: 200,
    });
    await expect(unreachable.createRoom()).rejects.toThrow();
    expect(['offline', 'disconnected']).toContain(unreachable.status);
    expect(unreachable.error?.code).toBe('server_offline');
    unreachable.leaveRoom();
  });
});
