import { randomBytes, randomUUID } from 'node:crypto';
import { MatchEngine } from '../src/game/engine';
import { PlayerHitController } from '../src/game/playerController';
import { otherSide } from '../src/game/rules';
import { RULES, SIMULATION } from '../src/game/tuning';
import type { GameEvent, PlayerCommand, Side } from '../src/game/types';
import {
  DEFAULT_HEARTBEAT_INTERVAL_MS,
  DEFAULT_HEARTBEAT_TIMEOUT_MS,
  DEFAULT_RECONNECT_GRACE_MS,
  DEFAULT_ROOM_TTL_MS,
  MATCH_POINTS_TO_WIN,
  MAX_ACTION_MESSAGES_PER_SECOND,
  MAX_AIM_MESSAGES_PER_SECOND,
  MAX_FUTURE_INPUT_TICKS,
  MAX_LOBBY_MESSAGES_PER_SECOND,
  PROTOCOL_VERSION,
  PROTOCOL_VERSION as VERSION,
  SNAPSHOT_INTERVAL_TICKS,
  createSnapshotPayload,
  normalizeRoomCode,
  parseClientMessage,
  roomCodeFromBytes,
} from '../src/net/protocol';
import type {
  ClientAimMessage,
  ClientSmashDownMessage,
  ClientSmashUpMessage,
  ClientSwingMessage,
  EventEnvelope,
  ForfeitEvent,
  MatchStartMessage,
  ProtocolErrorCode,
  RoomCloseReason,
  RoomPhase,
  RoomState,
  ServerMessage,
  SnapshotMessage,
  StreamEvent,
  WelcomeMessage,
} from '../src/net/protocol';

/** Minimal transport contract implemented by the ws adapter and test doubles. */
export interface TransportConnection {
  readonly id: string;
  send(message: ServerMessage): void;
  close?(code?: number, reason?: string): void;
}

interface RateLimitConfig {
  capacity: number;
  refillPerSecond: number;
}

export interface RoomManagerOptions {
  now?: () => number;
  pointsToWin?: number;
  snapshotIntervalTicks?: number;
  reconnectGraceMs?: number;
  roomTtlMs?: number;
  heartbeatIntervalMs?: number;
  heartbeatTimeoutMs?: number;
  maxFutureInputTicks?: number;
  readyTicks?: number;
  pointPauseTicks?: number;
  generateCode?: () => string;
  generatePlayerId?: () => string;
  generateToken?: () => string;
  generateSeed?: () => number;
  aimRateLimit?: RateLimitConfig;
  actionRateLimit?: RateLimitConfig;
  lobbyRateLimit?: RateLimitConfig;
}

class TokenBucket {
  private readonly config: RateLimitConfig;
  private tokens: number;
  private lastRefill: number;

  constructor(config: RateLimitConfig, now: number) {
    this.config = config;
    this.tokens = config.capacity;
    this.lastRefill = now;
  }

  consume(now: number): boolean {
    const elapsedSeconds = Math.max(0, (now - this.lastRefill) / 1000);
    this.lastRefill = now;
    this.tokens = Math.min(
      this.config.capacity,
      this.tokens + elapsedSeconds * this.config.refillPerSecond,
    );
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return true;
    }
    return false;
  }
}

interface ConnectionState {
  transport: TransportConnection;
  lastSeenAt: number;
  roomCode: string | null;
  playerId: string | null;
  aimBucket: TokenBucket;
  actionBucket: TokenBucket;
  lobbyBucket: TokenBucket;
  lastRateLimitNoticeAt: number;
}

interface Seat {
  id: string;
  token: string;
  side: Side;
  host: boolean;
  ready: boolean;
  rematchReady: boolean;
  connected: boolean;
  connectionId: string | null;
  reconnectDeadline: number | null;
  lastSeq: number;
  lastScheduledTick: number;
}

interface Room {
  code: string;
  hostId: string;
  seats: Seat[];
  phase: RoomPhase;
  paused: boolean;
  disconnectPaused: boolean;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  pointsToWin: number;
  seed: number;
  engine: MatchEngine | null;
  controllers: Record<Side, PlayerHitController> | null;
  stepAccumulatorMs: number;
  lastTickTime: number;
  ticksSinceSnapshot: number;
  snapshotSeq: number;
  eventSeq: number;
  pendingEvents: EventEnvelope[];
  stepEvents: GameEvent[];
  endedWinner: Side | null;
  /** Side that left/expired and forfeited the last match, if any (TASK-031). */
  forfeitSide: Side | null;
}

