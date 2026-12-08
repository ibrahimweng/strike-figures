import { describe, expect, it } from 'vitest';
import { makeServer } from '../server/routes';

describe('server set-up', () => {
  it('is closed with no keys, and says so', async () => {
    const { routes } = makeServer({});
    const me = await routes['/api/me']!(new Request('https://x.example/api/me'));
    expect(me.status).toBe(503);
    const h = await routes['/api/health']!(new Request('https://x.example/api/health'));
    expect(await h.json()).toEqual({ signIn: 'missing', teamList: false, database: 'missing' });
  });

  it('is open only in local development', async () => {
    const { routes } = makeServer({}, { devOpen: true });
    expect(await (await routes['/api/me']!(new Request('http://localhost/api/me'))).json()).toEqual({ user: null, local: true });
  });

  it('turns sign-in on with the three WorkOS values and keeps a bad database address from breaking it', async () => {
    const { routes } = makeServer({
      VITE_WORKOS_CLIENT_ID: 'client_1',
      WORKOS_API_KEY: 'sk_test_1',
      WORKOS_COOKIE_PASSWORD: 'x'.repeat(40),
      ALLOWED_EMAILS: '@strike.money',
      DATABASE_URL: 'not a url',
    });
    const h = await routes['/api/health']!(new Request('https://x.example/api/health'));
    expect(await h.json()).toEqual({ signIn: 'on', teamList: true, database: 'error' });
    const login = await routes['/login']!(new Request('https://x.example/login'));
    expect(login.headers.get('location')).toMatch(/^https:\/\/api\.workos\.com\/user_management\/authorize\?/);
  });
});
