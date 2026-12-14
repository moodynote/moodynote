import { boardDocOf } from '@moodynote/board-doc';
import type { WorkspaceId } from '@moodynote/shared-types';
import { Button } from '@moodynote/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type * as Y from 'yjs';
import { apiRequest, apiRequestBytes } from '../../lib/api-client';
import type { BoardFace } from '../board/board-icon';
import { placeArrows } from '../board/canvas/arrows';
import { ElementView, renditionFor } from '../board/canvas/element-view';
import { readElements, type CanvasElement } from '../board/canvas/elements';
import { placeChildren } from '../board/canvas/frames';
import { boardListSchema } from '../board/use-boards';
import { ExportSpinner, useCanExport, useExportRun } from './export-menu';
import { boardPaths, fileName } from './paths';
import { makePdf } from './pdf';
import { exportRegion } from './region';
import { saveFile } from './save';
import { drawBoard, pdfPageOf, pngOf, type PictureCache } from './snapshot';
import { makeZip } from './zip';

type Drawing = {
  key: string;
  doc: Y.Doc;
  elements: CanvasElement[];
  onReady: (world: HTMLElement) => void;
};

const doNothing = () => undefined;
const returnNull = () => null;
const lifeSize = () => 1;

const HiddenBoard = ({
  drawing,
  boardTitles,
  boardFaces,
}: {
  drawing: Drawing;
  boardTitles: Map<string, string>;
  boardFaces: Map<string, BoardFace>;
}) => {
  const world = useRef<HTMLDivElement>(null);
  const { onReady } = drawing;

  useEffect(() => {
    let animationFrame = requestAnimationFrame(() => {
      animationFrame = requestAnimationFrame(() => {
        if (world.current !== null) onReady(world.current);
      });
    });
    return () => cancelAnimationFrame(animationFrame);
  }, [onReady]);

  return createPortal(
    <div aria-hidden className="pointer-events-none invisible fixed left-0 top-0">
      <div className="absolute left-0 top-0 origin-top-left" ref={world}>
        {drawing.elements.map((element) => (
          <ElementView
            boardTakesPress={false}
            chosenBy={null}
            converting={false}
            doc={drawing.doc}
            editing={false}
            element={element}
            grouped={false}
            heldByOther={false}
            heldBy={null}
            frameContentSize={null}
            boardFaces={boardFaces}
            key={element.id}
            onAlign={returnNull}
            toBoardPoint={returnNull}
            onConverted={doNothing}
            onDrop={doNothing}
            onEdit={doNothing}
            onFit={doNothing}
            onHold={doNothing}
            onMoveBy={doNothing}
            onOpenBoard={doNothing}
            onOpenFile={doNothing}
            onOpenLink={doNothing}
            onOpenVideo={doNothing}
            onRelease={doNothing}
            onResize={doNothing}
            onRotate={doNothing}
            onSelect={doNothing}
            readOnly
            rendition={renditionFor(element, 1)}
            revision={0}
            scaleNow={lifeSize}
            selected={false}
            snapToGrid={false}
            boardTitles={boardTitles}
            uploading={false}
          />
        ))}
      </div>
    </div>,
    document.body,
  );
};

export const WorkspaceExport = ({
  workspaceId,
  name,
}: {
  workspaceId: WorkspaceId;
  name: string;
}) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const supported = useCanExport();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [faces, setFaces] = useState<{
    titles: Map<string, string>;
    icons: Map<string, BoardFace>;
  } | null>(null);

  const exportWorkspace = async () => {
    const boards = await queryClient.fetchQuery({
      queryKey: ['boards', workspaceId],
      queryFn: ({ signal }) =>
        apiRequest(`/boards?workspaceId=${workspaceId}`, { schema: boardListSchema, signal }),
      staleTime: 0,
    });
    setFaces({
      titles: new Map(boards.map((board) => [board.id, board.title])),
      icons: new Map(
        boards.map((board) => [
          board.id,
          { icon: board.icon, color: board.iconColor, pictureVersion: board.thumbnailVersion },
        ]),
      ),
    });

    const paths = boardPaths(boards, t('board.card'));
    const files: { name: string; data: Uint8Array }[] = [];
    const cache: PictureCache = new Map();
    for (const [index, { id, path }] of paths.entries()) {
      setProgress({ done: index + 1, total: paths.length });
      const doc = boardDocOf(await apiRequestBytes(`/boards/${id}/doc`));
      try {
        const elements = placeArrows(placeChildren(readElements(doc)));
        const world = await new Promise<HTMLElement>((resolve) =>
          setDrawing({ key: id, doc, elements, onReady: resolve }),
        );
        const picture = await drawBoard({
          world,
          scale: 1,
          region: exportRegion(elements),
          cache,
        });
        files.push({ name: `${path}.png`, data: await readBytes(await pngOf(picture)) });
        files.push({
          name: `${path}.pdf`,
          data: await readBytes(makePdf([await pdfPageOf(picture)])),
        });
      } finally {
        setDrawing(null);
        doc.destroy();
      }
    }
    saveFile(makeZip(files), `${fileName(name, t('export.workspace'))}.zip`);
  };

  const { working, start } = useExportRun<null>(() =>
    exportWorkspace().finally(() => setProgress(null)),
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          aria-busy={working}
          className="gap-2 max-sm:h-10 max-sm:px-4"
          disabled={supported === false || working}
          onClick={() => start(null)}
          size="sm"
        >
          {working && <ExportSpinner />}
          {t('export.workspace')}
        </Button>
        <p className="text-sm tabular-nums text-foreground-muted">
          {supported === false
            ? t('export.unsupported')
            : progress !== null
              ? t('export.progress', progress)
              : null}
        </p>
      </div>
      {drawing !== null && faces !== null && (
        <HiddenBoard
          drawing={drawing}
          boardFaces={faces.icons}
          key={drawing.key}
          boardTitles={faces.titles}
        />
      )}
    </>
  );
};

const readBytes = async (blob: Blob): Promise<Uint8Array> =>
  new Uint8Array(await blob.arrayBuffer());
