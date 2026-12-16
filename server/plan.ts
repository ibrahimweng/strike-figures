/* The team's content calendar: ideas, what goes out on which day, on X or
   LinkedIn, with the design and the text for each. One calendar for the
   whole team, behind sign-in. Pictures in designs are kept here too
   (/api/image), so a teammate can open a post someone else started.

   Days and times are the team's: "2026-12-17" and "09:30" in the calendar's
   time zone (a setting), the way a content plan is read. Changes carry a
   version, so two people editing the same post don't overwrite each other
   unseen. Deleted items stay as tombstones, so everyone's open calendar
   hears about them. */
import type { Auth } from './auth.js';
import type { Row, Sql } from './db.js';
import { json, originOf } from './http.js';

export type Network = 'x' | 'linkedin';
export type PlanStatus = 'idea' | 'draft' | 'ready' | 'posted';
export const NETWORKS: Network[] = ['x', 'linkedin'];
export const STATUSES: PlanStatus[] = ['idea', 'draft', 'ready', 'posted'];

/** What a calendar entry carries besides its design (the list everyone polls). */
export interface PlanItem {
  id: string;
  title: string;
  notes: string;
  /** the day it goes out, or null while it's an idea with no date */
  day: string | null;
  /** HH:MM on that day, or null for any time */
  time: string | null;
  networks: Network[];
  status: PlanStatus;
  /** the post's text on each network */
  textX: string;
  textLi: string;
  /** small things that don't need their own column: the card size per network, a summary of the design */
  meta: PlanMeta;
  /** a small picture of the design, or null */
  thumb: string | null;
  /** the post once it's out */
  link: string | null;
  /** order among ideas, and within a day */
  rank: number;
  hasDesign: boolean;
  createdBy: string;
  updatedBy: string;
  updatedAt: string;
  version: number;
  deleted: boolean;
}

export interface PlanMeta {
  sizes?: Partial<Record<Network, string>>;
  /** posts in the design, and its first headline, for lists that don't load the design */
  posts?: number;
  headline?: string;
  moving?: boolean;
  /** the first card was finished in Pro: its picture comes from the Pro design */
  pro?: boolean;
  /** the gallery shelf to make its design from (an idea from a meeting suggests one) */
  shelf?: 'data' | 'images' | 'words' | 'listings';
  /** the kind of post (one of the team's kinds, from its setup) */
  kind?: string;
  /** the look an idea from a meeting was suggested with: a gallery design, a library figure, the ticker on a coin, the line under */
  look?: { template: string; figure?: string; ticker?: string; sub?: string };
  /** what goes out with the image on each network: no text, or a caption */
  caption?: Partial<Record<Network, 'none' | 'text'>>;
  /** the Text step was confirmed with Next */
  textOk?: boolean;
  /** who posts it (an email on the team), and so who is reminded */
  owner?: string;
  /** reminders for this post, in minutes before it goes out; none set: the owner's own defaults */
  remind?: number[];
}

/** What the team sets once, the first time the calendar opens: new posts start from it. */
export interface TeamSetup {
  /** the company's accounts: an X handle, a LinkedIn page's name or link */
  handles: Partial<Record<Network, string>>;
  /** the kinds of post the team makes (built-in ids or the team's own names) */
  kinds: string[];
  /** where new posts go */
  networks: Network[];
  /** the usual time on each network, HH:MM */
  times: Partial<Record<Network, string>>;
  /** 1: weeks start on Monday, 0: on Sunday */
  weekStart: 0 | 1;
}

/** The design itself: a list of posts (one, or an X thread), as the post editor keeps it. */
export type PlanDesign = Record<string, unknown> & { posts: unknown[] };

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const ID = /^[A-Za-z0-9_-]{6,64}$/;
const IMAGE_ID = /^img-[a-z0-9]+-[a-z0-9]+$/;
const SHELVES = ['data', 'images', 'words', 'listings'];
const SIZES = ['landscape', 'square', 'portrait', 'x-banner', 'x-article', 'li-banner', 'li-article', 'avatar'];
/** the most a design may weigh as text (a logo from an SVG can be large) */
const MAX_DESIGN = 1_500_000;
/** Vercel takes up to 4.5 MB in a request: pictures are kept under it */
export const MAX_IMAGE = 4_400_000;

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);

