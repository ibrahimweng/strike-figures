/* How a finished post looks once it's out: the post as it sits in an X feed (and a LinkedIn
   one when it goes there too), with its words, its pictures, and made-up numbers so it reads
   as live. It opens when a post is finished, before the dots carry it onto its day: closing it,
   any way at all, lets them fly. "See how it looks live" in Get it out opens it again, with no dots.
   The window is the tool's; inside it, each feed keeps its own dark colours and type, so the
   post is seen as people will see it. */

import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { CARD_SIZES } from '../social/layout';
import { cardPng, isMoving, loopOfPost } from '../social/render';
import { groundOfPost, sizeOfPost } from '../social/types';
import { docPng } from '../pro/draw';
import type { Network, PlanItem } from './api';
import { shortDay, showTime } from './dates';
import { designAt, loadDesign, proFor, sizeOn } from './designs';
import { bitsOf, clipLength, fitOf, liCount, liStats, warningsOf, xCount, xDate, xStats } from './live';
import { NET_LABEL } from './PlanBits';
import { handleOf } from './setup';
import { NetLogo } from './StepParts';
import { usePlan } from './store';
import { captionOn, textOf, textToPost } from './words';

interface LiveState {
  id: string | null;
  /** runs once as the window closes, however it closes, with the post in the window (the dots start from it) */
  then: ((from: Element | null) => void) | null;
  show(id: string, then?: (from: Element | null) => void): void;
  /** closes it, and gives back what was to run */
  take(): ((from: Element | null) => void) | null;
}

export const useLive = create<LiveState>((set, get) => ({
  id: null,
  then: null,
  show: (id, then) => {
    /* a window already open for another post lets its own dots go first */
    const was = get();
    if (was.then && was.id !== id) was.then(null);
    set({ id, then: then ?? (was.id === id ? was.then : null) });
  },
  take: () => {
    const then = get().then;
    set({ id: null, then: null });
    return then;
  },
}));

/* ---------- the pictures, as they go out on a network ---------- */

interface Pic {
  /** null while it's drawn */
  src: string | null;
  w: number;
  h: number;
  /** a moving card: its loop, in seconds */
  moving: number | null;
  failed?: boolean;
}

/* drawn once per post, size and design; the last few are kept so switching tabs is instant */
const drawn = new Map<string, Pic[]>();
const keep = (key: string, pics: Pic[]) => {
  drawn.delete(key);
  drawn.set(key, pics);
  while (drawn.size > 8) {
    const [old, gone] = drawn.entries().next().value as [string, Pic[]];
    drawn.delete(old);
    gone.forEach(p => p.src && URL.revokeObjectURL(p.src));
  }
};

function usePictures(item: PlanItem, n: Network): Pic[] | null {
  const key = item.hasDesign ? `${item.id}:${n}:${item.thumb ?? item.version}:${item.meta.sizes?.[n] ?? ''}` : null;
  const [pics, setPics] = useState<Pic[] | null>(() => (key ? (drawn.get(key) ?? null) : []));
  useEffect(() => {
    if (!key) return setPics([]);
    const have = drawn.get(key);
    if (have) return setPics(have);
    let live = true;
    setPics(null);
    void (async () => {
      const d = await loadDesign(item.id);
      if (!d) return live && setPics([]);
      const at = designAt(d.t, sizeOn(d.t, item, n));
      const out: Pic[] = at.posts.map(p => {
        const doc = proFor(d.pro, p.id);
        const { width, height } = doc ? { width: doc.w, height: doc.h } : CARD_SIZES[sizeOfPost(at, p)];
        return { src: null, w: width, h: height, moving: !doc && isMoving(p) ? loopOfPost(p, groundOfPost(at, p)) : null };
      });
      if (live) setPics([...out]);
      /* one at a time, so the page stays smooth while they're drawn */
      for (const [i, p] of at.posts.entries()) {
        try {
          const doc = proFor(d.pro, p.id);
          const blob = doc ? await docPng(doc) : await cardPng(at, p, i);
          out[i] = { ...out[i]!, src: URL.createObjectURL(blob) };
        } catch {
          out[i] = { ...out[i]!, failed: true };
        }
        if (live) setPics([...out]);
      }
      keep(key, out);
    })().catch(() => live && setPics([]));
    return () => {
      live = false;
    };
    // the key says when the pictures change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return pics;
}

/* ---------- motion: the numbers count up once the post is in ---------- */

const calm = () => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/** 0 to 1 over a moment, slowing as it lands (the release curve, near enough); 1 at once for people who ask for less motion. */
function useRise(restart: unknown, ms = 900, delay = 380): number {
  const [t, setT] = useState(() => (calm() ? 1 : 0));
  useEffect(() => {
    if (calm()) return setT(1);
    setT(0);
    let raf = 0;
    const t0 = performance.now() + delay;
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / ms));
      setT(1 - (1 - k) ** 4);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restart]);
  return t;
}

