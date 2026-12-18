import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

function cleanEnvValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim().replace(/^["']|["']$/g, '').trim();
  return trimmed || undefined;
}

function firstValidEnv(
  candidates: Array<string | undefined>,
  isValid: (value: string) => boolean
): string | undefined {
  for (const raw of candidates) {
    const cleaned = cleanEnvValue(raw);
    if (cleaned && isValid(cleaned)) {
      return cleaned;
    }
  }
  return undefined;
}

export default defineConfig(({ mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), '');
  const mergedEnv: Record<string, string | undefined> = { ...fileEnv };
  for (const [key, value] of Object.entries(process.env)) {
    if (cleanEnvValue(value)) {
      mergedEnv[key] = value;
    }
  }

  // Support Vite vars as well as Vercel Supabase Integration vars (NEXT_PUBLIC_SUPABASE_* / SUPABASE_*)
  // without exposing any server-only secrets like SUPABASE_SERVICE_ROLE_KEY.
  const supabaseUrl = firstValidEnv(
    [
      mergedEnv.VITE_SUPABASE_URL,
      mergedEnv.NEXT_PUBLIC_SUPABASE_URL,
      mergedEnv.SUPABASE_URL,
    ],
    (v) => /^https?:\/\//i.test(v) && !v.includes('your-project-id')
  );

  const supabaseAnonKey = firstValidEnv(
    [
      mergedEnv.VITE_SUPABASE_ANON_KEY,
      mergedEnv.VITE_SUPABASE_PUBLISHABLE_KEY,
      mergedEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      mergedEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      mergedEnv.SUPABASE_ANON_KEY,
      mergedEnv.SUPABASE_PUBLISHABLE_KEY,
    ],
    (v) => !v.includes('your-supabase-anon-key')
  );

  const define: Record<string, string> = {};
  if (supabaseUrl) {
    define['import.meta.env.VITE_SUPABASE_URL'] = JSON.stringify(supabaseUrl);
  }
  if (supabaseAnonKey) {
    define['import.meta.env.VITE_SUPABASE_ANON_KEY'] = JSON.stringify(supabaseAnonKey);
  }

  return {
    base: '/',
    define,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
        ],
        manifest: {
          name: 'Ledger',
          short_name: 'Ledger',
          description:
            'TripLedger — Travel Together. Track Better. Mobile-first trip fund & expense management.',
          theme_color: '#134E3D',
          background_color: '#F6F7F6',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: 'favicon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
            },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/assets\//, /^\/api\//, /\/auth\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/[^/]+\.supabase\.co\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
              },
            },
          ],
        },
      }),
    ],
    build: {
      target: ['es2020', 'safari14'],
      cssTarget: 'safari14',
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      host: true,
      port: 5173,
    },
  };
});
