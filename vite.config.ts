import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    // `npm run dev:phone`: HTTPS with a self-signed certificate, reachable from other devices on the network.
    // Phones only allow location (and some other features) on HTTPS pages.
    ...(mode === 'phone' ? [basicSsl()] : []),
  ],
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg'] },
  worker: { format: 'es' },
  // Map tools are lazy-loaded, so a large MapLibre chunk only downloads when someone opens one.
  build: { chunkSizeWarningLimit: 1200 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
}))
