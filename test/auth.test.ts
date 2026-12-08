import { describe, expect, it, vi } from 'vitest';
import { createAuth, isAllowed, parseAllowed, workosProvider, type AuthProvider, type AuthUser, type Check, type Refresh } from '../server/auth';

const ann: AuthUser = { id: 'user_1', email: 'ann@strike.money', verified: true, name: 'Ann Lee', picture: null };
const eve: AuthUser = { id: 'user_2', email: 'eve@elsewhere.com', verified: true, name: 'Eve', picture: null };

/** A stand-in for WorkOS: sessions are "<email>|<state>" where state is ok, expired or bad. */
function fake(over: Partial<AuthProvider> = {}): AuthProvider {
  const people: Record<string, AuthUser> = { [ann.email]: ann, [eve.email]: eve, 'new@strike.money': { ...ann, email: 'new@strike.money', verified: false } };
  return {
    signInUrl: ({ redirectUri, state }) => `https://auth.example/authorize?redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}`,
    exchange: async code => {
      const user = people[code];
      if (!user) throw new Error('bad code');
      return { user, session: `${code}|ok` };
    },
    check: async (s): Promise<Check> => {
      const [email, state] = s.split('|');
      const user = people[email!];
      if (!user || state === 'bad') return { ok: false, expired: false };
      if (state !== 'ok') return { ok: false, expired: true };
      return { ok: true, user };
    },
    refresh: async (s): Promise<Refresh> => {
      const [email, state] = s.split('|');
      if (state === 'expired') return { ok: true, user: people[email!]!, session: `${email}|ok` };
      return { ok: false, retry: state === 'busy' };
    },
    logoutUrl: async (_s, returnTo) => `https://auth.example/logout?return_to=${encodeURIComponent(returnTo)}`,
    endSessions: async () => undefined,
    ...over,
  };
}

const req = (path: string, o: { cookie?: string; method?: string } = {}) =>
  new Request(`https://figures.example${path}`, { method: o.method ?? 'GET', headers: o.cookie ? { cookie: o.cookie } : {} });
const cookies = (r: Response) => r.headers.getSetCookie();
const sessionCookie = (r: Response) => cookies(r).find(c => c.startsWith('wos-session='));

describe('team list', () => {
  it('reads emails and domains split any way', () => {
    expect(parseAllowed(' Ann@Strike.money, @strike.money\nbob@x.com;  example.org ')).toEqual(['ann@strike.money', '@strike.money', 'bob@x.com', 'example.org']);
    expect(parseAllowed(undefined)).toEqual([]);
  });

  it('lets in exact emails, whole domains and nobody else', () => {
    const list = parseAllowed('@strike.money, bob@x.com, example.org');
    expect(isAllowed(ann, list)).toBe(true);
    expect(isAllowed({ email: 'BOB@x.com', verified: true }, list)).toBe(true);
    expect(isAllowed({ email: 'sue@example.org', verified: true }, list)).toBe(true);
    expect(isAllowed(eve, list)).toBe(false);
    expect(isAllowed({ email: 'ann@strike.money.evil.com', verified: true }, list)).toBe(false);
    expect(isAllowed({ email: 'ann@notstrike.money', verified: true }, list)).toBe(false);
  });

  it('needs a confirmed email, and an empty list lets in nobody', () => {
    expect(isAllowed({ ...ann, verified: false }, ['@strike.money'])).toBe(false);
    expect(isAllowed(ann, [])).toBe(false);
  });
});

