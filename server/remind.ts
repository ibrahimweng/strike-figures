/* Reminders that reach people with the tool closed: an email (through Resend)
   and a notification on the computers and phones they allowed (web push).
   cron-job.org calls /api/remind every 5 minutes with the CRON_SECRET; each
   call sends the reminders that fell since the last one, once each.

   Also each person's reminder choices (/api/prefs) and the browsers they
   allowed to be notified (/api/push). The rules for when a reminder falls
   are in remindRules.ts, shared with the tool's pages. */
import { timingSafeEqual } from 'node:crypto';
import webpush from 'web-push';
import type { Auth } from './auth.js';
import { isOnTeam, type Sql } from './db.js';
import { json, originOf } from './http.js';
import { getZone, listPlan, type PlanItem } from './plan.js';
import { cleanPrefs, DEFAULT_PREFS, leftLine, type Prefs, type Reminder, reminderTitle, remindersDue } from './remindRules.js';

export type Env = Record<string, string | undefined>;

/* ---------- storage ---------- */

const parse = <T>(v: unknown): T | null => {
  if (v == null) return null;
  if (typeof v === 'string') {
    try {
      return JSON.parse(v) as T;
    } catch {
      return null;
    }
  }
  return v as T;
};

export async function getPrefs(sql: Sql, email: string): Promise<Prefs> {
  const rows = await sql('select prefs from member_prefs where email = $1', [email.toLowerCase()]);
  return (rows.length && cleanPrefs(parse(rows[0]!.prefs))) || DEFAULT_PREFS;
}

async function allPrefs(sql: Sql): Promise<Map<string, Prefs>> {
  const rows = await sql('select email, prefs from member_prefs');
  const out = new Map<string, Prefs>();
  for (const r of rows) {
    const p = cleanPrefs(parse(r.prefs));
    if (p) out.set(String(r.email), p);
  }
  return out;
}

export async function setPrefs(sql: Sql, email: string, prefs: Prefs): Promise<void> {
  await sql(
    `insert into member_prefs (email, prefs) values ($1, $2::jsonb)
     on conflict (email) do update set prefs = excluded.prefs, updated_at = now()`,
    [email.toLowerCase(), JSON.stringify(prefs)],
  );
}

async function getSetting<T>(sql: Sql, key: string): Promise<T | null> {
  const rows = await sql('select value from settings where key = $1', [key]);
  return rows.length ? parse<T>(rows[0]!.value) : null;
}
async function putSetting(sql: Sql, key: string, value: unknown, keep = false): Promise<void> {
  await sql(`insert into settings (key, value) values ($1, $2::jsonb) on conflict (key) do ${keep ? 'nothing' : 'update set value = excluded.value'}`, [key, JSON.stringify(value)]);
}

interface Vapid {
  publicKey: string;
  privateKey: string;
}

/** The keys that sign this site's pushes: made the first time they are needed, and kept with the team's settings. */
export async function vapidKeys(sql: Sql): Promise<Vapid> {
  const have = await getSetting<Vapid>(sql, 'vapid');
  if (have?.publicKey && have.privateKey) return have;
  await putSetting(sql, 'vapid', webpush.generateVAPIDKeys(), true);
  /* two first calls at once keep whichever was saved first */
  return (await getSetting<Vapid>(sql, 'vapid'))!;
}

interface PushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** The browsers' own push services (Chrome, Firefox, Safari, Edge); the server posts only to these. */
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

function cleanSub(v: unknown): PushSub | null {
  const s = v as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  if (!s || typeof s.endpoint !== 'string' || !/^https:\/\/[^\s]{8,800}$/.test(s.endpoint)) return null;
  try {
    const u = new URL(s.endpoint);
    if (u.protocol !== 'https:' || u.port || !PUSH_HOSTS.test(u.hostname)) return null;
  } catch {
    return null;
  }
  const { p256dh, auth } = s.keys ?? {};
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) return null;
  return { endpoint: s.endpoint, keys: { p256dh, auth } };
}

