import {
  DEFAULT_RECONNECT_GRACE_MS,
  DEFAULT_SERVER_PORT,
  PROTOCOL_VERSION,
  WS_PATH,
  encodeClientMessage,
  normalizeRoomCode,
  parseServerMessage,
} from './protocol';
import type {
  ClientMessage,
  ErrorMessage,
  EventEnvelope,
  JoinedMessage,
  MatchStartMessage,
  OpponentLeftMessage,
  RoomClosedMessage,
  RoomState,
  ServerMessage,
  SnapshotMessage,
  WelcomeMessage,
} from './protocol';

export type RoomConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'offline'
  | 'closed';

export interface RoomError {
  code: string;
  message: string;
}

export interface PendingSnapshot {
  snapshot: SnapshotMessage;
  receivedAt: number;
}

export interface PendingEvent {
  envelope: EventEnvelope;
  receivedAt: number;
}

export interface RoomClientPublicState {
  status: RoomConnectionStatus;
  serverUrl: string;
  room: RoomState | null;
  joined: JoinedMessage | null;
  matchStart: MatchStartMessage | null;
  matchSerial: number;
  welcome: WelcomeMessage | null;
  pingMs: number | null;
  error: RoomError | null;
  opponentLeft: OpponentLeftMessage | null;
  roomClosed: RoomClosedMessage | null;
  /** Local-clock ms when the local player's reconnect grace ends (self disconnect). */
  reconnectDeadline: number | null;
  /** Local-clock ms when a disconnected opponent's reconnect grace ends. */
  opponentReconnectDeadline: number | null;
}

export interface RoomClientOptions {
  serverUrl?: string;
  socketFactory?: (url: string) => WebSocket;
  clock?: () => number;
  reconnectGraceMs?: number;
  connectTimeoutMs?: number;
}

export interface RoomServerLocationLike {
  protocol?: string;
  hostname?: string;
}

/** Derives the room-server WebSocket URL (explicit/runtime override → env → page host:8787/ws). */
export function resolveRoomServerUrl(
  locationLike?: RoomServerLocationLike,
  override?: string,
): string {
  const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  const explicit = override ?? env?.VITE_ROOM_SERVER_URL;
  if (typeof explicit === 'string' && explicit.trim().length > 0) {
    return explicit.trim();
  }
  const protocol = locationLike?.protocol === 'https:' ? 'wss' : 'ws';
  const host = locationLike?.hostname && locationLike.hostname.length > 0
    ? locationLike.hostname
    : '127.0.0.1';
  return `${protocol}://${host}:${DEFAULT_SERVER_PORT}${WS_PATH}`;
}

/**
 * Reads an optional runtime `?ws=` WebSocket override from the page query
 * (e.g. Apache `mod_proxy_wstunnel` single-port hosting → `?ws=ws://<host>/ws`).
 * Only ws:// and wss:// URLs are accepted.
 */
