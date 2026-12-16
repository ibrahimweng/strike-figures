/* The tool's server, set up from the environment: Vercel's project settings
   in production, .env.local when running it on your computer. The files in
   api/ hand each request to one of these. */
import { createAuth, parseAllowed, workosProvider } from './auth.js';
import { ensureSchema, isOnTeam, neonSql, ping, upsertMember, type Sql } from './db.js';
import { createPlan } from './plan.js';
import { createRemind, remindLastRun } from './remind.js';
import { createTeam } from './team.js';

export type Env = Record<string, string | undefined>;
export type Handler = (req: Request) => Response | Promise<Response>;

/** Vercel's Neon connection may carry a prefix; take the first that is set. */
const DB_VARS = ['DATABASE_URL', 'POSTGRES_URL', 'DATABASE_DATABASE_URL', 'DATABASE_POSTGRES_URL'];

/** The names of the settings sign-in needs that this server can't see (never their values). */
export function missingSettings(env: Env): string[] {
  const out: string[] = [];
  if (!env.WORKOS_CLIENT_ID && !env.VITE_WORKOS_CLIENT_ID) out.push('VITE_WORKOS_CLIENT_ID');
  if (!env.WORKOS_API_KEY) out.push('WORKOS_API_KEY');
  if (!env.WORKOS_COOKIE_PASSWORD) out.push('WORKOS_COOKIE_PASSWORD');
  else if (env.WORKOS_COOKIE_PASSWORD.length < 32) out.push('WORKOS_COOKIE_PASSWORD (needs 32 or more characters)');
  if (!parseAllowed(env.ALLOWED_EMAILS).length) out.push('ALLOWED_EMAILS');
  return out;
}

export function makeServer(raw0: Env, opts: { devOpen?: boolean; sql?: Sql } = {}) {
  /* a value pasted with a space or a new line at either end still works */
  const env: Env = Object.fromEntries(Object.entries(raw0).map(([k, v]) => [k, v?.trim() || undefined]));
  const url = DB_VARS.map(k => env[k]).find(Boolean);
  /* a malformed address leaves the database off rather than breaking sign-in */
  let raw: Sql | null = opts.sql ?? null;
  try {
    raw ??= url ? neonSql(url) : null;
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
  const owners = parseAllowed(env.ALLOWED_EMAILS);
  const auth = createAuth({
    provider,
    allowed: owners,
    isMember: db ? async email => isOnTeam(await db(), email) : undefined,
    onMember: db ? async u => upsertMember(await db(), u) : undefined,
    database: async () => (db ? ping(await db()) : 'missing'),
    devOpen: !!opts.devOpen,
    missing: missingSettings(env),
    environment: env.VERCEL_ENV,
    /* reminders: whether email and the 5-minute timer are set up, and when the timer last ran */
    extra: async () => ({
      reminders: {
        email: env.RESEND_API_KEY && env.REMIND_FROM ? 'on' : 'not set up (RESEND_API_KEY, REMIND_FROM)',
        timer: (env.CRON_SECRET?.length ?? 0) >= 16 ? 'on' : 'not set up (CRON_SECRET)',
        lastRun: db ? await remindLastRun(await db()) : null,
      },
    }),
  });
  const team = createTeam({ auth, owners, db, provider });
  const plan = createPlan({ auth, db });
  const remind = createRemind({ auth, db, env, owners });
  const routes: Record<string, Handler> = {
    '/login': auth.login,
    '/callback': auth.callback,
    '/logout': auth.logout,
    '/api/me': auth.me,
    '/api/health': () => auth.health(),
    '/api/team': team.handle,
    '/api/plan': plan.handle,
    '/api/image': plan.image,
    '/api/prefs': remind.prefs,
    '/api/push': remind.push,
    '/api/remind': remind.remind,
  };
  return { auth, team, plan, remind, db, routes };
}

let server: ReturnType<typeof makeServer> | null = null;

/** The server for Vercel, made once per function instance from its environment. */
export function vercel() {
  server ??= makeServer(process.env);
  return server;
}
