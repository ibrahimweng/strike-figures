/* Reminders on screen: the bell with what's coming up (and what's late),
   the drop-down notes when one of your posts is due, the window where you
   choose when and how you're reminded (asked once, the first time), and the
   "Who posts it" and reminder times in a post's When step. */
import { useEffect, useMemo, useState } from 'react';
import { canManage, canUse, useSession } from '../auth/session';
import { useThread } from '../social/store';
import { Seg } from '../ui/controls';
import { BEFORE_CHOICES, beforeLabel, beforeList, beforeOf, DEFAULT_BEFORE, goesOutAt, leftLine, leftOn, MAX_BEFORE, ownerOf, type Prefs, SOUNDS, type Sound } from '../../server/remindRules';
import type { PlanItem } from './api';
import { allowPopups, allowPush, canNotify, needsHomeScreen, openFromLink, openPost, playSound, pushedHere, sendTest, SOUND_LABEL, SOUND_LINE, startReminders, useRemind } from './remind';
import { NetLogo } from './StepParts';
import { todayIn } from './dates';
import { usePlan } from './store';

const useMe = () => useSession(s => (s.session.status === 'in' ? s.session.user.email.toLowerCase() : 'local'));

/** The time now, ticking every half minute, for “in 40 min”. */
function useNow(every = 30_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

/** “in 40 min”, “in 1 h 30 min”, “in 9 h”, “2 days ago”. */
function fromNow(at: number, now: number): string {
  const m = Math.round((at - now) / 60000);
  const a = Math.abs(m);
  const hm = () => {
    const five = Math.round(a / 5) * 5;
    const h = Math.floor(five / 60);
    return `${h} h${five % 60 ? ` ${five % 60} min` : ''}`;
  };
  const days = Math.round(a / 1440);
  const words = a < 1 ? 'now' : a < 60 ? `${a} min` : a < 360 ? hm() : a < 60 * 36 ? `${Math.round(a / 60)} h` : `${days} day${days === 1 ? '' : 's'}`;
  if (words === 'now') return 'now';
  return m > 0 ? `in ${words}` : `${words} ago`;
}

/* ---------- mounted once, beside the app ---------- */

/** The reminders clock, the drop-down notes and the reminders window, on every page while signed in. */
export function RemindLayer() {
  const session = useSession(s => s.session);
  const on = canUse(session);
  const mode = useThread(s => s.mode);
  const status = useRemind(s => s.status);
  const prefsSet = useRemind(s => s.prefs.set);
  const askedFirst = useRemind(s => s.askedFirst);
  const open = useRemind(s => s.open);
  const planReady = usePlan(s => s.status === 'ready');
  const setupDone = usePlan(s => !!s.setup && !s.setupOpen);
  /* not over a post someone is working on (its steps, or just back from designing it) */
  const postOpen = usePlan(s => !!s.openId);
  useEffect(() => {
    startReminders(on);
    if (on) openFromLink();
    return () => startReminders(false);
  }, [on]);
  /* the first time someone uses the calendar (after the team's setup), ask how they want to be reminded */
  useEffect(() => {
    if (!(on && mode === 'calendar' && status === 'ready' && !prefsSet && !askedFirst && planReady && setupDone && !postOpen && !open)) return;
    /* after the setup's dots have settled, so the two don't land on top of each other */
    const t = setTimeout(() => useRemind.getState().openPrefs('first'), 1400);
    return () => clearTimeout(t);
  }, [on, mode, status, prefsSet, askedFirst, planReady, setupDone, postOpen, open]);
  if (!on) return null;
  return (
    <>
      <Toasts />
      {open && <RemindersDialog how={open} />}
    </>
  );
}

/* ---------- the drop-down notes ---------- */

function Toasts() {
  const shown = useRemind(s => s.shown);
  if (!shown.length) return null;
  return (
    <div className="remind-toasts" role="region" aria-label="Reminders" aria-live="polite" data-testid="remind-toasts">
      {shown.map(t => (
        <Toast key={t.key} t={t} />
      ))}
    </div>
  );
}

/** One note; it goes by itself after a while (the bell keeps the post), unless the pointer is on it. */
function Toast({ t }: { t: { key: string; id: string; title: string; body: string } }) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const timer = setTimeout(() => useRemind.getState().dismiss(t.key), 20_000);
    return () => clearTimeout(timer);
  }, [held, t.key]);
  return (
        <div className="remind-toast" data-testid="remind-toast" onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)}>
          <span className="remind-toast-dot" aria-hidden="true" />
          <div className="remind-toast-text">
            <b>{t.title}</b>
            <span>{t.body}</span>
          </div>
          <div className="remind-toast-btns">
            <button
              className="btn small primary"
              onClick={() => {
                openPost(t.id);
                useRemind.getState().dismiss(t.key);
              }}
            >
              Open the post
            </button>
            <button className="btn icon small soft" aria-label="Dismiss" onClick={() => useRemind.getState().dismiss(t.key)}>
              ✕
            </button>
          </div>
        </div>
  );
}

