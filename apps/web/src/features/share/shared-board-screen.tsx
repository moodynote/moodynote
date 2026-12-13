import { boardDocOf } from '@moodynote/board-doc';
import { assetSchema, sharedBoardGateSchema, sharedBoardSchema } from '@moodynote/shared-types';
import { Button, TextField } from '@moodynote/ui';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type * as Y from 'yjs';
import { Notice } from '../../shell/notice';
import { placeArrows } from '../board/canvas/arrows';
import { AssetSourceContext, type AssetSource } from '../board/canvas/asset-url';
import { ElementView, renditionFor } from '../board/canvas/element-view';
import { readElements, type CanvasElement } from '../board/canvas/elements';
import { openFile } from '../board/canvas/files';
import { placeChildren } from '../board/canvas/frames';
import { boundsOf } from '../board/canvas/selection';
import { useTouchGestures } from '../board/canvas/use-touch-gestures';
import { useSteady } from '../board/canvas/use-steady';
import { useViewport } from '../board/canvas/use-viewport';
import { VideoOverlay } from '../board/canvas/video-view';
import { uploadedVideo, videoCard } from '../board/canvas/videos';

type Phase =
  | { kind: 'checking' }
  | { kind: 'password'; wrong: boolean; waiting: boolean }
  | { kind: 'loading' }
  | { kind: 'ready'; title: string; doc: Y.Doc }
  | { kind: 'gone' }
  | { kind: 'failed' };

const doNothing = () => undefined;
const returnNull = () => null;

export const SharedBoardScreen = ({ token }: { token: string }) => {
  const { t } = useTranslation();
  const apiBase = `/api/public/shares/${token}`;
  const [phase, setPhase] = useState<Phase>({ kind: 'checking' });
  const [password, setPassword] = useState('');

  const loadBoard = async () => {
    setPhase({ kind: 'loading' });
    const [boardResponse, docResponse] = await Promise.all([
      fetch(`${apiBase}/board`),
      fetch(`${apiBase}/doc`),
    ]);
    if (boardResponse.status === 404 || docResponse.status === 404) {
      setPhase({ kind: 'gone' });
      return;
    }
    if (!boardResponse.ok || !docResponse.ok) throw new Error('The board could not be read');
    const { title } = sharedBoardSchema.parse(await boardResponse.json());
    setPhase({
      kind: 'ready',
      title,
      doc: boardDocOf(new Uint8Array(await docResponse.arrayBuffer())),
    });
  };

  // Sets the cookie that every later read of the board sends.
  const openLink = async (givenPassword: string | null) => {
    const response = await fetch(`${apiBase}/open`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: givenPassword }),
    });
    if (response.status === 404) return setPhase({ kind: 'gone' });
    if (response.status === 401) return setPhase({ kind: 'password', wrong: true, waiting: false });
    if (response.status === 429) return setPhase({ kind: 'password', wrong: false, waiting: true });
    if (!response.ok) throw new Error('The link could not be opened');
    return loadBoard();
  };

  useEffect(() => {
    void (async () => {
      const gateResponse = await fetch(apiBase);
      if (gateResponse.status === 404) return setPhase({ kind: 'gone' });
      if (!gateResponse.ok) throw new Error('The link could not be read');
      const { needsPassword } = sharedBoardGateSchema.parse(await gateResponse.json());
      if (needsPassword) return setPhase({ kind: 'password', wrong: false, waiting: false });
      return openLink(null);
    })().catch(() => setPhase({ kind: 'failed' }));
  }, [token]);

  if (phase.kind === 'gone') return <Notice title={t('share.unavailable')} />;
  if (phase.kind === 'failed') return <Notice title={t('share.failed')} />;
  if (phase.kind === 'password') {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      void openLink(password).catch(() => setPhase({ kind: 'failed' }));
    };
    return (
      <Notice title={t('share.locked')}>
        <form className="flex flex-col gap-4" noValidate onSubmit={submit}>
          <TextField
            autoComplete="off"
            autoFocus
            error={
              phase.wrong
                ? t('share.wrongPassword')
                : phase.waiting
                  ? t('share.tooMany')
                  : undefined
            }
            label={t('share.password')}
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            value={password}
          />
          <Button type="submit" variant="primary">
            {t('share.open')}
          </Button>
        </form>
      </Notice>
    );
  }
  if (phase.kind !== 'ready') return <Notice title={t('share.opening')} />;
  return <SharedBoard apiBase={apiBase} doc={phase.doc} title={phase.title} />;
};