export function readRoomServerOverride(search?: string): string | null {
  const raw =
    search ?? (typeof window !== 'undefined' ? window.location.search : '');
  try {
    const candidate = new URLSearchParams(raw).get('ws');
    if (!candidate) {
      return null;
    }
    const url = new URL(candidate);
    if (url.protocol !== 'ws:' && url.protocol !== 'wss:') {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

/** Builds the shareable `?room=CODE` join link for the current page (preserves `?ws=`). */
export function buildJoinLink(
  code: string,
  locationLike?: { origin?: string; pathname?: string; search?: string },
): string {
  const normalized = normalizeRoomCode(code) ?? code;
  const origin =
    locationLike?.origin ??
    (typeof window !== 'undefined' ? window.location.origin : '');
  const pathname =
    locationLike?.pathname ??
    (typeof window !== 'undefined' ? window.location.pathname : '/');
  const search =
    locationLike?.search ??
    (locationLike ? '' : typeof window !== 'undefined' ? window.location.search : '');
  const params = new URLSearchParams();
  params.set('room', normalized);
  try {
    const wsOverride = new URLSearchParams(search).get('ws');
    if (wsOverride) {
      params.set('ws', wsOverride);
    }
  } catch {
    // Ignore malformed query strings.
  }
  return `${origin}${pathname}?${params.toString()}`;
}

/** Reads `?room=CODE` from a query string (or the current page). */
export function readRoomCodeFromSearch(search?: string): string | null {
  const raw =
    search ?? (typeof window !== 'undefined' ? window.location.search : '');
  try {
    return normalizeRoomCode(new URLSearchParams(raw).get('room'));
  } catch {
    return null;
  }
}

interface ReconnectTarget {
  code: string;
  token: string;
}

/**
 * Browser WebSocket client for the authoritative room server (`TASK-029`).
 *
 * Transport/protocol state only (no React): connect, create/join, ready,
 * ping/RTT, match snapshot/event queues for the online match controller,
 * server error surfaces, intentional leave, and automatic token reconnect
 * within the server's grace window. Subscribers are notified on lobby/status
 * changes — never per snapshot, so the HUD stays event-driven.
 */
export class RoomClient {
  readonly serverUrl: string;
  private readonly socketFactory: (url: string) => WebSocket;
  private readonly clock: () => number;
  private readonly reconnectGraceMs: number;
  private readonly connectTimeoutMs: number;

  private socket: WebSocket | null = null;
  private statusValue: RoomConnectionStatus = 'idle';
  private intentionalClose = false;
  private connectPromise: Promise<void> | null = null;

  private roomValue: RoomState | null = null;
  private joinedValue: JoinedMessage | null = null;
  private matchStartValue: MatchStartMessage | null = null;
  private matchSerialValue = 0;
  private welcomeValue: WelcomeMessage | null = null;
  private pingMsValue: number | null = null;
  private errorValue: RoomError | null = null;
  private opponentLeftValue: OpponentLeftMessage | null = null;
  private roomClosedValue: RoomClosedMessage | null = null;
  private reconnectTarget: ReconnectTarget | null = null;
  private reconnectDeadlineLocal: number | null = null;
  private serverOffsetMs = 0;
  private serverOffsetKnown = false;

  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttemptTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttemptInFlight = false;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pingId = 0;

  private readonly listeners = new Set<() => void>();
  private publicState: RoomClientPublicState;

  /** Pending snapshot/event messages for OnlineMatchController (drained there). */
  readonly pendingSnapshots: PendingSnapshot[] = [];
  readonly pendingEvents: PendingEvent[] = [];

  constructor(options: RoomClientOptions = {}) {
    const runtimeOverride =
      typeof window !== 'undefined'
        ? readRoomServerOverride(window.location.search) ?? undefined
        : undefined;
    this.serverUrl =
      options.serverUrl ??
      resolveRoomServerUrl(
        typeof window !== 'undefined' ? window.location : undefined,
        runtimeOverride,
      );
    this.socketFactory =
      options.socketFactory ?? ((url: string) => new WebSocket(url));
    this.clock = options.clock ?? (() => Date.now());
    this.reconnectGraceMs = options.reconnectGraceMs ?? DEFAULT_RECONNECT_GRACE_MS;
    this.connectTimeoutMs = options.connectTimeoutMs ?? 5000;
    this.publicState = this.buildPublicState();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getPublicState = (): RoomClientPublicState => this.publicState;

  get status(): RoomConnectionStatus {
    return this.statusValue;
  }

  get joined(): JoinedMessage | null {
    return this.joinedValue;
  }

  get room(): RoomState | null {
    return this.roomValue;
  }

  get matchStart(): MatchStartMessage | null {
    return this.matchStartValue;
  }

  get matchSerial(): number {
    return this.matchSerialValue;
  }

  get pingMs(): number | null {
    return this.pingMsValue;
  }

  get error(): RoomError | null {
    return this.errorValue;
  }

  get currentPingId(): number {
    return this.pingId;
  }

  async connect(): Promise<void> {
    if (this.statusValue === 'connected' && this.socket?.readyState === 1) {
      return;
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }
    this.intentionalClose = false;
    this.clearReconnectTimers();
    this.errorValue = null;
    this.statusValue = 'connecting';
    this.notify();

    this.connectPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      const settle = (error?: Error): void => {
        if (settled) {
          return;
        }
        settled = true;
        globalThis.clearTimeout(timeout);
        this.connectPromise = null;
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      };

      const timeout = globalThis.setTimeout(() => {
        if (!settled) {
          this.errorValue = {
            code: 'server_offline',
            message: 'Room server did not respond.',
          };
          this.statusValue = 'offline';
          this.notify();
          const failedSocket = this.socket;
          this.socket = null;
          try {
            failedSocket?.close();
          } catch {
            // ignore
          }
          settle(new Error('connect_timeout'));
        }
      }, this.connectTimeoutMs);

      let socket: WebSocket;
      try {
        socket = this.socketFactory(this.serverUrl);
      } catch {
        this.errorValue = {
          code: 'server_offline',
          message: 'Could not reach the room server.',
        };
        this.statusValue = 'offline';
        this.notify();
        settle(new Error('connect_failed'));
        return;
      }
      this.socket = socket;
      let opened = false;

      socket.onopen = () => {
        if (this.socket !== socket) {
          return;
        }
        opened = true;
        this.statusValue = 'connected';
        this.errorValue = null;
        this.notify();
        settle();
      };
      socket.onmessage = (event) => {
        if (this.socket !== socket) {
          return;
        }
        this.handleRawMessage(event.data);
      };
      socket.onerror = () => {
        if (this.socket !== socket) {
          return;
        }
        if (!opened) {
          this.errorValue = {
            code: 'server_offline',
            message: 'Could not reach the room server.',
          };
          this.statusValue = 'offline';
          this.notify();
          settle(new Error('connect_error'));
        }
      };
      socket.onclose = () => {
        globalThis.clearTimeout(timeout);
        if (this.socket !== socket) {
          return;
        }
        this.socket = null;
        if (!opened) {
          this.errorValue = {
            code: 'server_offline',
            message: 'Could not reach the room server.',
          };
          this.statusValue = 'offline';
          this.notify();
          settle(new Error('connect_closed'));
          return;
        }
        settle();
        this.onSocketClosed();
      };
    });

    return this.connectPromise;
  }

  async createRoom(): Promise<void> {
    await this.connect();
    this.send({ v: PROTOCOL_VERSION, t: 'create' });
  }

  async joinRoom(code: string, token?: string): Promise<void> {
    const normalized = normalizeRoomCode(code);
    if (!normalized) {
      this.errorValue = {
        code: 'invalid_code',
        message: 'Enter a valid 6-character room code.',
      };
      this.notify();
      return;
    }
    await this.connect();
    this.send({
      v: PROTOCOL_VERSION,
      t: 'join',
      code: normalized,
      ...(token !== undefined ? { token } : {}),
    });
  }

  setReady(ready: boolean): void {
    this.send({ v: PROTOCOL_VERSION, t: 'ready', ready });
  }

  /** Requests an explicit, idempotent shared pause state (TASK-031). */
  requestPause(paused: boolean): void {
    this.send({ v: PROTOCOL_VERSION, t: 'pauseRequest', paused });
  }

  /** Requests the opposite of the last known server pause state. */
  requestPauseToggle(): void {
    this.requestPause(!(this.roomValue?.paused ?? false));
  }

  requestRematch(): void {
    this.send({ v: PROTOCOL_VERSION, t: 'rematch' });
  }

  sendAim(x: number, z: number): void {
    this.send({ v: PROTOCOL_VERSION, t: 'aim', x, z });
  }

  pingNow(): void {
    if (!this.socket || this.socket.readyState !== 1) {
      return;
    }
    this.pingId += 1;
    this.send({
      v: PROTOCOL_VERSION,
      t: 'ping',
      id: this.pingId,
      clientTime: this.clock(),
    });
  }

  send(message: ClientMessage): boolean {
    if (!this.socket || this.socket.readyState !== 1) {
      return false;
    }
    try {
      this.socket.send(encodeClientMessage(message));
      return true;
    } catch {
      return false;
    }
  }

  /** Leaves the current room intentionally and resets all client state. */
  leaveRoom(): void {
    this.intentionalClose = true;
    const socket = this.socket;
    this.socket = null;
    this.stopPing();
    this.clearReconnectTimers();
    if (socket) {
      try {
        if (socket.readyState === 1) {
          socket.send(encodeClientMessage({ v: PROTOCOL_VERSION, t: 'leave' }));
        }
        // Let the leave frame flush before the close handshake.
        globalThis.setTimeout(() => {
          try {
            socket.close();
          } catch {
            // ignore
          }
        }, 40);
      } catch {
        // ignore
      }
    }
    this.joinedValue = null;
    this.roomValue = null;
    this.matchStartValue = null;
    this.welcomeValue = null;
    this.pingMsValue = null;
    this.errorValue = null;
    this.opponentLeftValue = null;
    this.roomClosedValue = null;
    this.reconnectTarget = null;
    this.reconnectDeadlineLocal = null;
    this.reconnectAttemptInFlight = false;
    this.pendingSnapshots.length = 0;
    this.pendingEvents.length = 0;
    this.statusValue = 'idle';
    this.notify();
  }

  /** Alias used on app teardown/tests. */
  close(): void {
    if (this.joinedValue) {
      this.leaveRoom();
    } else {
      this.intentionalClose = true;
      this.clearReconnectTimers();
      this.stopPing();
      const socket = this.socket;
      this.socket = null;
      try {
        socket?.close();
      } catch {
        // ignore
      }
      this.statusValue = 'closed';
      this.notify();
    }
  }

  private buildPublicState(): RoomClientPublicState {
    const room = this.roomValue;
    const opponentDeadline =
      room?.reconnectDeadline != null
        ? room.reconnectDeadline - (this.serverOffsetKnown ? this.serverOffsetMs : 0)
        : null;
    return {
      status: this.statusValue,
      serverUrl: this.serverUrl,
      room,
      joined: this.joinedValue,
      matchStart: this.matchStartValue,
      matchSerial: this.matchSerialValue,
      welcome: this.welcomeValue,
      pingMs: this.pingMsValue,
      error: this.errorValue,
      opponentLeft: this.opponentLeftValue,
      roomClosed: this.roomClosedValue,
      reconnectDeadline:
        this.statusValue === 'reconnecting' ? this.reconnectDeadlineLocal : null,
      opponentReconnectDeadline: opponentDeadline,
    };
  }

  private notify(): void {
    this.publicState = this.buildPublicState();
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Listener failures must not break the transport.
      }
    }
  }

  private handleRawMessage(data: unknown): void {
    const parsed = parseServerMessage(typeof data === 'string' ? data : String(data));
    if (!parsed.ok) {
      return;
    }
    this.handleMessage(parsed.value);
  }

  private handleMessage(message: ServerMessage): void {
    switch (message.t) {
      case 'welcome':
        this.welcomeValue = message;
        this.notify();
        break;

      case 'joined':
        this.joinedValue = message;
        this.reconnectTarget = { code: message.code, token: message.token };
        this.reconnectDeadlineLocal = null;
        this.reconnectAttemptInFlight = false;
        this.statusValue = 'connected';
        this.errorValue = null;
        this.roomClosedValue = null;
        this.clearReconnectTimers();
        this.startPing();
        this.notify();
        break;

      case 'room':
        this.roomValue = message.room;
        if (message.room.phase === 'lobby') {
          this.opponentLeftValue = null;
          this.roomClosedValue = null;
        }
        this.notify();
        break;

      case 'matchStart':
        this.matchStartValue = message;
        this.matchSerialValue += 1;
        this.opponentLeftValue = null;
        this.pendingSnapshots.length = 0;
        this.pendingEvents.length = 0;
        this.notify();
        break;

      case 'snapshot':
        this.pendingSnapshots.push({
          snapshot: message,
          receivedAt: this.clock(),
        });
        break;

      case 'events':
        for (const envelope of message.events) {
          this.pendingEvents.push({ envelope, receivedAt: this.clock() });
        }
        break;

      case 'pong': {
        const now = this.clock();
        const rtt =
          message.clientTime !== undefined
            ? Math.max(0, now - message.clientTime)
            : null;
        if (rtt !== null) {
          this.pingMsValue =
            this.pingMsValue === null
              ? Math.round(rtt)
              : Math.round(this.pingMsValue * 0.7 + rtt * 0.3);
        }
        const halfRtt = (rtt ?? 0) / 2;
        this.serverOffsetMs = message.serverTime - (now - halfRtt);
        this.serverOffsetKnown = true;
        this.notify();
        break;
      }

      case 'error':
        this.handleServerError(message);
        break;

      case 'opponentLeft':
        this.opponentLeftValue = message;
        this.notify();
        break;

      case 'roomClosed':
        this.roomClosedValue = message;
        this.roomValue = null;
        this.joinedValue = null;
        this.reconnectTarget = null;
        this.reconnectDeadlineLocal = null;
        this.clearReconnectTimers();
        this.stopPing();
        this.notify();
        break;
    }
  }

  private handleServerError(message: ErrorMessage): void {
    this.errorValue = { code: message.code, message: message.message };
    const fatalReconnect =
      this.statusValue === 'reconnecting' &&
      ['room_not_found', 'room_closed', 'room_full', 'already_connected', 'version_mismatch'].includes(
        message.code,
      );
    if (fatalReconnect) {
      this.failReconnect();
      return;
    }
    this.notify();
  }

  private startPing(): void {
    this.stopPing();
    if (typeof window === 'undefined') {
      return;
    }
    this.pingNow();
    this.pingTimer = globalThis.setInterval(() => this.pingNow(), 2000);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      globalThis.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearReconnectTimers(): void {
    if (this.reconnectTimer !== null) {
      globalThis.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.reconnectAttemptTimer !== null) {
      globalThis.clearTimeout(this.reconnectAttemptTimer);
      this.reconnectAttemptTimer = null;
    }
  }

  private onSocketClosed(): void {
    this.stopPing();
    if (this.intentionalClose) {
      this.statusValue = 'closed';
      this.notify();
      return;
    }
    if (this.reconnectTarget) {
      this.beginReconnect();
      return;
    }
    this.statusValue = this.joinedValue ? 'disconnected' : 'offline';
    this.errorValue = {
      code: 'server_offline',
      message: 'Connection to the room server was lost.',
    };
    this.notify();
  }

  private beginReconnect(): void {
    if (this.intentionalClose || !this.reconnectTarget) {
      return;
    }
    if (this.reconnectDeadlineLocal === null) {
      this.reconnectDeadlineLocal = this.clock() + this.reconnectGraceMs;
    }
    this.statusValue = 'reconnecting';
    this.errorValue = null;
    this.reconnectAttemptInFlight = false;
    this.notify();
    this.scheduleReconnect(300);
  }

  private scheduleReconnect(delayMs: number): void {
    if (this.intentionalClose || this.reconnectTimer !== null) {
      return;
    }
    this.reconnectTimer = globalThis.setTimeout(() => {
      this.reconnectTimer = null;
      this.tryReconnect();
    }, delayMs);
  }

  private tryReconnect(): void {
    if (this.intentionalClose || this.statusValue !== 'reconnecting') {
      return;
    }
    const target = this.reconnectTarget;
    if (!target) {
      this.failReconnect();
      return;
    }
    const now = this.clock();
    if (this.reconnectDeadlineLocal !== null && now >= this.reconnectDeadlineLocal) {
      this.failReconnect();
      return;
    }
    if (this.reconnectAttemptInFlight) {
      return;
    }
    if (this.socket && this.socket.readyState === 1) {
      // Connected but awaiting `joined`; the attempt timer handles retries.
      return;
    }

    let socket: WebSocket;
    try {
      socket = this.socketFactory(this.serverUrl);
    } catch {
      this.scheduleReconnect(500);
      return;
    }
    this.socket = socket;
    this.reconnectAttemptInFlight = true;

    socket.onopen = () => {
      if (this.socket !== socket) {
        return;
      }
      try {
        socket.send(encodeClientMessage({
          v: PROTOCOL_VERSION,
          t: 'join',
          code: target.code,
          token: target.token,
        }));
      } catch {
        // close handler retries
      }
      if (this.reconnectAttemptTimer !== null) {
        globalThis.clearTimeout(this.reconnectAttemptTimer);
      }
      this.reconnectAttemptTimer = globalThis.setTimeout(() => {
        this.reconnectAttemptTimer = null;
        if (this.statusValue === 'reconnecting' && this.socket === socket) {
          try {
            socket.close();
          } catch {
            // ignore
          }
        }
      }, 1500);
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket) {
        return;
      }
      this.handleRawMessage(event.data);
    };
    socket.onerror = () => {
      // close handler schedules the next attempt
    };
    socket.onclose = () => {
      if (this.reconnectAttemptTimer !== null) {
        globalThis.clearTimeout(this.reconnectAttemptTimer);
        this.reconnectAttemptTimer = null;
      }
      if (this.socket !== socket) {
        return;
      }
      this.socket = null;
      this.reconnectAttemptInFlight = false;
      if (this.intentionalClose) {
        return;
      }
      if (this.statusValue !== 'reconnecting') {
        // Loss of an established (reconnected) socket starts a fresh grace.
        this.reconnectDeadlineLocal = null;
        this.onSocketClosed();
        return;
      }
      const current = this.clock();
      if (
        this.reconnectDeadlineLocal !== null &&
        current >= this.reconnectDeadlineLocal
      ) {
        this.failReconnect();
        return;
      }
      this.scheduleReconnect(500);
    };
    // If this attempt is still in flight after the deadline, fail it.
    if (this.reconnectDeadlineLocal !== null) {
      const remaining = Math.max(0, this.reconnectDeadlineLocal - now);
      globalThis.setTimeout(() => {
        if (this.statusValue === 'reconnecting' && this.clock() >= (this.reconnectDeadlineLocal ?? Infinity)) {
          try {
            socket.close();
          } catch {
            // ignore
          }
          this.failReconnect();
        }
      }, remaining + 20);
    }
  }

  private failReconnect(): void {
    this.clearReconnectTimers();
    this.stopPing();
    const socket = this.socket;
    this.socket = null;
    try {
      socket?.close();
    } catch {
      // ignore
    }
    this.reconnectAttemptInFlight = false;
    this.reconnectDeadlineLocal = null;
    this.statusValue = 'disconnected';
    this.errorValue = {
      code: 'server_offline',
      message: 'Could not reconnect to the room server.',
    };
    this.notify();
  }
}
