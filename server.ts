import express, { type Request as ExpressRequest, type Response as ExpressResponse } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import dotenv from 'dotenv';
import type { DbAdapter, DbStatement } from './src/backend/db';
import { handleApiRequest } from './src/backend/router';
import { ensureSchema } from './src/backend/schema';
import { processDueScheduledNotifications } from './src/backend/notificationControl';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const sqlitePath = process.env.SQLITE_PATH
  ? path.resolve(__dirname, process.env.SQLITE_PATH)
  : path.resolve(__dirname, 'data', 'app.db');

fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
const rawDb = new DatabaseSync(sqlitePath);
rawDb.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

function createSqliteD1Adapter(sqlite: DatabaseSync): DbAdapter {
  const wrapStmt = (sql: string, boundValues: SQLInputValue[] = []): DbStatement & { _exec: () => unknown } => ({
    bind(...values: unknown[]) {
      const normalized = values.map((v) => (v === undefined ? null : (v as SQLInputValue)));
      return wrapStmt(sql, normalized);
    },
    async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
      const stmt = sqlite.prepare(sql);
      const row = stmt.get(...boundValues) as Record<string, unknown> | undefined;
      if (!row) return null;
      if (colName) return (row[colName] as T) ?? null;
      return row as T;
    },
    async all<T = Record<string, unknown>>() {
      const stmt = sqlite.prepare(sql);
      const rows = stmt.all(...boundValues) as T[];
      return { results: rows };
    },
    async run() {
      const stmt = sqlite.prepare(sql);
      const info = stmt.run(...boundValues);
      return {
        success: true,
        meta: {
          changes: Number(info.changes ?? 0),
          last_row_id: Number(info.lastInsertRowid ?? 0),
        },
      };
    },
    _exec() {
      const stmt = sqlite.prepare(sql);
      return stmt.run(...boundValues);
    },
  });

  return {
    prepare(sql: string) {
      return wrapStmt(sql);
    },
    async batch<T = unknown>(statements: DbStatement[]) {
      const results: unknown[] = [];
      sqlite.exec('BEGIN');
      try {
        for (const s of statements) {
          results.push(await s.run());
        }
        sqlite.exec('COMMIT');
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
      return results as T[];
    },
  };
}

const dbAdapter = createSqliteD1Adapter(rawDb);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Ask Chromium-based browsers (e.g. Android Chrome/Edge/Samsung) to include real model & OS version hints
  app.use((_req, res, next) => {
    res.setHeader(
      'Accept-CH',
      'Sec-CH-UA-Model, Sec-CH-UA-Platform-Version, Sec-CH-UA-Platform, Sec-CH-UA-Mobile'
    );
    next();
  });

  app.all('/api/*', async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const protocol = req.protocol || 'http';
      const host = req.get('host') || 'localhost:3000';
      const targetUrl = `${protocol}://${host}${req.originalUrl}`;

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
        else if (Array.isArray(v)) headers.set(k, v.join(', '));
      }

      let bodyBuffer: Uint8Array | undefined;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        if (chunks.length > 0) {
          bodyBuffer = new Uint8Array(Buffer.concat(chunks));
        }
      }

      const webReq = new Request(targetUrl, {
        method: req.method,
        headers,
        body: bodyBuffer as BodyInit | undefined,
      });

      const webRes = await handleApiRequest(webReq, dbAdapter, {
        SESSION_SECRET: process.env.SESSION_SECRET,
        PASSWORD_VAULT_SECRET: process.env.PASSWORD_VAULT_SECRET,
        VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
        VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
        VAPID_SUBJECT: process.env.VAPID_SUBJECT,
        FONNTE_TOKEN: process.env.FONNTE_TOKEN,
        ADMIN_BOOTSTRAP_USERNAME: process.env.ADMIN_BOOTSTRAP_USERNAME,
        ADMIN_BOOTSTRAP_PASSWORD: process.env.ADMIN_BOOTSTRAP_PASSWORD,
      });

      res.status(webRes.status);
      webRes.headers.forEach((val, key) => {
        res.setHeader(key, val);
      });
      const arrBuf = await webRes.arrayBuffer();
      res.send(Buffer.from(arrBuf));
    } catch (err) {
      console.error('API Error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Terjadi kesalahan server.' });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrEnabled = process.env.DISABLE_HMR !== 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrEnabled ? { server: httpServer } : false,
        ws: hmrEnabled ? { server: httpServer } : false,
      },
      appType: 'spa',
    });
    if (!hmrEnabled) {
      app.get('/@vite/client', async (req, res, next) => {
        try {
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed?.code) {
            return next();
          }
          const patched = transformed.code
            .replace('await wsTransport.connect(handlers);', 'return;')
            .replace('wsTransport.send(data);', 'return;');
          res.status(200);
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.send(patched);
        } catch (err) {
          next(err);
        }
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const indexPath = path.join(distPath, 'index.html');
    const defaultOrigin = 'https://pegawaiman.web.id';
    app.use(express.static(distPath, { index: false }));
    app.get('*', (req, res) => {
      try {
        const rawHost = req.get('host') || 'localhost:3000';
        const isLocal = rawHost.startsWith('localhost') || rawHost.startsWith('127.0.0.1');
        const proto = isLocal ? req.protocol || 'http' : 'https';
        const targetOrigin = `${proto}://${rawHost}`;
        const html = fs.readFileSync(indexPath, 'utf-8');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(targetOrigin === defaultOrigin ? html : html.replaceAll(defaultOrigin, targetOrigin));
      } catch {
        res.sendFile(indexPath);
      }
    });
  }

  const PORT = 3000;
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`APP PEGAWAI running on http://localhost:${PORT} (SQLite: ${sqlitePath})`);
  });

  setInterval(() => {
    ensureSchema(dbAdapter)
      .then(() =>
        processDueScheduledNotifications(dbAdapter, {
          VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
          VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
          VAPID_SUBJECT: process.env.VAPID_SUBJECT,
        })
      )
      .catch(() => {});
  }, 60_000);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
