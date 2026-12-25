// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { predictIntercept } from '../src/game/prediction';
import { RULES, SIMULATION } from '../src/game/tuning';
import type { Side } from '../src/game/types';
import {
  PROTOCOL_VERSION,
  ballStateFromSnapshot,
  normalizeRoomCode,
} from '../src/net/protocol';
import type {
  EventEnvelope,
  JoinedMessage,
  RoomMessage,
  ServerMessage,
  SnapshotMessage,
} from '../src/net/protocol';
import { RoomManager } from './roomManager';
import type { RoomManagerOptions, TransportConnection } from './roomManager';

class FakeTransport implements TransportConnection {
  readonly id: string;
  readonly messages: ServerMessage[] = [];
  closed = false;
  private cursor = 0;

  constructor(id: string) {
    this.id = id;
  }

  send(message: ServerMessage): void {
    this.messages.push(message);
  }

  close(): void {
    this.closed = true;
  }

  /** Returns messages received since the previous call. */
  drain(): ServerMessage[] {
    const fresh = this.messages.slice(this.cursor);
    this.cursor = this.messages.length;
    return fresh;
  }

  last<T extends ServerMessage['t']>(
    type: T,
  ): Extract<ServerMessage, { t: T }> | undefined {
    for (let index = this.messages.length - 1; index >= 0; index -= 1) {
      const message = this.messages[index];
      if (message.t === type) {
        return message as Extract<ServerMessage, { t: T }>;
      }
    }
    return undefined;
  }

  all<T extends ServerMessage['t']>(type: T): Array<Extract<ServerMessage, { t: T }>> {
    return this.messages.filter(
      (message): message is Extract<ServerMessage, { t: T }> => message.t === type,
    );
  }
}

interface Harness {
  manager: RoomManager;
  clock: { now: number };
  nextCode: () => string;
  advance(ms: number): void;
  tick(ticks?: number): void;
}

function createHarness(options: RoomManagerOptions = {}): Harness {
  const clock = { now: 1_000_000 };
  const codes = ['K7M2QX', 'H3P9RT', 'M4W8ZC', 'T6N2BF'];
  let codeIndex = 0;
  let idCounter = 0;
  let tokenCounter = 0;
  let seedCounter = 0;
  const manager = new RoomManager({
    now: () => clock.now,
    reconnectGraceMs: 1_000,
    roomTtlMs: 60_000,
    heartbeatTimeoutMs: 120_000,
    pointPauseTicks: 1,
    readyTicks: 1,
    generateCode: () => codes[codeIndex++ % codes.length],
    generatePlayerId: () => `player-${(idCounter += 1)}`,
    generateToken: () => `token-${(tokenCounter += 1)}`,
    generateSeed: () => 20261225 + (seedCounter += 1),
    ...options,
  });
  const harness: Harness = {
    manager,
    clock,
    nextCode: () => codes[codeIndex++ % codes.length],
    advance(ms: number): void {
      clock.now += ms;
    },
    tick(ticks = 1): void {
      const dt = 1000 / SIMULATION.hz;
      for (let index = 0; index < ticks; index += 1) {
        clock.now += dt;
        manager.tick(clock.now);
      }
    },
  };
  return harness;
}

function clientMessage(message: Record<string, unknown> & { t: string }) {
  return { v: PROTOCOL_VERSION, ...message };
}

function connectClient(harness: Harness, id: string): FakeTransport {
  const transport = new FakeTransport(id);
  harness.manager.connect(transport);
  return transport;
}

function lastJoined(transport: FakeTransport): JoinedMessage {
  const joined = transport.last('joined');
  if (!joined) {
    throw new Error(`Expected joined message on ${transport.id}`);
  }
  return joined;
}

function lastRoom(transport: FakeTransport): RoomMessage['room'] {
  const room = transport.last('room');
  if (!room) {
    throw new Error(`Expected room message on ${transport.id}`);
  }
  return room.room;
}

function lastSnapshot(transport: FakeTransport): SnapshotMessage {
  const snapshot = transport.last('snapshot');
  if (!snapshot) {
    throw new Error(`Expected snapshot on ${transport.id}`);
  }
  return snapshot;
}

function eventsOf(transport: FakeTransport): EventEnvelope[] {
  return transport
    .all('events')
    .flatMap((message) => message.events);
}

