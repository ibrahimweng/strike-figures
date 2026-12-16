/* The content calendar in this tab: the team's entries as the server last
   told us, with this person's changes shown at once and sent behind the
   scenes (in order, per entry). Two people changing the same entry: the
   later change is put on top of the earlier one and sent again. Every 15
   seconds, while the tab is in view, what others changed comes in. */
import { create } from 'zustand';
import { useSession } from '../auth/session';
import { type Network, type Person, type PlanChanges, type PlanItem, PlanError, newPlanId, planApi, type TeamSetup } from './api';
import { type Day, todayIn, weekStartHere } from './dates';

export type View = 'month' | 'week' | 'list';
export type LoadState = 'loading' | 'ready' | 'no-database' | 'signed-out' | 'offline' | 'no-server' | 'error';

export interface Note {
  text: string;
  tone: 'info' | 'error';
  /** a button on the note, e.g. Undo */
  action?: { label: string; run: () => void };
}

interface PlanState {
  status: LoadState;
  items: Record<string, PlanItem>;
  /** the team's time zone: days and times are read in it */
  zone: string;
  /** what the team set once (null until someone has) */
  setup: TeamSetup | null;
  /** the setup window: the first time anyone opens the calendar, or from Settings */
  setupOpen: null | 'first' | 'settings';
  people: Person[];
  view: View;
  /** the day the view is around */
  cursor: Day;
  weekStart: 0 | 1;
  show: Record<Network, boolean>;
  /** the entry open in the side panel */
  openId: string | null;
  note: Note | null;
  /** requests still on their way */
  saving: number;
  load: () => Promise<void>;
  refresh: () => Promise<void>;
  /** new entries; returns their ids */
  add: (list: PlanChanges[]) => string[];
  /** a change to an entry, shown now and sent after `wait` ms (typing waits; a drag doesn't) */
  change: (id: string, changes: PlanChanges, wait?: number) => void;
  /** sends anything still waiting, and resolves once it's all saved */
  settle: (id?: string) => Promise<void>;
  remove: (id: string) => void;
  setZone: (zone: string) => void;
  saveSetup: (setup: TeamSetup, zone: string) => Promise<boolean>;
  openSetup: (how: null | 'first' | 'settings') => void;
  setView: (view: View) => void;
  setCursor: (day: Day) => void;
  toggleShow: (n: Network) => void;
  open: (id: string | null) => void;
  say: (text: string, tone?: Note['tone'], action?: Note['action']) => void;
}

const browserZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

const VIEW_KEY = 'strike-figures:calendar';
function loadView(): { view: View; show: Record<Network, boolean> } {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}') as { view?: View; show?: Record<Network, boolean> };
    return { view: v.view && ['month', 'week', 'list'].includes(v.view) ? v.view : 'month', show: { x: v.show?.x !== false, linkedin: v.show?.linkedin !== false } };
  } catch {
    return { view: 'month', show: { x: true, linkedin: true } };
  }
}

/** Who I am, as the calendar writes it. */
const me = () => {
  const s = useSession.getState().session;
  return s.status === 'in' ? s.user.email : 'local';
};

/* changes not sent yet, and the requests in flight, per entry */
const pending = new Map<string, PlanChanges>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const chains = new Map<string, Promise<void>>();
const inFlight = new Map<string, number>();
/* deleted here: the poll may still bring them back until the server has heard */
const gone = new Set<string>();

/** What a change looks like on the entry, without the design itself (the list never holds designs). */
function applied(item: PlanItem, c: PlanChanges): PlanItem {
  const { design, ...rest } = c;
  return { ...item, ...rest, ...(design !== undefined ? { hasDesign: design !== null } : {}) };
}

