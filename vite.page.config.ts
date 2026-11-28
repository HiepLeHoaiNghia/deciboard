import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist/page',
    emptyOutDir: false,
    copyPublicDir: false,
    reportCompressedSize: true,
    target: 'es2020',
    rollupOptions: {
      input: resolve(__dirname, 'src/page/page-script.ts'),
      output: {
        format: 'iife',
        entryFileNames: 'review-board-page.js',
        inlineDynamicImports: true
      }
    }
  }
});
