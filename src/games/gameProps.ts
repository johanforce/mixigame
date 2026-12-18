import type { FinishProof, RoundPlayerEntry } from '../shared/types';

export interface GameProgressExtra {
  penaltyMs?: number;
  wordsFound?: number;
  bfsDist?: number;
  maxTile?: number;
  score?: number;
  progressDetail?: string;
  urgent?: boolean;
}

export interface GameMetrics {
  progress: number;
  moves: number;
  hudLabel: string;
  extra?: GameProgressExtra;
}

export interface GameComponentProps {
  seed: number;
  snapshotKey: string;
  disabled?: boolean;
  myPlayerId?: string;
  roomEntries?: RoundPlayerEntry[];
  onMetrics: (metrics: GameMetrics) => void;
  onFinish: (proof: FinishProof) => void;
  onFail?: (reason: string, options?: { isMistakeLimit?: boolean }) => void;
  onToast?: (message: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}
