/* Reminders in the tool: each person's choices (when, how, which sound),
   the sounds, letting this browser be notified with the tool closed, and
   the clock that, while the tool is open in a tab, pops up and plays the
   sound when one of your posts is due. Emails and pushes with the tool
   closed are sent by the server (server/remind.ts) on the same rules. */
import { create } from 'zustand';
import { useSession } from '../auth/session';
import { DEFAULT_PREFS, type Prefs, type Reminder, reminderTitle, remindersDue, type Sound } from '../../server/remindRules';
import { useThread } from '../social/store';
import { showPost } from './liveStore';
import { usePlan } from './store';

export type { Prefs, Sound };

interface RemindState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  prefs: Prefs;
  /** emails can be sent (Resend is set up in Vercel), and to whom */
  emailReady: boolean;
  emailTo: string;
  /** the key browsers need to be notified, and how many of yours are */
  pushKey: string | null;
  browsers: number;
  /** the reminders window: the first time, or from the bell */
  open: null | 'first' | 'settings';
  /** the first-time window was shown today (Later asks again tomorrow, not on every reload) */
  askedFirst: boolean;
  /** reminders that fired while the tool was open, newest first */
  shown: Shown[];
  load: () => Promise<void>;
  save: (prefs: Prefs) => Promise<boolean>;
  openPrefs: (how: null | 'first' | 'settings') => void;
  dismiss: (key: string) => void;
}

export interface Shown {
  key: string;
  id: string;
  title: string;
  body: string;
  at: number;
}

const json = (body: unknown) => ({ headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/* the first-time window: asked once a day until it's answered, so Later isn't undone by a reload */
const ASKED = 'strike-figures:remind-asked';
const today = () => new Date().toDateString();
function askedToday(): boolean {
  try {
    return localStorage.getItem(ASKED) === today();
  } catch {
    return false;
  }
}
function markAsked() {
  try {
    localStorage.setItem(ASKED, today());
  } catch {
    /* blocked: it asks again next visit */
  }
}

export const useRemind = create<RemindState>((set, get) => ({
  status: 'idle',
  prefs: DEFAULT_PREFS,
  emailReady: false,
  emailTo: '',
  pushKey: null,
  browsers: 0,
  open: null,
  askedFirst: askedToday(),
  shown: [],
  load: async () => {
    if (get().status === 'loading') return;
    set({ status: 'loading' });
    try {
      const r = await fetch('/api/prefs', { credentials: 'same-origin' });
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { prefs: Prefs; email: { ready: boolean; to: string }; push: { key: string; browsers: number } };
      set({ status: 'ready', prefs: j.prefs, emailReady: j.email.ready, emailTo: j.email.to, pushKey: j.push.key, browsers: j.push.browsers });
    } catch {
      set({ status: 'error' });
    }
  },
  save: async prefs => {
    try {
      const r = await fetch('/api/prefs', { method: 'PUT', credentials: 'same-origin', ...json({ prefs }) });
      if (!r.ok) return false;
      set({ prefs: ((await r.json()) as { prefs: Prefs }).prefs });
      return true;
    } catch {
      return false;
    }
  },
  openPrefs: open => {
    if (open === 'first') markAsked();
    set(s => ({ open, askedFirst: s.askedFirst || open === 'first' }));
  },
  dismiss: key => set(s => ({ shown: s.shown.filter(x => x.key !== key) })),
}));

/** Sends yourself a test email or push; what happened, in words. */
export async function sendTest(kind: 'email' | 'push'): Promise<{ ok: boolean; text: string }> {
  try {
    const r = await fetch('/api/prefs', { method: 'POST', credentials: 'same-origin', ...json({ test: kind }) });
    const j = (await r.json().catch(() => ({}))) as { error?: string; why?: string };
    if (r.ok) return { ok: true, text: kind === 'email' ? `Sent. Look in ${useRemind.getState().emailTo}.` : 'Sent. It shows on this computer in a moment.' };
    if (j.error === 'email-not-set-up') return { ok: false, text: 'Email isn’t connected yet: Resend needs adding in Vercel.' };
    if (j.error === 'no-browsers') return { ok: false, text: 'No browser is allowed yet. Turn notifications on here first.' };
    return { ok: false, text: j.why ? `It didn’t send: ${j.why}` : 'It didn’t send. Try again in a moment.' };
  } catch {
    return { ok: false, text: 'It didn’t send. Try again in a moment.' };
  }
}

/* ---------- sounds: made here, nothing to download ---------- */

export const SOUND_LABEL: Record<Sound, string> = { chime: 'Chime', drops: 'Drops', bell: 'Bell', none: 'No sound' };
export const SOUND_LINE: Record<Sound, string> = { chime: 'Two notes, rising', drops: 'Three soft taps', bell: 'One clear ring', none: 'Silent' };

let audio: AudioContext | null = null;

/** Plays a reminder sound. Browsers only allow it after the page has been clicked once, which the tool always has. */
export function playSound(sound: Sound) {
  if (sound === 'none' || typeof window === 'undefined') return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
    const ctx = audio;
    const note = (freq: number, at: number, length: number, type: OscillatorType, peak: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      const t = ctx.currentTime + at;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + length);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + length + 0.05);
    };
    if (sound === 'chime') {
      note(880, 0, 0.5, 'sine', 0.22);
      note(1318.5, 0.14, 0.7, 'sine', 0.18);
    } else if (sound === 'drops') {
      note(1046.5, 0, 0.18, 'triangle', 0.2);
      note(1174.7, 0.12, 0.18, 'triangle', 0.18);
      note(1568, 0.24, 0.3, 'triangle', 0.16);
    } else {
      note(659.3, 0, 1.4, 'sine', 0.24);
      note(1318.5, 0, 0.9, 'sine', 0.06);
      note(1977, 0, 0.5, 'sine', 0.03);
    }
  } catch {
    /* no sound on this computer */
  }
}

