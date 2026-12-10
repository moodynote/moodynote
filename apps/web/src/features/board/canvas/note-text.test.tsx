import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { noteBlocks, type HeldMention } from './note-text';

const text = (value: string, attributes?: Record<string, unknown>) => {
  const run = new Y.XmlText();
  run.insert(0, value, attributes);
  return run;
};

const node = (
  name: string,
  children: (Y.XmlElement | Y.XmlText)[] = [],
  attributes: Record<string, unknown> = {},
) => {
  const element = new Y.XmlElement(name);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value as string);
  }
  element.insert(0, children);
  return element;
};

const drawClosedNote = (
  blocks: Y.XmlElement[],
  renderMention = (mention: HeldMention) => `${mention.char}${mention.label}`,
) => {
  const fragment = new Y.Doc().getXmlFragment('text');
  fragment.insert(0, blocks);
  return renderToStaticMarkup(<>{noteBlocks(fragment, renderMention)}</>);
};

const TRAILING_BREAK = '<br class="ProseMirror-trailingBreak"/>';

describe('a closed note', () => {
  it('draws its paragraphs and their marks as the editor does', () => {
    expect(
      drawClosedNote([
        node('paragraph', [
          text('Plain, '),
          text('bold', { bold: {} }),
          text(' and '),
          text('both', { bold: {}, italic: {} }),
        ]),
      ]),
    ).toBe('<p>Plain, <strong>bold</strong> and <strong><em>both</em></strong></p>');
  });

  it('gives an empty line, and the line after a break, the height of a line', () => {
    expect(
      drawClosedNote([node('paragraph'), node('paragraph', [text('a'), node('hardBreak')])]),
    ).toBe(`<p>${TRAILING_BREAK}</p><p>a<br/>${TRAILING_BREAK}</p>`);
  });

  it('is one empty line before any editor has opened it', () => {
    expect(
      renderToStaticMarkup(<>{noteBlocks(new Y.Doc().getXmlFragment('text'), () => null)}</>),
    ).toBe(`<p>${TRAILING_BREAK}</p>`);
  });

  it('draws headings, lists and checklists', () => {
    expect(
      drawClosedNote([
        node('heading', [text('Title')], { level: 2 }),
        node('orderedList', [node('listItem', [node('paragraph', [text('third')])])], { start: 3 }),
        node('taskList', [
          node('taskItem', [node('paragraph', [text('done')])], { checked: true }),
        ]),
      ]),
    ).toBe(
      '<h2>Title</h2>' +
        '<ol start="3"><li><p>third</p></li></ol>' +
        '<ul data-type="taskList"><li data-checked="true"><label>' +
        '<input readOnly="" tabindex="-1" type="checkbox" checked=""/><span></span></label>' +
        '<div><p>done</p></div></li></ul>',
    );
  });

  it('keeps a link that goes somewhere, and drops one that runs a script', () => {
    expect(
      drawClosedNote([
        node('paragraph', [
          text('site', { link: { href: 'https://example.com' } }),
          text('trap', { link: { href: 'javascript:alert(1)' } }),
        ]),
      ]),
    ).toBe(
      '<p><a href="https://example.com" rel="noopener noreferrer nofollow" target="_blank">site</a>' +
        '<a rel="noopener noreferrer nofollow" target="_blank">trap</a></p>',
    );
  });

  it('hands each mention to be drawn with what it names', () => {
    expect(
      drawClosedNote([
        node('paragraph', [
          text('For '),
          node('mention', [], { id: 'u1', label: 'Ada', mentionSuggestionChar: '@' }),
        ]),
      ]),
    ).toBe(`<p>For <span style="white-space:normal">@Ada</span>${TRAILING_BREAK}</p>`);
  });
});
