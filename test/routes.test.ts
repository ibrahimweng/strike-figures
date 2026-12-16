import { describe, expect, it } from 'vitest';
import { makeServer } from '../server/routes';

describe('server set-up', () => {
  it('is closed with no keys, and says so', async () => {
    const { routes } = makeServer({});
    const me = await routes['/api/me']!(new Request('https://x.example/api/me'));
    expect(me.status).toBe(503);
    const h = await routes['/api/health']!(new Request('https://x.example/api/health'));
    expect(await h.json()).toEqual({
      signIn: 'missing',
      teamList: false,
      database: 'missing',
      missing: ['VITE_WORKOS_CLIENT_ID', 'WORKOS_API_KEY', 'WORKOS_COOKIE_PASSWORD', 'ALLOWED_EMAILS'],
      reminders: { email: 'not set up (RESEND_API_KEY, REMIND_FROM)', timer: 'not set up (CRON_SECRET)', lastRun: null },
    });
  });

  it('says when reminders are set up, never the values', async () => {
    const { routes } = makeServer({ RESEND_API_KEY: 're_secret', REMIND_FROM: 'Strike <r@x.example>', CRON_SECRET: 'x'.repeat(32) });
    const text = await (await routes['/api/health']!(new Request('https://x.example/api/health'))).text();
    expect(JSON.parse(text).reminders).toEqual({ email: 'on', timer: 'on', lastRun: null });
    expect(text).not.toContain('re_secret');
    expect(text).not.toContain('xxxx');
  });

  it('is open only in local development', async () => {
    const { routes } = makeServer({}, { devOpen: true });
    expect(await (await routes['/api/me']!(new Request('http://localhost/api/me'))).json()).toEqual({ user: null, local: true });
  });

  it('turns sign-in on with the three WorkOS values and keeps a bad database address from breaking it', async () => {
    const { routes } = makeServer({
      VITE_WORKOS_CLIENT_ID: 'client_1',
      WORKOS_API_KEY: ' sk_test_1\n',
      WORKOS_COOKIE_PASSWORD: 'x'.repeat(40),
      ALLOWED_EMAILS: '@strike.money',
      DATABASE_URL: 'not a url',
      VERCEL_ENV: 'production',
    });
    const h = await routes['/api/health']!(new Request('https://x.example/api/health'));
    expect(await h.json()).toEqual({ signIn: 'on', teamList: true, database: 'error', environment: 'production' });
    const login = await routes['/login']!(new Request('https://x.example/login'));
    expect(login.headers.get('location')).toMatch(/^https:\/\/api\.workos\.com\/user_management\/authorize\?/);
  });

  it('names a cookie password that is too short, and never shows a value', async () => {
    const { routes } = makeServer({ VITE_WORKOS_CLIENT_ID: 'client_1', WORKOS_API_KEY: 'sk_test_secret', WORKOS_COOKIE_PASSWORD: 'short', ALLOWED_EMAILS: 'a@b.com' });
    const text = await (await routes['/api/health']!(new Request('https://x.example/api/health'))).text();
    expect(JSON.parse(text).missing).toEqual(['WORKOS_COOKIE_PASSWORD (needs 32 or more characters)']);
    expect(text).not.toContain('sk_test_secret');
    expect(text).not.toContain('short"');
    expect(text).not.toContain('a@b.com');
  });
});
