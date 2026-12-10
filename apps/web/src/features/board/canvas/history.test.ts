import { createBoardDoc, getElements, getNoteText } from '@moodynote/board-doc';
import { newBoardId } from '@moodynote/shared-types';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addNote, moveElement, readElements } from './elements';
import { createHistory, holdSteps, releaseSteps } from './history';

const board = () => createBoardDoc(newBoardId());

const simulatePause = (history: Y.UndoManager) => {
  history.lastChange -= 5_000;
};

describe('createHistory', () => {
  it('undoes an element this client created', () => {
    const doc = board();
    const history = createHistory(doc);

    addNote(doc, { x: 10, y: 10 });
    expect(readElements(doc)).toHaveLength(1);

    history.undo();
    expect(readElements(doc)).toHaveLength(0);

    history.redo();
    expect(readElements(doc)).toHaveLength(1);
  });

  it('leaves a merge from the server alone', () => {
    const doc = board();
    const history = createHistory(doc);

    const other = board();
    addNote(other, { x: 0, y: 0 });
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other), 'server');

    expect(readElements(doc)).toHaveLength(1);
    expect(history.undoStack).toHaveLength(0);

    history.undo();
    expect(readElements(doc)).toHaveLength(1);
  });

  it('records typing, under the origin the editor actually writes with', () => {
    const doc = board();
    const id = addNote(doc, { x: 0, y: 0 });
    const history = createHistory(doc);

    const text = getNoteText(doc, id);
    if (text === null) throw new Error('the note has no text fragment');

    doc.transact(() => text.insert(0, [new Y.XmlText('typed')]), ySyncPluginKey);

    expect(history.undoStack).toHaveLength(1);
  });

  it('ignores an edit arriving from anywhere but this client', () => {
    const doc = board();
    const history = createHistory(doc);
    const id = addNote(doc, { x: 0, y: 0 });
    history.stopCapturing();

    const text = getNoteText(doc, id);
    if (text === null) throw new Error('the note has no text fragment');

    doc.transact(() => text.insert(0, [new Y.XmlText('theirs')]), 'server');

    expect(history.undoStack).toHaveLength(1);
  });

  it('undoes the writing before the note that holds it', () => {
    const doc = board();
    const history = createHistory(doc);
    const id = addNote(doc, { x: 0, y: 0 });

    history.stopCapturing();

    const text = getNoteText(doc, id);
    if (text === null) throw new Error('the note has no text fragment');
    doc.transact(() => text.insert(0, [new Y.XmlText('reference')]), ySyncPluginKey);

    history.undo();
    expect(readElements(doc)).toHaveLength(1);
    expect(getNoteText(doc, id)?.toJSON()).not.toContain('reference');

    history.undo();
    expect(readElements(doc)).toHaveLength(0);
  });

  it('keeps a drag as one step and separate actions as separate steps', () => {
    const doc = board();
    const history = createHistory(doc);
    const id = addNote(doc, { x: 0, y: 0 });

    history.stopCapturing();
    for (let frame = 1; frame <= 20; frame += 1) moveElement(doc, id, frame * 4, 0);

    expect(history.undoStack).toHaveLength(2);

    history.undo();
    expect(readElements(doc)[0]?.x).toBe(0);
  });

  it('keeps a drag that pauses in the middle as one step', () => {
    const doc = board();
    const history = createHistory(doc);
    const id = addNote(doc, { x: 0, y: 0 });
    releaseSteps(history);

    holdSteps(history);
    moveElement(doc, id, 40, 0);
    simulatePause(history);
    moveElement(doc, id, 80, 0);
    releaseSteps(history);

    expect(history.undoStack).toHaveLength(2);

    history.undo();
    expect(readElements(doc)[0]?.x).toBe(0);
  });

  it('begins a step of its own, however long ago the last change was', () => {
    const doc = board();
    const history = createHistory(doc);
    const id = addNote(doc, { x: 0, y: 0 });
    simulatePause(history);

    holdSteps(history);
    moveElement(doc, id, 40, 0);
    releaseSteps(history);

    expect(history.undoStack).toHaveLength(2);

    history.undo();
    expect(readElements(doc)).toHaveLength(1);
    expect(readElements(doc)[0]?.x).toBe(0);
  });

  it('still separates two drags with a release between them', () => {
    const doc = board();
    const history = createHistory(doc);
    const id = addNote(doc, { x: 0, y: 0 });
    releaseSteps(history);

    for (const to of [40, 80]) {
      holdSteps(history);
      moveElement(doc, id, to, 0);
      releaseSteps(history);
    }

    expect(history.undoStack).toHaveLength(3);

    history.undo();
    expect(readElements(doc)[0]?.x).toBe(40);
  });

  it('brings a note back with its text, one step at a time', () => {
    const doc = board();
    const history = createHistory(doc);
    const id = addNote(doc, { x: 0, y: 0 });
    history.stopCapturing();

    const text = getNoteText(doc, id);
    if (text === null) throw new Error('the note has no text fragment');
    doc.transact(() => text.insert(0, [new Y.XmlText('reference')]), ySyncPluginKey);

    history.undo();
    history.undo();
    expect(readElements(doc)).toHaveLength(0);

    history.redo();
    expect(readElements(doc)).toHaveLength(1);

    history.redo();
    expect(getNoteText(doc, id)?.toJSON()).toContain('reference');
  });

  it('records nothing once destroyed, so a closed board stops collecting history', () => {
    const doc = board();
    const history = createHistory(doc);
    history.destroy();

    addNote(doc, { x: 0, y: 0 });
    expect(history.undoStack).toHaveLength(0);
    expect(getElements(doc).size).toBe(1);
  });
});