function createPlayingMatch(
  harness: Harness,
  options: { pointsToWin?: number; transportIds?: [string, string] } = {},
): {
  host: FakeTransport;
  guest: FakeTransport;
  hostJoined: JoinedMessage;
  guestJoined: JoinedMessage;
} {
  const manager = harness.manager;
  const [hostId, guestId] = options.transportIds ?? ['host', 'guest'];
  const host = connectClient(harness, hostId);
  const guest = connectClient(harness, guestId);
  manager.receive(host, clientMessage({ t: 'create' }));
  const code = lastJoined(host).code;
  manager.receive(guest, clientMessage({ t: 'join', code }));
  const hostJoined = lastJoined(host);
  const guestJoined = lastJoined(guest);
  manager.receive(host, clientMessage({ t: 'ready', ready: true }));
  manager.receive(guest, clientMessage({ t: 'ready', ready: true }));
  return { host, guest, hostJoined, guestJoined };
}

describe('RoomManager lobby & match lifecycle (TASK-028)', () => {
  it('creates, joins, broadcasts room state, rejects full/unknown rooms, and auto-starts on both ready', () => {
    const harness = createHarness();
    const { manager } = harness;
    const host = connectClient(harness, 'host');
    const guest = connectClient(harness, 'guest');
    const third = connectClient(harness, 'third');
    expect(host.last('welcome')).toMatchObject({
      v: PROTOCOL_VERSION,
      t: 'welcome',
      protocolVersion: PROTOCOL_VERSION,
      snapshotHz: 30,
      heartbeatIntervalMs: 15_000,
    });

    manager.receive(host, clientMessage({ t: 'create' }));
    const hostJoined = lastJoined(host);
    expect(hostJoined).toMatchObject({
      code: 'K7M2QX',
      side: 'player',
      host: true,
      playerId: 'player-1',
      token: 'token-1',
    });
    expect(lastRoom(host)).toMatchObject({
      code: 'K7M2QX',
      phase: 'lobby',
      hostId: 'player-1',
      paused: false,
      reconnectDeadline: null,
    });
    expect(lastRoom(host).players).toEqual([
      {
        id: 'player-1',
        side: 'player',
        host: true,
        ready: false,
        connected: true,
        rematchReady: false,
      },
    ]);

    manager.receive(host, clientMessage({ t: 'create' }));
    expect(host.last('error')?.code).toBe('already_in_room');

    manager.receive(third, clientMessage({ t: 'join', code: 'ZZZZZZ' }));
    expect(third.last('error')?.code).toBe('room_not_found');
    manager.receive(third, clientMessage({ t: 'join', code: 'bad' }));
    expect(third.last('error')?.code).toBe('invalid_code');

    // Lowercase + whitespace is normalized.
    manager.receive(guest, clientMessage({ t: 'join', code: ' k7m2qx ' }));
    const guestJoined = lastJoined(guest);
    expect(guestJoined).toMatchObject({
      code: 'K7M2QX',
      side: 'rival',
      host: false,
      playerId: 'player-2',
      token: 'token-2',
    });
    expect(lastRoom(host).players).toHaveLength(2);

    manager.receive(third, clientMessage({ t: 'join', code: 'K7M2QX' }));
    expect(third.last('error')?.code).toBe('room_full');

    manager.receive(host, clientMessage({ t: 'ready', ready: true }));
    expect(lastRoom(host).players[0].ready).toBe(true);
    expect(host.last('matchStart')).toBeUndefined();
    manager.receive(guest, clientMessage({ t: 'ready', ready: true }));
    expect(host.last('matchStart')).toEqual({
      v: PROTOCOL_VERSION,
      t: 'matchStart',
      seed: 20261226,
      pointsToWin: 7,
      sides: { player: 'player-1', rival: 'player-2' },
      startedAtTick: 0,
    });
    expect(guest.last('matchStart')).toEqual(host.last('matchStart'));
    expect(lastRoom(guest).phase).toBe('playing');
    expect(lastRoom(guest).paused).toBe(false);

    const snapshot = lastSnapshot(host);
    expect(snapshot).toMatchObject({
      seq: 1,
      tick: 0,
      phase: 'ready',
      score: { player: 0, rival: 0 },
      rallyCount: 0,
      server: 'player',
      pointsToWin: 7,
      winner: null,
      paused: false,
      racketHp: { player: 100, rival: 100 },
    });
    expect(snapshot.winner).toBeNull();
    expect(snapshot.rackets.player.z).toBeCloseTo(1.95, 3);
    expect(snapshot.rackets.rival.z).toBeCloseTo(-1.95, 3);
    const initialEvents = eventsOf(host);
    expect(initialEvents.map((entry) => entry.event.type)).toEqual([
      'racketHp',
      'racketHp',
    ]);
    expect(initialEvents.map((entry) => entry.seq)).toEqual([1, 2]);
    expect(initialEvents[0].event).toMatchObject({
      type: 'racketHp',
      side: 'player',
      hp: 100,
      cause: 'round_reset',
    });
    expect(lastSnapshot(guest)).toEqual(snapshot);

    // Ready during an active match is rejected.
    manager.receive(host, clientMessage({ t: 'ready', ready: false }));
    expect(host.last('error')?.code).toBe('match_already_active');
  });

  it('runs snapshots at the configured cadence and streams ordered events', () => {
    const harness = createHarness({ pointsToWin: 7 });
    const { host, guest } = createPlayingMatch(harness);
    const initialSnapshots = host.all('snapshot').length;
    expect(initialSnapshots).toBe(1);

    harness.tick(4);
    expect(host.all('snapshot')).toHaveLength(2);
    expect(lastSnapshot(host).seq).toBe(2);
    expect(lastSnapshot(host).tick).toBe(4);
    harness.tick(8);
    expect(host.all('snapshot')).toHaveLength(4);
    expect(lastSnapshot(host).seq).toBe(4);
    expect(lastSnapshot(host).tick).toBe(12);
    expect(guest.all('snapshot')).toHaveLength(4);

    // Snapshot ticks are monotonic and payload numbers are finite/rounded.
    const snapshots = host.all('snapshot');
    for (let index = 1; index < snapshots.length; index += 1) {
      expect(snapshots[index].tick).toBeGreaterThanOrEqual(snapshots[index - 1].tick);
      expect(snapshots[index].seq).toBe(snapshots[index - 1].seq + 1);
    }
    for (const snapshot of snapshots) {
      expect(Number.isFinite(snapshot.ball.x)).toBe(true);
      expect(Number.isFinite(snapshot.ball.y)).toBe(true);
      expect(Number.isFinite(snapshot.ball.z)).toBe(true);
      expect(Number.isFinite(snapshot.rackets.player.x)).toBe(true);
      expect(Number.isFinite(snapshot.rackets.rival.y)).toBe(true);
    }
    const allEvents = eventsOf(host);
    for (let index = 1; index < allEvents.length; index += 1) {
      expect(allEvents[index].seq).toBe(allEvents[index - 1].seq + 1);
    }
    // Events and snapshots agree on the last event sequence.
    expect(lastSnapshot(host).eventSeq).toBe(allEvents[allEvents.length - 1].seq);
  });
});

