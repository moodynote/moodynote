import { newElementId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { decodeBoardDoc, encodeBoardDoc } from './document.js';
import {
  bringToFront,
  createElement,
  deleteElement,
  elementCount,
  getNoteText,
  hasElement,
  updateElement,
} from './element.js';
import { project } from './project.js';
import { extractPlainText } from './text.js';
import { addNote, fork, makeBoardDoc, sync, typeIntoNote } from './test-support.js';

describe('concurrent editing', () => {
  it('keeps one of the two positions when both users drag the same element', () => {
    const alice = makeBoardDoc();
    const id = addNote(alice, { x: 0, y: 0 });
    const bob = fork(alice);

    updateElement(alice, id, { x: 100, y: 100 });
    updateElement(bob, id, { x: 500, y: 500 });
    sync(alice, bob);

    const fromAlice = project(alice).elements[0];
    const fromBob = project(bob).elements[0];

    expect(fromAlice).toEqual(fromBob);
    expect([100, 500]).toContain(fromAlice?.x);
    expect(fromAlice?.x).toBe(fromAlice?.y);
  });

  it('keeps both elements when two users create at the same time', () => {
    const alice = makeBoardDoc();
    const bob = fork(alice);

    addNote(alice, { id: newElementId() });
    addNote(bob, { id: newElementId() });
    sync(alice, bob);

    expect(elementCount(alice)).toBe(2);
    expect(project(alice)).toEqual(project(bob));
  });

  it('converges on one render order when two users bring different elements to front', () => {
    const alice = makeBoardDoc();
    const first = addNote(alice);
    const second = addNote(alice);
    const bob = fork(alice);

    bringToFront(alice, first);
    bringToFront(bob, second);
    sync(alice, bob);

    const orderForAlice = project(alice).elements.map((e) => e.id);
    const orderForBob = project(bob).elements.map((e) => e.id);

    expect(orderForAlice).toEqual(orderForBob);
    expect(new Set(orderForAlice)).toEqual(new Set([first, second]));
    expect(project(alice).elements.map((e) => e.zIndex)).toEqual([0, 1]);
  });

  it('lets a deletion win over a concurrent edit rather than resurrecting a half-updated element', () => {
    const alice = makeBoardDoc();
    const id = addNote(alice);
    const bob = fork(alice);

    deleteElement(alice, id);
    updateElement(bob, id, { x: 400 });
    sync(alice, bob);

    expect(hasElement(alice, id)).toBe(false);
    expect(project(alice)).toEqual(project(bob));
  });

  it('merges simultaneous typing in the same note instead of losing one side', () => {
    const alice = makeBoardDoc();
    const id = addNote(alice, { text: '' });
    const bob = fork(alice);

    typeIntoNote(alice, id, 'Alice');
    typeIntoNote(bob, id, 'Bob');
    sync(alice, bob);

    const merged = extractPlainText(getNoteText(alice, id)!);
    expect(merged).toContain('Alice');
    expect(merged).toContain('Bob');
    expect(extractPlainText(getNoteText(bob, id)!)).toBe(merged);
  });

  it('reaches the same state regardless of the order updates arrive in', () => {
    const source = makeBoardDoc();
    const id = addNote(source);
    const base = encodeBoardDoc(source);

    const alice = decodeBoardDoc(base);
    const bob = decodeBoardDoc(base);
    updateElement(alice, id, { x: 10 });
    bringToFront(bob, id);
    const fromAlice = Y.encodeStateAsUpdate(alice);
    const fromBob = Y.encodeStateAsUpdate(bob);

    const forward = decodeBoardDoc(base);
    Y.applyUpdate(forward, fromAlice);
    Y.applyUpdate(forward, fromBob);

    const reverse = decodeBoardDoc(base);
    Y.applyUpdate(reverse, fromBob);
    Y.applyUpdate(reverse, fromAlice);

    expect(project(forward)).toEqual(project(reverse));
  });

  it('survives a full encode/decode round trip, which is how documents are persisted', () => {
    const doc = makeBoardDoc();
    addNote(doc, { text: 'persisted' });
    createElement(doc, {
      type: 'sticker',
      x: 5,
      y: 5,
      width: 48,
      height: 48,
      data: { emoji: '🔥' },
    });

    expect(project(decodeBoardDoc(encodeBoardDoc(doc)))).toEqual(project(doc));
  });

  it('applies an update twice without duplicating anything', () => {
    const alice = makeBoardDoc();
    addNote(alice);
    const bob = fork(alice);

    const update = Y.encodeStateAsUpdate(alice);
    Y.applyUpdate(bob, update);
    Y.applyUpdate(bob, update);

    expect(elementCount(bob)).toBe(1);
  });
});
