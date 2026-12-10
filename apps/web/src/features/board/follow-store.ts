import type { BoardId } from '@moodynote/shared-types';
import { create } from 'zustand';
import { NOT_FOLLOWING, type Asked, type Follow, type Presentation } from './follow';

export type Person = { id: string; name: string; color: string };

type FollowState = {
  follow: Follow;
  presenting: boolean;
  asked: Asked;
  declinedPresenterId: string | null;
  // The canvas navigates to this board and clears it.
  goTo: BoardId | null;
  presentation: Presentation;
  presentationMessageCount: number;
  moved: { userId: string; boardId: BoardId } | null;
  movedMessageCount: number;
  people: readonly Person[];
  followerCount: number;

  set: (patch: Partial<FollowState>) => void;
  hearPresentation: (presentation: Presentation) => void;
  hearMoved: (moved: { userId: string; boardId: BoardId }) => void;
  leave: () => void;
};

export const useFollowStore = create<FollowState>((set) => ({
  follow: NOT_FOLLOWING,
  presenting: false,
  asked: null,
  declinedPresenterId: null,
  goTo: null,
  presentation: null,
  presentationMessageCount: 0,
  moved: null,
  movedMessageCount: 0,
  people: [],
  followerCount: 0,

  set: (patch) => set(patch),
  hearPresentation: (presentation) =>
    set((state) => ({
      presentation,
      presentationMessageCount: state.presentationMessageCount + 1,
    })),
  hearMoved: (moved) => set((state) => ({ moved, movedMessageCount: state.movedMessageCount + 1 })),
  leave: () =>
    set({
      follow: NOT_FOLLOWING,
      presenting: false,
      asked: null,
      declinedPresenterId: null,
      goTo: null,
      people: [],
      followerCount: 0,
    }),
}));
