import { create } from 'zustand';
import { clampRacketHp } from '../game/racketHp';
import { AI, AUDIO, RACKET_HP, RULES } from '../game/tuning';
import {
  FOG_DISTANCE_MAX,
  FOG_DISTANCE_MIN,
  RETICLE_SIZE_MAX,
  RETICLE_SIZE_MIN,
  STORAGE_VERSION,
  loadRecords,
  loadSettings,
  saveRecords,
  saveSettings,
  type ArenaPalette,
  type MatchFormat,
  type MatchLength,
  type PersistedSettings,
  type QualitySetting,
  type ReticleStyle,
  type StartingAiLevel,
} from '../persistence/storage';
import type {
  ImpactTier,
  MatchPhase,
  PointResult,
  RacketBreakEvent,
  RacketHpEvent,
} from '../game/types';
import { createOnboardingState, type OnboardingState } from './onboarding';
import type { HpCueTone, ImpactCalloutTone } from './hpFeedback';

export type AppScreen = 'menu' | 'online' | 'match';
export type MatchMode = 'local' | 'online';
export type Side = 'player' | 'rival';
export type {
  ArenaPalette,
  MatchFormat,
  MatchLength,
  QualitySetting,
  ReticleStyle,
  StartingAiLevel,
};

export interface ImpactCalloutState {
  id: number;
  text: string;
  tier: ImpactTier;
  side: Side;
  /** TASK-027: optional style override (e.g. `danger` for RACKET BROKE!). */
  tone: ImpactCalloutTone;
}

/** TASK-027: compact HP cue strip (+HP / −HP / RACKET LOW!). */
export interface HpCueState {
  id: number;
  text: string;
  tone: HpCueTone;
  side: Side;
}

/** TASK-027: SR live-region announcement (polite heal/damage, assertive break). */
export interface HpAnnouncementState {
  id: number;
  text: string;
  urgent: boolean;
}

/**
 * Event-driven HP presentation counters for B-17 (`TASK-026`). Each category
 * has its own monotonic sequence so a frame containing both a heal and a
 * damage event (e.g. PERFECT Smash) never loses either cue.
 */
export interface RacketHpFxState {
  heals: number;
  damages: number;
  breaks: number;
  resets: number;
  lastHeal: number;
  lastDamage: number;
}

export function createRacketHpFxState(): RacketHpFxState {
  return { heals: 0, damages: 0, breaks: 0, resets: 0, lastHeal: 0, lastDamage: 0 };
}

export interface MatchUiSnapshot {
  phase: MatchPhase;
  playerScore: number;
  rivalScore: number;
  rallyCount: number;
  server: Side;
  aiIntensity: number;
  pointsToWin: number;
  longestRally: number;
  winner: Side | null;
  lastPoint: PointResult | null;
  perfectCounters: number;
  smashes: number;
  onboarding: OnboardingState;
  /** TASK-026: live racket HP (0–100) for the B-17 bars + SR summary. */
  playerHp: number;
  rivalHp: number;
}

export interface MatchResultSummary {
  winner: Side;
  playerScore: number;
  rivalScore: number;
  longestRally: number;
  finalAiIntensity: number;
  perfectCounters: number;
  smashes: number;
}

