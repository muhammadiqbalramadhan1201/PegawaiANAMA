import type { DbAdapter } from '../../src/backend/db';
import { handleApiRequest, type AppEnv } from '../../src/backend/router';

interface CloudflareContext {
  request: Request;
  env: AppEnv & {
    DB: DbAdapter;
  };
}

export async function onRequest(context: CloudflareContext): Promise<Response> {
  if (!context.env?.DB) {
    return new Response(
      JSON.stringify({
        error: 'Binding D1 Database ("DB") belum dikonfigurasi pada Cloudflare Pages.',
      }),
      { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
  return handleApiRequest(context.request, context.env.DB, context.env);
}
