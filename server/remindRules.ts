/* Reminders: when each post's reminders fall, whom they go to, and what is
   still left to do on it. Plain rules with no server parts, so the tool's
   pages (pop-ups and the chime while it is open) and the server (emails and
   pushes when it is closed) agree on every reminder. */
import type { PlanItem } from './plan.js';

export type Sound = 'chime' | 'drops' | 'bell' | 'none';
export const SOUNDS: Sound[] = ['chime', 'drops', 'bell', 'none'];

/** How one person is reminded about the posts they post. */
export interface Prefs {
  /** minutes before a post goes out, latest first: 120 and 30 unless they chose others */
  before: number[];
  /** a pop-up on the computer while the tool is open in a tab */
  popup: boolean;
  /** the sound with it */
  sound: Sound;
  /** an email, even with the tool closed */
  email: boolean;
  /** a notification on this computer or phone, even with the tool closed */
  push: boolean;
  /** they have chosen (the tool asks once, the first time) */
  set: boolean;
}

export const DEFAULT_BEFORE = [120, 30];
export const DEFAULT_PREFS: Prefs = { before: DEFAULT_BEFORE, popup: true, sound: 'chime', email: false, push: false, set: false };

/** The times offered: a day, a few hours, an hour, half an hour, a quarter, at the time. */
export const BEFORE_CHOICES = [1440, 240, 120, 60, 30, 15, 0];

/** The longest a reminder can be set before a post: a week. */
export const MAX_BEFORE = 7 * 24 * 60;

/** Minutes before, as people say them: “1 day”, “2 h”, “30 min”, “at the time”. */
export function beforeLabel(m: number): string {
  if (m === 0) return 'at the time';
  if (m % 1440 === 0) return `${m / 1440} day${m === 1440 ? '' : 's'}`;
  if (m % 60 === 0) return `${m / 60} h`;
  if (m > 60) return `${Math.floor(m / 60)} h ${m % 60} min`;
  return `${m} min`;
}

/** What a reminder says first, the same in the tool, the email and the push: “Title” goes out in 2 h. */
export function reminderTitle(title: string, before: number): string {
  const name = `“${title.trim() || 'Untitled'}”`;
  return before === 0 ? `${name} goes out now` : `${name} goes out in ${beforeLabel(before)}`;
}

/** “2 h and 30 min before”, or “at the time”. */
export function beforeList(mins: number[]): string {
  if (!mins.length) return 'no reminders';
  const ahead = [...new Set(mins.filter(m => m > 0))].sort((a, b) => b - a).map(beforeLabel);
  const parts: string[] = [];
  if (ahead.length) parts.push(`${ahead.length > 1 ? `${ahead.slice(0, -1).join(', ')} and ${ahead[ahead.length - 1]}` : ahead[0]} before`);
  if (mins.includes(0)) parts.push('at the time');
  return parts.join(' and ');
}

/** Whole minutes before, up to a week, at most six, latest first. */
export function cleanBefore(v: unknown): number[] | null {
  if (!Array.isArray(v)) return null;
  const mins = v.filter((m): m is number => typeof m === 'number' && Number.isInteger(m) && m >= 0 && m <= MAX_BEFORE);
  return [...new Set(mins)].sort((a, b) => b - a).slice(0, 6);
}

/** Someone's reminder choices as sent, kept only if they make sense. */
export function cleanPrefs(v: unknown): Prefs | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const before = cleanBefore(r.before);
  if (!before) return null;
  return {
    before,
    popup: r.popup === true,
    sound: SOUNDS.includes(r.sound as Sound) ? (r.sound as Sound) : 'chime',
    email: r.email === true,
    push: r.push === true,
    set: true,
  };
}

/* ---------- when ---------- */

/** How far a time zone is ahead of UTC at a moment, in minutes. */
function offsetMinutes(zone: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(at));
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value ?? 0);
  return (Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - at) / 60000;
}

/** A day and a time on the team's clock, as a moment. */
export function momentOf(day: string, time: string, zone: string): number {
  const [y, mo, d] = day.split('-').map(Number) as [number, number, number];
  const [h, mi] = time.split(':').map(Number) as [number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let at = guess - offsetMinutes(zone, guess) * 60000;
  /* across a clock change, the offset at the answer is the one that counts */
  const again = guess - offsetMinutes(zone, at) * 60000;
  if (again !== at) at = again;
  return at;
}

/** A post with a day but no time is reminded about as if it went out at 9:00. */
export const ANY_TIME = '09:00';

/** When a post goes out, or null while it has no day. */
export const goesOutAt = (it: Pick<PlanItem, 'day' | 'time'>, zone: string): number | null => (it.day ? momentOf(it.day, it.time ?? ANY_TIME, zone) : null);

/** Who posts it: whoever it's assigned to, or whoever added it. */
export const ownerOf = (it: Pick<PlanItem, 'meta' | 'createdBy'>): string => it.meta.owner ?? it.createdBy;

/** The post's own reminders, or its owner's usual ones. */
export const beforeOf = (it: Pick<PlanItem, 'meta'>, prefs: Prefs | null | undefined): number[] => it.meta.remind ?? prefs?.before ?? DEFAULT_BEFORE;

export interface Reminder {
  item: PlanItem;
  /** who it goes to */
  email: string;
  /** minutes before the post */
  before: number;
  /** when it falls, and when the post goes out */
  due: number;
  at: number;
}

/** The reminders that fell in the window (`since`, `now`], for posts not out yet. */
export function remindersDue(items: PlanItem[], prefsOf: (email: string) => Prefs | null | undefined, zone: string, since: number, now: number): Reminder[] {
  const out: Reminder[] = [];
  for (const item of items) {
    if (item.deleted || item.status === 'posted') continue;
    const at = goesOutAt(item, zone);
    if (at === null || at < since) continue;
    const email = ownerOf(item);
    for (const before of beforeOf(item, prefsOf(email))) {
      const due = at - before * 60000;
      if (due > since && due <= now) out.push({ item, email, before, due, at });
    }
  }
  return out.sort((a, b) => a.due - b.due);
}

/* ---------- what's left ---------- */

/** The kinds of post that are words only, with no card to make. */
const WORDS_ONLY = new Set(['text']);

/** What is still to do on a post before it can go out, in the order the steps ask. */
export function leftOn(it: Pick<PlanItem, 'day' | 'hasDesign' | 'meta' | 'status' | 'textX' | 'textLi' | 'networks'>): string[] {
  if (it.status === 'posted') return [];
  const left: string[] = [];
  if (!it.day) left.push('a day');
  if (!it.hasDesign && !WORDS_ONLY.has(it.meta.kind ?? '')) left.push('the design');
  if (!it.meta.textOk) left.push('its text');
  return left;
}

/** “Ready to post”, or “Needs the design and its text”. */
export function leftLine(it: Parameters<typeof leftOn>[0]): string {
  if (it.status === 'posted') return 'Posted';
  const left = leftOn(it);
  if (!left.length) return 'Ready to post';
  return `Needs ${left.length > 1 ? `${left.slice(0, -1).join(', ')} and ${left[left.length - 1]}` : left[0]}`;
}