const SharedBoard = ({ apiBase, doc, title }: { apiBase: string; doc: Y.Doc; title: string }) => {
  const surface = useRef<HTMLDivElement>(null);
  const { viewport, zoomToFit, panBy, pinch } = useViewport(surface);
  const { scaleNow } = useSteady({ scaleNow: () => viewport.scale });
  const elements = useMemo(() => placeArrows(placeChildren(readElements(doc))), [doc]);
  const [watchedVideoId, setWatchedVideoId] = useState<string | null>(null);
  const dragPointer = useRef<{ id: number; x: number; y: number } | null>(null);

  const assetSource = useMemo<AssetSource>(() => {
    const base = `${apiBase}/assets`;
    return {
      base,
      fetchAsset: async (id, signal) => {
        const response = await fetch(`${base}/${id}/info`, { signal });
        if (!response.ok) throw new Error('The video could not be read');
        return assetSchema.parse(await response.json());
      },
    };
  }, [apiBase]);

  useEffect(() => {
    zoomToFit(boundsOf(elements));
  }, [elements, zoomToFit]);

  useTouchGestures(surface, {
    toolInHand: () => false,
    isSelected: () => false,
    select: doNothing,
    clearSelection: doNothing,
    startMarquee: doNothing,
    cancelOneFinger: doNothing,
    panBy,
    pinch,
  });

  const watchedElement = elements.find((element) => element.id === watchedVideoId);
  const card = watchedElement === undefined ? null : videoCard(watchedElement);
  const uploaded = watchedElement === undefined ? null : uploadedVideo(watchedElement);

  return (
    <AssetSourceContext value={assetSource}>
      <div className="flex h-full min-h-0 flex-col bg-canvas">
        <header className="flex h-14 shrink-0 items-center border-b border-border bg-bar px-4">
          <h1 className="truncate font-display text-lg">{title}</h1>
        </header>
        <div
          className="relative min-h-0 flex-1 cursor-grab touch-none overflow-hidden active:cursor-grabbing"
          onPointerDown={(event) => {
            if (event.pointerType !== 'mouse' || event.button !== 0) return;
            dragPointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
          }}
          onPointerMove={(event) => {
            const from = dragPointer.current;
            if (from?.id !== event.pointerId) return;
            panBy(event.clientX - from.x, event.clientY - from.y);
            dragPointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
          }}
          onPointerUp={() => {
            dragPointer.current = null;
          }}
          onPointerCancel={() => {
            dragPointer.current = null;
          }}
          ref={surface}
        >
          <div
            className="absolute left-0 top-0 origin-top-left"
            data-shared-world
            style={{
              transform: `translate(${String(viewport.x)}px, ${String(viewport.y)}px) scale(${String(viewport.scale)})`,
            }}
          >
            {elements.map((element: CanvasElement) => (
              <ElementView
                boardTakesPress={false}
                chosenBy={null}
                converting={false}
                doc={doc}
                editing={false}
                element={element}
                grouped={false}
                heldByOther={false}
                heldBy={null}
                frameContentSize={null}
                boardFaces={null}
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
                onOpenFile={(file) => openFile(file, assetSource.base)}
                onOpenLink={(url) => window.open(url, '_blank', 'noopener,noreferrer')}
                onOpenVideo={setWatchedVideoId}
                onRelease={doNothing}
                onResize={doNothing}
                onRotate={doNothing}
                onSelect={doNothing}
                readOnly
                rendition={renditionFor(element, viewport.scale)}
                revision={0}
                scaleNow={scaleNow}
                selected={false}
                snapToGrid={false}
                boardTitles={null}
                uploading={false}
              />
            ))}
          </div>
        </div>
      </div>
      {(card !== null || uploaded !== null) && (
        <VideoOverlay card={card} onClose={() => setWatchedVideoId(null)} uploaded={uploaded} />
      )}
    </AssetSourceContext>
  );
};
