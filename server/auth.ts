/* Sign-in for the tool: WorkOS AuthKit with a sealed, script-proof session
   cookie. Everything but the Skill page needs a signed-in team member; who
   counts as one is the ALLOWED_EMAILS list. Built on a small provider
   interface, so the tests can run it without WorkOS. */
import { WorkOS } from '@workos-inc/node';
import { cookie, cookiesOf, isSecure, json, originOf, page, redirect } from './http.js';

export const SESSION_COOKIE = 'wos-session';
export const STATE_COOKIE = 'wos-state';
/** a signed-in browser stays signed in this long without use; each refresh starts it again */
const SESSION_AGE = 60 * 60 * 24 * 30;
const STATE_AGE = 60 * 10;

export interface AuthUser {
  id: string;
  email: string;
  /** the person's email is confirmed, by WorkOS or by their Google or Microsoft account */
  verified: boolean;
  name: string;
  picture: string | null;
}

export type Check = { ok: true; user: AuthUser } | { ok: false; expired: boolean };
export type Refresh = { ok: true; user: AuthUser; session: string } | { ok: false; retry: boolean };

/** What the sign-in needs from WorkOS (or from a stand-in, in the tests). */
export interface AuthProvider {
  signInUrl(o: { redirectUri: string; state: string }): string;
  exchange(code: string): Promise<{ user: AuthUser; session: string }>;
  check(session: string): Promise<Check>;
  refresh(session: string): Promise<Refresh>;
  logoutUrl(session: string, returnTo: string): Promise<string | null>;
  /** sign someone out everywhere (when they are taken off the team) */
  endSessions(userId: string): Promise<void>;
}

export interface AuthEnv {
  clientId?: string;
  apiKey?: string;
  cookiePassword?: string;
}

/** Why WorkOS turned a sign-in down, in words the owner can act on. Only WorkOS's short code is shown, never a key. */
export function refusal(e: unknown): { code: string; title: string; text: string } {
  const x = (e ?? {}) as { status?: unknown; error?: unknown; code?: unknown };
  const code = String(x.error ?? x.code ?? x.status ?? 'unknown').replace(/[^\w.-]/g, '').slice(0, 60) || 'unknown';
  if (code === 'invalid_grant')
    return { code, title: 'That sign-in link has run out', text: 'Sign-in links work once, for a few minutes. Start again and it will work.' };
  if (code === 'email_verification_required')
    return { code, title: 'Confirm your email first', text: 'WorkOS sent you a code by email. Confirm it, then sign in again.' };
  if (x.status === 401)
    return { code: 'api-key', title: 'Sign-in isn’t set up right', text: 'WorkOS didn’t accept the API key. In Vercel, WORKOS_API_KEY must be the secret key (sk_test_…) from the same WorkOS environment as the Client ID. Paste it again, then redeploy.' };
  if (code === 'invalid_client' || code === 'unauthorized_client')
    return { code, title: 'Sign-in isn’t set up right', text: 'The Client ID and the API key don’t belong together. In Vercel, VITE_WORKOS_CLIENT_ID and WORKOS_API_KEY must both come from the same WorkOS environment (Staging). Fix one, then redeploy.' };
  return { code, title: 'Sign-in didn’t go through', text: 'WorkOS didn’t accept that sign-in. Start again; if it happens again, send a screenshot of this page.' };
}

/** The WorkOS provider, or null when sign-in isn't set up (a missing value or a short cookie password). */
export function workosProvider(env: AuthEnv): AuthProvider | null {
  const { clientId, apiKey, cookiePassword } = env;
  if (!clientId || !apiKey || !cookiePassword || cookiePassword.length < 32) return null;
  const workos = new WorkOS(apiKey, { clientId });
  const um = workos.userManagement;
  const load = (sessionData: string) => um.loadSealedSession({ sessionData, cookiePassword });
  return {
    signInUrl: ({ redirectUri, state }) => um.getAuthorizationUrl({ provider: 'authkit', redirectUri, clientId, state }),
    async exchange(code) {
      const r = await um.authenticateWithCode({ clientId, code, session: { sealSession: true, cookiePassword } });
      if (!r.sealedSession) throw new Error('WorkOS returned no session');
      return { user: toUser(r.user), session: r.sealedSession };
    },
    async check(session) {
      const r = await load(session).authenticate();
      if (r.authenticated) return { ok: true, user: toUser(r.user) };
      return { ok: false, expired: r.reason === 'invalid_jwt' };
    },
    async refresh(session) {
      const r = await load(session).refresh();
      if (r.authenticated && r.sealedSession) return { ok: true, user: toUser(r.user), session: r.sealedSession };
      return { ok: false, retry: !r.authenticated && r.retryable };
    },
    async logoutUrl(session, returnTo) {
      try {
        return await load(session).getLogoutUrl({ returnTo });
      } catch {
        return null;
      }
    },
    async endSessions(userId) {
      const sessions = await (await um.listSessions(userId)).autoPagination();
      for (const s of sessions) if (s.status === 'active') await um.revokeSession({ sessionId: s.id });
    },
  };
}