/* ---------- the bell ---------- */

interface Row {
  item: PlanItem;
  at: number;
  late: boolean;
  /** the next reminder for it, if it's yours */
  next: number | null;
}

function useUpcoming(mine: boolean) {
  const items = usePlan(s => s.items);
  const zone = usePlan(s => s.zone);
  const prefs = useRemind(s => s.prefs);
  const me = useMe();
  const now = useNow();
  return useMemo(() => {
    const rows: Row[] = [];
    const soon = now + 14 * 86_400_000;
    const back = now - 7 * 86_400_000;
    for (const item of Object.values(items)) {
      if (item.deleted || item.status === 'posted') continue;
      const at = goesOutAt(item, zone);
      if (at === null || at > soon || at < back) continue;
      const ours = ownerOf(item).toLowerCase() === me;
      if (mine && !ours) continue;
      const late = at < now;
      const next = ours && !late ? (beforeOf(item, prefs).map(b => at - b * 60000).filter(d => d > now).sort((a, b) => a - b)[0] ?? null) : null;
      rows.push({ item, at, late, next });
    }
    return rows.sort((a, b) => a.at - b.at);
  }, [items, zone, prefs, me, now, mine]);
}

export function Bell() {
  const session = useSession(s => s.session);
  const [open, setOpen] = useState(false);
  const all = useUpcoming(false);
  const me = useMe();
  const zone = usePlan(s => s.zone);
  if (!canUse(session)) return null;
  /* the badge: posts whose time passed unposted (everyone's), and yours due today, in the team's time zone */
  const today = todayIn(zone);
  const count = all.filter(r => r.late || (ownerOf(r.item).toLowerCase() === me && todayIn(zone, new Date(r.at)) === today)).length;
  const late = all.some(r => r.late);
  return (
    <div className="bell" onKeyDown={e => e.key === 'Escape' && setOpen(false)}>
      <button className={`btn soft icon bell-btn${open ? ' on' : ''}`} onClick={() => {
          /* the bell lists what the notes said, so opening it puts them away */
          if (!open) useRemind.setState({ shown: [] });
          setOpen(!open);
        }} aria-expanded={open} aria-label={`Upcoming posts${count ? `, ${count} need you` : ''}`} title="Upcoming posts and reminders" data-testid="bell">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round">
          <path d="M4 11.5V7a4 4 0 0 1 8 0v4.5l1 1.2H3z" />
          <path d="M6.6 14a1.5 1.5 0 0 0 2.8 0" strokeLinecap="round" />
        </svg>
        {count > 0 && <span className={`bell-count${late ? ' late' : ''}`}>{count > 9 ? '9+' : count}</span>}
      </button>
      {open && (
        <>
          <div className="acct-scrim" onClick={() => setOpen(false)} />
          <Upcoming onClose={() => setOpen(false)} />
        </>
      )}
    </div>
  );
}

