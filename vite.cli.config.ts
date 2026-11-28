import { chmodSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    {
      name: 'review-board-executable',
      closeBundle: () => {
        try {
          chmodSync(resolve(__dirname, 'dist/cli.mjs'), 0o755);
        } catch {
          // Ignore if file not found in test mode
        }
      }
    }
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'node20',
    minify: false,
    copyPublicDir: false,
    lib: {
      entry: 'src/cli/main.ts',
      formats: ['es'],
      fileName: () => 'cli.mjs'
    },
    rollupOptions: {
      external: [/^node:/, 'zod']
    }
  }
});
