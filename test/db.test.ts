import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { ensureSchema, listMembers, ping, upsertMember, type Sql } from '../server/db';

/** The same SQL on an in-memory Postgres. */
function memory(): Sql {
  const pg = new PGlite();
  return async (text, params = []) => (await pg.query<Record<string, unknown>>(text, params)).rows;
}

describe('database', () => {
  it('makes its tables and can do so again', async () => {
    const sql = memory();
    await ensureSchema(sql);
    await ensureSchema(sql);
    expect(await ping(sql)).toBe('ok');
    expect(await listMembers(sql)).toEqual([]);
  });

  it('remembers members once each, with their latest name', async () => {
    const sql = memory();
    await ensureSchema(sql);
    await upsertMember(sql, { id: 'user_1', email: 'ann@strike.money', verified: true, name: 'Ann', picture: null });
    await upsertMember(sql, { id: 'user_2', email: 'bob@strike.money', verified: true, name: 'Bob', picture: 'https://x/b.png' });
    /* Bob was last here long ago; Ann signs in again now */
    await sql(`update members set last_seen = '2020-01-01' where email = 'bob@strike.money'`);
    await upsertMember(sql, { id: 'user_1', email: 'ann@strike.money', verified: true, name: 'Ann Lee', picture: null });
    const list = await listMembers(sql);
    expect(list.map(m => m.email).sort()).toEqual(['ann@strike.money', 'bob@strike.money']);
    expect(list.find(m => m.email === 'ann@strike.money')!.name).toBe('Ann Lee');
    expect(list[0]!.email).toBe('ann@strike.money');
  });

  it('reports a database that does not answer', async () => {
    const broken: Sql = async () => {
      throw new Error('no route');
    };
    expect(await ping(broken)).toBe('error');
  });
});