export const usePlan = create<PlanState>((set, get) => {
  /** an entry from the server, with this person's unsent changes still on top */
  const take = (it: PlanItem) => {
    const p = pending.get(it.id);
    return p ? applied(it, p) : it;
  };
  const put = (it: PlanItem) => set(st => ({ items: { ...st.items, [it.id]: take(it) } }));
  const drop = (id: string) =>
    set(st => {
      if (!(id in st.items)) return {};
      const items = { ...st.items };
      delete items[id];
      return { items, openId: st.openId === id ? null : st.openId };
    });

  /** runs after whatever this entry is already waiting on */
  const chain = (id: string, run: () => Promise<void>) => {
    inFlight.set(id, (inFlight.get(id) ?? 0) + 1);
    set(st => ({ saving: st.saving + 1 }));
    const next = (chains.get(id) ?? Promise.resolve()).then(run).finally(() => {
      inFlight.set(id, (inFlight.get(id) ?? 1) - 1);
      if (!inFlight.get(id)) inFlight.delete(id);
      set(st => ({ saving: st.saving - 1 }));
    });
    chains.set(id, next.catch(() => undefined));
    return next;
  };

  const failed = (e: unknown) => {
    const code = e instanceof PlanError ? e.code : 'failed';
    if (code === 'signed-out') set({ status: 'signed-out' });
    get().say(code === 'offline' ? "Couldn't save: you seem to be offline. It will try again." : code === 'signed-out' ? 'Your sign-in ended. Sign in again to save.' : "Couldn't save that change. It will try again.", 'error');
  };

  const flush = (id: string) => {
    const t = timers.get(id);
    if (t) clearTimeout(t);
    timers.delete(id);
    const c = pending.get(id);
    if (!c) return chains.get(id) ?? Promise.resolve();
    pending.delete(id);
    return chain(id, async () => {
      const item = get().items[id];
      if (!item || gone.has(id)) return;
      try {
        put(await planApi.update(id, item.version, c));
      } catch (e) {
        if (e instanceof PlanError && e.code === 'changed' && e.item) {
          /* someone changed it meanwhile: this change goes on top of theirs */
          try {
            put(await planApi.update(id, e.item.version, c));
          } catch (e2) {
            if (e2 instanceof PlanError && e2.item) {
              put(e2.item);
              get().say('Someone else is changing this right now. You see their version.', 'info');
            } else failed(e2);
          }
        } else if (e instanceof PlanError && e.code === 'not-found') {
          drop(id);
          get().say('Someone else deleted that post.', 'info');
        } else {
          /* keep it for the next try, under anything typed since */
          pending.set(id, { ...c, ...pending.get(id) });
          timers.set(id, setTimeout(() => void flush(id), 5000));
          failed(e);
        }
      }
    });
  };

  return {
    status: 'loading',
    items: {},
    zone: browserZone(),
    setup: null,
    setupOpen: null,
    people: [],
    ...loadView(),
    cursor: todayIn(browserZone()),
    weekStart: typeof navigator === 'undefined' ? 1 : weekStartHere(),
    openId: null,
    note: null,
    saving: 0,

    load: async () => {
      try {
        const r = await planApi.list();
        const items: Record<string, PlanItem> = {};
        for (const it of r.items) if (!it.deleted) items[it.id] = take(it);
        lastNow = r.now;
        const zone = r.zone ?? browserZone();
        const setup = r.setup ?? null;
        set(st => ({
          status: 'ready',
          items,
          people: r.people,
          zone,
          setup,
          ...(setup ? { weekStart: setup.weekStart } : {}),
          /* nobody has set the team up yet: ask, once a visit */
          setupOpen: st.setupOpen ?? (!setup && !setupPut() ? 'first' : null),
          cursor: st.status === 'loading' ? todayIn(zone) : st.cursor,
        }));
        /* the first person to open the calendar sets the team's time zone */
        if (!r.zone) void planApi.setZone(zone).catch(() => undefined);
      } catch (e) {
        const code = e instanceof PlanError ? e.code : 'failed';
        set({ status: code === 'no-database' ? 'no-database' : code === 'signed-out' || code === 'not-member' ? 'signed-out' : code === 'offline' ? 'offline' : code === 'no-server' ? 'no-server' : 'error' });
      }
    },

    refresh: async () => {
      if (get().status !== 'ready' || !lastNow) return;
      try {
        const r = await planApi.list(lastNow);
        lastNow = r.now;
        for (const it of r.items) {
          if (gone.has(it.id)) {
            if (it.deleted) gone.delete(it.id);
            continue;
          }
          if (it.deleted) {
            if (get().openId === it.id) get().say('Someone else deleted the post you had open.', 'info');
            drop(it.id);
          } else if (!inFlight.has(it.id)) {
            const mine = get().items[it.id];
            if (!mine || mine.version < it.version) put(it);
          }
        }
        set({ people: r.people, ...(r.zone ? { zone: r.zone } : {}), ...(r.setup ? { setup: r.setup, weekStart: r.setup.weekStart } : {}) });
      } catch {
        /* the next poll tries again */
      }
    },

    add: list => {
      if (!list.length) return [];
      const who = me();
      const now = new Date().toISOString();
      const made = list.map((c, i) => {
        const id = newPlanId() + (list.length > 1 ? String(i) : '');
        const item = applied(
          { id, title: '', notes: '', day: null, time: null, networks: ['x'], status: 'idea', textX: '', textLi: '', meta: {}, thumb: null, link: null, rank: Date.now() + i, hasDesign: false, createdBy: who, updatedBy: who, updatedAt: now, version: 0, deleted: false },
          c,
        );
        return { id, item, c };
      });
      set(st => ({ items: { ...st.items, ...Object.fromEntries(made.map(m => [m.id, m.item])) } }));
      /* one request for all of them; each entry's later changes wait for it */
      let sent: Promise<PlanItem[]> | null = null;
      for (const m of made)
        void chain(m.id, async () => {
          sent ??= planApi.create(made.map(x => ({ ...x.c, id: x.id, rank: x.item.rank, networks: x.item.networks, status: x.item.status })));
          try {
            const out = await sent;
            const it = out.find(x => x.id === m.id);
            if (it && !gone.has(m.id)) put(it);
          } catch (e) {
            drop(m.id);
            failed(e);
          }
        });
      return made.map(m => m.id);
    },

    change: (id, c, wait = 0) => {
      const item = get().items[id];
      if (!item) return;
      set(st => ({ items: { ...st.items, [id]: applied(item, c) } }));
      pending.set(id, { ...pending.get(id), ...c });
      const t = timers.get(id);
      if (t) clearTimeout(t);
      if (wait > 0) timers.set(id, setTimeout(() => void flush(id), wait));
      else void flush(id);
    },

    settle: async id => {
      const ids = id ? [id] : [...new Set([...pending.keys(), ...chains.keys()])];
      await Promise.all(ids.map(i => flush(i)));
      await Promise.all(ids.map(i => chains.get(i) ?? Promise.resolve()));
    },

    remove: id => {
      const item = get().items[id];
      if (!item) return;
      const t = timers.get(id);
      if (t) clearTimeout(t);
      timers.delete(id);
      pending.delete(id);
      gone.add(id);
      drop(id);
      void chain(id, async () => {
        try {
          await planApi.remove(id);
        } catch (e) {
          gone.delete(id);
          put(item);
          failed(e);
        }
      });
    },

    setZone: zone => {
      set({ zone });
      void planApi.setZone(zone).catch(failed);
    },
    saveSetup: async (setup, zone) => {
      const before = { setup: get().setup, zone: get().zone, weekStart: get().weekStart };
      set({ setup, zone, weekStart: setup.weekStart });
      try {
        const saved = await planApi.setSetup(setup);
        if (zone !== before.zone) await planApi.setZone(zone);
        set({ setup: saved });
        return true;
      } catch (e) {
        set(before);
        failed(e);
        return false;
      }
    },
    openSetup: how => {
      if (how === null && get().setupOpen === 'first') setupPut(true);
      set({ setupOpen: how });
    },
    setView: view => set({ view }),
    setCursor: cursor => set({ cursor }),
    toggleShow: n => set(st => ({ show: { ...st.show, [n]: !st.show[n] } })),
    open: openId => {
      /* leaving a post nobody filled in takes it away again */
      const prev = get().openId;
      const left = prev && prev !== openId ? get().items[prev] : undefined;
      set({ openId });
      if (left && isBlank(left)) get().remove(left.id);
    },
    say: (text, tone = 'info', action) => {
      set({ note: { text, tone, action } });
      if (noteTimer) clearTimeout(noteTimer);
      noteTimer = setTimeout(() => set(st => (st.note?.text === text ? { note: null } : {})), tone === 'error' ? 8000 : 5000);
    },
  };
});