/* ---------- this browser, notified ---------- */

export const canNotify = () => typeof window !== 'undefined' && 'Notification' in window;
export const canPush = () => canNotify() && 'serviceWorker' in navigator && 'PushManager' in window;
/** On an iPhone or iPad, the tool must be opened from the Home Screen to be notified. */
export const needsHomeScreen = () =>
  typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent) && !(window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone);

/** Asks the browser for pop-ups; true when allowed. */
export async function allowPopups(): Promise<boolean> {
  if (!canNotify()) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  return (await Notification.requestPermission()) === 'granted';
}

const keyBytes = (b64: string) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};

/** Lets this browser be notified with the tool closed. What happened, in words. */
export async function allowPush(): Promise<{ ok: boolean; text: string }> {
  if (needsHomeScreen()) return { ok: false, text: 'On iPhone, add the tool to your Home Screen first (Share, then Add to Home Screen), open it from there and turn this on.' };
  if (!canPush()) return { ok: false, text: 'This browser can’t be notified with the tool closed. Chrome, Edge, Firefox and Safari can.' };
  if (!(await allowPopups())) return { ok: false, text: 'Notifications are blocked for this site. Allow them in the browser’s site settings (the icon left of the address), then try again.' };
  const key = useRemind.getState().pushKey;
  if (!key) return { ok: false, text: 'The tool couldn’t reach the server. Try again in a moment.' };
  try {
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
    const r = await fetch('/api/push', { method: 'POST', credentials: 'same-origin', ...json({ subscription: sub.toJSON() }) });
    if (!r.ok) throw new Error(String(r.status));
    useRemind.setState(s => ({ browsers: Math.max(1, s.browsers) }));
    return { ok: true, text: 'This browser will be notified, even with the tool closed.' };
  } catch {
    return { ok: false, text: 'This browser didn’t allow it. Try again, or use another browser.' };
  }
}

/** This browser is already set to be notified. */
export async function pushedHere(): Promise<boolean> {
  if (!canPush()) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    return !!(await reg?.pushManager.getSubscription());
  } catch {
    return false;
  }
}

