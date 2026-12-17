/* Which post shows as it looks live, and how it opened: 'cheer' when it was just finished
   in its steps, 'view' when someone clicked it on the calendar, the bell or a reminder.
   Kept apart from LivePreview.tsx so the reminders can open a post without loading the drawing code. */

import { create } from 'zustand';
import { usePlan } from './store';
import { isFinished } from './words';

export type LiveMode = 'cheer' | 'view';

/** Posts seen unfinished in this tab: the one that gets finished is celebrated (once). */
export const unfinished = new Set<string>();

interface LiveState {
  id: string | null;
  mode: LiveMode;
  /** counts every opening, so a window that is still landing never closes the one opened after it (even for the same post) */
  n: number;
  show(id: string, mode?: LiveMode): void;
  close(): void;
}

export const useLive = create<LiveState>(set => ({
  id: null,
  mode: 'view',
  n: 0,
  show: (id, mode = 'view') => set(st => ({ id, mode, n: st.n + 1 })),
  close: () => set({ id: null }),
}));

/** Opens a post: a finished one as it looks live, any other on its steps on the right.
    `bring` first moves the calendar to its day (from the bell or a reminder, where it may be out of view). */
export function showPost(id: string, bring = false) {
  const plan = usePlan.getState();
  const it = plan.items[id];
  if (!it) return;
  if (bring && it.day) plan.setCursor(it.day);
  if (isFinished(it)) {
    /* finished elsewhere (dragged onto a day, or by a teammate): seen as it is now, not celebrated later */
    unfinished.delete(id);
    useLive.getState().show(id, 'view');
  } else plan.open(id);
}
