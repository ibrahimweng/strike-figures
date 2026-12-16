/* The calendar's part inside the post editor: Add to calendar, which puts the
   design you're making on the calendar. The bar saying which calendar post a
   design is for, with its ways back, is FlowBar.tsx. */
import { useState } from 'react';
import { canUse, useSession } from '../auth/session';
import type { Network } from './api';
import { addToCalendar } from './designs';
import { usePlan } from './store';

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
