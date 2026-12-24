import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import path from 'node:path';

const useHttp = process.env.BC_HTTP === '1';

export default defineConfig({
  base: './',
  plugins: useHttp ? [] : [basicSsl()],
  resolve: {
    alias: {
      '@cinder/shared': path.resolve(__dirname, '../shared/src/index.ts'),
    },
  },
  server: {
    host: true,
    port: useHttp ? 5174 : 5173,
    strictPort: true,
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
  },
});
