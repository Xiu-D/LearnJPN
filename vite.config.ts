import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Relative, so the build works at any address, GitHub Pages' /LearnJPN/ included.
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,mp3,png}'],
        // Thousands of sentences: each is kept from the first time it is heard, instead of all of them from the start,
        // and fetched again behind the scenes, for a clip that is recorded anew keeps its name.
        globIgnores: ['**/audio/say/**'],
        runtimeCaching: [{ urlPattern: /\/audio\/say\/.*\.mp3$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'say-1', cacheableResponse: { statuses: [200] } } }],
        maximumFileSizeToCacheInBytes: 4_000_000,
      },
      manifest: {
        name: '小狐狸日文',
        short_name: '小狐狸日文',
        description: '從五十音學到 JLPT N4：手寫、對話、模擬考和動畫歌。',
        lang: 'zh-Hant-TW',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#edf4ef',
        theme_color: '#edf4ef',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