/* ---------- the window ---------- */

export function LivePreview() {
  const id = useLive(s => s.id);
  return id ? <LiveWindow key={id} id={id} /> : null;
}

function LiveWindow({ id }: { id: string }) {
  const item = usePlan(s => s.items[id]);
  const setup = usePlan(s => s.setup);
  const cheer = useLive(s => !!s.then);
  const [net, setNet] = useState<Network>(() => (item?.networks.includes('x') ? 'x' : (item?.networks[0] ?? 'x')));
  const anchor = useRef<HTMLSpanElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const finish = (change = false) => {
    const then = useLive.getState().take();
    /* the dots leave from the post in the window, as it closes */
    then?.(anchor.current);
    if (change) usePlan.getState().open(id);
  };
  useEffect(() => {
    done.current?.focus({ preventScroll: true });
    /* Escape closes this window only, not the steps under it */
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      finish();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* the post went away (deleted by someone): nothing to show */
  useEffect(() => {
    if (!item) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item]);
  const shown = item && !item.networks.includes(net) ? (item.networks[0] ?? 'x') : net;
  const pics = usePictures(item ?? ({ id, hasDesign: false, meta: {} } as PlanItem), shown);
  const t = useRise(shown);
  /* the first post fits the window whole (caption, picture and numbers), shrunk a little if it must */
  const stage = useRef<HTMLDivElement>(null);
  const col = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ k: 1, h: 0 });
  useLayoutEffect(() => {
    const box = stage.current;
    const c = col.current;
    if (!box || !c) return;
    const measure = () => {
      const first = c.querySelector<HTMLElement>('.lx-post, .li-post');
      const room = parseFloat(getComputedStyle(box).maxHeight) || window.innerHeight * 0.6;
      const need = first ? first.offsetTop + first.offsetHeight + (first.classList.contains('li-post') ? 12 : 0) : c.offsetHeight;
      /* once someone opens LinkedIn's "…more", the size stays and the window scrolls */
      const opened = !!first?.querySelector('.li-text.open');
      setFit(f => {
        const k = opened ? f.k : Math.min(1, Math.max(0.72, (room - 2) / Math.max(1, need)));
        return Math.abs(f.k - k) < 0.005 && f.h === c.offsetHeight ? f : { k, h: c.offsetHeight };
      });
    };
    /* each network opens at the top of its feed */
    box.scrollTop = 0;
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(c);
    window.addEventListener('resize', measure);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [shown]);
  if (!item) return null;
  const nets = item.networks.map(n => NET_LABEL[n]).join(' and ');
  const when = item.day ? `${shortDay(item.day)}${item.time ? `, ${showTime(item.time)}` : ''}` : 'No day yet';
  const texts = shown === 'x' && captionOn(item, 'x') === 'thread' ? textOf(item, 'x').split(/\n\n\n/) : [textToPost(item, shown)];
  const empty = !item.hasDesign && !texts.some(s => s.trim());
  const warnings = pics ? warningsOf(shown, texts, pics) : warningsOf(shown, texts, []);
  return (
    <div className="cal-modal-back live-back" onMouseDown={e => e.target === e.currentTarget && finish()}>
      <div className="cal-modal live-modal" role="dialog" aria-modal="true" aria-labelledby="live-title" data-testid="live-preview">
        <div className="live-head">
          <div className="live-head-words">
            <h3 id="live-title">{cheer ? 'All set. This is how it looks live' : 'How it looks live'}</h3>
            <p className="live-sub">
              “{item.title.trim() || 'Untitled'}” · {when} · {nets}
            </p>
          </div>
          <button className="live-x" onClick={() => finish()} aria-label="Close" data-testid="live-close">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="live-stage" ref={stage} data-testid="live-stage">
          <div className="live-fit" style={fit.h ? { height: Math.ceil(fit.h * fit.k) } : undefined}>
            <div ref={col} className={`live-col ${shown === 'x' ? 'x' : 'li'}`} style={fit.k < 1 ? { transform: `scale(${fit.k})` } : undefined}>
              {empty ? (
                <p className="live-empty">Nothing to show yet: it has no design and no words.</p>
              ) : shown === 'x' ? (
                <XFeed key="x" item={item} texts={texts} pics={pics} t={t} handle={handleOf(setup, 'x') || '@strike'} anchor={anchor} />
              ) : (
                <LiFeed key="li" item={item} text={texts[0] ?? ''} pics={pics} t={t} name={handleOf(setup, 'linkedin') || 'Strike'} anchor={anchor} />
              )}
            </div>
          </div>
        </div>
        <div className="live-notes">
          {warnings.map(w => (
            <p key={w} className="live-warn" data-testid="live-warn">
              <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
                <path d="M8 4.8v3.8M8 10.9v.3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              {w}
            </p>
          ))}
          <p className="live-faint">The numbers are examples, to show how it sits in a feed.</p>
        </div>
        <div className="live-foot">
          {item.networks.length > 1 && (
            <div className="live-tabs" role="tablist" aria-label="Where it goes">
              {item.networks.map(n => (
                <button key={n} role="tab" aria-selected={shown === n} className={`live-tab${shown === n ? ' on' : ''}`} onClick={() => setNet(n)} data-testid={`live-tab-${n}`}>
                  <NetLogo n={n} size={14} /> {NET_LABEL[n]}
                </button>
              ))}
            </div>
          )}
          <div className="cal-modal-actions">
            {cheer ? (
              <>
                <button className="btn soft" onClick={() => finish(true)} data-testid="live-change">
                  Change something
                </button>
                <button ref={done} className="btn primary" onClick={() => finish()} data-testid="live-ok">
                  Looks good
                </button>
              </>
            ) : (
              <button ref={done} className="btn soft" onClick={() => finish()} data-testid="live-ok">
                Close
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- X ---------- */

function XFeed({ item, texts, pics, t, handle, anchor }: { item: PlanItem; texts: string[]; pics: Pic[] | null; t: number; handle: string; anchor: RefObject<HTMLSpanElement | null> }) {
  const thread = captionOn(item, 'x') === 'thread';
  const count = thread ? Math.max(texts.length, pics?.length ?? item.meta.posts ?? 1, 1) : 1;
  const stats = xStats(item.id, count);
  const thumb = item.thumb ? `/api/image?id=${item.thumb}` : null;
  return (
    <div className="live-feed x" data-testid="live-x">
      {Array.from({ length: count }, (_, i) => {
        const pic = !item.hasDesign ? undefined : pics ? pics[i] : i === 0 ? null : undefined;
        const s = stats[i]!;
        const n = (v: number) => xCount(Math.round(v * t));
        return (
          <article key={i} className={`lx-post${i < count - 1 ? ' joined' : ''}`} data-testid="live-x-post">
            {i === 0 && <span ref={anchor} className="live-anchor" />}
            <div className="lx-side">
              <Avatar round />
              {i < count - 1 && <span className="lx-line" />}
            </div>
            <div className="lx-main">
              <div className="lx-head">
                <b className="lx-name">Strike</b>
                <span className="lx-dim">
                  {handle} · {xDate(item.day)}
                </span>
                <span className="lx-dots">
                  <More />
                </span>
              </div>
              {texts[i]?.trim() && <p className="lx-text">{bitsOf(texts[i]!.trim(), 'x').map((b, k) => (b.link ? <span key={k} className="live-link">{b.text}</span> : b.text))}</p>}
              {pic !== undefined && <Media pic={pic} n="x" thumb={i === 0 ? thumb : null} />}
              <div className="lx-acts">
                <Act icon={I.reply} n={n(s.replies)} />
                <Act icon={I.repost} n={n(s.reposts)} />
                <Act icon={I.heart} n={n(s.likes)} />
                <Act icon={I.views} n={n(s.views)} />
                <span className="lx-acts-end">
                  <span className="lx-act">{I.bookmark}</span>
                  <span className="lx-act">{I.share}</span>
                </span>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function Act({ icon, n }: { icon: ReactNode; n: string }) {
  return (
    <span className="lx-act">
      {icon}
      <span className="lx-n">{n}</span>
    </span>
  );
}

/* ---------- LinkedIn ---------- */

function LiFeed({ item, text, pics, t, name, anchor }: { item: PlanItem; text: string; pics: Pic[] | null; t: number; name: string; anchor: RefObject<HTMLSpanElement | null> }) {
  const s = liStats(item.id);
  const [open, setOpen] = useState(false);
  const words = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);
  /* LinkedIn shows three lines, then "…more" */
  useLayoutEffect(() => {
    const el = words.current;
    setCut(!!el && !open && el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);
  const thumb = item.thumb ? `/api/image?id=${item.thumb}` : null;
  const n = (v: number) => liCount(Math.round(v * t));
  return (
    <div className="live-feed li" data-testid="live-li">
      <article className="li-post">
        <span ref={anchor} className="live-anchor" />
        <div className="li-head">
          <Avatar />
          <div className="li-who">
            <b>{name}</b>
            <span className="li-dim">
              Now · <span className="li-globe">{I.globe}</span>
            </span>
          </div>
          <span className="li-dots">
            <More />
          </span>
        </div>
        {text.trim() && (
          <div className="li-words">
            <p ref={words} className={`li-text${open ? ' open' : ''}`} data-testid="live-li-text">
              {bitsOf(text.trim(), 'linkedin').map((b, k) => (b.link ? <span key={k} className="live-link">{b.text}</span> : b.text))}
            </p>
            {cut && (
              <button className="li-more" onClick={() => setOpen(true)} data-testid="live-li-more">
                …more
              </button>
            )}
          </div>
        )}
        {item.hasDesign && <LiMedia pics={pics} thumb={thumb} />}
        <div className="li-counts">
          <span className="li-reacts" aria-hidden="true">
            <span className="li-react like">{I.thumbFill}</span>
            <span className="li-react clap">{I.star}</span>
            <span className="li-react love">{I.heartFill}</span>
          </span>
          <span className="lx-n">{n(s.reactions)}</span>
          <span className="li-dim li-right lx-n">
            {n(s.comments)} comments · {n(s.reposts)} reposts
          </span>
        </div>
        <div className="li-acts">
          <span className="li-act">{I.like} Like</span>
          <span className="li-act">{I.comment} Comment</span>
          <span className="li-act">{I.repost} Repost</span>
          <span className="li-act">{I.send} Send</span>
        </div>
      </article>
    </div>
  );
}

/** One picture full width; two side by side; more: the first large, two under it, "+N" on the last. */
function LiMedia({ pics, thumb }: { pics: Pic[] | null; thumb: string | null }) {
  if (!pics || pics.length <= 1) return <Media pic={pics ? (pics[0] ?? null) : null} n="linkedin" thumb={thumb} />;
  if (pics.length === 2)
    return (
      <div className="li-grid two">
        {pics.map((p, i) => (
          <Media key={i} pic={p} n="linkedin" thumb={null} square />
        ))}
      </div>
    );
  return (
    <div className="li-grid many">
      <Media pic={pics[0]!} n="linkedin" thumb={thumb} />
      <div className="li-grid two">
        <Media pic={pics[1]!} n="linkedin" thumb={null} square />
        <Media pic={pics[2]!} n="linkedin" thumb={null} square more={pics.length - 3} />
      </div>
    </div>
  );
}

/* ---------- both ---------- */

function Media({ pic, n, thumb, square = false, more = 0 }: { pic: Pic | null; n: Network; thumb: string | null; square?: boolean; more?: number }) {
  const fit = square ? { ratio: 1 } : pic ? fitOf(pic.w, pic.h, n) : { ratio: 16 / 9 };
  return (
    <div className={`live-media ${n === 'x' ? 'x' : 'li'}`} style={{ aspectRatio: String(fit.ratio) }} data-testid="live-media">
      {pic?.src ? <img className="live-img" src={pic.src} alt="" /> : thumb ? <img className="live-img ph" src={thumb} alt="" /> : null}
      {!pic?.src && !pic?.failed && <span className="live-wait" />}
      {pic?.failed && <span className="live-failed">The picture didn’t draw. Download it from Get it out to check it.</span>}
      {pic?.moving && <span className="lx-clip">{clipLength(pic.moving)}</span>}
      {more > 0 && <span className="li-plus">+{more}</span>}
    </div>
  );
}

function Avatar({ round = false }: { round?: boolean }) {
  return (
    <span className={`live-avatar${round ? ' round' : ''}`} aria-hidden="true">
      <img src="/favicon.svg" alt="" />
    </span>
  );
}

function More() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="5" cy="12" r="1.6" fill="currentColor" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      <circle cx="19" cy="12" r="1.6" fill="currentColor" />
    </svg>
  );
}

const line = (d: string, size = 18) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const filled = (d: string) => (
  <svg width="10" height="10" viewBox="0 0 16 16" aria-hidden="true">
    <path d={d} fill="#fff" />
  </svg>
);

/* the feeds' small icons, drawn plainly */
const I = {
  reply: line('M12.5 4h-1A7.5 7.5 0 0 0 4 11.5c0 2.4 1.1 4.5 2.9 5.9V21l3.6-2h2A7.5 7.5 0 0 0 20 11.5 7.5 7.5 0 0 0 12.5 4z'),
  repost: line('M4.5 8.5 7 6l2.5 2.5M7 6.5V15a2 2 0 0 0 2 2h4.5M19.5 15.5 17 18l-2.5-2.5M17 17.5V9a2 2 0 0 0-2-2h-4.5'),
  heart: line('M12 20.5S3.5 15.6 3.5 9.6A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8.5 2.6c0 6-8.5 10.9-8.5 10.9z'),
  views: line('M6 20v-8M12 20V4M18 20v-12'),
  bookmark: line('M6.5 3.5h11v17l-5.5-4-5.5 4z'),
  share: line('M12 15V4M7.5 8.5 12 4l4.5 4.5M4.5 14v4.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V14'),
  like: line('M7 10.5v9.5H4v-9.5zM7 10.5l3.6-6.3c.4-.7 1.3-.9 2-.5.8.4 1.1 1.3.9 2.1L12.8 10h5.4a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 17 20H7', 20),
  comment: line('M4.5 5.5h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H10l-4.5 3.5v-3.5h-1a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z', 20),
  send: line('M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4z', 20),
  globe: line('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z', 12),
  thumbFill: filled('M4.5 7v6.5h-2V7zM5.5 7l2.4-4.2c.3-.5.9-.6 1.4-.3.5.3.7.9.6 1.4L9.5 6.5h3.4a1.3 1.3 0 0 1 1.3 1.6l-.8 4.1a1.4 1.4 0 0 1-1.4 1.3H5.5z'),
  star: filled('M8 2.2l1.6 3.6 3.9.4-2.9 2.6.8 3.9L8 10.7l-3.4 2 .8-3.9-2.9-2.6 3.9-.4z'),
  heartFill: filled('M8 13.6S2.4 10.4 2.4 6.4A3 3 0 0 1 8 4.7a3 3 0 0 1 5.6 1.7c0 4-5.6 7.2-5.6 7.2z'),
};
