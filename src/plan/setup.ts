/* What the team sets once (accounts, the kinds of post it makes, where and
   when it usually posts, its time zone and week), and what new posts take
   from it, so the steps of a post only ask what changes post to post. */
import type { Network, PlanItem, TeamSetup } from './api';
import type { PostShelf } from './meeting';

export interface PostKind {
  id: string;
  name: string;
  /** the gallery shelf its design starts from */
  shelf: PostShelf | null;
  /** false: words only, no card to make */
  design: boolean;
}

/** The kinds a team picks from in its setup; it can add its own. */
export const POST_KINDS: PostKind[] = [
  { id: 'single', name: 'Single post', shelf: null, design: true },
  { id: 'thread', name: 'Thread', shelf: null, design: true },
  { id: 'listing', name: 'New listing', shelf: 'listings', design: true },
  { id: 'analytics', name: 'Options analytics', shelf: 'data', design: true },
  { id: 'update', name: 'Product update', shelf: 'images', design: true },
  { id: 'meme', name: 'Meme', shelf: 'images', design: true },
  { id: 'article', name: 'Article', shelf: 'words', design: true },
  { id: 'text', name: 'Text-only tweet', shelf: null, design: false },
];

/** A kind by its id, or one of the team's own (made by any name). */
export function kindOf(id: string | undefined | null): PostKind | null {
  if (!id) return null;
  return POST_KINDS.find(k => k.id === id) ?? { id, name: id, shelf: null, design: true };
}

export const DEFAULT_SETUP: TeamSetup = {
  handles: {},
  kinds: POST_KINDS.map(k => k.id),
  networks: ['x', 'linkedin'],
  times: { x: '09:00', linkedin: '10:00' },
  weekStart: 1,
};

/** "@strike" for X (the @ added if it's missing), the page's name for LinkedIn (from its link if that's what was given). */
export function handleOf(setup: TeamSetup | null, n: Network): string {
  const h = setup?.handles[n]?.trim() ?? '';
  if (!h) return '';
  if (n === 'x') {
    const m = h.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})/i);
    const name = m ? m[1]! : h.replace(/^@+/, '');
    return /^[A-Za-z0-9_]{1,15}$/.test(name) ? `@${name}` : h;
  }
  const m = h.match(/linkedin\.com\/company\/([^/?#]+)/i);
  return m ? decodeURIComponent(m[1]!).replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : h;
}

/** A post with no card to make: its kind is words only. */
export const wordsOnly = (it: PlanItem) => kindOf(it.meta.kind)?.design === false;

/** The usual time for a post on these networks (the first network's), or null. */
export const usualTime = (setup: TeamSetup | null, networks: Network[]) => (networks.map(n => setup?.times[n]).find(Boolean) ?? null) as string | null;
