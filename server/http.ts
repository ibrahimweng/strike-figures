/* Small helpers for the server's Web Request/Response handlers: cookies,
   redirects and JSON. The same handlers run on Vercel and in the local
   dev server. */

export function cookiesOf(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export interface CookieOptions {
  /** seconds; 0 removes the cookie */
  maxAge: number;
  secure: boolean;
}

/** A first-party, script-proof cookie for the whole site. */
export function cookie(name: string, value: string, o: CookieOptions): string {
  return [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${Math.max(0, Math.round(o.maxAge))}`, ...(o.secure ? ['Secure'] : [])].join('; ');
}

export const isSecure = (req: Request) => new URL(req.url).protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';

/** The address people reached the site on (Vercel and the dev server both say so in the request). */
export function originOf(req: Request): string {
  const u = new URL(req.url);
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? u.host;
  const proto = req.headers.get('x-forwarded-proto') ?? u.protocol.replace(':', '');
  return `${proto}://${host}`;
}

export function redirect(to: string, cookies: string[] = []): Response {
  const headers = new Headers({ location: to, 'cache-control': 'no-store' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status: 302, headers });
}

export function json(body: unknown, status = 200, cookies: string[] = []): Response {
  const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(JSON.stringify(body), { status, headers });
}

/** A plain page for the few moments the sign-in can't go on (a stale link, sign-in not set up). */
export function page(title: string, text: string, status: number, link: { href: string; label: string } = { href: '/', label: 'Back to the tool' }): Response {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0C0C0C;color:#F5F5F5;font:16px/1.5 ui-sans-serif,system-ui,sans-serif}main{max-width:28rem;padding:24px}h1{font-size:24px;font-weight:500;margin:0 0 8px}p{color:#A0A0A8;margin:0 0 24px}a{color:#0C0C0C;background:#10B981;border-radius:8px;padding:10px 16px;text-decoration:none;font-weight:500}</style></head>
<body><main><h1>${esc(title)}</h1><p>${esc(text)}</p><a href="${esc(link.href)}">${esc(link.label)}</a></main></body></html>`;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
