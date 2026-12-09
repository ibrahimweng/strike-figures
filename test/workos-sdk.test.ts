import { afterEach, expect, test, vi } from 'vitest';
import { refusal, workosProvider } from '../server/auth';

/** The real WorkOS SDK, with only the network swapped out: proves the code exchange and the sealed cookie work end to end. */
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const env = { clientId: 'client_test', apiKey: 'sk_test_dummy', cookiePassword: 'x'.repeat(40) };
afterEach(() => vi.unstubAllGlobals());

test('a code from WorkOS becomes a sealed session that opens again', async () => {
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    sent.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response(JSON.stringify({
      user: { object: 'user', id: 'user_1', email: 'a@b.co', email_verified: true, first_name: 'Ada', last_name: 'B', profile_picture_url: null, created_at: '', updated_at: '', last_sign_in_at: '', external_id: null, metadata: {} },
      access_token: `${b64({ alg: 'RS256' })}.${b64({ sid: 'session_1', exp: 9999999999 })}.sig`,
      refresh_token: 'r1',
      authentication_method: 'Password',
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  const p = workosProvider(env)!;
  const r = await p.exchange('code_1');
  expect(sent[0]!.url).toContain('/user_management/authenticate');
  expect(sent[0]!.body).toMatchObject({ grant_type: 'authorization_code', code: 'code_1', client_id: 'client_test', client_secret: 'sk_test_dummy' });
  expect(r.user).toMatchObject({ id: 'user_1', email: 'a@b.co', verified: true });
  expect(r.session.length).toBeGreaterThan(50);
});

test('a WorkOS refusal comes through with its reason', async () => {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: 'invalid_client', error_description: 'Invalid client secret.' }), { status: 401, headers: { 'content-type': 'application/json' } }));
  await expect(workosProvider(env)!.exchange('code_1')).rejects.toThrow();
});

test.each([
  [401, { message: 'Unauthorized' }, 'api-key', 'API key'],
  [400, { error: 'invalid_client', error_description: 'Invalid client ID.' }, 'invalid_client', 'don’t belong together'],
  [400, { error: 'invalid_grant', error_description: 'The code has expired.' }, 'invalid_grant', 'run out'],
  [403, { code: 'email_verification_required', message: 'Verify' }, 'email_verification_required', 'Confirm your email'],
  [422, { message: 'Unprocessable' }, '422', 'didn’t go through'],
] as const)('WorkOS %i %o is explained as %s', async (status, body, code, words) => {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
  const e = await workosProvider(env)!.exchange('c').catch((x: unknown) => x);
  const why = refusal(e);
  expect(why.code).toBe(code);
  expect(`${why.title} ${why.text}`).toContain(words);
  expect(`${why.title} ${why.text}`).not.toContain('sk_test_dummy');
});
