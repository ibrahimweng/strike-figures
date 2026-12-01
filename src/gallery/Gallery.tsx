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
import { CARD_SIZES, type CardSize, isAvatar, isBanner, SIZE_ORDER } from '../social/layout';
import { newPost, useThread } from '../social/store';
import { type Shelf, shelfOf, type Template, TEMPLATES, THREAD_STARTERS } from '../social/templates';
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
  size: CardSize;
  /** where a picked design goes: a new single post, or the end of your thread */
  target: 'posts' | 'thread';
  go: (section: SectionId) => void;
  setSize: (size: CardSize) => void;
  setTarget: (target: 'posts' | 'thread') => void;
}
const KEY = 'strike-figures:gallery';
function loadView(): Pick<GalleryState, 'section' | 'size'> {
  const base = { section: 'recent', size: 'portrait' as CardSize };
  try {
    const raw = localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<typeof base>) : {};
    return { section: typeof v.section === 'string' ? v.section : base.section, size: v.size && SIZE_ORDER.includes(v.size) ? v.size : base.size };
  } catch {
    return base;
  }
}
export const useGallery = create<GalleryState>(set => ({
  ...loadView(),
  target: 'posts',
  go: section => set({ section }),
  setSize: size => set({ size }),
  setTarget: target => set({ target }),
}));
useGallery.subscribe(st => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ section: st.section, size: st.size }));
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

const SHELF_LABEL: Record<Shelf, string> = { data: 'Data', images: 'Images', words: 'Words only', coins: 'Coins', article: 'Article headers', banner: 'Profile headers', avatar: 'Profile pictures' };

