import { MENTION_CHARS, type MentionChar } from '@moodynote/shared-types';
import { Fragment, type ReactNode } from 'react';
import * as Y from 'yjs';
import { MentionChip } from '../mentions/mention-chip';

export type HeldMention = { char: MentionChar; id: string; label: string };

type Run = { insert: unknown; attributes?: Record<string, unknown> };

const MARKS = [
  ['link', 'a'],
  ['bold', 'strong'],
  ['italic', 'em'],
  ['underline', 'u'],
  ['strike', 's'],
  ['code', 'code'],
] as const;

const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const;

const SAFE_LINK = /^(https?:|mailto:)/i;

const isMentionChar = (value: unknown): value is MentionChar =>
  MENTION_CHARS.includes(value as MentionChar);

const renderRun = (text: string, attributes: Record<string, unknown>, key: string): ReactNode => {
  // y-prosemirror suffixes a mark's key to tell two marks of one kind apart, as in link--1a2b.
  const marks = new Map(
    Object.entries(attributes).map(([name, value]) => [name.split('--')[0], value]),
  );
  let drawn: ReactNode = text;
  for (const [mark, Tag] of [...MARKS].reverse()) {
    if (!marks.has(mark)) continue;
    if (Tag === 'a') {
      const href = (marks.get(mark) as { href?: unknown } | null)?.href;
      drawn = (
        <a
          href={typeof href === 'string' && SAFE_LINK.test(href) ? href : undefined}
          rel="noopener noreferrer nofollow"
          target="_blank"
        >
          {drawn}
        </a>
      );
    } else {
      drawn = <Tag>{drawn}</Tag>;
    }
  }
  return <Fragment key={key}>{drawn}</Fragment>;
};

const renderInlineNode = (
  node: Y.XmlElement,
  renderMention: (mention: HeldMention) => ReactNode,
  key: string,
): ReactNode => {
  if (node.nodeName === 'hardBreak') return <br key={key} />;
  if (node.nodeName !== 'mention') return null;
  const char: unknown = node.getAttribute('mentionSuggestionChar');
  const id: unknown = node.getAttribute('id');
  const label: unknown = node.getAttribute('label');
  if (!isMentionChar(char) || typeof id !== 'string') return null;
  return (
    <span key={key} style={{ whiteSpace: 'normal' }}>
      {renderMention({ char, id, label: typeof label === 'string' ? label : '' })}
    </span>
  );
};

const renderText = (
  block: Y.XmlElement,
  renderMention: (mention: HeldMention) => ReactNode,
): ReactNode[] => {
  const drawn: ReactNode[] = [];
  // ProseMirror ends a textblock not ending in text with a break, giving an empty line its height.
  let endsInText = false;
  block.toArray().forEach((child, index) => {
    if (child instanceof Y.XmlText) {
      (child.toDelta() as Run[]).forEach((run, runIndex) => {
        if (typeof run.insert !== 'string' || run.insert === '') return;
        drawn.push(
          renderRun(run.insert, run.attributes ?? {}, `${String(index)}.${String(runIndex)}`),
        );
        endsInText = !run.insert.endsWith('\n');
      });
    } else if (child instanceof Y.XmlElement) {
      drawn.push(renderInlineNode(child, renderMention, String(index)));
      endsInText = false;
    }
  });
  if (!endsInText) drawn.push(<br className="ProseMirror-trailingBreak" key="end" />);
  return drawn;
};

const renderBlock = (
  node: Y.XmlElement | Y.XmlText | Y.XmlHook,
  renderMention: (mention: HeldMention) => ReactNode,
  key: string,
): ReactNode => {
  if (!(node instanceof Y.XmlElement)) return null;
  const renderChildren = () =>
    node.toArray().map((child, index) => renderBlock(child, renderMention, String(index)));
  switch (node.nodeName) {
    case 'paragraph':
      return <p key={key}>{renderText(node, renderMention)}</p>;
    case 'heading': {
      const level = Number(node.getAttribute('level'));
      const Tag =
        HEADINGS[Math.min(Math.max(Number.isInteger(level) ? level : 1, 1), 6) - 1] ?? 'h1';
      return <Tag key={key}>{renderText(node, renderMention)}</Tag>;
    }
    case 'codeBlock': {
      const language: unknown = node.getAttribute('language');
      return (
        <pre key={key}>
          <code
            className={
              typeof language === 'string' && language !== '' ? `language-${language}` : undefined
            }
          >
            {renderText(node, renderMention)}
          </code>
        </pre>
      );
    }
    case 'blockquote':
      return <blockquote key={key}>{renderChildren()}</blockquote>;
    case 'bulletList':
      return <ul key={key}>{renderChildren()}</ul>;
    case 'orderedList': {
      const start = Number(node.getAttribute('start') ?? 1);
      return (
        <ol key={key} start={Number.isInteger(start) && start !== 1 ? start : undefined}>
          {renderChildren()}
        </ol>
      );
    }
    case 'listItem':
      return <li key={key}>{renderChildren()}</li>;
    case 'taskList':
      return (
        <ul data-type="taskList" key={key}>
          {renderChildren()}
        </ul>
      );
    case 'taskItem': {
      // Yjs types an attribute as text, but the editor writes a boolean.
      const checkedAttribute: unknown = node.getAttribute('checked');
      const checked = checkedAttribute === true || checkedAttribute === 'true';
      return (
        <li data-checked={checked} key={key}>
          <label>
            <input checked={checked} readOnly tabIndex={-1} type="checkbox" />
            <span />
          </label>
          <div>{renderChildren()}</div>
        </li>
      );
    }
    case 'horizontalRule':
      return <hr key={key} />;
    default:
      return <div key={key}>{renderChildren()}</div>;
  }
};

export const noteBlocks = (
  fragment: Y.XmlFragment,
  renderMention: (mention: HeldMention) => ReactNode,
): ReactNode[] =>
  fragment.length === 0
    ? [
        <p key="0">
          <br className="ProseMirror-trailingBreak" />
        </p>,
      ]
    : fragment.toArray().map((node, index) => renderBlock(node, renderMention, String(index)));

const renderMentionChip = ({ char, id, label }: HeldMention) => (
  <MentionChip char={char} id={id} label={label} />
);

export const NoteText = ({ fragment }: { fragment: Y.XmlFragment }) => (
  <div className="note-prose pointer-events-none shrink-0 grow basis-auto">
    <div className="ProseMirror">{noteBlocks(fragment, renderMentionChip)}</div>
  </div>
);
