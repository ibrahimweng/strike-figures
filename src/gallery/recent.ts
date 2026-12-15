/* What you've worked on, newest first, for the gallery's Recent shelf: every
   post, the thread, your figures and the pattern you're making. It watches
   the tools' stores and notes what changed; it saves in this browser. */
import { create } from 'zustand';
import { useStore } from '../model/store';
import type { Scene } from '../model/types';
import { usePattern } from '../pattern/store';
import { usePro } from '../pro/store';
import { useThread } from '../social/store';
import type { Post } from '../social/types';

export type RecentKind = 'post' | 'thread' | 'figure' | 'pattern' | 'pro';
export interface RecentItem {
  kind: RecentKind;
  id: string;
  at: number;
}

const KEY = 'strike-figures:recent';
const MAX = 60;

function load(): RecentItem[] | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const list = JSON.parse(raw) as RecentItem[];
    return Array.isArray(list) ? list.filter(x => x && typeof x.id === 'string' && typeof x.at === 'number') : null;
  } catch {
    return null;
  }
}

function save(list: RecentItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* Recent is a convenience: without storage it lasts for this visit */
  }
}

/** What there is before anything was noted: the posts and thread you have, and the figures you made. */
function seed(): RecentItem[] {
  const st = useThread.getState();
  const out: RecentItem[] = [];
  const posts = st.lists.posts.posts;
  posts.forEach((p, i) => out.push({ kind: 'post', id: p.id, at: posts.length - i }));
  if (st.lists.thread.posts.length > 1) out.push({ kind: 'thread', id: 'thread', at: 0 });
  for (const s of useStore.getState().scenes) if (s.preset === null) out.push({ kind: 'figure', id: s.id, at: 0 });
  return out;
}

interface RecentState {
  items: RecentItem[];
  touch: (kind: RecentKind, id: string) => void;
}

export const useRecent = create<RecentState>(set => ({
  items: load() ?? seed(),
  touch: (kind, id) =>
    set(st => {
      const items = [{ kind, id, at: Date.now() }, ...st.items.filter(x => !(x.kind === kind && x.id === id))].slice(0, MAX);
      save(items);
      return { items };
    }),
}));

const touch = (kind: RecentKind, id: string) => useRecent.getState().touch(kind, id);

/* posts: any post that changed or is new; the thread as one design */
useThread.subscribe((st, prev) => {
  /* a calendar entry's design isn't one of yours: it lives on the calendar */
  if (st.planEdit || prev.planEdit) return;
  const changed = (now: Post[], before: Post[]) => {
    const old = new Map(before.map(p => [p.id, p]));
    return now.filter(p => old.get(p.id) !== p);
  };
  const lists = (s: typeof st) => ({ posts: s.category === 'posts' ? s.thread : s.lists.posts, thread: s.category === 'thread' ? s.thread : s.lists.thread });
  const a = lists(st);
  const b = lists(prev);
  if (a.posts !== b.posts) for (const p of changed(a.posts.posts, b.posts.posts)) touch('post', p.id);
  if (a.thread !== b.thread && changed(a.thread.posts, b.thread.posts).length) touch('thread', 'thread');
});

/* figures: one you made or changed */
useStore.subscribe((st, prev) => {
  if (st.scenes === prev.scenes) return;
  const old = new Map<string, Scene>(prev.scenes.map(s => [s.id, s]));
  for (const s of st.scenes) if (old.get(s.id) !== s) touch('figure', s.id);
});

/* the pattern being made */
usePattern.subscribe((st, prev) => {
  if (st.spec !== prev.spec || st.ground !== prev.ground) touch('pattern', 'pattern');
});

/* Pro designs: one made or changed; a deleted one leaves the shelf */
usePro.subscribe((st, prev) => {
  if (st.docs === prev.docs) return;
  const old = new Map(prev.docs.map(d => [d.id, d]));
  for (const d of st.docs) if (old.get(d.id) !== d) touch('pro', d.id);
});

/** "5 min ago", "Yesterday", or a date. */
export function ago(at: number, now = Date.now()): string {
  if (at < 1e12) return '';
  const s = Math.max(0, (now - at) / 1000);
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 172800) return 'Yesterday';
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
