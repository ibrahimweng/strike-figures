/* The simple way in, for people who don't design: type a headline and pick
   a finished look; change the background, the picture and the pattern from
   one bar under the card; click the words or the picture on the card to
   change them; a few tips in a badge; a short tour that points at the real
   controls. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { presetSpec } from '../pattern/spec';
import type { Advice } from './advice';
import { CHART_KINDS, type ChartKind, exampleChart } from './chart';
import { CARD_SIZES, type CardLayout, type CardSize, layoutCard, type PostLayout, type Rect } from './layout';
import { Picker } from './Picker';
import { canMove, measure, specOf } from './render';
import { GROUND_OPTIONS, newPost, SIZE_OPTIONS, useThread } from './store';
import { TEMPLATES } from './templates';
import { plainOf } from './text';
import { hasIcon, resolveFigure } from './figure';
import { CardView, IconField, Suggestions } from './ThreadTool';
import { blackOnly, groundOfPost, type Post, sizeOfPost, type Thread } from './types';

const set = (id: string, patch: Partial<Post>) => useThread.getState().updatePost(id, patch);

/* ---------- start: type the headline, pick a look ---------- */

export function StartDialog({ thread, onClose, first }: { thread: Thread; onClose: () => void; first: boolean }) {
  const [headline, setHeadline] = useState('');
  const [size, setSize] = useState<CardSize>(thread.size);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  /* each look, with the words typed so far (debounced so the previews don't redraw on every key) */
  const [words, setWords] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setWords(headline), 250);
    return () => clearTimeout(t);
  }, [headline]);
  const looks = useMemo(
    () =>
      TEMPLATES.map(t => {
        const post = newPost({ ...(JSON.parse(JSON.stringify(t.post)) as Partial<Post>), size, ...(words.trim() ? { headline: words.trim() } : {}) });
        return { t, post, thread: { ...thread, kind: 'posts' as const, posts: [post] } };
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
          <input
            ref={input}
            className="text tp-start-input"
            value={headline}
            onChange={e => setHeadline(e.target.value)}
            placeholder="Options on every market, every hour."
            data-testid="start-headline"
          />
          <span className="tp-faint">3–8 words read best. Put *stars* round the words to show in green. Then pick a look below.</span>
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
              <span className="tp-template-pic" style={{ aspectRatio: `${CARD_SIZES[size].width} / ${CARD_SIZES[size].height}` }}>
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

type Pic = 'lines' | 'dots' | 'chart' | 'screenshot' | 'photo' | 'none';
const PICS: { value: Pic; label: string; title: string }[] = [
  { value: 'lines', label: 'Drawing', title: 'An illustration in lines' },
  { value: 'dots', label: 'Dots', title: 'The illustration redrawn as halftone dots' },
  { value: 'chart', label: 'Data', title: 'A chart or diagram from your numbers' },
  { value: 'screenshot', label: 'Screenshot', title: 'Your analytics, framed as they are' },
  { value: 'photo', label: 'Photo', title: 'A photo filling the card' },
  { value: 'none', label: 'Words', title: 'The words alone' },
];
const picOf = (p: Post): Pic => (p.visual === 'panel' || p.visual === 'corner' ? (p.figureStyle === 'dots' ? 'dots' : 'lines') : p.visual);

const PATTERNS: { value: string; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'soft-wave', label: 'Wave' },
  { value: 'rings', label: 'Rings' },
  { value: 'discs', label: 'Discs' },
  { value: 'cube', label: 'Cube' },
];

/** The looks "Try another look" moves through: the poster system's layouts, alignments and patterns, always on black. */
export function looksFor(post: Post): Partial<Post>[] {
  const spreads = post.visual === 'chart' && ['network', 'burst', 'layers', 'timeline'].includes(post.chart.kind);
  const layouts: PostLayout[] = post.visual === 'none' || post.visual === 'photo' ? ['quiet', 'poster'] : spreads ? ['poster', 'quiet', 'product'] : ['poster', 'product'];
  const patterns = post.visual === 'none' ? [null, 'soft-wave', 'rings', 'cube'] : [null, 'rings'];
  const out: Partial<Post>[] = [];
  for (const layout of layouts)
    for (const side of layout === 'product' ? (['left'] as const) : (['left', 'right'] as const))
      for (const pat of patterns) out.push({ layout, side, ground: 'dark', pattern: pat ? presetSpec(pat) : null });
  /* a fixed shuffle, so pressing again always moves on to something different */
  return out
    .map((l, i) => ({ l, k: Math.sin(i * 12.9898 + 78.233) * 43758.5453 }))
    .sort((a, b) => (a.k % 1) - (b.k % 1))
    .map(x => x.l);
}

export function StyleBar({ thread, post, index }: { thread: Thread; post: Post; index: number }) {
  const ground = groundOfPost(thread, post);
  const size = sizeOfPost(thread, post);
  const pic = picOf(post);
  const [turn, setTurn] = useState(0);
  const pat = post.pattern ? (PATTERNS.find(p => p.value !== 'off' && JSON.stringify(presetSpec(p.value).wave) === JSON.stringify(post.pattern!.wave) && presetSpec(p.value).kind === post.pattern!.kind)?.value ?? 'custom') : 'off';
  const setPic = (v: Pic) => {
    if (v === 'lines' || v === 'dots') set(post.id, { visual: post.visual === 'corner' ? 'corner' : 'panel', figureStyle: v });
    else if (v === 'chart') set(post.id, { visual: 'chart', layout: post.layout === 'standard' ? 'poster' : post.layout });
    else set(post.id, { visual: v });
  };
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
    <div className="tp-style" role="toolbar" aria-label="Change the look" data-testid="style-bar">
      <div className="tp-style-group" data-testid="style-ground">
        <span className="tp-style-label">Background</span>
        {blackOnly(post) ? (
          <div className="tp-swatches" title="Posters in this style are always black">
            <span className="tp-swatch on" style={{ background: '#0C0C0C' }} aria-label="Black" data-testid="sg-dark" />
            <span className="tp-faint tp-swatch-note">Black, always</span>
          </div>
        ) : (
          <div className="tp-swatches">
            {GROUND_OPTIONS.map(g => (
              <button key={g.value} className={`tp-swatch${ground === g.value ? ' on' : ''}`} style={{ background: g.swatch }} title={g.label} aria-label={g.label} onClick={() => set(post.id, { ground: g.value === thread.ground ? null : g.value })} data-testid={`sg-${g.value}`} />
            ))}
          </div>
        )}
      </div>
      <div className="tp-style-group">
        <span className="tp-style-label">Size</span>
        <div className="tp-seg-mini">
          {SIZE_OPTIONS.map(o => (
            <button key={o.value} className={size === o.value ? 'on' : ''} title={o.label} onClick={() => set(post.id, { size: o.value === thread.size ? null : o.value })} data-testid={`ss-${o.value}`}>
              <SizeIcon size={o.value} />
              <span>{o.short}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="tp-style-group" data-testid="style-picture">
        <span className="tp-style-label">Picture</span>
        <div className="tp-seg-mini">
          {PICS.map(p => (
            <button key={p.value} className={pic === p.value ? 'on' : ''} title={p.title} onClick={() => setPic(p.value)} data-testid={`sp-${p.value}`}>
              <span>{p.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="tp-style-group">
        <span className="tp-style-label">Pattern</span>
        <div className="tp-seg-mini">
          {PATTERNS.map(p => (
            <button key={p.value} className={pat === p.value ? 'on' : ''} onClick={() => set(post.id, { pattern: p.value === 'off' ? null : presetSpec(p.value, post.pattern ?? undefined) })} data-testid={`spat-${p.value}`}>
              <span>{p.label}</span>
            </button>
          ))}
        </div>
      </div>
      {canMove(post) && (
        <div className="tp-style-group">
          <span className="tp-style-label">Motion</span>
          <div className="tp-seg-mini">
            <button className={!post.animated ? 'on' : ''} onClick={() => set(post.id, { animated: false })} data-testid="sm-still">
              <span>Still</span>
            </button>
            <button className={post.animated ? 'on' : ''} onClick={() => set(post.id, { animated: true })} data-testid="sm-animated">
              <span>Animated</span>
            </button>
          </div>
        </div>
      )}
      <button className="btn soft tp-another" onClick={another} title="Move to another layout, background and pattern that suit this post" data-testid="another-look">
        ↻ Try another look
      </button>
    </div>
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
      rs.push({ x, y: l.baseline - 0.75 * b.font.size, w, h: b.font.size * 0.95 });
    }
  }
  return union(rs);
}

function pictureRect(L: CardLayout): Rect | null {
  const r = L.panel ?? L.frame ?? L.chartArea ?? L.figureClip;
  if (!r) return null;
  const x = Math.max(0, r.x);
  const y = Math.max(0, r.y);
  return { x, y, w: Math.min(L.width, r.x + r.w) - x, h: Math.min(L.height, r.y + r.h) - y };
}

export function CardEdit({ post, layout, scale, onUpload, onNumbers }: { thread: Thread; post: Post; layout: CardLayout | null; scale: number; onUpload: () => void; onNumbers: () => void }) {
  const [open, setOpen] = useState<'words' | 'picture' | null>(null);
  const [picking, setPicking] = useState(false);
  useEffect(() => setOpen(null), [post.id]);
  /* Escape, or a click anywhere else, closes what's open */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && !t.closest('.tp-pop, .tp-hot, .tp-hot-chip, .scrim')) setOpen(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [open]);
  if (!layout) return null;
  const W = wordsRect(layout);
  const P = pictureRect(layout);
  const box = (r: Rect, pad = 10) => ({ left: (r.x - pad) * scale, top: (r.y - pad) * scale, width: (r.w + 2 * pad) * scale, height: (r.h + 2 * pad) * scale });
  const pop = (r: Rect) => {
    const below = (r.y + r.h) * scale + 14;
    const above = r.y * scale - 14;
    const h = layout.height * scale;
    return below + 200 < h || above < 220 ? { left: Math.max(8, r.x * scale), top: Math.min(below, h - 40) } : { left: Math.max(8, r.x * scale), bottom: h - above };
  };
  const pic = picOf(post);
  return (
    <>
      {W && (
        <button className={`tp-hot${open === 'words' ? ' on' : ''}`} style={box(W)} onClick={() => setOpen(open === 'words' ? null : 'words')} data-testid="edit-words" aria-label="Change the words">
          <span className="tp-hot-tag">Click to change the words</span>
        </button>
      )}
      {P && (
        <button className={`tp-hot pic${open === 'picture' ? ' on' : ''}`} style={{ ...box(P, 0), pointerEvents: 'none' }} aria-hidden tabIndex={-1}>
          <span className="tp-hot-chip" style={{ pointerEvents: 'auto' }} onClick={() => setOpen(open === 'picture' ? null : 'picture')} data-testid="edit-picture">
            Change the picture
          </span>
        </button>
      )}
      {open === 'words' && W && (
        <div className="tp-pop" style={pop(W)} data-testid="pop-words" onMouseDown={e => e.stopPropagation()}>
          <label>
            <span>Headline</span>
            <textarea className="tp-area" rows={3} autoFocus value={post.headline} onChange={e => set(post.id, { headline: e.target.value })} data-testid="pop-headline" />
          </label>
          <span className="tp-faint">Put *stars* round the words to show in green. Enter starts a new line.</span>
          <label>
            <span>Line under it (optional)</span>
            <input className="text" value={post.sub} onChange={e => set(post.id, { sub: e.target.value })} />
          </label>
          <button className="btn small soft" onClick={() => setOpen(null)}>
            Done
          </button>
        </div>
      )}
      {open === 'picture' && P && (
        <div className="tp-pop" style={pop(P)} data-testid="pop-picture" onMouseDown={e => e.stopPropagation()}>
          {(pic === 'lines' || pic === 'dots') && (
            <>
              <button className="btn small soft" onClick={() => setPicking(true)}>
                Choose another drawing
              </button>
              {hasIcon(resolveFigure(post.figure)) && <IconField post={post} onChange={figureIcon => set(post.id, { figureIcon })} compact />}
              <div className="tp-seg-mini wide">
                <button className={pic === 'lines' ? 'on' : ''} onClick={() => set(post.id, { figureStyle: 'lines' })}>
                  <span>In lines</span>
                </button>
                <button className={pic === 'dots' ? 'on' : ''} onClick={() => set(post.id, { figureStyle: 'dots' })} data-testid="pop-dots">
                  <span>In dots</span>
                </button>
              </div>
            </>
          )}
          {pic === 'chart' && (
            <>
              <div className="tp-chart-kinds">
                {CHART_KINDS.map(k => (
                  <button key={k.value} className={`chip${post.chart.kind === k.value ? ' on' : ''}`} title={k.title} onClick={() => set(post.id, { chart: { ...post.chart, ...exampleChart(k.value as ChartKind), kind: k.value, highlight: exampleChart(k.value as ChartKind).highlight ?? null } })}>
                    {k.label}
                  </button>
                ))}
              </div>
              <button
                className="btn small soft"
                onClick={() => {
                  setOpen(null);
                  onNumbers();
                }}
              >
                Change the numbers
              </button>
            </>
          )}
          {(pic === 'screenshot' || pic === 'photo') && (
            <button className="btn small soft" onClick={onUpload}>
              {post.image ? 'Replace it' : pic === 'screenshot' ? 'Add your screenshot' : 'Add a photo'}
            </button>
          )}
          <button className="tp-link" onClick={() => set(post.id, { visual: 'none' })}>
            No picture, just the words
          </button>
        </div>
      )}
      {picking && (
        <Picker
          current={post.figure}
          onClose={() => setPicking(false)}
          onPick={figure => {
            set(post.id, { figure });
            setPicking(false);
          }}
        />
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
  { target: '[data-testid=edit-words]', title: 'Your words', text: 'Click the headline on the card to change it.' },
  { target: '[data-testid=style-picture]', title: 'Picture', text: 'Show your numbers as a chart or diagram, draw the picture in dots, or use a screenshot.' },
  { target: '[data-testid=another-look]', title: 'Another look', text: 'Try another look: a different layout or pattern, still on brand.' },
  { target: '[data-testid=download]', title: 'Download', text: 'Download it, then post it. Try another look any time.' },
];

export function Tour() {
  const step = useThread(s => s.tour);
  const { setTour } = useThread.getState();
  const [pos, setPos] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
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
      <span className="tp-tour-ring" style={{ left: pos.x - 6, top: pos.y - 6, width: pos.w + 12, height: pos.h + 12 }} />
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
