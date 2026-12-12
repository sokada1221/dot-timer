import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  const base = env.VITE_BASE_PATH || './';

  return {
    base,
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icons/icon.svg',
          'icons/icon-192.png',
          'icons/icon-512.png',
          'icons/maskable-512.png',
        ],
        manifest: {
          id: './',
          name: 'Dot — Minimal Pomodoro Timer',
          short_name: 'Dot',
          description:
            'Calm, pixel-grid Pomodoro and interval timer with OLED ambient desk mode and gentle alerts.',
          start_url: './',
          scope: './',
          display: 'standalone',
          display_override: ['fullscreen', 'standalone', 'minimal-ui'],
          orientation: 'any',
          background_color: '#000000',
          theme_color: '#121212',
          categories: ['productivity', 'utilities'],
          icons: [
            {
              src: 'icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: 'icons/maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: 'icons/icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
            },
          ],
          shortcuts: [
            {
              name: 'Focus 25 min',
              short_name: '25m Focus',
              description: 'Start a 25-minute focus block',
              url: './?start=25',
              icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Break 5 min',
              short_name: '5m Break',
              description: 'Start a 5-minute break',
              url: './?start=5',
              icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Pomodoro Cycle',
              short_name: 'Pomodoro',
              description: 'Start a Pomodoro focus cycle',
              url: './?mode=pomodoro&autostart=1',
              icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
        },
      }),
    ],
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
    },
  };
});