/** A post with nothing in it yet. */
export const isBlank = (it: PlanItem) => !it.title.trim() && !it.hasDesign && !it.textX.trim() && !it.textLi.trim() && !it.notes.trim();

/** "Later" on the first-time setup: not asked again in this tab. */
function setupPut(later?: boolean): boolean {
  try {
    if (later) sessionStorage.setItem('strike-figures:setup-later', '1');
    return sessionStorage.getItem('strike-figures:setup-later') === '1';
  } catch {
    return !!later;
  }
}

let lastNow: string | null = null;
let noteTimer: ReturnType<typeof setTimeout> | null = null;

/** Today, in the team's time zone. */
export const usePlanToday = () => {
  const zone = usePlan(s => s.zone);
  return todayIn(zone);
};

usePlan.subscribe((st, prev) => {
  if (st.view === prev.view && st.show === prev.show) return;
  try {
    localStorage.setItem(VIEW_KEY, JSON.stringify({ view: st.view, show: st.show }));
  } catch {
    /* a convenience only */
  }
});

/* while the calendar is open: what others changed, every 15 s and on coming back to the tab */
let poll: ReturnType<typeof setInterval> | null = null;
export function watchPlan(on: boolean) {
  if (poll) clearInterval(poll);
  poll = null;
  if (!on || typeof window === 'undefined') return;
  poll = setInterval(() => {
    if (document.visibilityState === 'visible') void usePlan.getState().refresh();
  }, 15_000);
}
if (typeof window !== 'undefined') {
  window.addEventListener('focus', () => void usePlan.getState().refresh());
  /* leaving the page with changes unsent: say so */
  window.addEventListener('beforeunload', e => {
    if (pending.size || usePlan.getState().saving > 0) {
      void usePlan.getState().settle();
      e.preventDefault();
    }
  });
}

