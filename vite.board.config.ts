import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production')
  },
  build: {
    outDir: 'dist/board',
    emptyOutDir: false,
    reportCompressedSize: true,
    cssCodeSplit: false,
    lib: {
      entry: 'src/board/main.tsx',
      formats: ['es'],
      fileName: () => 'board.js',
      cssFileName: 'board'
    }
  }
});
