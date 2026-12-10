export type PdfPage = {
  jpeg: Uint8Array;
  pixelSize: { width: number; height: number };
  boardSize: { width: number; height: number };
};

const POINTS_PER_BOARD_UNIT = 0.75;

// Acrobat opens no page side longer than 200 inches.
const MAX_PAGE_SIDE_POINTS = 14_400;

export const pageSize = (units: { width: number; height: number }) => {
  const pointsPerUnit = Math.min(
    POINTS_PER_BOARD_UNIT,
    MAX_PAGE_SIDE_POINTS / Math.max(units.width, units.height),
  );
  return {
    width: Math.round(units.width * pointsPerUnit * 100) / 100,
    height: Math.round(units.height * pointsPerUnit * 100) / 100,
  };
};

export const makePdf = (pages: readonly PdfPage[]): Blob => {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let bytesWritten = 0;

  const write = (chunk: string | Uint8Array) => {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
    parts.push(bytes);
    bytesWritten += bytes.length;
  };
  const writeObject = (body: string, stream?: Uint8Array) => {
    offsets.push(bytesWritten);
    write(`${String(offsets.length)} 0 obj\n${body}\n`);
    if (stream !== undefined) {
      write('stream\n');
      write(stream);
      write('\nendstream\n');
    }
    write('endobj\n');
  };

  // The binary comment line keeps transfer tools from treating the file as text.
  write('%PDF-1.4\n%âãÏÓ\n');

  const pageObjectNumber = (index: number) => 3 + index * 3;
  writeObject('<< /Type /Catalog /Pages 2 0 R >>');
  writeObject(
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${String(pageObjectNumber(index))} 0 R`).join(' ')}] /Count ${String(pages.length)} >>`,
  );

  pages.forEach((page, index) => {
    const objectNumber = pageObjectNumber(index);
    const size = pageSize(page.boardSize);
    const contentStream = encoder.encode(
      `q ${String(size.width)} 0 0 ${String(size.height)} 0 0 cm /P Do Q`,
    );
    writeObject(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${String(size.width)} ${String(size.height)}] /Resources << /XObject << /P ${String(objectNumber + 1)} 0 R >> >> /Contents ${String(objectNumber + 2)} 0 R >>`,
    );
    writeObject(
      `<< /Type /XObject /Subtype /Image /Width ${String(page.pixelSize.width)} /Height ${String(page.pixelSize.height)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${String(page.jpeg.length)} >>`,
      page.jpeg,
    );
    writeObject(`<< /Length ${String(contentStream.length)} >>`, contentStream);
  });

  const xrefOffset = bytesWritten;
  write(`xref\n0 ${String(offsets.length + 1)}\n0000000000 65535 f \n`);
  for (const offset of offsets) write(`${String(offset).padStart(10, '0')} 00000 n \n`);
  write(
    `trailer\n<< /Size ${String(offsets.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xrefOffset)}\n%%EOF\n`,
  );

  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
};
