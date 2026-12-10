import { describe, expect, it } from 'vitest';
import {
  compareOrder,
  indexAfter,
  indexBefore,
  indexBetween,
  indexesBetween,
  sortByOrder,
} from './ordering.js';

describe('fractional indices', () => {
  it('produces a value that sorts strictly between its neighbours', () => {
    const first = indexBetween(null, null);
    const last = indexAfter(first);
    const middle = indexBetween(first, last);

    expect(first < middle).toBe(true);
    expect(middle < last).toBe(true);
  });

  it('allows unlimited insertions between two fixed neighbours without renumbering', () => {
    let low = indexBetween(null, null);
    const high = indexAfter(low);

    for (let i = 0; i < 50; i += 1) {
      const next = indexBetween(low, high);
      expect(low < next).toBe(true);
      expect(next < high).toBe(true);
      low = next;
    }
  });

  it('generates a batch of ordered indices for a multi-element drop', () => {
    const keys = indexesBetween(null, null, 5);
    expect(keys).toHaveLength(5);
    expect([...keys].sort()).toEqual(keys);
  });

  it('places indexBefore under everything and indexAfter over everything', () => {
    const base = indexBetween(null, null);
    expect(indexBefore(base) < base).toBe(true);
    expect(indexAfter(base) > base).toBe(true);
  });
});

describe('compareOrder', () => {
  it('orders by index first', () => {
    expect(compareOrder({ id: 'z', index: 'a0' }, { id: 'a', index: 'a1' })).toBeLessThan(0);
  });

  it('breaks an index tie by id, so concurrent equal indices still converge', () => {
    expect(compareOrder({ id: 'aaa', index: 'a1' }, { id: 'bbb', index: 'a1' })).toBeLessThan(0);
    expect(compareOrder({ id: 'bbb', index: 'a1' }, { id: 'aaa', index: 'a1' })).toBeGreaterThan(0);
  });

  it('reports identical items as equal', () => {
    expect(compareOrder({ id: 'a', index: 'a0' }, { id: 'a', index: 'a0' })).toBe(0);
  });

  it('is a total order, so sorting is deterministic regardless of input order', () => {
    const entries = [
      { id: 'c', index: 'a1' },
      { id: 'a', index: 'a1' },
      { id: 'b', index: 'a0' },
    ];
    const forward = sortByOrder(entries).map((entry) => entry.id);
    const reversed = sortByOrder([...entries].reverse()).map((entry) => entry.id);

    expect(forward).toEqual(['b', 'a', 'c']);
    expect(reversed).toEqual(forward);
  });

  it('does not mutate its input', () => {
    const entries = [
      { id: 'b', index: 'a1' },
      { id: 'a', index: 'a0' },
    ];
    sortByOrder(entries);
    expect(entries.map((entry) => entry.id)).toEqual(['b', 'a']);
  });
});