async function subsOf(sql: Sql, email: string): Promise<PushSub[]> {
  const rows = await sql('select endpoint, p256dh, auth from push_subs where email = $1', [email.toLowerCase()]);
  return rows.map(r => ({ endpoint: String(r.endpoint), keys: { p256dh: String(r.p256dh), auth: String(r.auth) } }));
}

/** Each reminder goes out once on each channel: true if this call is the one to send it. */
async function claim(sql: Sql, r: Reminder, channel: 'email' | 'push'): Promise<boolean> {
  const rows = await sql(
    `insert into reminders_sent (item_id, email, due, channel) values ($1, $2, $3::timestamptz, $4)
     on conflict do nothing returning item_id`,
    [r.item.id, r.email, new Date(r.due).toISOString(), channel],
  );
  return rows.length > 0;
}

/* ---------- the messages ---------- */

const NET: Record<string, string> = { x: 'X', linkedin: 'LinkedIn' };

/** “Wed 16 Dec at 9:00”, on the team's clock. */
function whenOn(it: PlanItem, at: number, zone: string): string {
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(at));
  return it.time ? `${day} at ${it.time.replace(/^0(\d)/, '$1')}` : day;
}

export interface Message {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** What a reminder says, the same in an email and a push. */
export function messageOf(r: Reminder, zone: string, origin: string): Message {
  const nets = r.item.networks.map(n => NET[n] ?? n).join(' and ');
  return {
    title: reminderTitle(r.item.title, r.before),
    body: `Goes out ${whenOn(r.item, r.at, zone)} on ${nets}. ${leftLine(r.item)}.`,
    url: `${origin}/?open=${encodeURIComponent(r.item.id)}#calendar`,
    tag: `${r.item.id}-${r.before}`,
  };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function emailHtml(m: Message): string {
  return `<!doctype html><html><body style="margin:0;background:#0c0c0c;padding:32px 16px;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:480px;background:#161616;border:1px solid #2a2a2a;border-radius:12px" cellspacing="0" cellpadding="0"><tr><td style="padding:28px">
<p style="margin:0 0 16px;color:#10b981;font-size:12px;letter-spacing:.12em">STRIKE · CALENDAR</p>
<h1 style="margin:0 0 10px;color:#f5f5f5;font-size:20px;font-weight:500;line-height:1.3">${esc(m.title)}</h1>
<p style="margin:0 0 24px;color:#a0a0a8;font-size:15px;line-height:1.5">${esc(m.body)}</p>
<a href="${esc(m.url)}" style="display:inline-block;background:#10b981;color:#04140d;text-decoration:none;font-weight:600;font-size:14px;padding:11px 18px;border-radius:8px">Open the post</a>
</td></tr></table>
<p style="margin:16px 0 0;color:#6b6b73;font-size:12px">Change when you’re reminded from the bell at the top of the tool.</p>
</td></tr></table></body></html>`;
}

/** Sends one email through Resend; the reason it failed, or null. */
async function sendEmail(env: Env, to: string, m: Message): Promise<string | null> {
  const key = env.RESEND_API_KEY;
  const from = env.REMIND_FROM;
  if (!key || !from) return 'email not set up';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: m.title, html: emailHtml(m), text: `${m.title}\n\n${m.body}\n\nOpen the post: ${m.url}` }),
    });
    if (res.ok) return null;
    const why = (await res.json().catch(() => null)) as { message?: string } | null;
    return why?.message ?? `Resend said ${res.status}`;
  } catch {
    return "Resend couldn't be reached";
  }
}