const MENU: MenuItem[] = [
  { id: 'recent', label: 'Recent' },
  { id: 'posts', label: 'Posts', children: (['data', 'images', 'words', 'coins'] as const).map(s => ({ id: `posts:${s}`, label: SHELF_LABEL[s] })) },
  {
    id: 'threads',
    label: 'Threads and profiles',
    children: [
      { id: 'threads:ready', label: 'Ready-made threads' },
      { id: 'threads:article', label: 'Article headers' },
      { id: 'threads:banner', label: 'Profile headers' },
      { id: 'threads:avatar', label: 'Profile pictures' },
    ],
  },
  { id: 'patterns', label: 'Patterns' },
  { id: 'pattern-maker', label: 'Pattern maker', tool: () => useThread.getState().setMode('patterns') },
  { id: 'figures', label: 'Figures', children: [...CATEGORIES.map(c => ({ id: `figures:${c.id}`, label: c.label })), { id: 'figures:mine', label: 'My figures' }] },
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
  const intoThread = g.target === 'thread' && !t.post.size;
  st.setCategory(intoThread ? 'thread' : 'posts');
  st.addFrom({ ...clone(t.post), size: intoThread ? null : (t.post.size ?? size) });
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
const tileWidth = (size: CardSize) => (isAvatar(size) ? 200 : isBanner(size) ? 520 : size === 'landscape' ? 360 : 248);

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

function TemplateShelf({ shelf, title, aside, size, only }: { shelf: Shelf; title?: string; aside?: string; size: CardSize; only?: (t: Template) => boolean }) {
  const list = TEMPLATES.filter(t => shelfOf(t) === shelf && (!only || only(t)));
  return (
    <Grid title={title} aside={aside}>
      {list.map(t => {
        const s = t.post.size ?? size;
        const post = withSamples(newPost({ ...clone(t.post), id: `gl-${t.id}`, size: s } as Partial<Post>));
        return <PostTile key={t.id} post={post} size={s} label={t.label} onOpen={() => startPost(t, size)} testid={`tpl-${t.id}`} />;
      })}
    </Grid>
  );
}

function SizeSwitch() {
  const size = useGallery(s => s.size);
  return (
    <div className="gl-sizes" role="radiogroup" aria-label="Size">
      {SIZE_ORDER.map(s => (
        <button key={s} className={size === s ? 'on' : ''} role="radio" aria-checked={size === s} onClick={() => useGallery.getState().setSize(s)} title={CARD_SIZES[s].label} data-testid={`gl-size-${s}`}>
          {CARD_SIZES[s].short}
        </button>
      ))}
    </div>
  );
}

/* ---------- the shelves ---------- */

function Posts({ shelf }: { shelf: Shelf | null }) {
  const size = useGallery(s => s.size);
  const shelves: Shelf[] = shelf ? [shelf] : ['data', 'images', 'words', 'coins'];
  return (
    <>
      <Head title={shelf ? SHELF_LABEL[shelf] : 'Posts'} tools={<SizeSwitch />} />
      {shelves.map(s => (
        <TemplateShelf key={s} shelf={s} title={shelf ? undefined : SHELF_LABEL[s]} size={size} />
      ))}
    </>
  );
}

function ReadyThreads() {
  return (
    <Grid>
      {THREAD_STARTERS.map(s => (
        <button key={s.id} className="gl-tile gl-thread" onClick={() => startThread(s.id)} data-testid={`thread-${s.id}`}>
          <span className="gl-strip">
            {s.posts.map((x, i) => {
              const t = TEMPLATES.find(tt => tt.id === x.from)!;
              const post = withSamples(newPost({ ...clone(t.post), id: `gl-${s.id}-${i}`, headline: x.headline, sub: x.sub, size: 'landscape' } as Partial<Post>));
              return <CardView key={i} thread={previewThread(post, 'landscape')} post={post} index={0} width={170} />;
            })}
          </span>
          <span className="gl-name">{s.label}</span>
          <span className="gl-note">{s.posts.length} posts</span>
        </button>
      ))}
    </Grid>
  );
}

function Threads({ part }: { part: string | null }) {
  const show = (p: string) => !part || part === p;
  return (
    <>
      <Head title={part === 'ready' ? 'Ready-made threads' : part === 'article' ? 'Article headers' : part === 'banner' ? 'Profile headers' : part === 'avatar' ? 'Profile pictures' : 'Threads and profiles'} />
      {show('ready') && (
        <>
          {!part && <h3 className="gl-h">Ready-made threads</h3>}
          <ReadyThreads />
        </>
      )}
      {show('article') && (
        <>
          <TemplateShelf shelf="article" title="X article header" aside="1500 × 600" size="x-article" only={t => t.post.size === 'x-article'} />
          <TemplateShelf shelf="article" title="LinkedIn article cover" aside="16:9" size="landscape" only={t => t.post.size !== 'x-article'} />
        </>
      )}
      {show('banner') && (
        <>
          <TemplateShelf shelf="banner" title="X profile header" aside="1500 × 500" size="x-banner" only={t => t.post.size === 'x-banner'} />
          <TemplateShelf shelf="banner" title="LinkedIn profile header" aside="1584 × 396" size="li-banner" only={t => t.post.size === 'li-banner'} />
        </>
      )}
      {show('avatar') && <TemplateShelf shelf="avatar" title="Profile picture" aside="X and LinkedIn · 800 × 800" size="avatar" />}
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

function Figures({ cat }: { cat: string | null }) {
  const scenes = useStore(s => s.scenes);
  const cats = cat && cat !== 'mine' ? CATEGORIES.filter(c => c.id === cat) : cat ? [] : CATEGORIES;
  return (
    <>
      <Head title={cat === 'mine' ? 'My figures' : cat ? (CATEGORIES.find(c => c.id === cat)?.label ?? 'Figures') : 'Figures'} />
      {(cat === 'mine' || !cat) && (
        <Grid title={cat ? undefined : 'My figures'}>
          {scenes.map(sc => (
            <SceneTile key={sc.id} sc={sc} />
          ))}
        </Grid>
      )}
      {cats.map(c => (
        <Grid key={c.id} title={cat ? undefined : c.label}>
          {LIBRARY.filter(it => it.category === c.id).map(it => (
            <LibTile key={it.id} id={it.id} title={it.title} />
          ))}
        </Grid>
      ))}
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
