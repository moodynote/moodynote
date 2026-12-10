import { cn } from '@moodynote/ui';
import Collaboration from '@tiptap/extension-collaboration';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type * as Y from 'yjs';
import { useMentionDirectoryRef } from '../mentions/directory';
import { mentionExtension } from '../mentions/mention-extension';
import type { NoteVariant } from './elements';
import { TextBubble } from './text-bubble';

// Undo keys bubble to the canvas, which owns the board's history. Collaboration cannot be handed
// that UndoManager: it destroys the manager it is given when the editor unmounts.
const CollaborationWithoutUndoKeys = Collaboration.extend({
  addKeyboardShortcuts: () => ({}),
});

export const NoteElement = ({
  fragment,
  variant,
  editable,
  caretAt,
  shouldConvert,
  onConverted,
}: {
  fragment: Y.XmlFragment;
  variant: NoteVariant;
  /** True only on the client that changed the variant, so the text is converted once. */
  shouldConvert: boolean;
  onConverted: () => void;
  editable: boolean;
  /** Screen coordinates of the press that opened the note; null when no press opened it. */
  caretAt: { x: number; y: number } | null;
}) => {
  const { t } = useTranslation();
  const directory = useMentionDirectoryRef();

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ undoRedo: false }),
        TaskList,
        TaskItem.configure({ nested: false }),
        Placeholder.configure({ placeholder: t('note.placeholder') }),
        mentionExtension(directory),
        CollaborationWithoutUndoKeys.configure({ fragment }),
      ],
      editable,
      editorProps: {
        attributes: { class: 'outline-none', 'aria-label': t('note.text') },
        // Firefox and WebKit can lose the caret of a focused note, and typed keys then go nowhere.
        handleKeyDown: (view) => {
          const selection = view.dom.ownerDocument.getSelection();
          if (
            selection === null ||
            selection.rangeCount === 0 ||
            !view.dom.contains(selection.anchorNode)
          ) {
            view.focus();
          }
          return false;
        },
      },
    },
    [fragment],
  );

  const previousVariant = useRef<NoteVariant | null>(shouldConvert ? null : variant);
  useEffect(() => {
    if (editor === null || previousVariant.current === variant) return;
    previousVariant.current = variant;
    if (!shouldConvert) return;

    const shouldBeTaskList = variant === 'checklist';
    if (editor.isActive('taskList') !== shouldBeTaskList) {
      editor.chain().toggleTaskList().run();
    }
    onConverted();
  }, [editor, variant, shouldConvert, onConverted]);

  useEffect(() => {
    // useEditor can hand back a destroyed editor, whose commands getter throws.
    if (editor === null || editor.isDestroyed) return;

    editor.setEditable(editable);
    if (!editable) {
      editor.commands.blur();
      return;
    }

    const caretPosition =
      caretAt === null ? null : editor.view.posAtCoords({ left: caretAt.x, top: caretAt.y });

    if (caretPosition === null) editor.commands.focus('end');
    else editor.commands.focus(caretPosition.pos);
  }, [editor, editable, caretAt]);

  return (
    <>
      {editable && editor !== null && <TextBubble editor={editor} />}
      <EditorContent
        className={cn('note-prose shrink-0 grow basis-auto', !editable && 'pointer-events-none')}
        editor={editor}
        onPointerDown={(event) => editable && event.stopPropagation()}
      />
    </>
  );
};
