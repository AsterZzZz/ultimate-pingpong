import type { Side } from '../game/types';
import type {
  JoinedMessage,
  OpponentLeftMessage,
  RoomClosedMessage,
  RoomState,
} from './protocol';
import type { RoomClientPublicState, RoomConnectionStatus } from './roomClient';

export type OnlineConnectionIssue =
  | 'none'
  | 'self_reconnecting'
  | 'self_disconnected'
  | 'opponent_waiting';

export interface OnlineOverlayCallbacks {
  onPauseToggle: (desiredPaused?: boolean) => void;
  onRematch: () => void;
  onLeave: () => void;
}

export interface OnlineOverlayInfo {
  ownSide: Side;
  status: RoomConnectionStatus;
  pingMs: number | null;
  room: RoomState | null;
  joined: JoinedMessage | null;
  opponentLeft: OpponentLeftMessage | null;
  roomClosed: RoomClosedMessage | null;
  rematchReady: boolean;
  opponentRematchReady: boolean;
  connectionIssue: OnlineConnectionIssue;
  /** Local-clock ms deadline for the active reconnect countdown, if any. */
  reconnectDeadline: number | null;
  onPauseToggle: (desiredPaused?: boolean) => void;
  onRematch: () => void;
  onLeave: () => void;
}

/**
 * Builds the online overlay view-model from RoomClient public state. Pure and
 * testable; returns null until a seat has been joined.
 */
export function buildOnlineOverlayInfo(
  state: RoomClientPublicState,
  callbacks: OnlineOverlayCallbacks,
): OnlineOverlayInfo | null {
  const joined = state.joined;
  if (!joined) {
    return null;
  }
  const room = state.room;
  const ownPlayer = room?.players.find((player) => player.id === joined.playerId) ?? null;
  const opponent = room?.players.find((player) => player.id !== joined.playerId) ?? null;

  let connectionIssue: OnlineConnectionIssue = 'none';
  let reconnectDeadline: number | null = null;
  if (state.status === 'reconnecting') {
    connectionIssue = 'self_reconnecting';
    reconnectDeadline = state.reconnectDeadline;
  } else if (
    state.status === 'disconnected' ||
    state.status === 'offline' ||
    state.status === 'closed'
  ) {
    connectionIssue = 'self_disconnected';
  } else if (room?.phase === 'playing' && opponent && !opponent.connected) {
    connectionIssue = 'opponent_waiting';
    reconnectDeadline = state.opponentReconnectDeadline;
  }

  return {
    ownSide: joined.side,
    status: state.status,
    pingMs: state.pingMs,
    room,
    joined,
    opponentLeft: state.opponentLeft,
    roomClosed: state.roomClosed,
    rematchReady: ownPlayer?.rematchReady ?? false,
    opponentRematchReady: opponent?.rematchReady ?? false,
    connectionIssue,
    reconnectDeadline,
    onPauseToggle: callbacks.onPauseToggle,
    onRematch: callbacks.onRematch,
    onLeave: callbacks.onLeave,
  };
}

/** Human-readable error copy for room-server error codes. */
export function describeRoomError(code: string): string {
  switch (code) {
    case 'room_not_found':
      return 'Room not found. Check the 6-character code.';
    case 'room_full':
      return 'That room is already full.';
    case 'room_closed':
      return 'That room has closed.';
    case 'match_in_progress':
      return 'That match has already started.';
    case 'invalid_code':
      return 'Enter a valid 6-character room code.';
    case 'version_mismatch':
      return 'Client and room server versions do not match.';
    case 'rate_limited':
      return 'Too many requests — wait a moment and try again.';
    case 'already_in_room':
      return 'You are already in a room.';
    case 'already_connected':
      return 'That player seat is already connected.';
    case 'server_offline':
      return 'Room server offline. Start the Node room server (port 8787) and try again.';
    default:
      return 'Room server error. Please try again.';
  }
}

/** Compact ping/connection summary for the in-match online status chip. */
export function describeOnlineStatus(info: OnlineOverlayInfo): string {
  if (info.connectionIssue === 'self_reconnecting') {
    return 'RECONNECTING';
  }
  if (info.connectionIssue === 'self_disconnected') {
    return 'DISCONNECTED';
  }
  if (info.connectionIssue === 'opponent_waiting') {
    return 'OPPONENT RECONNECTING';
  }
  if (info.room?.paused) {
    return 'PAUSED';
  }
  if (info.pingMs !== null) {
    return `ONLINE · ${Math.round(info.pingMs)} ms`;
  }
  return 'ONLINE';
}
