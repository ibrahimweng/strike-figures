/* A calendar entry's design: made from the gallery (a template, a ready-made
   thread, or one of your posts), edited in the post editor, and saved to the
   team's calendar as you go, with its pictures and a small preview. */
import { type GalleryTarget, openGallery, useGallery } from '../gallery/Gallery';
import { type CardSize, SIZE_ORDER } from '../social/layout';
import { newImageId, putShared, sharePictures } from '../social/images';
import { isMoving, renderCard } from '../social/render';
import { fillList, type Mode, newPost, threadText, useThread } from '../social/store';
import { plainOf } from '../social/text';
import { type Post, sizeOfPost, type Thread } from '../social/types';
import { renderDoc } from '../pro/draw';
import type { ProDoc } from '../pro/model';
import { isDoc, ownProDocs, usePro } from '../pro/store';
import { type PlanDesign, type PlanItem, PlanError, planApi } from './api';
import { cleanLook, postOfLook } from './look';
import { usePlan } from './store';
import { withLoader } from '../ui/Loader';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** The pictures a design uses (photos, screenshots, the photo under a card, a pattern's picture). */
export function picturesOf(thread: Thread) {
  return thread.posts.flatMap(p => [p.image, p.backdrop, p.pattern?.image ?? null].filter((x): x is NonNullable<typeof x> => !!x));
}

/** The pictures a Pro design uses (photos, frozen parts, pictures redrawn in dots). */
export function picturesOfDoc(doc: ProDoc) {
  return doc.layers.flatMap(l =>
    l.kind === 'image' && l.image ? [l.image] : l.kind === 'raster' ? [{ id: l.imageId, w: Math.round(l.w * 2), h: Math.round(l.h * 2) }] : l.kind === 'dots' && l.source.kind === 'image' ? [l.source.image] : [],
  );
}

/** A post's Pro designs, kept with its design: one per card finished in Pro. */
export function proOf(raw: PlanDesign | null): ProDoc[] {
  const p = (raw as { pro?: unknown } | null)?.pro;
  return Array.isArray(p) ? p.filter(isDoc) : [];
}

/** The Pro design of a card, if it was finished in Pro. */
export const proFor = (pro: ProDoc[], postId: string | undefined) => (postId ? (pro.find(d => d.from?.postId === postId) ?? null) : null);

/** A design as the editor keeps it, read back from the calendar. */
export function designOf(raw: PlanDesign | null): Thread | null {
  if (!raw) return null;
  const kind = (raw as { kind?: unknown }).kind === 'thread' ? 'thread' : 'posts';
  return fillList(raw as unknown as Partial<Thread>, kind);
}

/** The text the post goes out with: a single post's, or the thread's, numbered as set. */
export const textOfDesign = (t: Thread) => (t.kind === 'thread' ? threadText(t) : (t.posts[0]?.text ?? ''));

/** A post's design, with its cards finished in Pro, once its own saves are in. */
export async function loadDesign(id: string): Promise<{ t: Thread; pro: ProDoc[] } | null> {
  await usePlan.getState().settle(id);
  const raw = (await planApi.get(id)).design;
  const t = designOf(raw);
  return t ? { t, pro: proOf(raw) } : null;
}

/** Pick a design for an entry: the gallery opens, and what's picked there becomes the entry's design. */
export function pickDesignFor(item: PlanItem) {
  useGallery.getState().setPlanFor({ id: item.id, title: item.title, day: item.day });
  remember({ id: item.id, title: item.title, day: item.day, stage: 'pick' });
  /* a thread opens on the threads; a kind of post, or an idea from a meeting, on the shelf it suits */
  openGallery(item.meta.kind === 'thread' ? 'threads:ready' : item.meta.shelf ? `posts:${item.meta.shelf}` : 'posts', 'plan');
}

/** An entry's suggested look (an idea from a meeting), opened in the editor as its design. False when it has none. */
export function startFromLook(item: PlanItem): boolean {
  const look = cleanLook(item.meta.look);
  if (!look) return false;
  useGallery.getState().setPlanFor({ id: item.id, title: item.title, day: item.day });
  startPlanDesign([postOfLook(look, item.title)], 'posts', null);
  return true;
}

/** The design picked in the gallery for an entry, opened in the editor. */
export function startPlanDesign(posts: Post[], kind: Thread['kind'], size: CardSize | null) {
  const g = useGallery.getState();
  const forItem = g.planFor;
  g.setTarget('posts');
  g.setPlanFor(null);
  if (!forItem) return;
  const fresh = posts.map(p => ({ ...clone(p), id: newPost().id }));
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

/** `stored`: the design came from the calendar (nothing to save yet); a new one is saved straight away.
    `pro`: its cards finished in Pro, which Pro holds in place of your own designs until you're done.
    `stay`: keep the page you're on (a reload in Patterns, Figures or Pro). */
function openInEditor(itemId: string, title: string, day: string | null, design: Thread, stored = false, pro: ProDoc[] = [], stay = false) {
  const st = useThread.getState();
  st.openPlan({ itemId, title, day }, design);
  usePro.getState().holdPlan(pro);
  if (!st.guideSeen) st.setGuideSeen(true);
  lastText = stored && design.kind === 'thread' ? textOfDesign(design) : '';
  lastSaved = stored ? design : null;
  lastPro = stored ? proKey(pro) : '';
  dirty = false;
  remember({ id: itemId, title, day, stage: 'design' });
  if (!stay) st.setMode('thread');
}

/** Opens an entry's design in the post editor, loaded from the calendar (`stay`: on the page you're on). */
export function editDesign(id: string, stay = false): Promise<boolean> {
  const title = usePlan.getState().items[id]?.title.trim();
  return withLoader(title ? `Opening the design of “${title}”` : 'Opening the design', () => openDesign(id, stay));
}
async function openDesign(id: string, stay: boolean): Promise<boolean> {
  /* after a reload the calendar may not be loaded yet, and saving needs it */
  if (usePlan.getState().status !== 'ready') await usePlan.getState().load();
  const plan = usePlan.getState();
  try {
    await plan.settle(id);
    const full = await planApi.get(id);
    const design = designOf(full.design);
    if (!design) {
      plan.say("That post has no design yet. Click Make the design to pick one.", 'info');
      return false;
    }
    /* the page closed a moment after a change, before it reached the server: carry on from what was on screen */
    const draft = takeDraft(id);
    const pro = proOf(full.design);
    const ahead = !!draft && (JSON.stringify(draft.thread) !== JSON.stringify(design) || proKey(draft.pro) !== proKey(pro));
    openInEditor(id, full.title, full.day, ahead ? draft.thread : design, true, ahead ? draft.pro : pro, stay);
    if (ahead) {
      lastSaved = null;
      lastPro = '';
      void saveDesign(true);
    }
    return true;
  } catch (e) {
    plan.say(e instanceof PlanError && e.code === 'not-found' ? 'Someone else deleted that post.' : "Couldn't open the design. Try again in a moment.", 'error');
    return false;
  }
}

/** Add to calendar, from a design you made in the editor: a new post on the calendar with a copy of it,
    opened in its steps on the calendar, its kind, name and design done, carrying on at When. */
export function addToCalendar(): Promise<boolean> {
  return withLoader('Putting it on the calendar', putOnCalendar);
}
async function putOnCalendar(): Promise<boolean> {
  if (usePlan.getState().status !== 'ready') await usePlan.getState().load();
  const plan = usePlan.getState();
  if (plan.status !== 'ready') return false;
  const st = useThread.getState();
  const t = st.thread;
  const posts = t.kind === 'thread' ? t.posts : t.posts.filter(p => p.id === st.selectedId);
  const design: Thread = clone({ ...t, posts: posts.length ? posts : t.posts.slice(0, 1) });
  /* new ids for the calendar's copy; a card you finished in Pro goes with it, as a copy too */
  const pro: ProDoc[] = [];
  design.posts = design.posts.map(p => {
    const id = newPost().id;
    const own = ownProDocs().find(d => d.from?.postId === p.id);
    if (own) pro.push({ ...clone(own), id: `${own.id}-${id}`, from: { postId: id } });
    return { ...p, id };
  });
  const networks = plan.setup?.networks.length ? plan.setup.networks : (['x'] as PlanItem['networks']);
  const title = plainOf(design.posts[0]?.headline ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  const [id] = plan.add([{ title, networks, status: 'draft', meta: { ...metaOf(design, {}, pro), kind: design.kind === 'thread' ? 'thread' : 'single' } }]);
  lastText = '';
  lastSaved = null;
  lastPro = '';
  await saveSnapshot(id!, design, pro, true);
  returned = id!;
  st.setMode('calendar');
  usePlan.getState().open(id!);
  return true;
}

/* the post whose design was just finished in the editor: its steps open with the design step shown done */
let returned: string | null = null;
/** The post that just came back from the editor with its design (its panel then calls settledBack). */
export const cameBack = (id: string) => returned === id;
export function settledBack() {
  returned = null;
}

/** Back to the calendar from the editor, with the design saved. `used`: the design is done, and the post's steps carry on after it. */
export function backToCalendar(used = false) {
  const id = useThread.getState().planEdit?.itemId ?? null;
  const title = (id ? usePlan.getState().items[id]?.title.trim() : '') || 'Untitled';
  /* the editor gives your own posts back straight away: the loading screen covers it until the steps are there */
  return withLoader(
    `Saving the design to “${title}”`,
    async () => {
      await leavePlan();
      if (used && id) {
        returned = id;
        usePlan.getState().say(`The design is on “${title}”. Next: the text that goes with it.`);
      }
      useThread.getState().setMode('calendar');
      if (id) usePlan.getState().open(id);
    },
    { now: !!id },
  );
}

/** Another design for the post being designed: back to the gallery, on its shelf. */
export function chooseAnother() {
  const id = useThread.getState().planEdit?.itemId ?? null;
  return withLoader(
    'Saving this design, then on to the gallery',
    async () => {
      await leavePlan();
      const item = id ? usePlan.getState().items[id] : undefined;
      if (item) pickDesignFor(item);
    },
    { now: !!id },
  );
}

/** Done with the entry's design: the editor gets this browser's own posts back at once, and the design is saved. */
export async function leavePlan() {
  const st = useThread.getState();
  const edit = st.planEdit;
  if (!edit) return;
  const t = st.thread;
  const pro = planPro(t);
  if (timer) clearTimeout(timer);
  timer = null;
  st.closePlan();
  usePro.getState().releasePlan();
  remember(null);
  await saveSnapshot(edit.itemId, t, pro, true);
}

/* ---------- saving as you go ---------- */

let timer: ReturnType<typeof setTimeout> | null = null;
let lastSaved: Thread | null = null;
let lastPro = '';
let lastText = '';
let dirty = false;
let saving: Promise<void> = Promise.resolve();

/* the design's own facts, on top of everything else the post keeps (its kind, captions, who posts it, reminders) */
const metaOf = (t: Thread, prev: PlanItem['meta'], pro: ProDoc[] = []): PlanItem['meta'] => {
  const { pro: _, ...rest } = prev;
  const first = proFor(pro, t.posts[0]?.id);
  return {
    ...rest,
    sizes: prev.sizes ?? {},
    posts: t.posts.length,
    headline: plainOf(t.posts[0]?.headline ?? '').slice(0, 300),
    /* a card finished in Pro is a still picture */
    moving: t.posts.some(p => isMoving(p) && !proFor(pro, p.id)),
    ...(first ? { pro: true } : {}),
  };
};

/* the cards' Pro designs, as they are now: only while a calendar post is open */
function planPro(t: Thread): ProDoc[] {
  const p = usePro.getState();
  return p.kept ? p.docs.filter(d => d.from && t.posts.some(x => x.id === d.from!.postId)) : [];
}
const proKey = (pro: ProDoc[]) => pro.map(d => `${d.id}:${d.updated}`).join(',');

/** A small JPEG of the design's first card, for the calendar (its Pro design, if it was finished there). */
async function thumbOf(t: Thread, pro: ProDoc[] = []): Promise<{ blob: Blob; w: number; h: number } | null> {
  const post = t.posts[0];
  if (!post) return null;
  const doc = proFor(pro, post.id);
  const canvas = doc ? await renderDoc(doc, 1) : (await renderCard(t, post, 0, 1)).canvas;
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
  return saveSnapshot(st.planEdit.itemId, st.thread, planPro(st.thread), false);
}

/** Saves a design (and its cards' Pro designs) to its entry; `final` (leaving the editor) also redraws the preview. */
function saveSnapshot(itemId: string, t: Thread, pro: ProDoc[], final: boolean): Promise<void> {
  saving = saving.then(async () => {
    const plan = usePlan.getState();
    const item = plan.items[itemId];
    if (!item) return;
    const key = proKey(pro);
    const changed = t !== lastSaved || key !== lastPro;
    /* the preview follows every save of the design (the server drops the one it replaces) */
    const wantThumb = changed || !item.thumb || (final && dirty);
    if (!changed && !wantThumb) return;
    try {
      if (changed) {
        await sharePictures([...picturesOf(t), ...pro.flatMap(picturesOfDoc)]);
        /* a single card's words stay in the card: what goes out with it is chosen in the post's Text step.
           A thread's words are what goes out on X, so they follow the design. */
        const text = t.kind === 'thread' ? textOfDesign(t) : '';
        const follow = text !== lastText && (t.kind === 'thread' || item.textX === lastText);
        plan.change(itemId, {
          design: clone(pro.length ? { ...t, pro } : t) as unknown as PlanDesign,
          meta: metaOf(t, item.meta, pro),
          ...(follow ? { textX: text } : {}),
          ...(item.status === 'idea' ? { status: 'draft' as const } : {}),
        });
        lastText = text;
        lastSaved = t;
        lastPro = key;
        dirty = true;
      }
      if (wantThumb) {
        const th = await thumbOf(t, pro);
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

/* the card the Pro design was saved for changed: save the post too */
usePro.subscribe((s, prev) => {
  if (s.kept && prev.kept && s.docs !== prev.docs && useThread.getState().planEdit) void saveDesign();
});

/* ---------- one flow, across every page that changes the design ---------- */

/** The pages that change a calendar post's design: moving between them keeps you designing for it. */
export const DESIGN_PAGES: Mode[] = ['thread', 'patterns', 'figures', 'pro'];

/** What moving to a page does while you design for a calendar post: keep going, pick its design again
    in the gallery, go back to its steps, or end (a page with nothing to do with the post, reached from the address bar). */
export function onMove(mode: Mode, target: GalleryTarget): 'keep' | 'pick' | 'steps' | 'end' {
  if (DESIGN_PAGES.includes(mode)) return 'keep';
  if (mode === 'gallery') return target === 'thread' || target === 'plan' ? 'keep' : 'pick';
  return mode === 'calendar' ? 'steps' : 'end';
}

useThread.subscribe((st, prev) => {
  if (st.mode === prev.mode) return;
  const edit = st.planEdit;
  if (edit) {
    const what = onMove(st.mode, useGallery.getState().target);
    if (what === 'pick') void chooseAnother();
    else if (what === 'steps')
      void withLoader('Saving the design', leavePlan, { now: true }).then(() => {
        /* back on the calendar on this post's steps, unless another post was asked for (a reminder in the bell) */
        const plan = usePlan.getState();
        if (useThread.getState().mode === 'calendar' && (!plan.openId || plan.openId === edit.itemId)) plan.open(edit.itemId);
      });
    else if (what === 'end') void leavePlan();
    return;
  }
  /* picking a design in the gallery, then going somewhere else: the picking ends (the calendar opens the post again) */
  const g = useGallery.getState();
  if (g.target === 'plan' && g.planFor && st.mode !== 'gallery' && st.mode !== 'thread') {
    const id = g.planFor.id;
    g.setTarget('posts');
    g.setPlanFor(null);
    remember(null);
    if (st.mode === 'calendar') usePlan.getState().open(id);
  }
});

/** Stop designing for the post (✕ on the bar): the design so far stays on it. */
export async function stopFlow() {
  const g = useGallery.getState();
  if (g.target === 'plan') {
    g.setTarget('posts');
    g.setPlanFor(null);
  }
  remember(null);
  const st = useThread.getState();
  if (!st.planEdit) return;
  const wasEditor = st.mode === 'thread';
  await withLoader(
    `Saving your work on “${st.planEdit.title.trim() || 'Untitled'}”`,
    async () => {
      await leavePlan();
      /* the editor would show your own posts now: the gallery is a clearer place to land */
      if (wasEditor) openGallery('recent');
    },
    { now: true },
  );
}

/** Back to the post: from another design page to the editor; from the gallery to its design, or to its steps when it has none yet. */
export async function backToPost() {
  const st = useThread.getState();
  if (st.planEdit) {
    if (st.mode !== 'thread') st.setMode('thread');
    return;
  }
  const g = useGallery.getState();
  const id = g.planFor?.id;
  if (!id) return;
  const item = usePlan.getState().items[id];
  if (item?.hasDesign) {
    g.setTarget('posts');
    g.setPlanFor(null);
    if (!(await editDesign(id))) st.setMode('calendar');
    return;
  }
  st.setMode('calendar');
}

/* a reload while working on an entry opens it again, on the page you were on */
const KEY = 'strike-figures:plan-edit';
interface Remembered {
  id: string;
  title: string;
  day: string | null;
  stage: 'pick' | 'design';
}
function remember(r: Remembered | null) {
  try {
    if (r) sessionStorage.setItem(KEY, JSON.stringify(r));
    else {
      sessionStorage.removeItem(KEY);
      sessionStorage.removeItem(DRAFT);
    }
  } catch {
    /* a convenience only */
  }
}
function recall(): Remembered | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    /* before the flow kept its page, only the id was kept */
    if (!raw.startsWith('{')) return { id: raw, title: '', day: null, stage: 'design' };
    const r = JSON.parse(raw) as Partial<Remembered>;
    return typeof r.id === 'string' ? { id: r.id, title: typeof r.title === 'string' ? r.title : '', day: typeof r.day === 'string' ? r.day : null, stage: r.stage === 'pick' ? 'pick' : 'design' } : null;
  } catch {
    return null;
  }
}
/* The design as it was on screen when the page closed or went to the background. A change is saved a
   moment after it's made, so a reload right after one would otherwise open the design without it.
   It's dropped once the page is back (anything later is saved as usual, and kept again on the way out). */
const DRAFT = 'strike-figures:plan-draft';
interface Draft {
  id: string;
  thread: Thread;
  pro: ProDoc[];
}
function keepDraft() {
  const st = useThread.getState();
  if (!st.planEdit) return;
  try {
    sessionStorage.setItem(DRAFT, JSON.stringify({ id: st.planEdit.itemId, thread: st.thread, pro: planPro(st.thread) } satisfies Draft));
  } catch {
    /* too big for this browser's session storage: the last second of changes may be lost on a reload */
  }
  void saveDesign(true);
}
function takeDraft(id: string): Draft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT);
    sessionStorage.removeItem(DRAFT);
    const d = raw ? (JSON.parse(raw) as { id?: unknown; thread?: PlanDesign; pro?: unknown }) : null;
    const thread = d && d.id === id ? designOf(d.thread ?? null) : null;
    return thread ? { id, thread, pro: Array.isArray(d!.pro) ? d!.pro.filter(isDoc) : [] } : null;
  } catch {
    return null;
  }
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', keepDraft);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') keepDraft();
    else
      try {
        sessionStorage.removeItem(DRAFT);
      } catch {
        /* a convenience only */
      }
  });
}

export function resumePlanEdit() {
  const r = recall();
  const st = useThread.getState();
  if (!r || st.planEdit) return;
  if (r.stage === 'pick') {
    if (st.mode !== 'gallery') return remember(null);
    const g = useGallery.getState();
    g.setPlanFor({ id: r.id, title: r.title, day: r.day });
    g.setTarget('plan');
    return;
  }
  if (DESIGN_PAGES.includes(st.mode) || st.mode === 'gallery') void editDesign(r.id, st.mode !== 'gallery').then(ok => ok || remember(null));
  else remember(null);
}

/** The sizes an entry may go out at on a network: the design's own, or another post size. */
export const NETWORK_SIZES: CardSize[] = SIZE_ORDER;
export const sizeOn = (t: Thread, item: PlanItem, n: 'x' | 'linkedin'): CardSize => (item.meta.sizes?.[n] as CardSize | undefined) ?? sizeOfPost(t, t.posts[0]!);

/** The design at the size chosen for a network. */
export function designAt(t: Thread, size: CardSize): Thread {
  return { ...t, size, posts: t.posts.map(p => ({ ...p, size: SIZE_ORDER.includes(p.size ?? t.size) ? size : p.size })) };
}

export { newPost };
