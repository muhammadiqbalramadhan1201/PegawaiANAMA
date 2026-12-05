import type { DbAdapter } from './backend/db';
import { handleApiRequest, type AppEnv } from './backend/router';

interface WorkerEnv extends AppEnv {
  DB?: DbAdapter;
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/') || url.pathname === '/.well-known/assetlinks.json') {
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
};