/** A setup from a browser, made safe to keep, or null when it isn't one. */
export function cleanSetup(v: unknown): TeamSetup | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const text = (x: unknown, max: number) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : '');
  const handles: TeamSetup['handles'] = {};
  const times: TeamSetup['times'] = {};
  const h = (r.handles && typeof r.handles === 'object' ? r.handles : {}) as Record<string, unknown>;
  const t = (r.times && typeof r.times === 'object' ? r.times : {}) as Record<string, unknown>;
  for (const n of NETWORKS) {
    const name = text(h[n], 120);
    if (name) handles[n] = name;
    if (typeof t[n] === 'string' && TIME.test(t[n] as string)) times[n] = t[n] as string;
  }
  const kinds = [...new Set((Array.isArray(r.kinds) ? r.kinds : []).map(k => text(k, 40)).filter(Boolean))].slice(0, 24);
  const networks = Array.isArray(r.networks) ? NETWORKS.filter(n => (r.networks as unknown[]).includes(n)) : [];
  return { handles, kinds, networks: networks.length ? networks : ['x'], times, weekStart: r.weekStart === 0 ? 0 : 1 };
}

/** A time zone the browser and the server both know, or null. */
export function cleanZone(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 64) return null;
  try {
    new Intl.DateTimeFormat('en', { timeZone: v });
    return v;
  } catch {
    return null;
  }
}

/** Only the fields a person may set, checked; anything else is dropped. */
export function cleanChanges(raw: unknown): { changes: Partial<PlanItem> & { design?: PlanDesign | null }; error?: string } {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const c: Partial<PlanItem> & { design?: PlanDesign | null } = {};
  if ('title' in r) c.title = str(r.title, 300) ?? '';
  if ('notes' in r) c.notes = str(r.notes, 5000) ?? '';
  if ('textX' in r) c.textX = str(r.textX, 10000) ?? '';
  if ('textLi' in r) c.textLi = str(r.textLi, 10000) ?? '';
  if ('day' in r) {
    if (r.day !== null && !(typeof r.day === 'string' && DAY.test(r.day))) return { changes: c, error: 'bad-day' };
    c.day = (r.day as string | null) ?? null;
  }
  if ('time' in r) {
    if (r.time !== null && !(typeof r.time === 'string' && TIME.test(r.time))) return { changes: c, error: 'bad-time' };
    c.time = (r.time as string | null) ?? null;
  }
  if ('networks' in r) {
    if (!Array.isArray(r.networks)) return { changes: c, error: 'bad-networks' };
    c.networks = NETWORKS.filter(n => (r.networks as unknown[]).includes(n));
  }
  if ('status' in r) {
    if (!STATUSES.includes(r.status as PlanStatus)) return { changes: c, error: 'bad-status' };
    c.status = r.status as PlanStatus;
  }
  if ('link' in r) {
    const l = str(r.link, 500)?.trim() ?? '';
    if (l && !/^https:\/\/[^\s]+$/i.test(l)) return { changes: c, error: 'bad-link' };
    c.link = l || null;
  }
  if ('thumb' in r) {
    if (r.thumb !== null && !(typeof r.thumb === 'string' && IMAGE_ID.test(r.thumb))) return { changes: c, error: 'bad-thumb' };
    c.thumb = (r.thumb as string | null) ?? null;
  }
  if ('rank' in r) {
    if (typeof r.rank !== 'number' || !Number.isFinite(r.rank)) return { changes: c, error: 'bad-rank' };
    c.rank = r.rank;
  }
  if ('meta' in r) {
    const m = (r.meta && typeof r.meta === 'object' ? r.meta : {}) as Record<string, unknown>;
    const sizes: Partial<Record<Network, string>> = {};
    const ms = (m.sizes && typeof m.sizes === 'object' ? m.sizes : {}) as Record<string, unknown>;
    for (const n of NETWORKS) if (typeof ms[n] === 'string' && SIZES.includes(ms[n] as string)) sizes[n] = ms[n] as string;
    c.meta = {
      sizes,
      ...(typeof m.posts === 'number' && m.posts >= 0 && m.posts < 100 ? { posts: Math.round(m.posts) } : {}),
      ...(typeof m.headline === 'string' ? { headline: m.headline.slice(0, 300) } : {}),
      ...(typeof m.moving === 'boolean' ? { moving: m.moving } : {}),
      ...(m.pro === true ? { pro: true } : {}),
      ...(typeof m.shelf === 'string' && SHELVES.includes(m.shelf) ? { shelf: m.shelf as PlanMeta['shelf'] } : {}),
      ...(typeof m.kind === 'string' && m.kind.trim() ? { kind: m.kind.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) } : {}),
      ...cleanLook(m.look),
      ...cleanCaption(m.caption),
      ...(m.textOk === true ? { textOk: true } : {}),
      ...(typeof m.owner === 'string' && EMAIL.test(m.owner) ? { owner: m.owner.toLowerCase() } : {}),
      ...(Array.isArray(m.remind) ? { remind: cleanRemind(m.remind) } : {}),
    };
  }
  if ('design' in r) {
    if (r.design === null) c.design = null;
    else {
      const d = r.design as Record<string, unknown> | undefined;
      if (!d || typeof d !== 'object' || !Array.isArray(d.posts) || !d.posts.length) return { changes: c, error: 'bad-design' };
      if (JSON.stringify(d).length > MAX_DESIGN) return { changes: c, error: 'design-too-big' };
      c.design = d as PlanDesign;
    }
  }
  return { changes: c };
}

