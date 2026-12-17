/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
  plugins: [
    react(),
    VitePWA({
      // Own service worker (src/sw.ts) for the Android share target; it precaches like before.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png', 'engine/Copying.txt'],
      manifest: {
        name: 'Review in Brotboard',
        short_name: 'Brotboard',
        description: 'Review your chess.com games.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#262421',
        theme_color: '#262421',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
        share_target: {
          action: '/share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [{ name: 'file', accept: ['.pgn', 'application/x-chess-pgn', 'application/vnd.chess-pgn', 'text/plain', 'text/*', 'image/*'] }],
          },
        },
      },
      injectManifest: {
        // Opening trees (about 40 KB) are precached so the opening trainer works offline.
        globPatterns: ['**/*.{js,css,html,svg,png,wasm,txt}', 'openings/*.json'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  build: { outDir: 'dist' },
  test: { include: ['src/**/*.test.ts'], setupFiles: ['src/testSetup.ts'] },
});
