import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

function readSemVerVersion(): string {
  try {
    const pkgPath = path.resolve(import.meta.dirname, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {version?: string};
    const ver = String(pkg.version || '').trim();
    if (/^\d+\.\d+\.\d+$/.test(ver)) {
      return ver;
    }
  } catch {
    // Fallback below
  }
  return '5.4.8';
}

function syncBackendAutoAppVersion(version: string): void {
  const outPath = path.resolve(import.meta.dirname, 'src/backend/appVersion.ts');
  const nextContent = `// Automatically synced from package.json (SemVer MAJOR.MINOR.PATCH) by vite.config.ts.\n// Zero Node.js imports for Cloudflare Workers compatibility.\nexport const AUTO_APP_VERSION = '${version}';\n\nexport function getAutoAppVersion(): string {\n  return AUTO_APP_VERSION;\n}\n`;
  try {
    const prev = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf-8') : '';
    if (prev !== nextContent) {
      fs.writeFileSync(outPath, nextContent, 'utf-8');
    }
  } catch {
    // Ignore read-only filesystem errors
  }
}

export default defineConfig(() => {
  const autoAppVersion = readSemVerVersion();
  syncBackendAutoAppVersion(autoAppVersion);
  return {
    define: {
      __APP_AUTO_VERSION__: JSON.stringify(autoAppVersion),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'assets/aistudio/1796442754168_f7a6bb75.png',
        ],
        manifest: {
          id: '/',
          name: 'PegawaiMAN',
          short_name: 'PegawaiMAN',
          description:
            'Aplikasi Administrasi Kepegawaian, Absensi Berbasis GPS, Perizinan, Cuti, Penggajian, Kinerja, dan Jurnal Mengajar.',
          theme_color: '#093275',
          background_color: '#093275',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          lang: 'id',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            'assets/aistudio/Screenshot_*',
            'assets/aistudio/Paste_*',
            'assets/aistudio/icon-192__*',
          ],
          navigateFallbackDenylist: [/^\/api\//, /\.(?:pptx|jpg|jpeg|png|webp|svg|ico)$/i],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          // Prune unused AI Studio chat screenshots/paste attachments copied from public/assets/aistudio
          const distAistudio = path.resolve(distDir, 'assets/aistudio');
          if (fs.existsSync(distAistudio)) {
            for (const file of fs.readdirSync(distAistudio)) {
              if (
                file.startsWith('Screenshot_') ||
                file.startsWith('Paste_') ||
                file.startsWith('icon-192__')
              ) {
                fs.rmSync(path.join(distAistudio, file), {force: true});
              }
            }
          }
        },
      },
      {
        name: 'inject-top-level-push-sw',
        transform(code, id) {
          if (id.endsWith('dev-sw.js?dev-sw')) {
            const pushSwPath = path.resolve(import.meta.dirname, 'public/push-sw.js');
            if (fs.existsSync(pushSwPath)) {
              const pushCode = fs.readFileSync(pushSwPath, 'utf-8');
              return `${pushCode}\n${code}`;
            }
          }
          return null;
        },
        closeBundle: {
          order: 'post',
          sequential: true,
          handler(error?: Error): void {
            if (error) return;
            const swPath = path.resolve(import.meta.dirname, 'dist/sw.js');
            const pushSwPath = path.resolve(import.meta.dirname, 'public/push-sw.js');
            if (fs.existsSync(swPath) && fs.existsSync(pushSwPath)) {
              const pushCode = fs.readFileSync(pushSwPath, 'utf-8');
              const swCode = fs.readFileSync(swPath, 'utf-8');
              if (!swCode.includes("self.addEventListener('push'")) {
                fs.writeFileSync(swPath, `${pushCode}\n${swCode}`, 'utf-8');
              }
            }
          },
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
