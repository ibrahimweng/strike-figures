/* The calendar's parts inside the post editor: the line saying a calendar
   post is open (and Back to calendar), and Schedule, which puts the design
   you're making on the calendar. */
import { useEffect, useState } from 'react';
import { canUse, useSession } from '../auth/session';
import { useThread } from '../social/store';
import { plainOf } from '../social/text';
import type { Network } from './api';
import { longDay, parseTime, shortDay } from './dates';
import { backToCalendar, scheduleCurrent } from './designs';
import { usePlan, usePlanToday } from './store';

export function BackToCalendar() {
  return (
    <button className="btn soft small gl-back" onClick={() => void backToCalendar()} data-testid="back-calendar" title="Back to the calendar, with the design saved">
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
        <path d="M7.5 2.5L4 6l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Calendar
    </button>
  );
}

/** Over the card while a calendar post is open: which post, and that it saves for the team. */
export function PlanBanner() {
  const edit = useThread(s => s.planEdit);
  const item = usePlan(s => (edit ? s.items[edit.itemId] : undefined));
  const saving = usePlan(s => s.saving);
  if (!edit) return null;
  const day = item?.day ?? edit.day;
  return (
    <div className="plan-banner" role="status" data-testid="plan-banner">
      <span className="plan-banner-dot" aria-hidden />
      <span>
        On the calendar: <b>{(item?.title ?? edit.title).trim() || 'Untitled'}</b>
        {day ? ` · ${shortDay(day)}` : ' · an idea'}
        {item?.time ? ` at ${item.time}` : ''}
      </span>
      <span className="plan-banner-note">{saving > 0 ? 'Saving…' : 'Saved for the team'}</span>
      <button className="btn small soft" onClick={() => void backToCalendar()} data-testid="plan-back">
        Back to calendar
      </button>
    </div>
  );
}

/** Schedule: this design on the calendar, on a day (or as an idea). */
export function ScheduleButton({ disabled }: { disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const session = useSession(s => s.session);
  if (!canUse(session)) return null;
  return (
    <>
      <button className="btn soft" disabled={disabled} onClick={() => setOpen(true)} title="Put this design on the team’s calendar, on a day" data-testid="schedule">
        Schedule
      </button>
      {open && <ScheduleDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function ScheduleDialog({ onClose }: { onClose: () => void }) {
  const status = usePlan(s => s.status);
  const today = usePlanToday();
  const post = useThread(s => s.thread.posts.find(p => p.id === s.selectedId) ?? s.thread.posts[0]!);
  const isThread = useThread(s => s.thread.kind === 'thread');
  const [title, setTitle] = useState(() => plainOf(post.headline).slice(0, 120));
  const [day, setDay] = useState<string>('');
  const [time, setTime] = useState('');
  const [nets, setNets] = useState<Network[]>(['x']);
  useEffect(() => {
    if (status !== 'ready') void usePlan.getState().load();
  }, [status]);
  useEffect(() => {
    if (!day) setDay(today);
  }, [day, today]);
  const go = () => {
    scheduleCurrent({ title: title.trim(), day: day || null, time: day ? parseTime(time) : null, networks: nets });
    onClose();
  };
  return (
    <div className="cal-modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="cal-modal" role="dialog" aria-label="Schedule this design" data-testid="schedule-dialog">
        <h3>Put it on the calendar</h3>
        <p className="cal-help">
          A copy of {isThread ? 'this thread' : 'this post'} goes on the team’s calendar, and the editor carries on with that copy, saving for the team. Your own {isThread ? 'thread' : 'post'} stays under Recent.
        </p>
        <label className="cal-field">
          <span>What is it about?</span>
          <input className="text" autoFocus value={title} onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && status === 'ready' && go()} data-testid="schedule-title" />
        </label>
        <div className="cal-field-row">
          <label className="cal-field">
            <span>Day</span>
            <input className="text" type="date" value={day} onChange={e => setDay(e.target.value)} data-testid="schedule-day" />
          </label>
          <label className="cal-field">
            <span>Time (optional)</span>
            <input className="text" type="time" value={time} disabled={!day} onChange={e => setTime(e.target.value)} data-testid="schedule-time" />
          </label>
        </div>
        {day && <p className="cal-help">{longDay(day)}, in the team’s time zone ({usePlan.getState().zone.replace(/_/g, ' ')}).</p>}
        <div className="cal-field">
          <span>Goes out on</span>
          <div className="cal-nettoggles">
            {(['x', 'linkedin'] as Network[]).map(n => {
              const on = nets.includes(n);
              return (
                <button key={n} className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => (on ? nets.length > 1 && setNets(nets.filter(x => x !== n)) : setNets([...nets, n]))} data-testid={`schedule-net-${n}`}>
                  {n === 'x' ? 'X' : 'LinkedIn'}
                </button>
              );
            })}
          </div>
        </div>
        {status !== 'ready' && status !== 'loading' && <p className="cal-help cal-error">The calendar isn’t reachable right now. Try again in a moment.</p>}
        <div className="cal-modal-actions">
          <button className="btn soft" onClick={onClose}>
            Cancel
          </button>
          <button className="btn soft" onClick={() => setDay('')} disabled={!day} title="No day yet: it waits under Ideas">
            As an idea
          </button>
          <button className="btn soft" disabled={status !== 'ready'} onClick={go} data-testid="schedule-go">
            {day ? `Schedule for ${shortDay(day)}` : 'Add to ideas'}
          </button>
        </div>
      </div>
    </div>
  );
}

export const NET_LABEL: Record<Network, string> = { x: 'X', linkedin: 'LinkedIn' };

/** Which networks a post goes out on: at least one. */
export function NetToggles({ value, onChange }: { value: Network[]; onChange: (v: Network[]) => void }) {
  return (
    <div className="cal-nettoggles" role="group" aria-label="Where it goes">
      {(['x', 'linkedin'] as Network[]).map(n => {
        const on = value.includes(n);
        return (
          <button
            key={n}
            className={`chip${on ? ' on' : ''}`}
            aria-pressed={on}
            onClick={() => {
              const next = on ? value.filter(x => x !== n) : [...value, n];
              if (next.length) onChange(next);
            }}
            title={on && value.length === 1 ? 'A post goes out on at least one' : undefined}
            data-testid={`cal-net-${n}`}
          >
            {NET_LABEL[n]}
          </button>
        );
      })}
    </div>
  );
}
