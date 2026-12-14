import {
  COMMENT_MAX_LENGTH,
  type Comment,
  type CommentBody,
  type CommentId,
  type ElementId,
  type UserId,
} from '@moodynote/shared-types';
import { Button, Menu, MenuItem, cn } from '@moodynote/ui';
import { Extension } from '@tiptap/core';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../../lib/error-message';
import { Avatar } from '../../../shell/avatar';
import {
  commentBodyFromEditor,
  isOpen,
  newestFromOthers,
  openCount,
  saysSomething,
  writtenAgo,
  type EditorContent as EditorJson,
  type Thread,
} from '../comments';
import { useMentionDirectoryRef } from '../mentions/directory';
import { MentionChip } from '../mentions/mention-chip';
import { mentionExtension } from '../mentions/mention-extension';
import type { CanvasElement } from './elements';
import { sidePanelPlacement, type Viewport } from './geometry';
import {
  CheckGlyph,
  CommentGlyph,
  MoreGlyph,
  PencilGlyph,
  ReopenGlyph,
  ReplyGlyph,
  TrashGlyph,
} from './icon-glyph';
import { centreOf, rotated } from './rotation';
import { outlineBox } from './selection';
import { usePanelPlacement } from './use-panel-placement';

export type CommentRights = {
  me: UserId | null;
  canComment: boolean;
  canResolve: boolean;
  isOwner: boolean;
};

export type CommentActions = {
  post: (body: CommentBody, parentCommentId: CommentId | null) => Promise<unknown>;
  edit: (id: CommentId, body: CommentBody) => Promise<unknown>;
  remove: (id: CommentId) => Promise<unknown>;
  resolve: (id: CommentId, resolved: boolean) => Promise<unknown>;
};

export type Drafts = Map<string, EditorJson>;

const BADGE_HALF_HEIGHT_PX = 12;

const TRAY_CLEARANCE_PX = 96;

const besideTheCard: typeof sidePanelPlacement = (anchor, panel, surface) =>
  sidePanelPlacement(anchor, panel, surface, TRAY_CLEARANCE_PX);

const linkButtonClasses = cn(
  'inline-flex items-center gap-1 rounded-tile px-1 text-xs text-foreground-muted transition-colors',
  'hover:text-foreground',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
);

const pillButtonClasses = cn(
  'inline-flex h-6 items-center gap-1 rounded-full border border-border px-2 text-xs text-foreground-muted',
  'transition-colors hover:border-border-strong hover:text-foreground',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
);

export const CommentBadges = ({
  elements,
  threads,
  viewport,
  me,
  ready,
  onOpen,
}: {
  elements: readonly CanvasElement[];
  threads: ReadonlyMap<ElementId, Thread[]>;
  viewport: Viewport;
  me: UserId | null;
  ready: boolean;
  onOpen: (id: ElementId) => void;
}) => {
  const [settled, setSettled] = useState(false);
  useEffect(() => setSettled(ready), [ready]);

  return elements.flatMap((element) => {
    const onCard = threads.get(element.id) ?? [];
    const count = openCount(onCard);
    if (count === 0) return [];
    return [
      <CommentBadge
        count={count}
        element={element}
        key={element.id}
        newestFromOthersAt={newestFromOthers(onCard, me)}
        onOpen={onOpen}
        isBoardLoading={!settled}
        viewport={viewport}
      />,
    ];
  });
};

