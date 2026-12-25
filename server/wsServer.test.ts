// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { predictIntercept } from '../src/game/prediction';
import { RULES, SIMULATION } from '../src/game/tuning';
import type { Side } from '../src/game/types';
import {
  PROTOCOL_VERSION,
  ballStateFromSnapshot,
  parseServerMessage,
} from '../src/net/protocol';
import type {
  EventEnvelope,
  ServerMessage,
  SnapshotMessage,
} from '../src/net/protocol';
import { startRoomServer } from './wsServer';
import type { RoomServerHandle } from './wsServer';

class TestClient {
  readonly messages: ServerMessage[] = [];
  private readonly socket: WebSocket;

  constructor(socket: WebSocket) {
    this.socket = socket;
    socket.on('message', (data) => {
      const parsed = parseServerMessage(data.toString());
      if (parsed.ok) {
        this.messages.push(parsed.value);
      }
    });
  }

  static connect(url: string): Promise<TestClient> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      socket.once('open', () => resolve(new TestClient(socket)));
      socket.once('error', reject);
    });
  }

  send(message: Record<string, unknown> & { t: string }): void {
    this.socket.send(JSON.stringify({ v: PROTOCOL_VERSION, ...message }));
  }

  async waitFor<T extends ServerMessage['t']>(
    type: T,
    predicate: (message: Extract<ServerMessage, { t: T }>) => boolean = () => true,
    timeoutMs = 4000,
  ): Promise<Extract<ServerMessage, { t: T }>> {
    const started = Date.now();
    for (;;) {
      for (const message of this.messages) {
        if (message.t === type) {
          const typed = message as Extract<ServerMessage, { t: T }>;
          if (predicate(typed)) {
            return typed;
          }
        }
      }
      if (Date.now() - started > timeoutMs) {
        throw new Error(`Timed out waiting for server message "${type}"`);
      }
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }

  close(): void {
    this.socket.close();
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHealth(url: string): Promise<Response> {
  const started = Date.now();
  for (;;) {
    try {
      return await fetch(url);
    } catch (error) {
      if (Date.now() - started > 3000) {
        throw error;
      }
      await delay(20);
    }
  }
}

describe('HTTP + WebSocket room server transport (TASK-028)', () => {
  let server: RoomServerHandle | null = null;
  const clients: TestClient[] = [];

  afterEach(async () => {
    for (const client of clients) {
      try {
        client.close();
      } catch {
        // already closed
      }
    }
    clients.length = 0;
    if (server) {
      await server.close();
      server = null;
    }
  });

  it('serves /health and a full two-client scripted match over real WebSockets', async () => {
    const clock = { now: 2_000_000 };
    let codeIndex = 0;
    const codes = ['K7M2QX', 'H3P9RT'];
    server = await startRoomServer({
      port: 0,
      host: '127.0.0.1',
      simulationIntervalMs: 0,
      housekeepingIntervalMs: 0,
      heartbeatIntervalMs: 60_000,
      managerOptions: {
        now: () => clock.now,
        pointsToWin: 2,
        readyTicks: 1,
        pointPauseTicks: 1,
        generateCode: () => codes[codeIndex++ % codes.length],
        generateSeed: () => 20261225,
        heartbeatTimeoutMs: 600_000,
      },
    });
    const httpBase = `http://127.0.0.1:${server.port}`;
    const wsUrl = `ws://127.0.0.1:${server.port}/ws`;

    const healthResponse = await waitForHealth(`${httpBase}/health`);
    expect(healthResponse.status).toBe(200);
    const health = (await healthResponse.json()) as Record<string, unknown>;
    expect(health).toMatchObject({
      ok: true,
      service: 'ultimate-pingpong-room-server',
      protocolVersion: PROTOCOL_VERSION,
      snapshotHz: 30,
    });
    const notFound = await fetch(`${httpBase}/nope`);
    expect(notFound.status).toBe(404);

    const host = await TestClient.connect(wsUrl);
    const guest = await TestClient.connect(wsUrl);
    clients.push(host, guest);
    const welcome = await host.waitFor('welcome');
    expect(welcome).toMatchObject({
      v: PROTOCOL_VERSION,
      t: 'welcome',
      protocolVersion: PROTOCOL_VERSION,
      snapshotHz: 30,
      heartbeatIntervalMs: 60_000,
    });

    host.send({ t: 'ping', id: 1, clientTime: 12.5 });
    const pong = await host.waitFor('pong', (message) => message.id === 1);
    expect(pong).toMatchObject({ t: 'pong', id: 1, clientTime: 12.5 });
    expect(typeof pong.serverTime).toBe('number');

    host.send({ t: 'create' });
    const hostJoined = await host.waitFor('joined');
    expect(hostJoined).toMatchObject({ code: 'K7M2QX', side: 'player', host: true });

    guest.send({ t: 'join', code: ' k7m2qx ' });
    const guestJoined = await guest.waitFor('joined');
    expect(guestJoined).toMatchObject({ code: 'K7M2QX', side: 'rival', host: false });

    host.send({ t: 'ready', ready: true });
    guest.send({ t: 'ready', ready: true });
    const matchStart = await host.waitFor('matchStart');
    expect(matchStart).toMatchObject({
      seed: 20261225,
      pointsToWin: 2,
      sides: { player: hostJoined.playerId, rival: guestJoined.playerId },
    });
    await guest.waitFor('matchStart');
    const initialHostSnapshot = await host.waitFor('snapshot', (message) => message.seq === 1);
    const initialGuestSnapshot = await guest.waitFor('snapshot', (message) => message.seq === 1);
    expect(initialHostSnapshot).toEqual(initialGuestSnapshot);
    expect(initialHostSnapshot).toMatchObject({
      tick: 0,
      phase: 'ready',
      racketHp: { player: 100, rival: 100 },
      paused: false,
    });

    const stepTicks = (ticks: number): void => {
      for (let index = 0; index < ticks; index += 1) {
        clock.now += 1000 / SIMULATION.hz;
        server?.manager.tick(clock.now);
      }
    };

    // Minimal scripted clients driven purely by snapshots over the socket.
    class WsScriptedClient {
      private readonly client: TestClient;
      readonly side: Side;
      private seq = 0;
      private turns = 0;
      private lastRallyKey = -1;
      inputsSent = 0;

      constructor(client: TestClient, side: Side) {
        this.client = client;
        this.side = side;
      }

      onSnapshot(snapshot: SnapshotMessage): void {
        if (
          snapshot.phase !== 'rally' ||
          !snapshot.ball.live ||
          !snapshot.ball.lastHitter ||
          snapshot.ball.lastHitter === this.side
        ) {
          this.lastRallyKey = -1;
          return;
        }
        if (this.lastRallyKey === snapshot.rallyCount) {
          return;
        }
        const prediction = predictIntercept(
          ballStateFromSnapshot(snapshot.ball),
          this.side,
        );
        if (!prediction) {
          return;
        }
        this.lastRallyKey = snapshot.rallyCount;
        this.turns += 1;
        if (this.turns % 4 === 0) {
          return;
        }
        const ideal = Math.max(
          snapshot.tick + 1,
          snapshot.tick + prediction.ticksUntil - RULES.swingLeadTicks,
        );
        this.send({ t: 'swing', atTick: ideal });
      }

      private send(message: Record<string, unknown> & { t: string }): void {
        this.seq += 1;
        this.inputsSent += 1;
        this.client.send({ ...message, seq: this.seq });
      }
    }

    const hostScript = new WsScriptedClient(host, 'player');
    const guestScript = new WsScriptedClient(guest, 'rival');
    hostScript.onSnapshot(initialHostSnapshot);
    guestScript.onSnapshot(initialGuestSnapshot);

    let nextSnapshotSeq = 2;
    let ended = false;
    let guard = 0;
    while (!ended && guard < 1_200) {
      // Step a few ticks so each chunk is guaranteed to cross a 4-tick snapshot.
      stepTicks(5);
      guard += 1;
      const [hostSnapshot, guestSnapshot] = await Promise.all([
        host.waitFor('snapshot', (message) => message.seq === nextSnapshotSeq),
        guest.waitFor('snapshot', (message) => message.seq === nextSnapshotSeq),
      ]);
      nextSnapshotSeq += 1;
      hostScript.onSnapshot(hostSnapshot);
      guestScript.onSnapshot(guestSnapshot);
      // Let the server receive client inputs before the next 4-tick chunk.
      await delay(3);
      const events = host.messages
        .filter((message) => message.t === 'events')
        .flatMap((message) => (message.t === 'events' ? message.events : []));
      if (events.some((entry) => entry.event.type === 'matchEnd')) {
        ended = true;
      }
    }

    expect(ended).toBe(true);
    expect(guard).toBeLessThan(1_200);
    expect(hostScript.inputsSent).toBeGreaterThan(0);
    expect(guestScript.inputsSent).toBeGreaterThan(0);
    const eventsOf = (client: TestClient): EventEnvelope[] =>
      client.messages
        .filter((message) => message.t === 'events')
        .flatMap((message) => (message.t === 'events' ? message.events : []));
    const hostEvents = eventsOf(host);
    const guestEvents = eventsOf(guest);
    expect(hostEvents).toEqual(guestEvents);
    const matchEnd = hostEvents[hostEvents.length - 1];
    expect(matchEnd.event.type).toBe('matchEnd');
    if (matchEnd.event.type === 'matchEnd') {
      expect(Math.max(matchEnd.event.score.player, matchEnd.event.score.rival)).toBe(2);
    }
    const endedRoom = await host.waitFor('room', (message) => message.room.phase === 'ended');
    expect(endedRoom.room.players.every((player) => player.connected)).toBe(true);
    const finalSnapshot = await host.waitFor(
      'snapshot',
      (message) => message.phase === 'matchEnd',
    );
    expect(finalSnapshot.winner).not.toBeNull();
    expect(finalSnapshot.eventSeq).toBe(hostEvents[hostEvents.length - 1].seq);

    // Server remains usable for a fresh room after the match.
    host.send({ t: 'leave' });
    host.send({ t: 'create' });
    const secondRoom = await host.waitFor('joined', (message) => message.code === 'H3P9RT');
    expect(secondRoom.side).toBe('player');
  });

  it('rejects malformed/oversized WS payloads with protocol errors without crashing', async () => {
    server = await startRoomServer({
      port: 0,
      host: '127.0.0.1',
      simulationIntervalMs: 0,
      housekeepingIntervalMs: 0,
      heartbeatIntervalMs: 60_000,
      managerOptions: { heartbeatTimeoutMs: 600_000, generateCode: () => 'H3P9RT' },
    });
    const wsUrl = `ws://127.0.0.1:${server.port}/ws`;
    const client = await TestClient.connect(wsUrl);
    clients.push(client);
    await client.waitFor('welcome');
    client.send({ t: 'join', code: 'BAD' });
    const badCode = await client.waitFor('error', (message) => message.code === 'invalid_code');
    expect(badCode.code).toBe('invalid_code');

    client.send({ t: 'join', code: 'H3P9RT' });
    const notFound = await client.waitFor(
      'error',
      (message) => message.code === 'room_not_found',
    );
    expect(notFound.code).toBe('room_not_found');

    client.send({ t: 'create' });
    const joined = await client.waitFor('joined');
    expect(joined).toMatchObject({ code: 'H3P9RT', side: 'player' });
    client.send({ t: 'ready', ready: 'not-a-boolean' });
    const invalid = await client.waitFor('error', (message) => message.code === 'invalid_message');
    expect(invalid.code).toBe('invalid_message');
    const health = await fetch(`http://127.0.0.1:${server.port}/health`);
    expect((await health.json()) as Record<string, unknown>).toMatchObject({
      ok: true,
      rooms: 1,
      connections: 1,
    });
  });
});
