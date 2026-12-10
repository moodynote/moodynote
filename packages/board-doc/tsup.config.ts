import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  treeshake: true,
  // Two copies of Yjs in one process break its instanceof checks, and sync fails silently.
  external: ['yjs'],
  // fractional-indexing is ESM-only: left external, the CommonJS build would require() it, which
  // Jest cannot parse.
  noExternal: ['fractional-indexing'],
});