/** Entries on a day, in the order they go out (those with no time last). */
export function onDay(items: PlanItem[], day: Day): PlanItem[] {
  return items.filter(i => i.day === day).sort(byTime);
}
export const byTime = (a: PlanItem, b: PlanItem) => (a.time ?? '99') < (b.time ?? '99') ? -1 : (a.time ?? '99') > (b.time ?? '99') ? 1 : a.rank - b.rank;

/** Where an entry is: an idea, planned with no design yet, designed, ready, posted, or a day gone by without being posted. */
export type Stage = 'idea' | 'planned' | 'designed' | 'ready' | 'posted' | 'missed';
export function stageOf(it: PlanItem, today: Day): Stage {
  if (it.status === 'posted') return 'posted';
  if (it.day && it.day < today) return 'missed';
  if (it.status === 'ready') return 'ready';
  if (!it.day) return 'idea';
  /* a words-only post has no card: once its words are written it's as far as a designed one */
  return it.hasDesign || (it.meta.kind === 'text' && !!(it.textX.trim() || it.textLi.trim())) ? 'designed' : 'planned';
}

export const STAGE_LABEL: Record<Stage, string> = {
  idea: 'Idea',
  planned: 'Planned, no design yet',
  designed: 'Designed',
  ready: 'Ready to post',
  posted: 'Posted',
  missed: 'Day passed, not posted',
};