function normalizeSeed(seed: number): number {
  if (!Number.isFinite(seed)) {
    return 1;
  }
  const normalized = (Math.trunc(seed) >>> 0) || 1;
  return normalized === 0 ? 1 : normalized;
}

function defaultNow(): number {
  return Date.now();
}

/**
 * Authoritative two-human room/match manager (`TASK-028`).
 *
 * Pure Node-side logic (no `ws` import): the ws adapter feeds connections and
 * raw messages in, and drives `tick()` + `housekeeping()` on timers. Unit and
 * integration tests can inject a clock and step it deterministically.
 */
export class RoomManager {
  private readonly now: () => number;
  private readonly pointsToWin: number;
  private readonly snapshotIntervalTicks: number;
  private readonly reconnectGraceMs: number;
  private readonly roomTtlMs: number;
  private readonly heartbeatIntervalMs: number;
  private readonly heartbeatTimeoutMs: number;
  private readonly maxFutureInputTicks: number;
  private readonly readyTicks: number;
  private readonly pointPauseTicks: number;
  private readonly generateCode: () => string;
  private readonly generatePlayerId: () => string;
  private readonly generateToken: () => string;
  private readonly generateSeed: () => number;
  private readonly aimRateLimit: RateLimitConfig;
  private readonly actionRateLimit: RateLimitConfig;
  private readonly lobbyRateLimit: RateLimitConfig;

  private readonly connections = new Map<string, ConnectionState>();
  private readonly rooms = new Map<string, Room>();

