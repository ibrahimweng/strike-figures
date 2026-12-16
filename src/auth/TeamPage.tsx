/* Team: who can open the tool. Owners (set in Vercel, never removed here)
   add people by email and remove them; server/team.ts checks every change. */
import { useEffect, useState, type FormEvent } from 'react';
import { LogoWait } from '../ui/Loader';
import { Avatar } from './SignIn';
import { canManage, useSession } from './session';

interface Person {
  email: string;
  addedBy: string;
  addedAt: string;
  name: string | null;
  picture: string | null;
  lastSeen: string | null;
}
interface Change {
  at: string;
  actor: string;
  action: 'add' | 'remove';
  email: string;
}
interface TeamView {
  owners: string[];
  members: Person[];
  log: Change[];
}

const ERRORS: Record<string, string> = {
  'bad-email': 'That doesn’t look like an email address.',
  'already-owner': 'That person is an owner, so they’re always in.',
  owner: 'Owners are set in Vercel and can’t be removed here.',
  'owners-only': 'Only the owners can manage the team.',
  'no-database': 'The team list needs the database. Check the DATABASE settings in Vercel.',
  database: 'The database didn’t answer. Try again in a moment.',
  'signed-out': 'You’ve been signed out. Sign in again to manage the team.',
  'cross-site': 'That change was refused. Reload the page and try again.',
  busy: 'The sign-in service didn’t answer. Try again in a moment.',
};
const say = (code: string | undefined) => ERRORS[code ?? ''] ?? 'Something went wrong. Try again in a moment.';

async function call(method: 'GET' | 'POST' | 'DELETE', email?: string): Promise<{ ok: boolean; body: Partial<TeamView> & { error?: string; done?: string; signedOut?: boolean } }> {
  try {
    const r = await fetch('/api/team', {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: method === 'GET' ? { accept: 'application/json' } : { 'content-type': 'application/json', accept: 'application/json' },
      body: email === undefined ? undefined : JSON.stringify({ email }),
    });
    const body = await r.json().catch(() => ({ error: 'server' }));
    return { ok: r.ok, body };
  } catch {
    return { ok: false, body: { error: 'offline' } };
  }
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function TeamPage() {
  const session = useSession(s => s.session);
  const [view, setView] = useState<TeamView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const allowed = canManage(session);

  useEffect(() => {
    if (!allowed) return;
    void call('GET').then(({ ok, body }) => (ok ? setView(body as TeamView) : setError(say(body.error))));
  }, [allowed]);

  const take = (body: Partial<TeamView>) => body.members && setView({ owners: body.owners ?? [], members: body.members, log: body.log ?? [] });

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    setNote(null);
    const { ok, body } = await call('POST', email);
    setBusy(false);
    take(body);
    if (!ok) return setNote(say(body.error));
    setNote(body.done === 'already' ? `${email.trim().toLowerCase()} is already on the team.` : `Added. ${email.trim().toLowerCase()} can sign in now.`);
    setEmail('');
  };

  const remove = async (who: string) => {
    setBusy(true);
    setNote(null);
    const { ok, body } = await call('DELETE', who);
    setBusy(false);
    setConfirming(null);
    take(body);
    if (!ok) return setNote(say(body.error));
    setNote(body.signedOut ? `Removed. ${who} has been signed out.` : `Removed. ${who} can’t open the tool any more.`);
  };

  if (!allowed)
    return (
      <main className="tm" data-testid="team">
        <div className="tm-wrap">
          <h1>Team</h1>
          <p className="tm-lead">Only the owners can manage who opens the tool.</p>
        </div>
      </main>
    );

  return (
    <main className="tm" data-testid="team">
      <div className="tm-wrap">
        <h1>Team</h1>
        <p className="tm-lead">Who can open the tool. Add someone and they can sign in right away; remove them and they’re signed out.</p>

        <form className="tm-add" onSubmit={add}>
          <input
            className="tm-input"
            type="email"
            inputMode="email"
            autoComplete="off"
            spellCheck={false}
            placeholder="name@company.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
            aria-label="Email to add"
            data-testid="team-email"
          />
          <button className="btn primary" type="submit" disabled={busy || !email.trim()} data-testid="team-add">
            Add
          </button>
        </form>
        {note && (
          <p className="tm-note" role="status">
            {note}
          </p>
        )}
        {error && <p className="tm-note tm-error">{error}</p>}

        <section className="tm-sec">
          <h2>
            Owners <span>{view?.owners.length ?? ''}</span>
          </h2>
          <p className="tm-sub">Always in, and they manage the team. Set in Vercel (ALLOWED_EMAILS), so they can’t be removed here.</p>
          <ul className="tm-list">
            {(view?.owners ?? []).map(o => (
              <li key={o} className="tm-row">
                <Avatar user={{ email: o, name: '', picture: null }} />
                <span className="tm-who">
                  <span className="tm-email">{o.startsWith('@') ? `Everyone at ${o.slice(1)}` : o}</span>
                </span>
                <span className="tm-tag">Owner</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="tm-sec">
          <h2>
            People <span>{view ? view.members.length : ''}</span>
          </h2>
          {!view && !error && <LogoWait line="Loading the team" />}
          {view && !view.members.length && <p className="tm-sub">Nobody yet. Add an email above.</p>}
          <ul className="tm-list">
            {(view?.members ?? []).map(m => (
              <li key={m.email} className="tm-row" data-testid={`team-row-${m.email}`}>
                <Avatar user={{ email: m.email, name: m.name ?? '', picture: m.picture }} />
                <span className="tm-who">
                  <span className="tm-email">{m.name ? `${m.name} · ${m.email}` : m.email}</span>
                  <span className="tm-meta">
                    Added by {m.addedBy} on {day(m.addedAt)} · {m.lastSeen ? `last signed in ${day(m.lastSeen)}` : 'hasn’t signed in yet'}
                  </span>
                </span>
                {confirming === m.email ? (
                  <span className="tm-confirm">
                    <button className="btn soft small tm-danger" onClick={() => remove(m.email)} disabled={busy} data-testid="team-confirm">
                      Remove {m.email}
                    </button>
                    <button className="btn small" onClick={() => setConfirming(null)}>
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button className="btn soft small" onClick={() => setConfirming(m.email)} disabled={busy} data-testid="team-remove">
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        {!!view?.log.length && (
          <section className="tm-sec">
            <h2>Recent changes</h2>
            <ul className="tm-log">
              {view.log.map((c, i) => (
                <li key={i}>
                  <span>
                    {c.actor} {c.action === 'add' ? 'added' : 'removed'} <strong>{c.email}</strong>
                  </span>
                  <time dateTime={c.at}>{when(c.at)}</time>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
