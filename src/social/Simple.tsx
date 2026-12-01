/* The simple way in, for people who don't design: type a headline and pick
   a finished look; click the words or the picture on the card to change
   them in the panel; try another look; a few tips in a badge; a short tour
   that points at the real controls. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { presetSpec } from '../pattern/spec';
import type { Advice } from './advice';
import { CARD_SIZES, type CardLayout, type CardSize, layoutCard, type PostLayout, type Rect } from './layout';
import { measure, specOf } from './render';
import { newPost, SIZE_OPTIONS, useThread } from './store';
import { TEMPLATES } from './templates';
import { plainOf } from './text';
import { CardView, Suggestions } from './ThreadTool';
import type { Post, Thread } from './types';

const set = (id: string, patch: Partial<Post>) => useThread.getState().updatePost(id, patch);

/* ---------- start: type the headline, pick a look ---------- */

export function StartDialog({ thread, onClose, first }: { thread: Thread; onClose: () => void; first: boolean }) {
  const [headline, setHeadline] = useState('');
  const [sub, setSub] = useState('');
  const [size, setSize] = useState<CardSize>(thread.size);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  /* each look, with the words typed so far (debounced so the previews don't redraw on every key) */
  const [words, setWords] = useState({ headline: '', sub: '' });
  useEffect(() => {
    const t = setTimeout(() => setWords({ headline, sub }), 250);
    return () => clearTimeout(t);
  }, [headline, sub]);
  const looks = useMemo(
    () =>
      TEMPLATES.map(t => {
        const post = newPost({
          ...(JSON.parse(JSON.stringify(t.post)) as Partial<Post>),
          size,
          ...(words.headline.trim() ? { headline: words.headline.trim() } : {}),
          ...(words.sub.trim() ? { sub: words.sub.trim() } : {}),
        });
        return {
          t,
          post,
          thread: { ...thread, kind: 'posts' as const, posts: [post] },
        };
      }),
    [thread, size, words],
  );
  const pick = (p: Post) => {
    const { id: _id, ...rest } = p;
    useThread.getState().addFrom({ ...rest, text: plainOf(p.headline) });
    onClose();
  };
  return (
    <div className="scrim" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="tp-picker tp-start" role="dialog" aria-label="Start a post" data-testid="start">
        <div className="tp-start-top">
          <h2>{first ? 'Make your first post' : 'Start a post'}</h2>
          <button className="btn small soft" onClick={onClose} data-testid="start-close">
            {first ? 'Skip' : 'Close'}
          </button>
        </div>
        <label className="tp-start-ask">
          <span>What’s your headline?</span>
          <input ref={input} className="text tp-start-input" value={headline} onChange={e => setHeadline(e.target.value)} placeholder="Options on every market, every hour." data-testid="start-headline" />
          <span className="tp-faint">3–8 words read best. Then pick a look below.</span>
        </label>
        <label className="tp-start-ask tp-start-sub">
          <span>
            A line under it <span className="tp-faint">(optional)</span>
          </span>
          <input className="text" value={sub} onChange={e => setSub(e.target.value)} placeholder="One sentence: what it means, or where a number comes from" data-testid="start-sub" />
        </label>
        <div className="tp-start-sizes">
          <span className="tp-faint">Size</span>
          {SIZE_OPTIONS.map(o => (
            <button key={o.value} className={`chip${size === o.value ? ' on' : ''}`} onClick={() => setSize(o.value)} data-testid={`start-size-${o.value}`}>
              <SizeIcon size={o.value} /> {o.short}
            </button>
          ))}
        </div>
        <div className="tp-templates-grid tp-start-grid">
          {looks.map(({ t, post, thread: th }) => (
            <button key={t.id} className="tp-template" onClick={() => pick(post)} data-testid={`look-${t.id}`} title={t.note}>
              <span
                className="tp-template-pic"
                style={{
                  aspectRatio: `${CARD_SIZES[size].width} / ${CARD_SIZES[size].height}`,
                }}
              >
                <CardView thread={th} post={post} index={0} width={220} fluid />
              </span>
              <span className="tp-template-name">
                {t.label}
                {t.ref && <span className="tp-faint"> · brand book {t.ref}</span>}
              </span>
              <span className="tp-faint">{t.note}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export const SizeIcon = ({ size }: { size: CardSize }) => {
  const { width, height } = CARD_SIZES[size];
  const k = 12 / Math.max(width, height);
  return (
    <svg width={14} height={14} viewBox="0 0 14 14" aria-hidden>
      <rect x={7 - (width * k) / 2} y={7 - (height * k) / 2} width={width * k} height={height * k} rx={1.5} fill="none" stroke="currentColor" strokeWidth={1.2} />
    </svg>
  );
};

/* ---------- the style bar under the card ---------- */

export type Pic = 'lines' | 'dots' | 'chart' | 'screenshot' | 'photo' | 'none';
export const PICS: { value: Pic; label: string; title: string }[] = [
  { value: 'lines', label: 'Drawing', title: 'An illustration in lines' },
  {
    value: 'dots',
    label: 'Dots',
    title: 'The illustration redrawn as halftone dots',
  },
  {
    value: 'chart',
    label: 'Data',
    title: 'A chart or diagram from your numbers',
  },
  {
    value: 'screenshot',
    label: 'Screenshot',
    title: 'Your analytics, framed as they are',
  },
  { value: 'photo', label: 'Photo', title: 'A photo filling the card' },
  { value: 'none', label: 'Words', title: 'The words alone' },
];
export const picOf = (p: Post): Pic => (p.visual === 'panel' || p.visual === 'corner' ? (p.figureStyle === 'dots' ? 'dots' : 'lines') : p.visual);

/** The looks "Try another look" moves through: the poster system's layouts, alignments and patterns, always on black. */
export function looksFor(post: Post): Partial<Post>[] {
  const spreads = post.visual === 'chart' && ['network', 'burst', 'layers', 'timeline'].includes(post.chart.kind);
  const layouts: PostLayout[] = post.visual === 'none' || post.visual === 'photo' ? ['quiet', 'poster'] : spreads ? ['poster', 'quiet', 'product'] : ['poster', 'product'];
  const patterns = post.visual === 'none' ? [null, 'soft-wave', 'rings', 'cube'] : [null, 'rings'];
  const out: Partial<Post>[] = [];
  for (const layout of layouts)
    for (const side of layout === 'product' ? (['left'] as const) : (['left', 'right'] as const))
      for (const pat of patterns)
        out.push({
          layout,
          side,
          ground: 'dark',
          pattern: pat ? presetSpec(pat) : null,
        });
  /* a fixed shuffle, so pressing again always moves on to something different */
  return out
    .map((l, i) => ({ l, k: Math.sin(i * 12.9898 + 78.233) * 43758.5453 }))
    .sort((a, b) => (a.k % 1) - (b.k % 1))
    .map(x => x.l);
}

/** One button: another layout, alignment or pattern that suits the post, always balanced and on black. */
export function AnotherLook({ thread, post, index }: { thread: Thread; post: Post; index: number }) {
  const [turn, setTurn] = useState(0);
  const another = () => {
    const looks = looksFor(post);
    for (let i = 0; i < looks.length; i++) {
      const look = looks[(turn + i) % looks.length]!;
      const same = look.layout === post.layout && look.side === post.side && !!look.pattern === !!post.pattern && look.pattern?.kind === post.pattern?.kind;
      if (same) continue;
      const L = layoutCard(specOf(thread, { ...post, ...look }, index), measure);
      if (L.overflow) continue;
      setTurn((turn + i + 1) % looks.length);
      set(post.id, look);
      return;
    }
  };
  return (
    <button className="btn soft" onClick={another} title="Another layout or pattern that suits this post" data-testid="another-look">
      ↻ Try another look
    </button>
  );
}

/* ---------- click on the card to change it ---------- */

const union = (rs: Rect[]): Rect | null => {
  if (!rs.length) return null;
  const x0 = Math.min(...rs.map(r => r.x));
  const y0 = Math.min(...rs.map(r => r.y));
  const x1 = Math.max(...rs.map(r => r.x + r.w));
  const y1 = Math.max(...rs.map(r => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

function wordsRect(L: CardLayout): Rect | null {
  const rs: Rect[] = [];
  for (const b of [L.eyebrow, L.headline, L.big, L.sub]) {
    if (!b) continue;
    for (const l of b.lines) {
      const w = l.line.width;
      const x = b.align === 'right' ? b.x - w : b.align === 'center' ? b.x - w / 2 : b.x;
      rs.push({
        x,
        y: l.baseline - 0.75 * b.font.size,
        w,
        h: b.font.size * 0.95,
      });
    }
  }
  return union(rs);
}

function pictureRect(L: CardLayout): Rect | null {
  const r = L.panel ?? L.frame ?? L.chartArea ?? L.figureClip;
  if (!r) return null;
  const x = Math.max(0, r.x);
  const y = Math.max(0, r.y);
  return {
    x,
    y,
    w: Math.min(L.width, r.x + r.w) - x,
    h: Math.min(L.height, r.y + r.h) - y,
  };
}

const blockRects = (b: CardLayout['headline']): Rect[] =>
  (b?.lines ?? []).map(l => {
    const w = l.line.width;
    return {
      x: b!.align === 'right' ? b!.x - w : b!.align === 'center' ? b!.x - w / 2 : b!.x,
      y: l.baseline - 0.8 * b!.font.size,
      w,
      h: b!.font.size * 1.05,
    };
  });
const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Where a line under the headline would go, clear of everything on the card now: where the layout would put one, or else just under the headline. */
function ghostLine(thread: Thread, post: Post, index: number, L: CardLayout, scale: number): Rect | null {
  const head = L.headline;
  const last = head?.lines.at(-1);
  if (!head || !last) return null;
  const busy = [L.eyebrow, L.headline, L.big, L.number, L.risk, L.details].flatMap(blockRects);
  /* the button's size on screen, in card units */
  const h = 26 / scale;
  const w = 220 / scale;
  const inCard = (r: Rect) => r.x >= 0 && r.y >= 0 && r.x + r.w <= L.width && r.y + r.h <= L.height;
  const x = head.align === 'center' ? head.x - w / 2 : head.align === 'right' ? head.x - w : head.x;
  const would = layoutCard(
    specOf(
      thread,
      {
        ...post,
        sub: 'One sentence on what it means, or where a number comes from.',
      },
      index,
    ),
    measure,
  ).sub?.lines[0];
  const tries: Rect[] = [];
  if (would) tries.push({ x, y: would.baseline - 0.9 * (L.sub?.font.size ?? 30), w, h });
  tries.push({ x, y: last.baseline + head.font.size * 0.3, w, h });
  tries.push({ x, y: (blockRects(head)[0]?.y ?? 0) - h - 8, w, h });
  return tries.find(r => inCard(r) && !busy.some(b => hits(r, b))) ?? null;
}

/** Bring a field in the panel into view, flash it, and put the cursor in it. */
export function focusField(selector: string) {
  const el = document.querySelector(selector) as HTMLElement | null;
  if (!el) return;
  const sec = el.closest('.section');
  if (sec?.classList.contains('closed')) (sec.querySelector('.title') as HTMLElement | null)?.click();
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const box = (el.closest('[data-sec]') as HTMLElement | null) ?? el;
  box.classList.add('tp-flash');
  setTimeout(() => box.classList.remove('tp-flash'), 1200);
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) setTimeout(() => el.focus({ preventScroll: true }), 250);
}

/** Click on the card to change it: the words, the line under them, or the picture open in the panel. Nothing here is drawn on the poster itself. */
export function CardEdit({ thread, post, index, layout, scale }: { thread: Thread; post: Post; index: number; layout: CardLayout | null; scale: number }) {
  const ghost = useMemo(() => (layout && !post.sub.trim() ? ghostLine(thread, post, index, layout, scale) : null), [thread, post, index, layout, scale]);
  if (!layout) return null;
  const W = wordsRect(layout);
  const P = pictureRect(layout);
  const box = (r: Rect, pad = 10) => ({
    left: (r.x - pad) * scale,
    top: (r.y - pad) * scale,
    width: (r.w + 2 * pad) * scale,
    height: (r.h + 2 * pad) * scale,
  });
  return (
    <>
      {W && (
        <button className="tp-hot" style={box(W)} onClick={() => focusField('[data-testid=headline]')} data-testid="edit-words" aria-label="Change the headline">
          <span className="tp-hot-tag">Click to change the headline</span>
        </button>
      )}
      {ghost && (
        <button className="tp-addline" style={{ left: ghost.x * scale, top: ghost.y * scale }} onClick={() => focusField('[data-testid=sub]')} data-testid="add-line">
          + Add a line under the headline
        </button>
      )}
      {P && (
        <button className="tp-hot pic" style={{ ...box(P, 0), pointerEvents: 'none' }} aria-hidden tabIndex={-1}>
          <span className="tp-hot-chip" style={{ pointerEvents: 'auto' }} onClick={() => focusField('[data-sec=picture] .tp-picseg')} data-testid="edit-picture">
            Change the picture
          </span>
        </button>
      )}
    </>
  );
}

/* ---------- tips, in a badge on the card ---------- */

export function TipsBadge({ post, list, onUpload }: { post: Post; list: Advice[]; onUpload: () => void }) {
  const [open, setOpen] = useState(false);
  const tips = useThread(s => s.tips);
  if (!tips || !list.length) return null;
  const fixes = list.filter(a => a.level === 'fix').length;
  return (
    <div className="tp-tipsbadge">
      <button className={`tp-badge-btn${fixes ? ' fix' : ''}`} onClick={() => setOpen(!open)} data-testid="tips-badge" title="Suggestions: what could read better or break a brand rule">
        <span className="dot" /> {list.length} {list.length === 1 ? 'tip' : 'tips'}
      </button>
      {open && (
        <div className="tp-pop tp-tips-pop" data-testid="tips-pop">
          <Suggestions post={post} list={list} onUpload={onUpload} />
        </div>
      )}
    </div>
  );
}

/* ---------- the tour ---------- */

const TOUR: { target: string; title: string; text: string }[] = [
  {
    target: '[data-testid=edit-words]',
    title: 'Your words',
    text: 'Click the headline on the card: the panel opens on it. The line under it is right below.',
  },
  {
    target: '[data-sec=picture]',
    title: 'Picture',
    text: 'Pick the picture: a drawing, your numbers as a chart, a screenshot, or the words alone.',
  },
  {
    target: '[data-testid=another-look]',
    title: 'Another look',
    text: 'Try another look: a different layout or pattern, still on brand.',
  },
  {
    target: '[data-testid=download]',
    title: 'Download',
    text: 'Download it, then post it. Try another look any time.',
  },
];

export function Tour() {
  const step = useThread(s => s.tour);
  const { setTour } = useThread.getState();
  const [pos, setPos] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const cur = step < TOUR.length ? TOUR[step] : null;
  useLayoutEffect(() => {
    if (!cur) return;
    let raf = 0;
    const find = () => {
      const el = document.querySelector(cur.target) as HTMLElement | null;
      if (el) {
        const r = el.getBoundingClientRect();
        setPos(p => (p && p.x === r.x && p.y === r.y && p.w === r.width && p.h === r.height ? p : { x: r.x, y: r.y, w: r.width, h: r.height }));
      } else setPos(null);
      raf = requestAnimationFrame(find);
    };
    find();
    /* doing the step moves the tour on */
    const onClick = (e: MouseEvent) => {
      const el = document.querySelector(cur.target);
      if (el && e.target instanceof Node && el.contains(e.target)) setTimeout(() => useThread.getState().setTour(step + 1), 150);
    };
    window.addEventListener('click', onClick, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('click', onClick, true);
    };
  }, [cur, step]);
  if (!cur || !pos) return null;
  const below = pos.y + pos.h + 170 < window.innerHeight;
  const left = Math.min(window.innerWidth - 300, Math.max(12, pos.x + pos.w / 2 - 140));
  return (
    <>
      <span
        className="tp-tour-ring"
        style={{
          left: pos.x - 6,
          top: pos.y - 6,
          width: pos.w + 12,
          height: pos.h + 12,
        }}
      />
      <div className="tp-tour" style={below ? { left, top: pos.y + pos.h + 14 } : { left, top: pos.y - 14, transform: 'translateY(-100%)' }} role="dialog" aria-label="Tour" data-testid="tour">
        <span className="tp-tour-step">
          {step + 1} of {TOUR.length} · {cur.title}
        </span>
        <p>{cur.text}</p>
        <div className="tp-tour-foot">
          <button className="tp-link" onClick={() => setTour(TOUR.length)} data-testid="tour-skip">
            Skip the tour
          </button>
          <button className="btn small primary" onClick={() => setTour(step + 1)} data-testid="tour-next">
            {step + 1 < TOUR.length ? 'Next' : 'Done'}
          </button>
        </div>
      </div>
    </>
  );
}
