import { create } from 'zustand';
import { AI, RULES } from '../game/tuning';
import type { MatchPhase, PointResult } from '../game/types';

export type AppScreen = 'menu' | 'match';
export type Side = 'player' | 'rival';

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
  startMatch: () => void;
  returnToMenu: () => void;
  toggleControls: () => void;
  closeControls: () => void;
  togglePause: () => void;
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
  togglePause: () => set((state) => ({ paused: !state.paused })),
  syncMatchSnapshot: (snapshot) => set(snapshot),
}));