  constructor(options: RoomManagerOptions = {}) {
    this.now = options.now ?? defaultNow;
    this.pointsToWin = Math.max(1, Math.trunc(options.pointsToWin ?? MATCH_POINTS_TO_WIN));
    this.snapshotIntervalTicks = Math.max(
      1,
      Math.trunc(options.snapshotIntervalTicks ?? SNAPSHOT_INTERVAL_TICKS),
    );
    this.reconnectGraceMs = Math.max(0, options.reconnectGraceMs ?? DEFAULT_RECONNECT_GRACE_MS);
    this.roomTtlMs = Math.max(1, options.roomTtlMs ?? DEFAULT_ROOM_TTL_MS);
    this.heartbeatIntervalMs = Math.max(
      100,
      options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS,
    );
    this.heartbeatTimeoutMs = Math.max(
      this.heartbeatIntervalMs,
      options.heartbeatTimeoutMs ?? DEFAULT_HEARTBEAT_TIMEOUT_MS,
    );
    this.maxFutureInputTicks = Math.max(
      1,
      Math.trunc(options.maxFutureInputTicks ?? MAX_FUTURE_INPUT_TICKS),
    );
    this.readyTicks = options.readyTicks ?? RULES.readyTicks;
    this.pointPauseTicks = options.pointPauseTicks ?? RULES.pointPauseTicks;
    this.generateCode =
      options.generateCode ?? (() => roomCodeFromBytes(randomBytes(6)));
    this.generatePlayerId = options.generatePlayerId ?? (() => randomUUID());
    this.generateToken =
      options.generateToken ?? (() => randomBytes(18).toString('base64url'));
    this.generateSeed =
      options.generateSeed ?? (() => normalizeSeed(randomBytes(4).readUInt32BE(0)));
    this.aimRateLimit = options.aimRateLimit ?? {
      capacity: MAX_AIM_MESSAGES_PER_SECOND * 2,
      refillPerSecond: MAX_AIM_MESSAGES_PER_SECOND,
    };
    this.actionRateLimit = options.actionRateLimit ?? {
      capacity: MAX_ACTION_MESSAGES_PER_SECOND * 2,
      refillPerSecond: MAX_ACTION_MESSAGES_PER_SECOND,
    };
    this.lobbyRateLimit = options.lobbyRateLimit ?? {
      capacity: MAX_LOBBY_MESSAGES_PER_SECOND * 2,
      refillPerSecond: MAX_LOBBY_MESSAGES_PER_SECOND,
    };
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  get connectionCount(): number {
    return this.connections.size;
  }

  get heartbeatInterval(): number {
    return this.heartbeatIntervalMs;
  }

  get snapshotHz(): number {
    return Math.round(SIMULATION.hz / this.snapshotIntervalTicks);
  }

  /** Registers a new transport and sends the welcome envelope. */
  connect(transport: TransportConnection, now = this.now()): void {
    const existing = this.connections.get(transport.id);
    if (existing) {
      this.detachConnection(existing, now);
    }
    const state: ConnectionState = {
      transport,
      lastSeenAt: now,
      roomCode: null,
      playerId: null,
      aimBucket: new TokenBucket(this.aimRateLimit, now),
      actionBucket: new TokenBucket(this.actionRateLimit, now),
      lobbyBucket: new TokenBucket(this.lobbyRateLimit, now),
      lastRateLimitNoticeAt: -Infinity,
    };
    this.connections.set(transport.id, state);
    const welcome: WelcomeMessage = {
      v: PROTOCOL_VERSION,
      t: 'welcome',
      serverTime: now,
      protocolVersion: PROTOCOL_VERSION,
      heartbeatIntervalMs: this.heartbeatIntervalMs,
      snapshotHz: this.snapshotHz,
    };
    this.send(state, welcome);
  }

  /** Feeds one raw client message (string, bytes, or decoded object). */
  receive(transport: TransportConnection, raw: unknown, now = this.now()): void {
    const client = this.connections.get(transport.id);
    if (!client) {
      return;
    }
    client.lastSeenAt = now;
    const parsed = parseClientMessage(raw);
    if (!parsed.ok) {
      if (!client.actionBucket.consume(now)) {
        this.notifyRateLimited(client, now);
        return;
      }
      this.sendError(client, parsed.code, parsed.message);
      return;
    }

    const message = parsed.value;
    if (message.t === 'ping') {
      this.send(client, {
        v: PROTOCOL_VERSION,
        t: 'pong',
        id: message.id,
        serverTime: now,
        ...(message.clientTime !== undefined ? { clientTime: message.clientTime } : {}),
      });
      return;
    }

    const bucket =
      message.t === 'aim'
        ? client.aimBucket
        : message.t === 'create' || message.t === 'join'
          ? client.lobbyBucket
          : client.actionBucket;
    if (!bucket.consume(now)) {
      this.notifyRateLimited(client, now);
      return;
    }

    switch (message.t) {
      case 'create':
        this.handleCreate(client, now);
        break;
      case 'join':
        this.handleJoin(client, message.code, message.token, now);
        break;
      case 'leave':
        this.handleLeaveMessage(client, now);
        break;
      default: {
        const seatContext = this.resolveSeat(client);
        if (!seatContext) {
          this.sendError(client, 'not_in_room', 'Join or create a room first.');
          return;
        }
        const { room, seat } = seatContext;
        switch (message.t) {
          case 'ready':
            this.handleReady(room, seat, message.ready, now);
            break;
          case 'rematch':
            this.handleRematch(room, seat, message.seq, now);
            break;
          case 'aim':
            this.handleAim(room, seat, message);
            break;
          case 'swing':
          case 'smashDown':
          case 'smashUp':
            this.handleStrikeInput(room, seat, message);
            break;
          case 'pauseRequest':
            this.handlePauseRequest(room, seat, message.seq, message.paused, now);
            break;
        }
      }
    }
  }

  /** Marks a transport alive (ws pong / heartbeat frame / any message). */
  heartbeat(transport: TransportConnection, now = this.now()): void {
    const client = this.connections.get(transport.id);
    if (client) {
      client.lastSeenAt = now;
    }
  }

  /** Handles a transport closing; starts the reconnect grace during matches. */
  disconnect(transport: TransportConnection, now = this.now()): void {
    const client = this.connections.get(transport.id);
    if (!client) {
      return;
    }
    this.detachConnection(client, now);
    this.connections.delete(transport.id);
  }

  /** Advances all active matches by wall-clock delta (fixed 120 Hz steps). */
  tick(now = this.now()): void {
    const dtMs = 1000 / SIMULATION.hz;
    for (const room of this.rooms.values()) {
      if (room.phase !== 'playing' || !room.engine) {
        continue;
      }
      if (room.paused || room.disconnectPaused) {
        room.lastTickTime = now;
        room.stepAccumulatorMs = 0;
        continue;
      }
      const deltaMs = Math.min(Math.max(now - room.lastTickTime, 0), 250);
      room.lastTickTime = now;
      room.stepAccumulatorMs += deltaMs;
      let steps = 0;
      while (room.stepAccumulatorMs >= dtMs && steps < 16) {
        room.stepAccumulatorMs -= dtMs;
        steps += 1;
        this.stepRoom(room, now);
        if (room.phase !== 'playing') {
          room.stepAccumulatorMs = 0;
          break;
        }
      }
      if (steps >= 16) {
        room.stepAccumulatorMs = 0;
      }
    }
  }

  /** Expires reconnects, dead connections, and stale lobby/ended rooms. */
  housekeeping(now = this.now()): void {
    // 1. Application-level heartbeat timeout.
    const staleConnections = [...this.connections.values()].filter(
      (client) => now - client.lastSeenAt > this.heartbeatTimeoutMs,
    );
    for (const client of staleConnections) {
      const transport = client.transport;
      this.disconnect(transport, now);
      try {
        transport.close?.(1001, 'heartbeat_timeout');
      } catch {
        // Transport already closed.
      }
    }

    // 2. Reconnect grace expiry.
    for (const room of [...this.rooms.values()]) {
      this.expireReconnects(room, now);
    }

    // 3. Room TTL for lobby/ended rooms.
    for (const room of [...this.rooms.values()]) {
      if (room.phase !== 'playing' && now >= room.expiresAt) {
        this.closeRoom(room, 'room_expired');
      }
    }
  }

  private handleCreate(client: ConnectionState, now: number): void {
    if (client.roomCode) {
      this.sendError(client, 'already_in_room', 'Leave the current room first.');
      return;
    }
    let code: string | null = null;
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const candidate = normalizeRoomCode(this.generateCode());
      if (candidate && !this.rooms.has(candidate)) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      this.sendError(client, 'server_error', 'Could not allocate a room code.');
      return;
    }

    const seat: Seat = {
      id: this.generatePlayerId(),
      token: this.generateToken(),
      side: 'player',
      host: true,
      ready: false,
      rematchReady: false,
      connected: true,
      connectionId: client.transport.id,
      reconnectDeadline: null,
      lastSeq: -1,
      lastScheduledTick: 0,
    };
    const room: Room = {
      code,
      hostId: seat.id,
      seats: [seat],
      phase: 'lobby',
      paused: false,
      disconnectPaused: false,
      createdAt: now,
      updatedAt: now,
      expiresAt: now + this.roomTtlMs,
      pointsToWin: this.pointsToWin,
      seed: 1,
      engine: null,
      controllers: null,
      stepAccumulatorMs: 0,
      lastTickTime: now,
      ticksSinceSnapshot: 0,
      snapshotSeq: 0,
      eventSeq: 0,
      pendingEvents: [],
      stepEvents: [],
      endedWinner: null,
      forfeitSide: null,
    };
    this.rooms.set(code, room);
    client.roomCode = code;
    client.playerId = seat.id;
    this.sendJoined(client, room, seat);
    this.broadcastRoom(room);
  }