const CommentBadge = ({
  element,
  count,
  newestFromOthersAt,
  isBoardLoading,
  viewport,
  onOpen,
}: {
  element: CanvasElement;
  count: number;
  newestFromOthersAt: number;
  isBoardLoading: boolean;
  viewport: Viewport;
  onOpen: (id: ElementId) => void;
}) => {
  const { t } = useTranslation();
  const [popsIn] = useState(!isBoardLoading);
  // Only a later newest counts: a removal or a reopen can bring back an older one.
  const [newestHeard, setNewestHeard] = useState(newestFromOthersAt);
  const [hops, setHops] = useState(0);
  if (newestFromOthersAt > newestHeard) {
    setNewestHeard(newestFromOthersAt);
    setHops(hops + 1);
  }

  // Measured rather than -50%: text on half a pixel shifts as it settles.
  const bubble = useRef<HTMLSpanElement>(null);
  const [halfWidth, setHalfWidth] = useState(BADGE_HALF_HEIGHT_PX);
  useLayoutEffect(() => {
    const width = bubble.current?.offsetWidth;
    if (width !== undefined) setHalfWidth(Math.round(width / 2));
  }, [count]);
  const corner = rotated(
    { x: element.x + element.width, y: element.y },
    centreOf(element),
    element.rotation,
  );

  return (
    <button
      aria-label={t('comment.badge', { count })}
      className={cn(
        'group pointer-events-auto absolute z-[var(--z-raised)] rounded-full',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
      )}
      data-comment-badge={element.id}
      onClick={() => onOpen(element.id)}
      onPointerDown={(event) => event.stopPropagation()}
      style={{
        left: Math.round(corner.x * viewport.scale + viewport.x) - halfWidth,
        top: Math.round(corner.y * viewport.scale + viewport.y) - BADGE_HALF_HEIGHT_PX,
      }}
      type="button"
    >
      <span
        className={cn(
          'relative flex h-6 min-w-6 items-center justify-center gap-1 rounded-full bg-ink px-1.5 text-xs',
          'font-medium text-ink-foreground shadow-resting will-change-transform',
          'transition-[translate,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
          'group-hover:-translate-y-0.5 group-hover:bg-accent group-focus-visible:-translate-y-0.5',
          "before:pointer-events-none before:absolute before:inset-0 before:rounded-full before:content-['']",
          'before:opacity-0 before:shadow-raised before:transition-opacity before:duration-200',
          'group-hover:before:opacity-100',
          hops > 0 ? 'comment-badge-hop' : popsIn && 'comment-badge-in',
        )}
        data-motion={hops > 0 ? 'hop' : popsIn ? 'in' : 'still'}
        key={hops}
        ref={bubble}
      >
        <CommentGlyph className="size-3.5" />
        {count}
      </span>
    </button>
  );
};

export const CommentPanel = ({
  element,
  threads,
  viewport,
  rights,
  actions,
  drafts,
  onClose,
}: {
  element: CanvasElement;
  threads: readonly Thread[];
  viewport: Viewport;
  rights: CommentRights;
  actions: CommentActions;
  drafts: Drafts;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const [panel, panelPosition] = usePanelPlacement(outlineBox(element, viewport), besideTheCard);
  const [showResolved, setShowResolved] = useState(false);
  const openThreads = threads.filter(isOpen);
  const resolvedThreads = threads.filter((thread) => !isOpen(thread));

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && panel.current?.contains(target) === true) return;
      if (panel.current?.querySelector('[aria-haspopup="menu"][data-state="open"]') != null) return;
      // The mention picker and the person card are rendered outside the panel.
      if (
        target instanceof Element &&
        target.closest('[data-comment-badge], [data-mention-picker], [data-person-card]') !== null
      ) {
        return;
      }
      onClose();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [onClose, panel]);

  return (
    <div
      aria-label={t('comment.title')}
      className={cn(
        'pointer-events-auto absolute z-[var(--z-raised)] flex max-h-[min(560px,calc(100%_-_112px))] w-80',
        'flex-col',
        'rounded-panel bg-surface shadow-floating',
        'animate-toolbar-in group-data-[state=closed]/presence:animate-toolbar-out',
      )}
      data-comment-panel={element.id}
      // Board shortcuts must not see keys pressed in the panel: Delete would remove the card.
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') onClose();
      }}
      onPointerDown={(event) => event.stopPropagation()}
      data-board-panel
      ref={panel}
      role="dialog"
      style={panelPosition}
    >
      <header className="flex items-center justify-between border-b border-border py-1.5 pl-3 pr-1.5">
        <h2 className="font-display text-sm">{t('comment.title')}</h2>
        <Button aria-label={t('common.close')} onClick={onClose} size="icon-sm" variant="tool">
          <span aria-hidden className="text-base leading-none">
            ×
          </span>
        </Button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {openThreads.length === 0 && (
          <p className="px-3 py-4 text-sm text-foreground-muted">{t('comment.empty')}</p>
        )}
        {openThreads.map((thread) => (
          <ThreadView
            actions={actions}
            drafts={drafts}
            key={thread.root.id}
            rights={rights}
            thread={thread}
          />
        ))}

        {resolvedThreads.length > 0 && (
          <div className="border-t border-border px-2 py-1.5">
            <button
              aria-expanded={showResolved}
              className={linkButtonClasses}
              onClick={() => setShowResolved((value) => !value)}
              type="button"
            >
              {showResolved
                ? t('comment.hideResolved')
                : t('comment.showResolved', { count: resolvedThreads.length })}
            </button>
          </div>
        )}
        {showResolved &&
          resolvedThreads.map((thread) => (
            <ThreadView
              actions={actions}
              drafts={drafts}
              key={thread.root.id}
              rights={rights}
              thread={thread}
            />
          ))}
      </div>

      {rights.canComment && (
        <div className="border-t border-border p-2">
          <Composer
            autoFocus={openThreads.length === 0}
            draftKey={`new:${element.id}`}
            drafts={drafts}
            label={t('comment.add')}
            onSubmit={(body) => actions.post(body, null)}
            submitLabel={t('comment.send')}
          />
        </div>
      )}
    </div>
  );
};

