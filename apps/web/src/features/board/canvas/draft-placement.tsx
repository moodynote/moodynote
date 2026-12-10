import {
  SYSTEM_TEMPLATES,
  type BoardTemplate,
  type TemplateRef,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Button, cn } from '@moodynote/ui';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useTemplates } from '../../templates/use-templates';
import { isFetchableUrl } from '../use-link-preview';
import { LINK_HEIGHT, LINK_WIDTH } from './elements';
import type { Point, Viewport } from './geometry';
import { outlineBox } from './selection';
import { CONTAINER_SIZE } from './sizing';
import { usePanelPlacement } from './use-panel-placement';

export type Draft = {
  kind: 'board' | 'link';
  value: string;
  at: Point;
  // Null starts a board empty; a link always has null.
  template: TemplateRef | null;
};

const DRAFT_SIZES = {
  board: CONTAINER_SIZE,
  link: { width: LINK_WIDTH, height: LINK_HEIGHT },
} as const;

export const DraftPlacement = ({
  draft,
  viewport,
  isPending,
  workspaceId,
  onChange,
  onTemplate,
  onCancel,
  onSubmit,
}: {
  draft: Draft;
  viewport: Viewport;
  isPending: boolean;
  workspaceId: WorkspaceId | undefined;
  onChange: (value: string) => void;
  onTemplate: (template: TemplateRef | null) => void;
  onCancel: () => void;
  onSubmit: (value: string) => void;
}) => {
  const { t } = useTranslation();
  const templates = useTemplates(draft.kind === 'board' ? workspaceId : undefined);
  const size = DRAFT_SIZES[draft.kind];
  const box = { x: draft.at.x, y: draft.at.y, width: size.width, height: size.height };
  const [panelRef, panelStyle] = usePanelPlacement(outlineBox(box, viewport));
  const formRef = useRef<HTMLDivElement | null>(null);

  // Capture phase, so the press cancels before the canvas starts a marquee or a tile places.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && formRef.current?.contains(event.target) === true) return;
      onCancel();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [onCancel]);

  const isLink = draft.kind === 'link';
  const trimmedValue = draft.value.trim();
  const canSubmit = isLink ? isFetchableUrl(trimmedValue) : trimmedValue !== '';

  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute rounded-card border border-dashed border-border-strong bg-surface/80"
        style={{
          left: box.x * viewport.scale + viewport.x,
          top: box.y * viewport.scale + viewport.y,
          width: box.width * viewport.scale,
          height: box.height * viewport.scale,
        }}
      >
        <span
          className="absolute inset-0 flex items-center justify-center text-foreground-muted"
          style={{ fontSize: 14 * viewport.scale }}
        >
          {t(isLink ? 'link.card' : 'board.card')}
        </span>
      </div>

      <div
        className={cn(
          'pointer-events-auto absolute z-[var(--z-raised)]',
          'rounded-panel bg-surface p-1.5 shadow-floating',
        )}
        onPointerDown={(event) => event.stopPropagation()}
        ref={(node) => {
          formRef.current = node;
          panelRef.current = node;
        }}
        style={panelStyle}
      >
        <form
          className="flex flex-col gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSubmit) onSubmit(trimmedValue);
          }}
        >
          <div className="flex items-center gap-2">
            <input
              aria-label={isLink ? t('link.url') : t('board.newTitle')}
              autoFocus
              className="h-8 w-64 rounded-item bg-field px-3 text-sm shadow-well focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent"
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  onCancel();
                }
              }}
              placeholder={isLink ? t('link.urlPlaceholder') : t('board.newTitle')}
              type={isLink ? 'url' : 'text'}
              value={draft.value}
            />
            <Button disabled={isPending || !canSubmit} size="sm" type="submit" variant="primary">
              {isLink ? t('link.create') : t('board.create')}
            </Button>
          </div>
          {!isLink && (
            <TemplateChoice
              chosen={draft.template}
              onChoose={onTemplate}
              saved={templates.data ?? []}
            />
          )}
        </form>
      </div>
    </>
  );
};

const TemplateChoice = ({
  chosen,
  saved,
  onChoose,
}: {
  chosen: TemplateRef | null;
  saved: readonly BoardTemplate[];
  onChoose: (template: TemplateRef | null) => void;
}) => {
  const { t } = useTranslation();
  const options: { ref: TemplateRef | null; label: string }[] = [
    { ref: null, label: t('templates.empty') },
    ...SYSTEM_TEMPLATES.map((key) => ({ ref: key, label: t(`templates.system.${key}`) })),
    ...saved.map((template) => ({ ref: template.id, label: template.name })),
  ];

  return (
    <div
      aria-label={t('templates.startFrom')}
      className="flex max-h-24 w-0 min-w-full flex-wrap gap-1 overflow-y-auto"
      role="group"
    >
      {options.map((option) => (
        <Button
          aria-pressed={option.ref === chosen}
          className="h-7 max-w-48 px-2.5 text-xs"
          key={option.ref ?? ''}
          onClick={() => onChoose(option.ref)}
          onMouseDown={(event) => event.preventDefault()}
          selected={option.ref === chosen}
          size="sm"
          type="button"
          variant="tool"
        >
          <span className="truncate">{option.label}</span>
        </Button>
      ))}
    </div>
  );
};
