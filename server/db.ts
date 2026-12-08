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

export async function ping(sql: Sql): Promise<'ok' | 'error'> {
  try {
    await sql('select 1');
    return 'ok';
  } catch {
    return 'error';
  }
}