describe('sign-in', () => {
  const allowed = ['@strike.money'];

  it('sends people to WorkOS with a one-time state cookie', () => {
    const auth = createAuth({ provider: fake(), allowed });
    const r = auth.login(req('/login?to=patterns'));
    expect(r.status).toBe(302);
    const to = new URL(r.headers.get('location')!);
    expect(to.searchParams.get('redirect_uri')).toBe('https://figures.example/callback');
    const state = cookies(r).find(c => c.startsWith('wos-state='))!;
    expect(state).toMatch(/HttpOnly/);
    expect(state).toMatch(/Secure/);
    expect(decodeURIComponent(state.split(';')[0]!.split('=')[1]!)).toBe(`${to.searchParams.get('state')}.patterns`);
  });

  it('turns away a callback whose state does not match', async () => {
    const auth = createAuth({ provider: fake(), allowed });
    const r = await auth.callback(req('/callback?code=ann@strike.money&state=abc', { cookie: 'wos-state=xyz' }));
    expect(r.status).toBe(400);
    expect(sessionCookie(r)).toBeUndefined();
    const none = await auth.callback(req('/callback?code=ann@strike.money&state=abc'));
    expect(none.status).toBe(400);
  });

  it('signs a member in, records them and goes back where they were', async () => {
    const onMember = vi.fn(async () => undefined);
    const auth = createAuth({ provider: fake(), allowed, onMember });
    const r = await auth.callback(req('/callback?code=ann@strike.money&state=abc', { cookie: 'wos-state=abc.patterns' }));
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('/#patterns');
    expect(sessionCookie(r)).toMatch(/^wos-session=ann%40strike.money%7Cok; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/);
    expect(cookies(r).find(c => c.startsWith('wos-state='))).toMatch(/Max-Age=0/);
    expect(onMember).toHaveBeenCalledWith(ann);
  });

  it('still signs in when the members list fails, and never records outsiders', async () => {
    const onMember = vi.fn(async () => {
      throw new Error('database down');
    });
    const auth = createAuth({ provider: fake(), allowed, onMember });
    const r = await auth.callback(req('/callback?code=ann@strike.money&state=abc', { cookie: 'wos-state=abc' }));
    expect(r.headers.get('location')).toBe('/#gallery');
    expect(sessionCookie(r)).toBeTruthy();
    onMember.mockClear();
    await auth.callback(req('/callback?code=eve@elsewhere.com&state=abc', { cookie: 'wos-state=abc' }));
    expect(onMember).not.toHaveBeenCalled();
  });

  it('shows a page when WorkOS refuses the code', async () => {
    const auth = createAuth({ provider: fake(), allowed });
    const r = await auth.callback(req('/callback?code=nobody&state=abc', { cookie: 'wos-state=abc' }));
    expect(r.status).toBe(400);
    expect(r.headers.get('content-type')).toMatch(/text\/html/);
    expect(sessionCookie(r)).toBeUndefined();
  });
});

describe('who is signed in', () => {
  const allowed = ['@strike.money'];
  const me = (cookie?: string, provider: AuthProvider | null = fake()) => createAuth({ provider, allowed }).me(req('/api/me', { cookie }));

  it('answers 200 for a member, never cached', async () => {
    const r = await me('wos-session=ann%40strike.money%7Cok');
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(await r.json()).toEqual({ user: { email: 'ann@strike.money', name: 'Ann Lee', picture: null }, owner: true });
  });

  it('answers 401 with no cookie, and clears a broken one', async () => {
    expect((await me()).status).toBe(401);
    const r = await me('wos-session=ann%40strike.money%7Cbad');
    expect(r.status).toBe(401);
    expect(sessionCookie(r)).toMatch(/Max-Age=0/);
  });

  it('answers 403 for someone not on the team list, or with an unconfirmed email', async () => {
    const r = await me('wos-session=eve%40elsewhere.com%7Cok');
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ error: 'not-on-team', user: { email: 'eve@elsewhere.com' } });
    const u = await me('wos-session=new%40strike.money%7Cok');
    expect(u.status).toBe(403);
    expect(await u.json()).toMatchObject({ verified: false });
  });

  it('refreshes an expired session and hands back the new cookie', async () => {
    const r = await me('wos-session=ann%40strike.money%7Cexpired');
    expect(r.status).toBe(200);
    expect(sessionCookie(r)).toMatch(/^wos-session=ann%40strike.money%7Cok;/);
  });

  it('signs out a session that can no longer refresh, but keeps it through a WorkOS hiccup', async () => {
    const gone = await me('wos-session=ann%40strike.money%7Cdone');
    expect(gone.status).toBe(401);
    expect(sessionCookie(gone)).toMatch(/Max-Age=0/);
    const busy = await me('wos-session=ann%40strike.money%7Cbusy');
    expect(busy.status).toBe(503);
    expect(sessionCookie(busy)).toBeUndefined();
    const down = await me('wos-session=ann%40strike.money%7Cok', fake({ check: async () => Promise.reject(new Error('network')) }));
    expect(down.status).toBe(503);
  });

  it('is closed when sign-in is not set up, and open only for local development', async () => {
    const off = await me(undefined, null);
    expect(off.status).toBe(503);
    expect(await off.json()).toEqual({ error: 'not-configured' });
    expect(createAuth({ provider: null, allowed }).login(req('/login')).status).toBe(503);
    const local = await createAuth({ provider: null, allowed: [], devOpen: true }).me(req('/api/me'));
    expect(await local.json()).toEqual({ user: null, local: true });
  });

  it('lets nobody in when the team list is empty', async () => {
    const r = await createAuth({ provider: fake(), allowed: [] }).me(req('/api/me', { cookie: 'wos-session=ann%40strike.money%7Cok' }));
    expect(r.status).toBe(403);
  });

  it('gives the APIs behind sign-in the member or the answer to send', async () => {
    const auth = createAuth({ provider: fake(), allowed });
    const ok = await auth.member(req('/api/x', { cookie: 'wos-session=ann%40strike.money%7Cok' }));
    expect(ok).not.toBeInstanceOf(Response);
    expect((ok as { user: AuthUser }).user.email).toBe('ann@strike.money');
    expect(((await auth.member(req('/api/x'))) as Response).status).toBe(401);
    expect(((await auth.member(req('/api/x', { cookie: 'wos-session=eve%40elsewhere.com%7Cok' }))) as Response).status).toBe(403);
  });
});

