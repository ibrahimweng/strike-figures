/* Picking a day and a time, the calendar's way: a small month that drops
   down under the field (with a dot for each post already on a day, so busy
   days show), and two wheels for the hour and the minute, like setting a
   clock, with the team's usual times one tap away. */
import { type KeyboardEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { addDays, addMonths, type Day, longDay, monthGrid, monthName, showTime, weekdayName, weekdayOf } from './dates';

/* ---------- a box that drops down under a field ---------- */

function Drop({ anchor, onClose, className, children, label }: { anchor: HTMLElement | null; onClose: () => void; className: string; children: ReactNode; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      if (!anchor || !box.current) return;
      const r = anchor.getBoundingClientRect();
      const w = box.current.offsetWidth;
      const h = box.current.offsetHeight;
      const below = window.innerHeight - r.bottom;
      const up = below < h + 12 && r.top > below;
      setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), top: up ? Math.max(8, r.top - h - 6) : r.bottom + 6 });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor]);
  useEffect(() => {
    const down = (e: MouseEvent) => {
      const t = e.target as Node;
      if (box.current?.contains(t) || anchor?.contains(t)) return;
      onClose();
    };
    /* Escape closes the box only, not the panel it's in */
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
      anchor?.focus();
    };
    document.addEventListener('mousedown', down);
    window.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('mousedown', down);
      window.removeEventListener('keydown', key, true);
    };
  }, [anchor, onClose]);
  return createPortal(
    <div ref={box} className={`drop ${className}`} role="dialog" aria-label={label} style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden', left: 0, top: 0 }}>
      {children}
    </div>,
    document.body,
  );
}

const IconCal = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
    <rect x="2.2" y="3.2" width="11.6" height="10.6" rx="2" />
    <path d="M2.2 6.6h11.6M5.4 1.8v2.6M10.6 1.8v2.6" strokeLinecap="round" />
  </svg>
);
const IconClock = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
    <circle cx="8" cy="8" r="6" />
    <path d="M8 4.6V8l2.3 1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/* ---------- the day ---------- */

export function DayPick({
  value,
  onChange,
  today,
  weekStart,
  count,
  none,
  testid,
}: {
  value: Day | null;
  onChange: (d: Day | null) => void;
  today: Day;
  weekStart: 0 | 1;
  /** posts already on a day */
  count?: (d: Day) => number;
  /** the words for "no day", when a day can be taken away */
  none?: string;
  testid?: string;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button type="button" ref={btn} className={`text pick-field${value ? '' : ' empty'}${open ? ' open' : ''}`} onClick={() => setOpen(o => !o)} aria-haspopup="dialog" aria-expanded={open} data-testid={testid}>
        <span>{value ? longDay(value) : (none ?? 'Pick a day')}</span>
        <IconCal />
      </button>
      {open && (
        <Drop anchor={btn.current} onClose={() => setOpen(false)} className="pick-day" label="Pick a day">
          <Month
            value={value}
            today={today}
            weekStart={weekStart}
            count={count}
            none={none}
            onPick={d => {
              onChange(d);
              setOpen(false);
              btn.current?.focus();
            }}
          />
        </Drop>
      )}
    </>
  );
}