/** A suggested look: names only (the tool checks they exist), and the line under. */
function cleanLook(v: unknown): { look?: PlanMeta['look'] } {
  if (!v || typeof v !== 'object') return {};
  const o = v as Record<string, unknown>;
  const NAME = /^[a-z0-9-]{1,40}$/;
  if (typeof o.template !== 'string' || !NAME.test(o.template)) return {};
  const sub = typeof o.sub === 'string' ? o.sub.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200) : '';
  return {
    look: {
      template: o.template,
      ...(typeof o.figure === 'string' && NAME.test(o.figure) ? { figure: o.figure } : {}),
      ...(typeof o.ticker === 'string' && /^[A-Z0-9]{1,8}$/.test(o.ticker) ? { ticker: o.ticker } : {}),
      ...(sub ? { sub } : {}),
    },
  };
}

const EMAIL = /^[^\s@<>]{1,100}@[^\s@<>]{1,100}\.[^\s@<>]{1,40}$/;

function cleanCaption(v: unknown): { caption?: PlanMeta['caption'] } {
  if (!v || typeof v !== 'object') return {};
  const caption: NonNullable<PlanMeta['caption']> = {};
  for (const n of NETWORKS) {
    const c = (v as Record<string, unknown>)[n];
    if (c === 'none' || c === 'text') caption[n] = c;
  }
  return Object.keys(caption).length ? { caption } : {};
}

/** Reminder times: whole minutes before, up to a week, at most six, latest first. */
export function cleanRemind(v: unknown[]): number[] {
  const mins = v.filter((m): m is number => typeof m === 'number' && Number.isInteger(m) && m >= 0 && m <= 7 * 24 * 60);
  return [...new Set(mins)].sort((a, b) => b - a).slice(0, 6);
}

const iso = (v: unknown) => new Date(v as string).toISOString();
const parseJson = <T>(v: unknown, fallback: T): T => {
  if (v == null) return fallback;
  if (typeof v === 'string') {
    try {
      return JSON.parse(v) as T;
    } catch {
      return fallback;
    }
  }
  return v as T;
};

const COLUMNS = 'id, title, notes, day, time, networks, status, text_x, text_li, meta, thumb, link, rank, design is not null as has_design, created_by, updated_by, updated_at, version, deleted';

function itemOf(r: Row): PlanItem {
  return {
    id: String(r.id),
    title: String(r.title ?? ''),
    notes: String(r.notes ?? ''),
    day: (r.day as string | null) ?? null,
    time: (r.time as string | null) ?? null,
    networks: parseJson<Network[]>(r.networks, ['x']),
    status: (r.status as PlanStatus) ?? 'idea',
    textX: String(r.text_x ?? ''),
    textLi: String(r.text_li ?? ''),
    meta: parseJson<PlanMeta>(r.meta, {}),
    thumb: (r.thumb as string | null) ?? null,
    link: (r.link as string | null) ?? null,
    rank: Number(r.rank ?? 0),
    hasDesign: r.has_design === true || r.has_design === 't',
    createdBy: String(r.created_by),
    updatedBy: String(r.updated_by),
    updatedAt: iso(r.updated_at),
    version: Number(r.version ?? 1),
    deleted: r.deleted === true || r.deleted === 't',
  };
}

