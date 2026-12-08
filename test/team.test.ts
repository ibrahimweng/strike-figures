import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it, vi } from 'vitest';
import { createAuth, type AuthProvider, type AuthUser } from '../server/auth';
import { ensureSchema, isOnTeam, upsertMember, type Sql } from '../server/db';
import { cleanEmail, createTeam } from '../server/team';

const people: Record<string, AuthUser> = {};
const person = (email: string, verified = true): AuthUser => (people[email] = { id: `user_${email}`, email, verified, name: email.split('@')[0]!, picture: null });
const owner1 = person('ibrahim@example.com');
const owner2 = person('designer@studio.example');
const sam = person('sam@agency.example');
person('eve@elsewhere.example');
person('unconfirmed@agency.example', false);

/** sessions are "<email>|ok" */
const provider = (ended: string[] = []): AuthProvider => ({
  signInUrl: () => 'https://auth.example/authorize',
  exchange: async code => ({ user: people[code]!, session: `${code}|ok` }),
  check: async s => {
    const u = people[s.split('|')[0]!];
    return u ? { ok: true, user: u } : { ok: false, expired: false };
  },
  refresh: async () => ({ ok: false, retry: false }),
  logoutUrl: async () => null,
  endSessions: async id => void ended.push(id),
});

async function setup(o: { broken?: boolean } = {}) {
  const pg = new PGlite();
  const sql: Sql = async (text, params = []) => {
    if (o.broken) throw new Error('database down');
    return (await pg.query<Record<string, unknown>>(text, params)).rows;
  };
  if (!o.broken) await ensureSchema(sql);
  const ended: string[] = [];
  const p = provider(ended);
  const owners = [owner1.email, owner2.email];
  const db = async () => sql;
  const auth = createAuth({ provider: p, allowed: owners, isMember: async e => isOnTeam(sql, e), onMember: async u => upsertMember(sql, u) });
  const team = createTeam({ auth, owners, db, provider: p });
  const as = (email: string | null, method = 'GET', body?: unknown, headers: Record<string, string> = {}) =>
    new Request('https://figures.example/api/team', {
      method,
      headers: {
        ...(email ? { cookie: `wos-session=${encodeURIComponent(`${email}|ok`)}` } : {}),
        ...(method === 'GET' ? {} : { origin: 'https://figures.example', 'content-type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const me = (email: string) => auth.me(new Request('https://figures.example/api/me', { headers: { cookie: `wos-session=${encodeURIComponent(`${email}|ok`)}` } }));
  return { sql, auth, team, as, me, ended };
}

describe('the team list', () => {
  it('lets an owner add someone, who can then open the tool', async () => {
    const { team, as, me } = await setup();
    expect((await me(sam.email)).status).toBe(403);
    const r = await team.handle(as(owner1.email, 'POST', { email: '  Sam@Agency.example ' }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.done).toBe('added');
    expect(body.members.map((m: { email: string }) => m.email)).toEqual(['sam@agency.example']);
    expect(body.members[0].addedBy).toBe(owner1.email);
    expect(body.log[0]).toMatchObject({ actor: owner1.email, action: 'add', email: 'sam@agency.example' });
    const in_ = await me(sam.email);
    expect(in_.status).toBe(200);
    expect(await in_.json()).toMatchObject({ owner: false });
  });

  it('shuts a removed person out at once and ends their WorkOS sessions', async () => {
    const { team, as, me, ended, auth } = await setup();
    await team.handle(as(owner2.email, 'POST', { email: sam.email }));
    /* Sam signs in once, so the tool knows their WorkOS id */
    await auth.callback(new Request(`https://figures.example/callback?code=${sam.email}&state=s`, { headers: { cookie: 'wos-state=s' } }));
    expect((await me(sam.email)).status).toBe(200);
    const r = await team.handle(as(owner2.email, 'DELETE', { email: sam.email }));
    const body = await r.json();
    expect(body).toMatchObject({ done: 'removed', signedOut: true, members: [] });
    expect(body.log[0]).toMatchObject({ actor: owner2.email, action: 'remove', email: sam.email });
    expect(ended).toEqual([sam.id]);
    expect((await me(sam.email)).status).toBe(403);
  });

  it('never removes an owner, and never adds one twice', async () => {
    const { team, as, me } = await setup();
    for (const o of [owner1.email, owner2.email]) {
      const r = await team.handle(as(owner1.email, 'DELETE', { email: o }));
      expect(r.status).toBe(409);
      expect((await r.json()).error).toBe('owner');
      expect((await me(o)).status).toBe(200);
    }
    expect((await team.handle(as(owner1.email, 'POST', { email: owner2.email.toUpperCase() }))).status).toBe(409);
    await team.handle(as(owner1.email, 'POST', { email: sam.email }));
    expect((await (await team.handle(as(owner1.email, 'POST', { email: sam.email }))).json()).done).toBe('already');
  });

  it('is for owners only: members and outsiders can neither see nor change it', async () => {
    const { team, as } = await setup();
    await team.handle(as(owner1.email, 'POST', { email: sam.email }));
    expect((await team.handle(as(sam.email))).status).toBe(403);
    expect((await team.handle(as(sam.email, 'POST', { email: 'friend@agency.example' }))).status).toBe(403);
    expect((await team.handle(as(sam.email, 'DELETE', { email: sam.email }))).status).toBe(403);
    expect((await team.handle(as('eve@elsewhere.example'))).status).toBe(403);
    expect((await team.handle(as(null))).status).toBe(401);
  });

  it('refuses changes from another site, or not sent as JSON', async () => {
    const { team, as } = await setup();
    expect((await team.handle(as(owner1.email, 'POST', { email: sam.email }, { origin: 'https://evil.example' }))).status).toBe(403);
    const noOrigin = as(owner1.email, 'POST', { email: sam.email });
    noOrigin.headers.delete('origin');
    expect((await team.handle(noOrigin)).status).toBe(403);
    expect((await team.handle(as(owner1.email, 'POST', { email: sam.email }, { 'content-type': 'text/plain' }))).status).toBe(403);
    expect((await team.handle(as(owner1.email, 'PUT', { email: sam.email }))).status).toBe(405);
  });

  it('turns away what is not an email', async () => {
    const { team, as } = await setup();
    for (const bad of ['', 'sam', 'sam@', '@agency.example', 'a b@c.com', 'a@b.com, c@d.com', 42, null])
      expect((await team.handle(as(owner1.email, 'POST', { email: bad }))).status, String(bad)).toBe(400);
    expect(cleanEmail(' A@B.Co ')).toBe('a@b.co');
  });

  it('needs a confirmed email even when on the list', async () => {
    const { team, as, me } = await setup();
    await team.handle(as(owner1.email, 'POST', { email: 'unconfirmed@agency.example' }));
    expect((await me('unconfirmed@agency.example')).status).toBe(403);
  });

  it('keeps owners in but members out when the database is down', async () => {
    const { auth } = await setup({ broken: true });
    const me = (e: string) => auth.me(new Request('https://figures.example/api/me', { headers: { cookie: `wos-session=${encodeURIComponent(`${e}|ok`)}` } }));
    expect((await me(owner1.email)).status).toBe(200);
    expect((await me(sam.email)).status).toBe(503);
  });

  it('still removes someone when WorkOS can’t be reached to sign them out', async () => {
    const { sql, as, auth } = await setup();
    const failing = { ...provider(), endSessions: vi.fn(async () => Promise.reject(new Error('network'))) };
    const team = createTeam({ auth, owners: [owner1.email], db: async () => sql, provider: failing });
    await team.handle(as(owner1.email, 'POST', { email: sam.email }));
    await upsertMember(sql, sam);
    const body = await (await team.handle(as(owner1.email, 'DELETE', { email: sam.email }))).json();
    expect(body).toMatchObject({ done: 'removed', signedOut: false });
    expect(await isOnTeam(sql, sam.email)).toBe(false);
  });
});
