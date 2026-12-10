import { defineConfig } from 'tsup';

// ESM for the web app and the packages, CommonJS for the API, as NestJS requires.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  treeshake: true,
});
