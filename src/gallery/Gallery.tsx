/* The gallery: one page to start from or pick up from. A menu at the left
   (Recent first; posts by what they show; threads and the formats for X and
   LinkedIn; patterns; figures), a clean grid at the right: big previews, a
   short name, nothing else. A preview comes alive when you point at it;
   clicking one opens it in its editor. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { CATEGORIES, LIBRARY } from '../library';
import { useStore } from '../model/store';
import type { Scene } from '../model/types';
import { PatternCanvas } from '../pattern/PatternTool';
import { PRESETS, presetSpec } from '../pattern/spec';
import { usePattern } from '../pattern/store';
import { arrangementOf, CARD_SIZES, type CardSize, isAvatar, isBanner, layoutCard, type Measure } from '../social/layout';
import { measure, specOf } from '../social/render';
import { newPost, useThread } from '../social/store';
import { type Shelf, shelfOf, sizesOf, type Template, TEMPLATES, THREAD_STARTERS } from '../social/templates';
import { sampleImage } from '../social/images';
import { plainOf } from '../social/text';
import { CardView } from '../social/ThreadTool';
import type { Post, Thread } from '../social/types';
import { useLibraryThumb, useSceneThumb } from '../ui/thumbs';
import { ago, type RecentItem, useRecent } from './recent';

/* ---------- where you are in the gallery (kept in this browser) ---------- */

type SectionId = string;
interface GalleryState {
  section: SectionId;
  /** the size the posts are shown at */
  size: CardSize;
  /** the size profile headers are shown at */
  headerSize: CardSize;
  /** where a picked design goes: a new single post, or the end of your thread */
  target: 'posts' | 'thread';
  go: (section: SectionId) => void;
  setTarget: (target: 'posts' | 'thread') => void;
  setSize: (size: CardSize) => void;
  setHeaderSize: (size: CardSize) => void;
}
const KEY = 'strike-figures:gallery';
const POST_SIZES: CardSize[] = ['landscape', 'square', 'portrait', 'x-article', 'li-article'];
function loadView(): Pick<GalleryState, 'section' | 'size' | 'headerSize'> {
  const base = { section: 'recent', size: 'portrait' as CardSize, headerSize: 'x-banner' as CardSize };
  try {
    const raw = localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as { section?: unknown; size?: CardSize; headerSize?: CardSize }) : {};
    return {
      section: typeof v.section === 'string' && !v.section.startsWith('threads:article') ? v.section : base.section,
      size: v.size && POST_SIZES.includes(v.size) ? v.size : base.size,
      headerSize: v.headerSize === 'li-banner' ? 'li-banner' : base.headerSize,
    };
  } catch {
    return base;
  }
}
export const useGallery = create<GalleryState>(set => ({
  ...loadView(),
  target: 'posts',
  go: section => set({ section }),
  setSize: size => set({ size }),
  setHeaderSize: headerSize => set({ headerSize }),
  setTarget: target => set({ target }),
}));
useGallery.subscribe(st => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ section: st.section, size: st.size, headerSize: st.headerSize }));
  } catch {
    /* a convenience only */
  }
});

/** Go to a part of the gallery; `target` says where a design picked there goes. */
export function openGallery(section: SectionId, target: 'posts' | 'thread' = 'posts') {
  useGallery.getState().go(section);
  useGallery.getState().setTarget(target);
  useThread.getState().setMode('gallery');
}

/** Back from an editor to the gallery, where you were. */
export function BackToGallery() {
  return (
    <button className="btn soft small gl-back" onClick={() => openGallery(useGallery.getState().section)} data-testid="back" title="Back to the gallery">
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
        <path d="M7.5 2.5L4 6l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Back
    </button>
  );
}

/* ---------- the menu ---------- */

interface MenuItem {
  id: SectionId;
  label: string;
  children?: { id: SectionId; label: string }[];
  /** goes straight to a tool instead of showing a shelf */
  tool?: () => void;
}

