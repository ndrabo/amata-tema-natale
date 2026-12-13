// Tema Natale 0.8.0 — the couple-compatibility bundle (widget amata_compatibility).
// Build: node node_modules/vite/bin/vite.js build --config vite.compat.config.ts
//
// Built into frontend/.compat-out/, NOT into plugin/assets/dist: build-compat.py then copies
// compat.js + compat.css into plugin/assets/dist/ and REFUSES if any shared asset (fonts,
// cities.json, swisseph.wasm) differs from the file the live 0.7.3 already serves. So the
// birth-chart and ascendant bundles stay byte-identical, and the compat page fetches the
// same asset URLs (assets/<name>, ../wasm/swisseph.data) the other calculators fetch: a
// visitor's browser cache serves them once for all three.
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig(() => ({
  root: __dirname,
  publicDir: false,
  base: '',
  optimizeDeps: { exclude: ['swisseph-wasm'] },
  build: {
    outDir: resolve(__dirname, '.compat-out'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2020',
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: resolve(__dirname, 'src/compat/main.ts'),
      output: {
        format: 'es',
        inlineDynamicImports: true,
        entryFileNames: 'compat.js',
        assetFileNames: (asset: { name?: string }) => {
          if (asset.name?.endsWith('.css')) return 'compat.css';
          return 'assets/[name][extname]';
        },
      },
    },
  },
}));
