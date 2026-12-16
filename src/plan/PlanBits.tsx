/* The calendar's parts inside the post editor: the bar saying which calendar
   post a design is for (with Use this design), and Add to calendar, which puts
   the design you're making on the calendar. */
import { useState } from 'react';
import { canUse, useSession } from '../auth/session';
import { useThread } from '../social/store';
import type { Network } from './api';
import { shortDay, showTime } from './dates';
import { addToCalendar, backToCalendar, chooseAnother } from './designs';
import { usePlan } from './store';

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

/** Over the card while a calendar post's design is open: which post it is for, and Use this design to carry on with its steps. */
export function PlanBanner() {
  const edit = useThread(s => s.planEdit);
  const item = usePlan(s => (edit ? s.items[edit.itemId] : undefined));
  const saving = usePlan(s => s.saving);
  const [busy, setBusy] = useState(false);
  if (!edit) return null;
  const day = item?.day ?? edit.day;
  return (
    <div className="plan-banner" role="status" data-testid="plan-banner">
      <span className="plan-banner-dot" aria-hidden />
      <span className="plan-banner-text">
        Designing for <b>“{(item?.title ?? edit.title).trim() || 'Untitled'}”</b>
        <span className="plan-banner-when">
          {day ? ` · ${shortDay(day)}` : ' · no day yet'}
          {item?.time ? `, ${showTime(item.time)}` : ''}
        </span>
      </span>
      <span className="plan-banner-note">{saving > 0 ? 'Saving…' : 'Saved for the team'}</span>
      <button className="btn small soft" disabled={busy} onClick={() => void chooseAnother()} title="Back to the gallery to start from another design" data-testid="plan-another">
        Choose another
      </button>
      <button
        className="btn small primary"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void backToCalendar(true);
        }}
        title="This is the design: back to the post’s steps on the calendar"
        data-testid="plan-use"
      >
        Use this design
      </button>
    </div>
  );
}

/** Add to calendar: this design becomes a post on the team’s calendar, opened in its steps there. */
export function AddToCalendarButton({ disabled }: { disabled?: boolean }) {
  const session = useSession(s => s.session);
  const [busy, setBusy] = useState(false);
  if (!canUse(session)) return null;
  return (
    <button
      className="btn soft"
      disabled={disabled || busy}
      onClick={async () => {
        setBusy(true);
        try {
          if (!(await addToCalendar())) usePlan.getState().say('The calendar isn’t reachable right now. Try again in a moment.', 'error');
        } finally {
          setBusy(false);
        }
      }}
      title="Put this design on the team’s calendar: pick its day, where it goes and its text there"
      data-testid="add-to-calendar"
    >
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3">
        <rect x="1.5" y="2.5" width="11" height="10" rx="2" />
        <path d="M1.5 5.5h11M4.5 1v3M9.5 1v3M7 7.5v3M5.5 9h3" strokeLinecap="round" />
      </svg>
      {busy ? 'Adding…' : 'Add to calendar'}
    </button>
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
