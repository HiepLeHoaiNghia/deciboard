import { chmodSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    {
      name: 'eval-executable',
      closeBundle: () => {
        try {
          chmodSync(resolve(__dirname, 'eval-dist/eval.mjs'), 0o755);
        } catch {
          // not built in test mode
        }
      }
    }
  ],
  build: {
    outDir: 'eval-dist',
    emptyOutDir: true,
    target: 'node20',
    minify: false,
    copyPublicDir: false,
    lib: {
      entry: 'src/eval/main.ts',
      formats: ['es'],
      fileName: () => 'eval.mjs'
    },
    rollupOptions: {
      external: [/^node:/, 'zod', '@playwright/test']
    }
  }
});
