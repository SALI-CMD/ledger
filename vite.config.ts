import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

const LOCAL_API_ROUTES: Record<string, string> = {
  '/webhook/whatsapp': '/api/webhook/whatsapp.ts',
  '/api/webhook/whatsapp': '/api/webhook/whatsapp.ts',
  '/api/auth/whatsapp/challenge': '/api/auth/whatsapp/challenge.ts',
  '/api/auth/whatsapp/status': '/api/auth/whatsapp/status.ts',
  '/api/auth/whatsapp/complete': '/api/auth/whatsapp/complete.ts',
  '/api/auth/whatsapp/migrate-legacy': '/api/auth/whatsapp/migrate-legacy.ts',
  '/api/auth/whatsapp/fallback-confirm': '/api/auth/whatsapp/fallback-confirm.ts',
};

function createLocalApiPlugin(): Plugin {
  return {
    name: 'local-whatsapp-api-routes',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url || '/';
        const pathname = rawUrl.split('?')[0];
        const modulePath = LOCAL_API_ROUTES[pathname];
        if (!modulePath) {
          return next();
        }

        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
          }
          const rawBody = Buffer.concat(chunks);

          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) {
            if (Array.isArray(v)) {
              for (const item of v) headers.append(k, item);
            } else if (typeof v === 'string') {
              headers.set(k, v);
            }
          }

          const host = req.headers.host || 'localhost:5173';
          const method = (req.method || 'GET').toUpperCase();
          const webReq = new Request(`http://${host}${rawUrl}`, {
            method,
            headers,
            body: method === 'GET' || method === 'HEAD' ? undefined : rawBody,
          });

          const mod = (await server.ssrLoadModule(modulePath)) as Record<
            string,
            ((r: Request) => Promise<Response>) | undefined
          >;
          const handler = mod[method];
          if (typeof handler !== 'function') {
            res.statusCode = 405;
            res.end('Method Not Allowed');
            return;
          }

          const webRes = await handler(webReq);
          res.statusCode = webRes.status;
          webRes.headers.forEach((value, key) => {
            if (key.toLowerCase() === 'set-cookie') {
              const existing = res.getHeader('Set-Cookie');
              const list = Array.isArray(existing)
                ? existing
                : typeof existing === 'string'
                  ? [existing]
                  : [];
              res.setHeader('Set-Cookie', [...list, value]);
            } else {
              res.setHeader(key, value);
            }
          });
          const outBuf = Buffer.from(await webRes.arrayBuffer());
          res.end(outBuf);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error:
                err instanceof Error
                  ? err.message
                  : 'Local API execution error.',
            })
          );
        }
      });
    },
  };
}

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

  // Support new VITE_SUPABASE_PUBLISHABLE_KEY as primary with legacy ANON_KEY fallback,
  // strictly preventing SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY from ever entering client defines.
  const supabaseUrl = firstValidEnv(
    [
      mergedEnv.VITE_SUPABASE_URL,
      mergedEnv.NEXT_PUBLIC_SUPABASE_URL,
      mergedEnv.SUPABASE_URL,
    ],
    (v) => /^https?:\/\//i.test(v) && !v.includes('your-project-id')
  );

  const supabasePublicKey = firstValidEnv(
    [
      mergedEnv.VITE_SUPABASE_PUBLISHABLE_KEY,
      mergedEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      mergedEnv.SUPABASE_PUBLISHABLE_KEY,
      mergedEnv.VITE_SUPABASE_ANON_KEY,
      mergedEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      mergedEnv.SUPABASE_ANON_KEY,
    ],
    (v) =>
      !v.startsWith('sb_secret_') &&
      !v.includes('your-supabase-publishable') &&
      !v.includes('your-supabase-anon-key')
  );

  const define: Record<string, string> = {};
  if (supabaseUrl) {
    define['import.meta.env.VITE_SUPABASE_URL'] = JSON.stringify(supabaseUrl);
  }
  if (supabasePublicKey) {
    define['import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY'] = JSON.stringify(supabasePublicKey);
    define['import.meta.env.VITE_SUPABASE_ANON_KEY'] = JSON.stringify(supabasePublicKey);
  }

  for (const [key, value] of Object.entries(mergedEnv)) {
    if (cleanEnvValue(value) && !process.env[key]) {
      process.env[key] = cleanEnvValue(value);
    }
  }

  return {
    base: '/',
    define,
    plugins: [
      createLocalApiPlugin(),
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
          theme_color: '#111111',
          background_color: '#FFFFFF',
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
          navigateFallbackDenylist: [/^\/assets\//, /^\/api\//, /^\/webhook\//, /\/auth\//],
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
