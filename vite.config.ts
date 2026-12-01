import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    open: false,
  },
  optimizeDeps: {
    exclude: ['manifold-3d'],
  },
  build: {
    target: 'esnext',
  },
});
