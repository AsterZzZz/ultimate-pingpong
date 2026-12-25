import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { AudioManager } from '../audio/AudioManager';
import { otherSide } from '../game/rules';
import { IMPACT, SIMULATION } from '../game/tuning';
import type { MatchPhase, PointResult, Side } from '../game/types';
import type { OnlineMatchSession } from '../net/onlineMatchSession';
import type { EventEnvelope, SnapshotMessage } from '../net/protocol';
import type { RoomClient } from '../net/roomClient';
import {
  planRacketBreakFeedback,
  planRacketHpFeedback,
} from './hpFeedback';
import { createOnboardingState, type OnboardingState } from './onboarding';
import {
  mapEventForAudio,
  mapHitForPresentation,
  mapSideToLocal,
} from './onlinePresentation';
import { useUiStore } from './store';
import type { ImpactDirector } from './timeController';

interface OnlineRuntime {
  matchSerial: number;
  lastPhase: MatchPhase | null;
  lastPlayerScore: number;
  lastRivalScore: number;
  lastRallyCount: number;
  lastServer: Side;
  lastPointsToWin: number;
  lastWinner: Side | null;
  lastPlayerHp: number;
  lastRivalHp: number;
  lastPaused: boolean;
  lastLongestRally: number;
  lastPerfectCounters: number;
  lastSmashes: number;
  perfectCounters: number;
  smashes: number;
  longestRally: number;
  prevHp: Record<Side, number>;
  onboarding: OnboardingState;
  lastPoint: PointResult | null;
}

function createRuntime(): OnlineRuntime {
  return {
    matchSerial: -1,
    lastPhase: null,
    lastPlayerScore: -1,
    lastRivalScore: -1,
    lastRallyCount: -1,
    lastServer: 'player',
    lastPointsToWin: -1,
    lastWinner: null,
    lastPlayerHp: -1,
    lastRivalHp: -1,
    lastPaused: false,
    lastLongestRally: -1,
    lastPerfectCounters: -1,
    lastSmashes: -1,
    perfectCounters: 0,
    smashes: 0,
    longestRally: 0,
    prevHp: { player: 100, rival: 100 },
    onboarding: createOnboardingState(),
    lastPoint: null,
  };
}

function processStreamEvent(
  event: EventEnvelope['event'],
  ownSide: Side,
  runtime: OnlineRuntime,
  audio: AudioManager,
  director: ImpactDirector,
): void {
  if (event.type === 'forfeit') {
    return;
  }
  if (event.type === 'hit') {
    const mapped = mapHitForPresentation(event.hit, ownSide);
    audio.handleGameEvent({ type: 'hit', hit: mapped });
    if (mapped.side === 'player') {
      if (mapped.tier === 'PERFECT_COUNTER') {
        runtime.perfectCounters += 1;
      } else if (mapped.tier === 'SMASH') {
        runtime.smashes += 1;
      }
    }
    if (director.trigger(mapped)) {
      const store = useUiStore.getState();
      store.startImpact(mapped.tier);
      const callout = IMPACT.tiers[mapped.tier].callout;
      if (callout) {
        store.showImpactCallout(callout, mapped.tier, mapped.side);
      }
    }
    return;
  }

  if (event.type === 'racketHp') {
    const previous = runtime.prevHp[event.side];
    runtime.prevHp[event.side] = event.hp;
    const plan = planRacketHpFeedback(event, previous, ownSide, 'opponent');
    const store = useUiStore.getState();
    store.recordRacketHpEvent(event);
    if (plan.cue) {
      store.showHpCue(plan.cue.text, plan.cue.tone, plan.cue.side);
    }
    if (plan.announcement) {
      store.announceHp(plan.announcement.text, plan.announcement.urgent);
    }
    audio.handleGameEvent(event);
    return;
  }

  if (event.type === 'racketBreak') {
    const plan = planRacketBreakFeedback(event, ownSide, 'opponent');
    const store = useUiStore.getState();
    store.recordRacketHpEvent(event);
    store.showImpactCallout(
      plan.callout.text,
      'RIVAL_SMASH',
      plan.callout.side,
      plan.callout.tone,
    );
    store.announceHp(plan.announcement.text, plan.announcement.urgent);
    audio.handleGameEvent(event);
    return;
  }

  audio.handleGameEvent(mapEventForAudio(event, ownSide));
}