function Upcoming({ onClose }: { onClose: () => void }) {
  const [mine, setMine] = useState(true);
  const rows = useUpcoming(mine);
  const zone = usePlan(s => s.zone);
  const people = usePlan(s => s.people);
  const status = usePlan(s => s.status);
  const prefs = useRemind(s => s.prefs);
  const me = useMe();
  const now = useNow();
  const dayKey = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
  const today = dayKey(now);
  const tomorrow = dayKey(now + 86_400_000);
  const groups: { name: string; rows: Row[] }[] = [];
  const put = (name: string, r: Row) => {
    const g = groups.find(x => x.name === name);
    if (g) g.rows.push(r);
    else groups.push({ name, rows: [r] });
  };
  for (const r of rows) {
    const d = dayKey(r.at);
    put(r.late ? 'Late: time passed, not posted' : d === today ? 'Today' : d === tomorrow ? 'Tomorrow' : r.at - now < 7 * 86_400_000 ? 'This week' : 'Next week', r);
  }
  const timeOf = (r: Row) => (r.item.time ? new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(new Date(r.at)) : 'Any time');
  const dayOf = (r: Row) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(r.at));
  const nameOf = (email: string) => (email.toLowerCase() === me ? 'You' : people.find(p => p.email === email)?.name || email.split('@')[0]);
  return (
    <div className="bell-panel" role="dialog" aria-label="Upcoming posts" data-testid="upcoming">
      <div className="bell-head">
        <h3>Upcoming</h3>
        <Seg<'mine' | 'all'>
          value={mine ? 'mine' : 'all'}
          options={[
            { value: 'mine', label: 'Yours' },
            { value: 'all', label: 'Everyone’s' },
          ]}
          onChange={v => setMine(v === 'mine')}
        />
      </div>
      <div className="bell-list">
        {status !== 'ready' ? (
          <p className="cal-empty">Opening the calendar…</p>
        ) : !groups.length ? (
          <p className="cal-empty">{mine ? 'Nothing of yours in the next two weeks. Posts you post show here, with their reminders.' : 'Nothing planned in the next two weeks.'}</p>
        ) : (
          groups.map(g => (
            <section key={g.name} className={`bell-group${g.name.startsWith('Late') ? ' late' : ''}`}>
              <h4>{g.name}</h4>
              {g.rows.map(r => {
                const left = leftOn(r.item);
                return (
                  <button
                    key={r.item.id}
                    className="bell-row"
                    onClick={() => {
                      openPost(r.item.id);
                      onClose();
                    }}
                    data-testid="upcoming-row"
                  >
                    <span className="bell-time">
                      {g.name === 'Today' || g.name === 'Tomorrow' ? timeOf(r) : dayOf(r)}
                    </span>
                    <span className="bell-what">
                      <b>{r.item.title.trim() || 'Untitled'}</b>
                      <span className={`bell-left${left.length ? '' : ' ready'}`}>
                        {leftLine(r.item)}
                        {r.late ? ` · ${fromNow(r.at, now)}` : r.next ? ` · reminder ${fromNow(r.next, now)}` : ''}
                        {!mine ? ` · ${nameOf(ownerOf(r.item))}` : ''}
                      </span>
                    </span>
                    <span className="bell-nets">
                      {r.item.networks.map(n => (
                        <NetLogo key={n} n={n} size={12} />
                      ))}
                    </span>
                  </button>
                );
              })}
            </section>
          ))
        )}
      </div>
      <button
        className="bell-foot"
        onClick={() => {
          onClose();
          useRemind.getState().openPrefs('settings');
        }}
        data-testid="upcoming-reminders"
      >
        <span>
          Reminders: {beforeList(prefs.before)}
          {prefs.sound !== 'none' ? ` · ${SOUND_LABEL[prefs.sound]}` : ''}
        </span>
        <span className="bell-change">Change</span>
      </button>
    </div>
  );
}

/* ---------- picking times ---------- */