describe('RoomManager input validation, authority, and rate limits (TASK-028)', () => {
  it('clamps aim via the game model and rejects invalid messages', () => {
    const harness = createHarness();
    const { manager } = harness;
    const { host } = createPlayingMatch(harness);

    manager.receive(host, '{bad json');
    expect(host.last('error')?.code).toBe('invalid_json');
    manager.receive(host, { v: 99, t: 'create' });
    expect(host.last('error')?.code).toBe('version_mismatch');
    manager.receive(host, { v: PROTOCOL_VERSION, t: 'aim', x: Number.NaN, z: 0 });
    expect(host.last('error')?.code).toBe('invalid_message');
    manager.receive(host, { v: PROTOCOL_VERSION, t: 'swing', atTick: -1 });
    expect(host.last('error')?.code).toBe('invalid_tick');

    manager.receive(host, clientMessage({ t: 'aim', x: 99, z: -99 }));
    harness.tick(4);
    manager.receive(host, clientMessage({ t: 'aim', x: 99, z: -99 }));
    harness.tick(160);
    const snapshot = lastSnapshot(host);
    // Aim x=99 clamps to 0.72; idle racket target = -0.72 * 0.62 = -0.4464.
    expect(snapshot.rackets.player.x).toBeLessThan(-0.35);
    expect(snapshot.rackets.player.x).toBeGreaterThan(-0.55);
  });

  it('clamps stale/backdated atTick inputs to the authoritative next tick', () => {
    const harness = createHarness();
    const { manager } = harness;
    const { guest } = createPlayingMatch(harness);
    manager.receive(guest, clientMessage({ t: 'aim', x: 0, z: 0.8 }));

    // Host (player) serves, so the guest (rival) receives the opening ball.
    let snapshot = lastSnapshot(guest);
    let guard = 0;
    while (guard < 200) {
      harness.tick(4);
      snapshot = lastSnapshot(guest);
      guard += 1;
      if (snapshot.phase === 'rally' && snapshot.ball.live) {
        break;
      }
    }
    expect(snapshot.phase).toBe('rally');
    let prediction = predictIntercept(ballStateFromSnapshot(snapshot.ball), 'rival');
    while (!prediction && guard < 400) {
      harness.tick(4);
      snapshot = lastSnapshot(guest);
      prediction = predictIntercept(ballStateFromSnapshot(snapshot.ball), 'rival');
      guard += 1;
    }
    expect(prediction).not.toBeNull();
    const ideal = snapshot.tick + (prediction?.ticksUntil ?? 0) - RULES.swingLeadTicks;

    // Advance past the ideal tick so the client tries to backdate its press.
    const targetTick = ideal + 14;
    while (snapshot.tick + 4 <= targetTick) {
      harness.tick(4);
      snapshot = lastSnapshot(guest);
    }
    while (snapshot.tick < targetTick) {
      harness.tick(1);
      snapshot = lastSnapshot(guest);
    }
    // Send a swing stamped at the already-past ideal tick.
    manager.receive(guest, clientMessage({ t: 'swing', atTick: ideal, seq: 1 }));
    harness.tick(40);

    const hits = eventsOf(guest).filter((entry) => entry.event.type === 'hit');
    expect(hits.length).toBeGreaterThan(0);
    const hit = hits[hits.length - 1].event;
    if (hit.type === 'hit') {
      expect(hit.hit.side).toBe('rival');
      // Server clamped to currentTick+1 (~ideal+15) → LATE, not a backdated PERFECT.
      expect(hit.hit.grade).not.toBe('PERFECT');
      expect(hit.hit.grade).not.toBe('GOOD');
      expect(['LATE', 'EARLY']).toContain(hit.hit.grade);
    }
  });

  it('drops duplicate/stale sequences and enforces rate limits per bucket', () => {
    const harness = createHarness({
      aimRateLimit: { capacity: 2, refillPerSecond: 1 },
      actionRateLimit: { capacity: 10, refillPerSecond: 5 },
    });
    const { manager } = harness;
    const { host } = createPlayingMatch(harness);

    manager.receive(host, clientMessage({ t: 'aim', x: 0, z: -0.8 }));
    // Aim bucket now has 1 token; the next message works, the one after is limited.
    manager.receive(host, clientMessage({ t: 'aim', x: 0.1, z: -0.8 }));
    manager.receive(host, clientMessage({ t: 'aim', x: 0.2, z: -0.8 }));
    expect(host.last('error')?.code).toBe('rate_limited');

    // Sequence dedupe: seq 10 sets aim right; duplicate seq 10 with left aim is dropped.
    harness.advance(2_000);
    manager.receive(host, clientMessage({ t: 'aim', x: 0.6, z: -0.8, seq: 10 }));
    manager.receive(host, clientMessage({ t: 'aim', x: -0.6, z: -0.8, seq: 10 }));
    manager.receive(host, clientMessage({ t: 'aim', x: -0.6, z: -0.8, seq: 9 }));
    harness.tick(120);
    const snapshot = lastSnapshot(host);
    // seq 10 aimed right → counter-steer left (negative); stale seq 9/10 ignored.
    expect(snapshot.rackets.player.x).toBeLessThan(-0.2);
  });

  it('validates ready/rematch/pause/input state errors outside a match', () => {
    const harness = createHarness();
    const { manager } = harness;
    const host = connectClient(harness, 'host');
    manager.receive(host, clientMessage({ t: 'aim', x: 0, z: 0 }));
    expect(host.last('error')?.code).toBe('not_in_room');
    manager.receive(host, clientMessage({ t: 'create' }));
    manager.receive(host, clientMessage({ t: 'swing', atTick: 5 }));
    expect(host.last('error')?.code).toBe('match_not_active');
    manager.receive(host, clientMessage({ t: 'pauseRequest' }));
    expect(host.last('error')?.code).toBe('match_not_active');
    manager.receive(host, clientMessage({ t: 'rematch' }));
    expect(host.last('error')?.code).toBe('match_not_active');
  });

  it('handles ping/pong and survives a malformed rate-limited spam burst', () => {
    const harness = createHarness({
      aimRateLimit: { capacity: 3, refillPerSecond: 0 },
    });
    const { manager } = harness;
    const host = connectClient(harness, 'host');
    manager.receive(host, clientMessage({ t: 'ping', id: 9, clientTime: 123.4 }));
    expect(host.last('pong')).toMatchObject({
      v: PROTOCOL_VERSION,
      t: 'pong',
      id: 9,
      clientTime: 123.4,
    });
    manager.receive(host, clientMessage({ t: 'create' }));
    const guest = connectClient(harness, 'guest');
    manager.receive(guest, clientMessage({ t: 'join', code: lastJoined(host).code }));
    manager.receive(host, clientMessage({ t: 'ready', ready: true }));
    manager.receive(guest, clientMessage({ t: 'ready', ready: true }));

    for (let index = 0; index < 8; index += 1) {
      manager.receive(host, clientMessage({ t: 'aim', x: index / 10, z: -0.8 }));
    }
    expect(host.all('error').some((error) => error.code === 'rate_limited')).toBe(true);
    // Server still responsive for other connections.
    expect(harness.manager.connectionCount).toBe(2);
  });
});