const SHELF_LABEL: Record<Shelf, string> = { data: 'Data', images: 'Images', words: 'Words only', coins: 'Coins', banner: 'Profile headers', avatar: 'Profile pictures' };

const MENU: MenuItem[] = [
  { id: 'recent', label: 'Recent' },
  { id: 'posts', label: 'Posts', children: (['data', 'images', 'words', 'coins'] as const).map(s => ({ id: `posts:${s}`, label: SHELF_LABEL[s] })) },
  {
    id: 'threads',
    label: 'Threads and profiles',
    children: [
      { id: 'threads:ready', label: 'Threads' },
      { id: 'threads:banner', label: 'Profile headers' },
      { id: 'threads:avatar', label: 'Profile pictures' },
    ],
  },
  { id: 'patterns', label: 'Patterns' },
  { id: 'pattern-maker', label: 'Pattern maker', tool: () => useThread.getState().setMode('patterns') },
  /* the figures filter on their own page, so the menu doesn't repeat them */
  { id: 'figures', label: 'Figures' },
];

function Menu() {
  const section = useGallery(s => s.section);
  const go = useGallery.getState().go;
  /* a collection opens beside the menu while you point at it (or tab to it), and closes when you move away */
  const [hover, setHover] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const hold = (id: string | null) => {
    if (timer.current) window.clearTimeout(timer.current);
    setHover(id);
  };
  const release = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHover(null), 180);
  };
  useEffect(() => () => void (timer.current && window.clearTimeout(timer.current)), []);
  return (
    <nav className="gl-menu" aria-label="Gallery" onKeyDown={e => e.key === 'Escape' && setHover(null)}>
      {MENU.map(m => {
        const on = section === m.id || section.startsWith(`${m.id}:`);
        const open = hover === m.id && !!m.children;
        return (
          <div
            key={m.id}
            className="gl-group"
            onMouseEnter={() => hold(m.children ? m.id : null)}
            onMouseLeave={release}
            onFocus={() => hold(m.children ? m.id : null)}
            onBlur={e => !e.currentTarget.contains(e.relatedTarget as Node | null) && release()}
          >
            <button
              className={`gl-link${on ? ' on' : ''}${open ? ' hot' : ''}`}
              onClick={() => {
                if (m.tool) m.tool();
                else go(m.id);
                setHover(null);
              }}
              aria-haspopup={m.children ? 'menu' : undefined}
              aria-expanded={m.children ? open : undefined}
              data-testid={`gl-${m.id}`}
            >
              {m.label}
              {m.children && (
                <svg className="gl-chev" width="10" height="10" viewBox="0 0 10 10" aria-hidden>
                  <path d="M3.5 2l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.4" />
                </svg>
              )}
              {m.tool && <span className="gl-out" aria-hidden>↗</span>}
            </button>
            {open && (
              <div className="gl-fly" role="menu" aria-label={m.label}>
                {m.children!.map(c => (
                  <button
                    key={c.id}
                    role="menuitem"
                    className={`gl-fly-item${section === c.id ? ' on' : ''}`}
                    onClick={() => {
                      go(c.id);
                      setHover(null);
                    }}
                    data-testid={`gl-${c.id}`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

/* ---------- opening things ---------- */

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** The gallery shows every design finished: a picture a design needs comes from the brand kit's samples. The editor starts with empty frames for your own. */
export function withSamples(p: Post): Post {
  const out = { ...p };
  if (p.visual === 'screenshot' && !p.image) out.image = sampleImage('terminal');
  if (p.visual === 'photo' && !p.image) out.image = sampleImage('soil');
  if (p.layout === 'card' && p.visual === 'screenshot' && !p.backdrop) out.backdrop = sampleImage('tower');
  return out;
}
const previewThread = (post: Post, size: CardSize): Thread => ({ kind: 'posts', ground: 'dark', size, numberText: false, numberCards: false, posts: [post] });

/** Open the post editor. Coming from the gallery counts as having started, so the editor doesn't send a first-time visitor back here. */
function toEditor() {
  const st = useThread.getState();
  if (!st.guideSeen) st.setGuideSeen(true);
  st.setMode('thread');
}

/** A new post from a template, opened in the editor: a single post, or (asked from the thread) the next post of your thread at the thread's size. */
function startPost(t: Template, size: CardSize) {
  const st = useThread.getState();
  const g = useGallery.getState();
  /* the size picked on the tile wins; a post for the thread takes the thread's size */
  const intoThread = g.target === 'thread' && !t.post.size;
  st.setCategory(intoThread ? 'thread' : 'posts');
  st.addFrom({ ...clone(t.post), size: intoThread ? null : size });
  g.setTarget('posts');
  toEditor();
}

/** A ready-made thread in place of the one you have (asked first when yours has posts). */
function startThread(id: string) {
  const starter = THREAD_STARTERS.find(s => s.id === id);
  if (!starter) return;
  const st = useThread.getState();
  const have = st.lists.thread.posts;
  if (have.length > 1 && !window.confirm(`Replace your thread (${have.length} posts) with “${starter.label}”? Yours can't be brought back.`)) return;
  st.setCategory('thread');
  const posts = starter.posts.map(x => {
    const t = TEMPLATES.find(tt => tt.id === x.from)!;
    return newPost({ ...clone(t.post), headline: x.headline, sub: x.sub, size: null, risk: null, text: `${plainOf(x.headline)}${x.sub ? ` ${x.sub}` : ''}` });
  });
  st.setPosts(posts);
  toEditor();
}

/* ---------- tiles ---------- */

/** How wide a preview is drawn, by its shape. */
const tileWidth = (size: CardSize) => (isAvatar(size) ? 150 : isBanner(size) ? (size === 'li-article' ? 360 : 460) : size === 'landscape' ? 360 : 248);

function PostTile({ post, size, label, note, onOpen, testid }: { post: Post; size: CardSize; label: string; note?: string; onOpen: () => void; testid?: string }) {
  const [hot, setHot] = useState(false);
  const thread = useMemo(() => previewThread(post, size), [post, size]);
  /* pointed at, it moves: charts grow in, drawings and patterns drift */
  const live = useMemo(() => ({ ...post, animated: true }), [post]);
  const liveThread = useMemo(() => previewThread(live, size), [live, size]);
  const width = tileWidth(size);
  return (
    <button className={`gl-tile${isAvatar(size) ? ' round' : ''}`} style={{ width }} onClick={onOpen} onMouseEnter={() => setHot(true)} onMouseLeave={() => setHot(false)} onFocus={() => setHot(true)} onBlur={() => setHot(false)} data-testid={testid}>
      <span className="gl-pic">{hot ? <CardView thread={liveThread} post={live} index={0} width={width} live /> : <CardView thread={thread} post={post} index={0} width={width} />}</span>
      <span className="gl-name">{label}</span>
      {note && <span className="gl-note">{note}</span>}
    </button>
  );
}

function Grid({ title, aside, children }: { title?: string; aside?: string; children: React.ReactNode }) {
  return (
    <section className="gl-shelf">
      {title && (
        <h3>
          {title}
          {aside && <span>{aside}</span>}
        </h3>
      )}
      <div className="gl-grid">{children}</div>
    </section>
  );
}

/* ---------- the shelves: one size at a time, every design on it different ---------- */

const SIZE_LABEL: Partial<Record<CardSize, string>> = { 'x-article': 'X article', 'li-article': 'LinkedIn article', 'x-banner': 'X', 'li-banner': 'LinkedIn' };

/** A template's preview post at a size, with sample pictures where it needs them. */
const previewOf = (t: Template, size: CardSize) => withSamples(newPost({ ...clone(t.post), id: `gl-${t.id}-${size}`, size } as Partial<Post>));

/** The templates on a shelf at a size, keeping only the first of any that are arranged alike (the same logo place, headline place and alignment, and the same kind of picture in the same place). */
export function distinctAt(shelf: Shelf, size: CardSize, measure: Measure): Template[] {
  const seen = new Set<string>();
  const out: Template[] = [];
  for (const t of TEMPLATES) {
    if (shelfOf(t) !== shelf || !sizesOf(t).includes(size)) continue;
    const post = previewOf(t, size);
    const L = layoutCard(specOf(previewThread(post, size), post, 0), measure);
    /* what the picture is counts too: a pattern behind the words, or the coin (a token's own picture) rather than a drawing */
    const coin = (post.visual === 'panel' || post.visual === 'corner') && post.figure.kind === 'library' && post.figure.id === 'coin';
    const key = `${arrangementOf(L)}|${post.visual === 'none' && post.pattern ? 'pattern' : ''}|${coin ? 'coin' : ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

function Shelf({ shelf, size, title }: { shelf: Shelf; size: CardSize; title?: string }) {
  const list = useMemo(() => distinctAt(shelf, size, measure), [shelf, size]);
  if (!list.length) return null;
  return (
    <Grid title={title}>
      {list.map(t => (
        <PostTile key={t.id} post={previewOf(t, size)} size={size} label={t.label} onOpen={() => startPost(t, size)} testid={`tpl-${t.id}`} />
      ))}
    </Grid>
  );
}

function SizeSwitch({ sizes, value, onChange }: { sizes: CardSize[]; value: CardSize; onChange: (s: CardSize) => void }) {
  return (
    <div className="gl-sizes" role="radiogroup" aria-label="Size">
      {sizes.map(s => (
        <button key={s} className={value === s ? 'on' : ''} role="radio" aria-checked={value === s} onClick={() => onChange(s)} title={CARD_SIZES[s].label} data-testid={`gl-size-${s}`}>
          {SIZE_LABEL[s] ?? CARD_SIZES[s].short}
        </button>
      ))}
    </div>
  );
}

function Posts({ shelf }: { shelf: Shelf | null }) {
  const size = useGallery(s => s.size);
  const shelves: Shelf[] = shelf ? [shelf] : ['data', 'images', 'words', 'coins'];
  return (
    <>
      <Head title={shelf ? SHELF_LABEL[shelf] : 'Posts'} tools={<SizeSwitch sizes={POST_SIZES} value={size} onChange={s => useGallery.getState().setSize(s)} />} />
      {shelves.map(s => (
        <Shelf key={s} shelf={s} size={size} title={shelf ? undefined : SHELF_LABEL[s]} />
      ))}
    </>
  );
}

/** The ready-made threads, one to a row: its name and what it is for on the left, its posts in order on the right, all at one size. */
function ThreadRows() {
  return (
    <div className="gl-rows">
      {THREAD_STARTERS.map(s => (
        <button key={s.id} className="gl-row" onClick={() => startThread(s.id)} data-testid={`thread-${s.id}`}>
          <span className="gl-row-text">
            <span className="gl-name">{s.label}</span>
            <span className="gl-row-note">{s.note}</span>
            <span className="gl-row-n">{s.posts.length} posts</span>
          </span>
          <span className="gl-strip">
            {s.posts.map((x, i) => {
              const t = TEMPLATES.find(tt => tt.id === x.from)!;
              const post = withSamples(newPost({ ...clone(t.post), id: `gl-${s.id}-${i}`, headline: x.headline, sub: x.sub, size: 'landscape' } as Partial<Post>));
              return (
                <span key={i} className="gl-strip-cell">
                  <CardView thread={previewThread(post, 'landscape')} post={post} index={0} width={220} fluid />
                </span>
              );
            })}
          </span>
        </button>
      ))}
    </div>
  );
}

type ThreadPart = 'all' | 'ready' | 'banner' | 'avatar';
const THREAD_PARTS: { id: ThreadPart; label: string; note: string }[] = [
  { id: 'all', label: 'All', note: '' },
  { id: 'ready', label: 'Threads', note: 'Start from a whole thread: every post stays yours to change.' },
  { id: 'banner', label: 'Profile headers', note: 'The wide picture at the top of your profile: the title only.' },
  { id: 'avatar', label: 'Profile pictures', note: 'The Strike mark on each of its grounds.' },
];

/** Threads and profiles, filtered from the top: threads, profile headers (for X or LinkedIn) and profile pictures. */
function Threads({ part }: { part: string | null }) {
  const filter: ThreadPart = part === 'ready' || part === 'banner' || part === 'avatar' ? part : 'all';
  const headerSize = useGallery(s => s.headerSize);
  const headers = useMemo(() => distinctAt('banner', headerSize, measure).length, [headerSize]);
  const pictures = useMemo(() => distinctAt('avatar', 'avatar', measure).length, []);
  const count: Record<ThreadPart, number> = { all: THREAD_STARTERS.length + headers + pictures, ready: THREAD_STARTERS.length, banner: headers, avatar: pictures };
  const show = (p: ThreadPart) => filter === 'all' || filter === p;
  /* in the list of everything, each part has its heading and a line on what it is for; filtered, the chip says it */
  const head = (p: ThreadPart) => {
    const it = THREAD_PARTS.find(x => x.id === p)!;
    return filter === 'all' ? (
      <h3>
        {it.label}
        <span>{it.note}</span>
      </h3>
    ) : (
      <p className="gl-partnote">{it.note}</p>
    );
  };
  return (
    <>
      <Head title="Threads and profiles" />
      <div className="gl-filter">
        <div className="gl-chips" role="radiogroup" aria-label="Show">
          {THREAD_PARTS.map(c => (
            <button
              key={c.id}
              className={filter === c.id ? 'on' : ''}
              role="radio"
              aria-checked={filter === c.id}
              onClick={() => useGallery.getState().go(c.id === 'all' ? 'threads' : `threads:${c.id}`)}
              data-testid={`th-filter-${c.id}`}
            >
              {c.label}
              <span className="n">{count[c.id]}</span>
            </button>
          ))}
        </div>
        {show('banner') && (
          <div className="gl-platform">
            <span>Headers for</span>
            <SizeSwitch sizes={['x-banner', 'li-banner']} value={headerSize} onChange={s => useGallery.getState().setHeaderSize(s)} />
          </div>
        )}
      </div>
      {show('ready') && (
        <section className="gl-shelf">
          {head('ready')}
          <ThreadRows />
        </section>
      )}
      {show('banner') && (
        <section className="gl-shelf">
          {head('banner')}
          <div className="gl-grid gl-two">
            {distinctAt('banner', headerSize, measure).map(t => (
              <PostTile key={t.id} post={previewOf(t, headerSize)} size={headerSize} label={t.label} onOpen={() => startPost(t, headerSize)} testid={`tpl-${t.id}`} />
            ))}
          </div>
        </section>
      )}
      {show('avatar') && (
        <section className="gl-shelf">
          {head('avatar')}
          <div className="gl-grid">
            {distinctAt('avatar', 'avatar', measure).map(t => (
              <PostTile key={t.id} post={previewOf(t, 'avatar')} size="avatar" label={t.label} note={t.note} onOpen={() => startPost(t, 'avatar')} testid={`tpl-${t.id}`} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function PatternTile({ id, label }: { id: string; label: string }) {
  const [hot, setHot] = useState(false);
  const spec = useMemo(() => presetSpec(id), [id]);
  return (
    <button
      className="gl-tile"
      style={{ width: 248 }}
      onClick={() => {
        usePattern.getState().applyPreset(id);
        useThread.getState().setMode('patterns');
      }}
      onMouseEnter={() => setHot(true)}
      onMouseLeave={() => setHot(false)}
      data-testid={`gl-pattern-${id}`}
    >
      <span className="gl-pic">
        <PatternCanvas spec={spec} ground="dark" W={1200} H={1500} width={248} map={null} playing={hot} preview />
      </span>
      <span className="gl-name">{label}</span>
    </button>
  );
}

function Patterns() {
  return (
    <>
      <Head title="Patterns" tools={<button className="btn soft small" onClick={() => useThread.getState().setMode('patterns')}>Open the pattern maker</button>} />
      <Grid>
        {PRESETS.map(p => (
          <PatternTile key={p.id} id={p.id} label={p.label} />
        ))}
      </Grid>
    </>
  );
}

function LibTile({ id, title }: { id: string; title: string }) {
  const url = useLibraryThumb(id);
  return (
    <button
      className="gl-tile"
      style={{ width: 200 }}
      onClick={() => {
        useStore.getState().openLibrary(id);
        useThread.getState().setMode('figures');
      }}
      data-testid={`gl-fig-${id}`}
    >
      <span className="gl-pic gl-fig">{url ? <img src={url} alt="" /> : null}</span>
      <span className="gl-name">{title}</span>
    </button>
  );
}

function SceneTile({ sc, note }: { sc: Scene; note?: string }) {
  const url = useSceneThumb(sc);
  return (
    <button
      className="gl-tile"
      style={{ width: 200 }}
      onClick={() => {
        useStore.getState().setActive(sc.id);
        useThread.getState().setMode('figures');
      }}
      data-testid={`gl-scene-${sc.id}`}
    >
      <span className="gl-pic gl-fig">{url ? <img src={url} alt="" /> : null}</span>
      <span className="gl-name">{sc.name}</span>
      {note && <span className="gl-note">{note}</span>}
    </button>
  );
}

/** The figures, filtered from the top: all of the library by category, your own, or one category; and a search across names and tags. */
function Figures({ cat }: { cat: string | null }) {
  const scenes = useStore(s => s.scenes);
  const [filter, setFilter] = useState<string>(cat ?? 'all');
  const [q, setQ] = useState('');
  useEffect(() => setFilter(cat ?? 'all'), [cat]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (text: string) => words.every(w => text.toLowerCase().includes(w));
  const mine = [...scenes].sort((a, b) => a.name.localeCompare(b.name)).filter(sc => hit(sc.name));
  const chips = [{ id: 'all', label: 'All' }, ...CATEGORIES.map(c => ({ id: c.id as string, label: c.label })), { id: 'mine', label: 'My figures' }];
  const cats = filter === 'all' ? CATEGORIES : CATEGORIES.filter(c => c.id === filter);
  const shown = (c: (typeof CATEGORIES)[number]) => LIBRARY.filter(it => it.category === c.id && hit(`${it.title} ${it.tags.join(' ')}`));
  const none = filter === 'mine' ? !mine.length : cats.every(c => !shown(c).length);
  return (
    <>
      <Head title="Figures" />
      <div className="gl-filter">
        <div className="gl-chips" role="radiogroup" aria-label="Show">
          {chips.map(c => (
            <button key={c.id} className={filter === c.id ? 'on' : ''} role="radio" aria-checked={filter === c.id} onClick={() => setFilter(c.id)} data-testid={`fig-filter-${c.id}`}>
              {c.label}
              <span className="n">{c.id === 'all' ? LIBRARY.length : c.id === 'mine' ? scenes.length : LIBRARY.filter(it => it.category === c.id).length}</span>
            </button>
          ))}
        </div>
        <input className="text gl-search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search: globe, margin, chart…" aria-label="Search the figures" data-testid="fig-search" />
      </div>
      {filter === 'mine' ? (
        <Grid>
          {mine.map(sc => (
            <SceneTile key={sc.id} sc={sc} />
          ))}
        </Grid>
      ) : (
        cats.map(c => {
          const list = shown(c);
          return list.length ? (
            <Grid key={c.id} title={filter === 'all' ? c.label : undefined}>
              {list.map(it => (
                <LibTile key={it.id} id={it.id} title={it.title} />
              ))}
            </Grid>
          ) : null;
        })
      )}
      {none && <p className="gl-none">No figures match “{q}”.</p>}
    </>
  );
}

/* ---------- Recent ---------- */

function RecentTile({ item }: { item: RecentItem }) {
  const lists = useThread(s => s.lists);
  const current = useThread(s => s.thread);
  const category = useThread(s => s.category);
  const scenes = useStore(s => s.scenes);
  const spec = usePattern(s => s.spec);
  const ground = usePattern(s => s.ground);
  const when = ago(item.at);
  const posts = category === 'posts' ? current : lists.posts;
  const thread = category === 'thread' ? current : lists.thread;
  if (item.kind === 'post') {
    const p = posts.posts.find(x => x.id === item.id);
    if (!p) return null;
    const size = p.size ?? posts.size;
    return (
      <PostTile
        post={p}
        size={size}
        label={plainOf(p.headline) || 'Untitled post'}
        note={when}
        onOpen={() => {
          const st = useThread.getState();
          st.setCategory('posts');
          st.select(p.id);
          toEditor();
        }}
        testid={`recent-post-${p.id}`}
      />
    );
  }
  if (item.kind === 'thread') {
    const p = thread.posts[0];
    if (!p) return null;
    return (
      <PostTile
        post={p}
        size={p.size ?? thread.size}
        label={`Your thread · ${thread.posts.length} ${thread.posts.length === 1 ? 'post' : 'posts'}`}
        note={when}
        onOpen={() => {
          const st = useThread.getState();
          st.setCategory('thread');
          toEditor();
        }}
        testid="recent-thread"
      />
    );
  }
  if (item.kind === 'figure') {
    const sc = scenes.find(s => s.id === item.id);
    return sc ? <SceneTile sc={sc} note={when} /> : null;
  }
  return (
    <button className="gl-tile" style={{ width: 248 }} onClick={() => useThread.getState().setMode('patterns')} data-testid="recent-pattern">
      <span className="gl-pic">
        <PatternCanvas spec={spec} ground={ground === 'none' ? 'dark' : ground} W={1200} H={1500} width={248} map={null} />
      </span>
      <span className="gl-name">Your pattern</span>
      {when && <span className="gl-note">{when}</span>}
    </button>
  );
}

function Recent() {
  const items = useRecent(s => s.items);
  return (
    <>
      <Head title="Recent" />
      {items.length ? (
        <div className="gl-grid">
          {items.map(it => (
            <RecentTile key={`${it.kind}:${it.id}`} item={it} />
          ))}
        </div>
      ) : (
        <div className="gl-empty">
          <p>Nothing yet. What you make shows here, newest first.</p>
          <button className="btn primary" onClick={() => useGallery.getState().go('posts')}>
            Make a post
          </button>
        </div>
      )}
    </>
  );
}

/* ---------- the page ---------- */

function Head({ title, tools }: { title: string; tools?: React.ReactNode }) {
  return (
    <div className="gl-head">
      <h2>{title}</h2>
      {tools}
    </div>
  );
}

export function Gallery() {
  const section = useGallery(s => s.section);
  const target = useGallery(s => s.target);
  const [root, part] = section.split(':') as [string, string | undefined];
  return (
    <div className="gl" data-testid="gallery">
      <Menu />
      <main className="gl-main">
        {target === 'thread' && (
          <div className="gl-picking" role="status">
            Pick a design to add to your thread.
            <button
              className="btn soft small"
              onClick={() => {
                useGallery.getState().setTarget('posts');
                useThread.getState().setCategory('thread');
                useThread.getState().setMode('thread');
              }}
            >
              Cancel
            </button>
          </div>
        )}
        {root === 'recent' && <Recent />}
        {root === 'posts' && <Posts shelf={(part as Shelf) ?? null} />}
        {root === 'threads' && <Threads part={part ?? null} />}
        {root === 'patterns' && <Patterns />}
        {root === 'figures' && <Figures cat={part ?? null} />}
      </main>
    </div>
  );
}
