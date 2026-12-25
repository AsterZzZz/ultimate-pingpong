import { useEffect, useState } from 'react';
import {
  describeOnlineStatus,
  type OnlineOverlayInfo,
} from '../net/onlineUi';

/**
 * [B-18] Online status chip — replaces the `B-10` AI intensity meter during
 * online play with ping/RTT + connection/pause state.
 */
export function OnlineStatusChip({ online }: { online: OnlineOverlayInfo }) {
  const label = describeOnlineStatus(online);
  const tone =
    online.connectionIssue === 'self_reconnecting'
      ? 'online-chip--warning'
      : online.connectionIssue === 'self_disconnected'
        ? 'online-chip--danger'
        : online.connectionIssue === 'opponent_waiting' || online.room?.paused
          ? 'online-chip--warning'
          : '';

  return (
    <div
      className={`online-chip ${tone}`.trim()}
      role="status"
      aria-live="polite"
      aria-label={`Online status: ${label}`}
    >
      <span className="online-chip__dot" aria-hidden="true" />
      <span className="online-chip__text">{label}</span>
    </div>
  );
}

/**
 * [B-18] Reconnect / disconnect countdown overlay. Shown above the match HUD
 * instead of the local pause panel while the local socket is reconnecting or
 * the opponent is inside their reconnect grace window.
 */
export function OnlineConnectionOverlay({
  online,
}: {
  online: OnlineOverlayInfo;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (online.connectionIssue === 'none') {
      return;
    }
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [online.connectionIssue]);

  if (online.connectionIssue === 'none') {
    return null;
  }

  const remainingSeconds =
    online.reconnectDeadline !== null
      ? Math.max(0, Math.ceil((online.reconnectDeadline - now) / 1000))
      : null;

  let title = 'CONNECTION LOST';
  let detail = 'Reconnecting to the room server…';
  let live = false;
  if (online.connectionIssue === 'self_reconnecting') {
    title = 'RECONNECTING';
    detail =
      remainingSeconds !== null
        ? `Connection lost — retrying for ${remainingSeconds}s.`
        : 'Connection lost — reconnecting…';
    live = true;
  } else if (online.connectionIssue === 'self_disconnected') {
    title = 'DISCONNECTED';
    detail = 'Could not reconnect. Leave the match to return to the menu.';
  } else if (online.connectionIssue === 'opponent_waiting') {
    title = 'OPPONENT DISCONNECTED';
    detail =
      remainingSeconds !== null
        ? `Waiting ${remainingSeconds}s for your opponent to reconnect — a forfeit win is awarded if they do not return.`
        : 'Waiting for your opponent to reconnect…';
  }

  return (
    <div className="modal-backdrop online-wait-backdrop">
      <section
        className="match-modal online-wait"
        role="alertdialog"
        aria-modal="true"
        aria-live={live ? 'assertive' : 'polite'}
        aria-labelledby="online-wait-title"
        aria-describedby="online-wait-detail"
      >
        <p className="eyebrow">ONLINE MATCH</p>
        <h2 className="match-modal__title" id="online-wait-title">
          {title}
        </h2>
        <p className="online-wait__detail" id="online-wait-detail">
          {detail}
        </p>
        {online.connectionIssue === 'self_disconnected' && (
          <div className="match-modal__actions">
            <button
              className="btn btn--primary"
              type="button"
              onClick={online.onLeave}
              autoFocus
            >
              Leave Match
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
