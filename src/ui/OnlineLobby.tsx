import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  buildJoinLink,
  readRoomCodeFromSearch,
  type RoomClient,
} from '../net/roomClient';
import { describeRoomError } from '../net/onlineUi';
import { normalizeRoomCode } from '../net/protocol';
import { useFocusTrap } from './useFocusTrap';

function useRoomClientState(client: RoomClient) {
  return useSyncExternalStore(
    client.subscribe,
    client.getPublicState,
    client.getPublicState,
  );
}

/**
 * [B-18] Online 1v1 lobby (`TASK-029`).
 *
 * Main-menu Play Online entry: create a room (6-char code + copyable
 * `?room=CODE` join link) or join by code; shows both players' ready state,
 * ping/RTT, host/guest roles, and clear error states (not found / full /
 * offline / version mismatch). Both ready → the server starts the match and
 * `OnlineMatchController` takes over.
 */
export function OnlineLobby({
  client,
  onBack,
}: {
  client: RoomClient;
  onBack: () => void;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  useFocusTrap(sectionRef, true);
  const state = useRoomClientState(client);
  const [code, setCode] = useState(() => readRoomCodeFromSearch() ?? '');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const copied = copiedCode !== null && copiedCode === state.room?.code;

  const joined = state.joined;
  const room = state.room;
  const ownPlayer = joined && room
    ? room.players.find((player) => player.id === joined.playerId) ?? null
    : null;
  const opponent = joined && room
    ? room.players.find((player) => player.id !== joined.playerId) ?? null
    : null;

  const handleBack = useCallback(() => {
    client.leaveRoom();
    onBack();
  }, [client, onBack]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleBack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBack]);

  const errorCode = state.error?.code ?? null;
  const errorText = localError ?? (errorCode ? describeRoomError(errorCode) : null);

  const handleCreate = async () => {
    setLocalError(null);
    setBusy('create');
    try {
      await client.createRoom();
    } catch {
      // RoomClient already populated `state.error`; local copy covers offline.
      setLocalError(describeRoomError('server_offline'));
    } finally {
      setBusy(null);
    }
  };

  const handleJoin = async () => {
    setLocalError(null);
    const normalized = normalizeRoomCode(code);
    if (!normalized) {
      setLocalError(describeRoomError('invalid_code'));
      return;
    }
    setCode(normalized);
    setBusy('join');
    try {
      await client.joinRoom(normalized);
    } catch {
      setLocalError(describeRoomError('server_offline'));
    } finally {
      setBusy(null);
    }
  };

  const handleCopyLink = async () => {
    if (!room) {
      return;
    }
    const link = buildJoinLink(room.code);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
        setCopiedCode(room.code);
        return;
      }
    } catch {
      // Fall through to the manual-copy hint.
    }
    setCopiedCode(null);
  };

  const inviteLink = room ? buildJoinLink(room.code) : '';
  const connectedLabel =
    state.status === 'connected'
      ? state.pingMs !== null
        ? `Connected · ${state.pingMs} ms`
        : 'Connected'
      : state.status === 'reconnecting'
        ? 'Reconnecting…'
        : 'Connecting…';
  // TASK-031: the live region announces connection status only, never the 2 s
  // ping refresh (TASK-029's aria-live wrapping ping caused repeat chatter).
  const serverSrLabel =
    state.status === 'connected'
      ? `Connected to room server ${state.serverUrl}`
      : state.status === 'reconnecting'
        ? `Reconnecting to room server ${state.serverUrl}`
        : `Connecting to room server ${state.serverUrl}`;

  let lobbyStatus = '';
  if (joined && room) {
    if (room.phase !== 'lobby') {
      lobbyStatus = room.phase === 'playing' ? 'Match starting…' : 'Room ended.';
    } else if (!opponent) {
      lobbyStatus = 'Waiting for an opponent to join with the room code…';
    } else if (ownPlayer?.ready && opponent.ready) {
      lobbyStatus = 'Both players ready — starting match…';
    } else if (ownPlayer?.ready) {
      lobbyStatus = 'Waiting for your opponent to ready up…';
    } else if (opponent.ready) {
      lobbyStatus = 'Your opponent is ready — ready up when you are.';
    } else {
      lobbyStatus = 'Ready up when you are set.';
    }
  }

  const showLobby = Boolean(joined && room);

  return (
    <main className="screen screen--menu online-screen">
      <section
        ref={sectionRef}
        className="menu-card online-lobby"
        role="dialog"
        aria-modal="true"
        aria-labelledby="online-title"
      >
        <p className="eyebrow">PLAY ONLINE</p>
        <h1 className="online-lobby__title" id="online-title">
          PRIVATE ROOM
        </h1>

        {!showLobby ? (
          <>
            <p className="online-lobby__intro">
              Duel a friend over your local room server — 6-character private room code, both
              rackets 100 HP, first to 7.
            </p>

            {room?.code === undefined && state.roomClosed && (
              <p className="online-error" role="alert">
                Room {state.roomClosed.code} closed ({state.roomClosed.reason.replaceAll('_', ' ')}).
              </p>
            )}
            {errorText && (
              <p className="online-error" role="alert">
                {errorText}
              </p>
            )}

            <div className="online-lobby__grid">
              <div className="online-lobby__panel">
                <h2 className="online-lobby__panel-title">Create a room</h2>
                <p className="online-lobby__hint">
                  Get a room code and share the join link with your opponent.
                </p>
                <button
                  className="btn btn--primary"
                  type="button"
                  onClick={() => void handleCreate()}
                  disabled={busy !== null}
                  autoFocus
                >
                  {busy === 'create' ? 'Creating room…' : 'Create Room'}
                </button>
              </div>

              <div className="online-lobby__panel">
                <h2 className="online-lobby__panel-title">Join a room</h2>
                <form
                  className="online-lobby__join"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handleJoin();
                  }}
                >
                  <label className="online-lobby__label" htmlFor="online-room-code">
                    Room code
                  </label>
                  <input
                    id="online-room-code"
                    className="online-lobby__input"
                    type="text"
                    inputMode="text"
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={6}
                    placeholder="K7M2QX"
                    aria-label="Room code"
                    value={code}
                    onChange={(event) => {
                      setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6));
                      setLocalError(null);
                    }}
                    disabled={busy !== null}
                  />
                  <button
                    className="btn"
                    type="submit"
                    disabled={busy !== null || code.trim().length === 0}
                  >
                    {busy === 'join' ? 'Joining…' : 'Join Room'}
                  </button>
                </form>
                <p className="online-lobby__hint">
                  Opening a <code>?room=CODE</code> link prefills the code.
                </p>
              </div>
            </div>

            <p className="online-lobby__server" aria-live="polite">
              Server: <code>{state.serverUrl}</code>
              {busy !== null ? ' · connecting…' : ''}
            </p>
          </>
        ) : (
          <>
            <div className="online-lobby__code-row">
              <div>
                <span className="online-lobby__code-label">ROOM CODE</span>
                <strong className="online-lobby__code" data-testid="room-code">
                  {room?.code}
                </strong>
              </div>
              <button
                className="btn"
                type="button"
                onClick={() => void handleCopyLink()}
                disabled={!room}
              >
                {copied ? 'Link Copied!' : 'Copy Join Link'}
              </button>
            </div>
            <p className="online-lobby__invite" aria-label="Join link">
              <code>{inviteLink}</code>
              {copied && (
                <span className="online-lobby__copied" role="status">
                  Join link copied to clipboard.
                </span>
              )}
            </p>

            {errorText && (
              <p className="online-error" role="alert">
                {errorText}
              </p>
            )}
            {state.roomClosed && (
              <p className="online-error" role="alert">
                Room closed ({state.roomClosed.reason.replaceAll('_', ' ')}).
              </p>
            )}

            <div className="online-lobby__players">
              <div className="online-player online-player--you">
                <span className="online-player__badge">YOU</span>
                <span className="online-player__meta">
                  {ownPlayer?.host ? 'Host' : 'Guest'} · {joined?.side === 'player' ? 'Cyan side' : 'Orange side'}
                </span>
                <span
                  className={`online-player__state ${
                    ownPlayer?.ready ? 'online-player__state--ready' : ''
                  }`}
                >
                  {ownPlayer?.ready ? 'READY' : 'NOT READY'}
                </span>
              </div>
              <div className="online-player online-player--opponent">
                <span className="online-player__badge">OPPONENT</span>
                {opponent ? (
                  <>
                    <span className="online-player__meta">
                      {opponent.host ? 'Host' : 'Guest'} · {opponent.side === 'player' ? 'Cyan side' : 'Orange side'}
                      {!opponent.connected ? ' · reconnecting…' : ''}
                    </span>
                    <span
                      className={`online-player__state ${
                        opponent.ready ? 'online-player__state--ready' : ''
                      }`}
                    >
                      {opponent.ready ? 'READY' : 'NOT READY'}
                    </span>
                  </>
                ) : (
                  <span className="online-player__meta online-player__meta--waiting">
                    Waiting for a player to join…
                  </span>
                )}
              </div>
            </div>

            <p className="online-lobby__status" role="status" aria-live="polite">
              {lobbyStatus}
            </p>

            <p className="online-lobby__server" aria-live="polite">
              <span className="sr-only">{serverSrLabel}</span>
              <span
                className={`online-status-dot ${
                  state.status === 'connected' ? 'online-status-dot--on' : ''
                }`}
                aria-hidden="true"
              />
              <span aria-hidden="true">
                {connectedLabel} · Server: <code>{state.serverUrl}</code>
              </span>
            </p>

            {room?.phase === 'lobby' && (
              <div className="online-lobby__actions">
                <button
                  className="btn btn--primary"
                  type="button"
                  onClick={() => client.setReady(!(ownPlayer?.ready ?? false))}
                  disabled={!opponent || !opponent.connected}
                  autoFocus
                >
                  {ownPlayer?.ready ? 'Cancel Ready' : 'Ready'}
                </button>
              </div>
            )}
          </>
        )}

        <div className="match-modal__actions online-lobby__back">
          <button className="btn btn--ghost" type="button" onClick={handleBack}>
            Back to Menu
          </button>
        </div>
      </section>
    </main>
  );
}
