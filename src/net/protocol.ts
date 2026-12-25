import type {
  BallState,
  GameEvent,
  MatchPhase,
  MatchState,
  RacketState,
  RacketSwing,
  Side,
  Vec2,
} from '../game/types';

/**
 * Online 1v1 protocol (`TASK-028`, Act 2).
 *
 * Pure TypeScript shared by the browser client (`src/net/`) and the Node room
 * server (`server/`). No DOM, WebSocket, or Node imports here. Messages are
 * versioned JSON envelopes (`v: 1`) validated by `parseClientMessage` /
 * `parseServerMessage` on the receiving side.
 */

export const PROTOCOL_VERSION = 1 as const;
export const DEFAULT_SERVER_PORT = 8787;
export const DEFAULT_SERVER_HOST = '0.0.0.0';
export const WS_PATH = '/ws';
export const HEALTH_PATH = '/health';

/** Authoritative simulation rate and snapshot cadence (~30 Hz). */
export const SNAPSHOT_HZ = 30;
export const SNAPSHOT_INTERVAL_TICKS = 4;
export const MAX_FUTURE_INPUT_TICKS = 240;
export const MATCH_POINTS_TO_WIN = 7;

export const ROOM_CODE_LENGTH = 6;
/** Uppercase room-code alphabet without 0/O or 1/I (32 chars, unbiased modulo). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const DEFAULT_RECONNECT_GRACE_MS = 25_000;
export const DEFAULT_ROOM_TTL_MS = 10 * 60_000;
export const DEFAULT_HEARTBEAT_INTERVAL_MS = 15_000;
export const DEFAULT_HEARTBEAT_TIMEOUT_MS = 35_000;

export const MAX_AIM_MESSAGES_PER_SECOND = 90;
export const MAX_ACTION_MESSAGES_PER_SECOND = 12;
export const MAX_LOBBY_MESSAGES_PER_SECOND = 4;

export type ProtocolErrorCode =
  | 'invalid_json'
  | 'invalid_message'
  | 'version_mismatch'
  | 'unknown_type'
  | 'invalid_code'
  | 'invalid_tick'
  | 'invalid_sequence'
  | 'rate_limited'
  | 'room_not_found'
  | 'room_full'
  | 'room_closed'
  | 'already_in_room'
  | 'not_in_room'
  | 'already_connected'
  | 'match_in_progress'
  | 'match_not_active'
  | 'match_already_active'
  | 'invalid_state'
  | 'server_error';

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: ProtocolErrorCode; message: string };

export interface ClientCreateMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'create';
}

export interface ClientJoinMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'join';
  code: string;
  token?: string;
}

export interface ClientReadyMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'ready';
  ready: boolean;
}

export interface ClientAimMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'aim';
  x: number;
  z: number;
  atTick?: number;
  seq?: number;
}

export interface ClientSwingMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'swing';
  atTick: number;
  seq?: number;
}

export interface ClientSmashDownMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'smashDown';
  atTick: number;
  seq?: number;
}

export interface ClientSmashUpMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'smashUp';
  atTick: number;
  seq?: number;
}

export interface ClientPauseRequestMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'pauseRequest';
  /** Explicit desired pause state (idempotent); omit for legacy toggle. */
  paused?: boolean;
  seq?: number;
}

export interface ClientRematchMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'rematch';
  seq?: number;
}

export interface ClientLeaveMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'leave';
}

export interface ClientPingMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'ping';
  id: number;
  clientTime?: number;
}

export type ClientMessage =
  | ClientCreateMessage
  | ClientJoinMessage
  | ClientReadyMessage
  | ClientAimMessage
  | ClientSwingMessage
  | ClientSmashDownMessage
  | ClientSmashUpMessage
  | ClientPauseRequestMessage
  | ClientRematchMessage
  | ClientLeaveMessage
  | ClientPingMessage;

export type ClientMessageType = ClientMessage['t'];

export type RoomPhase = 'lobby' | 'playing' | 'ended' | 'closed';
export type RoomCloseReason =
  | 'left'
  | 'host_left'
  | 'opponent_left'
  | 'room_expired'
  | 'reconnect_expired';

