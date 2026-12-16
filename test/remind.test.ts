import { PGlite } from '@electric-sql/pglite';
import webpush from 'web-push';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAuth, type AuthProvider, type AuthUser } from '../server/auth';
import { ensureSchema, isOnTeam, upsertMember, type Sql } from '../server/db';
import { createPlan, setZone, type PlanItem } from '../server/plan';
import { createRemind, messageOf } from '../server/remind';
import { beforeLabel, beforeList, cleanBefore, cleanPrefs, DEFAULT_PREFS, goesOutAt, leftLine, leftOn, momentOf, ownerOf, reminderTitle, remindersDue, type Prefs } from '../server/remindRules';

const people: Record<string, AuthUser> = {};
const person = (email: string): AuthUser => (people[email] = { id: `user_${email}`, email, verified: true, name: email.split('@')[0]!, picture: null });
const owner = person('owner@example.com');
const sam = person('sam@agency.example');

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

const SECRET = 'a-cron-secret-of-enough-length';
const site = 'https://figures.example';

async function setup(env: Record<string, string | undefined> = { CRON_SECRET: SECRET }) {
  const pg = new PGlite();
  const sql: Sql = async (text, params = []) => (await pg.query<Record<string, unknown>>(text, params)).rows;
  await ensureSchema(sql);
  await sql(`insert into team (email, added_by) values ($1, $2)`, [sam.email, owner.email]);
  await setZone(sql, 'Africa/Lagos');
  const auth = createAuth({ provider, allowed: [owner.email], isMember: async e => isOnTeam(sql, e), onMember: async u => upsertMember(sql, u) });
  const plan = createPlan({ auth, db: async () => sql });
  const remind = createRemind({ auth, db: async () => sql, env, owners: [owner.email] });
  const req = (email: string | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    new Request(site + path, {
      method,
      headers: {
        ...(email ? { cookie: `wos-session=${encodeURIComponent(`${email}|ok`)}` } : {}),
        ...(method === 'GET' ? {} : { origin: site, 'content-type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const read = async (r: Response) => ({ status: r.status, body: (await r.json()) as Record<string, unknown> });
  const add = async (email: string, items: Record<string, unknown>[]) => (await read(await plan.handle(req(email, 'POST', '/api/plan', { items })))).body.items as PlanItem[];
  const prefs = async (email: string, method: string, body?: unknown) => read(await remind.prefs(req(email, method, '/api/prefs', body)));
  const push = async (email: string, method: string, body?: unknown) => read(await remind.push(req(email, method, '/api/push', body)));
  const run = async (auth = `Bearer ${SECRET}`) => read(await remind.remind(req(null, 'POST', '/api/remind', undefined, { authorization: auth })));
  return { sql, add, prefs, push, run };
}

const item = (over: Partial<PlanItem> = {}): PlanItem => ({
  id: 'p1',
  title: 'Options launch',
  notes: '',
  day: '2026-12-17',
  time: '11:00',
  networks: ['x', 'linkedin'],
  status: 'idea',
  textX: '',
  textLi: '',
  meta: {},
  thumb: null,
  link: null,
  rank: 0,
  hasDesign: false,
  createdBy: 'sam@agency.example',
  updatedBy: 'sam@agency.example',
  updatedAt: '2026-12-16T08:00:00Z',
  version: 1,
  deleted: false,
  ...over,
});

const prefsOf = (p: Partial<Prefs> = {}) => () => ({ ...DEFAULT_PREFS, set: true, ...p });

describe('reminder rules', () => {
  it('says the times plainly', () => {
    expect([0, 15, 30, 60, 90, 120, 240, 1440, 2880].map(beforeLabel)).toEqual(['at the time', '15 min', '30 min', '1 h', '1 h 30 min', '2 h', '4 h', '1 day', '2 days']);
    expect(beforeList([30, 120])).toBe('2 h and 30 min before');
    expect(beforeList([60, 1440, 30])).toBe('1 day, 1 h and 30 min before');
    expect(beforeList([0, 120])).toBe('2 h before and at the time');
    expect(beforeList([0])).toBe('at the time');
    expect(beforeList([])).toBe('no reminders');
    expect(reminderTitle('DELL listed', 120)).toBe('“DELL listed” goes out in 2 h');
    expect(reminderTitle('  ', 0)).toBe('“Untitled” goes out now');
  });

  it('keeps only sensible reminder times, longest first, without repeats', () => {
    expect(cleanBefore([30, 120, 30, 0])).toEqual([120, 30, 0]);
    expect(cleanBefore([-5, 99999, 'x', 1.5])).toEqual([]);
    expect(cleanBefore('nope')).toBeNull();
    expect(cleanPrefs({ before: [30], popup: false, sound: 'bell', email: true, push: false })).toEqual({ before: [30], popup: false, sound: 'bell', email: true, push: false, set: true });
    expect(cleanPrefs({ before: [30], sound: 'trumpet' })?.sound).toBe('chime');
    expect(cleanPrefs(null)).toBeNull();
  });

  it('works out when a post goes out in the team’s time zone', () => {
    expect(new Date(momentOf('2026-12-17', '11:00', 'Africa/Lagos')).toISOString()).toBe('2026-12-17T10:00:00.000Z');
    expect(new Date(momentOf('2026-07-01', '09:00', 'America/New_York')).toISOString()).toBe('2026-07-01T13:00:00.000Z');
    /* a post with a day but no time is reminded about as if it goes out at 9:00 */
    expect(new Date(goesOutAt(item({ time: null }), 'UTC')!).toISOString()).toBe('2026-12-17T09:00:00.000Z');
    expect(goesOutAt(item({ day: null }), 'UTC')).toBeNull();
  });

  it('reminds whoever posts it, at their times or the post’s own', () => {
    const at = momentOf('2026-12-17', '11:00', 'Africa/Lagos');
    const twoHours = at - 120 * 60000;
    /* due between the last check (not included) and now (included) */
    expect(remindersDue([item()], prefsOf(), 'Africa/Lagos', twoHours - 60000, twoHours).map(r => [r.email, r.before])).toEqual([['sam@agency.example', 120]]);
    expect(remindersDue([item()], prefsOf(), 'Africa/Lagos', twoHours, twoHours + 60000)).toEqual([]);
    /* someone else posts it */
    expect(ownerOf(item({ meta: { owner: 'owner@example.com' } }))).toBe('owner@example.com');
    /* the post's own times win over the person's usual ones */
    const own = item({ meta: { remind: [15] } });
    expect(remindersDue([own], prefsOf(), 'Africa/Lagos', twoHours - 60000, twoHours)).toEqual([]);
    expect(remindersDue([own], prefsOf(), 'Africa/Lagos', at - 16 * 60000, at - 15 * 60000).map(r => r.before)).toEqual([15]);
    /* the person's usual times; no reminders after it went out, or once it's posted or deleted */
    expect(remindersDue([item()], prefsOf({ before: [60] }), 'Africa/Lagos', at - 61 * 60000, at - 60 * 60000).map(r => r.before)).toEqual([60]);
    expect(remindersDue([item({ status: 'posted' }), item({ deleted: true })], prefsOf(), 'Africa/Lagos', 0, at)).toEqual([]);
  });

  it('says what is still to do on a post', () => {
    expect(leftOn(item())).toEqual(['the design', 'its text']);
    expect(leftLine(item())).toBe('Needs the design and its text');
    expect(leftLine(item({ hasDesign: true, meta: { textOk: true } }))).toBe('Ready to post');
    expect(leftLine(item({ day: null, meta: { kind: 'text', textOk: true } }))).toBe('Needs a day');
    expect(leftLine(item({ status: 'posted' }))).toBe('Posted');
  });

  it('writes the email and push words', () => {
    const at = momentOf('2026-12-17', '11:00', 'Africa/Lagos');
    const m = messageOf({ item: item(), email: sam.email, before: 120, due: at - 7_200_000, at }, 'Africa/Lagos', site);
    expect(m.title).toBe('“Options launch” goes out in 2 h');
    expect(m.body).toContain('on X and LinkedIn');
    expect(m.body).toContain('Needs the design and its text');
    expect(m.url).toBe(`${site}/?open=p1#calendar`);
    expect(m.tag).toBe('p1-120');
  });
});

describe('reminder settings and sending', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('asks once: starts on 2 h and 30 min, then keeps what each person picks', async () => {
    const { prefs } = await setup();
    const first = await prefs(sam.email, 'GET');
    expect(first.status).toBe(200);
    expect(first.body.prefs).toEqual({ ...DEFAULT_PREFS, before: [120, 30], set: false });
    expect((first.body.push as { key: string }).key).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    expect(first.body.email).toEqual({ ready: false, to: sam.email });
    const saved = await prefs(sam.email, 'PUT', { prefs: { before: [60, 15], popup: true, sound: 'drops', email: true, push: false } });
    expect(saved.status).toBe(200);
    expect((await prefs(sam.email, 'GET')).body.prefs).toEqual({ before: [60, 15], popup: true, sound: 'drops', email: true, push: false, set: true });
    /* each person has their own */
    expect(((await prefs(owner.email, 'GET')).body.prefs as Prefs).set).toBe(false);
    /* the same keys every time, so browsers allowed earlier keep working */
    expect((await prefs(owner.email, 'GET')).body.push).toEqual({ key: (first.body.push as { key: string }).key, browsers: 0 });
  });

  it('turns away other sites and people not on the team', async () => {
    const { prefs } = await setup();
    const eve = person('eve@elsewhere.example');
    expect((await prefs(eve.email, 'GET')).status).toBe(403);
    const r = await createRemind({ auth: createAuth({ provider, allowed: [owner.email] }), db: null, env: {}, owners: [] }).prefs(
      new Request(`${site}/api/prefs`, { method: 'PUT', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' }),
    );
    expect(r.status).toBe(403);
  });

  it('keeps who posts it, its own reminder times and its caption choices with the post', async () => {
    const { add } = await setup();
    const [made] = await add(sam.email, [
      { title: 'Options launch', day: '2026-12-17', meta: { owner: 'Owner@Example.com', remind: [30, 1440, 30, -1], caption: { x: 'text', linkedin: 'none', tiktok: 'text' }, textOk: true } },
    ]);
    expect(made!.meta).toMatchObject({ owner: 'owner@example.com', remind: [1440, 30], caption: { x: 'text', linkedin: 'none' }, textOk: true });
    const [odd] = await add(sam.email, [{ title: 'Odd', meta: { owner: 'not an email', remind: 'soon', textOk: 'yes' } }]);
    expect(odd!.meta).not.toHaveProperty('owner');
    expect(odd!.meta).not.toHaveProperty('remind');
    expect(odd!.meta).not.toHaveProperty('textOk');
  });

  it('runs only with the secret', async () => {
    const none = await setup({});
    expect((await none.run()).status).toBe(503);
    const { run } = await setup();
    expect((await run('Bearer wrong-secret-of-some-length')).status).toBe(401);
    expect((await run('')).status).toBe(401);
    const ok = await run();
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ ok: true, due: 0, emails: 0, pushes: 0, email: 'not set up' });
  });

  it('emails and pushes once per reminder, to the person who posts it, while they are on the team', async () => {
    const { sql, add, prefs, push, run } = await setup({ CRON_SECRET: SECRET, RESEND_API_KEY: 're_test', REMIND_FROM: 'Strike <reminders@strikelabs.example>' });
    const sent: { to: string[]; subject: string; from: string }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        expect(url).toBe('https://api.resend.com/emails');
        expect((init.headers as Record<string, string>).authorization).toBe('Bearer re_test');
        sent.push(JSON.parse(String(init.body)));
        return new Response('{"id":"e1"}', { status: 200 });
      }),
    );
    const pushed: string[] = [];
    vi.spyOn(webpush, 'sendNotification').mockImplementation(async (sub, payload) => {
      if (sub.endpoint.endsWith('/gone')) throw Object.assign(new Error('gone'), { statusCode: 410 });
      pushed.push(JSON.parse(String(payload)).title);
      return { statusCode: 201, body: '', headers: {} };
    });
    await prefs(sam.email, 'PUT', { prefs: { before: [120, 30], popup: true, sound: 'chime', email: true, push: true } });
    const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };
    expect((await push(sam.email, 'POST', { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/sam-laptop', keys } })).status).toBe(200);
    expect((await push(sam.email, 'POST', { subscription: { endpoint: 'https://web.push.apple.com/gone', keys } })).status).toBe(200);
    expect((await push(sam.email, 'POST', { subscription: { endpoint: 'http://not-https', keys } })).status).toBe(400);
    /* only the browsers' push services, never another address */
    for (const endpoint of ['https://internal.example/hook', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x'])
      expect((await push(sam.email, 'POST', { subscription: { endpoint, keys } })).status).toBe(400);

    /* a post going out in a little under 2 h: due on this run */
    const soon = new Date(Date.now() + 118 * 60000);
    const lagos = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', ...o }).format(soon);
    await add(sam.email, [{ title: 'Options launch', day: lagos({ year: 'numeric', month: '2-digit', day: '2-digit' }), time: lagos({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), networks: ['x'] }]);
    await sql(`insert into settings (key, value) values ('remind-last', $1) on conflict (key) do update set value = excluded.value`, [JSON.stringify(Date.now() - 5 * 60000)]);
    const first = await run();
    expect(first.body).toMatchObject({ due: 1, emails: 1, pushes: 1, problems: [], email: 'on' });
    expect(sent).toEqual([expect.objectContaining({ to: [sam.email], from: 'Strike <reminders@strikelabs.example>', subject: '“Options launch” goes out in 2 h' })]);
    expect(pushed).toEqual(['“Options launch” goes out in 2 h']);
    /* the browser that threw its subscription away is forgotten */
    expect((await sql('select endpoint from push_subs')).map(r => r.endpoint)).toEqual(['https://fcm.googleapis.com/fcm/send/sam-laptop']);

    /* the same reminder is never sent twice, even if a run overlaps */
    await sql(`update settings set value = $1 where key = 'remind-last'`, [JSON.stringify(Date.now() - 5 * 60000)]);
    const again = await run();
    expect(again.body).toMatchObject({ due: 1, emails: 0, pushes: 0 });
    expect(sent).toHaveLength(1);

    /* taken off the team: no more reminders */
    await sql('delete from team where email = $1', [sam.email]);
    await sql(`delete from reminders_sent`);
    await sql(`update settings set value = $1 where key = 'remind-last'`, [JSON.stringify(Date.now() - 5 * 60000)]);
    expect((await run()).body).toMatchObject({ due: 1, emails: 0, pushes: 0 });
  });

  it('says why an email didn’t go', async () => {
    const { prefs } = await setup({ CRON_SECRET: SECRET, RESEND_API_KEY: 're_test', REMIND_FROM: 'Strike <reminders@strikelabs.example>' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"message":"The strikelabs.example domain is not verified."}', { status: 403 })));
    const r = await prefs(sam.email, 'POST', { test: 'email' });
    expect(r.status).toBe(502);
    expect(r.body.why).toBe('The strikelabs.example domain is not verified.');
    expect((await prefs(sam.email, 'POST', { test: 'push' })).body.error).toBe('no-browsers');
  });
});
