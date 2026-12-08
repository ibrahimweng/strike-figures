/* The Team page's server: who may open the tool besides the owners.
   Only owners (ALLOWED_EMAILS, set in Vercel) can see or change the list;
   owners themselves can't be removed here. Taking someone off the list
   shuts them out on their next request and ends their WorkOS sessions. */
import { isAllowed, type Auth, type AuthProvider } from './auth.js';
import { addToTeam, listTeam, removeFromTeam, teamLog, workosIdOf, type Sql } from './db.js';
import { json, originOf } from './http.js';

export interface TeamDeps {
  auth: Auth;
  /** the owners, from ALLOWED_EMAILS */
  owners: string[];
  db: (() => Promise<Sql>) | null;
  provider: AuthProvider | null;
}

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

export const cleanEmail = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && EMAIL.test(e) ? e : null;
};

/** A change must come from the tool's own pages: same address, sent as JSON. */
function sameSite(req: Request): boolean {
  const origin = req.headers.get('origin');
  return !!origin && origin === originOf(req) && (req.headers.get('content-type') ?? '').startsWith('application/json');
}

export function createTeam(deps: TeamDeps) {
  const { auth, owners, db, provider } = deps;

  /** The signed-in owner, or the answer to send instead. */
  async function owner(req: Request): Promise<{ actor: string; cookies: string[] } | Response> {
    const m = await auth.member(req);
    if (m instanceof Response) return m;
    if (!m.owner) return json({ error: 'owners-only' }, 403, m.cookies);
    if (!db) return json({ error: 'no-database' }, 503, m.cookies);
    return { actor: m.user?.email ?? 'local', cookies: m.cookies };
  }

  async function view(sql: Sql) {
    return { owners, members: await listTeam(sql), log: await teamLog(sql) };
  }

  return {
    /** /api/team: GET the list, POST {email} to add, DELETE {email} to remove */
    async handle(req: Request): Promise<Response> {
      if (req.method !== 'GET' && req.method !== 'POST' && req.method !== 'DELETE') return json({ error: 'method' }, 405);
      if (req.method !== 'GET' && !sameSite(req)) return json({ error: 'cross-site' }, 403);
      const o = await owner(req);
      if (o instanceof Response) return o;
      let sql: Sql;
      try {
        sql = await db!();
      } catch {
        return json({ error: 'database' }, 503, o.cookies);
      }
      if (req.method === 'GET') return json(await view(sql), 200, o.cookies);

      const body = (await req.json().catch(() => null)) as { email?: unknown } | null;
      const email = cleanEmail(body?.email);
      if (!email) return json({ error: 'bad-email' }, 400, o.cookies);
      const isOwner = isAllowed({ email, verified: true }, owners);

      if (req.method === 'POST') {
        if (isOwner) return json({ error: 'already-owner', ...(await view(sql)) }, 409, o.cookies);
        const added = await addToTeam(sql, email, o.actor);
        return json({ done: added ? 'added' : 'already', ...(await view(sql)) }, 200, o.cookies);
      }

      /* DELETE: owners are set in Vercel and never removed here */
      if (isOwner) return json({ error: 'owner', ...(await view(sql)) }, 409, o.cookies);
      const removed = await removeFromTeam(sql, email, o.actor);
      /* the list check already shuts them out; this signs them out of WorkOS too */
      let signedOut = false;
      if (removed && provider) {
        const id = await workosIdOf(sql, email).catch(() => null);
        if (id) signedOut = await provider.endSessions(id).then(() => true, () => false);
      }
      return json({ done: removed ? 'removed' : 'not-there', signedOut, ...(await view(sql)) }, 200, o.cookies);
    },
  };
}
