import { MENTION_CHARS, type MentionChar } from '@moodynote/shared-types';
import Mention, { type MentionNodeAttrs } from '@tiptap/extension-mention';
import {
  NodeViewWrapper,
  ReactNodeViewRenderer,
  ReactRenderer,
  type ReactNodeViewProps,
} from '@tiptap/react';
import type { SuggestionOptions } from '@tiptap/suggestion';
import type { RefObject } from 'react';
import { optionsFor, type MentionDirectory, type MentionOption } from './directory';
import { MentionChip } from './mention-chip';
import { MentionPicker, type MentionPickerHandle } from './mention-picker';

type MentionAttrs = MentionNodeAttrs & { by?: string | null };

const isMentionChar = (value: unknown): value is MentionChar =>
  MENTION_CHARS.includes(value as MentionChar);

const MentionView = ({ node }: ReactNodeViewProps) => {
  const char: unknown = node.attrs.mentionSuggestionChar;
  const id: unknown = node.attrs.id;
  const label: unknown = node.attrs.label;
  return (
    <NodeViewWrapper as="span">
      {isMentionChar(char) && typeof id === 'string' ? (
        <MentionChip char={char} id={id} label={typeof label === 'string' ? label : ''} />
      ) : null}
    </NodeViewWrapper>
  );
};

const pickerFor = (
  char: MentionChar,
  directory: RefObject<MentionDirectory>,
): Omit<SuggestionOptions<MentionOption, MentionAttrs>, 'editor'> => ({
  char,
  allowSpaces: true,
  shouldShow: ({ query }) =>
    !/\s/.test(query) || optionsFor(directory.current, char, query).length > 0,
  render: () => {
    let picker: ReactRenderer<MentionPickerHandle> | null = null;
    let unmount: (() => void) | null = null;
    const withAuthor =
      (command: (attrs: MentionAttrs) => void) => (attrs: { id: string; label: string }) => {
        command({ ...attrs, by: directory.current.me });
      };
    return {
      onStart: (props) => {
        if (char === '@') directory.current.refreshPeople();
        picker = new ReactRenderer(MentionPicker, {
          editor: props.editor,
          className: 'z-[var(--z-popover)]',
          props: { char, query: props.query, command: withAuthor(props.command) },
        });
        picker.element.setAttribute('data-mention-picker', char);
        unmount = props.mount(picker.element);
      },
      onUpdate: (props) => {
        picker?.updateProps({ query: props.query, command: withAuthor(props.command) });
      },
      onKeyDown: ({ event }) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          return true;
        }
        return picker?.ref?.onKeyDown(event) ?? false;
      },
      onExit: () => {
        unmount?.();
        picker?.destroy();
        picker = null;
        unmount = null;
      },
    };
  },
});

// The API reads the attributes this node stores in comments and notes.
export const mentionExtension = (directory: RefObject<MentionDirectory>) =>
  Mention.extend({
    addAttributes() {
      return {
        ...this.parent?.(),
        by: {
          default: null,
          parseHTML: (element: HTMLElement) => element.getAttribute('data-by'),
          renderHTML: (attributes: { by?: string | null }) =>
            attributes.by == null ? {} : { 'data-by': attributes.by },
        },
      };
    },
    addNodeView: () => ReactNodeViewRenderer(MentionView, { as: 'span' }),
  }).configure({
    renderText: ({ node }) =>
      `${String(node.attrs.mentionSuggestionChar)}${String(node.attrs.label)}`,
    suggestions: MENTION_CHARS.map((char) => pickerFor(char, directory)),
  });