const ThreadView = ({
  thread,
  rights,
  actions,
  drafts,
}: {
  thread: Thread;
  rights: CommentRights;
  actions: CommentActions;
  drafts: Drafts;
}) => {
  const { t } = useTranslation();
  const resolved = !isOpen(thread);
  const [failure, attempt] = useAttempt();
  const replyKey = `reply:${thread.root.id}`;
  const [replying, setReplying] = useState(() => saysSomething(drafts.get(replyKey)));

  return (
    <section
      className={cn('border-b border-border px-3 py-2', resolved && 'bg-surface-muted/50')}
      data-resolved={String(resolved)}
      data-thread={thread.root.id}
    >
      <CommentView
        actions={actions}
        comment={thread.root}
        headerEnd={
          rights.canResolve && (
            <button
              className={pillButtonClasses}
              onClick={() => attempt(actions.resolve(thread.root.id, !resolved))}
              type="button"
            >
              {resolved ? (
                <ReopenGlyph className="size-3.5" />
              ) : (
                <CheckGlyph className="size-3.5" />
              )}
              {resolved ? t('comment.reopen') : t('comment.resolve')}
            </button>
          )
        }
        rights={rights}
        removesReplies={thread.replies.length > 0}
      />
      {thread.replies.map((reply) => (
        <div className="pl-10" key={reply.id}>
          <CommentView actions={actions} comment={reply} rights={rights} removesReplies={false} />
        </div>
      ))}
      <Failure error={failure} />
      {!resolved && rights.canComment && (
        <div className="pl-10 pt-0.5">
          {replying ? (
            <Composer
              autoFocus
              draftKey={replyKey}
              drafts={drafts}
              label={t('comment.reply')}
              onCancel={() => {
                drafts.delete(replyKey);
                setReplying(false);
              }}
              onEscape={() => setReplying(false)}
              onSubmit={async (body) => {
                await actions.post(body, thread.root.id);
                setReplying(false);
              }}
              submitLabel={t('comment.replyAction')}
            />
          ) : (
            <button
              className={cn(linkButtonClasses, 'py-0.5')}
              onClick={() => setReplying(true)}
              type="button"
            >
              <ReplyGlyph className="size-3.5" />
              {t('comment.replyAction')}
            </button>
          )}
        </div>
      )}
    </section>
  );
};

const useAttempt = (): [unknown, (action: Promise<unknown>) => void] => {
  const [failure, setFailure] = useState<unknown>(null);
  const attempt = (action: Promise<unknown>) => {
    setFailure(null);
    action.catch(setFailure);
  };
  return [failure, attempt];
};

const Failure = ({ error }: { error: unknown }) => {
  const { t } = useTranslation();
  return error === null ? null : (
    <p className="py-1 text-xs text-danger" role="alert">
      {errorMessage(error, t)}
    </p>
  );
};

