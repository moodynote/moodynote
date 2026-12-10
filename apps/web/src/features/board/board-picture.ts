import type { BoardId, WorkspaceId } from '@moodynote/shared-types';
import { useState } from 'react';
import { useShownTheme } from '../../shell/theme';
import { refreshSession } from '../auth/refresh';

type Picture = { src: string | null; onError: () => void };

const usePicture = (baseAddress: string | null): Picture => {
  const [attempt, setAttempt] = useState(0);
  const [failedAddress, setFailedAddress] = useState<string | null>(null);
  const address =
    baseAddress === null ? null : `${baseAddress}${attempt > 0 ? `&retry=${String(attempt)}` : ''}`;

  const onError = () => {
    if (address === null) return;
    if (attempt > 0) {
      setFailedAddress(address);
      return;
    }
    void refreshSession().then((token) => {
      if (token === null) setFailedAddress(address);
      else setAttempt(1);
    });
  };

  return { src: address === failedAddress ? null : address, onError };
};

export const useBoardPicture = (
  board: BoardId | null,
  version: number | null | undefined,
): Picture => {
  const theme = useShownTheme();
  return usePicture(
    board === null || version == null
      ? null
      : `/api/assets/boards/${board}/thumbnail/${theme}?v=${String(version)}`,
  );
};

export const useTrashedBoardPicture = (
  workspaceId: WorkspaceId | undefined,
  board: BoardId,
  version: number | null,
): Picture => {
  const theme = useShownTheme();
  const trashAddress =
    workspaceId === undefined ? null : `/api/assets/workspaces/${workspaceId}/trash`;
  return usePicture(
    trashAddress === null || version === null
      ? null
      : `${trashAddress}/boards/${board}/thumbnail/${theme}?v=${String(version)}`,
  );
};