function processSnapshots(
  client: RoomClient,
  session: OnlineMatchSession,
  runtime: OnlineRuntime,
  ownSide: Side,
): void {
  const pending = client.pendingSnapshots;
  if (pending.length === 0) {
    return;
  }
  let latest: SnapshotMessage | null = null;
  for (let index = 0; index < pending.length; index += 1) {
    const entry = pending[index];
    session.applySnapshot(entry.snapshot, entry.receivedAt);
    latest = entry.snapshot;
  }
  pending.length = 0;
  if (!latest) {
    return;
  }

  const oppSide = otherSide(ownSide);
  const ownScore = latest.score[ownSide];
  const oppScore = latest.score[oppSide];
  const winnerLocal: Side | null = latest.winner
    ? mapSideToLocal(latest.winner, ownSide)
    : null;
  const serverLocal = mapSideToLocal(latest.server, ownSide);
  if (latest.rallyCount > runtime.longestRally) {
    runtime.longestRally = latest.rallyCount;
  }

  const paused = latest.phase === 'matchEnd' ? false : latest.paused;
  const pausedChanged = runtime.lastPaused !== paused;
  if (pausedChanged) {
    runtime.lastPaused = paused;
    useUiStore.setState({ paused, pauseRequested: false });
  }

  const hudChanged =
    runtime.lastPhase !== latest.phase ||
    runtime.lastPlayerScore !== ownScore ||
    runtime.lastRivalScore !== oppScore ||
    runtime.lastRallyCount !== latest.rallyCount ||
    runtime.lastServer !== serverLocal ||
    runtime.lastPointsToWin !== latest.pointsToWin ||
    runtime.lastWinner !== winnerLocal ||
    runtime.lastPlayerHp !== latest.racketHp.player ||
    runtime.lastRivalHp !== latest.racketHp.rival ||
    runtime.lastLongestRally !== runtime.longestRally ||
    runtime.lastPerfectCounters !== runtime.perfectCounters ||
    runtime.lastSmashes !== runtime.smashes;

  if (hudChanged) {
    runtime.lastPhase = latest.phase;
    runtime.lastPlayerScore = ownScore;
    runtime.lastRivalScore = oppScore;
    runtime.lastRallyCount = latest.rallyCount;
    runtime.lastServer = serverLocal;
    runtime.lastPointsToWin = latest.pointsToWin;
    runtime.lastWinner = winnerLocal;
    runtime.lastPlayerHp = latest.racketHp.player;
    runtime.lastRivalHp = latest.racketHp.rival;
    runtime.lastLongestRally = runtime.longestRally;
    runtime.lastPerfectCounters = runtime.perfectCounters;
    runtime.lastSmashes = runtime.smashes;

    useUiStore.getState().syncMatchSnapshot({
      phase: latest.phase,
      playerScore: ownScore,
      rivalScore: oppScore,
      rallyCount: latest.rallyCount,
      server: serverLocal,
      aiIntensity: 0,
      pointsToWin: latest.pointsToWin,
      longestRally: runtime.longestRally,
      winner: winnerLocal,
      lastPoint: runtime.lastPoint,
      perfectCounters: runtime.perfectCounters,
      smashes: runtime.smashes,
      onboarding: runtime.onboarding,
      // Physical (server-side) HP for the B-17 vials; the HUD remaps to local
      // perspective for the SR summary.
      playerHp: latest.racketHp.player,
      rivalHp: latest.racketHp.rival,
    });
  }
}

