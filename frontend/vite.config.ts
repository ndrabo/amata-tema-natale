import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { cpSync, mkdirSync } from 'node:fs';

const pluginAssets = resolve(__dirname, '../plugin/assets');
const pluginDist = resolve(pluginAssets, 'dist');
const wasmSrcDir = resolve(__dirname, 'node_modules/swisseph-wasm/wasm');
const wasmDestDir = resolve(pluginAssets, 'wasm');

/** Copy the Swiss Ephemeris WASM bundle next to the built JS so locateFile resolves. */
function copySwissEphWasm() {
  return {
    name: 'copy-swisseph-wasm',
    closeBundle() {
      mkdirSync(wasmDestDir, { recursive: true });
      cpSync(wasmSrcDir, wasmDestDir, { recursive: true });
    },
  };
}

export default defineConfig(({ mode }) => ({
  root: __dirname,
  publicDir: 'public',
  base: '',
  plugins: [copySwissEphWasm()],
  optimizeDeps: {
    exclude: ['swisseph-wasm'],
  },
  build: {
    outDir: pluginDist,
    emptyOutDir: true,
    sourcemap: mode !== 'production',
    target: 'es2020',
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: resolve(__dirname, 'src/main.ts'),
      output: {
        format: 'es',
        entryFileNames: 'birth-chart.js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: (asset) => {
          if (asset.name?.endsWith('.css')) return 'birth-chart.css';
          return 'assets/[name][extname]';
        },
      },
    },
  },
  server: {
    port: 5180,
    open: '/index.html',
  },
}));
