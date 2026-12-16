import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Relative base: the app works under any path (GitHub Pages project site).
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Posture Tracker',
        short_name: 'Posture',
        description: 'Personal weekly posture check. Photos stay on this phone.',
        theme_color: '#0f1418',
        background_color: '#0f1418',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // Big files (pose models + wasm) are cached the first time they are used.
        runtimeCaching: [
          {
            urlPattern: /\/(models|wasm)\/.*/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'pose-models',
              expiration: { maxEntries: 12 },
              cacheableResponse: { statuses: [200] },
              rangeRequests: false,
            },
          },
        ],
      },
    }),
  ],
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
})
