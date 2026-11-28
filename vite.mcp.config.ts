import { chmodSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    {
      name: 'deciboard-mcp-executable',
      closeBundle: () => {
        try {
          chmodSync(resolve(__dirname, 'dist/mcp.mjs'), 0o755);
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
      entry: 'src/mcp/main.ts',
      formats: ['es'],
      fileName: () => 'mcp.mjs'
    },
    rollupOptions: {
      external: [/^node:/, 'zod', '@modelcontextprotocol/sdk', /^@modelcontextprotocol\/sdk\/.*/]
    }
  }
});
