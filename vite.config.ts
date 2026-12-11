/// <reference types="vitest/config" />
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const ICONS = 'assets/icons/app';

export default defineConfig({
  // Caminhos relativos: o build funciona em qualquer subpasta (ex.: GitHub Pages)
  base: './',
  plugins: [
    svelte(),
    // Service worker: depois da primeira visita o site abre e otimiza sem internet
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: [`${ICONS}/favicon.png`, `${ICONS}/apple-touch-icon.png`],
      manifest: {
        name: 'MH Wilds – Otimizador de Builds',
        short_name: 'MHW Builds',
        description: 'Monte a melhor combinação de armaduras e gemas para as suas habilidades em Monster Hunter Wilds.',
        lang: 'pt-BR',
        start_url: './',
        scope: './',
        display: 'standalone',
        theme_color: '#120f0c',
        background_color: '#120f0c',
        icons: [
          { src: `${ICONS}/pwa-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${ICONS}/pwa-512.png`, sizes: '512x512', type: 'image/png' },
          { src: `${ICONS}/maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,wasm,json,avif,webp,png}'],
        // ~1000 imagens de armas (dezenas de MB): ficam fora do pré-cache e entram no cache ao serem vistas
        globIgnores: ['**/assets/weapons/**'],
        // O WASM do HiGHS tem ~4 MB
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/assets/weapons/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'weapon-images',
              expiration: { maxEntries: 300 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts-css' },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  worker: { format: 'es' },
  test: {
    projects: [
      // Lógica pura (otimizador, hash da URL) no Node
      { extends: true, test: { name: 'unit', environment: 'node', include: ['tests/unit/**/*.test.ts'] } },
      // Componentes Svelte num DOM simulado
      {
        extends: true,
        plugins: [svelteTesting()],
        test: {
          name: 'component',
          environment: 'jsdom',
          include: ['tests/components/**/*.test.ts'],
          setupFiles: ['tests/components/setup.ts'],
        },
      },
    ],
  },
});
