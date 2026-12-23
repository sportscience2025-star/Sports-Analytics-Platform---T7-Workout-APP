import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

const DEV_SERVER_PORT = 5173;
const MAX_PRECACHE_FILE_SIZE_BYTES = 2 * 1024 * 1024;
const CHUNK_SIZE_WARNING_LIMIT_KB = 1000;

/**
 * Classifica i moduli esterni e i cataloghi statici in chunk dedicati per ridurre il bundle principale.
 * @param id Percorso assoluto del modulo analizzato da Rollup
 * @returns Nome del chunk dedicato oppure undefined per gestione automatica
 */
function resolveManualChunk(id: string): string | undefined {
  const normalizedId = id.replace(/\\/g, '/');
  if (normalizedId.includes('/src/data/exercises/')) {
    return 'data-exercises';
  }
  if (normalizedId.includes('/src/data/conditions/')) {
    return 'data-conditions';
  }
  if (normalizedId.includes('/src/data/sources.ts')) {
    return 'data-sources';
  }
  if (!normalizedId.includes('/node_modules/')) {
    return undefined;
  }
  if (normalizedId.includes('/node_modules/exceljs/')) {
    return 'vendor-excel';
  }
  if (
    normalizedId.includes('/node_modules/chart.js/') ||
    normalizedId.includes('/node_modules/@kurkle/')
  ) {
    return 'vendor-charts';
  }
  if (
    normalizedId.includes('/node_modules/react/') ||
    normalizedId.includes('/node_modules/react-dom/') ||
    normalizedId.includes('/node_modules/scheduler/')
  ) {
    return 'vendor-react';
  }
  if (normalizedId.includes('/node_modules/three/')) {
    return 'vendor-three';
  }
  if (
    normalizedId.includes('/node_modules/pdfjs-dist/') ||
    normalizedId.includes('/node_modules/jspdf/')
  ) {
    return 'vendor-pdf';
  }
  if (normalizedId.includes('/node_modules/@mediapipe/tasks-vision/')) {
    return 'vendor-vision';
  }
  return undefined;
}

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: '.',
      filename: 'sw.js',
      injectRegister: false,
      manifest: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json}'],
        maximumFileSizeToCacheInBytes: MAX_PRECACHE_FILE_SIZE_BYTES,
        rollupFormat: 'iife'
      }
    })
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      exceljs: path.resolve(__dirname, 'node_modules/exceljs/dist/exceljs.min.js')
    }
  },
  build: {
    chunkSizeWarningLimit: CHUNK_SIZE_WARNING_LIMIT_KB,
    rollupOptions: {
      output: {
        manualChunks: resolveManualChunk
      }
    }
  },
  server: {
    port: DEV_SERVER_PORT,
    open: true,
    watch: {
      ignored: ['**/.browser-env/**']
    }
  }
});