export interface UiState extends MatchUiSnapshot {
  screen: AppScreen;
  /** TASK-029: local single-player session vs authoritative online match. */
  matchMode: MatchMode;
  matchId: number;
  paused: boolean;
  pointsToWin: number;
  showControls: boolean;
  playerHpFx: RacketHpFxState;
  rivalHpFx: RacketHpFxState;
  masterVolume: number;
  sfxVolume: number;
  reducedMotion: boolean;
  timingFlash: boolean;
  quality: QualitySetting;
  reticleStyle: ReticleStyle;
  reticleSize: number;
  coachHints: boolean;
  fogDistance: number;
  /** TASK-014 optional variants (persisted settings + series state). */
  startingAi: StartingAiLevel;
  arenaPalette: ArenaPalette;
  matchLength: MatchLength;
  matchFormat: MatchFormat;
  seriesRoundsPlayer: number;
  seriesRoundsRival: number;
  seriesWinner: Side | null;
  winStreak: number;
  bestStreak: number;
  matchesPlayed: number;
  wins: number;
  newBestStreak: boolean;
  impactActive: boolean;
  impactTier: ImpactTier | null;
  pauseRequested: boolean;
  /** TASK-015: true while the WebGL context is lost (freezes sim + input). */
  contextLost: boolean;
  debugFly: boolean;
  debugFlyResumePaused: boolean;
  debugFlyResumePauseRequested: boolean;
  callout: ImpactCalloutState | null;
  calloutSeq: number;
  hpCue: HpCueState | null;
  hpCueSeq: number;
  hpAnnouncement: HpAnnouncementState | null;
  hpAnnounceSeq: number;
  startMatch: () => void;
  startNextRound: () => void;
  openOnlineLobby: () => void;
  enterOnlineMatch: () => void;
  returnToMenu: () => void;
  toggleControls: () => void;
  closeControls: () => void;
  setMasterVolume: (value: number) => void;
  setSfxVolume: (value: number) => void;
  toggleReducedMotion: () => void;
  toggleTimingFlash: () => void;
  setQuality: (value: QualitySetting) => void;
  setReticleStyle: (value: ReticleStyle) => void;
  setReticleSize: (value: number) => void;
  toggleCoachHints: () => void;
  setFogDistance: (value: number) => void;
  setStartingAi: (value: StartingAiLevel) => void;
  setArenaPalette: (value: ArenaPalette) => void;
  setMatchLength: (value: MatchLength) => void;
  setMatchFormat: (value: MatchFormat) => void;
  recordMatchResult: (result: MatchResultSummary) => void;
  recordRacketHpEvent: (event: RacketHpEvent | RacketBreakEvent) => void;
  togglePause: () => void;
  setContextLost: (lost: boolean) => void;
  setDebugFly: (enabled: boolean) => void;
  toggleDebugFly: () => void;
  startImpact: (tier: ImpactTier) => void;
  endImpact: () => void;
  showImpactCallout: (
    text: string,
    tier: ImpactTier,
    side: Side,
    tone?: ImpactCalloutTone,
  ) => void;
  clearImpactCallout: (id: number) => void;
  showHpCue: (text: string, tone: HpCueTone, side: Side) => void;
  clearHpCue: (id: number) => void;
  announceHp: (text: string, urgent?: boolean) => void;
  syncMatchSnapshot: (snapshot: MatchUiSnapshot) => void;
}

export function createInitialUiState() {
  return {
    screen: 'menu' as AppScreen,
    matchMode: 'local' as MatchMode,
    matchId: 0,
    paused: false,
    phase: 'ready' as MatchPhase,
    playerScore: 0,
    rivalScore: 0,
    rallyCount: 0,
    server: 'player' as Side,
    aiIntensity: AI.adaptive.startDifficulty,
    pointsToWin: RULES.pointsToWin,
    longestRally: 0,
    winner: null as Side | null,
    lastPoint: null as PointResult | null,
    perfectCounters: 0,
    smashes: 0,
    onboarding: createOnboardingState(),
    playerHp: RACKET_HP.maxHp,
    rivalHp: RACKET_HP.maxHp,
    playerHpFx: createRacketHpFxState(),
    rivalHpFx: createRacketHpFxState(),
    showControls: false,
    masterVolume: AUDIO.defaults.masterVolume,
    sfxVolume: AUDIO.defaults.sfxVolume,
    reducedMotion: false,
    timingFlash: true,
    quality: 'auto' as QualitySetting,
    reticleStyle: 'minimal' as ReticleStyle,
    reticleSize: 1,
    coachHints: true,
    fogDistance: 1,
    startingAi: 'balanced' as StartingAiLevel,
    arenaPalette: 'classic' as ArenaPalette,
    matchLength: 'standard' as MatchLength,
    matchFormat: 'single' as MatchFormat,
    seriesRoundsPlayer: 0,
    seriesRoundsRival: 0,
    seriesWinner: null as Side | null,
    winStreak: 0,
    bestStreak: 0,
    matchesPlayed: 0,
    wins: 0,
    newBestStreak: false,
    impactActive: false,
    impactTier: null as ImpactTier | null,
    pauseRequested: false,
    contextLost: false,
    debugFly: false,
    debugFlyResumePaused: false,
    debugFlyResumePauseRequested: false,
    callout: null as ImpactCalloutState | null,
    calloutSeq: 0,
    hpCue: null as HpCueState | null,
    hpCueSeq: 0,
    hpAnnouncement: null as HpAnnouncementState | null,
    hpAnnounceSeq: 0,
  };
}