/* ---------- the clock: while the tool is open ---------- */

const SEEN = 'strike-figures:reminded';
const seen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? '[]') as string[];
  } catch {
    return [];
  }
};
const markSeen = (key: string) => {
  try {
    localStorage.setItem(SEEN, JSON.stringify([key, ...seen().filter(k => k !== key)].slice(0, 300)));
  } catch {
    /* a convenience only */
  }
};

const NET: Record<string, string> = { x: 'X', linkedin: 'LinkedIn' };

/** What a reminder says in the tool (the server's emails and pushes say the same). */
export function wordsOf(r: Pick<Reminder, 'item' | 'before' | 'at'>, zone: string): { title: string; body: string } {
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(new Date(r.at));
  return { title: reminderTitle(r.item.title, r.before), body: `${r.item.time ? `At ${time}` : 'Today'} on ${r.item.networks.map(n => NET[n] ?? n).join(' and ')}.` };
}

let clock: ReturnType<typeof setInterval> | null = null;
let checked = 0;
let asked = false;

function tick() {
  const plan = usePlan.getState();
  const session = useSession.getState().session;
  const me = session.status === 'in' ? session.user.email.toLowerCase() : 'local';
  /* the calendar's posts, loaded once (the calendar page keeps them fresh while it's open; a hidden tab asks now and then) */
  if (plan.status !== 'ready' && !asked) {
    asked = true;
    void plan.load();
  } else if (plan.status === 'ready' && document.visibilityState !== 'visible') void plan.refresh();
  const now = Date.now();
  const since = checked || now - 60_000;
  checked = now;
  if (plan.status !== 'ready') return;
  const { prefs } = useRemind.getState();
  const mine = remindersDue(Object.values(plan.items), email => (email.toLowerCase() === me ? prefs : null), plan.zone, since, now).filter(r => r.email.toLowerCase() === me);
  const done = new Set(seen());
  for (const r of mine) {
    const key = `${r.item.id}-${r.due}`;
    if (done.has(key)) continue;
    markSeen(key);
    const words = wordsOf(r, plan.zone);
    useRemind.setState(s => ({ shown: [{ key, id: r.item.id, title: words.title, body: words.body, at: now }, ...s.shown].slice(0, 5) }));
    playSound(prefs.sound);
    /* a pop-up on the computer when the tab isn't the one being looked at; the same tag as the server's push, so they don't double up */
    if (prefs.popup && canNotify() && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
      try {
        const n = new Notification(words.title, { body: words.body, tag: `${r.item.id}-${r.before}`, icon: '/icon-192.png' });
        n.onclick = () => {
          window.focus();
          openPost(r.item.id);
          n.close();
        };
      } catch {
        /* pop-ups not allowed here */
      }
    }
  }
}

/** Opens a post on the calendar, from a reminder or the bell: a finished one as it looks live, on its day. */
export function openPost(id: string) {
  useThread.getState().setMode('calendar');
  showPost(id, true);
}

/** Starts the reminders clock while someone is signed in. */
export function startReminders(on: boolean) {
  if (clock) clearInterval(clock);
  clock = null;
  checked = 0;
  if (!on || typeof window === 'undefined') return;
  void useRemind.getState().load();
  tick();
  clock = setInterval(tick, 20_000);
}

/** A reminder link (?open=id, from an email or a push) opens that post. */
export function openFromLink() {
  try {
    const url = new URL(location.href);
    const id = url.searchParams.get('open');
    if (!id) return;
    url.searchParams.delete('open');
    history.replaceState(history.state, '', url.toString());
    const go = () => {
      if (usePlan.getState().status === 'ready') {
        if (usePlan.getState().items[id]) openPost(id);
        return true;
      }
      return false;
    };
    if (go()) return;
    void usePlan
      .getState()
      .load()
      .then(() => go());
  } catch {
    /* a convenience only */
  }
}