describe('sign out and health', () => {
  it('ends the WorkOS session on POST and clears the cookie', async () => {
    const auth = createAuth({ provider: fake(), allowed: ['@strike.money'] });
    const r = await auth.logout(req('/logout', { method: 'POST', cookie: 'wos-session=ann%40strike.money%7Cok' }));
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe(`https://auth.example/logout?return_to=${encodeURIComponent('https://figures.example/')}`);
    expect(sessionCookie(r)).toMatch(/Max-Age=0/);
    const get = await auth.logout(req('/logout', { cookie: 'wos-session=ann%40strike.money%7Cok' }));
    expect(get.headers.get('location')).toBe('/');
    expect(sessionCookie(get)).toBeUndefined();
  });

  it('says what is set up, never the values', async () => {
    const r = await createAuth({ provider: fake(), allowed: ['@strike.money'], database: async () => 'ok' }).health();
    expect(await r.json()).toEqual({ signIn: 'on', teamList: true, database: 'ok' });
    const none = await createAuth({ provider: null, allowed: [] }).health();
    expect(await none.json()).toEqual({ signIn: 'missing', teamList: false, database: 'missing' });
  });

  it('needs every WorkOS value and a long enough cookie password', () => {
    expect(workosProvider({ clientId: 'client_1', apiKey: 'sk_test_1', cookiePassword: 'short' })).toBeNull();
    expect(workosProvider({ clientId: 'client_1', cookiePassword: 'x'.repeat(32) })).toBeNull();
    expect(workosProvider({ clientId: 'client_1', apiKey: 'sk_test_1', cookiePassword: 'x'.repeat(32) })).not.toBeNull();
  });

  it('builds the WorkOS sign-in address locally', () => {
    const p = workosProvider({ clientId: 'client_1', apiKey: 'sk_test_1', cookiePassword: 'x'.repeat(32) })!;
    const u = new URL(p.signInUrl({ redirectUri: 'https://figures.example/callback', state: 'abc' }));
    expect(u.hostname).toBe('api.workos.com');
    expect(u.searchParams.get('client_id')).toBe('client_1');
    expect(u.searchParams.get('provider')).toBe('authkit');
    expect(u.searchParams.get('state')).toBe('abc');
    expect(u.searchParams.get('redirect_uri')).toBe('https://figures.example/callback');
  });

  it('treats a cookie it cannot open as signed out', async () => {
    const p = workosProvider({ clientId: 'client_1', apiKey: 'sk_test_1', cookiePassword: 'x'.repeat(32) })!;
    expect(await p.check('not-a-sealed-session')).toEqual({ ok: false, expired: false });
  });
});