/* column ↔ field, for the fields a change can carry */
const FIELD: Record<string, { col: string; json?: boolean }> = {
  title: { col: 'title' },
  notes: { col: 'notes' },
  day: { col: 'day' },
  time: { col: 'time' },
  networks: { col: 'networks', json: true },
  status: { col: 'status' },
  textX: { col: 'text_x' },
  textLi: { col: 'text_li' },
  meta: { col: 'meta', json: true },
  thumb: { col: 'thumb' },
  link: { col: 'link' },
  rank: { col: 'rank' },
  design: { col: 'design', json: true },
};

export async function listPlan(sql: Sql, since?: string): Promise<PlanItem[]> {
  const rows = since
    ? await sql(`select ${COLUMNS} from plan_items where updated_at > $1::timestamptz - interval '5 seconds' order by updated_at`, [since])
    : await sql(`select ${COLUMNS} from plan_items where not deleted order by day nulls first, time nulls first, rank`);
  return rows.map(itemOf);
}

export async function getItem(sql: Sql, id: string): Promise<(PlanItem & { design: PlanDesign | null }) | null> {
  const rows = await sql(`select ${COLUMNS}, design from plan_items where id = $1`, [id]);
  if (!rows.length) return null;
  return { ...itemOf(rows[0]!), design: parseJson<PlanDesign | null>(rows[0]!.design, null) };
}

export async function createItem(sql: Sql, id: string, c: Partial<PlanItem> & { design?: PlanDesign | null }, actor: string): Promise<PlanItem | null> {
  const cols = ['id', 'created_by', 'updated_by'];
  const vals: unknown[] = [id, actor, actor];
  const marks = ['$1', '$2', '$3'];
  for (const [k, v] of Object.entries(c)) {
    const f = FIELD[k];
    if (!f || v === undefined) continue;
    cols.push(f.col);
    vals.push(f.json ? (v === null ? null : JSON.stringify(v)) : v);
    marks.push(f.json ? `$${vals.length}::jsonb` : `$${vals.length}`);
  }
  const rows = await sql(`insert into plan_items (${cols.join(', ')}) values (${marks.join(', ')}) on conflict (id) do nothing returning ${COLUMNS}`, vals);
  return rows.length ? itemOf(rows[0]!) : null;
}

/** Applies a change if `version` is still the item's; otherwise null, and the caller sends the item as it is now. */
export async function updateItem(sql: Sql, id: string, version: number, c: Partial<PlanItem> & { design?: PlanDesign | null }, actor: string): Promise<PlanItem | null> {
  const sets = ['updated_by = $1', 'updated_at = now()', 'version = version + 1'];
  const vals: unknown[] = [actor];
  for (const [k, v] of Object.entries(c)) {
    const f = FIELD[k];
    if (!f || v === undefined) continue;
    vals.push(f.json ? (v === null ? null : JSON.stringify(v)) : v);
    sets.push(`${f.col} = $${vals.length}${f.json ? '::jsonb' : ''}`);
  }
  /* a new preview replaces the old one, which nothing else shows */
  const old = 'thumb' in c ? ((await sql(`select thumb from plan_items where id = $1`, [id]))[0]?.thumb as string | null | undefined) : null;
  vals.push(id, version);
  const rows = await sql(`update plan_items set ${sets.join(', ')} where id = $${vals.length - 1} and version = $${vals.length} and not deleted returning ${COLUMNS}`, vals);
  if (rows.length && old && old !== c.thumb) await dropThumb(sql, old);
  return rows.length ? itemOf(rows[0]!) : null;
}

/** A preview no entry shows any more. */
async function dropThumb(sql: Sql, id: string) {
  await sql(`delete from images where id = $1 and not exists (select 1 from plan_items where thumb = $1)`, [id]);
}

export async function deleteItem(sql: Sql, id: string, actor: string): Promise<boolean> {
  const old = (await sql(`select thumb from plan_items where id = $1`, [id]))[0]?.thumb as string | null | undefined;
  const rows = await sql(`update plan_items set deleted = true, design = null, thumb = null, updated_by = $1, updated_at = now(), version = version + 1 where id = $2 and not deleted returning id`, [actor, id]);
  if (rows.length && old) await dropThumb(sql, old);
  return rows.length > 0;
}

export async function getZone(sql: Sql): Promise<string | null> {
  const rows = await sql(`select value from settings where key = 'zone'`);
  if (!rows.length) return null;
  /* the driver hands back a JSON string already read, or (some drivers) still quoted */
  const v = rows[0]!.value;
  return cleanZone(v) ?? cleanZone(parseJson<string>(v, ''));
}