export interface RoomPlayerView {
  id: string;
  side: Side;
  host: boolean;
  ready: boolean;
  connected: boolean;
  rematchReady: boolean;
}

export interface RoomState {
  code: string;
  phase: RoomPhase;
  hostId: string | null;
  players: RoomPlayerView[];
  paused: boolean;
  /** Server epoch ms when a disconnected player's reconnect grace expires. */
  reconnectDeadline: number | null;
}

export interface WelcomeMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'welcome';
  serverTime: number;
  protocolVersion: number;
  heartbeatIntervalMs: number;
  snapshotHz: number;
}

export interface JoinedMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'joined';
  code: string;
  playerId: string;
  token: string;
  side: Side;
  host: boolean;
}

export interface RoomMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'room';
  room: RoomState;
}

export interface MatchStartMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'matchStart';
  seed: number;
  pointsToWin: number;
  sides: Record<Side, string>;
  startedAtTick: number;
}

/** Compact display state for one racket in snapshots. */
export interface RacketSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  swing: RacketSwing;
  smashChargeMs: number;
}

/** Compact ball state: everything needed to render, interpolate, and predict. */
export interface BallSnapshot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  live: boolean;
  lastHitter: Side | null;
  bouncesSinceHit: number;
  lastBounceSide: Side | null;
  isSmash: boolean;
  strikeZonePassed: boolean;
  power: number;
  aimPrecision: number;
}

export interface SnapshotMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'snapshot';
  /** Monotonic snapshot sequence (starts at 1 per match). */
  seq: number;
  tick: number;
  phase: MatchPhase;
  score: Record<Side, number>;
  rallyCount: number;
  server: Side;
  pointsToWin: number;
  winner: Side | null;
  paused: boolean;
  /** Last event sequence reflected in this snapshot. */
  eventSeq: number;
  ball: BallSnapshot;
  rackets: Record<Side, RacketSnapshot>;
  racketHp: Record<Side, number>;
}

/** Server-synthesized forfeit event (not part of the pure game engine). */
export interface ForfeitEvent {
  type: 'forfeit';
  winner: Side;
  quitter: Side;
  tick: number;
}

export type StreamEvent = GameEvent | ForfeitEvent;

export interface EventEnvelope {
  seq: number;
  event: StreamEvent;
}

export interface EventsMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'events';
  events: EventEnvelope[];
}

export interface PongMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'pong';
  id: number;
  serverTime: number;
  clientTime?: number;
}

export interface ErrorMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'error';
  code: ProtocolErrorCode;
  message: string;
}

export interface OpponentLeftMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'opponentLeft';
  side: Side;
  /** True when the leave ended an active match by forfeit. */
  forfeit: boolean;
}

export interface RoomClosedMessage {
  v: typeof PROTOCOL_VERSION;
  t: 'roomClosed';
  code: string;
  reason: RoomCloseReason;
}

export type ServerMessage =
  | WelcomeMessage
  | JoinedMessage
  | RoomMessage
  | MatchStartMessage
  | SnapshotMessage
  | EventsMessage
  | PongMessage
  | ErrorMessage
  | OpponentLeftMessage
  | RoomClosedMessage;

const CLIENT_TYPES: ReadonlySet<string> = new Set([
  'create',
  'join',
  'ready',
  'aim',
  'swing',
  'smashDown',
  'smashUp',
  'pauseRequest',
  'rematch',
  'leave',
  'ping',
]);

const SERVER_TYPES: ReadonlySet<string> = new Set([
  'welcome',
  'joined',
  'room',
  'matchStart',
  'snapshot',
  'events',
  'pong',
  'error',
  'opponentLeft',
  'roomClosed',
]);

const CODE_CHARS: ReadonlySet<string> = new Set(ROOM_CODE_ALPHABET.split(''));

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isNonNegativeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= Number.MAX_SAFE_INTEGER
  );
}

/** Normalizes a user-entered room code; returns null when invalid. */
export function normalizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const code = raw.trim().toUpperCase();
  if (code.length !== ROOM_CODE_LENGTH) {
    return null;
  }
  for (let index = 0; index < code.length; index += 1) {
    if (!CODE_CHARS.has(code[index])) {
      return null;
    }
  }
  return code;
}