function Month({ value, today, weekStart, count, none, onPick }: { value: Day | null; today: Day; weekStart: 0 | 1; count?: (d: Day) => number; none?: string; onPick: (d: Day | null) => void }) {
  const [cursor, setCursor] = useState<Day>(value ?? today);
  const [focus, setFocus] = useState<Day>(value ?? today);
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const days = monthGrid(cursor, weekStart);
  const month = cursor.slice(0, 7);
  /* the next first day of a working week */
  const nextMonday = addDays(today, ((8 - weekdayOf(today)) % 7) || 7);
  const quick: [string, Day][] = [
    ['Today', today],
    ['Tomorrow', addDays(today, 1)],
    ['Next Monday', nextMonday],
  ];
  useEffect(() => {
    if (!moved.current) return;
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focus}"]`)?.focus();
  }, [focus, cursor]);
  const move = (d: Day) => {
    moved.current = true;
    setFocus(d);
    if (d.slice(0, 7) !== month) setCursor(d);
  };
  const key = (e: KeyboardEvent) => {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in step) {
      e.preventDefault();
      move(addDays(focus, step[e.key]!));
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      move(addMonths(focus, e.key === 'PageUp' ? -1 : 1));
    }
  };
  return (
    <div className="pick-month">
      <div className="pick-quick">
        {quick.map(([label, d]) => (
          <button key={label} type="button" className={`chip${value === d ? ' on' : ''}`} onClick={() => onPick(d)} data-testid={`pick-quick-${label.toLowerCase().replace(/ /g, '-')}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="pick-head">
        <button type="button" className="btn icon small soft" onClick={() => setCursor(addMonths(cursor, -1))} aria-label="Last month">
          ‹
        </button>
        <b>{monthName(cursor)}</b>
        <button type="button" className="btn icon small soft" onClick={() => setCursor(addMonths(cursor, 1))} aria-label="Next month" data-testid="pick-next-month">
          ›
        </button>
      </div>
      <div className="pick-grid" role="grid" ref={grid} onKeyDown={key}>
        {days.slice(0, 7).map(d => (
          <span key={`h${d}`} className="pick-wd">
            {weekdayName(d).slice(0, 2)}
          </span>
        ))}
        {days.map(d => {
          const n = Math.min(3, count?.(d) ?? 0);
          return (
            <button
              key={d}
              type="button"
              data-day={d}
              tabIndex={d === focus ? 0 : -1}
              className={`pick-d${d.slice(0, 7) !== month ? ' other' : ''}${d === today ? ' today' : ''}${d === value ? ' on' : ''}${d < today ? ' past' : ''}`}
              onClick={() => onPick(d)}
              aria-label={`${longDay(d)}${n ? `, ${count?.(d)} ${count?.(d) === 1 ? 'post' : 'posts'} already` : ''}`}
              aria-pressed={d === value}
              data-testid={`pick-${d}`}
            >
              {Number(d.slice(8))}
              <span className="pick-dots" aria-hidden="true">
                {Array.from({ length: n }, (_, i) => (
                  <i key={i} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      {none && (
        <button type="button" className="btn small soft pick-none" onClick={() => onPick(null)} data-testid="pick-none">
          {none}
        </button>
      )}
    </div>
  );
}

/* ---------- the time ---------- */

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));
const ROW = 34;

export function TimePick({
  value,
  onChange,
  usual = [],
  disabled,
  placeholder = 'Any time',
  testid,
}: {
  value: string | null;
  onChange: (t: string | null) => void;
  /** the team's usual times, as chips */
  usual?: { label: string; time: string }[];
  disabled?: boolean;
  placeholder?: string;
  testid?: string;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const shown = value ?? usual[0]?.time ?? '09:00';
  const [h, m] = shown.split(':').map(Number) as [number, number];
  const set = (hh: number, mm: number) => onChange(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
  return (
    <>
      <button type="button" ref={btn} disabled={disabled} className={`text pick-field${value ? '' : ' empty'}${open ? ' open' : ''}`} onClick={() => setOpen(o => !o)} aria-haspopup="dialog" aria-expanded={open} data-testid={testid}>
        <span>{value ? showTime(value) : placeholder}</span>
        <IconClock />
      </button>
      {open && (
        <Drop anchor={btn.current} onClose={() => setOpen(false)} className="pick-time" label="Pick a time">
          {usual.length > 0 && (
            <div className="pick-quick">
              {usual.map(u => (
                <button key={u.label} type="button" className={`chip${value === u.time ? ' on' : ''}`} onClick={() => onChange(u.time)} data-testid="pick-usual">
                  {u.label} {showTime(u.time)}
                </button>
              ))}
            </div>
          )}
          <div className="pick-wheels">
            <Wheel items={HOURS} index={h} label="Hour" onPick={i => set(i, m)} testid="wheel-hour" />
            <span className="pick-colon">:</span>
            <Wheel items={MINUTES} index={Math.min(11, Math.round(m / 5))} label="Minutes" onPick={i => set(h, i * 5)} testid="wheel-minute" />
          </div>
          <div className="pick-foot">
            <button type="button" className="btn small soft" onClick={() => (onChange(null), setOpen(false))} data-testid="pick-no-time">
              No time
            </button>
            <button
              type="button"
              className="btn small soft"
              onClick={() => {
                if (!value) onChange(shown);
                setOpen(false);
                btn.current?.focus();
              }}
              data-testid="pick-time-done"
            >
              Done
            </button>
          </div>
        </Drop>
      )}
    </>
  );
}

/** A column you scroll to a value, like a clock's wheel: the one in the band is picked. */
function Wheel({ items, index, label, onPick, testid }: { items: string[]; index: number; label: string; onPick: (i: number) => void; testid: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || Math.round(el.scrollTop / ROW) === index) return;
    if (mounted.current) el.scrollTo({ top: index * ROW, behavior: 'smooth' });
    else el.scrollTop = index * ROW;
  }, [index]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  const clamp = (i: number) => Math.max(0, Math.min(items.length - 1, i));
  return (
    <div
      ref={ref}
      className="wheel"
      role="listbox"
      aria-label={label}
      tabIndex={0}
      onScroll={() => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          const i = clamp(Math.round((ref.current?.scrollTop ?? 0) / ROW));
          if (i !== index) onPick(i);
        }, 120);
      }}
      onKeyDown={e => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        onPick(clamp(index + (e.key === 'ArrowUp' ? -1 : 1)));
      }}
      data-testid={testid}
    >
      <div className="wheel-pad" />
      {items.map((t, i) => (
        <div key={t} role="option" aria-selected={i === index} className={`wheel-item${i === index ? ' on' : ''}`} onClick={() => onPick(i)}>
          {t}
        </div>
      ))}
      <div className="wheel-pad" />
    </div>
  );
}