export async function getSetup(sql: Sql): Promise<TeamSetup | null> {
  const rows = await sql(`select value from settings where key = 'setup'`);
  if (!rows.length) return null;
  const v = rows[0]!.value;
  return cleanSetup(typeof v === 'string' ? parseJson<unknown>(v, null) : v);
}

export async function setSetup(sql: Sql, setup: TeamSetup): Promise<void> {
  await sql(`insert into settings (key, value) values ('setup', $1::jsonb) on conflict (key) do update set value = excluded.value`, [JSON.stringify(setup)]);
}

export async function setZone(sql: Sql, zone: string): Promise<void> {
  await sql(`insert into settings (key, value) values ('zone', $1::jsonb) on conflict (key) do update set value = excluded.value`, [JSON.stringify(zone)]);
}

export async function putImage(sql: Sql, id: string, type: string, bytes: Uint8Array, w: number, h: number, actor: string): Promise<void> {
  await sql(`insert into images (id, type, data, w, h, created_by) values ($1, $2, decode($3, 'base64'), $4, $5, $6) on conflict (id) do nothing`, [id, type, Buffer.from(bytes).toString('base64'), w, h, actor]);
}

export async function getImage(sql: Sql, id: string): Promise<{ type: string; bytes: Uint8Array } | null> {
  const rows = await sql(`select type, encode(data, 'base64') as b64 from images where id = $1`, [id]);
  if (!rows.length) return null;
  return { type: String(rows[0]!.type), bytes: new Uint8Array(Buffer.from(String(rows[0]!.b64), 'base64')) };
}

export async function hasImages(sql: Sql, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const rows = await sql(`select id from images where id = any($1::text[])`, [ids]);
  return rows.map(r => String(r.id));
}

/* ---- the handlers ---- */

export interface PlanDeps {
  auth: Auth;
  db: (() => Promise<Sql>) | null;
}

/** A change must come from the tool's own pages: same address, sent as JSON (or, for a picture, with the tool's own header). */
function sameSite(req: Request, picture = false): boolean {
  const origin = req.headers.get('origin');
  if (!origin || origin !== originOf(req)) return false;
  return picture ? req.headers.get('x-strike') === 'picture' : (req.headers.get('content-type') ?? '').startsWith('application/json');
}

