/* The team's database (Neon Postgres, from Vercel's Storage tab). One small
   query function, so the tests can run the same SQL on an in-memory
   Postgres. */
import { neon } from '@neondatabase/serverless';
import type { AuthUser } from './auth.js';

export type Row = Record<string, unknown>;
export type Sql = (text: string, params?: unknown[]) => Promise<Row[]>;

export function neonSql(url: string): Sql {
  const q = neon(url);
  return (text, params = []) => q.query(text, params) as Promise<Row[]>;
}

/** The tables, made the first time they are needed. Each statement is safe to run again. */
const SCHEMA = [
  `create table if not exists members (
    email text primary key,
    workos_id text not null,
    name text not null default '',
    picture text,
    first_seen timestamptz not null default now(),
    last_seen timestamptz not null default now()
  )`,
  /* who may open the tool, besides the owners in ALLOWED_EMAILS; managed on the Team page */
  `create table if not exists team (
    email text primary key,
    added_by text not null,
    added_at timestamptz not null default now()
  )`,
  /* every add and remove, for the Team page's recent changes */
  `create table if not exists team_log (
    id bigserial primary key,
    at timestamptz not null default now(),
    actor text not null,
    action text not null,
    email text not null
  )`,
  /* the content calendar (server/plan.ts): one row per idea or post */
  `create table if not exists plan_items (
    id text primary key,
    title text not null default '',
    notes text not null default '',
    day text,
    time text,
    networks jsonb not null default '["x"]',
    status text not null default 'idea',
    text_x text not null default '',
    text_li text not null default '',
    meta jsonb not null default '{}',
    design jsonb,
    thumb text,
    link text,
    rank double precision not null default 0,
    created_by text not null,
    created_at timestamptz not null default now(),
    updated_by text not null,
    updated_at timestamptz not null default now(),
    version integer not null default 1,
    deleted boolean not null default false
  )`,
  `create index if not exists plan_items_updated on plan_items (updated_at)`,
  /* the team's settings: the calendar's time zone */
  `create table if not exists settings (
    key text primary key,
    value jsonb not null
  )`,
  /* how each person is reminded about the posts they post (server/remind.ts) */
  `create table if not exists member_prefs (
    email text primary key,
    prefs jsonb not null,
    updated_at timestamptz not null default now()
  )`,
  /* the browsers each person allowed to notify them, even with the tool closed */
  `create table if not exists push_subs (
    endpoint text primary key,
    email text not null,
    p256dh text not null,
    auth text not null,
    created_at timestamptz not null default now()
  )`,
  /* each reminder sent, so it goes out once on each channel */
  `create table if not exists reminders_sent (
    item_id text not null,
    email text not null,
    due timestamptz not null,
    channel text not null,
    sent_at timestamptz not null default now(),
    primary key (item_id, email, due, channel)
  )`,
  /* pictures in the calendar's designs, so everyone on the team sees them */
  `create table if not exists images (
    id text primary key,
    type text not null,
    data bytea not null,
    w integer not null default 0,
    h integer not null default 0,
    created_by text not null,
    created_at timestamptz not null default now()
  )`,
];

export async function ensureSchema(sql: Sql): Promise<void> {
  for (const s of SCHEMA) await sql(s);
}

/** Remember who signed in, and when they last did. */
export async function upsertMember(sql: Sql, u: AuthUser): Promise<void> {
  await sql(
    `insert into members (email, workos_id, name, picture) values ($1, $2, $3, $4)
     on conflict (email) do update set workos_id = excluded.workos_id, name = excluded.name, picture = excluded.picture, last_seen = now()`,
    [u.email, u.id, u.name, u.picture],
  );
}

export async function listMembers(sql: Sql): Promise<{ email: string; name: string; picture: string | null; lastSeen: string }[]> {
  const rows = await sql(`select email, name, picture, last_seen from members order by last_seen desc`);
  return rows.map(r => ({ email: String(r.email), name: String(r.name), picture: (r.picture as string | null) ?? null, lastSeen: new Date(r.last_seen as string).toISOString() }));
}

export interface TeamMember {
  email: string;
  addedBy: string;
  addedAt: string;
  name: string | null;
  picture: string | null;
  /** when they last signed in, or null if they haven't yet */
  lastSeen: string | null;
}

export interface TeamChange {
  at: string;
  actor: string;
  action: 'add' | 'remove';
  email: string;
}

const iso = (v: unknown) => new Date(v as string).toISOString();

export async function isOnTeam(sql: Sql, email: string): Promise<boolean> {
  return (await sql('select 1 from team where email = $1', [email.toLowerCase()])).length > 0;
}

export async function listTeam(sql: Sql): Promise<TeamMember[]> {
  const rows = await sql(
    `select t.email, t.added_by, t.added_at, m.name, m.picture, m.last_seen
     from team t left join members m on m.email = t.email
     order by t.added_at desc, t.email`,
  );
  return rows.map(r => ({
    email: String(r.email),
    addedBy: String(r.added_by),
    addedAt: iso(r.added_at),
    name: (r.name as string | null) ?? null,
    picture: (r.picture as string | null) ?? null,
    lastSeen: r.last_seen ? iso(r.last_seen) : null,
  }));
}

/** Adds someone; false if they were already on the team. */
export async function addToTeam(sql: Sql, email: string, actor: string): Promise<boolean> {
  const added = await sql('insert into team (email, added_by) values ($1, $2) on conflict (email) do nothing returning email', [email, actor]);
  if (added.length) await sql(`insert into team_log (actor, action, email) values ($1, 'add', $2)`, [actor, email]);
  return added.length > 0;
}

/** Removes someone; false if they weren't on the team. */
export async function removeFromTeam(sql: Sql, email: string, actor: string): Promise<boolean> {
  const gone = await sql('delete from team where email = $1 returning email', [email]);
  if (gone.length) await sql(`insert into team_log (actor, action, email) values ($1, 'remove', $2)`, [actor, email]);
  return gone.length > 0;
}

export async function teamLog(sql: Sql, limit = 20): Promise<TeamChange[]> {
  const rows = await sql('select at, actor, action, email from team_log order by id desc limit $1', [limit]);
  return rows.map(r => ({ at: iso(r.at), actor: String(r.actor), action: r.action === 'remove' ? 'remove' : 'add', email: String(r.email) }));
}

/** The WorkOS user id of someone who has signed in before, to end their sessions. */
export async function workosIdOf(sql: Sql, email: string): Promise<string | null> {
  const rows = await sql('select workos_id from members where email = $1', [email]);
  return rows.length ? String(rows[0]!.workos_id) : null;
}

export async function ping(sql: Sql): Promise<'ok' | 'error'> {
  try {
    await sql('select 1');
    return 'ok';
  } catch {
    return 'error';
  }
}
