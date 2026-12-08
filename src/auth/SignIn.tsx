/* The page in front of the tool for anyone not signed in, and the account
   chip in the top bar. The Skill page never needs either. */
import { useState } from 'react';
import { DOT_CORNER } from '../engine/square';
import { useThread } from '../social/store';
import { signInHref, useSession, type Member, type Session } from './session';

export function SignInPage({ session }: { session: Exclude<Session, { status: 'in' } | { status: 'local' }> }) {
  const mode = useThread(s => s.mode);
  const setMode = useThread(s => s.setMode);
  const check = useSession(s => s.check);
  const [trying, setTrying] = useState(false);
  const retry = async () => {
    setTrying(true);
    await check();
    setTrying(false);
  };
  const toSkill = (
    <button className="btn soft" onClick={() => setMode('skill')}>
      Open the Skill page
    </button>
  );

  if (session.status === 'checking')
    return (
      <main className="si" aria-busy="true" data-testid="signin-checking">
        <p className="si-wait">Checking your sign-in…</p>
      </main>
    );

  let body;
  if (session.status === 'out')
    body = (
      <>
        <h1>Sign in to open the tool</h1>
        <p>The gallery, the editors and the team’s posts are for the Strike team. The Skill page stays open to everyone.</p>
        <div className="si-actions">
          <a className="btn primary" href={signInHref(mode)} data-testid="signin">
            Sign in
          </a>
          {toSkill}
        </div>
      </>
    );
  else if (session.status === 'denied')
    body = (
      <>
        <h1>{session.verified ? 'This account isn’t on the team list' : 'Confirm your email first'}</h1>
        <p>
          You’re signed in as <strong>{session.email || 'an unknown email'}</strong>.{' '}
          {session.verified
            ? 'Ask whoever runs the tool to add this email to the team list, or sign out and use your work account.'
            : 'Open the email WorkOS sent you, confirm it, then sign in again.'}
        </p>
        <div className="si-actions">
          <SignOutButton primary />
          {toSkill}
        </div>
      </>
    );
  else
    body =
      session.reason === 'not-configured' ? (
        <>
          <h1>Sign-in isn’t set up yet</h1>
          <p>This copy of the tool has no WorkOS keys, so it stays closed. The README says which three values to add in Vercel.</p>
          <div className="si-actions">{toSkill}</div>
        </>
      ) : (
        <>
          <h1>Couldn’t check your sign-in</h1>
          <p>{session.reason === 'offline' ? 'The tool can’t reach its server. Check your connection.' : 'The sign-in service didn’t answer in time.'}</p>
          <div className="si-actions">
            <button className="btn primary" onClick={retry} disabled={trying}>
              {trying ? 'Checking…' : 'Try again'}
            </button>
            {toSkill}
          </div>
        </>
      );

  return (
    <main className="si" data-testid={`signin-${session.status}`}>
      <section className="si-card">
        <Dots />
        {body}
      </section>
    </main>
  );
}

/** A padlock drawn in soft square dots, the tool's dot style. */
function Dots() {
  const rows = ['..XXXXX..', '.X.....X.', '.X.....X.', '.X.....X.', 'XXXXXXXXX', 'XXXXXXXXX', 'XXXX.XXXX', 'XXXX.XXXX', 'XXXXXXXXX'];
  const s = 7;
  const side = s - 1.5;
  return (
    <svg className="si-art" width={rows[0]!.length * s} height={rows.length * s} viewBox={`0 0 ${rows[0]!.length * s} ${rows.length * s}`} aria-hidden>
      {rows.flatMap((r, y) =>
        [...r].map((c, x) => (c === 'X' ? <rect key={`${x}-${y}`} x={x * s + 0.75} y={y * s + 0.75} width={side} height={side} rx={side * DOT_CORNER} /> : null)),
      )}
    </svg>
  );
}

function SignOutButton({ primary }: { primary?: boolean }) {
  return (
    <form method="post" action="/logout" className="si-out">
      <button className={primary ? 'btn primary' : 'btn soft small'} type="submit" data-testid="signout">
        Sign out
      </button>
    </form>
  );
}

/** The signed-in person in the top bar, with Sign out. */
export function Account() {
  const session = useSession(s => s.session);
  const setMode = useThread(s => s.setMode);
  const [open, setOpen] = useState(false);
  if (session.status === 'local')
    return (
      <>
        <span className="acct-local" title="No WorkOS keys on this computer, so sign-in is off here. It is always on at the live address.">
          Sign-in off (local)
        </span>
        <button className="btn soft small" onClick={() => setMode('team')} data-testid="open-team">
          Team
        </button>
      </>
    );
  if (session.status !== 'in') return null;
  const u = session.user;
  return (
    <div className="acct" onKeyDown={e => e.key === 'Escape' && setOpen(false)}>
      <button className="acct-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="true" title={u.email} data-testid="account">
        <Avatar user={u} />
      </button>
      {open && (
        <>
          <div className="acct-scrim" onClick={() => setOpen(false)} />
          <div className="acct-menu" role="menu">
            <Avatar user={u} big />
            <div className="acct-who">
              <span className="acct-name">{u.name}</span>
              <span className="acct-email">{u.email}</span>
            </div>
            {session.owner && (
              <button
                className="btn soft small acct-team"
                onClick={() => {
                  setOpen(false);
                  setMode('team');
                }}
                data-testid="open-team"
              >
                Team: who can open the tool
              </button>
            )}
            <SignOutButton />
          </div>
        </>
      )}
    </div>
  );
}

export function Avatar({ user, big }: { user: Pick<Member, 'email' | 'name' | 'picture'>; big?: boolean }) {
  const [broken, setBroken] = useState(false);
  const initials = (user.name || user.email)
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]!.toUpperCase())
    .join('');
  return (
    <span className={`acct-pic${big ? ' big' : ''}`} aria-hidden>
      {user.picture && !broken ? <img src={user.picture} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} /> : initials}
    </span>
  );
}
