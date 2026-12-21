import { create } from 'zustand';
import { AI, AUDIO, RULES } from '../game/tuning';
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
  type PersistedSettings,
  type QualitySetting,
  type ReticleStyle,
} from '../persistence/storage';
import type { ImpactTier, MatchPhase, PointResult } from '../game/types';
import { createOnboardingState, type OnboardingState } from './onboarding';

export type AppScreen = 'menu' | 'match';
export type Side = 'player' | 'rival';
export type { QualitySetting, ReticleStyle };

export interface ImpactCalloutState {
  id: number;
  text: string;
  tier: ImpactTier;
  side: Side;
}

export interface MatchUiSnapshot {
  phase: MatchPhase;
  playerScore: number;
  rivalScore: number;
  rallyCount: number;
  server: Side;
  aiIntensity: number;
  longestRally: number;
  winner: Side | null;
  lastPoint: PointResult | null;
  perfectCounters: number;
  smashes: number;
  onboarding: OnboardingState;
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
  matchId: number;
  paused: boolean;
  pointsToWin: number;
  showControls: boolean;
  masterVolume: number;
  sfxVolume: number;
  reducedMotion: boolean;
  timingFlash: boolean;
  quality: QualitySetting;
  reticleStyle: ReticleStyle;
  reticleSize: number;
  coachHints: boolean;
  fogDistance: number;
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
  startMatch: () => void;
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
  recordMatchResult: (result: MatchResultSummary) => void;
  togglePause: () => void;
  setContextLost: (lost: boolean) => void;
  setDebugFly: (enabled: boolean) => void;
  toggleDebugFly: () => void;
  startImpact: (tier: ImpactTier) => void;
  endImpact: () => void;
  showImpactCallout: (text: string, tier: ImpactTier, side: Side) => void;
  clearImpactCallout: (id: number) => void;
  syncMatchSnapshot: (snapshot: MatchUiSnapshot) => void;
}

export function createInitialUiState() {
  return {
    screen: 'menu' as AppScreen,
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
  recordMatchResult: (result) => {
    const state = get();
    const won = result.winner === 'player';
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
      winner: result.winner,
      playerScore: result.playerScore,
      rivalScore: result.rivalScore,
      longestRally: result.longestRally,
      aiIntensity: result.finalAiIntensity,
      perfectCounters: result.perfectCounters,
      smashes: result.smashes,
    });
    saveRecords({
      version: STORAGE_VERSION,
      winStreak,
      bestStreak,
      matchesPlayed,
      wins,
    });
  },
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
  showImpactCallout: (text, tier, side) =>
    set((state) => ({
      calloutSeq: state.calloutSeq + 1,
      callout: { id: state.calloutSeq + 1, text, tier, side },
    })),
  clearImpactCallout: (id) =>
    set((state) =>
      state.callout && state.callout.id === id ? { callout: null } : {},
    ),
  syncMatchSnapshot: (snapshot) => set(snapshot),
}));
