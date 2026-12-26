import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    // `npm run dev:phone`: HTTPS with a self-signed certificate, reachable from other devices on the network.
    // Phones only allow location (and some other features) on HTTPS pages.
    ...(mode === 'phone' ? [basicSsl()] : []),
    // Installable app + offline support. Only active in production builds (`npm run build && npm run preview`).
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Allume',
        short_name: 'Allume',
        description:
          'Every tool, one tab. Convert, measure, merge and resize: files never leave your device.',
        theme_color: '#0A0A0B',
        background_color: '#0A0A0B',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Once installed (Android), Allume appears in the system Share menu. public/share-target.js
        // receives the shared file or link in the service worker.
        share_target: {
          action: '/share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [
              {
                name: 'media',
                accept: ['video/*', 'image/gif', '.kml', '.geojson', '.json', 'application/geo+json'],
              },
            ],
          },
        },
      },
      workbox: {
        // The app itself (pages, code, fonts, icons) is saved for offline use on first visit.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Except the HEIC decoder (~3 MB): most people never need it (Safari decodes HEIC itself).
        // The sound encoder for quote videos (~1 MB), which only Firefox and a few others need.
        // And the quote maker's fonts: each is saved when it's first used.
        globIgnores: [
          '**/heic-to-*.js',
          '**/mediabunny-aac-encoder-*.js',
          '**/{space-grotesk,playfair-display,lora,caveat,anton}-*.woff{,2}',
        ],
        navigateFallback: '/index.html',
        importScripts: ['/share-target.js'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /\/assets\/mediabunny-aac-encoder-[\w-]+\.js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'aac-encoder',
              expiration: { maxEntries: 2 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin &&
              /\/assets\/(space-grotesk|playfair-display|lora|caveat|anton)-[^/]+\.woff2?$/.test(
                url.pathname,
              ),
            handler: 'CacheFirst',
            options: {
              cacheName: 'quote-fonts',
              expiration: { maxEntries: 40 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // The HEIC decoder: saved the first time it's used, then works offline.
            urlPattern: ({ url }) => /\/assets\/heic-to-[\w-]+\.js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'heic-decoder',
              expiration: { maxEntries: 2 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Exchange rates: the app keeps its own copy too, this just lets the request answer offline.
            urlPattern: /^https:\/\/open\.er-api\.com\//,
            handler: 'NetworkFirst',
            options: { cacheName: 'exchange-rates', expiration: { maxEntries: 2 }, networkTimeoutSeconds: 5 },
          },
          {
            // The video converter engine (~31 MB): saved after first use, so GIFs work offline afterwards.
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/npm\/@ffmpeg\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'ffmpeg-core',
              expiration: { maxEntries: 6 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Street map style, fonts and tiles from OpenFreeMap: recently viewed areas stay available offline.
            // (Esri satellite tiles are deliberately not stored: their terms don't allow it.)
            urlPattern: /^https:\/\/tiles\.openfreemap\.org\//,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'map-tiles',
              expiration: { maxEntries: 800, maxAgeSeconds: 14 * 24 * 3600 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg'] },
  worker: { format: 'es' },
  // Map tools are lazy-loaded, so a large MapLibre chunk only downloads when someone opens one.
  build: { chunkSizeWarningLimit: 1200 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
}))