export function createHydratedUiState() {
  const settings = loadSettings();
  const records = loadRecords();
  return {
    ...createInitialUiState(),
    masterVolume: settings.masterVolume,
    sfxVolume: settings.sfxVolume,
    reducedMotion: settings.reducedMotion,
    timingFlash: settings.timingFlash,
    quality: settings.quality,
    reticleStyle: settings.reticleStyle,
    reticleSize: settings.reticleSize,
    coachHints: settings.coachHints,
    fogDistance: settings.fogDistance,
    startingAi: settings.startingAi,
    arenaPalette: settings.arenaPalette,
    matchLength: settings.matchLength,
    matchFormat: settings.matchFormat,
    aiIntensity: AI.startingLevels[settings.startingAi],
    pointsToWin: RULES.matchLengths[settings.matchLength],
    winStreak: records.winStreak,
    bestStreak: records.bestStreak,
    matchesPlayed: records.matchesPlayed,
    wins: records.wins,
  };
}

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(Math.max(value, 0), 1);
}

function normalizeQuality(value: string): QualitySetting {
  return value === 'low' || value === 'high' ? value : 'auto';
}

function normalizeReticleStyle(value: string): ReticleStyle {
  return value === 'bold' ? 'bold' : 'minimal';
}

function clampReticleSize(value: number): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.min(Math.max(value, RETICLE_SIZE_MIN), RETICLE_SIZE_MAX);
}

function clampFogDistance(value: number): number {
  if (!Number.isFinite(value)) {
    return 1;
  }
  return Math.min(Math.max(value, FOG_DISTANCE_MIN), FOG_DISTANCE_MAX);
}

function normalizeStartingAi(value: string): StartingAiLevel {
  return value === 'rookie' || value === 'veteran' || value === 'legend' ? value : 'balanced';
}

function normalizeArenaPalette(value: string): ArenaPalette {
  return value === 'twilight' || value === 'ember' ? value : 'classic';
}

function normalizeMatchLength(value: string): MatchLength {
  return value === 'rapid' || value === 'marathon' ? value : 'standard';
}

function normalizeMatchFormat(value: string): MatchFormat {
  return value === 'best-of-3' ? 'best-of-3' : 'single';
}

function settingsFrom(state: UiState): PersistedSettings {
  return {
    version: STORAGE_VERSION,
    masterVolume: state.masterVolume,
    sfxVolume: state.sfxVolume,
    reducedMotion: state.reducedMotion,
    timingFlash: state.timingFlash,
    quality: state.quality,
    reticleStyle: state.reticleStyle,
    reticleSize: state.reticleSize,
    coachHints: state.coachHints,
    fogDistance: state.fogDistance,
    startingAi: state.startingAi,
    arenaPalette: state.arenaPalette,
    matchLength: state.matchLength,
    matchFormat: state.matchFormat,
  };
}

function pickSettings(state: UiState) {
  return {
    masterVolume: state.masterVolume,
    sfxVolume: state.sfxVolume,
    reducedMotion: state.reducedMotion,
    timingFlash: state.timingFlash,
    quality: state.quality,
    reticleStyle: state.reticleStyle,
    reticleSize: state.reticleSize,
    coachHints: state.coachHints,
    fogDistance: state.fogDistance,
    startingAi: state.startingAi,
    arenaPalette: state.arenaPalette,
    matchLength: state.matchLength,
    matchFormat: state.matchFormat,
  };
}

function pickRecords(state: UiState) {
  return {
    winStreak: state.winStreak,
    bestStreak: state.bestStreak,
    matchesPlayed: state.matchesPlayed,
    wins: state.wins,
  };
}