  private handleJoin(
    client: ConnectionState,
    code: string,
    token: string | undefined,
    now: number,
  ): void {
    if (client.roomCode) {
      this.sendError(client, 'already_in_room', 'Leave the current room first.');
      return;
    }
    const room = this.rooms.get(code);
    if (!room || room.phase === 'closed') {
      this.sendError(client, 'room_not_found', 'No room with that code.');
      return;
    }

    if (token) {
      const seat = room.seats.find((candidate) => candidate.token === token);
      if (seat) {
        if (seat.connected) {
          this.sendError(client, 'already_connected', 'That seat is already connected.');
          return;
        }
        seat.connected = true;
        seat.connectionId = client.transport.id;
        seat.reconnectDeadline = null;
        room.updatedAt = now;
        client.roomCode = code;
        client.playerId = seat.id;
        this.sendJoined(client, room, seat);
        if (room.phase === 'ended' && room.forfeitSide && room.forfeitSide !== seat.side) {
          // TASK-031: if the opponent forfeited while this seat was offline,
          // replay the notice so the reconnecting winner sees the forfeit result.
          this.send(client, {
            v: VERSION,
            t: 'opponentLeft',
            side: room.forfeitSide,
            forfeit: true,
          });
        }
        if (room.phase === 'playing' && room.seats.every((entry) => entry.connected)) {
          room.disconnectPaused = false;
          room.lastTickTime = now;
          room.stepAccumulatorMs = 0;
        }
        this.broadcastRoom(room);
        if (room.engine) {
          // Flush on token reconnect in active *and* ended rooms so a player
          // returning after an offline opponent forfeit gets the match-end
          // snapshot (phase matchEnd + winner) instead of a stale live HUD.
          this.flush(room, now);
        }
        return;
      }
    }

    if (room.phase === 'playing') {
      this.sendError(client, 'match_in_progress', 'That room is already playing.');
      return;
    }
    if (room.phase === 'ended') {
      this.sendError(client, 'room_closed', 'That room is no longer accepting players.');
      return;
    }
    if (room.seats.length >= 2) {
      this.sendError(client, 'room_full', 'That room is full.');
      return;
    }

    const seat: Seat = {
      id: this.generatePlayerId(),
      token: this.generateToken(),
      side: 'rival',
      host: false,
      ready: false,
      rematchReady: false,
      connected: true,
      connectionId: client.transport.id,
      reconnectDeadline: null,
      lastSeq: -1,
      lastScheduledTick: 0,
    };
    room.seats.push(seat);
    room.updatedAt = now;
    room.expiresAt = now + this.roomTtlMs;
    client.roomCode = code;
    client.playerId = seat.id;
    this.sendJoined(client, room, seat);
    this.broadcastRoom(room);
  }

