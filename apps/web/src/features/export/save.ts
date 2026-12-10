import { makePdf } from './pdf';
import { pdfPageOf, pngOf, type BoardPicture } from './snapshot';

export type ExportFormat = 'png' | 'pdf';

const OBJECT_URL_LIFETIME_MS = 60_000;

export const saveFile = (blob: Blob, name: string): void => {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), OBJECT_URL_LIFETIME_MS);
};

export const pictureFile = async (picture: BoardPicture, format: ExportFormat): Promise<Blob> =>
  format === 'png' ? pngOf(picture) : makePdf([await pdfPageOf(picture)]);