const CommentView = ({
  comment,
  rights,
  actions,
  removesReplies,
  headerEnd,
}: {
  comment: Comment;
  rights: CommentRights;
  actions: CommentActions;
  removesReplies: boolean;
  headerEnd?: ReactNode;
}) => {
  const { t, i18n } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [failure, attempt] = useAttempt();
  const isMine = comment.author.id === rights.me;
  const mayEdit = rights.canComment && isMine;
  const mayRemove = rights.canComment && (isMine || rights.isOwner);
  const ago = writtenAgo(comment.createdAt, Date.now(), i18n.language) ?? t('comment.justNow');
  const edited = Date.parse(comment.updatedAt) - Date.parse(comment.createdAt) > 1_000;

  return (
    <article className="group/comment flex gap-2 py-1.5" data-comment={comment.id}>
      <Avatar
        className="size-8 shrink-0 text-sm"
        name={comment.author.displayName}
        url={comment.author.avatarUrl}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-1.5">
          <div className="min-w-0 flex-1">
            <p
              className="truncate text-sm font-medium leading-5"
              title={comment.author.displayName}
            >
              {comment.author.displayName}
            </p>
            <p className="truncate text-xs leading-4 text-foreground-muted">
              {edited ? `${ago} · ${t('comment.edited')}` : ago}
            </p>
          </div>
          <span className="flex shrink-0 items-center gap-0.5 pt-0.5">
            {headerEnd}
            {!editing && (mayEdit || mayRemove) && (
              <CommentMenu
                onEdit={
                  mayEdit
                    ? () => {
                        setConfirming(false);
                        setEditing(true);
                      }
                    : null
                }
                onRemove={mayRemove ? () => setConfirming(true) : null}
              />
            )}
          </span>
        </div>

        {editing ? (
          <Composer
            autoFocus
            initial={comment.body}
            label={t('comment.editLabel')}
            onCancel={() => setEditing(false)}
            onSubmit={async (body) => {
              await actions.edit(comment.id, body);
              setEditing(false);
            }}
            submitLabel={t('common.save')}
          />
        ) : (
          <CommentText body={comment.body} />
        )}

        {confirming && (
          <ConfirmRemove
            onCancel={() => setConfirming(false)}
            onConfirm={() => attempt(actions.remove(comment.id))}
            question={removesReplies ? t('comment.confirmThread') : t('comment.confirm')}
          />
        )}
        <Failure error={failure} />
      </div>
    </article>
  );
};

const CommentMenu = ({
  onEdit,
  onRemove,
}: {
  onEdit: (() => void) | null;
  onRemove: (() => void) | null;
}) => {
  const { t } = useTranslation();

  return (
    <Menu
      align="end"
      className="min-w-36"
      trigger={
        <button
          aria-label={t('comment.actions')}
          className={cn(
            'flex size-6 items-center justify-center rounded-tile text-foreground-muted',
            'transition-[opacity,color,background-color] hover:bg-surface-muted hover:text-foreground',
            'opacity-0 group-hover/comment:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100',
            '[@media(hover:none)]:opacity-100',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
          type="button"
        >
          <MoreGlyph className="size-4" />
        </button>
      }
    >
      {onEdit !== null && (
        <MenuItem icon={<PencilGlyph className="size-4" />} onSelect={onEdit}>
          {t('comment.edit')}
        </MenuItem>
      )}
      {onRemove !== null && (
        <MenuItem icon={<TrashGlyph className="size-4" />} onSelect={onRemove}>
          {t('common.delete')}
        </MenuItem>
      )}
    </Menu>
  );
};

const ConfirmRemove = ({
  question,
  onConfirm,
  onCancel,
}: {
  question: string;
  onConfirm: () => void;
  onCancel: () => void;
}) => {
  const { t } = useTranslation();
  const cancelButton = useRef<HTMLButtonElement>(null);
  useEffect(() => cancelButton.current?.focus(), []);

  return (
    <div
      className="mt-1 flex flex-wrap items-center justify-end gap-1.5 rounded-control bg-surface-muted px-2 py-1.5"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onCancel();
      }}
      role="group"
    >
      <span className="mr-auto text-xs">{question}</span>
      <Button onClick={onCancel} ref={cancelButton} size="sm" type="button" variant="ghost">
        {t('common.cancel')}
      </Button>
      <Button onClick={onConfirm} size="sm" type="button" variant="danger">
        {t('common.delete')}
      </Button>
    </div>
  );
};