  private handleLeaveMessage(client: ConnectionState, now: number): void {
    const context = this.resolveSeat(client);
    if (!context) {
      this.sendError(client, 'not_in_room', 'Not in a room.');
      return;
    }
    this.leaveSeat(context.room, context.seat, now);
  }

  private handleReady(room: Room, seat: Seat, ready: boolean, now: number): void {
    if (room.phase !== 'lobby') {
      const code: ProtocolErrorCode =
        room.phase === 'playing' ? 'match_already_active' : 'invalid_state';
      this.sendError(this.connectionFor(seat), code, 'Ready is only available in the lobby.');
      return;
    }
    seat.ready = ready;
    room.updatedAt = now;
    room.expiresAt = now + this.roomTtlMs;
    this.broadcastRoom(room);
    if (
      room.seats.length === 2 &&
      room.seats.every((entry) => entry.connected && entry.ready)
    ) {
      this.startMatch(room, now);
    }
  }

  private handleRematch(
    room: Room,
    seat: Seat,
    seq: number | undefined,
    now: number,
  ): void {
    if (!this.acceptSeq(seat, seq)) {
      return;
    }
    if (room.phase !== 'ended') {
      this.sendError(
        this.connectionFor(seat),
        'match_not_active',
        'Rematch is only available after a match ends.',
      );
      return;
    }
    if (room.seats.length < 2) {
      this.sendError(this.connectionFor(seat), 'room_closed', 'Opponent is no longer in the room.');
      return;
    }
    seat.rematchReady = true;
    room.updatedAt = now;
    this.broadcastRoom(room);
    if (room.seats.every((entry) => entry.connected && entry.rematchReady)) {
      this.startMatch(room, now);
    }
  }

  private handleAim(room: Room, seat: Seat, message: ClientAimMessage): void {
    const controller = room.controllers?.[seat.side];
    if (room.phase !== 'playing' || !controller) {
      this.sendError(this.connectionFor(seat), 'match_not_active', 'No active match.');
      return;
    }
    if (!this.acceptSeq(seat, message.seq)) {
      return;
    }
    controller.setAim({ x: message.x, z: message.z });
  }

  private handleStrikeInput(
    room: Room,
    seat: Seat,
    message: ClientSwingMessage | ClientSmashDownMessage | ClientSmashUpMessage,
  ): void {
    const controller = room.controllers?.[seat.side];
    if (room.phase !== 'playing' || !room.engine || !controller) {
      this.sendError(this.connectionFor(seat), 'match_not_active', 'No active match.');
      return;
    }
    if (!this.acceptSeq(seat, message.seq)) {
      return;
    }
    const currentTick = room.engine.state.tick;
    const scheduledTick = Math.min(
      Math.max(message.atTick, currentTick + 1, seat.lastScheduledTick),
      currentTick + this.maxFutureInputTicks,
    );
    seat.lastScheduledTick = scheduledTick;

    let command: PlayerCommand;
    if (message.t === 'swing') {
      command = { type: 'swingDown', atTick: scheduledTick };
    } else if (message.t === 'smashDown') {
      command = { type: 'smashDown', atTick: scheduledTick };
    } else {
      command = { type: 'smashUp', atTick: scheduledTick };
    }
    controller.queueCommand(command);
  }

  private handlePauseRequest(
    room: Room,
    seat: Seat,
    seq: number | undefined,
    desiredPaused: boolean | undefined,
    now: number,
  ): void {
    if (!this.acceptSeq(seat, seq)) {
      return;
    }
    if (room.phase !== 'playing') {
      this.sendError(this.connectionFor(seat), 'match_not_active', 'No active match.');
      return;
    }
    const nextPaused = desiredPaused === undefined ? !room.paused : desiredPaused;
    if (nextPaused === room.paused) {
      // Idempotent pause/resume (TASK-031): simultaneous requests from both
      // players must not toggle each other back out of the requested state.
      return;
    }
    room.paused = nextPaused;
    room.updatedAt = now;
    if (!room.paused) {
      room.lastTickTime = now;
      room.stepAccumulatorMs = 0;
    }
    this.broadcastRoom(room);
    this.flush(room, now);
  }