interface WorkOSUser {
  id: string;
  email: string;
  emailVerified: boolean;
  firstName: string | null;
  lastName: string | null;
  profilePictureUrl: string | null;
}

const toUser = (u: WorkOSUser): AuthUser => ({
  id: u.id,
  email: u.email.toLowerCase(),
  verified: u.emailVerified,
  name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.email.split('@')[0]!,
  picture: u.profilePictureUrl,
});

/** ALLOWED_EMAILS: emails or whole domains, split by commas, spaces or new lines. "@strike.money" or "strike.money" lets in everyone with that address. */
export function parseAllowed(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(/[\s,;]+/)
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isAllowed(user: Pick<AuthUser, 'email' | 'verified'>, allowed: string[]): boolean {
  if (!user.verified) return false;
  const email = user.email.toLowerCase();
  return allowed.some(a => {
    if (a === '*') return true;
    if (a.startsWith('@')) return email.endsWith(a);
    if (a.includes('@')) return email === a;
    return email.endsWith(`@${a}`);
  });
}

export interface AuthDeps {
  provider: AuthProvider | null;
  /** the owners (ALLOWED_EMAILS): always in, and they manage the team */
  allowed: string[];
  /** whether someone is on the team list (the Team page), asked on every request so a removal takes effect at once */
  isMember?: (email: string) => Promise<boolean>;
  /** called once a team member signs in (to keep the members list); a failure never blocks the sign-in */
  onMember?: (user: AuthUser) => Promise<void>;
  /** whether the database answers, for the health check */
  database?: () => Promise<'ok' | 'missing' | 'error'>;
  /** local development without WorkOS: everything is open (never on Vercel) */
  devOpen?: boolean;
  /** for the health check: the names of settings this server can't see (never their values), and where it runs */
  missing?: string[];
  /** more of what's set up, for the health page (never values) */
  extra?: () => Promise<Record<string, unknown>>;
  environment?: string;
}

type Who =
  | { kind: 'in'; user: AuthUser; owner: boolean; cookies: string[] }
  | { kind: 'denied'; user: AuthUser; cookies: string[] }
  | { kind: 'out'; cookies: string[] }
  | { kind: 'busy' }
  | { kind: 'local' }
  | { kind: 'off' };

/** The modes a sign-in may come back to (the hash after it). */
const BACK_TO = /^[a-z]{1,20}$/;

export function createAuth(deps: AuthDeps) {
  const { provider, allowed } = deps;
  const secure = (req: Request) => isSecure(req);
  const setSession = (req: Request, value: string) => cookie(SESSION_COOKIE, value, { maxAge: SESSION_AGE, secure: secure(req) });
  const clearSession = (req: Request) => cookie(SESSION_COOKIE, '', { maxAge: 0, secure: secure(req) });

  /** owner (in ALLOWED_EMAILS), member (on the Team page's list), none, or the list couldn't be read */
  async function accessOf(user: AuthUser): Promise<'owner' | 'member' | 'none' | 'error'> {
    if (isAllowed(user, allowed)) return 'owner';
    if (!user.verified || !deps.isMember) return 'none';
    try {
      return (await deps.isMember(user.email)) ? 'member' : 'none';
    } catch {
      return 'error';
    }
  }

  async function who(req: Request): Promise<Who> {
    if (!provider) return deps.devOpen ? { kind: 'local' } : { kind: 'off' };
    const session = cookiesOf(req)[SESSION_COOKIE];
    if (!session) return { kind: 'out', cookies: [] };
    let user: AuthUser;
    let cookies: string[] = [];
    try {
      const c = await provider.check(session);
      if (c.ok) user = c.user;
      else if (!c.expired) return { kind: 'out', cookies: [clearSession(req)] };
      else {
        /* the short-lived access token ran out: trade the refresh token for a new one */
        const r = await provider.refresh(session);
        if (!r.ok) return r.retry ? { kind: 'busy' } : { kind: 'out', cookies: [clearSession(req)] };
        user = r.user;
        cookies = [setSession(req, r.session)];
      }
    } catch {
      return { kind: 'busy' };
    }
    const access = await accessOf(user);
    if (access === 'error') return { kind: 'busy' };
    return access === 'none' ? { kind: 'denied', user, cookies } : { kind: 'in', user, owner: access === 'owner', cookies };
  }

  const pub = (u: AuthUser) => ({ email: u.email, name: u.name, picture: u.picture });

  return {
    /** GET /login: off to the WorkOS sign-in page */
    login(req: Request): Response {
      if (!provider) return deps.devOpen ? redirect('/#gallery') : notSetUp();
      const to = new URL(req.url).searchParams.get('to') ?? '';
      const state = randomState();
      const value = BACK_TO.test(to) ? `${state}.${to}` : state;
      return redirect(provider.signInUrl({ redirectUri: `${originOf(req)}/callback`, state }), [cookie(STATE_COOKIE, value, { maxAge: STATE_AGE, secure: secure(req) })]);
    },

    /** GET /callback: WorkOS sends people back here with a one-time code */
    async callback(req: Request): Promise<Response> {
      if (!provider) return deps.devOpen ? redirect('/#gallery') : notSetUp();
      const q = new URL(req.url).searchParams;
      const clearState = cookie(STATE_COOKIE, '', { maxAge: 0, secure: secure(req) });
      const [expect, to] = (cookiesOf(req)[STATE_COOKIE] ?? '').split('.');
      const code = q.get('code');
      if (!code || !expect || q.get('state') !== expect)
        return withCookies(page('That sign-in link has run out', 'Sign-in links work once, for ten minutes, in the browser that asked for them. Start again and it will work.', 400, { href: '/login', label: 'Sign in again' }), [clearState]);
      let signed: { user: AuthUser; session: string };
      try {
        signed = await provider.exchange(code);
      } catch (e) {
        const why = refusal(e);
        console.error(`sign-in refused by WorkOS: ${why.code}`);
        return withCookies(page(why.title, `${why.text} (WorkOS: ${why.code})`, 400, { href: '/login', label: 'Sign in again' }), [clearState]);
      }
      const access = await accessOf(signed.user);
      if ((access === 'owner' || access === 'member') && deps.onMember) await deps.onMember(signed.user).catch(() => undefined);
      return redirect(`/#${to && BACK_TO.test(to) ? to : 'gallery'}`, [clearState, setSession(req, signed.session)]);
    },

    /** POST /logout: end the WorkOS session too, then back to the Skill page */
    async logout(req: Request): Promise<Response> {
      if (req.method !== 'POST') return redirect('/');
      const session = cookiesOf(req)[SESSION_COOKIE];
      const out = provider && session ? await provider.logoutUrl(session, `${originOf(req)}/`) : null;
      return redirect(out ?? '/', [clearSession(req)]);
    },

    /** GET /api/me: who is signed in. 200 a member, 401 nobody, 403 signed in but not on the team list, 503 sign-in not set up or busy */
    async me(req: Request): Promise<Response> {
      const w = await who(req);
      switch (w.kind) {
        case 'in':
          return json({ user: pub(w.user), owner: w.owner }, 200, w.cookies);
        case 'denied':
          return json({ error: 'not-on-team', user: pub(w.user), verified: w.user.verified }, 403, w.cookies);
        case 'out':
          return json({ error: 'signed-out' }, 401, w.cookies);
        case 'local':
          return json({ user: null, local: true });
        case 'busy':
          return json({ error: 'busy' }, 503);
        case 'off':
          return json({ error: 'not-configured' }, 503);
      }
    },

    /** For the APIs behind sign-in: the member, or the response to send instead. */
    async member(req: Request): Promise<{ user: AuthUser | null; owner: boolean; cookies: string[] } | Response> {
      const w = await who(req);
      if (w.kind === 'in') return { user: w.user, owner: w.owner, cookies: w.cookies };
      /* local development with sign-in off: the person at the computer runs it */
      if (w.kind === 'local') return { user: null, owner: true, cookies: [] };
      if (w.kind === 'denied') return json({ error: 'not-on-team' }, 403, w.cookies);
      if (w.kind === 'out') return json({ error: 'signed-out' }, 401, w.cookies);
      return json({ error: w.kind === 'busy' ? 'busy' : 'not-configured' }, 503);
    },

    /** GET /api/health: what is set up (never the values) */
    async health(): Promise<Response> {
      const database = deps.database ? await deps.database().catch(() => 'error' as const) : 'missing';
      return json({
        signIn: provider ? 'on' : deps.devOpen ? 'local' : 'missing',
        teamList: allowed.length > 0,
        database,
        ...(deps.missing?.length ? { missing: deps.missing } : {}),
        ...(deps.environment ? { environment: deps.environment } : {}),
        ...(deps.extra ? await deps.extra().catch(() => ({})) : {}),
      });
    },
  };
}

export type Auth = ReturnType<typeof createAuth>;

function randomState(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Buffer.from(b).toString('base64url');
}

const notSetUp = () => page('Sign-in isn’t set up yet', 'This copy of the tool has no WorkOS keys. The Skill page still works.', 503);

function withCookies(res: Response, cookies: string[]): Response {
  for (const c of cookies) res.headers.append('set-cookie', c);
  return res;
}