export function isValidRoomCode(raw: unknown): raw is string {
  return typeof raw === 'string' && normalizeRoomCode(raw) === raw;
}

/** Pure deterministic room-code generation from at least 6 random bytes. */
export function roomCodeFromBytes(bytes: Uint8Array): string {
  if (bytes.length < ROOM_CODE_LENGTH) {
    throw new Error(`roomCodeFromBytes requires at least ${ROOM_CODE_LENGTH} bytes`);
  }
  let code = '';
  for (let index = 0; index < ROOM_CODE_LENGTH; index += 1) {
    code += ROOM_CODE_ALPHABET[bytes[index] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

function fail<T>(code: ProtocolErrorCode, message: string): ParseResult<T> {
  return { ok: false, code, message };
}

function parseOptionalSeq(
  record: Record<string, unknown>,
):
  | { ok: true; value: number | undefined }
  | { ok: false; code: ProtocolErrorCode; message: string } {
  if (record.seq === undefined) {
    return { ok: true, value: undefined };
  }
  if (!isNonNegativeInteger(record.seq)) {
    return { ok: false, code: 'invalid_sequence', message: 'seq must be a non-negative integer.' };
  }
  return { ok: true, value: record.seq };
}

function parseOptionalAimTick(
  record: Record<string, unknown>,
):
  | { ok: true; value: number | undefined }
  | { ok: false; code: ProtocolErrorCode; message: string } {
  if (record.atTick === undefined) {
    return { ok: true, value: undefined };
  }
  if (!isNonNegativeInteger(record.atTick)) {
    return { ok: false, code: 'invalid_tick', message: 'atTick must be a non-negative integer.' };
  }
  return { ok: true, value: record.atTick };
}

function requireTick(
  record: Record<string, unknown>,
):
  | { ok: true; value: number }
  | { ok: false; code: ProtocolErrorCode; message: string } {
  if (!isNonNegativeInteger(record.atTick)) {
    return { ok: false, code: 'invalid_tick', message: 'atTick must be a non-negative integer.' };
  }
  return { ok: true, value: record.atTick };
}

/**
 * Parses and validates one client→server message. Accepts a JSON string, a
 * Buffer/Uint8Array (`toString`), or an already-decoded object.
 */
export function parseClientMessage(raw: unknown): ParseResult<ClientMessage> {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return fail('invalid_json', 'Message is not valid JSON.');
    }
  } else if (ArrayBuffer.isView(raw)) {
    try {
      const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
      value = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return fail('invalid_json', 'Message is not valid JSON.');
    }
  }
  if (!isRecord(value)) {
    return fail('invalid_message', 'Message must be a JSON object.');
  }
  if (value.v !== PROTOCOL_VERSION) {
    return fail(
      'version_mismatch',
      `Unsupported protocol version; expected ${PROTOCOL_VERSION}.`,
    );
  }
  if (typeof value.t !== 'string' || !CLIENT_TYPES.has(value.t)) {
    return fail('unknown_type', 'Unknown client message type.');
  }

  switch (value.t) {
    case 'create':
      return { ok: true, value: { v: PROTOCOL_VERSION, t: 'create' } };

    case 'join': {
      const code = normalizeRoomCode(value.code);
      if (!code) {
        return fail('invalid_code', 'Room code must be 6 unambiguous characters.');
      }
      if (value.token !== undefined) {
        if (typeof value.token !== 'string' || value.token.length < 1 || value.token.length > 128) {
          return fail('invalid_message', 'token must be a non-empty string (max 128 chars).');
        }
      }
      return {
        ok: true,
        value: {
          v: PROTOCOL_VERSION,
          t: 'join',
          code,
          ...(value.token !== undefined ? { token: value.token } : {}),
        },
      };
    }

    case 'ready':
      if (typeof value.ready !== 'boolean') {
        return fail('invalid_message', 'ready must be a boolean.');
      }
      return { ok: true, value: { v: PROTOCOL_VERSION, t: 'ready', ready: value.ready } };

    case 'aim': {
      if (!isFiniteNumber(value.x) || !isFiniteNumber(value.z)) {
        return fail('invalid_message', 'aim x and z must be finite numbers.');
      }
      const atTick = parseOptionalAimTick(value);
      if (!atTick.ok) {
        return atTick;
      }
      const seq = parseOptionalSeq(value);
      if (!seq.ok) {
        return seq;
      }
      return {
        ok: true,
        value: {
          v: PROTOCOL_VERSION,
          t: 'aim',
          x: value.x,
          z: value.z,
          ...(atTick.value !== undefined ? { atTick: atTick.value } : {}),
          ...(seq.value !== undefined ? { seq: seq.value } : {}),
        },
      };
    }

    case 'swing':
    case 'smashDown':
    case 'smashUp': {
      const atTick = requireTick(value);
      if (!atTick.ok) {
        return atTick;
      }
      const seq = parseOptionalSeq(value);
      if (!seq.ok) {
        return seq;
      }
      return {
        ok: true,
        value: {
          v: PROTOCOL_VERSION,
          t: value.t,
          atTick: atTick.value,
          ...(seq.value !== undefined ? { seq: seq.value } : {}),
        },
      };
    }

    case 'pauseRequest': {
      if (value.paused !== undefined && typeof value.paused !== 'boolean') {
        return fail('invalid_message', 'paused must be a boolean.');
      }
      const seq = parseOptionalSeq(value);
      if (!seq.ok) {
        return seq;
      }
      return {
        ok: true,
        value: {
          v: PROTOCOL_VERSION,
          t: 'pauseRequest',
          ...(value.paused !== undefined ? { paused: value.paused } : {}),
          ...(seq.value !== undefined ? { seq: seq.value } : {}),
        },
      };
    }

    case 'rematch': {
      const seq = parseOptionalSeq(value);
      if (!seq.ok) {
        return seq;
      }
      return {
        ok: true,
        value: {
          v: PROTOCOL_VERSION,
          t: 'rematch',
          ...(seq.value !== undefined ? { seq: seq.value } : {}),
        },
      };
    }

    case 'leave':
      return { ok: true, value: { v: PROTOCOL_VERSION, t: 'leave' } };

    case 'ping': {
      if (!isNonNegativeInteger(value.id)) {
        return fail('invalid_message', 'ping id must be a non-negative integer.');
      }
      if (value.clientTime !== undefined && !isFiniteNumber(value.clientTime)) {
        return fail('invalid_message', 'clientTime must be a finite number.');
      }
      return {
        ok: true,
        value: {
          v: PROTOCOL_VERSION,
          t: 'ping',
          id: value.id,
          ...(value.clientTime !== undefined ? { clientTime: value.clientTime } : {}),
        },
      };
    }

    default:
      return fail('unknown_type', 'Unknown client message type.');
  }
}

/**
 * Lightweight server→client validation used by the browser client. The server
 * is trusted for payload internals; this guards version/type and JSON shape.
 */
export function parseServerMessage(raw: unknown): ParseResult<ServerMessage> {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return fail('invalid_json', 'Message is not valid JSON.');
    }
  }
  if (!isRecord(value)) {
    return fail('invalid_message', 'Message must be a JSON object.');
  }
  if (value.v !== PROTOCOL_VERSION) {
    return fail(
      'version_mismatch',
      `Unsupported protocol version; expected ${PROTOCOL_VERSION}.`,
    );
  }
  if (typeof value.t !== 'string' || !SERVER_TYPES.has(value.t)) {
    return fail('unknown_type', 'Unknown server message type.');
  }
  if (value.t === 'error') {
    if (typeof value.code !== 'string' || typeof value.message !== 'string') {
      return fail('invalid_message', 'Malformed error message.');
    }
  }
  return { ok: true, value: value as unknown as ServerMessage };
}

