import type { DbAdapter } from './backend/db';
import { handleApiRequest, type AppEnv } from './backend/router';
import { ensureSchema } from './backend/schema';
import { processDueScheduledNotifications } from './backend/notificationControl';

interface WorkerEnv extends AppEnv {
  DB?: DbAdapter;
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
}

const DEFAULT_PUBLIC_ORIGIN = 'https://pegawaiman.web.id';

function resolveRequestOrigin(url: URL): string {
  const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  const proto = isLocal ? url.protocol : 'https:';
  return `${proto}//${url.host}`;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      if (!env.DB) {
        return new Response(
          JSON.stringify({
            error:
              'Binding D1 Database ("DB") belum dikonfigurasi. Tambahkan binding D1 dengan nama variabel "DB" di Cloudflare Dashboard → Settings → Bindings.',
          }),
          {
            status: 500,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          }
        );
      }
      return handleApiRequest(request, env.DB, env);
    }

    const assetRes = await env.ASSETS.fetch(request);
    if (request.method === 'GET' || request.method === 'HEAD') {
      const contentType = assetRes.headers.get('Content-Type') || '';
      if (contentType.includes('text/html')) {
        const targetOrigin = resolveRequestOrigin(url);
        if (targetOrigin !== DEFAULT_PUBLIC_ORIGIN) {
          const headers = new Headers(assetRes.headers);
          headers.delete('Content-Length');
          headers.delete('ETag');
          if (request.method === 'HEAD') {
            return new Response(null, { status: assetRes.status, headers });
          }
          const html = await assetRes.text();
          return new Response(html.replaceAll(DEFAULT_PUBLIC_ORIGIN, targetOrigin), {
            status: assetRes.status,
            headers,
          });
        }
      }
    }

    return assetRes;
  },

  async scheduled(_event: unknown, env: WorkerEnv, ctx: { waitUntil: (promise: Promise<unknown>) => void }) {
    if (!env.DB) return;
    ctx.waitUntil(
      ensureSchema(env.DB)
        .then(() => processDueScheduledNotifications(env.DB!, env, true))
        .catch(() => {})
    );
  },
};