describe('RoomManager two-client scripted match (TASK-028)', () => {
  class ScriptedClient {
    readonly transport: FakeTransport;
    readonly side: Side;
    readonly joined: JoinedMessage;
    private readonly manager: RoomManager;
    private seq = 0;
    private turns = 0;
    private lastRallyKey = -1;
    snapshots = 0;
    inputsSent = 0;

    constructor(
      harness: Harness,
      transport: FakeTransport,
      side: Side,
      joined: JoinedMessage,
    ) {
      this.transport = transport;
      this.side = side;
      this.joined = joined;
      this.manager = harness.manager;
    }

    process(): void {
      for (const message of this.transport.drain()) {
        if (message.t === 'snapshot') {
          this.onSnapshot(message);
        }
      }
    }

    private onSnapshot(snapshot: SnapshotMessage): void {
      this.snapshots += 1;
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
      // Deliberately fail every fourth personal turn so points resolve.
      if (this.turns % 4 === 0) {
        return;
      }
      const ideal = Math.max(
        snapshot.tick + 1,
        snapshot.tick + prediction.ticksUntil - RULES.swingLeadTicks,
      );
      if (this.turns % 3 === 0) {
        this.send({ t: 'smashDown', atTick: Math.max(snapshot.tick + 1, ideal - 20) });
        this.send({ t: 'smashUp', atTick: ideal });
      } else {
        this.send({ t: 'swing', atTick: ideal });
      }
    }

    private send(message: Record<string, unknown> & { t: string }): void {
      this.seq += 1;
      this.inputsSent += 1;
      this.manager.receive(
        this.transport,
        clientMessage({ ...message, seq: this.seq }),
      );
    }
  }

  it('plays a full first-to-7 online match end-to-end with two scripted clients', () => {
    const harness = createHarness({ pointsToWin: 7 });
    const { host, guest, hostJoined, guestJoined } = createPlayingMatch(harness);
    const hostClient = new ScriptedClient(harness, host, 'player', hostJoined);
    const guestClient = new ScriptedClient(harness, guest, 'rival', guestJoined);

    let ticks = 0;
    let ended = false;
    while (ticks < 20_000 && !ended) {
      harness.tick(1);
      ticks += 1;
      hostClient.process();
      guestClient.process();
      const room = host.last('room');
      if (room?.room.phase === 'ended') {
        ended = true;
      }
    }
    expect(ended).toBe(true);
    expect(ticks).toBeLessThan(20_000);
    expect(hostClient.inputsSent).toBeGreaterThan(5);
    expect(guestClient.inputsSent).toBeGreaterThan(5);

    const hostEvents = eventsOf(host);
    const guestEvents = eventsOf(guest);
    expect(hostEvents).toEqual(guestEvents);
    for (let index = 1; index < hostEvents.length; index += 1) {
      expect(hostEvents[index].seq).toBe(hostEvents[index - 1].seq + 1);
    }
    const types = new Set(hostEvents.map((entry) => entry.event.type));
    expect(types.has('serve')).toBe(true);
    expect(types.has('hit')).toBe(true);
    expect(types.has('racketHp')).toBe(true);
    expect(types.has('point')).toBe(true);
    expect(types.has('matchEnd')).toBe(true);

    const hits = hostEvents
      .map((entry) => entry.event)
      .filter((event) => event.type === 'hit');
    expect(hits.some((event) => event.type === 'hit' && event.hit.side === 'player')).toBe(true);
    expect(hits.some((event) => event.type === 'hit' && event.hit.side === 'rival')).toBe(true);

    const matchEnd = hostEvents[hostEvents.length - 1].event;
    expect(matchEnd.type).toBe('matchEnd');
    if (matchEnd.type === 'matchEnd') {
      expect(Math.max(matchEnd.score.player, matchEnd.score.rival)).toBe(7);
    }
    const finalSnapshot = lastSnapshot(host);
    expect(finalSnapshot.phase).toBe('matchEnd');
    expect(finalSnapshot.winner).not.toBeNull();
    expect(finalSnapshot.racketHp.player).toBeGreaterThanOrEqual(0);
    expect(finalSnapshot.racketHp.player).toBeLessThanOrEqual(100);
    expect(finalSnapshot.racketHp.rival).toBeGreaterThanOrEqual(0);
    expect(finalSnapshot.racketHp.rival).toBeLessThanOrEqual(100);
    expect(finalSnapshot.eventSeq).toBe(hostEvents[hostEvents.length - 1].seq);

    // ~30 Hz snapshots over the match tick count (initial + final flush included).
    expect(ticks).toBeGreaterThan(finalSnapshot.tick - finalSnapshot.tick + 20);
    const snapshotCount = host.all('snapshot').length;
    expect(snapshotCount).toBeGreaterThan(Math.floor(finalSnapshot.tick / 4));
    expect(snapshotCount).toBeLessThanOrEqual(Math.ceil(finalSnapshot.tick / 4) + 4);
    expect(hostClient.snapshots).toBe(snapshotCount);
  });

  it('supports pause requests and rematch with a fresh seed after match end', () => {
    const harness = createHarness({ pointsToWin: 1 });
    const { manager } = harness;
    const { host, guest } = createPlayingMatch(harness);
    // Let the auto-serve rally resolve without inputs: player serves to rival who
    // never swings → one side reaches 1 point and ends the match.
    let guard = 0;
    while (lastRoom(host).phase === 'playing' && guard < 2_000) {
      harness.tick(1);
      guard += 1;
    }
    expect(lastRoom(host).phase).toBe('ended');
    const firstStart = host.last('matchStart');
    expect(firstStart?.seed).toBe(20261226);

    manager.receive(host, clientMessage({ t: 'rematch', seq: 1 }));
    expect(host.last('matchStart')?.seed).toBe(20261226);
    manager.receive(guest, clientMessage({ t: 'rematch', seq: 1 }));
    expect(host.last('matchStart')?.seed).toBe(20261227);
    expect(lastRoom(host).phase).toBe('playing');
    expect(lastSnapshot(host)).toMatchObject({
      seq: 1,
      tick: 0,
      score: { player: 0, rival: 0 },
      racketHp: { player: 100, rival: 100 },
      paused: false,
    });

    const tickBefore = lastSnapshot(host).tick;
    manager.receive(host, clientMessage({ t: 'pauseRequest', seq: 2 }));
    expect(lastSnapshot(host).paused).toBe(true);
    expect(lastRoom(host).paused).toBe(true);
    harness.tick(40);
    expect(lastSnapshot(host).tick).toBe(tickBefore);
    expect(lastSnapshot(host).paused).toBe(true);

    manager.receive(guest, clientMessage({ t: 'pauseRequest', seq: 2 }));
    expect(lastSnapshot(host).paused).toBe(false);
    harness.tick(8);
    expect(lastSnapshot(host).tick).toBeGreaterThan(tickBefore);
  });

  it('applies explicit pauseRequest state idempotently (TASK-031)', () => {
    const harness = createHarness();
    const { manager } = harness;
    const { host, guest } = createPlayingMatch(harness);
    harness.tick(8);
    const tickBefore = lastSnapshot(host).tick;

    manager.receive(host, clientMessage({ t: 'pauseRequest', paused: true, seq: 1 }));
    expect(lastRoom(host).paused).toBe(true);
    // A second player's simultaneous pause request must not toggle it back.
    manager.receive(guest, clientMessage({ t: 'pauseRequest', paused: true, seq: 1 }));
    expect(lastRoom(host).paused).toBe(true);
    expect(lastSnapshot(host).paused).toBe(true);
    harness.tick(12);
    expect(lastSnapshot(host).tick).toBe(tickBefore);

    manager.receive(guest, clientMessage({ t: 'pauseRequest', paused: false, seq: 2 }));
    expect(lastRoom(host).paused).toBe(false);
    expect(lastSnapshot(host).paused).toBe(false);
    // Repeating resume is a no-op and remains unpaused.
    manager.receive(host, clientMessage({ t: 'pauseRequest', paused: false, seq: 2 }));
    expect(lastRoom(host).paused).toBe(false);
    harness.tick(8);
    expect(lastSnapshot(host).tick).toBeGreaterThan(tickBefore);
  });
});