export const useUiStore = create<UiState>((set, get) => ({
  ...createHydratedUiState(),
  startMatch: () =>
    set((state) => ({
      ...createInitialUiState(),
      screen: 'match',
      matchId: state.matchId + 1,
      contextLost: state.contextLost,
      ...pickSettings(state),
      ...pickRecords(state),
      pointsToWin: RULES.matchLengths[state.matchLength],
      aiIntensity: AI.startingLevels[state.startingAi],
      seriesRoundsPlayer: 0,
      seriesRoundsRival: 0,
      seriesWinner: null,
    })),
  startNextRound: () =>
    set((state) => ({
      ...createInitialUiState(),
      screen: 'match',
      matchId: state.matchId + 1,
      contextLost: state.contextLost,
      ...pickSettings(state),
      ...pickRecords(state),
      pointsToWin: RULES.matchLengths[state.matchLength],
      aiIntensity: AI.startingLevels[state.startingAi],
      seriesRoundsPlayer: state.seriesRoundsPlayer,
      seriesRoundsRival: state.seriesRoundsRival,
      seriesWinner: null,
    })),
  openOnlineLobby: () =>
    set((state) => ({
      ...createInitialUiState(),
      screen: 'online',
      matchId: state.matchId,
      contextLost: state.contextLost,
      ...pickSettings(state),
      ...pickRecords(state),
      pointsToWin: RULES.matchLengths[state.matchLength],
      aiIntensity: AI.startingLevels[state.startingAi],
    })),
  enterOnlineMatch: () =>
    set((state) => ({
      ...createInitialUiState(),
      screen: 'match',
      matchMode: 'online',
      matchId: state.matchId + 1,
      contextLost: state.contextLost,
      ...pickSettings(state),
      ...pickRecords(state),
      pointsToWin: RULES.pointsToWin,
      aiIntensity: 0,
    })),
  returnToMenu: () =>
    set((state) => ({
      ...createInitialUiState(),
      screen: 'menu',
      matchId: state.matchId,
      contextLost: state.contextLost,
      ...pickSettings(state),
      ...pickRecords(state),
    })),
  toggleControls: () => set((state) => ({ showControls: !state.showControls })),
  closeControls: () => set({ showControls: false }),
  setMasterVolume: (value) => {
    set({ masterVolume: clampVolume(value) });
    saveSettings(settingsFrom(get()));
  },
  setSfxVolume: (value) => {
    set({ sfxVolume: clampVolume(value) });
    saveSettings(settingsFrom(get()));
  },
  toggleReducedMotion: () => {
    set((state) => ({ reducedMotion: !state.reducedMotion }));
    saveSettings(settingsFrom(get()));
  },
  toggleTimingFlash: () => {
    set((state) => ({ timingFlash: !state.timingFlash }));
    saveSettings(settingsFrom(get()));
  },
  setQuality: (value) => {
    set({ quality: normalizeQuality(value) });
    saveSettings(settingsFrom(get()));
  },
  setReticleStyle: (value) => {
    set({ reticleStyle: normalizeReticleStyle(value) });
    saveSettings(settingsFrom(get()));
  },
  setReticleSize: (value) => {
    set({ reticleSize: clampReticleSize(value) });
    saveSettings(settingsFrom(get()));
  },
  toggleCoachHints: () => {
    set((state) => ({ coachHints: !state.coachHints }));
    saveSettings(settingsFrom(get()));
  },
  setFogDistance: (value) => {
    set({ fogDistance: clampFogDistance(value) });
    saveSettings(settingsFrom(get()));
  },
  setStartingAi: (value) => {
    set({ startingAi: normalizeStartingAi(value) });
    saveSettings(settingsFrom(get()));
  },
  setArenaPalette: (value) => {
    set({ arenaPalette: normalizeArenaPalette(value) });
    saveSettings(settingsFrom(get()));
  },
  setMatchLength: (value) => {
    set({ matchLength: normalizeMatchLength(value) });
    saveSettings(settingsFrom(get()));
  },
  setMatchFormat: (value) => {
    set({ matchFormat: normalizeMatchFormat(value) });
    saveSettings(settingsFrom(get()));
  },
  recordMatchResult: (result) => {
    const state = get();
    const isSeries = state.matchFormat === 'best-of-3';
    const playerRounds = state.seriesRoundsPlayer + (result.winner === 'player' ? 1 : 0);
    const rivalRounds = state.seriesRoundsRival + (result.winner === 'rival' ? 1 : 0);
    const seriesDecided =
      !isSeries ||
      playerRounds >= RULES.seriesWinsNeeded ||
      rivalRounds >= RULES.seriesWinsNeeded;
    const seriesWinner: Side | null =
      isSeries && seriesDecided ? (playerRounds > rivalRounds ? 'player' : 'rival') : null;
    const roundDisplay = {
      playerScore: result.playerScore,
      rivalScore: result.rivalScore,
      longestRally: result.longestRally,
      aiIntensity: result.finalAiIntensity,
      perfectCounters: result.perfectCounters,
      smashes: result.smashes,
    };

    if (isSeries && !seriesDecided) {
      // TASK-014 best-of-3: intermediate round — show the round result and
      // update the series score, but leave local records untouched until the
      // series is decided.
      set({
        ...roundDisplay,
        winner: result.winner,
        seriesRoundsPlayer: playerRounds,
        seriesRoundsRival: rivalRounds,
        seriesWinner: null,
        newBestStreak: false,
      });
      return;
    }

    const effectiveWinner = isSeries ? seriesWinner! : result.winner;
    const won = effectiveWinner === 'player';
    const winStreak = won ? state.winStreak + 1 : 0;
    const newBestStreak = won && winStreak > state.bestStreak;
    const bestStreak = Math.max(state.bestStreak, winStreak);
    const matchesPlayed = state.matchesPlayed + 1;
    const wins = state.wins + (won ? 1 : 0);

    set({
      winStreak,
      bestStreak,
      matchesPlayed,
      wins,
      newBestStreak,
      ...roundDisplay,
      winner: effectiveWinner,
      ...(isSeries
        ? {
            seriesRoundsPlayer: playerRounds,
            seriesRoundsRival: rivalRounds,
            seriesWinner,
          }
        : {}),
    });
    saveRecords({
      version: STORAGE_VERSION,
      winStreak,
      bestStreak,
      matchesPlayed,
      wins,
    });
  },
  recordRacketHpEvent: (event) =>
    set((state) => {
      if (event.type === 'racketBreak') {
        const nextFx = {
          ...(event.side === 'player' ? state.playerHpFx : state.rivalHpFx),
          breaks: (event.side === 'player' ? state.playerHpFx.breaks : state.rivalHpFx.breaks) + 1,
        };
        return event.side === 'player'
          ? { playerHpFx: nextFx }
          : { rivalHpFx: nextFx };
      }

      const currentFx = event.side === 'player' ? state.playerHpFx : state.rivalHpFx;
      const hp = clampRacketHp(event.hp);
      let nextFx = currentFx;
      if (event.cause === 'perfect') {
        nextFx = {
          ...currentFx,
          heals: currentFx.heals + 1,
          lastHeal: Math.max(0, event.delta),
        };
      } else if (event.cause === 'break_reset' || event.cause === 'round_reset') {
        if (event.delta > 0) {
          nextFx = { ...currentFx, resets: currentFx.resets + 1 };
        }
      } else if (event.delta < 0) {
        nextFx = {
          ...currentFx,
          damages: currentFx.damages + 1,
          lastDamage: -event.delta,
        };
      }
      return event.side === 'player'
        ? { playerHp: hp, playerHpFx: nextFx }
        : { rivalHp: hp, rivalHpFx: nextFx };
    }),
  togglePause: () =>
    set((state) => {
      if (state.debugFly) {
        // Free-fly debug mode owns the pause state while it is active.
        return {};
      }
      if (state.contextLost) {
        // TASK-015: keep the frozen state deterministic while rendering is lost.
        return {};
      }
      if (state.impactActive) {
        // Pause is deferred until the impact sequence finishes.
        return { pauseRequested: !state.pauseRequested };
      }
      return { paused: !state.paused, pauseRequested: false };
    }),
  setContextLost: (lost) => set({ contextLost: lost }),
  setDebugFly: (enabled) =>
    set((state) => {
      if (enabled === state.debugFly) {
        return {};
      }
      if (enabled) {
        if (state.contextLost) {
          return {};
        }
        // TASK-023: freeze the match while inspecting the map, remembering
        // the exact pause state to restore when flight ends.
        return {
          debugFly: true,
          debugFlyResumePaused: state.paused,
          debugFlyResumePauseRequested: state.pauseRequested,
          paused: state.screen === 'match' ? true : state.paused,
          pauseRequested: false,
        };
      }
      return {
        debugFly: false,
        paused: state.debugFlyResumePaused,
        pauseRequested: state.debugFlyResumePauseRequested,
        debugFlyResumePaused: false,
        debugFlyResumePauseRequested: false,
      };
    }),
  toggleDebugFly: () => get().setDebugFly(!get().debugFly),
  startImpact: (tier) => set({ impactActive: true, impactTier: tier }),
  endImpact: () =>
    set((state) => ({
      impactActive: false,
      impactTier: null,
      paused: state.pauseRequested ? true : state.paused,
      pauseRequested: false,
    })),
  showImpactCallout: (text, tier, side, tone = 'default') =>
    set((state) => ({
      calloutSeq: state.calloutSeq + 1,
      callout: { id: state.calloutSeq + 1, text, tier, side, tone },
    })),
  clearImpactCallout: (id) =>
    set((state) =>
      state.callout && state.callout.id === id ? { callout: null } : {},
    ),
  showHpCue: (text, tone, side) =>
    set((state) => ({
      hpCueSeq: state.hpCueSeq + 1,
      hpCue: { id: state.hpCueSeq + 1, text, tone, side },
    })),
  clearHpCue: (id) =>
    set((state) => (state.hpCue && state.hpCue.id === id ? { hpCue: null } : {})),
  announceHp: (text, urgent = false) =>
    set((state) => ({
      hpAnnounceSeq: state.hpAnnounceSeq + 1,
      hpAnnouncement: { id: state.hpAnnounceSeq + 1, text, urgent },
    })),
  syncMatchSnapshot: (snapshot) => set(snapshot),
}));
