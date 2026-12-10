import { StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import type { AssetContent } from './asset.service';
import { contentDisposition } from './content-disposition';

export const sendAsset = (
  response: Response,
  { asset, stream, contentType, sizeBytes, etag, range }: AssetContent,
  { w: width, name }: { w: number | undefined; name: string | undefined },
): StreamableFile => {
  response.setHeader('Content-Type', contentType);
  response.setHeader('Content-Length', sizeBytes);
  response.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  response.setHeader('ETag', etag);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (width === undefined) response.setHeader('Accept-Ranges', 'bytes');
  if (range !== undefined) {
    response.status(206);
    response.setHeader(
      'Content-Range',
      `bytes ${String(range.first)}-${String(range.last)}/${String(range.total)}`,
    );
  }

  const downloadName = name ?? asset.originalFilename;
  if (contentType === 'application/pdf') {
    // The sandbox runs the PDF reader in no origin, so it cannot reach the session.
    response.setHeader('Content-Security-Policy', 'sandbox allow-scripts');
    response.setHeader('Content-Disposition', contentDisposition('inline', downloadName));
  } else if (contentType === 'application/octet-stream') {
    response.setHeader('Content-Disposition', contentDisposition('attachment', downloadName));
  } else if (name !== undefined && width === undefined) {
    response.setHeader('Content-Disposition', contentDisposition('attachment', name));
  }

  return new StreamableFile(stream);
};
