/* The Pro designs you have, the one open, what is chosen on it, and undo.
   Designs save in this browser (their pictures live with the posts' pictures,
   in IndexedDB); undo lasts for the visit. */
import { create } from 'zustand';
import type { Layer, ProDoc } from './model';

const KEY = 'strike-figures:pro';
const MAX_DOCS = 40;
const MAX_UNDO = 120;
/* typing in one field counts as one change until it pauses this long */
const COALESCE_MS = 900;

interface Saved {
  docs: ProDoc[];
  current: string | null;
}

export const isDoc = (d: unknown): d is ProDoc => {
  const x = d as ProDoc;
  return !!x && typeof x.id === 'string' && Array.isArray(x.layers) && typeof x.w === 'number' && typeof x.h === 'number';
};

function load(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { docs: [], current: null };
    const s = JSON.parse(raw) as Partial<Saved>;
    const docs = Array.isArray(s.docs) ? s.docs.filter(isDoc) : [];
    return { docs, current: docs.some(d => d.id === s.current) ? (s.current ?? null) : (docs[0]?.id ?? null) };
  } catch {
    return { docs: [], current: null };
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;
function write(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* full or blocked: the design lasts for this visit */
  }
}
/* while a calendar post is being designed, Pro holds that post's designs; they're saved with the post (src/plan/designs.ts), never in your own list */
let forPlan = false;
function save(s: Saved) {
  if (forPlan) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => write(s), 300);
}

export interface ChangeOpts {
  /** false: don't add an undo step (the middle of a drag; checkpoint() was called when it began) */
  history?: boolean;
  /** changes with the same key close together are one undo step (typing) */
  key?: string;
}

interface ProState extends Saved {
  selected: string[];
  past: ProDoc[];
  future: ProDoc[];
  lastKey: string | null;
  lastAt: number;
  /** add a design and open it */
  add: (doc: ProDoc) => void;
  open: (id: string) => void;
  remove: (id: string) => void;
  select: (ids: string[]) => void;
  /** change the open design */
  change: (fn: (d: ProDoc) => ProDoc, opts?: ChangeOpts) => void;
  /** remember the design as it is now, before a drag */
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;
  /** your own designs, kept aside while a calendar post's are open */
  kept: Saved | null;
  /** open a calendar post's Pro designs in place of your own */
  holdPlan: (docs: ProDoc[]) => void;
  /** your own designs back */
  releasePlan: () => void;
}

const first = load();

export const usePro = create<ProState>((set, get) => ({
  ...first,
  selected: [],
  past: [],
  future: [],
  lastKey: null,
  lastAt: 0,
  kept: null,
  holdPlan: docs =>
    set(s => {
      /* your own last change, still waiting to be kept, is kept now */
      if (timer && !s.kept) write({ docs: s.docs, current: s.current });
      if (timer) clearTimeout(timer);
      timer = null;
      forPlan = true;
      return { kept: s.kept ?? { docs: s.docs, current: s.current }, docs, current: docs[0]?.id ?? null, selected: [], past: [], future: [], lastKey: null };
    }),
  releasePlan: () =>
    set(s => {
      if (!s.kept) return {};
      forPlan = false;
      return { ...s.kept, kept: null, selected: [], past: [], future: [], lastKey: null };
    }),
  add: doc =>
    set(s => {
      const docs = [doc, ...s.docs.filter(d => d.id !== doc.id)].slice(0, MAX_DOCS);
      save({ docs, current: doc.id });
      return { docs, current: doc.id, selected: [], past: [], future: [], lastKey: null };
    }),
  open: id =>
    set(s => {
      if (s.current === id || !s.docs.some(d => d.id === id)) return {};
      save({ docs: s.docs, current: id });
      return { current: id, selected: [], past: [], future: [], lastKey: null };
    }),
  remove: id =>
    set(s => {
      const docs = s.docs.filter(d => d.id !== id);
      const current = s.current === id ? (docs[0]?.id ?? null) : s.current;
      save({ docs, current });
      return { docs, current, selected: s.current === id ? [] : s.selected, past: s.current === id ? [] : s.past, future: s.current === id ? [] : s.future };
    }),
  select: ids => set({ selected: ids }),
  change: (fn, opts = {}) =>
    set(s => {
      const cur = s.docs.find(d => d.id === s.current);
      if (!cur) return {};
      const next = { ...fn(cur), updated: Date.now() };
      const docs = s.docs.map(d => (d.id === cur.id ? next : d));
      save({ docs, current: s.current });
      const now = Date.now();
      const same = !!opts.key && opts.key === s.lastKey && now - s.lastAt < COALESCE_MS;
      const record = opts.history !== false && !same;
      /* drop any chosen layer that is gone */
      const ids = new Set(next.layers.map(l => l.id));
      const selected = s.selected.filter(id => ids.has(id));
      return {
        docs,
        selected: selected.length === s.selected.length ? s.selected : selected,
        past: record ? [...s.past, cur].slice(-MAX_UNDO) : s.past,
        future: opts.history === false && !record ? s.future : [],
        lastKey: opts.key ?? null,
        lastAt: now,
      };
    }),
  checkpoint: () =>
    set(s => {
      const cur = s.docs.find(d => d.id === s.current);
      return cur ? { past: [...s.past, cur].slice(-MAX_UNDO), future: [], lastKey: null } : {};
    }),
  undo: () => {
    const s = get();
    const prev = s.past[s.past.length - 1];
    const cur = s.docs.find(d => d.id === s.current);
    if (!prev || !cur) return;
    const docs = s.docs.map(d => (d.id === cur.id ? prev : d));
    save({ docs, current: s.current });
    const ids = new Set(prev.layers.map(l => l.id));
    set({ docs, past: s.past.slice(0, -1), future: [cur, ...s.future].slice(0, MAX_UNDO), selected: s.selected.filter(id => ids.has(id)), lastKey: null });
  },
  redo: () => {
    const s = get();
    const next = s.future[0];
    const cur = s.docs.find(d => d.id === s.current);
    if (!next || !cur) return;
    const docs = s.docs.map(d => (d.id === cur.id ? next : d));
    save({ docs, current: s.current });
    const ids = new Set(next.layers.map(l => l.id));
    set({ docs, past: [...s.past, cur].slice(-MAX_UNDO), future: s.future.slice(1), selected: s.selected.filter(id => ids.has(id)), lastKey: null });
  },
}));

/** The open design. */
export const useDoc = () => usePro(s => s.docs.find(d => d.id === s.current) ?? null);

/** Your own designs, even while a calendar post's are open. */
export const ownProDocs = () => usePro.getState().kept?.docs ?? usePro.getState().docs;

/** The Pro design made from a post, if there is one. */
export const docOfPost = (postId: string): ProDoc | null => usePro.getState().docs.find(d => d.from?.postId === postId) ?? null;

/** Change some layers of the open design by id. */
export function updateLayers(ids: string[], fn: (l: Layer) => Layer, opts?: ChangeOpts) {
  const pick = new Set(ids);
  usePro.getState().change(d => ({ ...d, layers: d.layers.map(l => (pick.has(l.id) ? fn(l) : l)) }), opts);
}

/** Change one layer's fields. */
export function patchLayer<T extends Layer>(id: string, patch: Partial<T>, opts?: ChangeOpts) {
  updateLayers([id], l => ({ ...l, ...patch }) as Layer, opts);
}