describe('RoomManager reconnect grace, forfeits, TTL, and cleanup (TASK-028)', () => {
  it('pauses on disconnect, resumes on token reconnect, and forfeits when grace expires', () => {
    const harness = createHarness();
    const { manager } = harness;
    const { host, guest, guestJoined } = createPlayingMatch(harness);
    harness.tick(12);
    const tickBefore = lastSnapshot(host).tick;
    expect(tickBefore).toBeGreaterThan(0);

    manager.disconnect(guest);
    expect(lastRoom(host).paused).toBe(true);
    expect(lastRoom(host).players.find((player) => player.side === 'rival')?.connected).toBe(
      false,
    );
    expect(lastRoom(host).reconnectDeadline).toBe(harness.clock.now + 1_000);
    expect(lastSnapshot(host).paused).toBe(true);
    harness.tick(30);
    expect(lastSnapshot(host).tick).toBe(tickBefore);

    // Reconnect within grace with the secret token.
    const reconnected = connectClient(harness, 'guest-2');
    manager.receive(
      reconnected,
      clientMessage({ t: 'join', code: 'K7M2QX', token: guestJoined.token }),
    );
    const rejoined = lastJoined(reconnected);
    expect(rejoined.playerId).toBe(guestJoined.playerId);
    expect(rejoined.side).toBe('rival');
    expect(rejoined.host).toBe(false);
    expect(lastRoom(host).paused).toBe(false);
    expect(lastRoom(host).reconnectDeadline).toBeNull();
    expect(lastSnapshot(host).paused).toBe(false);
    harness.tick(8);
    expect(lastSnapshot(host).tick).toBeGreaterThan(tickBefore);

    // Wrong token on a full room is treated as a new join attempt.
    const intruder = connectClient(harness, 'intruder');
    manager.receive(
      intruder,
      clientMessage({ t: 'join', code: 'K7M2QX', token: 'wrong-token' }),
    );
    expect(intruder.last('error')?.code).toBe('match_in_progress');

    // Disconnect again and let grace expire → opponent wins by forfeit.
    manager.disconnect(reconnected);
    harness.advance(1_001);
    harness.tick(4);
    manager.housekeeping();
    const fresh = host.drain();
    const opponentLeft = fresh.find((message) => message.t === 'opponentLeft');
    expect(opponentLeft).toMatchObject({
      t: 'opponentLeft',
      side: 'rival',
      forfeit: true,
    });
    const freshEvents = fresh.filter(
      (message): message is Extract<ServerMessage, { t: 'events' }> =>
        message.t === 'events',
    );
    const forfeitEvents = freshEvents.flatMap((message) => message.events);
    const forfeitIndex = forfeitEvents.findIndex(
      (entry) => entry.event.type === 'forfeit',
    );
    expect(forfeitIndex).toBeGreaterThanOrEqual(0);
    expect(forfeitEvents[forfeitIndex].event).toMatchObject({
      type: 'forfeit',
      winner: 'player',
      quitter: 'rival',
    });
    expect(forfeitEvents.some((entry) => entry.event.type === 'matchEnd')).toBe(true);
    expect(lastRoom(host).phase).toBe('ended');
    expect(lastSnapshot(host)).toMatchObject({
      phase: 'matchEnd',
      winner: 'player',
    });
    expect(lastSnapshot(host).paused).toBe(false);

    // The remaining host can leave; the room is cleaned up.
    manager.receive(host, clientMessage({ t: 'leave' }));
    expect(host.last('roomClosed')).toMatchObject({ reason: 'left' });
    expect(manager.roomCount).toBe(0);
  });

  it('replays the match-end snapshot and forfeit notice when reconnecting after an offline forfeit (TASK-031)', () => {
    const harness = createHarness();
    const { manager } = harness;
    const { host, guest, hostJoined } = createPlayingMatch(harness);
    harness.tick(12);

    // Host drops; the match pauses. While the host is offline, the guest leaves
    // and forfeits, ending the match in the host's favour.
    manager.disconnect(host);
    harness.tick(2);
    manager.receive(guest, clientMessage({ t: 'leave' }));

    // Host reconnects inside grace: joined + opponentLeft + matchEnd snapshot.
    const reconnected = connectClient(harness, 'host-2');
    manager.receive(
      reconnected,
      clientMessage({ t: 'join', code: 'K7M2QX', token: hostJoined.token }),
    );
    expect(lastJoined(reconnected)).toMatchObject({
      code: 'K7M2QX',
      side: 'player',
      playerId: hostJoined.playerId,
    });
    expect(reconnected.last('opponentLeft')).toMatchObject({
      side: 'rival',
      forfeit: true,
    });
    expect(lastRoom(reconnected)).toMatchObject({ phase: 'ended', paused: false });
    expect(lastSnapshot(reconnected)).toMatchObject({
      phase: 'matchEnd',
      winner: 'player',
      paused: false,
    });
    expect(lastSnapshot(reconnected).score).toEqual({ player: 0, rival: 0 });
  });

  it('forfeits immediately when a player leaves an active match', () => {
    const harness = createHarness();
    const { manager } = harness;
    const { host, guest } = createPlayingMatch(harness);
    harness.tick(8);

    manager.receive(host, clientMessage({ t: 'leave' }));
    expect(host.last('roomClosed')).toMatchObject({
      code: 'K7M2QX',
      reason: 'left',
    });
    expect(guest.last('opponentLeft')).toMatchObject({
      side: 'player',
      forfeit: true,
    });
    const events = eventsOf(guest);
    expect(events.some((entry) => entry.event.type === 'forfeit')).toBe(true);
    const matchEnd = events.find((entry) => entry.event.type === 'matchEnd');
    expect(matchEnd?.event).toMatchObject({
      type: 'matchEnd',
      winner: 'rival',
      score: { player: 0, rival: 0 },
    });
    expect(lastRoom(guest).phase).toBe('ended');
    expect(lastRoom(guest).players).toHaveLength(1);
    expect(lastRoom(guest).players[0]).toMatchObject({ side: 'rival', host: true });

    manager.receive(guest, clientMessage({ t: 'rematch' }));
    expect(guest.last('error')?.code).toBe('room_closed');
    manager.receive(guest, clientMessage({ t: 'leave' }));
    expect(manager.roomCount).toBe(0);
  });

  it('cleans up lobby departures, expired reconnects, and room TTL', () => {
    const harness = createHarness({ roomTtlMs: 5_000 });
    const { manager } = harness;
    const host = connectClient(harness, 'host');
    const guest = connectClient(harness, 'guest');
    manager.receive(host, clientMessage({ t: 'create' }));
    manager.receive(guest, clientMessage({ t: 'join', code: 'K7M2QX' }));

    // Guest leaves lobby → host remains alone in the lobby.
    manager.receive(guest, clientMessage({ t: 'leave' }));
    expect(manager.roomCount).toBe(1);
    expect(lastRoom(host).players).toHaveLength(1);
    expect(lastRoom(host).hostId).toBe('player-1');

    // New guest joins, disconnects, and their grace expires in the lobby.
    const guest2 = connectClient(harness, 'guest-2');
    manager.receive(guest2, clientMessage({ t: 'join', code: 'K7M2QX' }));
    manager.disconnect(guest2);
    expect(lastRoom(host).players).toHaveLength(2);
    harness.advance(1_001);
    manager.housekeeping();
    expect(lastRoom(host).players).toHaveLength(1);

    // Host leaves → remaining lobby would close; instead let TTL expire room.
    harness.advance(5_001);
    manager.housekeeping();
    expect(host.last('roomClosed')).toMatchObject({ reason: 'room_expired' });
    expect(manager.roomCount).toBe(0);

    // Host-left path closes the room for the guest.
    const host2 = connectClient(harness, 'host-2');
    const guest3 = connectClient(harness, 'guest-3');
    manager.receive(host2, clientMessage({ t: 'create' }));
    const code = lastJoined(host2).code;
    manager.receive(guest3, clientMessage({ t: 'join', code }));
    manager.receive(host2, clientMessage({ t: 'leave' }));
    expect(guest3.last('roomClosed')).toMatchObject({
      code,
      reason: 'host_left',
    });
    expect(manager.roomCount).toBe(0);
  });

  it('expires idle connections via heartbeat timeout', () => {
    const harness = createHarness({ heartbeatIntervalMs: 500, heartbeatTimeoutMs: 1_000 });
    const { manager } = harness;
    const host = connectClient(harness, 'host');
    manager.receive(host, clientMessage({ t: 'create' }));
    harness.advance(600);
    manager.heartbeat(host);
    harness.advance(700);
    manager.housekeeping();
    expect(host.closed).toBe(false);
    expect(manager.connectionCount).toBe(1);
    harness.advance(400);
    manager.housekeeping();
    expect(host.closed).toBe(true);
    expect(manager.connectionCount).toBe(0);
  });

  it('rejects stale reconnects after room cleanup and accepts only valid codes', () => {
    expect(normalizeRoomCode('abcdef')).toBe('ABCDEF');
    const harness = createHarness({ roomTtlMs: 1_000 });
    const { manager } = harness;
    const host = connectClient(harness, 'host');
    manager.receive(host, clientMessage({ t: 'create' }));
    const joined = lastJoined(host);
    manager.disconnect(host);
    harness.advance(1_001);
    manager.housekeeping();
    expect(manager.roomCount).toBe(0);

    const late = connectClient(harness, 'late');
    manager.receive(late, clientMessage({ t: 'join', code: joined.code, token: joined.token }));
    expect(late.last('error')?.code).toBe('room_not_found');
  });
});