  private startMatch(room: Room, now: number): void {
    if (room.seats.length !== 2) {
      return;
    }
    const playerSeat = room.seats.find((seat) => seat.side === 'player');
    const rivalSeat = room.seats.find((seat) => seat.side === 'rival');
    if (!playerSeat || !rivalSeat) {
      return;
    }
    const seed = normalizeSeed(this.generateSeed());
    const engine = new MatchEngine({
      seed,
      pointsToWin: room.pointsToWin,
      initialServer: 'player',
      readyTicks: this.readyTicks,
      pointPauseTicks: this.pointPauseTicks,
    });
    room.controllers = {
      player: new PlayerHitController({ side: 'player', seed }),
      rival: new PlayerHitController({ side: 'rival', seed }),
    };
    room.engine = engine;
    room.seed = seed;
    room.phase = 'playing';
    room.paused = false;
    room.disconnectPaused = false;
    room.endedWinner = null;
    room.forfeitSide = null;
    room.stepAccumulatorMs = 0;
    room.lastTickTime = now;
    room.ticksSinceSnapshot = 0;
    room.snapshotSeq = 0;
    room.eventSeq = 0;
    room.pendingEvents = [];
    room.stepEvents = [];
    room.expiresAt = now + this.roomTtlMs;
    for (const seat of room.seats) {
      seat.ready = false;
      seat.rematchReady = false;
      seat.lastSeq = -1;
      seat.lastScheduledTick = 0;
      seat.reconnectDeadline = null;
    }

    const startMessage: MatchStartMessage = {
      v: VERSION,
      t: 'matchStart',
      seed,
      pointsToWin: room.pointsToWin,
      sides: { player: playerSeat.id, rival: rivalSeat.id },
      startedAtTick: engine.state.tick,
    };
    this.broadcast(room, startMessage);

    // Surface the round HP reset through the ordered event stream.
    engine.queueRoundResetEvents();
    for (const event of engine.drainEvents()) {
      this.pushStreamEvent(room, event);
    }

    this.broadcastRoom(room);
    this.flush(room, now);
  }

  private stepRoom(room: Room, now: number): void {
    const engine = room.engine;
    const controllers = room.controllers;
    if (!engine || !controllers) {
      return;
    }

    engine.step(SIMULATION.fixedDt);
    controllers.player.update(engine);
    controllers.rival.update(engine);

    room.stepEvents.length = 0;
    engine.drainEventsInto(room.stepEvents);
    let matchEnded = false;
    for (let index = 0; index < room.stepEvents.length; index += 1) {
      const event = room.stepEvents[index];
      this.pushStreamEvent(room, event);
      if (event.type === 'matchEnd') {
        room.endedWinner = event.winner;
        matchEnded = true;
      }
    }
    room.stepEvents.length = 0;

    if (matchEnded) {
      room.phase = 'ended';
      room.paused = false;
      room.disconnectPaused = false;
      room.updatedAt = now;
      room.expiresAt = now + this.roomTtlMs;
      for (const seat of room.seats) {
        seat.rematchReady = false;
      }
      this.broadcastRoom(room);
      this.flush(room, now);
      return;
    }

    room.ticksSinceSnapshot += 1;
    if (room.ticksSinceSnapshot >= this.snapshotIntervalTicks) {
      this.flush(room, now);
    }
  }

  private pushStreamEvent(room: Room, event: StreamEvent): void {
    room.eventSeq += 1;
    room.pendingEvents.push({ seq: room.eventSeq, event });
  }

  private flush(room: Room, now: number): void {
    const engine = room.engine;
    if (!engine) {
      return;
    }
    if (room.pendingEvents.length > 0) {
      const batch = room.pendingEvents;
      room.pendingEvents = [];
      this.broadcast(room, {
        v: VERSION,
        t: 'events',
        events: batch,
      });
    }

    const controllers = room.controllers;
    if (!controllers) {
      return;
    }
    const paused = room.paused || room.disconnectPaused;
    room.snapshotSeq += 1;
    const snapshot: SnapshotMessage = createSnapshotPayload(
      engine.state,
      {
        player: controllers.player.racket,
        rival: controllers.rival.racket,
      },
      {
        seq: room.snapshotSeq,
        paused,
        eventSeq: room.eventSeq,
        phaseOverride: room.phase === 'ended' ? 'matchEnd' : undefined,
        winnerOverride: room.endedWinner,
      },
    );
    this.broadcast(room, snapshot);
    room.ticksSinceSnapshot = 0;
    room.updatedAt = now;
    if (room.phase === 'playing') {
      room.expiresAt = now + this.roomTtlMs;
    }
  }