/** Sends a push to every browser the person allowed; drops the ones that are gone. How many got it, and why one didn't. */
async function sendPush(sql: Sql, email: string, m: Message, origin: string): Promise<{ sent: number; problem: string | null }> {
  const subs = await subsOf(sql, email);
  if (!subs.length) return { sent: 0, problem: null };
  const keys = await vapidKeys(sql);
  let sent = 0;
  let problem: string | null = null;
  for (const s of subs) {
    try {
      await webpush.sendNotification(s, JSON.stringify(m), { vapidDetails: { subject: origin, publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 60 * 60, urgency: 'high' });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      /* the browser threw this subscription away (signed out, cleared its data, uninstalled) */
      if (code === 404 || code === 410) await sql('delete from push_subs where endpoint = $1', [s.endpoint]);
      else problem = `a push didn't go through (${code ?? (e as Error).message})`;
    }
  }
  return { sent, problem };
}

/** When cron-job.org last ran the reminders, for the health page. */
export async function remindLastRun(sql: Sql): Promise<string | null> {
  const last = await getSetting<number>(sql, 'remind-last');
  return typeof last === 'number' ? new Date(last).toISOString() : null;
}

/* ---------- one run of the reminders ---------- */

/** Reminders that fell while the calls stopped for longer than this are not sent late. */
const CATCH_UP = 30 * 60000;

export async function runReminders(sql: Sql, env: Env, origin: string, owners: string[], now = Date.now()) {
  const zone = (await getZone(sql)) ?? 'UTC';
  const last = await getSetting<number>(sql, 'remind-last');
  const since = Math.max(typeof last === 'number' ? last : now - 10 * 60000, now - CATCH_UP);
  await putSetting(sql, 'remind-last', now);
  /* what was sent stays a while, so a late repeat is still caught, then goes */
  await sql(`delete from reminders_sent where sent_at < now() - interval '30 days'`);
  const [items, prefs] = await Promise.all([listPlan(sql), allPrefs(sql)]);
  const due = remindersDue(items, e => prefs.get(e), zone, since, now);
  const emailReady = !!(env.RESEND_API_KEY && env.REMIND_FROM);
  let emails = 0;
  let pushes = 0;
  const problems: string[] = [];
  const onTeam = new Map<string, boolean>();
  for (const r of due) {
    const p = prefs.get(r.email);
    if (!p || (!p.email && !p.push)) continue;
    /* someone taken off the team isn't reminded any more */
    if (!onTeam.has(r.email)) onTeam.set(r.email, owners.includes(r.email) || (await isOnTeam(sql, r.email)));
    if (!onTeam.get(r.email)) continue;
    const m = messageOf(r, zone, origin);
    if (p.email && emailReady && (await claim(sql, r, 'email'))) {
      const why = await sendEmail(env, r.email, m);
      if (why) problems.push(why);
      else emails++;
    }
    if (p.push && (await claim(sql, r, 'push'))) {
      const out = await sendPush(sql, r.email, m, origin);
      pushes += out.sent;
      if (out.problem) problems.push(out.problem);
    }
  }
  return { due: due.length, emails, pushes, problems: [...new Set(problems)] };
}

/* ---------- the handlers ---------- */

export interface RemindDeps {
  auth: Auth;
  db: (() => Promise<Sql>) | null;
  env: Env;
  owners: string[];
}

const sameSite = (req: Request) => req.headers.get('origin') === originOf(req) && (req.headers.get('content-type') ?? '').startsWith('application/json');

/** The secret matches, without telling anyone how much of it did. */
function secretOk(given: string, secret: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createRemind(deps: RemindDeps) {
  const { auth, db, env, owners } = deps;

  async function member(req: Request): Promise<{ email: string; cookies: string[]; sql: Sql } | Response> {
    const m = await auth.member(req);
    if (m instanceof Response) return m;
    if (!db) return json({ error: 'no-database' }, 503, m.cookies);
    try {
      return { email: (m.user?.email ?? 'local').toLowerCase(), cookies: m.cookies, sql: await db() };
    } catch {
      return json({ error: 'database' }, 503, m.cookies);
    }
  }

  const emailReady = () => !!(env.RESEND_API_KEY && env.REMIND_FROM);

  return {
    /** /api/prefs: GET your reminder choices (and whether email and push can be used); PUT {prefs}; POST {test: 'email' | 'push'} sends you a test */
    async prefs(req: Request): Promise<Response> {
      if (!['GET', 'PUT', 'POST'].includes(req.method)) return json({ error: 'method' }, 405);
      if (req.method !== 'GET' && !sameSite(req)) return json({ error: 'cross-site' }, 403);
      const m = await member(req);
      if (m instanceof Response) return m;
      const { sql, email, cookies } = m;
      if (req.method === 'GET') {
        const [prefs, keys, subs] = await Promise.all([getPrefs(sql, email), vapidKeys(sql), subsOf(sql, email)]);
        return json({ prefs, email: { ready: emailReady(), to: email }, push: { key: keys.publicKey, browsers: subs.length } }, 200, cookies);
      }
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body) return json({ error: 'bad-body' }, 400, cookies);
      if (req.method === 'PUT') {
        const prefs = cleanPrefs(body.prefs);
        if (!prefs) return json({ error: 'bad-prefs' }, 400, cookies);
        await setPrefs(sql, email, prefs);
        return json({ prefs }, 200, cookies);
      }
      /* a test, so people can see it works before a real one is due */
      const origin = originOf(req);
      const m0: Message = { title: 'A test reminder from Strike', body: 'This is how a reminder looks when a post is about to go out.', url: `${origin}/#calendar`, tag: 'test' };
      if (body.test === 'email') {
        if (!emailReady()) return json({ error: 'email-not-set-up' }, 409, cookies);
        const why = await sendEmail(env, email, m0);
        return why ? json({ error: 'email-failed', why }, 502, cookies) : json({ sent: 'email' }, 200, cookies);
      }
      if (body.test === 'push') {
        const out = await sendPush(sql, email, m0, origin);
        if (out.sent) return json({ sent: 'push', browsers: out.sent }, 200, cookies);
        return out.problem ? json({ error: 'push-failed', why: out.problem }, 502, cookies) : json({ error: 'no-browsers' }, 409, cookies);
      }
      return json({ error: 'bad-test' }, 400, cookies);
    },

    /** /api/push: POST {subscription} lets this browser be notified; DELETE {endpoint} stops it */
    async push(req: Request): Promise<Response> {
      if (req.method !== 'POST' && req.method !== 'DELETE') return json({ error: 'method' }, 405);
      if (!sameSite(req)) return json({ error: 'cross-site' }, 403);
      const m = await member(req);
      if (m instanceof Response) return m;
      const { sql, email, cookies } = m;
      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (req.method === 'DELETE') {
        if (typeof body?.endpoint !== 'string') return json({ error: 'bad-endpoint' }, 400, cookies);
        await sql('delete from push_subs where endpoint = $1 and email = $2', [body.endpoint, email]);
        return json({ done: true }, 200, cookies);
      }
      const sub = cleanSub(body?.subscription);
      if (!sub) return json({ error: 'bad-subscription' }, 400, cookies);
      await sql(
        `insert into push_subs (endpoint, email, p256dh, auth) values ($1, $2, $3, $4)
         on conflict (endpoint) do update set email = excluded.email, p256dh = excluded.p256dh, auth = excluded.auth`,
        [sub.endpoint, email, sub.keys.p256dh, sub.keys.auth],
      );
      return json({ done: true }, 200, cookies);
    },

    /** /api/remind: called by cron-job.org every 5 minutes, with “Authorization: Bearer CRON_SECRET” */
    async remind(req: Request): Promise<Response> {
      if (req.method !== 'GET' && req.method !== 'POST') return json({ error: 'method' }, 405);
      const secret = env.CRON_SECRET;
      if (!secret || secret.length < 16) return json({ error: 'not-set-up', fix: 'Add CRON_SECRET in Vercel (at least 16 random characters; the README shows how to make one), then redeploy.' }, 503);
      const given = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
      if (!secretOk(given, secret)) return json({ error: 'not-allowed' }, 401);
      if (!db) return json({ error: 'no-database' }, 503);
      try {
        /* links in the emails and pushes go to the site's own address */
        const site = env.STRIKE_SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : originOf(req));
        const out = await runReminders(await db(), env, site.replace(/\/$/, ''), owners);
        return json({ ok: true, ...out, email: emailReady() ? 'on' : 'not set up' });
      } catch {
        return json({ error: 'failed' }, 500);
      }
    },
  };
}
