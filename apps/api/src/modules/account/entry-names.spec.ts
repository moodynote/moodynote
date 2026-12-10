import { safeName, UniqueNames } from './entry-names';

describe('a name in the zip', () => {
  it('keeps what a person wrote, minus what a file system refuses', () => {
    expect(safeName('Moodboard è', 'x')).toBe('Moodboard è');
    expect(safeName('Spring/Summer: 2027?', 'x')).toBe('Spring-Summer- 2027-');
    expect(safeName('  ends with dots...  ', 'x')).toBe('ends with dots');
    expect(safeName('tab\there', 'x')).toBe('tab-here');
  });

  it('falls back when nothing is left, and steps around the names Windows keeps', () => {
    expect(safeName('', 'board')).toBe('board');
    expect(safeName(null, 'board')).toBe('board');
    expect(safeName('..', 'board')).toBe('board');
    expect(safeName('CON', 'board')).toBe('CON-');
    expect(safeName('nul.txt', 'board')).toBe('nul.txt-');
  });

  it('is at most eighty characters', () => {
    expect([...safeName('é'.repeat(200), 'x')]).toHaveLength(80);
  });

  it('is given out once in a folder, whatever its case', () => {
    const names = new UniqueNames();
    expect(names.take('Moodboard')).toBe('Moodboard');
    expect(names.take('moodboard')).toBe('moodboard (2)');
    expect(names.take('photo.jpg')).toBe('photo.jpg');
    expect(names.take('photo.jpg')).toBe('photo (2).jpg');
    expect(names.take('photo.jpg')).toBe('photo (3).jpg');
    expect(names.take('.hidden')).toBe('.hidden');
    expect(names.take('.hidden')).toBe('.hidden (2)');
  });
});
