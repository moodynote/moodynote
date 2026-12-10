import { readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isPdf, renderFirstPage } from './pdf-preview';

const listLeftoverFolders = async (): Promise<string[]> =>
  (await readdir(tmpdir())).filter((name) => name.startsWith('moodynote-pdf-'));

describe('isPdf', () => {
  it('knows a PDF by its signature and nothing else', () => {
    expect(isPdf(Buffer.from('%PDF-1.7\n'))).toBe(true);
    expect(isPdf(Buffer.from('<html>%PDF-1.7'))).toBe(false);
    expect(isPdf(Buffer.from('%PD'))).toBe(false);
  });
});

describe('renderFirstPage', () => {
  it('says so when there is no poppler, and leaves no folder behind', async () => {
    const before = await listLeftoverFolders();

    await expect(
      renderFirstPage(Buffer.from('%PDF-1.4\n'), 'moodynote-no-such-pdftoppm'),
    ).rejects.toMatchObject({ code: 'ENOENT' });

    expect(await listLeftoverFolders()).toEqual(before);
  });
});
