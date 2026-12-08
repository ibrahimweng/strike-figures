/* The tool's server, set up from the environment: Vercel's project settings
   in production, .env.local when running it on your computer. The files in
   api/ hand each request to one of these. */
import { createAuth, parseAllowed, workosProvider } from './auth.js';
import { ensureSchema, neonSql, ping, upsertMember, type Sql } from './db.js';

export type Env = Record<string, string | undefined>;
export type Handler = (req: Request) => Response | Promise<Response>;

/** Vercel's Neon connection may carry a prefix; take the first that is set. */
const DB_VARS = ['DATABASE_URL', 'POSTGRES_URL', 'DATABASE_DATABASE_URL', 'DATABASE_POSTGRES_URL'];

export function makeServer(env: Env, opts: { devOpen?: boolean } = {}) {
  const url = DB_VARS.map(k => env[k]).find(Boolean);
  /* a malformed address leaves the database off rather than breaking sign-in */
  let raw: Sql | null = null;
  try {
    raw = url ? neonSql(url) : null;
  } catch {
    raw = null;
  }
  let ready: Promise<void> | null = null;
  /** the database, with its tables made the first time */
  const conn = raw;
  const db = conn
    ? async (): Promise<Sql> => {
        ready ??= ensureSchema(conn).catch(e => {
          ready = null;
          throw e;
        });
        await ready;
        return conn;
      }
    : null;
  const provider = workosProvider({ clientId: env.WORKOS_CLIENT_ID || env.VITE_WORKOS_CLIENT_ID, apiKey: env.WORKOS_API_KEY, cookiePassword: env.WORKOS_COOKIE_PASSWORD });
  const auth = createAuth({
    provider,
    allowed: parseAllowed(env.ALLOWED_EMAILS),
    onMember: db ? async u => upsertMember(await db(), u) : undefined,
    database: async () => (db ? ping(await db()) : 'missing'),
    devOpen: !!opts.devOpen,
  });
  const routes: Record<string, Handler> = {
    '/login': auth.login,
    '/callback': auth.callback,
    '/logout': auth.logout,
    '/api/me': auth.me,
    '/api/health': () => auth.health(),
  };
  return { auth, db, routes };
}

let server: ReturnType<typeof makeServer> | null = null;

/** The server for Vercel, made once per function instance from its environment. */
export function vercel() {
  server ??= makeServer(process.env);
  return server;
}
