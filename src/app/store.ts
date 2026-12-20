import { create } from 'zustand';

export type AppScreen = 'menu' | 'match';
export type Side = 'player' | 'rival';

export interface UiState {
  screen: AppScreen;
  playerScore: number;
  rivalScore: number;
  rallyCount: number;
  server: Side;
  aiIntensity: number;
  pointsToWin: number;
  showControls: boolean;
  startMatch: () => void;
  returnToMenu: () => void;
  toggleControls: () => void;
  closeControls: () => void;
}

export function createInitialUiState() {
  return {
    screen: 'menu' as AppScreen,
    playerScore: 0,
    rivalScore: 0,
    rallyCount: 0,
    server: 'player' as Side,
    aiIntensity: 0.45,
    pointsToWin: 7,
    showControls: false,
  };
}

export const useUiStore = create<UiState>((set) => ({
  ...createInitialUiState(),
  startMatch: () => set({ ...createInitialUiState(), screen: 'match' }),
  returnToMenu: () => set({ ...createInitialUiState(), screen: 'menu' }),
  toggleControls: () => set((state) => ({ showControls: !state.showControls })),
  closeControls: () => set({ showControls: false }),
}));