  private acceptSeq(seat: Seat, seq: number | undefined): boolean {
    if (seq === undefined) {
      return true;
    }
    if (seq <= seat.lastSeq) {
      return false;
    }
    seat.lastSeq = seq;
    return true;
  }

  private detachConnection(client: ConnectionState, now: number): void {
    const context = this.resolveSeat(client);
    client.roomCode = null;
    client.playerId = null;
    if (!context) {
      return;
    }
    const { room, seat } = context;
    seat.connected = false;
    seat.connectionId = null;
    seat.reconnectDeadline = now + this.reconnectGraceMs;
    room.updatedAt = now;
    if (room.phase === 'playing') {
      room.disconnectPaused = true;
      room.stepAccumulatorMs = 0;
      room.lastTickTime = now;
    }
    this.broadcastRoom(room);
    if (room.phase === 'playing') {
      this.flush(room, now);
    }
  }

  private leaveSeat(room: Room, seat: Seat, now: number): void {
    const client = seat.connectionId ? this.connections.get(seat.connectionId) : null;
    if (client) {
      client.roomCode = null;
      client.playerId = null;
      this.send(client, {
        v: VERSION,
        t: 'roomClosed',
        code: room.code,
        reason: 'left',
      });
    }

    if (room.phase === 'playing') {
      this.forfeitSeat(room, seat, now);
      return;
    }

    if (room.phase === 'lobby') {
      room.seats = room.seats.filter((entry) => entry.id !== seat.id);
      if (seat.host) {
        this.closeRoom(room, 'host_left');
        return;
      }
      if (room.seats.length === 0) {
        this.rooms.delete(room.code);
        return;
      }
      room.hostId = room.seats[0].id;
      room.seats[0].host = true;
      room.updatedAt = now;
      room.expiresAt = now + this.roomTtlMs;
      this.broadcastRoom(room);
      return;
    }

    // Ended room: remove the player, keep the room briefly for the opponent.
    room.seats = room.seats.filter((entry) => entry.id !== seat.id);
    if (room.seats.length === 0) {
      this.rooms.delete(room.code);
      return;
    }
    room.hostId = room.seats[0].id;
    room.seats[0].host = true;
    room.updatedAt = now;
    room.expiresAt = now + this.roomTtlMs;
    this.broadcastRoom(room);
  }

  private forfeitSeat(room: Room, quitter: Seat, now: number): void {
    const engine = room.engine;
    const winner = otherSide(quitter.side);
    const tick = engine?.state.tick ?? 0;
    const score = {
      player: engine?.state.score.player ?? 0,
      rival: engine?.state.score.rival ?? 0,
    };
    const forfeitEvent: ForfeitEvent = {
      type: 'forfeit',
      winner,
      quitter: quitter.side,
      tick,
    };
    this.pushStreamEvent(room, forfeitEvent);
    const matchEnd: GameEvent = {
      type: 'matchEnd',
      winner,
      score,
      tick,
    };
    this.pushStreamEvent(room, matchEnd);

    room.seats = room.seats.filter((entry) => entry.id !== quitter.id);
    room.phase = 'ended';
    room.endedWinner = winner;
    room.forfeitSide = quitter.side;
    room.paused = false;
    room.disconnectPaused = false;
    room.updatedAt = now;
    room.expiresAt = now + this.roomTtlMs;

    if (room.seats.length === 0) {
      this.rooms.delete(room.code);
      return;
    }
    const survivor = room.seats[0];
    survivor.host = true;
    survivor.rematchReady = false;
    room.hostId = survivor.id;
    this.broadcast(room, {
      v: VERSION,
      t: 'opponentLeft',
      side: quitter.side,
      forfeit: true,
    });
    this.broadcastRoom(room);
    this.flush(room, now);
  }

