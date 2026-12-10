import { IMAGE_VARIANT_WIDTHS } from '@moodynote/shared-types';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import type { RenderedVariant } from './image-variants';

const PAGE_LONGER_SIDE = 1024;

const RENDER_TIMEOUT_MS = 10_000;

const WEBP_QUALITY = 80;

export const isPdf = (bytes: Buffer): boolean =>
  bytes.subarray(0, 5).toString('latin1') === '%PDF-';

const execFileAsync = promisify(execFile);

// pdftoppm reads a path and writes one, so it works in a temporary folder.
export const renderFirstPage = async (pdf: Buffer, command = 'pdftoppm'): Promise<Buffer> => {
  const folder = await mkdtemp(join(tmpdir(), 'moodynote-pdf-'));
  try {
    const inputPath = join(folder, 'in.pdf');
    await writeFile(inputPath, pdf);
    await execFileAsync(
      command,
      [
        '-f',
        '1',
        '-l',
        '1',
        '-singlefile',
        '-png',
        '-scale-to',
        String(PAGE_LONGER_SIDE),
        inputPath,
        join(folder, 'page'),
      ],
      { timeout: RENDER_TIMEOUT_MS, windowsHide: true },
    );
    return await readFile(join(folder, 'page.png'));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
};

export const pageVariants = async (page: Buffer): Promise<RenderedVariant[]> => {
  const { width } = await sharp(page).metadata();
  const widths = [...IMAGE_VARIANT_WIDTHS.filter((rung) => rung < width), width];

  const rendered: RenderedVariant[] = [];
  for (const targetWidth of widths) {
    const { data: webpBytes, info: output } = await sharp(page)
      .resize({ width: targetWidth, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true });
    rendered.push({
      width: output.width,
      height: output.height,
      sizeBytes: webpBytes.length,
      bytes: webpBytes,
    });
  }
  return rendered;
};
