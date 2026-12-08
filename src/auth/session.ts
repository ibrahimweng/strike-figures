/* Who is signed in (server/auth.ts answers at /api/me). Everything but the
   Skill page waits for a team member; the server checks again on every
   request that touches the team's data. */
import { create } from 'zustand';

export interface Member {
  email: string;
  name: string;
  picture: string | null;
}

export type Session =
  | { status: 'checking' }
  /** a team member; owners (set in Vercel) also manage the team */
  | { status: 'in'; user: Member; owner: boolean }
  /** running on a computer with no WorkOS keys: sign-in is off */
  | { status: 'local' }
  | { status: 'out' }
  /** signed in, but not on the team list (or the email isn't confirmed) */
  | { status: 'denied'; email: string; verified: boolean }
  | { status: 'error'; reason: 'not-configured' | 'busy' | 'offline' };

interface SessionState {
  session: Session;
  check: () => Promise<void>;
}

export async function fetchSession(): Promise<Session> {
  let r: Response;
  try {
    r = await fetch('/api/me', { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } });
  } catch {
    return { status: 'error', reason: 'offline' };
  }
  const body = (await r.json().catch(() => null)) as { user?: Member | null; owner?: boolean; local?: boolean; error?: string; verified?: boolean } | null;
  if (r.status === 200 && body?.local) return { status: 'local' };
  if (r.status === 200 && body?.user) return { status: 'in', user: body.user, owner: body.owner === true };
  if (r.status === 401) return { status: 'out' };
  if (r.status === 403) return { status: 'denied', email: body?.user?.email ?? '', verified: body?.verified !== false };
  if (body?.error === 'not-configured') return { status: 'error', reason: 'not-configured' };
  /* no server at all (a plain static copy) answers with the page itself */
  if (r.status === 404 || !body) return { status: 'error', reason: 'not-configured' };
  return { status: 'error', reason: 'busy' };
}

export const useSession = create<SessionState>(set => ({
  session: { status: 'checking' },
  check: async () => set({ session: await fetchSession() }),
}));

/** May manage the team: an owner, or anyone on a computer with sign-in off. */
export const canManage = (s: Session) => (s.status === 'in' && s.owner) || s.status === 'local';

export const canUse = (s: Session): s is Extract<Session, { status: 'in' | 'local' }> => s.status === 'in' || s.status === 'local';

/** The address that signs in and comes back to this part of the tool. */
export const signInHref = (mode: string) => `/login?to=${encodeURIComponent(mode)}`;

if (typeof window !== 'undefined') {
  void useSession.getState().check();
  /* coming back to the tab after a while: make sure the sign-in still holds */
  let last = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - last < 5 * 60_000) return;
    last = Date.now();
    void useSession.getState().check();
  });
}