export function createPlan(deps: PlanDeps) {
  const { auth, db } = deps;

  /** The signed-in team member and the database, or the answer to send instead. */
  async function member(req: Request): Promise<{ actor: string; cookies: string[]; sql: Sql } | Response> {
    const m = await auth.member(req);
    if (m instanceof Response) return m;
    if (!db) return json({ error: 'no-database' }, 503, m.cookies);
    try {
      return { actor: m.user?.email ?? 'local', cookies: m.cookies, sql: await db() };
    } catch {
      return json({ error: 'database' }, 503, m.cookies);
    }
  }

  return {
    /** /api/plan: GET the calendar (or ?since= what changed, ?id= one item with its design); POST {items} to add; PATCH {id, version, changes}; DELETE {id}; PUT {zone} or {setup} */
    async handle(req: Request): Promise<Response> {
      const method = req.method;
      if (!['GET', 'POST', 'PATCH', 'DELETE', 'PUT'].includes(method)) return json({ error: 'method' }, 405);
      if (method !== 'GET' && !sameSite(req)) return json({ error: 'cross-site' }, 403);
      const m = await member(req);
      if (m instanceof Response) return m;
      const { sql, actor, cookies } = m;
      const url = new URL(req.url);
      const now = new Date().toISOString();

      if (method === 'GET') {
        const id = url.searchParams.get('id');
        if (id) {
          const item = ID.test(id) ? await getItem(sql, id) : null;
          return item && !item.deleted ? json({ item, now }, 200, cookies) : json({ error: 'not-found' }, 404, cookies);
        }
        const since = url.searchParams.get('since');
        const sinceOk = since && !Number.isNaN(Date.parse(since)) ? new Date(since).toISOString() : undefined;
        const [items, zone, setup, people] = await Promise.all([listPlan(sql, sinceOk), getZone(sql), getSetup(sql), sql(`select email, name, picture from members`)]);
        return json({ items, zone, setup, people: people.map(p => ({ email: String(p.email), name: String(p.name ?? ''), picture: (p.picture as string | null) ?? null })), now, since: sinceOk ?? null }, 200, cookies);
      }

      const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body) return json({ error: 'bad-body' }, 400, cookies);

      if (method === 'PUT') {
        if ('setup' in body) {
          const setup = cleanSetup(body.setup);
          if (!setup) return json({ error: 'bad-setup' }, 400, cookies);
          await setSetup(sql, setup);
          return json({ setup }, 200, cookies);
        }
        const zone = cleanZone(body.zone);
        if (!zone) return json({ error: 'bad-zone' }, 400, cookies);
        await setZone(sql, zone);
        return json({ zone }, 200, cookies);
      }

      if (method === 'POST') {
        const list = Array.isArray(body.items) ? body.items.slice(0, 200) : [];
        if (!list.length) return json({ error: 'no-items' }, 400, cookies);
        const made: PlanItem[] = [];
        for (const raw of list) {
          const r = (raw ?? {}) as Record<string, unknown>;
          const id = typeof r.id === 'string' && ID.test(r.id) ? r.id : `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
          const { changes, error } = cleanChanges(r);
          if (error) return json({ error, made }, 400, cookies);
          if (!changes.networks?.length) changes.networks = ['x'];
          const item = await createItem(sql, id, changes, actor);
          if (item) made.push(item);
        }
        return json({ items: made, now }, 200, cookies);
      }

      const id = typeof body.id === 'string' && ID.test(body.id) ? body.id : null;
      if (!id) return json({ error: 'bad-id' }, 400, cookies);

      if (method === 'DELETE') {
        const gone = await deleteItem(sql, id, actor);
        return json({ done: gone ? 'deleted' : 'not-there' }, 200, cookies);
      }

      /* PATCH */
      const version = typeof body.version === 'number' ? body.version : NaN;
      const { changes, error } = cleanChanges(body.changes);
      if (error) return json({ error }, 400, cookies);
      if (changes.networks && !changes.networks.length) return json({ error: 'bad-networks' }, 400, cookies);
      const item = await updateItem(sql, id, version, changes, actor);
      if (item) return json({ item, now }, 200, cookies);
      const current = await getItem(sql, id);
      if (!current || current.deleted) return json({ error: 'not-found' }, 404, cookies);
      return json({ error: 'changed', item: current }, 409, cookies);
    },

    /** /api/image: GET ?id= a picture; POST its bytes (headers x-image-id, x-image-w, x-image-h); ?have=a,b asks which are already kept */
    async image(req: Request): Promise<Response> {
      const method = req.method;
      if (method !== 'GET' && method !== 'POST') return json({ error: 'method' }, 405);
      if (method === 'POST' && !sameSite(req, true)) return json({ error: 'cross-site' }, 403);
      const m = await member(req);
      if (m instanceof Response) return m;
      const { sql, actor, cookies } = m;
      const url = new URL(req.url);
      if (method === 'GET') {
        const have = url.searchParams.get('have');
        if (have !== null) {
          const ids = have.split(',').filter(x => IMAGE_ID.test(x)).slice(0, 100);
          return json({ have: await hasImages(sql, ids) }, 200, cookies);
        }
        const id = url.searchParams.get('id') ?? '';
        const img = IMAGE_ID.test(id) ? await getImage(sql, id) : null;
        if (!img) return json({ error: 'not-found' }, 404, cookies);
        /* a picture never runs anything, even an SVG opened on its own */
        const headers = new Headers({ 'content-type': img.type, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
        for (const c of cookies) headers.append('set-cookie', c);
        return new Response(img.bytes as BodyInit, { status: 200, headers });
      }
      const id = req.headers.get('x-image-id') ?? '';
      const type = (req.headers.get('content-type') ?? '').split(';')[0]!.trim();
      if (!IMAGE_ID.test(id)) return json({ error: 'bad-id' }, 400, cookies);
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'].includes(type)) return json({ error: 'bad-type' }, 400, cookies);
      const bytes = new Uint8Array(await req.arrayBuffer());
      if (!bytes.length) return json({ error: 'empty' }, 400, cookies);
      if (bytes.length > MAX_IMAGE) return json({ error: 'too-big' }, 413, cookies);
      const w = Math.max(0, Math.min(20000, Number(req.headers.get('x-image-w')) || 0));
      const h = Math.max(0, Math.min(20000, Number(req.headers.get('x-image-h')) || 0));
      await putImage(sql, id, type, bytes, w, h, actor);
      return json({ id }, 200, cookies);
    },
  };
}
