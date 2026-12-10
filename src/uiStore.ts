import type { BoardScope } from './leaderboard/ranking';
import { Store } from './lib/store';

export interface UiState {
  panelOpen: boolean;
  boardScope: BoardScope;
  boardManage: boolean;
}

export const uiStore = new Store<UiState>({ panelOpen: false, boardScope: 1, boardManage: false });