  private expireReconnects(room: Room, now: number): void {
    const expired = room.seats.filter(
      (seat) =>
        !seat.connected &&
        seat.reconnectDeadline !== null &&
        seat.reconnectDeadline <= now,
    );
    if (expired.length === 0) {
      return;
    }

    if (room.phase === 'playing') {
      const connectedCount = room.seats.filter((seat) => seat.connected).length;
      if (connectedCount === 0) {
        this.closeRoom(room, 'reconnect_expired');
        return;
      }
      // First expired seat forfeits; any additional expired seats are removed.
      const quitter = expired[0];
      room.seats = room.seats.filter(
        (seat) => !expired.some((entry) => entry.id === seat.id && entry.id !== quitter.id),
      );
      this.forfeitSeat(room, quitter, now);
      return;
    }

    for (const seat of expired) {
      seat.reconnectDeadline = null;
      room.seats = room.seats.filter((entry) => entry.id !== seat.id);
    }
    if (room.seats.length === 0) {
      this.rooms.delete(room.code);
      return;
    }
    if (room.phase === 'lobby' && !room.seats.some((seat) => seat.host)) {
      this.closeRoom(room, 'reconnect_expired');
      return;
    }
    room.hostId = room.seats[0].id;
    room.seats[0].host = true;
    room.updatedAt = now;
    this.broadcastRoom(room);
  }

  private closeRoom(room: Room, reason: RoomCloseReason): void {
    if (!this.rooms.has(room.code)) {
      return;
    }
    for (const seat of room.seats) {
      if (!seat.connected || !seat.connectionId) {
        continue;
      }
      const client = this.connections.get(seat.connectionId);
      if (!client) {
        continue;
      }
      this.send(client, {
        v: VERSION,
        t: 'roomClosed',
        code: room.code,
        reason,
      });
      client.roomCode = null;
      client.playerId = null;
    }
    room.phase = 'closed';
    this.rooms.delete(room.code);
  }

  private resolveSeat(
    client: ConnectionState,
  ): { room: Room; seat: Seat } | null {
    if (!client.roomCode || !client.playerId) {
      return null;
    }
    const room = this.rooms.get(client.roomCode);
    if (!room) {
      client.roomCode = null;
      client.playerId = null;
      return null;
    }
    const seat = room.seats.find((entry) => entry.id === client.playerId);
    if (!seat) {
      client.roomCode = null;
      client.playerId = null;
      return null;
    }
    return { room, seat };
  }

  private connectionFor(seat: Seat): ConnectionState | null {
    if (!seat.connected || !seat.connectionId) {
      return null;
    }
    return this.connections.get(seat.connectionId) ?? null;
  }

  private send(client: ConnectionState, message: ServerMessage): void {
    try {
      client.transport.send(message);
    } catch {
      // A broken transport is cleaned up by disconnect/heartbeat handling.
    }
  }

  private sendError(
    client: ConnectionState | null,
    code: ProtocolErrorCode,
    message: string,
  ): void {
    if (!client) {
      return;
    }
    this.send(client, { v: VERSION, t: 'error', code, message });
  }

  private notifyRateLimited(client: ConnectionState, now: number): void {
    if (now - client.lastRateLimitNoticeAt < 500) {
      return;
    }
    client.lastRateLimitNoticeAt = now;
    this.sendError(client, 'rate_limited', 'Too many messages; slow down.');
  }

  private sendJoined(client: ConnectionState, room: Room, seat: Seat): void {
    this.send(client, {
      v: VERSION,
      t: 'joined',
      code: room.code,
      playerId: seat.id,
      token: seat.token,
      side: seat.side,
      host: seat.host,
    });
  }

  private roomState(room: Room): RoomState {
    let reconnectDeadline: number | null = null;
    for (const seat of room.seats) {
      if (
        !seat.connected &&
        seat.reconnectDeadline !== null &&
        (reconnectDeadline === null || seat.reconnectDeadline < reconnectDeadline)
      ) {
        reconnectDeadline = seat.reconnectDeadline;
      }
    }
    return {
      code: room.code,
      phase: room.phase,
      hostId: room.hostId,
      players: room.seats.map((seat) => ({
        id: seat.id,
        side: seat.side,
        host: seat.host,
        ready: seat.ready,
        connected: seat.connected,
        rematchReady: seat.rematchReady,
      })),
      paused: room.paused || room.disconnectPaused,
      reconnectDeadline,
    };
  }

  private broadcastRoom(room: Room): void {
    this.broadcast(room, {
      v: VERSION,
      t: 'room',
      room: this.roomState(room),
    });
  }

  private broadcast(room: Room, message: ServerMessage): void {
    for (const seat of room.seats) {
      const client = this.connectionFor(seat);
      if (client) {
        this.send(client, message);
      }
    }
  }
}
