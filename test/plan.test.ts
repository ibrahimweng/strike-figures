import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { createAuth, type AuthProvider, type AuthUser } from '../server/auth';
import { ensureSchema, isOnTeam, upsertMember, type Sql } from '../server/db';
import { cleanChanges, createPlan, type PlanItem } from '../server/plan';

const people: Record<string, AuthUser> = {};
const person = (email: string): AuthUser => (people[email] = { id: `user_${email}`, email, verified: true, name: email.split('@')[0]!, picture: null });
const owner = person('owner@example.com');
const sam = person('sam@agency.example');
const eve = person('eve@elsewhere.example');

const provider: AuthProvider = {
  signInUrl: () => 'https://auth.example/authorize',
  exchange: async code => ({ user: people[code]!, session: `${code}|ok` }),
  check: async s => {
    const u = people[s.split('|')[0]!];
    return u ? { ok: true, user: u } : { ok: false, expired: false };
  },
  refresh: async () => ({ ok: false, retry: false }),
  logoutUrl: async () => null,
  endSessions: async () => undefined,
};

async function setup() {
  const pg = new PGlite();
  const sql: Sql = async (text, params = []) => (await pg.query<Record<string, unknown>>(text, params)).rows;
  await ensureSchema(sql);
  await sql(`insert into team (email, added_by) values ($1, $2)`, [sam.email, owner.email]);
  const auth = createAuth({ provider, allowed: [owner.email], isMember: async e => isOnTeam(sql, e), onMember: async u => upsertMember(sql, u) });
  const plan = createPlan({ auth, db: async () => sql });
  const site = 'https://figures.example';
  const req = (email: string | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    new Request(site + path, {
      method,
      headers: {
        ...(email ? { cookie: `wos-session=${encodeURIComponent(`${email}|ok`)}` } : {}),
        ...(method === 'GET' ? {} : { origin: site, 'content-type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : body instanceof Uint8Array ? (body as BodyInit) : JSON.stringify(body),
    });
  const call = async (email: string | null, method: string, body?: unknown, query = '') => {
    const r = await plan.handle(req(email, method, `/api/plan${query}`, body));
    return { status: r.status, body: (await r.json()) as Record<string, unknown> };
  };
  return { sql, plan, req, call };
}

describe('the content calendar', () => {
  it('lets anyone on the team add ideas and posts, and everyone sees the same calendar', async () => {
    const { call } = await setup();
    const add = await call(sam.email, 'POST', {
      items: [
        { title: 'Options on every market', day: '2026-12-17', time: '09:30', networks: ['x', 'linkedin'], textX: 'Options on every market, every hour.' },
        { title: 'An idea with no date yet' },
      ],
    });
    expect(add.status).toBe(200);
    const made = add.body.items as PlanItem[];
    expect(made.map(i => [i.day, i.time, i.networks, i.status, i.createdBy])).toEqual([
      ['2026-12-17', '09:30', ['x', 'linkedin'], 'idea', sam.email],
      [null, null, ['x'], 'idea', sam.email],
    ]);
    const list = await call(owner.email, 'GET');
    expect((list.body.items as PlanItem[]).map(i => i.title).sort()).toEqual(['An idea with no date yet', 'Options on every market']);
  });

  it('keeps the design with the post, and lists only that there is one', async () => {
    const { call } = await setup();
    const design = { kind: 'posts', posts: [{ id: 'a', headline: 'Hello' }], size: 'portrait' };
    const add = await call(sam.email, 'POST', { items: [{ id: 'post-one', title: 'With a design', day: '2026-12-18', design, meta: { posts: 1, headline: 'Hello', sizes: { linkedin: 'portrait', x: 'nope' } } }] });
    const item = (add.body.items as PlanItem[])[0]!;
    expect(item.hasDesign).toBe(true);
    expect(item.meta).toEqual({ sizes: { linkedin: 'portrait' }, posts: 1, headline: 'Hello' });
    expect('design' in item).toBe(false);
    const one = await call(owner.email, 'GET', undefined, '?id=post-one');
    expect((one.body.item as { design: unknown }).design).toEqual(design);
  });

  it("doesn't let two people overwrite each other unseen", async () => {
    const { call } = await setup();
    const item = ((await call(sam.email, 'POST', { items: [{ id: 'shared-1', title: 'First' }] })).body.items as PlanItem[])[0]!;
    const a = await call(sam.email, 'PATCH', { id: item.id, version: item.version, changes: { title: 'Sam’s title' } });
    expect(a.status).toBe(200);
    expect((a.body.item as PlanItem).updatedBy).toBe(sam.email);
    /* the owner still has the old version open */
    const b = await call(owner.email, 'PATCH', { id: item.id, version: item.version, changes: { title: 'Owner’s title' } });
    expect(b.status).toBe(409);
    expect((b.body.item as PlanItem).title).toBe('Sam’s title');
  });

  it('moves an item between days and back to the ideas, and marks it posted with its link', async () => {
    const { call } = await setup();
    let item = ((await call(sam.email, 'POST', { items: [{ id: 'move-me', title: 'Move me', day: '2026-12-17' }] })).body.items as PlanItem[])[0]!;
    item = (await call(sam.email, 'PATCH', { id: item.id, version: item.version, changes: { day: '2026-12-19', time: '14:00' } })).body.item as PlanItem;
    expect([item.day, item.time]).toEqual(['2026-12-19', '14:00']);
    item = (await call(sam.email, 'PATCH', { id: item.id, version: item.version, changes: { day: null, time: null } })).body.item as PlanItem;
    expect(item.day).toBeNull();
    item = (await call(sam.email, 'PATCH', { id: item.id, version: item.version, changes: { status: 'posted', link: 'https://x.com/strike/status/1' } })).body.item as PlanItem;
    expect([item.status, item.link]).toEqual(['posted', 'https://x.com/strike/status/1']);
  });

  it('tells open calendars about changes and deletions since they last looked', async () => {
    const { call } = await setup();
    const first = await call(sam.email, 'GET');
    const since = first.body.now as string;
    const item = ((await call(sam.email, 'POST', { items: [{ id: 'gone-soon', title: 'Gone soon' }] })).body.items as PlanItem[])[0]!;
    expect((await call(sam.email, 'DELETE', { id: item.id })).body.done).toBe('deleted');
    const changed = await call(owner.email, 'GET', undefined, `?since=${encodeURIComponent(since)}`);
    const seen = (changed.body.items as PlanItem[]).find(i => i.id === item.id)!;
    expect(seen.deleted).toBe(true);
    /* and the full list no longer has it */
    expect(((await call(owner.email, 'GET')).body.items as PlanItem[]).some(i => i.id === item.id)).toBe(false);
  });

  it('keeps the team’s time zone', async () => {
    const { call } = await setup();
    expect((await call(sam.email, 'GET')).body.zone).toBeNull();
    expect((await call(sam.email, 'PUT', { zone: 'Not/AZone' })).status).toBe(400);
    expect((await call(sam.email, 'PUT', { zone: 'Africa/Lagos' })).status).toBe(200);
    expect((await call(owner.email, 'GET')).body.zone).toBe('Africa/Lagos');
  });

  it('keeps what the team set up once, made safe', async () => {
    const { call } = await setup();
    expect((await call(sam.email, 'GET')).body.setup).toBeNull();
    const put = await call(sam.email, 'PUT', {
      setup: {
        handles: { x: '  @strikelabs\n', linkedin: 'https://www.linkedin.com/company/strike-labs/', mastodon: 'nope' },
        kinds: ['listing', 'text', 'listing', 'Weekly recap', '', 7],
        networks: ['linkedin', 'threads'],
        times: { x: '09:00', linkedin: '25:00' },
        weekStart: 0,
      },
    });
    expect(put.status).toBe(200);
    const want = {
      handles: { x: '@strikelabs', linkedin: 'https://www.linkedin.com/company/strike-labs/' },
      kinds: ['listing', 'text', 'Weekly recap'],
      networks: ['linkedin'],
      times: { x: '09:00' },
      weekStart: 0,
    };
    expect(put.body.setup).toEqual(want);
    expect((await call(owner.email, 'GET')).body.setup).toEqual(want);
    expect((await call(sam.email, 'PUT', { setup: { networks: [] } })).body.setup).toMatchObject({ networks: ['x'], weekStart: 1 });
    expect((await call(sam.email, 'PUT', { setup: 'everything' })).status).toBe(400);
    expect((await call(eve.email, 'PUT', { setup: want })).status).toBe(403);
  });

  it('keeps a post’s kind with it', async () => {
    const { call } = await setup();
    const add = await call(sam.email, 'POST', { items: [{ title: 'DELL listed', meta: { kind: ' listing\u0007 ', shelf: 'listings' } }] });
    const item = (add.body.items as PlanItem[])[0]!;
    expect(item.meta).toMatchObject({ kind: 'listing', shelf: 'listings' });
  });

  it('is for the team only, and only from the tool’s own pages', async () => {
    const { call, plan, req } = await setup();
    expect((await call(eve.email, 'GET')).status).toBe(403);
    expect((await call(null, 'GET')).status).toBe(401);
    const cross = await plan.handle(req(sam.email, 'POST', '/api/plan', { items: [{ title: 'x' }] }, { origin: 'https://evil.example' }));
    expect(cross.status).toBe(403);
    const form = await plan.handle(req(sam.email, 'POST', '/api/plan', { items: [{ title: 'x' }] }, { 'content-type': 'text/plain' }));
    expect(form.status).toBe(403);
  });

  it('turns away bad days, times, links and networks', async () => {
    expect(cleanChanges({ day: '2026-13-01' }).error).toBe('bad-day');
    expect(cleanChanges({ time: '25:00' }).error).toBe('bad-time');
    expect(cleanChanges({ link: 'javascript:alert(1)' }).error).toBe('bad-link');
    expect(cleanChanges({ networks: ['x', 'myspace'] }).changes.networks).toEqual(['x']);
    expect(cleanChanges({ status: 'scheduled' }).error).toBe('bad-status');
    expect(cleanChanges({ design: { posts: [] } }).error).toBe('bad-design');
  });
});

describe('pictures in the calendar’s designs', () => {
  it('keeps a picture for the whole team, and says which are already kept', async () => {
    const { plan, req } = await setup();
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
    const up = await plan.image(req(sam.email, 'POST', '/api/image', bytes, { 'content-type': 'image/jpeg', 'x-strike': 'picture', 'x-image-id': 'img-abc123-def456', 'x-image-w': '10', 'x-image-h': '8' }));
    expect(up.status).toBe(200);
    const got = await plan.image(req(owner.email, 'GET', '/api/image?id=img-abc123-def456'));
    expect(got.headers.get('content-type')).toBe('image/jpeg');
    expect(got.headers.get('content-security-policy')).toContain('sandbox');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(bytes);
    const have = await plan.image(req(owner.email, 'GET', '/api/image?have=img-abc123-def456,img-zzz999-yyy888'));
    expect(((await have.json()) as { have: string[] }).have).toEqual(['img-abc123-def456']);
  });

  it('refuses pictures from elsewhere, of the wrong kind, or from outside the team', async () => {
    const { plan, req } = await setup();
    const bytes = new Uint8Array([1, 2, 3]);
    const base = { 'content-type': 'image/jpeg', 'x-image-id': 'img-abc123-def456' };
    expect((await plan.image(req(sam.email, 'POST', '/api/image', bytes, base))).status).toBe(403);
    expect((await plan.image(req(sam.email, 'POST', '/api/image', bytes, { ...base, 'x-strike': 'picture', 'content-type': 'text/html' }))).status).toBe(400);
    expect((await plan.image(req(eve.email, 'POST', '/api/image', bytes, { ...base, 'x-strike': 'picture' }))).status).toBe(403);
    expect((await plan.image(req(eve.email, 'GET', '/api/image?id=img-abc123-def456'))).status).toBe(403);
  });
});

describe('previews', () => {
  it('lets a preview go once a newer one takes its place, and when the post goes', async () => {
    const { createItem, updateItem, deleteItem } = await import('../server/plan');
    const pg = new PGlite();
    const sql: Sql = async (text, params = []) => (await pg.query<Record<string, unknown>>(text, params)).rows;
    await ensureSchema(sql);
    await sql(`insert into images (id, type, data, w, h, created_by) values ('img-a-1', 'image/jpeg', '\\x00', 1, 1, 'x'), ('img-b-1', 'image/jpeg', '\\x00', 1, 1, 'x')`);
    const it1 = (await createItem(sql, 'thumbs1', { title: 'T', thumb: 'img-a-1' }, 'x'))!;
    await updateItem(sql, 'thumbs1', it1.version, { thumb: 'img-b-1' }, 'x');
    expect((await sql(`select id from images order by id`)).map(r => r.id)).toEqual(['img-b-1']);
    await deleteItem(sql, 'thumbs1', 'x');
    expect(await sql(`select id from images`)).toEqual([]);
  });
});