/** The reminder times as chips, with your own time to add. */
export function BeforeChips({ value, onChange, testid = 'remind' }: { value: number[]; onChange: (v: number[]) => void; testid?: string }) {
  const [n, setN] = useState('');
  const [unit, setUnit] = useState<1 | 60 | 1440>(60);
  const choices = [...new Set([...BEFORE_CHOICES, ...value])].sort((a, b) => b - a);
  const toggle = (m: number) => onChange(value.includes(m) ? value.filter(x => x !== m) : [...value, m].sort((a, b) => b - a).slice(0, 6));
  const add = () => {
    const m = Math.round(Number(n) * unit);
    if (!Number.isFinite(m) || m < 0 || m > MAX_BEFORE) return;
    if (!value.includes(m)) onChange([...value, m].sort((a, b) => b - a).slice(0, 6));
    setN('');
  };
  return (
    <div className="remind-pick">
      <div className="remind-chips" role="group" aria-label="Reminder times">
        {choices.map(m => {
          const on = value.includes(m);
          return (
            <button key={m} className={`remind-chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggle(m)} data-testid={`${testid}-${m}`}>
              {on && (
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M2 5.2l2 2 4-4.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
              {m === 0 ? 'At the time' : `${beforeLabel(m)} before`}
            </button>
          );
        })}
      </div>
      <div className="remind-own">
        <span className="cal-faint">Or your own:</span>
        <input className="text remind-n" inputMode="numeric" value={n} onChange={e => setN(e.target.value.replace(/[^\d.]/g, ''))} onKeyDown={e => e.key === 'Enter' && add()} placeholder="45" aria-label="How long before" data-testid={`${testid}-own`} />
        <select className="text remind-unit" value={unit} onChange={e => setUnit(Number(e.target.value) as 1 | 60 | 1440)} aria-label="Minutes, hours or days">
          <option value={1}>min</option>
          <option value={60}>hours</option>
          <option value={1440}>days</option>
        </select>
        <button className="btn small soft" disabled={!n} onClick={add} data-testid={`${testid}-add`}>
          Add
        </button>
      </div>
    </div>
  );
}

/* ---------- the reminders window ---------- */

const STEPS = ['When to remind you', 'How', 'The sound'] as const;

function RemindersDialog({ how }: { how: 'first' | 'settings' }) {
  const saved = useRemind(s => s.prefs);
  const emailReady = useRemind(s => s.emailReady);
  const emailTo = useRemind(s => s.emailTo);
  const manager = useSession(s => canManage(s.session));
  const [draft, setDraft] = useState<Prefs>(() => (saved.set ? saved : { ...saved, before: DEFAULT_BEFORE, popup: true }));
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(how === 'settings' ? STEPS.length - 1 : 0);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [here, setHere] = useState(false);
  useEffect(() => {
    void pushedHere().then(setHere);
  }, []);
  const set = (p: Partial<Prefs>) => setDraft(d => ({ ...d, ...p }));
  const go = (i: number) => {
    setStep(i);
    setReached(r => Math.max(r, i));
    setNote(null);
  };
  const close = () => useRemind.getState().openPrefs(null);
  const finish = async () => {
    setSaving(true);
    const ok = await useRemind.getState().save({ ...draft, set: true });
    setSaving(false);
    if (!ok) return setNote({ ok: false, text: 'Your reminders didn’t save. Try again in a moment.' });
    close();
    usePlan.getState().say(`You’ll be reminded ${beforeList(draft.before)} your posts go out.`);
  };
  const summary = (i: number) =>
    i === 0
      ? draft.before.length
        ? `${beforeList(draft.before)} each post`
        : 'No reminders'
      : i === 1
        ? ['In the bell', draft.popup && 'pop-up', draft.email && 'email', draft.push && 'this computer or phone'].filter(Boolean).join(', ')
        : SOUND_LABEL[draft.sound];
  const way = (key: 'popup' | 'email' | 'push', name: string, line: string, disabled = false, onTurnOn?: () => Promise<boolean>) => {
    const on = draft[key];
    return (
      <button
        className={`pick-card small${on ? ' on' : ''}`}
        role="checkbox"
        aria-checked={on}
        disabled={disabled}
        onClick={async () => {
          if (on) return set({ [key]: false });
          if (onTurnOn && !(await onTurnOn())) return;
          set({ [key]: true });
        }}
        data-testid={`remind-way-${key}`}
      >
        <span className="pick-card-name">{name}</span>
        <span className="pick-card-line">{line}</span>
        {on && <WayCheck />}
      </button>
    );
  };
  const body = (i: number) => {
    if (i === 0)
      return (
        <>
          <p className="cal-help">Before each post you post. A post can have its own times in its When step.</p>
          <BeforeChips value={draft.before} onChange={before => set({ before })} />
        </>
      );
    if (i === 1)
      return (
        <>
          <p className="cal-help">Posts you post always show in the bell at the top. Choose what else reminds you.</p>
          <div className="pick-cards three remind-ways">
            <div className="pick-card small on fixed" aria-disabled="true">
              <span className="pick-card-name">In the bell</span>
              <span className="pick-card-line">Always on</span>
              <WayCheck />
            </div>
            {way('popup', 'Pop-up and sound', 'While the tool is open in a tab', !canNotify() && !draft.popup, async () => {
              const ok = await allowPopups();
              /* the sound still plays in the tab without the browser's pop-ups */
              if (!ok) setNote({ ok: false, text: 'The browser blocked pop-ups for this site, so you’ll hear the sound and see the note in the tool. Allow notifications in the site settings for pop-ups too.' });
              return true;
            })}
            {way('email', 'Email', emailReady ? `To ${emailTo}` : 'Not connected yet', !emailReady && !draft.email)}
            {way('push', 'This computer or phone', needsHomeScreen() ? 'Add to Home Screen first' : 'Even with the tool closed', false, async () => {
              const r = await allowPush();
              setNote(r);
              if (r.ok) setHere(true);
              return r.ok;
            })}
          </div>
          {!emailReady && <p className="cal-help">{manager ? 'Email starts once you add RESEND_API_KEY and REMIND_FROM in Vercel (the README has the steps).' : 'Email starts once an owner connects it.'}</p>}
          {draft.push && !here && <p className="cal-help">Turned on for another browser. Turn it off and on again to add this one too.</p>}
          <div className="remind-tests">
            {draft.email && emailReady && (
              <button className="btn small soft" onClick={async () => setNote(await sendTest('email'))} data-testid="remind-test-email">
                Send me a test email
              </button>
            )}
            {draft.push && here && (
              <button className="btn small soft" onClick={async () => setNote(await sendTest('push'))} data-testid="remind-test-push">
                Send a test here
              </button>
            )}
          </div>
        </>
      );
    return (
      <>
        <p className="cal-help">Plays with each reminder while the tool is open. Click one to hear it.</p>
        <div className="pick-cards two slim remind-sounds" role="radiogroup" aria-label="Sound">
          {SOUNDS.map((s: Sound) => {
            const on = draft.sound === s;
            return (
              <button
                key={s}
                className={`pick-card${on ? ' on' : ''}`}
                role="radio"
                aria-checked={on}
                onClick={() => {
                  set({ sound: s });
                  playSound(s);
                }}
                data-testid={`remind-sound-${s}`}
              >
                <span className="pick-card-name">
                  <SoundIcon sound={s} /> {SOUND_LABEL[s]}
                </span>
                <span className="pick-card-line">{SOUND_LINE[s]}</span>
                {on && <WayCheck />}
              </button>
            );
          })}
        </div>
      </>
    );
  };
  const last = STEPS.length - 1;
  return (
    <div className="cal-modal-back" onMouseDown={e => e.target === e.currentTarget && how === 'settings' && close()}>
      <div className="cal-modal setup-modal" role="dialog" aria-label="Your reminders" data-testid="reminders">
        <h3>{how === 'first' ? 'How should we remind you?' : 'Your reminders'}</h3>
        <p className="cal-help">{how === 'first' ? 'For the posts you post. Asked once; change it any time from the bell at the top.' : 'For the posts you post. Only you see these.'}</p>
        <ol className="cal-steps">
          {STEPS.map((title, i) => {
            const on = i === step;
            const locked = i > reached;
            const done = !locked && !on;
            return (
              <li key={title} className={`cal-step${on ? ' on' : ''}${done ? ' done' : ''}${locked ? ' locked' : ''}`} data-testid={`remind-step-${i}`}>
                <button className="cal-step-head" disabled={locked || on} onClick={() => go(i)} aria-expanded={on}>
                  <span className="cal-step-n" aria-hidden="true">
                    {done ? '✓' : i + 1}
                  </span>
                  <span className="cal-step-text">
                    <span className="cal-step-name">{title}</span>
                    {!on && !locked && <span className="cal-step-sum">{summary(i)}</span>}
                  </span>
                  {!on && !locked && <span className="cal-step-edit">Change</span>}
                </button>
                {on && (
                  <div className="cal-step-body">
                    {body(i)}
                    {note && <p className={`cal-help${note.ok ? ' remind-ok' : ' cal-error'}`}>{note.text}</p>}
                    {i < last && (
                      <button className="btn soft cal-next" onClick={() => go(i + 1)} data-testid="remind-next">
                        Next: {STEPS[i + 1]}
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        <div className="cal-modal-actions">
          <button className="btn soft" onClick={close} data-testid="remind-later">
            {how === 'first' ? 'Later' : 'Cancel'}
          </button>
          {(how === 'settings' || reached === last) && (
            <button className="btn primary" disabled={saving} onClick={() => void finish()} data-testid="remind-save">
              {saving ? 'Saving…' : 'Save my reminders'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function WayCheck() {
  return (
    <svg className="pick-check" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="9" />
      <path d="M5 9.2l2.6 2.6L13 6.4" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SoundIcon({ sound }: { sound: Sound }) {
  return (
    <svg className="sound-icon" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 5.2h2.2L7 3v8L4.2 8.8H2z" />
      {sound === 'none' ? <path d="M9.5 5.5l3 3M12.5 5.5l-3 3" /> : <path d="M9.5 5a3 3 0 0 1 0 4M11 3.5a5 5 0 0 1 0 7" />}
    </svg>
  );
}

/* ---------- in a post's When step ---------- */

/** Who posts it, and when they're reminded about this post. */
export function PostReminders({ item, onChange }: { item: PlanItem; onChange: (meta: PlanItem['meta']) => void }) {
  const people = usePlan(s => s.people);
  const me = useMe();
  const prefs = useRemind(s => s.prefs);
  const [changing, setChanging] = useState(false);
  const owner = ownerOf(item).toLowerCase();
  const mine = owner === me;
  const own = item.meta.remind;
  /* the team, with you first; whoever it's assigned to stays listed even if they haven't signed in yet */
  const options = useMemo(() => {
    const list = [{ email: me, name: 'You' }, ...people.filter(p => p.email.toLowerCase() !== me).map(p => ({ email: p.email.toLowerCase(), name: p.name || p.email }))];
    if (!list.some(p => p.email === owner)) list.push({ email: owner, name: owner });
    return list;
  }, [people, me, owner]);
  const usual = mine ? prefs.before : null;
  const set = (meta: Partial<PlanItem['meta']>) => {
    const next = { ...item.meta, ...meta };
    if (meta.remind === undefined && 'remind' in meta) delete next.remind;
    onChange(next);
  };
  return (
    <div className="cal-field remind-post">
      <span>Who posts it</span>
      <select
        className="text"
        value={owner}
        onChange={e => {
          const email = e.target.value;
          set({ owner: email === item.createdBy.toLowerCase() ? undefined : email });
        }}
        data-testid="cal-owner"
      >
        {options.map(p => (
          <option key={p.email} value={p.email}>
            {p.name}
          </option>
        ))}
      </select>
      <div className="remind-line">
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round">
          <path d="M4 11.5V7a4 4 0 0 1 8 0v4.5l1 1.2H3z" />
          <path d="M6.6 14a1.5 1.5 0 0 0 2.8 0" strokeLinecap="round" />
        </svg>
        <span data-testid="cal-remind-line">
          {mine ? 'You’re' : `${options.find(p => p.email === owner)?.name ?? owner} is`} reminded{' '}
          {own ? beforeList(own) : usual ? `${beforeList(usual)} (your usual)` : 'at their usual times'}
          {!item.day ? ', once it has a day' : ''}.
        </span>
        <button className="remind-change" onClick={() => setChanging(!changing)} aria-expanded={changing} data-testid="cal-remind-change">
          {changing ? 'Done' : 'Change'}
        </button>
      </div>
      {changing && (
        <div className="remind-post-pick">
          <BeforeChips value={own ?? usual ?? DEFAULT_BEFORE} onChange={v => set({ remind: v })} testid="cal-remind" />
          {own && (
            <button className="btn small soft" onClick={() => set({ remind: undefined })} data-testid="cal-remind-usual">
              Use {mine ? 'my' : 'their'} usual times
            </button>
          )}
        </div>
      )}
    </div>
  );
}