export function encodeClientMessage(message: ClientMessage): string {
  return JSON.stringify(message);
}

export function encodeServerMessage(message: ServerMessage): string {
  return JSON.stringify(message);
}

/** Converts a snapshot ball back into the `BallState` shape (client prediction). */
export function ballStateFromSnapshot(ball: BallSnapshot): BallState {
  return {
    pos: { x: ball.x, y: ball.y, z: ball.z },
    vel: { x: ball.vx, y: ball.vy, z: ball.vz },
    spin: { x: ball.spinX, y: ball.spinY, z: ball.spinZ },
    live: ball.live,
    lastHitter: ball.lastHitter,
    bouncesSinceHit: ball.bouncesSinceHit,
    lastBounceSide: ball.lastBounceSide,
    isSmash: ball.isSmash,
    strikeZonePassed: ball.strikeZonePassed,
    power: ball.power,
    aimPrecision: ball.aimPrecision,
  };
}

/** Rounds snapshot floats to keep JSON payloads compact. */
export function roundSnapshotValue(value: number, digits = 3): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export interface SnapshotExtras {
  seq: number;
  paused: boolean;
  eventSeq: number;
  winnerOverride?: Side | null;
  phaseOverride?: MatchPhase;
}

/** Builds the compact snapshot payload sent at ~30 Hz (pure, allocation-light). */
export function createSnapshotPayload(
  state: Readonly<MatchState>,
  rackets: Record<Side, RacketState>,
  extras: SnapshotExtras,
): SnapshotMessage {
  const ball = state.ball;
  return {
    v: PROTOCOL_VERSION,
    t: 'snapshot',
    seq: extras.seq,
    tick: state.tick,
    phase: extras.phaseOverride ?? state.phase,
    score: { player: state.score.player, rival: state.score.rival },
    rallyCount: state.rallyCount,
    server: state.server,
    pointsToWin: state.pointsToWin,
    winner: extras.winnerOverride ?? state.winner,
    paused: extras.paused,
    eventSeq: extras.eventSeq,
    ball: {
      x: roundSnapshotValue(ball.pos.x),
      y: roundSnapshotValue(ball.pos.y),
      z: roundSnapshotValue(ball.pos.z),
      vx: roundSnapshotValue(ball.vel.x, 2),
      vy: roundSnapshotValue(ball.vel.y, 2),
      vz: roundSnapshotValue(ball.vel.z, 2),
      spinX: roundSnapshotValue(ball.spin.x, 2),
      spinY: roundSnapshotValue(ball.spin.y, 2),
      spinZ: roundSnapshotValue(ball.spin.z, 2),
      live: ball.live,
      lastHitter: ball.lastHitter,
      bouncesSinceHit: ball.bouncesSinceHit,
      lastBounceSide: ball.lastBounceSide,
      isSmash: ball.isSmash,
      strikeZonePassed: ball.strikeZonePassed,
      power: roundSnapshotValue(ball.power),
      aimPrecision: roundSnapshotValue(ball.aimPrecision),
    },
    rackets: {
      player: {
        x: roundSnapshotValue(rackets.player.pos.x),
        y: roundSnapshotValue(rackets.player.pos.y),
        z: roundSnapshotValue(rackets.player.pos.z),
        vx: roundSnapshotValue(rackets.player.vel.x, 2),
        vy: roundSnapshotValue(rackets.player.vel.y, 2),
        swing: rackets.player.swing,
        smashChargeMs: Math.round(rackets.player.smashChargeMs),
      },
      rival: {
        x: roundSnapshotValue(rackets.rival.pos.x),
        y: roundSnapshotValue(rackets.rival.pos.y),
        z: roundSnapshotValue(rackets.rival.pos.z),
        vx: roundSnapshotValue(rackets.rival.vel.x, 2),
        vy: roundSnapshotValue(rackets.rival.vel.y, 2),
        swing: rackets.rival.swing,
        smashChargeMs: Math.round(rackets.rival.smashChargeMs),
      },
    },
    racketHp: {
      player: state.racketHp.player,
      rival: state.racketHp.rival,
    },
  };
}

/** Convenience helper for typed aim input builders on clients. */
export function makeAimMessage(aim: Vec2, seq?: number): ClientAimMessage {
  return {
    v: PROTOCOL_VERSION,
    t: 'aim',
    x: aim.x,
    z: aim.z,
    ...(seq !== undefined ? { seq } : {}),
  };
}
