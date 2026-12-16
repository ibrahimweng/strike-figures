/* A calendar entry's design: made from the gallery (a template, a ready-made
   thread, or one of your posts), edited in the post editor, and saved to the
   team's calendar as you go, with its pictures and a small preview. */
import { openGallery, useGallery } from '../gallery/Gallery';
import { type CardSize, SIZE_ORDER } from '../social/layout';
import { newImageId, putShared, sharePictures } from '../social/images';
import { isMoving, renderCard } from '../social/render';
import { fillList, newPost, threadText, useThread } from '../social/store';
import { plainOf } from '../social/text';
import { type Post, sizeOfPost, type Thread } from '../social/types';
import { type PlanDesign, type PlanItem, PlanError, planApi } from './api';
import { usePlan } from './store';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** The pictures a design uses (photos, screenshots, the photo under a card, a pattern's picture). */
export function picturesOf(thread: Thread) {
  return thread.posts.flatMap(p => [p.image, p.backdrop, p.pattern?.image ?? null].filter((x): x is NonNullable<typeof x> => !!x));
}

/** A design as the editor keeps it, read back from the calendar. */
export function designOf(raw: PlanDesign | null): Thread | null {
  if (!raw) return null;
  const kind = (raw as { kind?: unknown }).kind === 'thread' ? 'thread' : 'posts';
  return fillList(raw as unknown as Partial<Thread>, kind);
}

/** The text the post goes out with: a single post's, or the thread's, numbered as set. */
export const textOfDesign = (t: Thread) => (t.kind === 'thread' ? threadText(t) : (t.posts[0]?.text ?? ''));

/** Pick a design for an entry: the gallery opens, and what's picked there becomes the entry's design. */
export function pickDesignFor(item: PlanItem) {
  useGallery.getState().setPlanFor({ id: item.id, title: item.title, day: item.day });
  /* a thread opens on the threads; a kind of post, or an idea from a meeting, on the shelf it suits */
  openGallery(item.meta.kind === 'thread' ? 'threads:ready' : item.meta.shelf ? `posts:${item.meta.shelf}` : 'posts', 'plan');
}

/** The design picked in the gallery for an entry, opened in the editor. */
export function startPlanDesign(posts: Post[], kind: Thread['kind'], size: CardSize | null) {
  const g = useGallery.getState();
  const forItem = g.planFor;
  g.setTarget('posts');
  g.setPlanFor(null);
  if (!forItem) return;
  const item = usePlan.getState().items[forItem.id];
  const fresh = posts.map(p => ({ ...clone(p), id: newPost().id }));
  if (kind === 'posts' && item?.textX.trim()) fresh[0]!.text = item.textX;
  const design: Thread = {
    kind,
    ground: 'dark',
    size: size ?? (kind === 'thread' ? 'landscape' : 'portrait'),
    numberText: kind === 'thread',
    numberCards: kind === 'thread',
    posts: fresh.map(p => (kind === 'thread' ? p : { ...p, size: p.size ?? size })),
  };
  openInEditor(forItem.id, forItem.title, forItem.day, design);
  /* saved now, so the calendar shows it as designed straight away */
  void saveDesign(true);
}

/** `stored`: the design came from the calendar (nothing to save yet); a new one is saved straight away. */
function openInEditor(itemId: string, title: string, day: string | null, design: Thread, stored = false) {
  const st = useThread.getState();
  st.openPlan({ itemId, title, day }, design);
  if (!st.guideSeen) st.setGuideSeen(true);
  lastText = stored ? textOfDesign(design) : '';
  lastSaved = stored ? design : null;
  dirty = false;
  remember(itemId);
  st.setMode('thread');
}

/** Opens an entry's design in the post editor, loaded from the calendar. */
export async function editDesign(id: string): Promise<boolean> {
  const plan = usePlan.getState();
  try {
    await plan.settle(id);
    const full = await planApi.get(id);
    const design = designOf(full.design);
    if (!design) {
      plan.say("That post has no design yet. Click Make the design to pick one.", 'info');
      return false;
    }
    openInEditor(id, full.title, full.day, design, true);
    return true;
  } catch (e) {
    plan.say(e instanceof PlanError && e.code === 'not-found' ? 'Someone else deleted that post.' : "Couldn't open the design. Try again in a moment.", 'error');
    return false;
  }
}

/** Schedule the design in the editor: a new calendar entry with a copy of it, which the editor then works on. */
export function scheduleCurrent(opts: { title: string; day: string | null; time: string | null; networks: PlanItem['networks'] }) {
  const st = useThread.getState();
  const t = st.thread;
  const posts = t.kind === 'thread' ? t.posts : t.posts.filter(p => p.id === st.selectedId);
  const design: Thread = clone({ ...t, posts: posts.length ? posts : t.posts.slice(0, 1) });
  design.posts = design.posts.map(p => ({ ...p, id: newPost().id }));
  const [id] = usePlan.getState().add([{ ...opts, textX: textOfDesign(design), status: 'draft', meta: metaOf(design, {}) }]);
  openInEditor(id!, opts.title, opts.day, design);
  void saveDesign(true);
  return id!;
}

/** Back to the calendar from the editor, with the design saved. */
export async function backToCalendar() {
  const id = useThread.getState().planEdit?.itemId ?? null;
  await leavePlan();
  useThread.getState().setMode('calendar');
  if (id) usePlan.getState().open(id);
}

/** Done with the entry's design: the editor gets this browser's own posts back at once, and the design is saved. */
export async function leavePlan() {
  const st = useThread.getState();
  const edit = st.planEdit;
  if (!edit) return;
  const t = st.thread;
  if (timer) clearTimeout(timer);
  timer = null;
  st.closePlan();
  remember(null);
  await saveSnapshot(edit.itemId, t, true);
}

/* ---------- saving as you go ---------- */

let timer: ReturnType<typeof setTimeout> | null = null;
let lastSaved: Thread | null = null;
let lastText = '';
let dirty = false;
let saving: Promise<void> = Promise.resolve();

const metaOf = (t: Thread, prev: PlanItem['meta']): PlanItem['meta'] => ({
  sizes: prev.sizes ?? {},
  posts: t.posts.length,
  headline: plainOf(t.posts[0]?.headline ?? '').slice(0, 300),
  moving: t.posts.some(isMoving),
  ...(prev.shelf ? { shelf: prev.shelf } : {}),
  ...(prev.kind ? { kind: prev.kind } : {}),
});

/** A small JPEG of the design's first card, for the calendar. */
async function thumbOf(t: Thread): Promise<{ blob: Blob; w: number; h: number } | null> {
  const post = t.posts[0];
  if (!post) return null;
  const { canvas } = await renderCard(t, post, 0, 1);
  const k = Math.min(1, 480 / Math.max(canvas.width, canvas.height));
  const c = document.createElement('canvas');
  c.width = Math.round(canvas.width * k);
  c.height = Math.round(canvas.height * k);
  c.getContext('2d')!.drawImage(canvas, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>(res => c.toBlob(res, 'image/jpeg', 0.82));
  return blob ? { blob, w: c.width, h: c.height } : null;
}

/** Saves the open design (now, or once typing stops), with a new preview. */
export function saveDesign(now = false): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  const st = useThread.getState();
  if (!st.planEdit) return saving;
  if (!now) {
    timer = setTimeout(() => void saveDesign(true), 1200);
    return saving;
  }
  return saveSnapshot(st.planEdit.itemId, st.thread, false);
}

/** Saves a design to its entry; `final` (leaving the editor) also redraws the preview. */
function saveSnapshot(itemId: string, t: Thread, final: boolean): Promise<void> {
  saving = saving.then(async () => {
    const plan = usePlan.getState();
    const item = plan.items[itemId];
    if (!item) return;
    const changed = t !== lastSaved;
    /* the preview follows every save of the design (the server drops the one it replaces) */
    const wantThumb = changed || !item.thumb || (final && dirty);
    if (!changed && !wantThumb) return;
    try {
      if (changed) {
        await sharePictures(picturesOf(t));
        const text = textOfDesign(t);
        plan.change(itemId, {
          design: clone(t) as unknown as PlanDesign,
          meta: metaOf(t, item.meta),
          ...(text !== lastText ? { textX: text } : {}),
          ...(item.status === 'idea' ? { status: 'draft' as const } : {}),
        });
        lastText = text;
        lastSaved = t;
        dirty = true;
      }
      if (wantThumb) {
        const th = await thumbOf(t);
        if (th) {
          const id = newImageId();
          await putShared(id, th.blob, th.w, th.h);
          plan.change(itemId, { thumb: id });
          dirty = false;
        }
      }
    } catch (e) {
      plan.say(e instanceof Error ? e.message : "Couldn't save the design. It will try again.", 'error');
      timer = setTimeout(() => void saveDesign(true), 5000);
    }
  });
  return saving;
}

/* the open design changed: save once typing stops */
useThread.subscribe((st, prev) => {
  if (!st.planEdit || st.planEdit.itemId !== prev.planEdit?.itemId) return;
  if (st.thread !== prev.thread) void saveDesign();
});

/* leaving the editor for another part of the tool ends work on the entry (picking a post for its thread in the gallery doesn't) */
useThread.subscribe((st, prev) => {
  if (!st.planEdit || st.mode === prev.mode) return;
  if (st.mode === 'thread' || (st.mode === 'gallery' && useGallery.getState().target === 'thread')) return;
  void leavePlan();
});

/* a reload while working on an entry opens it again */
const KEY = 'strike-figures:plan-edit';
function remember(id: string | null) {
  try {
    if (id) sessionStorage.setItem(KEY, id);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* a convenience only */
  }
}
export function resumePlanEdit() {
  try {
    const id = sessionStorage.getItem(KEY);
    if (id && useThread.getState().mode === 'thread' && !useThread.getState().planEdit) void editDesign(id).then(ok => ok || remember(null));
  } catch {
    /* a convenience only */
  }
}

/** The sizes an entry may go out at on a network: the design's own, or another post size. */
export const NETWORK_SIZES: CardSize[] = SIZE_ORDER;
export const sizeOn = (t: Thread, item: PlanItem, n: 'x' | 'linkedin'): CardSize => (item.meta.sizes?.[n] as CardSize | undefined) ?? sizeOfPost(t, t.posts[0]!);

/** The design at the size chosen for a network. */
export function designAt(t: Thread, size: CardSize): Thread {
  return { ...t, size, posts: t.posts.map(p => ({ ...p, size: SIZE_ORDER.includes(p.size ?? t.size) ? size : p.size })) };
}

export { newPost };
