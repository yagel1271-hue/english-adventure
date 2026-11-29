import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the game works from any folder: GitHub Pages, another host, or a local server.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
});