/**
 * Online match presentation driver (`TASK-029`).
 *
 * Drains RoomClient's ordered events + 30 Hz snapshots, feeds them through the
 * local-perspective presentation mapping, configures/resets the
 * `OnlineMatchSession` on every `matchStart`, updates its interpolation +
 * prediction once per frame, flushes throttled aim updates, and syncs the
 * Zustand HUD only when a HUD-relevant snapshot field changes (event-driven,
 * never per-frame React state).
 */
export function OnlineMatchController({
  client,
  session,
  director,
  audio,
}: {
  client: RoomClient;
  session: OnlineMatchSession;
  director: ImpactDirector;
  audio: AudioManager;
}) {
  const clientRef = useRef(client);
  const sessionRef = useRef(session);
  const directorRef = useRef(director);
  const audioRef = useRef(audio);
  const runtimeRef = useRef<OnlineRuntime | null>(null);

  useFrame((_, delta) => {
    const roomClient = clientRef.current;
    const activeSession = sessionRef.current;
    const activeDirector = directorRef.current;
    const activeAudio = audioRef.current;
    const joined = roomClient.joined;
    const matchStart = roomClient.matchStart;
    if (!joined || !matchStart) {
      return;
    }
    if (!runtimeRef.current) {
      runtimeRef.current = createRuntime();
    }
    const runtime = runtimeRef.current;
    const ownSide = joined.side;

    if (runtime.matchSerial !== roomClient.matchSerial) {
      runtime.matchSerial = roomClient.matchSerial;
      activeSession.configure({ side: ownSide, seed: matchStart.seed });
      activeSession.setRtt(roomClient.pingMs ?? 0);
      runtime.lastPhase = null;
      runtime.lastPlayerScore = -1;
      runtime.lastRivalScore = -1;
      runtime.lastRallyCount = -1;
      runtime.lastPointsToWin = -1;
      runtime.lastWinner = null;
      runtime.lastPlayerHp = -1;
      runtime.lastRivalHp = -1;
      runtime.lastPaused = false;
      runtime.lastLongestRally = -1;
      runtime.lastPerfectCounters = -1;
      runtime.lastSmashes = -1;
      runtime.perfectCounters = 0;
      runtime.smashes = 0;
      runtime.longestRally = 0;
      runtime.prevHp.player = 100;
      runtime.prevHp.rival = 100;
      runtime.onboarding = createOnboardingState();
      runtime.lastPoint = null;
      activeDirector.reset();
      useUiStore.getState().enterOnlineMatch();
    }

    const store = useUiStore.getState();
    if (store.screen !== 'match' || store.matchMode !== 'online') {
      return;
    }

    activeSession.setRtt(roomClient.pingMs ?? 0);

    if (!store.paused && !store.contextLost) {
      const rawDeltaMs = delta * 1000;
      const frameDeltaMs = Number.isFinite(rawDeltaMs)
        ? Math.min(Math.max(rawDeltaMs, 0), SIMULATION.maxFrameDeltaMs)
        : 0;
      const impactUpdate = activeDirector.update(frameDeltaMs);
      if (impactUpdate.finished) {
        useUiStore.getState().endImpact();
      }
    }

    const pendingEvents = roomClient.pendingEvents;
    if (pendingEvents.length > 0) {
      for (let index = 0; index < pendingEvents.length; index += 1) {
        processStreamEvent(
          pendingEvents[index].envelope.event,
          ownSide,
          runtime,
          activeAudio,
          activeDirector,
        );
      }
      pendingEvents.length = 0;
    }

    processSnapshots(roomClient, activeSession, runtime, ownSide);

    const current = useUiStore.getState();
    const onlineActive =
      roomClient.status === 'connected' && roomClient.room?.phase === 'playing';
    if (!current.paused && !current.contextLost && !current.debugFly && onlineActive) {
      const nowMs = Date.now();
      activeSession.update(delta, nowMs);
      activeSession.flushAim(nowMs);
    }
  });

  return null;
}
