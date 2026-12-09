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

    return env.ASSETS.fetch(request);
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
