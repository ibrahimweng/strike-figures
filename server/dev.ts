/* The same server inside `npm run dev` and `npm run preview`, so sign-in
   works on your computer the way it does on Vercel. With no WorkOS keys in
   .env.local, sign-in is off and everything is open (local only). */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect, Plugin } from 'vite';
import type { Sql } from './db.js';
import { makeServer, type Env } from './routes.js';

/* STRIKE_LOCAL_DB=memory: a throwaway database in memory, to try the calendar on your computer without Neon */
function memoryDb(): Sql {
  let pg: Promise<{ query: (t: string, p: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> }> | null = null;
  return async (text, params = []) => {
    pg ??= import('@electric-sql/pglite').then(m => new m.PGlite());
    return (await (await pg).query(text, params)).rows;
  };
}

export function strikeServer(env: Env): Plugin {
  const { routes } = makeServer(env, { devOpen: true, ...(env.STRIKE_LOCAL_DB === 'memory' ? { sql: memoryDb() } : {}) });
  const mount = (use: Connect.Server['use']) =>
    use(async (req: IncomingMessage, res: ServerResponse, next: (e?: unknown) => void) => {
      const path = (req.url ?? '/').split('?')[0]!.replace(/\/+$/, '') || '/';
      const handler = routes[path] ?? routes[path.replace(/^\/api\/auth\//, '/')];
      if (!handler) return next();
      try {
        await send(res, await handler(await toRequest(req)));
      } catch (e) {
        next(e);
      }
    });
  return {
    name: 'strike-server',
    configureServer: s => void mount(s.middlewares.use.bind(s.middlewares)),
    configurePreviewServer: s => void mount(s.middlewares.use.bind(s.middlewares)),
  };
}

async function toRequest(req: IncomingMessage): Promise<Request> {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) for (const x of v) headers.append(k, x);
    else if (v != null) headers.set(k, v);
  }
  const method = req.method ?? 'GET';
  let body: ArrayBuffer | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const all = Buffer.concat(chunks);
    body = all.buffer.slice(all.byteOffset, all.byteOffset + all.byteLength) as ArrayBuffer;
  }
  return new Request(`http://${req.headers.host ?? 'localhost'}${req.url ?? '/'}`, { method, headers, body });
}

async function send(res: ServerResponse, r: Response) {
  res.statusCode = r.status;
  r.headers.forEach((v, k) => k !== 'set-cookie' && res.setHeader(k, v));
  const cookies = r.headers.getSetCookie();
  if (cookies.length) res.setHeader('set-cookie', cookies);
  res.end(Buffer.from(await r.arrayBuffer()));
}