const CommentText = ({ body }: { body: CommentBody }) => (
  <div className="break-words text-sm leading-snug">
    {body.content.map((paragraph, lineIndex) => (
      // A comment's lines never move once written, so the index is a stable key.
      <p className="min-h-[1lh] whitespace-pre-wrap" key={lineIndex}>
        {(paragraph.content ?? []).map((node, nodeIndex) =>
          node.type === 'text' ? (
            node.text
          ) : (
            <MentionChip
              char={node.attrs.mentionSuggestionChar}
              id={node.attrs.id}
              key={`${String(nodeIndex)}:${node.attrs.id}`}
              label={node.attrs.label}
            />
          ),
        )}
      </p>
    ))}
  </div>
);

const Composer = ({
  label,
  submitLabel,
  onSubmit,
  onCancel,
  onEscape = onCancel,
  initial,
  draftKey,
  drafts,
  autoFocus = false,
}: {
  label: string;
  submitLabel: string;
  onSubmit: (body: CommentBody) => Promise<unknown>;
  onCancel?: () => void;
  onEscape?: () => void;
  initial?: CommentBody;
  draftKey?: string;
  drafts?: Drafts;
  autoFocus?: boolean;
}) => {
  const { t } = useTranslation();
  const directory = useMentionDirectoryRef();
  const draft = draftKey === undefined ? undefined : drafts?.get(draftKey);
  const [written, setWritten] = useState<EditorJson | undefined>(draft ?? initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const send = useRef<() => void>(() => undefined);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        blockquote: false,
        bold: false,
        bulletList: false,
        code: false,
        codeBlock: false,
        dropcursor: false,
        gapcursor: false,
        hardBreak: false,
        heading: false,
        horizontalRule: false,
        italic: false,
        link: false,
        listItem: false,
        listKeymap: false,
        orderedList: false,
        strike: false,
        trailingNode: false,
        underline: false,
      }),
      Placeholder.configure({ placeholder: label }),
      CharacterCount.configure({ limit: COMMENT_MAX_LENGTH }),
      mentionExtension(directory),
      Extension.create({
        name: 'sendOnModEnter',
        addKeyboardShortcuts: () => ({
          'Mod-Enter': () => {
            send.current();
            return true;
          },
        }),
      }),
    ],
    content: draft ?? initial ?? '',
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: { 'aria-label': label, 'aria-multiline': 'true', role: 'textbox' },
    },
    onUpdate: ({ editor: updatedEditor }) => {
      const json = updatedEditor.getJSON() as EditorJson;
      setWritten(json);
      if (draftKey !== undefined) drafts?.set(draftKey, json);
    },
  });

  const body = written === undefined ? null : commentBodyFromEditor(written);
  const isEmpty = body === null || body.content.length === 0;
  const isUnchanged =
    initial !== undefined &&
    JSON.stringify(body) === JSON.stringify(commentBodyFromEditor(initial));

  const submit = async () => {
    if (body === null || isEmpty || isUnchanged || pending) return;
    setPending(true);
    setError(null);
    try {
      await onSubmit(body);
      // A sent reply may already have unmounted the field.
      if (!editor.isDestroyed) editor.commands.clearContent(true);
      if (draftKey !== undefined) drafts?.delete(draftKey);
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  };
  useEffect(() => {
    send.current = () => void submit();
  });

  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div
        className={cn(
          'comment-prose w-full cursor-text rounded-control bg-field px-3 py-2 text-sm shadow-well',
          'focus-within:border-accent',
        )}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && onEscape === undefined) return;
          event.stopPropagation();
          if (event.key !== 'Escape') return;
          event.preventDefault();
          onEscape?.();
        }}
      >
        <EditorContent editor={editor} />
      </div>
      {(!isEmpty || onCancel !== undefined) && (
        <div className="flex justify-end gap-1">
          {onCancel !== undefined && (
            <Button onClick={onCancel} size="sm" type="button" variant="ghost">
              {t('common.cancel')}
            </Button>
          )}
          <Button
            disabled={isEmpty || isUnchanged || pending}
            size="sm"
            type="submit"
            variant="primary"
          >
            {submitLabel}
          </Button>
        </div>
      )}
      {error !== null && (
        <p className="text-xs text-danger" role="alert">
          {errorMessage(error, t)}
        </p>
      )}
    </form>
  );
};
