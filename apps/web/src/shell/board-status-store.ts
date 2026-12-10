import { create } from 'zustand';

type BoardStatusReport = {
  isSaving: boolean;
  /** True from a failed save until a later one succeeds. */
  hasFailed: boolean;
  retry: (() => void) | null;
  isReadOnly: boolean;
  isGone: boolean;
};

type BoardStatusState = BoardStatusReport & {
  report: (next: BoardStatusReport) => void;
  clear: () => void;
};

const IDLE_STATUS: BoardStatusReport = {
  isSaving: false,
  hasFailed: false,
  retry: null,
  isReadOnly: false,
  isGone: false,
};

export const useBoardStatus = create<BoardStatusState>((set) => ({
  ...IDLE_STATUS,
  report: (next) => set(next),
  clear: () => set(IDLE_STATUS),
}));
