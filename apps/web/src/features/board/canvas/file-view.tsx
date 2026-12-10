import { cn } from '@moodynote/ui';
import type { ReactNode } from 'react';
import { useAssetUrl } from './asset-url';
import type { CanvasElement } from './elements';
import { extensionOf, fileFamily, formatSize, type FileCard, type FileFamily } from './files';
import { FILE_SIZE } from './sizing';
import { Glyph } from './tool-tile';

const FAMILY_MARKS: Record<FileFamily, ReactNode> = {
  pdf: <path d="M9 13h6M9 16h4" />,
  document: <path d="M9 11h6M9 14h6M9 17h4" />,
  sheet: <path d="M8.5 11h7v7h-7zM8.5 14.5h7M12 11v7" />,
  slides: <path d="M8.5 11.5h7v5h-7zM12 16.5v2" />,
  archive: <path d="M12 5v1.5M12 8.5V10M12 12v1.5M10.5 15h3v3h-3z" />,
  audio: <path d="M12 17.5V11l3 1M12 17.5a1.5 1.5 0 1 1-3 0a1.5 1.5 0 0 1 3 0" />,
  video: <path d="M10 11v6l5-3z" />,
  model: <path d="m12 10 3.5 2v4L12 18l-3.5-2v-4zM8.5 12l3.5 2 3.5-2M12 14v4" />,
  graphics: <path d="m12 10 4 2-4 2-4-2zM8 15l4 2 4-2" />,
  image: <path d="m8.5 17.5 2.5-3 2 2 1.5-1.5 1.5 2.5zM14.5 11.5h.01" />,
  code: <path d="m10 12-2 2 2 2M14 12l2 2-2 2" />,
  other: null,
};

const FileGlyph = ({ family }: { family: FileFamily }) => (
  <Glyph className="size-14 text-foreground-muted">
    <path d="M6 3h8l4 4v14H6z" />
    <path d="M14 3v4h4" />
    {FAMILY_MARKS[family]}
  </Glyph>
);

export const FileBody = ({
  card,
  element,
  rendition,
  uploading,
}: {
  card: FileCard;
  element: CanvasElement;
  rendition: number | null;
  uploading: boolean;
}) => {
  const family = fileFamily(card.filename, card.mimeType);
  const firstPage = useAssetUrl(family === 'pdf' ? card.assetId : null, rendition);
  const fit = Math.min(element.width / FILE_SIZE.width, element.height / FILE_SIZE.height);
  const extension = extensionOf(card.filename);
  const showsPage = firstPage.url !== null && !firstPage.failed;

  return (
    <div className="relative shrink-0 grow basis-auto select-none">
      <div
        className="absolute left-0 top-0 flex origin-top-left flex-col"
        style={{
          width: element.width / fit,
          height: element.height / fit,
          transform: `scale(${fit})`,
        }}
      >
        <div
          className={cn(
            'relative flex grow basis-0 flex-col items-center justify-center gap-2 overflow-hidden',
            showsPage ? 'bg-white' : 'bg-surface-muted',
            card.assetId === null && uploading && 'animate-pulse',
          )}
        >
          {showsPage ? (
            <img
              alt=""
              className="absolute inset-0 h-full w-full object-cover object-top"
              data-file-page
              draggable={false}
              onError={firstPage.onError}
              src={firstPage.url ?? undefined}
            />
          ) : (
            <>
              <FileGlyph family={family} />
              {extension !== '' && (
                <span className="font-display text-sm font-semibold uppercase tracking-wide text-foreground-muted">
                  {extension.slice(0, 6)}
                </span>
              )}
            </>
          )}
        </div>
        <div className="flex flex-col gap-0.5 px-3 py-2.5">
          <span className="line-clamp-2 break-words text-sm font-medium leading-snug text-foreground">
            {card.filename}
          </span>
          <span className="text-xs text-foreground-muted">{formatSize(card.sizeBytes)}</span>
        </div>
      </div>
    </div>
  );
};
