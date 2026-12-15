/* Days on the content calendar. A day is "YYYY-MM-DD" and a time "HH:MM",
   both in the team's time zone (a calendar setting), so everyone reads
   "Tuesday at 9:30" the same way. Arithmetic is done on UTC dates, which
   have no daylight saving to trip over. Nothing here needs a browser. */

export type Day = string;

const pad = (n: number) => String(n).padStart(2, '0');
const toDate = (d: Day) => new Date(`${d}T00:00:00Z`);
const fromDate = (d: Date): Day => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export const isDay = (s: unknown): s is Day => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromDate(toDate(s)) === s;

/** Today, in a time zone. */
export function todayIn(zone: string, now = new Date()): Day {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** The time now, as HH:MM, in a time zone. */
export function timeIn(zone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '00';
  return `${get('hour')}:${get('minute')}`;
}

export const addDays = (d: Day, n: number): Day => {
  const x = toDate(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fromDate(x);
};

export const addMonths = (d: Day, n: number): Day => {
  const x = toDate(d);
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + n);
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(day, last));
  return fromDate(x);
};

/** 0 = Sunday … 6 = Saturday */
export const weekdayOf = (d: Day) => toDate(d).getUTCDay();

/** The first day of the week where the person is: Monday in most places, Sunday in some. */
export function weekStartHere(): 0 | 1 {
  try {
    const loc = new Intl.Locale(navigator.language) as Intl.Locale & { weekInfo?: { firstDay: number }; getWeekInfo?: () => { firstDay: number } };
    const first = loc.getWeekInfo?.().firstDay ?? loc.weekInfo?.firstDay;
    return first === 7 ? 0 : 1;
  } catch {
    return 1;
  }
}

export const startOfWeek = (d: Day, weekStart: 0 | 1): Day => addDays(d, -((weekdayOf(d) - weekStart + 7) % 7));

/** The seven days of the week a day is in. */
export const weekOf = (d: Day, weekStart: 0 | 1): Day[] => Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(d, weekStart), i));

/** The days a month view shows: whole weeks from the one the 1st is in to the one the last day is in. */
export function monthGrid(d: Day, weekStart: 0 | 1): Day[] {
  const first = `${d.slice(0, 7)}-01`;
  const last = addDays(addMonths(first, 1), -1);
  const start = startOfWeek(first, weekStart);
  const end = addDays(startOfWeek(last, weekStart), 6);
  const out: Day[] = [];
  for (let x = start; x <= end; x = addDays(x, 1)) out.push(x);
  return out;
}

const fmt = (d: Day, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(toDate(d));
/** "Tue 17 Dec" */
export const shortDay = (d: Day) => fmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
/** "Tuesday 17 December 2026" */
export const longDay = (d: Day) => fmt(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/** "December 2026" */
export const monthName = (d: Day) => fmt(d, { month: 'long', year: 'numeric' });
/** "Mon", "Tue"… */
export const weekdayName = (d: Day) => fmt(d, { weekday: 'short' });
/** "9:30", "14:00": the team's clock reads 24 hours */
export const showTime = (t: string | null) => (t ? t.replace(/^0(\d)/, '$1') : '');

/** "Today", "Tomorrow", "Yesterday", or "Tue 17 Dec" (with the year when it isn't this one). */
export function whenLabel(d: Day, today: Day): string {
  if (d === today) return 'Today';
  if (d === addDays(today, 1)) return 'Tomorrow';
  if (d === addDays(today, -1)) return 'Yesterday';
  return d.slice(0, 4) === today.slice(0, 4) ? shortDay(d) : `${shortDay(d)} ${d.slice(0, 4)}`;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const monthOf = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;

/** A day typed or pasted the way people write them: 2026-12-17, 17/12/2026, 17/12, 17 Dec, Dec 17, 17 December 2026, today, tomorrow, Friday. Day first when it's ambiguous. */
export function parseDay(raw: string, today: Day): Day | null {
  const s = raw.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/,/g, ' ').replace(/\s+/g, ' ');
  if (!s) return null;
  if (s === 'today') return today;
  if (s === 'tomorrow') return addDays(today, 1);
  const wd = WEEKDAYS.indexOf(s.replace(/^(next|this) /, '').slice(0, 3));
  if (wd >= 0 && /^(next |this )?[a-z]+$/.test(s)) {
    const ahead = (wd - weekdayOf(today) + 7) % 7 || 7;
    return addDays(today, ahead);
  }
  const year = Number(today.slice(0, 4));
  /* a day without a year is the next one to come (within the last fortnight still counts as this year's) */
  const withYear = (y: number | null, m: number, d: number): Day | null => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const make = (yy: number) => `${yy}-${pad(m)}-${pad(d)}`;
    if (y !== null) {
      const full = y < 100 ? 2000 + y : y;
      return isDay(make(full)) ? make(full) : null;
    }
    const guess = make(year);
    if (!isDay(guess)) return isDay(make(year + 1)) ? make(year + 1) : null;
    return guess < addDays(today, -14) ? make(year + 1) : guess;
  };
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) return withYear(+m[1]!, +m[2]!, +m[3]!);
  if ((m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/.exec(s))) {
    let d = +m[1]!;
    let mo = +m[2]!;
    /* 12/17 can only be month first */
    if (mo > 12 && d <= 12) [d, mo] = [mo, d];
    return withYear(m[3] ? +m[3] : null, mo, d);
  }
  if ((m = /^(?:[a-z]+ )?(\d{1,2}) ([a-z]+)(?: (\d{2,4}))?$/.exec(s)) && monthOf(m[2]!) > 0) return withYear(m[3] ? +m[3] : null, monthOf(m[2]!), +m[1]!);
  if ((m = /^(?:[a-z]+ )?([a-z]+) (\d{1,2})(?: (\d{2,4}))?$/.exec(s)) && monthOf(m[1]!) > 0) return withYear(m[3] ? +m[3] : null, monthOf(m[1]!), +m[2]!);
  return null;
}

/** A time the way people write it: 9, 9am, 9:30, 09:30, 14:00, 2pm, 2.30 pm, noon. */
export function parseTime(raw: string): string | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (!s) return null;
  if (s === 'noon' || s === 'midday') return '12:00';
  const m = /^(\d{1,2})(?:[:.h](\d{2}))?(am|pm|a|p)?$/.exec(s);
  if (!m) return null;
  let h = +m[1]!;
  const min = m[2] ? +m[2] : 0;
  const ap = m[3];
  if (!m[2] && !ap && s.length > 2) return null;
  if (ap) {
    if (h < 1 || h > 12) return null;
    if (ap.startsWith('p') && h !== 12) h += 12;
    if (ap.startsWith('a') && h === 12) h = 0;
  }
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}`;
}
