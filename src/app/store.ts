import { create } from 'zustand';
import { AI, RULES } from '../game/tuning';
import type { ImpactTier, MatchPhase, PointResult } from '../game/types';

export type AppScreen = 'menu' | 'match';
export type Side = 'player' | 'rival';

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
}

export interface UiState extends MatchUiSnapshot {
  screen: AppScreen;
  matchId: number;
  paused: boolean;
  pointsToWin: number;
  showControls: boolean;
  impactActive: boolean;
  impactTier: ImpactTier | null;
  pauseRequested: boolean;
  callout: ImpactCalloutState | null;
  calloutSeq: number;
  startMatch: () => void;
  returnToMenu: () => void;
  toggleControls: () => void;
  closeControls: () => void;
  togglePause: () => void;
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
    aiIntensity: AI.baseSkill,
    pointsToWin: RULES.pointsToWin,
    longestRally: 0,
    winner: null as Side | null,
    lastPoint: null as PointResult | null,
    showControls: false,
    impactActive: false,
    impactTier: null as ImpactTier | null,
    pauseRequested: false,
    callout: null as ImpactCalloutState | null,
    calloutSeq: 0,
  };
}

export const useUiStore = create<UiState>((set) => ({
  ...createInitialUiState(),
  startMatch: () =>
    set((state) => ({
      ...createInitialUiState(),
      screen: 'match',
      matchId: state.matchId + 1,
    })),
  returnToMenu: () =>
    set((state) => ({
      ...createInitialUiState(),
      screen: 'menu',
      matchId: state.matchId,
    })),
  toggleControls: () => set((state) => ({ showControls: !state.showControls })),
  closeControls: () => set({ showControls: false }),
  togglePause: () =>
    set((state) => {
      if (state.impactActive) {
        // Pause is deferred until the impact sequence finishes.
        return { pauseRequested: !state.pauseRequested };
      }
      return { paused: !state.paused, pauseRequested: false };
    }),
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
