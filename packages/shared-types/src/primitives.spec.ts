import { describe, expect, it } from 'vitest';
import {
  boardIdSchema,
  hexColorSchema,
  isoDateTimeSchema,
  newBoardId,
  newElementId,
  richTextDocumentSchema,
} from './primitives.js';

describe('id generation', () => {
  it('produces values the matching schema accepts', () => {
    expect(() => boardIdSchema.parse(newBoardId())).not.toThrow();
  });

  it('produces unique values', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newElementId()));
    expect(ids.size).toBe(1000);
  });

  it('produces UUIDv7, so ids sort by creation time as strings', () => {
    const first = newElementId();
    const later = newElementId();
    // UUIDv7 increments a counter within one millisecond, so no delay is needed.
    expect(first < later).toBe(true);
  });
});

describe('hexColorSchema', () => {
  it.each(['#fff', '#ffffff', '#FFFFFFAA'])('accepts %s', (value) => {
    expect(hexColorSchema.parse(value)).toBe(value);
  });

  it.each(['fff', '#ff', '#gggggg', 'red'])('rejects %s', (value) => {
    expect(() => hexColorSchema.parse(value)).toThrow();
  });
});

describe('isoDateTimeSchema', () => {
  it('accepts an ISO timestamp with an offset', () => {
    expect(() => isoDateTimeSchema.parse('2026-07-27T10:30:00Z')).not.toThrow();
    expect(() => isoDateTimeSchema.parse('2026-07-27T10:30:00+02:00')).not.toThrow();
  });

  it('rejects a date without a time', () => {
    expect(() => isoDateTimeSchema.parse('2026-07-27')).toThrow();
  });
});

describe('richTextDocumentSchema', () => {
  it('accepts a ProseMirror document without validating its node set', () => {
    const doc = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hello' }] }],
    };
    expect(richTextDocumentSchema.parse(doc)).toEqual(doc);
  });

  it('rejects anything that is not a document root', () => {
    expect(() => richTextDocumentSchema.parse({ type: 'paragraph' })).toThrow();
  });
});
