import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import type { Plugin } from 'vite';

const COMPRESSIBLE_EXTENSIONS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.map',
  '.svg',
  '.txt',
  '.webmanifest',
  '.xml',
]);
// Below this, the headers weigh more than what compression saves.
const MIN_COMPRESSIBLE_BYTES = 1024;

const compressBrotli = promisify(brotliCompress);
const compressGzip = promisify(gzip);

const filesIn = async (folder: string): Promise<string[]> => {
  const entries = await readdir(folder, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(folder, entry.name);
      return entry.isDirectory() ? filesIn(path) : Promise.resolve([path]);
    }),
  );
  return nested.flat();
};

// Brotli and gzip copies written once at build time: the API sends the one the browser accepts.
export const precompress = (): Plugin => {
  let outDir = 'dist';
  return {
    name: 'moodynote-precompress',
    apply: 'build',
    configResolved: (config) => {
      outDir = config.build.outDir;
    },
    closeBundle: async () => {
      const files = (await filesIn(outDir)).filter((file) =>
        COMPRESSIBLE_EXTENSIONS.has(extname(file)),
      );
      await Promise.all(
        files.map(async (file) => {
          if ((await stat(file)).size < MIN_COMPRESSIBLE_BYTES) return;
          const bytes = await readFile(file);
          const [brotliBytes, gzipBytes] = await Promise.all([
            compressBrotli(bytes, {
              params: {
                [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
                [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
              },
            }),
            compressGzip(bytes, { level: 9 }),
          ]);
          if (brotliBytes.length < bytes.length) await writeFile(`${file}.br`, brotliBytes);
          if (gzipBytes.length < bytes.length) await writeFile(`${file}.gz`, gzipBytes);
        }),
      );
    },
  };
};
