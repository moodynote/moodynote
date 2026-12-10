import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { precompress } from './vite-precompress';

// Proxied, so the browser stays same-origin and the refresh cookie behaves as it does in production.
const apiProxy = process.env.VITE_API_URL
  ? {
      '/api': { target: process.env.VITE_API_URL, changeOrigin: true, secure: true },
      // The API's host serves the socket too, unless VITE_REALTIME_URL names another.
      '/realtime': {
        target: process.env.VITE_REALTIME_URL ?? process.env.VITE_API_URL,
        changeOrigin: true,
        ws: true,
      },
    }
  : undefined;

export default defineConfig({
  plugins: [react(), tailwindcss(), precompress()],
  server: { port: 5173, proxy: apiProxy },
  preview: { port: 4173, proxy: apiProxy },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
