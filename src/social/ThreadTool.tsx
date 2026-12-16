/* Posts and threads for X and Instagram. Each post is the words that go into
   X and a card to attach to it: a headline, a picture (an illustration, a
   screenshot, a photo, or none) and the logo, laid out by the brand's rules
   in 16:9, 1:1 or 4:5. Suggestions point out what could be better, and can
   be applied, dismissed or turned off. Everything copies or downloads ready
   to post. */
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { copyImage, download, videoSupport } from '../anim/encode';
import { libraryScene } from '../library';
import { useStore } from '../model/store';
import type { Scene } from '../model/types';
import { Section, Seg, SliderRow, Toggle } from '../ui/controls';
import { IconCopy, IconDownload, IconPlus, IconTrash, IconUpload } from '../ui/icons';
import { useLibraryThumb, useSceneThumb } from '../ui/thumbs';
import { type Advice, adviseFor, suggestFigures } from './advice';
import { cardScene, facesOf, figureName, figureSvg, hasFigure, loopFrames, loopSeconds, figureInLines, withIcon, hasIcon, resolveFigure } from './figure';
import { ACCEPT_CLIPS, addImage, coverRect, type AddOptions } from './images';
import { askPart, ClipControls, ClipPartDialog } from './ClipControls';
import { isCancel } from './clips';
import { attachPlayer, keepLooping, loopPhase, playerOf } from './clipPlayer';
import { mayHoldPicture, readDrop, readPaste, resolveDrop } from './dropPaste';
import { CARD_SIZES, type CardLayout, type CardSize, type Rect, isArticle, isAvatar, isBanner, layoutCard, PALETTES, type PostGround, SIZE_ORDER, sizeFamily } from './layout';
import { Picker } from './Picker';
import { baseMoves, canMove, cardAssets, cardGif, cardPng, cardVideo, clipsOf, drawBase, soundOf, ensureFonts, effectivePlace, figureRect, GHOST_KINDS, GIF_LIMIT, isMoving, layoutOf, loopOfPost, measure, paintCard, pictureBox, placeForBox, placeOf, specOf } from './render';
import { type Corner, type Guides, MAX_K, MIN_K, scaleBox, snapMove, snapScale, spotBox, spotOf } from './place';
import { importLogo, LogoError, logoFile, resetParts, togglePart } from '../engine/logo';
import { cleanTicker, findLogos, forgetLogo, iconForTicker, isMine, logoFor, rememberLogo, SHARED, type SvgIcon } from '../coins/shelf';
import { PatternCanvas } from '../pattern/PatternTool';
import { AnotherLook, CardEdit, type Pic, picOf, PICS, TipsBadge, Tour } from './Simple';
import { brief, sectionOf, usePanel } from './panel';
import { openGallery } from '../gallery/Gallery';
import { PRESETS, presetSpec } from '../pattern/spec';
import { usePattern } from '../pattern/store';
import { arrange, clampCross, CORNER_NAMES, CORNERS, type Corner as Quarter, type Cross, snapCross } from './listing';
import { LAYOUT_OPTIONS } from './templates';
import { CHART_KINDS, type ChartKind, type ChartRow, type ChartSpec, chartIssues, exampleChart, formatValue, highlightOf, NOTE_NAME, parseRows, parseValue, USES_STAT, VALUE_NAME } from './chart';
import { GROUND_OPTIONS, type Mode, SIZE_OPTIONS, threadText, useThread } from './store';
import { plainOf, postText, X_LIMIT, xLength } from './text';
import { type FigureIcon, type FigurePlace, type FigureRef, groundOfPost, POSTER_SYSTEM, isSingle, type Post, riskOfPost, sizeOfPost, type Thread } from './types';
import { HELP } from '../ui/help';
import { openInPro } from '../pro/open';
import { usePro } from '../pro/store';
import { AddToCalendarButton } from '../plan/PlanBits';
import { FlowTabs, useFlow } from '../plan/FlowBar';

/* ---------- the switch in the top bar ---------- */

export function ModeSwitch() {
  const mode = useThread(s => s.mode);
  const setMode = useThread(s => s.setMode);
  const planEdit = useThread(s => !!s.planEdit);
  const flow = useFlow();
  /* designing for a calendar post: only the pages that change it, until it's done or stopped */
  if (flow) return flow.stage === 'design' ? <FlowTabs /> : null;
  /* the editors open from the gallery (or, for a calendar post, from the calendar), so they sit under it */
  return (
    <div className="tp-mode">
      <Seg<Mode>
        value={mode === 'skill' ? 'skill' : mode === 'calendar' || (planEdit && mode === 'thread') ? 'calendar' : 'gallery'}
        options={[
          {
            value: 'skill',
            label: 'Skill',
            title: 'The Strike design skill for AI tools',
          },
          { value: 'gallery', label: 'Gallery', title: 'Start from a design, or pick up what you were working on' },
          { value: 'calendar', label: 'Calendar', title: 'The team’s posts for X and LinkedIn, by day' },
        ]}
        onChange={setMode}
      />
    </div>
  );
}

/* ---------- small things ---------- */

const Icon = ({ children }: { children: ReactNode }) => (
  <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);
const IconUp = () => (
  <Icon>
    <path d="M4 10l4-4 4 4" />
  </Icon>
);
const IconDown = () => (
  <Icon>
    <path d="M4 6l4 4 4-4" />
  </Icon>
);
const IconImage = () => (
  <Icon>
    <rect x="2.5" y="3" width="11" height="10" rx="1.5" />
    <path d="M2.5 11l3.25-3.25 2.5 2.5 1.75-1.75 3.5 3.5" />
    <circle cx="10.5" cy="6" r="1" />
  </Icon>
);
const IconText = () => (
  <Icon>
    <path d="M3 4h10M3 7h10M3 10h7M3 13h5" />
  </Icon>
);
const IconClose = () => (
  <Icon>
    <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
  </Icon>
);
const IconDup = () => <IconCopy />;

const slug = (s: string) =>
  plainOf(s)
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

const fileName = (thread: Thread, post: Post, index: number) => {
  const n = thread.posts.length;
  const words = slug(post.headline || post.text);
  return thread.kind === 'posts' ? `strike-post${words ? `-${words}` : `-${index + 1}`}` : `strike-${index + 1}-of-${n}${words ? `-${words}` : ''}`;
};

/* a post's pictures take clips; a long one asks which minute to keep */
const CLIP_INTAKE: AddOptions = { clips: true, pickPart: askPart };

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* older browsers, or no permission: the hidden-textarea way */
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/** The figure a reference points at, following changes made in Figures. */
function useFigure(ref: FigureRef): Scene | null {
  const mine = useStore(s => (ref.kind === 'mine' ? s.scenes.find(x => x.id === ref.id) ?? null : null));
  return ref.kind === 'library' ? libraryScene(ref.id) : mine ?? ref.snapshot ?? null;
}

function useFonts() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    let live = true;
    void ensureFonts().then(() => live && setOk(true));
    return () => {
      live = false;
    };
  }, []);
  return ok;
}

/* ---------- status line ---------- */

interface Status {
  text: string;
  tone: 'info' | 'ok' | 'warn' | 'busy';
  progress?: number;
  cancel?: () => void;
}

/* ---------- the card on screen ---------- */

interface Frames {
  fps: number;
  total: number;
  svgs: string[];
}
const frameStore = new WeakMap<Scene, Frames>();

/* Making frames of a heavy figure takes the page's attention; it waits while someone is typing. */
let lastKey = 0;
if (typeof window !== 'undefined') window.addEventListener('keydown', () => (lastKey = performance.now()), true);

/** The frames of a moving figure, made a few at a time so the page stays responsive; plays once they're all there. */
function useFrames(sc: Scene | null) {
  const [st, setSt] = useState<{
    sc: Scene | null;
    frames: Frames | null;
    ready: number;
  }>({ sc: null, frames: null, ready: 0 });
  useEffect(() => {
    if (!sc) return;
    let f = frameStore.get(sc);
    if (!f) {
      const t0 = performance.now();
      const first = figureSvg(sc, 0, 'tp-live');
      const dt = performance.now() - t0;
      /* heavy figures preview at fewer frames a second; exports always use the full rate */
      const fps = dt < 12 ? 30 : dt < 50 ? 15 : 10;
      f = { fps, total: loopFrames(sc, fps), svgs: [first] };
      frameStore.set(sc, f);
    }
    const frames = f;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let live = true;
    const step = () => {
      if (!live) return;
      const start = performance.now();
      if (start - lastKey < 700) {
        timer = setTimeout(step, 250);
        return;
      }
      while (frames.svgs.length < frames.total && performance.now() - start < 12) frames.svgs.push(figureSvg(sc, frames.svgs.length / frames.total, 'tp-live'));
      setSt({ sc, frames, ready: frames.svgs.length / frames.total });
      if (frames.svgs.length < frames.total) timer = setTimeout(step, 16);
    };
    step();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [sc]);
  return st.sc === sc ? st : { frames: null, ready: 0 };
}

/** A card drawn from the same layout as the exports. `live` plays the figure's motion over it. */
export function CardView({
  thread,
  post,
  index,
  width,
  live = false,
  fluid = false,
  onLayout,
}: {
  thread: Thread;
  post: Post;
  index: number;
  /** css px it is drawn for */
  width: number;
  live?: boolean;
  /** stretch to its container's width (still cards only) */
  fluid?: boolean;
  onLayout?: (L: CardLayout) => void;
}) {
  const fonts = useFonts();
  const canvas = useRef<HTMLCanvasElement>(null);
  const plain = useFigure(post.figure);
  const src = useMemo(() => (plain ? withIcon(plain, post.figureIcon) : null), [plain, post.figureIcon]);
  const ground = groundOfPost(thread, post);
  const size = sizeOfPost(thread, post);
  const { width: W, height: H } = CARD_SIZES[size];
  const scale = width / W;
  const height = Math.round(H * scale);
  const L = useMemo(() => (fonts ? layoutOf(thread, post, index) : null), [fonts, thread, post, index]);
  /* src is a dependency too: a figure from My figures can change under the post */
  const rect = useMemo(() => (L && src ? figureRect(L, post) : null), [L, post, src]);
  const moving = live && post.animated && figureInLines(post);
  const baseMoving = live && baseMoves(post);
  const scene = useMemo(() => (moving && src ? cardScene(src, ground, { animated: true, duration: post.duration }, facesOf(post)) : null), [moving, src, ground, post]);
  const { frames, ready } = useFrames(scene);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (L) onLayout?.(L);
  }, [L, onLayout]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !L) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let live = true;
    let raf = 0;
    const off = document.createElement('canvas');
    off.width = Math.round(width * dpr);
    off.height = Math.round(height * dpr);
    if (baseMoving) {
      /* a moving pattern, chart or clip: the card is redrawn every frame (the figure, if any, plays over it) */
      const clips = clipsOf(post).map(c => ({ ...c, player: playerOf(c.clip) }));
      const stops = clips.map(c => attachPlayer(c.player));
      void cardAssets(L, post, scale * dpr).then(assets => {
        if (!live) return;
        c.width = off.width;
        c.height = off.height;
        const ctx = c.getContext('2d')!;
        const seconds = Math.max(clips.length ? 0.1 : 1, loopOfPost(post, ground));
        const t0 = performance.now();
        const still = { picture: assets.picture, backdrop: assets.backdrop };
        const tick = (now: number) => {
          /* a clip keeps time: anything else that moves follows it */
          let phase: number | null = null;
          for (const k of clips) {
            const ok = keepLooping(k.player, k.clip);
            assets[k.slot] = ok ? k.player.video : still[k.slot];
            if (ok && phase === null) phase = loopPhase(k.player, k.clip);
          }
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, c.width, c.height);
          ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
          drawBase(ctx, L, post, assets, phase ?? (((now - t0) / 1000 / seconds) % 1 + 1) % 1);
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      });
      return () => {
        live = false;
        cancelAnimationFrame(raf);
        stops.forEach(stop => stop());
      };
    }
    /* everything loads first, then the card is drawn in one go, so it never flickers */
    const ctx = off.getContext('2d')!;
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    void paintCard(ctx, L, post, ground, scale * dpr, {
      figure: !moving,
      isLive: () => live,
    }).then(() => {
      if (!live) return;
      c.width = off.width;
      c.height = off.height;
      c.getContext('2d')!.drawImage(off, 0, 0);
    });
    return () => {
      live = false;
    };
  }, [L, width, height, scale, moving, baseMoving, src, rect, ground, post]);

  /* play: swap the frame's SVG in on each tick */
  useEffect(() => {
    const el = box.current;
    if (!el || !frames) return;
    let raf = 0;
    let shown = -1;
    const t0 = performance.now();
    const tick = (now: number) => {
      const all = frames.svgs.length >= frames.total;
      const i = all ? Math.floor(((now - t0) / 1000) * frames.fps) % frames.total : 0;
      if (i !== shown) {
        el.innerHTML = frames.svgs[i] ?? '';
        shown = i;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [frames]);

  const clip = L?.figureClip;
  return (
    <div className="tp-cardview" style={fluid ? undefined : { width, height }}>
      <canvas ref={canvas} style={fluid ? { width: '100%', height: 'auto', aspectRatio: `${W} / ${H}` } : { width, height }} />
      {moving && clip && rect && (
        <div
          className="tp-clip"
          style={{
            left: clip.x * scale,
            top: clip.y * scale,
            width: clip.w * scale,
            height: clip.h * scale,
            opacity: L?.figureOpacity ?? 1,
          }}
        >
          <div
            ref={box}
            className="tp-fig"
            style={{
              left: (rect.x - clip.x) * scale,
              top: (rect.y - clip.y) * scale,
              width: rect.w * scale,
              height: rect.h * scale,
            }}
          />
        </div>
      )}
      {moving && ready < 1 && (
        <span className="tp-prep">
          Preparing motion · {Math.round(ready * 100)}%
        </span>
      )}
    </div>
  );
}

/** The selected card, as large as the stage allows; drag a screenshot or photo on it to choose what shows. */
/** Put the post's place for this size (null: back to where the layout puts it). */
function setPlace(postId: string, size: CardSize, place: FigurePlace | null) {
  const p = useThread.getState().thread.posts.find(x => x.id === postId);
  const next = { ...(p?.figurePlace ?? {}) };
  if (place) next[size] = place;
  else delete next[size];
  useThread.getState().updatePost(postId, { figurePlace: next });
}

/** The drawing on the card: drag it to move it, pull a corner to scale it. It snaps to the margins, the 50 px grid, the middle,
    the words and the edges, and shows what it lines up with. Double-click puts it back where the layout had it. Each size keeps its own place. */
function FigureMove({ post, layout, scale }: { post: Post; layout: CardLayout | null; scale: number }) {
  const [guides, setGuides] = useState<Guides | null>(null);
  const drag = useRef<{ mode: 'move' | Corner; x: number; y: number; box: Rect; k: number } | null>(null);
  const frame = useRef(0);
  const L = layout;
  const chosen = usePanel(s => s.open === 'picture');
  const box = L && L.size ? pictureBox(L, post) : null;
  if (!L || !L.size || !box) return null;
  const size = L.size;
  const save = (b: Rect) => {
    const place = placeForBox(L, post, b);
    if (!place) return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => setPlace(post.id, size, place));
  };
  const down = (mode: 'move' | Corner) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    usePanel.getState().show('picture');
    drag.current = { mode, x: e.clientX, y: e.clientY, box, k: effectivePlace(L, post)?.k ?? 1 };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / scale;
    const dy = (e.clientY - d.y) / scale;
    const thr = 8 / scale;
    if (d.mode === 'move') {
      const r = snapMove(L, d.box, dx, dy, thr);
      setGuides(r.guides);
      save(r.box);
    } else {
      /* the width at the layout's own scale bounds how far it may grow or shrink */
      const w1 = d.box.w / d.k;
      const r = snapScale(L, d.box, d.mode, dx, dy, thr, w1 * MIN_K, w1 * MAX_K);
      setGuides(r.guides);
      save(r.box);
    }
  };
  const up = () => {
    drag.current = null;
    setGuides(null);
  };
  const S = (v: number) => v * scale;
  return (
    <>
      <div
        className={`tp-figmove${guides ? ' moving' : ''}${chosen ? ' on' : ''}`}
        style={{ left: S(box.x), top: S(box.y), width: S(box.w), height: S(box.h) }}
        onPointerDown={down('move')}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onDoubleClick={() => setPlace(post.id, size, null)}
        title={`Drag to move the ${L.visual === 'chart' ? 'chart' : 'drawing'}, pull a corner to scale it. Double-click to put it back.`}
        data-testid="fig-move"
      >
        {(['nw', 'ne', 'sw', 'se'] as const).map(c => (
          <span key={c} className={`tp-handle ${c}`} onPointerDown={down(c)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-testid={`fig-handle-${c}`} />
        ))}
      </div>
      {guides && (guides.x || guides.y) && (
        <svg className="tp-guides" width={S(L.width)} height={S(L.height)} aria-hidden="true">
          {guides.x && <line x1={S(guides.x.v)} x2={S(guides.x.v)} y1={0} y2={S(L.height)} />}
          {guides.y && <line x1={0} x2={S(L.width)} y1={S(guides.y.v)} y2={S(guides.y.v)} />}
        </svg>
      )}
    </>
  );
}

/** Where the drawing sits: nine spots inside the margins, its size against the layout's own, and back to the layout's place. */
function FigurePlaceField({ post, layout }: { post: Post; layout: CardLayout | null }) {
  const L = layout;
  const box = L && L.size ? pictureBox(L, post) : null;
  if (!L || !L.size || !box) return null;
  const size = L.size;
  const place = placeOf(L, post);
  const k = effectivePlace(L, post)?.k ?? 1;
  const what = L.visual === 'chart' ? 'chart' : 'drawing';
  const at = spotOf(L, box);
  const put = (b: Rect) => {
    const p = placeForBox(L, post, b);
    if (p) setPlace(post.id, size, p);
  };
  const NAMES = [
    ['Top left', 'Top', 'Top right'],
    ['Left', 'Middle', 'Right'],
    ['Bottom left', 'Bottom', 'Bottom right'],
  ];
  return (
    <div className="tp-place" data-testid="fig-place">
      <span className="tp-icon-title">Place on the card</span>
      <div className="tp-place-row">
        <div className="tp-spots" role="group" aria-label="Position">
          {([0, 1, 2] as const).flatMap(iy =>
            ([0, 1, 2] as const).map(ix => (
              <button key={`${ix}${iy}`} className={at && at[0] === ix && at[1] === iy ? 'on' : ''} onClick={() => put(spotBox(L, box, ix, iy))} title={NAMES[iy]![ix]} aria-label={NAMES[iy]![ix]} data-testid={`fig-spot-${ix}${iy}`}>
                <i />
              </button>
            )),
          )}
        </div>
        <div className="tp-place-side">
          <SliderRow label="Size" value={Math.round(k * 100)} min={MIN_K * 100} max={MAX_K * 100} step={5} unit="%" onChange={v => put(scaleBox(box, v / 100 / k))} />
          {place && (
            <button className="btn soft small" onClick={() => setPlace(post.id, size, null)} data-testid="fig-reset">
              Put it back
            </button>
          )}
        </div>
      </div>
      <span className="tp-faint">Drag the {what} on the card to move it, or pull a corner to scale it. It snaps to the margins, the grid, the middle, the words and the edges. Each size keeps its own place.</span>
    </div>
  );
}

/* ---------- the listing's cross ---------- */

/** Put a listing's cross for this size (null: back to where the layout puts it), and the corner the words now keep. */
function setCross(postId: string, size: CardSize, cross: Cross | null, corner?: Quarter) {
  const p = useThread.getState().thread.posts.find(x => x.id === postId);
  const next = { ...(p?.cross ?? {}) };
  if (cross) next[size] = cross;
  else delete next[size];
  useThread.getState().updatePost(postId, corner ? { cross: next, corner } : { cross: next });
}

/** The listing's gray cross on the card: drag where the bars meet to move both, or one bar to move it alone. It snaps to where
    the layout put it, the middle, the thirds and the quarters. The panels rearrange as it crosses the middle. Double-click puts it back. */
function CrossMove({ post, layout, scale }: { post: Post; layout: CardLayout | null; scale: number }) {
  const [guides, setGuides] = useState<{ x: number | null; y: number | null } | null>(null);
  const drag = useRef<{ mode: 'both' | 'x' | 'y'; x: number; y: number; from: Cross; at: Cross } | null>(null);
  const frame = useRef(0);
  const L = layout;
  const P = L?.listing;
  if (!L || !L.size || !P || !P.panels) return null;
  const size = L.size;
  const W = L.width;
  const H = L.height;
  const down = (mode: 'both' | 'x' | 'y') => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    usePanel.getState().show('picture');
    drag.current = { mode, x: e.clientX, y: e.clientY, from: P.cross, at: P.cross };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const thr = 10 / scale;
    let { x, y } = d.from;
    let gx: number | null = null;
    let gy: number | null = null;
    if (d.mode !== 'y') {
      const r = snapCross(d.from.x + (e.clientX - d.x) / scale / W, W, thr, P.auto.x);
      x = r.v;
      gx = r.at;
    }
    if (d.mode !== 'x') {
      const r = snapCross(d.from.y + (e.clientY - d.y) / scale / H, H, thr, P.auto.y);
      y = r.v;
      gy = r.at;
    }
    const c = clampCross({ x, y });
    d.at = c;
    setGuides({ x: gx === null ? null : c.x, y: gy === null ? null : c.y });
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => setCross(post.id, size, c));
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    setGuides(null);
    cancelAnimationFrame(frame.current);
    /* a click alone moves nothing; after a drag the words keep the corner they moved to, so the panels stay put when the cross comes back level */
    if (d && (d.at.x !== d.from.x || d.at.y !== d.from.y)) setCross(post.id, size, d.at, arrange(d.at, post.corner ?? 'tl').words);
  };
  const S = (v: number) => v * scale;
  const cx = S(P.cross.x * W);
  const cy = S(P.cross.y * H);
  const reach = Math.max(8, S(P.bar) / 2 + 5);
  const handlers = (mode: 'both' | 'x' | 'y') => ({ onPointerDown: down(mode), onPointerMove: move, onPointerUp: up, onPointerCancel: up, onDoubleClick: () => setCross(post.id, size, null) });
  return (
    <div className={`tp-cross${guides ? ' moving' : ''}`} data-testid="cross">
      <div className="tp-cross-bar v" style={{ left: cx - reach, top: 0, width: 2 * reach, height: S(H) }} {...handlers('x')} title="Drag to move this bar. Double-click to put the cross back." data-testid="cross-v" />
      <div className="tp-cross-bar h" style={{ left: 0, top: cy - reach, width: S(W), height: 2 * reach }} {...handlers('y')} title="Drag to move this bar. Double-click to put the cross back." data-testid="cross-h" />
      <div className="tp-cross-knob" style={{ left: cx, top: cy }} {...handlers('both')} title="Drag to move the cross. Double-click to put it back." data-testid="cross-knob" />
      {guides && (guides.x !== null || guides.y !== null) && (
        <svg className="tp-guides" width={S(W)} height={S(H)} aria-hidden="true">
          {guides.x !== null && <line x1={S(guides.x * W)} x2={S(guides.x * W)} y1={0} y2={S(H)} />}
          {guides.y !== null && <line x1={0} x2={S(W)} y1={S(guides.y * H)} y2={S(guides.y * H)} />}
        </svg>
      )}
    </div>
  );
}

/** A listing's fields: the company's logo, the trading screen, panels or plain, and the corner the words keep. */
function ListingFields({ post, layout, onUpload }: { post: Post; layout: CardLayout | null; onUpload: () => void }) {
  const set = (patch: Partial<Post>) => useThread.getState().updatePost(post.id, patch);
  const panels = post.panels ?? true;
  const size = layout?.size;
  const moved = !!(size && post.cross?.[size]);
  const words = layout?.listing?.at?.words ?? post.corner ?? 'tl';
  return (
    <div className="tp-listing" data-testid="listing-fields">
      <IconField post={post} onChange={figureIcon => set({ figureIcon })} title="The company’s logo" on="the card" strike={false} />
      <div className="tp-hint">Drawn in gray dots, large, running off the edge. With no logo, the ticker’s letters.</div>
      {panels && (
        <>
          <button className="tp-upload" onClick={onUpload} data-testid="upload">
            <IconUpload />
            <span>
              <strong>{post.image ? 'Replace the trading screen' : 'Add the trading screen'}</strong>
              <span className="tp-faint">{post.image ? post.image.name : 'A screenshot of the ticker on Strike'}</span>
            </span>
          </button>
          {post.image && (
            <>
              {post.image.clip && <ClipControls image={post.image} onChange={image => set({ image })} />}
              <SliderRow label="Zoom" value={post.image.zoom} min={1} max={3} step={0.05} places={2} unit="×" onChange={v => set({ image: { ...post.image!, zoom: v } })} title="Zoom in on the chart" />
              <div className="tp-hint">It fills its panel from the side by the cross. Drag it on the card to show the part that matters.</div>
              <button className="tp-link" onClick={() => set({ image: null })}>
                Remove the screenshot
              </button>
            </>
          )}
        </>
      )}
      <Toggle on={panels} onChange={v => set({ panels: v })}>
        Split into panels
      </Toggle>
      <div className="tp-hint">{panels ? 'Four panels around a gray cross: the words, the logo in dots, the trading screen and Strike’s logo.' : 'Plain: the logo and the words at the top, the company’s logo in dots running off the corner.'}</div>
      {panels && (
        <>
          <div className="tp-place" data-testid="listing-place">
            <span className="tp-icon-title">The words</span>
            <div className="tp-place-row">
              <div className="tp-spots two" role="radiogroup" aria-label="Where the words go">
                {CORNERS.map(c => (
                  <button key={c} className={words === c ? 'on' : ''} role="radio" aria-checked={words === c} onClick={() => set({ corner: c, cross: {} })} title={CORNER_NAMES[c]} aria-label={CORNER_NAMES[c]} data-testid={`listing-corner-${c}`}>
                    <i />
                  </button>
                ))}
              </div>
              <div className="tp-place-side">
                <span className="tp-faint">{CORNER_NAMES[words]}, in the larger panel.</span>
                {moved && size && (
                  <button className="btn soft small" onClick={() => setCross(post.id, size, null)} data-testid="cross-reset">
                    Put the cross back
                  </button>
                )}
              </div>
            </div>
            <span className="tp-faint">Drag the cross on the card, or one bar alone. The panels change places as it passes the middle. Each size keeps its own place.</span>
          </div>
        </>
      )}
    </div>
  );
}

function Stage({ thread, post, index, layout, onLayout, onFile, onNote, children }: { thread: Thread; post: Post; index: number; layout: CardLayout | null; onLayout: (L: CardLayout) => void; onFile: (f: File) => void; onNote: (text: string) => void; children?: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState({ w: 800, h: 450 });
  const [over, setOver] = useState(false);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { width: W, height: H } = CARD_SIZES[sizeOfPost(thread, post)];
  const k = Math.min((avail.w - 40) / W, (avail.h - 40) / H, 1);
  const width = Math.max(120, Math.floor(W * k));
  const scale = width / W;

  /* the picture's box on the card, when there is one to move */
  const im = post.image;
  const pic = layout && im ? (layout.listing ? (layout.listing.panels ? layout.frame : null) : layout.visual === 'screenshot' ? layout.frame : layout.visual === 'photo' ? { x: 0, y: 0, w: layout.width, h: layout.height } : null) : null;
  const drag = useRef<{ x: number; y: number; fx: number; fy: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    if (!im) return;
    usePanel.getState().show('picture');
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, fx: im.fx, fy: im.fy };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !im || !pic) return;
    const r = coverRect(pic, im);
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    useThread.getState().updatePost(post.id, {
      image: {
        ...im,
        /* a listing's screen is shown from the side by the cross: from its right edge, dragging moves the other way */
        fx: clamp(d.fx - ((layout?.listing?.mirror ? -1 : 1) * (e.clientX - d.x)) / scale / r.w),
        fy: clamp(d.fy - (e.clientY - d.y) / scale / r.h),
      },
    });
  };
  const onUp = () => (drag.current = null);

  return (
    <div
      className={`tp-canvas${over ? ' drop' : ''}`}
      ref={wrap}
      data-testid="thread-card"
      onPointerDown={e => {
        const t = e.target as HTMLElement;
        if (!t.closest('button, a, input, textarea, select, [role=dialog], .tp-figmove, .tp-drag, .tp-cross-bar, .tp-cross-knob, .tp-tipsbadge, .tp-pop, .tour, .tp-bar')) usePanel.getState().close();
      }}
      onDragOver={e => {
        if (mayHoldPicture(e.dataTransfer)) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={e => {
        e.preventDefault();
        setOver(false);
        void resolveDrop(readDrop(e.dataTransfer), { clips: true }).then(r => r && ('file' in r ? onFile(r.file) : onNote(r.note)));
      }}
    >
      <div className="tp-shadow">
        <CardView thread={thread} post={post} index={index} width={width} live onLayout={onLayout} />
        <CardEdit thread={thread} post={post} index={index} layout={layout} scale={scale} />
        <FigureMove post={post} layout={layout} scale={scale} />
        <CrossMove post={post} layout={layout} scale={scale} />
        {pic && (
          <div
            className="tp-drag"
            title="Drag to choose what shows"
            style={{
              left: pic.x * scale,
              top: pic.y * scale,
              width: pic.w * scale,
              height: pic.h * scale,
            }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            <span>Drag to move</span>
          </div>
        )}
      </div>
      {over && <div className="tp-drop">Drop the picture to add it</div>}
      {children}
    </div>
  );
}

/* ---------- the posts, down the left ---------- */

function PostList({ thread, selectedId, onNew }: { thread: Thread; selectedId: string; onNew: () => void }) {
  const { select, addPost, duplicatePost, removePost, movePost } = useThread.getState();
  const n = thread.posts.length;
  const single = thread.kind === 'posts';
  return (
    <aside className="tp-posts card" data-testid="thread-posts">
      <div className="panel-top tp-posts-top">
        <div className="tp-row">
          <span className="tp-title">
            Your thread <span className="tp-faint">· {n}</span>
          </span>
          <span className="tp-row-tools">
            <button className="btn primary small" onClick={onNew} title="Pick a design in the gallery to add to the thread" data-testid="new-post">
              <IconPlus /> Add a post
            </button>
            <button className="btn icon small soft" onClick={addPost} title="Add a post like this one" aria-label="Add a post like this one" data-testid="add-post">
              <IconDup />
            </button>
          </span>
        </div>
      </div>
      <ol className="tp-list">
        {thread.posts.map((p, i) => {
          const active = p.id === selectedId;
          const len = xLength(postText(p.text, i, n, !single && thread.numberText));
          return (
            <li key={p.id} className={`tp-item${active ? ' active' : ''}`} onClick={() => select(p.id)} data-testid={`post-${i}`}>
              <div className="tp-item-head">
                <span className="tp-n">{single ? CARD_SIZES[sizeOfPost(thread, p)].short : `${i + 1}/${n}`}</span>
                {p.text.trim() && (
                  <span className={`tp-len${len > X_LIMIT ? ' over' : ''}`} title="Characters, as X counts them">
                    {len > X_LIMIT ? `${len - X_LIMIT} over` : `${len}/${X_LIMIT}`}
                  </span>
                )}
                <span className="tp-item-tools" onClick={e => e.stopPropagation()}>
                  {!single && (
                    <>
                      <button className="btn icon small" title="Move up" disabled={i === 0} onClick={() => movePost(p.id, -1)}>
                        <IconUp />
                      </button>
                      <button className="btn icon small" title="Move down" disabled={i === n - 1} onClick={() => movePost(p.id, 1)}>
                        <IconDown />
                      </button>
                    </>
                  )}
                  <button className="btn icon small" title="Duplicate" onClick={() => duplicatePost(p.id)}>
                    <IconDup />
                  </button>
                  <button
                    className="btn icon small danger"
                    title="Delete"
                    disabled={n < 2}
                    onClick={() => {
                      if (!p.text.trim() && !p.headline.trim()) removePost(p.id);
                      else if (window.confirm(`Delete this post? This can't be undone.`)) removePost(p.id);
                    }}
                  >
                    <IconTrash />
                  </button>
                </span>
              </div>
              <CardView thread={thread} post={p} index={i} width={240} fluid />
              <p className="tp-snippet">{plainOf(p.headline).trim() || p.text.trim().replace(/\s+/g, ' ') || <span className="tp-faint">No headline yet</span>}</p>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

/* ---------- the fields, down the right ---------- */

function Field({ label, hint, children, extra }: { label: string; hint?: ReactNode; children: ReactNode; extra?: ReactNode }) {
  return (
    <label className="tp-field">
      <span className="tp-label">
        <span>{label}</span>
        {extra}
      </span>
      {children}
      {hint && <span className="tp-hint">{hint}</span>}
    </label>
  );
}

function FigureChoice({ refx, onChange }: { refx: FigureRef; onChange: (r: FigureRef) => void }) {
  const [open, setOpen] = useState(false);
  const src = useFigure(refx);
  return (
    <>
      <button className="tp-figpick" onClick={() => setOpen(true)} data-testid="change-figure" title="Choose another illustration">
        <span className="pic">{refx.kind === 'library' ? <LibThumb id={refx.id} /> : src ? <SceneThumb sc={src} /> : null}</span>
        <span className="tp-figpick-text">
          <span className="tp-figpick-name">{figureName(refx)}</span>
          <span className="tp-faint">{refx.kind === 'library' ? 'From the Library' : 'From My figures'} · Change</span>
        </span>
      </button>
      {open && (
        <Picker
          current={refx}
          onClose={() => setOpen(false)}
          onPick={r => {
            onChange(r);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function LibThumb({ id }: { id: string }) {
  const url = useLibraryThumb(id);
  return url ? <img src={url} alt="" draggable={false} /> : null;
}
function SceneThumb({ sc }: { sc: Scene }) {
  const url = useSceneThumb(sc);
  return url ? <img src={url} alt="" draggable={false} /> : null;
}

/** What the suggestions found for this post, each with its next step. */
export function Suggestions({ post, list, onUpload }: { post: Post; list: Advice[]; onUpload: () => void }) {
  const tips = useThread(s => s.tips);
  const { setTips, updatePost } = useThread.getState();
  if (!tips)
    return (
      <div className="tp-tips-off">
        <span className="tp-faint">Suggestions are off.</span>
        <button className="tp-link" onClick={() => setTips(true)} data-testid="tips-on">
          Turn them on
        </button>
      </div>
    );
  return (
    <Section
      title="Suggestions"
      extra={
        <span className={`tp-badge${list.some(a => a.level === 'fix') ? ' fix' : ''}`} data-testid="tips-count">
          {list.length || '✓'}
        </span>
      }
    >
      {list.length === 0 ? (
        <div className="tp-hint">Nothing to change: it reads well and it's on brand.</div>
      ) : (
        <ul className="tp-tips" data-testid="tips">
          {list.map(a => (
            <li key={a.id} className={`tp-tip ${a.level}`}>
              <span className="tp-tip-dot" aria-label={a.level === 'fix' ? 'Brand rule' : 'Tip'} />
              <span className="tp-tip-text">{a.text}</span>
              <span className="tp-tip-acts">
                {a.apply && (
                  <button className="btn small soft" onClick={() => updatePost(post.id, a.apply!.patch)}>
                    {a.apply.label}
                  </button>
                )}
                {a.action === 'upload' && (
                  <button className="btn small soft" onClick={onUpload}>
                    Choose a file
                  </button>
                )}
                <button
                  className="btn icon small"
                  title="Dismiss"
                  aria-label="Dismiss"
                  onClick={() =>
                    updatePost(post.id, {
                      dismissed: [...post.dismissed, a.id],
                    })
                  }
                >
                  <IconClose />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="tp-tips-foot">
        {post.dismissed.length > 0 && (
          <button className="tp-link" onClick={() => updatePost(post.id, { dismissed: [] })}>
            Show {post.dismissed.length} dismissed
          </button>
        )}
        <button className="tp-link" onClick={() => setTips(false)} data-testid="tips-off">
          Turn suggestions off
        </button>
      </div>
    </Section>
  );
}

/* ---------- the chart's numbers ---------- */

/** One row of a chart: its label, its value (typed any way), whether it's the one in green. */
function RowField({ row, on, onChange, onRemove, onPick, note }: { row: ChartRow; on: boolean; onChange: (r: ChartRow) => void; onRemove: () => void; onPick: () => void; note?: string }) {
  const [value, setValue] = useState(String(row.value));
  useEffect(() => setValue(String(row.value)), [row.value]);
  return (
    <div className={`tp-chart-row${note ? ' has-note' : ''}`}>
      <button className={`tp-dot${on ? ' on' : ''}`} onClick={onPick} title={on ? 'This one is in green' : 'Show this one in green'} aria-label="Highlight this row" />
      <input className="text" value={row.label} onChange={e => onChange({ ...row, label: e.target.value })} placeholder="Label" aria-label="Label" />
      {note && <input className="text" value={row.note ?? ''} onChange={e => onChange({ ...row, note: e.target.value })} placeholder={note} aria-label={note} />}
      <input
        className="text num"
        value={value}
        inputMode="decimal"
        onChange={e => setValue(e.target.value)}
        onBlur={() => {
          const v = parseValue(value);
          if (v === null) setValue(String(row.value));
          else onChange({ ...row, value: v });
        }}
        onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        aria-label="Value"
      />
      <button className="btn icon small" onClick={onRemove} title="Remove this row" aria-label="Remove">
        <IconClose />
      </button>
    </div>
  );
}

/* which settings each kind of chart uses: show only those */
const SHOWS_VALUES: ChartKind[] = ['bars', 'histogram', 'line', 'area', 'ring', 'wheel', 'rays', 'table'];
const DOTTED: ChartKind[] = ['bars', 'histogram', 'line', 'area', 'wheel'];

export function ChartEditor({ chart, onChange, panel }: { chart: ChartSpec; onChange: (c: ChartSpec) => void; panel: boolean }) {
  const [paste, setPaste] = useState<string | null>(null);
  const set = (patch: Partial<ChartSpec>) => onChange({ ...chart, ...patch });
  const hl = highlightOf(chart);
  const issues = chartIssues(chart);
  const pickKind = (kind: ChartKind) => {
    if (kind === chart.kind) return;
    /* keep the numbers when they still make sense; else start from an example */
    /* numbers carry over between the value charts; a diagram starts from its own example */
    const VALUE_CHARTS: ChartKind[] = ['bars', 'histogram', 'line', 'area', 'wheel', 'rays'];
    const keep = chart.rows.length >= 2 && VALUE_CHARTS.includes(kind) && VALUE_CHARTS.includes(chart.kind);
    onChange({
      ...chart,
      ...(keep ? {} : exampleChart(kind)),
      kind,
      highlight: null,
    });
  };
  return (
    <div className="tp-chart" data-testid="chart-editor">
      <div className="tp-chart-kinds" role="radiogroup" aria-label="Chart">
        {CHART_KINDS.map(k => (
          <button key={k.value} className={`chip${chart.kind === k.value ? ' on' : ''}`} role="radio" aria-checked={chart.kind === k.value} title={k.title} onClick={() => pickKind(k.value)} data-testid={`chart-${k.value}`}>
            {k.label}
          </button>
        ))}
      </div>
      {chart.kind === 'number' ? (
        <>
          <Field label="The number" hint="As you'd write it: 81%, $4.2M, 168 hours.">
            <input className="text" value={chart.big} onChange={e => set({ big: e.target.value })} placeholder="81%" data-testid="chart-big" />
          </Field>
          <Field label="What it counts" hint="A few words under it.">
            <input className="text" value={chart.caption} onChange={e => set({ caption: e.target.value })} placeholder="of the week" />
          </Field>
          <Toggle on={chart.pixel} onChange={pixel => set({ pixel })}>
            Pixel type (Geist Pixel Square)
          </Toggle>
        </>
      ) : (
        <>
          {USES_STAT.includes(chart.kind) && (
            <Field label="Heading" hint="Small capitals at the top of the table.">
              <input className="text" value={chart.stat} onChange={e => set({ stat: e.target.value })} placeholder="About 80 underlyings" data-testid="chart-stat" />
            </Field>
          )}
          {chart.kind === 'flow' && (
            <Field label="What it gives" hint="The result on the right.">
              <input className="text" value={chart.caption} onChange={e => set({ caption: e.target.value })} placeholder="One margin account" />
            </Field>
          )}
          <div className="tp-chart-cols tp-faint">
            <span />
            <span>Label</span>
            {NOTE_NAME[chart.kind] && <span>{NOTE_NAME[chart.kind]}</span>}
            <span>{VALUE_NAME[chart.kind] ?? 'Value'}</span>
          </div>
          <div className="tp-chart-rows">
            {chart.rows.map((r, i) => (
              <RowField
                key={i}
                row={r}
                on={i === hl}
                onPick={() => set({ highlight: i === hl ? -1 : i })}
                onChange={row => set({ rows: chart.rows.map((x, j) => (j === i ? row : x)) })}
                onRemove={() =>
                  set({
                    rows: chart.rows.filter((_, j) => j !== i),
                    highlight: null,
                  })
                }
                note={NOTE_NAME[chart.kind]}
              />
            ))}
          </div>
          <div className="tp-chart-tools">
            <button className="btn soft small" onClick={() => set({ rows: [...chart.rows, { label: '', value: 0 }] })} data-testid="chart-add">
              <IconPlus /> Row
            </button>
            <button className="tp-link" onClick={() => setPaste(paste === null ? chart.rows.map(r => `${r.label}, ${r.value}`).join('\n') : null)}>
              {paste === null ? 'Paste from a sheet' : 'Cancel'}
            </button>
          </div>
          {paste !== null && (
            <>
              <textarea className="tp-area" rows={5} value={paste} onChange={e => setPaste(e.target.value)} placeholder={'One row per line:\nAMD, 106.2\nDELL, 551.9'} data-testid="chart-paste" />
              <button
                className="btn soft small"
                onClick={() => {
                  const rows = parseRows(paste);
                  if (rows.length) set({ rows, highlight: null });
                  setPaste(null);
                }}
              >
                Use these rows
              </button>
            </>
          )}
          {SHOWS_VALUES.includes(chart.kind) && (
            <div className="tp-chart-affix">
              <label>
                <span className="tp-faint">Before</span>
                <input className="text" value={chart.prefix} onChange={e => set({ prefix: e.target.value })} placeholder="$ or IV " />
              </label>
              <label>
                <span className="tp-faint">After</span>
                <input className="text" value={chart.suffix} onChange={e => set({ suffix: e.target.value })} placeholder="% or M" />
              </label>
              <span className="tp-faint tp-chart-eg">{chart.rows[hl >= 0 ? hl : 0] ? formatValue(chart, chart.rows[hl >= 0 ? hl : 0]!.value) : ''}</span>
            </div>
          )}
          {chart.kind === 'ring' && <SliderRow label="Out of" value={chart.total} min={1} max={1000} step={1} onChange={v => set({ total: v })} title="The whole each ring is a share of: 100 for percentages" />}
          {DOTTED.includes(chart.kind) && (
            <Toggle on={chart.dots} onChange={dots => set({ dots })}>
              Dotted marks
            </Toggle>
          )}
          <Field label="Source" hint="Where the numbers come from, and when.">
            <input className="text" value={chart.source} onChange={e => set({ source: e.target.value })} placeholder="Source: Strike, Oct 2026" />
          </Field>
        </>
      )}
      {panel && (
        <div className="row">
          <span className="label">Panel</span>
          <Seg
            value={chart.panel}
            options={[
              {
                value: 'ground',
                label: 'Card',
                title: 'The panel in the card’s own color',
              },
              {
                value: 'green',
                label: 'Green',
                title: 'The green gradient, white marks',
              },
            ]}
            onChange={panel => set({ panel })}
          />
        </div>
      )}
      {issues.length > 0 && (
        <ul className="tp-chart-issues">
          {issues.map(t => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- a dot pattern behind the card ---------- */

function BackdropThumb({ id, ground, size, on, onPick }: { id: string; ground: PostGround; size: CardSize; on: boolean; onPick: () => void }) {
  const spec = useMemo(() => ({ ...presetSpec(id), motion: { drift: 0, glitch: 0, seconds: 8 } }), [id]);
  const { width: W, height: H } = CARD_SIZES[size];
  const label = PRESETS.find(p => p.id === id)?.label ?? id;
  return (
    <button className={`pt-preset${on ? ' on' : ''}`} onClick={onPick} title={label} data-testid={`backdrop-${id}`}>
      <PatternCanvas spec={spec} ground={ground} W={W} H={H} width={92} map={null} preview />
      <span>{label}</span>
    </button>
  );
}

/** The background pattern: only behind words alone, where it fills the space without competing. */
function PatternChoice({ thread, post }: { thread: Thread; post: Post }) {
  const set = (patch: Partial<Post>) => useThread.getState().updatePost(post.id, patch);
  const ground = groundOfPost(thread, post);
  const size = sizeOfPost(thread, post);
  const p = post.pattern;
  return (
    <div className="tp-patternchoice" data-testid="pattern-choice">
      <span className="tp-icon-title">Background pattern</span>
      <div className="tp-backdrops">
        <button className={`pt-preset${!p ? ' on' : ''}`} onClick={() => set({ pattern: null })} data-testid="backdrop-off">
          <span className="pt-off">None</span>
          <span>None</span>
        </button>
        {['soft-wave', 'rings', 'discs', 'cube', 'sphere'].map(id => (
          <BackdropThumb
            key={id}
            id={id}
            ground={ground}
            size={size}
            on={!!p && p.kind === presetSpec(id).kind && JSON.stringify(p.wave) === JSON.stringify(presetSpec(id).wave) && JSON.stringify(p.solid) === JSON.stringify(presetSpec(id).solid)}
            onPick={() => set({ pattern: presetSpec(id, p ?? undefined) })}
          />
        ))}
      </div>
      {p && (
        <button
          className="tp-link"
          onClick={() => {
            usePattern.getState().openFor(post.id, p, 'dark', size === 'x-banner' ? 'header' : SIZE_ORDER.includes(size) ? (size as 'landscape' | 'square' | 'portrait') : 'landscape');
            useThread.getState().setMode('patterns');
          }}
          data-testid="backdrop-edit"
        >
          Change the pattern’s look and motion in Patterns
        </button>
      )}
    </div>
  );
}

/* ---------- the icon on an illustration's face (the coin) ---------- */

/** Why a picture can't be an icon, and what to do instead. */
/** Where the headline sits straight under the logo (quiet posters, words above a screenshot), a label above it would sit under the logo: it isn't offered there. */
const labelUnderLogo = (post: Post) => POSTER_SYSTEM.includes(post.layout) && (post.layout === 'quiet' || (post.visual === 'screenshot' && (post.layout !== 'poster' || post.side === 'right')));

export const NEED_SVG = "Icons need an SVG file, so they're drawn as one-color shapes that match the brand. Ask for the token's logo as SVG, or export it as SVG from Figma or Illustrator.";

/** An SVG file read into icon shapes, or the reason it can't be used. */
export async function iconFromFile(f: File): Promise<{ icon: FigureIcon } | { error: string }> {
  const svg = f.type === 'image/svg+xml' || /\.svg$/i.test(f.name);
  if (!svg)
    return {
      error: `${f.name} is a ${f.type.replace('image/', '').toUpperCase() || 'picture'} file. ${NEED_SVG}`,
    };
  try {
    const logo = importLogo(await f.text());
    /* the parts are kept so the logo can be fixed part by part, unless the file is too detailed for that */
    const big = logo.parts.reduce((n, p) => n + p.d.length, 0) > 150_000;
    return { icon: { kind: 'svg', ...logo, ...(big ? { parts: undefined } : {}), source: f.name } };
  } catch (e) {
    return {
      error: `${f.name}: ${e instanceof LogoError ? e.message : 'it has no shapes to draw. Use an SVG made of paths or shapes.'}`,
    };
  }
}

/** The ticker a coin's icon stands for ("XYZ" is the templates' placeholder, never a real one). */
const tickerOf = (icon: FigureIcon | null) => {
  const t = icon?.kind === 'text' ? icon.text : icon?.kind === 'svg' ? icon.ticker ?? '' : icon ? '' : 'XYZ';
  return t === 'XYZ' ? '' : cleanTicker(t);
};

/** An uploaded logo, kept for the ticker the coin already had, if any. */
export function adoptUpload(current: FigureIcon | null, icon: SvgIcon): SvgIcon {
  const t = tickerOf(current);
  if (!t) return icon;
  const named = { ...icon, ticker: t };
  rememberLogo(named);
  return named;
}

const isUpload = (icon: SvgIcon) => /\.svg$/i.test(icon.source);

/** A small picture of a logo, as on the coin's face. */
function LogoTile({ icon }: { icon: SvgIcon }) {
  return (
    <svg viewBox="-0.6 -0.6 1.2 1.2" aria-hidden="true">
      {icon.paths.map((d, i) => (
        <path key={i} d={d} fill={icon.cut?.[i] ? 'var(--tile)' : 'var(--accent)'} fillRule={icon.evenodd?.[i] ? 'evenodd' : 'nonzero'} />
      ))}
    </svg>
  );
}

/** The logo's parts, big: click one to hide it, a faded one to bring it back. */
function LogoFix({ icon, onFix, onReset, onRefused }: { icon: SvgIcon; onFix: (icon: SvgIcon) => void; onReset: () => void; onRefused: () => void }) {
  const parts = icon.parts ?? [];
  const order = parts.map((p, i) => ({ p, i })).sort((a, b) => Number(a.p.role !== 'off') - Number(b.p.role !== 'off'));
  const changed = parts.some(p => p.user);
  return (
    <div className="tp-logofix" data-testid="icon-fix">
      <svg viewBox="-0.56 -0.56 1.12 1.12" role="group" aria-label="The logo's parts">
        {order.map(({ p, i }) => (
          <path
            key={i}
            d={p.d}
            fillRule={p.evenodd ? 'evenodd' : 'nonzero'}
            className={`tp-part ${p.role}`}
            data-testid={`icon-part-${i}`}
            onClick={() => {
              const r = togglePart(parts, i);
              if (r) onFix({ ...icon, ...r });
              else onRefused();
            }}
          >
            <title>{p.role === 'off' ? 'Bring this part back' : 'Hide this part'}</title>
          </path>
        ))}
      </svg>
      <div className="tp-logofix-side">
        <span className="tp-faint">Click a part to hide it. Click a faded one to bring it back.</span>
        <span className="tp-logofix-links">
          {changed && (
            <button className="tp-link" onClick={onReset} data-testid="icon-reset">
              Reset
            </button>
          )}
          {icon.ticker && (
            <button
              className="tp-link"
              title="To give everyone this logo, add the file to src/coins/logos in the project"
              onClick={() => download(new Blob([logoFile(icon, SHARED.get(icon.ticker!)?.name ?? icon.ticker!)], { type: 'image/svg+xml' }), `${icon.ticker}.svg`)}
              data-testid="icon-download"
            >
              Download for the shared shelf
            </button>
          )}
        </span>
      </div>
    </div>
  );
}

/** The icon on the coin: type a ticker and its logo comes from the shelf (or the letters show); upload an SVG for one the shelf hasn't got; click a part of the logo to fix it. */
export function IconField({ post, onChange, title = 'Icon on the coin', on = 'the coin', strike = true }: { post: Post; onChange: (icon: FigureIcon | null) => void; title?: string; on?: string; strike?: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<{ text: string; warn: boolean } | null>(null);
  /* an upload with no ticker yet: what is typed next names it */
  const [naming, setNaming] = useState(false);
  const icon = post.figureIcon;
  const svg = icon?.kind === 'svg' ? icon : null;
  const shown = icon?.kind === 'text' ? icon.text : svg ? svg.ticker ?? '' : icon ? '' : 'XYZ';
  const typed = cleanTicker(shown);
  const matches = useMemo(() => (typed && typed !== 'XYZ' ? findLogos(typed, 5) : []), [typed]);
  const tiles = useMemo(() => matches.map(m => ({ ...m, icon: logoFor(m.ticker) })).filter(m => m.icon), [matches]);
  const mine = svg?.ticker ? isMine(svg.ticker) : false;
  const keep = (next: SvgIcon) => {
    if (next.ticker && next.ticker !== 'XYZ') rememberLogo(next);
    onChange(next);
  };
  const type = (v: string) => {
    const t = cleanTicker(v);
    setNote(null);
    if (naming && svg) {
      /* naming an upload: it is kept for the ticker typed */
      if (svg.ticker && svg.ticker !== t && isMine(svg.ticker) && logoFor(svg.ticker)?.source === svg.source) forgetLogo(svg.ticker);
      const named = { ...svg, ticker: t || undefined };
      if (t) rememberLogo(named);
      onChange(named);
      return;
    }
    onChange(t ? iconForTicker(t) : { kind: 'text', text: '' });
  };
  let line: string;
  if (svg) {
    const name = svg.ticker ? SHARED.get(svg.ticker)?.name ?? svg.ticker : svg.source;
    line = !svg.ticker ? `${svg.source} is on ${on}. Type its ticker to keep it for next time.` : mine ? `${name}: your logo, kept on this computer.` : `${name}, from the logo shelf.`;
    if (svg.dropped) line += ` The ${svg.dropped} it sat on is taken away.`;
  } else if (icon?.kind === 'strike') line = strike ? 'The Strike mark.' : 'Type the ticker, like ETH or NVDA. Its logo comes from the shelf.';
  else if (typed && typed !== 'XYZ' && tiles.length) line = 'Pick a logo above, or keep the letters.';
  else if (typed && typed !== 'XYZ') line = `No logo for ${typed} on the shelf yet, so the letters show. Upload its SVG to add it.`;
  else line = 'Type the ticker, like ETH or NVDA. Its logo comes from the shelf.';
  return (
    <div className="tp-icon" data-testid="icon-field">
      <span className="tp-icon-title">{title}</span>
      <div className="tp-icon-row">
        <input
          ref={box}
          className="text tp-icon-ticker"
          value={shown}
          maxLength={6}
          placeholder={naming ? 'Its ticker, like NVDA' : 'ETH'}
          onChange={e => type(e.target.value)}
          onBlur={() => setNaming(false)}
          aria-label="Ticker on the coin"
          data-testid="icon-ticker"
        />
        <button className="btn soft small" onClick={() => file.current?.click()} data-testid="icon-upload" title="A logo the shelf hasn't got, as an SVG file">
          <IconUpload /> Upload SVG
        </button>
      </div>
      {typed && typed !== 'XYZ' && (tiles.length > 0 || icon?.kind === 'svg') && (
        <div className="tp-icon-tiles" role="listbox" aria-label="Logos for what you typed">
          {svg && !tiles.some(t => t.ticker === svg.ticker) && (
            <button className="tp-icon-tile on" role="option" aria-selected title={svg.source} data-testid="icon-tile-current">
              <LogoTile icon={svg} />
              <span>{svg.ticker ?? 'Logo'}</span>
            </button>
          )}
          {tiles.map(t => (
            <button
              key={t.ticker}
              className={`tp-icon-tile${svg?.ticker === t.ticker ? ' on' : ''}`}
              role="option"
              aria-selected={svg?.ticker === t.ticker}
              title={`${t.name}${t.mine ? ' (yours)' : ''}`}
              onClick={() => {
                setNaming(false);
                onChange(logoFor(t.ticker));
              }}
              data-testid={`icon-tile-${t.ticker}`}
            >
              <LogoTile icon={t.icon!} />
              <span>{t.ticker}</span>
            </button>
          ))}
          <button
            className={`tp-icon-tile letters${icon?.kind === 'text' ? ' on' : ''}`}
            role="option"
            aria-selected={icon?.kind === 'text'}
            title="The ticker in letters"
            onClick={() => {
              setNaming(false);
              onChange({ kind: 'text', text: typed });
            }}
            data-testid="icon-letters"
          >
            <b>{typed}</b>
            <span>Letters</span>
          </button>
        </div>
      )}
      {svg?.parts && svg.parts.length > 1 && svg.parts.length <= 400 && (
        <LogoFix
          icon={svg}
          onFix={keep}
          onRefused={() => setNote({ text: 'That is the last part of the logo, so it stays.', warn: true })}
          onReset={() => {
            setNote(null);
            if (svg.ticker && !isUpload(svg) && SHARED.has(svg.ticker)) {
              forgetLogo(svg.ticker);
              onChange(logoFor(svg.ticker));
            } else keep({ ...svg, ...resetParts(svg.parts!) });
          }}
        />
      )}
      <span className={note?.warn ? 'tp-warn' : 'tp-faint'}>
        {note?.text ?? line}
        {mine && svg?.ticker && SHARED.has(svg.ticker) && isUpload(svg) && (
          <>
            {' '}
            <button
              className="tp-link"
              onClick={() => {
                forgetLogo(svg.ticker!);
                onChange(logoFor(svg.ticker!));
              }}
            >
              Use the shelf’s logo
            </button>
          </>
        )}
        {strike && icon?.kind !== 'strike' && (
          <>
            {' '}
            <button className="tp-link" onClick={() => onChange({ kind: 'strike' })}>
              Use the Strike mark
            </button>
          </>
        )}
      </span>
      <input
        ref={file}
        type="file"
        accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp"
        hidden
        data-testid="icon-file"
        onChange={async e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const r = await iconFromFile(f);
          if ('icon' in r) {
            const next = adoptUpload(icon, r.icon as SvgIcon);
            onChange(next);
            setNote(null);
            if (!next.ticker) {
              setNaming(true);
              requestAnimationFrame(() => box.current?.focus());
            }
          } else setNote({ text: r.error, warn: true });
        }}
      />
    </div>
  );
}

function Inspector({
  thread,
  post,
  index,
  layout,
  setStatus,
  busy,
  onUpload,
  onUploadBackdrop,
}: {
  thread: Thread;
  post: Post;
  index: number;
  layout: CardLayout | null;
  setStatus: (s: Status | null) => void;
  busy: boolean;
  onUpload: () => void;
  onUploadBackdrop: () => void;
}) {
  const { updatePost, setDefaults, reset } = useThread.getState();
  /* a single card made for the calendar: what goes out with it is chosen in the post's Text step there */
  const textOnCalendar = useThread(s => !!s.planEdit) && thread.kind === 'posts';
  const set = (patch: Partial<Post>) => updatePost(post.id, patch);
  const n = thread.posts.length;
  const single = isSingle(thread);
  const numbered = thread.kind === 'thread' && thread.numberText;
  const full = postText(post.text, index, n, numbered);
  const len = xLength(full);
  const src = useFigure(post.figure);
  const ground = groundOfPost(thread, post);
  const size = sizeOfPost(thread, post);
  const own = src ? loopSeconds(src) : 4;
  const hlName = ground === 'green' && post.visual !== 'photo' ? 'black' : ground === 'light' && post.visual !== 'photo' ? 'deep green' : 'Strike Green';
  const suggested = useMemo(() => (hasFigure(post) ? suggestFigures(`${post.headline} ${post.sub} ${post.eyebrow}`, 4).filter(s => s.score >= 3) : []), [post]);
  const riskOn = riskOfPost(thread, post, index);

  const pic: Pic = picOf(post);
  const setPic = (v: Pic) => {
    if (v === 'lines' || v === 'dots')
      set({
        visual: post.visual === 'corner' ? 'corner' : 'panel',
        figureStyle: v,
      });
    else if (v === 'chart') set({ visual: 'chart' });
    else set({ visual: v });
  };
  const brandBook = !POSTER_SYSTEM.includes(post.layout) && post.layout !== 'listing';
  const shot = post.visual === 'screenshot';
  /* one section open at a time, chosen by what was clicked on the card; a new post starts closed */
  const openPart = usePanel(s => s.open);
  useEffect(() => usePanel.getState().close(), [post.id]);
  const picLabel = PICS.find(p => p.value === pic)?.label ?? '';
  const picSum =
    post.layout === 'listing'
      ? post.image
        ? 'Logo and screen'
        : 'Logo, no screen yet'
      : pic === 'chart'
        ? `${picLabel} · ${CHART_KINDS.find(k => k.value === post.chart.kind)?.label ?? ''}, ${post.chart.rows.length} ${post.chart.rows.length === 1 ? 'row' : 'rows'}`
        : hasFigure(post)
          ? `${picLabel} · ${brief(figureName(post.figure), 22)}`
          : picLabel;
  /* posts, headers and profile pictures each show only what they use */
  const fmt = isAvatar(size) ? 'avatar' : isBanner(size) ? 'banner' : 'post';
  const pics = fmt === 'banner' ? PICS.filter(p => p.value === 'lines' || p.value === 'chart' || p.value === 'none') : PICS;

  return (
    <aside className="tp-side card" data-testid="thread-fields">
      <div className="head">
        <h2>
          {single ? 'Post' : `Post ${index + 1}`} {!single && <span className="tp-faint">of {n}</span>}
        </h2>
        <span className="sub">{CARD_SIZES[sizeOfPost(thread, post)].short}</span>
      </div>

      {fmt === 'avatar' && (
        <Section title="Profile picture" help={HELP['post:Profile picture']}>
          <div className="tp-hint">The Strike mark from the logo files, sized to sit inside the circle X and LinkedIn crop it to. Download it as a PNG and upload it as your profile picture.</div>
          <div className="row">
            <span className="label">Background</span>
            <div className="chips" role="radiogroup" aria-label="Background">
              {GROUND_OPTIONS.filter(g => g.value === 'dark' || g.value === 'green' || g.value === 'light').map(g => (
                <button key={g.value} className={`chip${ground === g.value ? ' on' : ''}`} onClick={() => set({ ground: g.value })} role="radio" aria-checked={ground === g.value} data-testid={`ground-${g.value}`}>
                  <span className="sw" style={{ background: g.swatch }} />
                  {g.label}
                </button>
              ))}
            </div>
          </div>
        </Section>
      )}

      {/* 1. the words: what the poster says comes first */}
      {fmt !== 'avatar' && (
      <>
      <div data-sec="words">
        <Section title="Words" help={HELP['post:Words']} {...sectionOf(openPart, 'words')} summary={brief(post.headline) || 'No headline yet'}>
          <Field label="Headline" hint={<>The biggest thing on the poster. 3–8 words read best. Put *stars* round a phrase to show it in {hlName}.</>}>
            <textarea className="tp-area" rows={3} value={post.headline} onChange={e => set({ headline: e.target.value })} placeholder="The big words" data-testid="headline" />
          </Field>
          {fmt === 'banner' && !isArticle(size) ? (
            <div className="tp-hint">A profile header carries its title only: no line under it, no small words on the picture.</div>
          ) : (
            <Field label="Line under the headline" hint="Optional, smaller and quieter: one sentence on what it means, or where a number comes from.">
              <textarea className="tp-area" rows={2} value={post.sub} onChange={e => set({ sub: e.target.value })} placeholder="A sentence under the headline" data-testid="sub" />
            </Field>
          )}
        </Section>
      </div>

      {/* 2. the picture, and only the settings for the one chosen */}
      <div data-sec="picture">
        <Section title={post.layout === 'listing' ? 'Logo and screen' : 'Picture'} help={HELP[post.layout === 'listing' ? 'post:Logo and screen' : 'post:Picture']} {...sectionOf(openPart, 'picture')} summary={picSum}>
          {post.layout === 'listing' ? (
            <ListingFields post={post} layout={layout} onUpload={onUpload} />
          ) : (
          <>
          <div className="tp-seg-mini wide tp-picseg" role="radiogroup" aria-label="Picture">
            {pics.map(p => (
              <button key={p.value} className={pic === p.value ? 'on' : ''} role="radio" aria-checked={pic === p.value} title={p.title} onClick={() => setPic(p.value)} data-testid={`sp-${p.value}`}>
                <span>{p.label}</span>
              </button>
            ))}
          </div>
          {hasFigure(post) && (
            <>
              <FigureChoice refx={post.figure} onChange={figure => set({ figure })} />
              <FigurePlaceField post={post} layout={layout} />
              {hasIcon(src) && <IconField post={post} onChange={figureIcon => set({ figureIcon })} />}
              {suggested.length > 0 && !hasIcon(src) && (
                <div className="tp-suggest">
                  <span className="tp-hint">Fits the headline</span>
                  <div className="tp-suggest-row">
                    {suggested.map(s => (
                      <button
                        key={s.id}
                        className={`tp-suggest-pic${post.figure.kind === 'library' && post.figure.id === s.id ? ' on' : ''}`}
                        title={s.title}
                        onClick={() => set({ figure: { kind: 'library', id: s.id } })}
                        data-testid={`suggest-${s.id}`}
                      >
                        <LibThumb id={s.id} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!hasIcon(src) && POSTER_SYSTEM.includes(post.layout) && <div className="tp-hint">The drawing sits back, darker and running off the edge, so the words lead.</div>}
            </>
          )}
          {post.visual === 'chart' && fmt === 'banner' && <div className="tp-hint">On a header the chart is drawn as shapes only: its labels and numbers would be too small to read.</div>}
          {post.visual === 'chart' && <ChartEditor chart={post.chart} onChange={chart => set({ chart })} panel={!POSTER_SYSTEM.includes(post.layout)} />}
          {post.visual === 'chart' && layout?.chartGhost && !GHOST_KINDS.includes(post.chart.kind) && <div className="tp-hint">Behind the big number only quiet bars, a line or an area are drawn, as hairlines: the number stays the main thing. Pick one of those, or another layout for this chart.</div>}
          {post.visual === 'chart' && <FigurePlaceField post={post} layout={layout} />}
          {(shot || post.visual === 'photo') && (
            <>
              <button className="tp-upload" onClick={onUpload} data-testid="upload">
                <IconUpload />
                <span>
                  <strong>{post.image ? 'Replace' : shot ? 'Add a screenshot or clip' : 'Add a photo or clip'}</strong>
                  <span className="tp-faint">{post.image ? post.image.name : 'Choose a file, drop it on the card, or paste it. Clips: MP4, MOV, moving GIF'}</span>
                </span>
              </button>
              {shot && POSTER_SYSTEM.includes(post.layout) && (
                <div className="row">
                  <span className="label">Words</span>
                  <Seg
                    value={post.side}
                    options={[
                      { value: 'left', label: 'Below the image' },
                      { value: 'right', label: 'Above the image' },
                    ]}
                    onChange={side => set({ side })}
                  />
                </div>
              )}
              {post.image && (
                <>
                  {post.image.clip && <ClipControls image={post.image} onChange={image => set({ image })} />}
                  <SliderRow label="Zoom" value={post.image.zoom} min={1} max={3} step={0.05} places={2} unit="×" onChange={v => set({ image: { ...post.image!, zoom: v } })} title="Zoom in on the part that matters" />
                  <div className="tp-hint">
                    {shot ? 'The screenshot fills the card edge to edge, at its own colors. Drag it on the card to show the part that matters.' : 'The photo fills the card, toned so the words read. Drag it on the card to choose what shows.'}
                  </div>
                  <button className="tp-link" onClick={() => set({ image: null })}>
                    Remove the picture
                  </button>
                </>
              )}
              {shot && post.layout === 'card' && (
                <>
                  <button className="tp-upload" onClick={onUploadBackdrop} data-testid="upload-backdrop">
                    <IconUpload />
                    <span>
                      <strong>{post.backdrop ? 'Replace the photo underneath' : 'Add a photo underneath'}</strong>
                      <span className="tp-faint">{post.backdrop ? post.backdrop.name : 'It fills the lower left, under the card, with a quiet dot screen over it'}</span>
                    </span>
                  </button>
                  {post.backdrop?.clip && <ClipControls image={post.backdrop} onChange={backdrop => set({ backdrop })} what="clip underneath" />}
                  {post.backdrop && (
                    <button className="tp-link" onClick={() => set({ backdrop: null })}>
                      Remove the photo
                    </button>
                  )}
                </>
              )}
            </>
          )}
          {post.visual === 'none' && <PatternChoice thread={thread} post={post} />}
          </>
          )}
        </Section>
      </div>
      </>
      )}

      {/* 3. the format */}
      {fmt !== 'avatar' && (
      <Section
        title={fmt === 'banner' ? 'Size' : 'Size and layout'}
        help={HELP[fmt === 'banner' ? 'post:Size' : 'post:Size and layout']}
        {...sectionOf(openPart, 'size')}
        summary={`${CARD_SIZES[size].short}${fmt === 'post' ? ` · ${LAYOUT_OPTIONS.find(o => o.value === post.layout)?.label ?? ''}` : ''}`}
      >
        <div className="row">
          <span className="label">Size</span>
          <Seg
            value={size}
            options={sizeFamily(size).map(s => ({
              value: s,
              label: CARD_SIZES[s].short,
              title: CARD_SIZES[s].label,
            }))}
            onChange={v => set({ size: v === thread.size ? null : v })}
          />
        </div>
        {fmt === 'banner' && <div className="tp-hint">The words keep clear of where your profile picture sits.</div>}
        {fmt === 'post' && (
        <>
        <div className="row">
          <span className="label">Layout</span>
          <select className="select" value={post.layout} onChange={e => set(e.target.value === 'listing' ? { layout: 'listing', visual: 'screenshot' } : { layout: e.target.value as Post['layout'] })} data-testid="layout" title={LAYOUT_OPTIONS.find(o => o.value === post.layout)?.title}>
            {LAYOUT_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        {(post.layout === 'poster' || post.layout === 'quiet') && !shot && (
          <div className="row">
            <span className="label">Words</span>
            <Seg
              value={post.side}
              options={
                post.layout === 'poster'
                  ? [
                      { value: 'left', label: 'Left' },
                      { value: 'right', label: 'Centered' },
                    ]
                  : [
                      { value: 'left', label: 'Centered' },
                      { value: 'right', label: 'Large, left' },
                    ]
              }
              onChange={side => set({ side })}
            />
          </div>
        )}
        {post.layout === 'standard' && (
          <div className="row">
            <span className="label">{post.visual === 'none' || post.visual === 'photo' ? 'Words' : 'Picture'}</span>
            <Seg
              value={post.side}
              options={
                size === 'landscape' && post.visual !== 'none' && post.visual !== 'photo'
                  ? [
                      { value: 'left', label: 'Left' },
                      { value: 'right', label: 'Right' },
                    ]
                  : [
                      { value: 'left', label: 'Top' },
                      { value: 'right', label: 'Bottom' },
                    ]
              }
              onChange={side => set({ side })}
            />
          </div>
        )}
        </>
        )}
        {brandBook && fmt === 'post' && post.visual !== 'photo' && (
          <div className="row">
            <span className="label">Background</span>
            <div className="chips" role="radiogroup" aria-label="Background">
              {GROUND_OPTIONS.map(g => (
                <button key={g.value} className={`chip${ground === g.value ? ' on' : ''}`} onClick={() => set({ ground: g.value === thread.ground ? null : g.value })} role="radio" aria-checked={ground === g.value} data-testid={`ground-${g.value}`}>
                  <span className="sw" style={{ background: g.swatch }} />
                  {g.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </Section>

      )}

      {/* 4. extras: off or quiet by default */}
      {fmt !== 'avatar' && (
      <Section title="Extras" help={HELP['post:Extras']} {...sectionOf(openPart, 'extras')} summary={post.animated ? 'Moving' : 'Still'}>
        {fmt === 'post' && !labelUnderLogo(post) && (
          <Field label="Label above the headline" hint="Optional. A word or two in small capitals.">
            <input className="text" value={post.eyebrow} onChange={e => set({ eyebrow: e.target.value })} placeholder="e.g. Trading hours" data-testid="eyebrow" />
          </Field>
        )}
        {fmt === 'post' && (
          <Field label="Details" hint={post.visual === 'none' ? 'Small capitals in the top corner, one per line.' : 'Small capitals at the bottom, one per line. Leave empty to keep the poster clean.'}>
            <textarea className="tp-area mono" rows={2} value={post.details} onChange={e => set({ details: e.target.value })} placeholder={'About 80 underlyings\nOpen 168 hours a week'} data-testid="details" />
          </Field>
        )}
        {canMove(post) && (
          <>
            <div className="row">
              <span className="label">Motion</span>
              <Seg
                value={post.animated ? 'on' : 'off'}
                options={[
                  { value: 'off', label: 'Still' },
                  { value: 'on', label: 'Animated' },
                ]}
                onChange={v => set({ animated: v === 'on' })}
              />
            </div>
            {post.animated && !clipsOf(post).length && <SliderRow label="Loop" value={post.duration ?? (hasFigure(post) ? own : loopOfPost(post, ground))} min={2} max={20} step={1} places={0} unit="s" onChange={v => set({ duration: v })} title="How long one loop lasts" />}
          </>
        )}
        {fmt === 'post' && (
        <div className="row">
          <span className="label">Logo</span>
          <Seg
            value={post.logo}
            options={[
              {
                value: 'auto',
                label: 'Auto',
                title: 'The full logo when it fits, else the mark',
              },
              { value: 'lockup', label: 'Full', title: 'The mark and STRIKE' },
              { value: 'mark', label: 'Mark', title: 'The mark alone' },
            ]}
            onChange={logo => set({ logo })}
          />
        </div>
        )}
        {fmt === 'post' && (
          <Toggle on={riskOn} onChange={v => set({ risk: v })}>
            Risk line on the card
          </Toggle>
        )}
        {fmt === 'post' && <div className="tp-hint">Only ads carry it. Most posts don't need it.</div>}
        {fmt === 'post' && (post.ground || post.size || post.risk !== null) && (
          <button className="tp-link" onClick={() => set({ ground: null, size: null, risk: null })}>
            This post differs from the {single ? 'others' : 'thread'} · use the usual look
          </button>
        )}
      </Section>
      )}

      {fmt === 'post' && !textOnCalendar && (
      <Section title="Text for X" help={HELP['post:Text for X']} {...sectionOf(openPart, 'xtext')} summary={post.text.trim() ? `${len} of ${X_LIMIT}` : 'Empty'}>
        <textarea className="tp-area" rows={4} value={post.text} placeholder="What the post says on X" onChange={e => set({ text: e.target.value })} data-testid="post-text" aria-label="Post text" />
        <div className="tp-count">
          <span className={`tp-meter${len > X_LIMIT ? ' over' : len > X_LIMIT - 20 ? ' near' : ''}`}>
            <span style={{ width: `${Math.min(100, (len / X_LIMIT) * 100)}%` }} />
          </span>
          <span className={len > X_LIMIT ? 'tp-over' : 'tp-faint'} data-testid="post-count">
            {len} / {X_LIMIT}
          </span>
        </div>
        {len > X_LIMIT && <div className="tp-warn">X allows {X_LIMIT}. Take out {len - X_LIMIT} characters, or split it into two posts.</div>}
        {numbered && n > 1 && (
          <div className="tp-hint">
            “{index + 1}/{n}” is added at the end. Links count as 23.
          </div>
        )}
      </Section>
      )}

      <Section title={single ? 'All posts' : 'Whole thread'} help={HELP[single ? 'post:All posts' : 'post:Whole thread']} {...sectionOf(openPart, 'all')}>
        <div className="tp-hint" style={{ marginTop: -4 }}>
          Set the usual look once: every post follows it unless you change that post.
        </div>
        <div className="row">
          <span className="label">Background</span>
          <div className="chips" role="radiogroup" aria-label="Usual ground">
            {GROUND_OPTIONS.map(g => (
              <button key={g.value} className={`chip${thread.ground === g.value ? ' on' : ''}`} onClick={() => setDefaults({ ground: g.value })} role="radio" aria-checked={thread.ground === g.value} data-testid={`thread-ground-${g.value}`}>
                <span className="sw" style={{ background: g.swatch }} />
                {g.label}
              </button>
            ))}
          </div>
        </div>
        <div className="row">
          <span className="label">Size</span>
          <Seg
            value={thread.size}
            options={SIZE_OPTIONS.map(o => ({
              value: o.value,
              label: o.short,
              title: o.label,
            }))}
            onChange={v => setDefaults({ size: v })}
          />
        </div>
        {thread.kind === 'thread' && (
          <>
            <Toggle on={thread.numberText} onChange={v => setDefaults({ numberText: v })}>
              Add “1/{n}” to each post’s text
            </Toggle>
            <Toggle on={thread.numberCards} onChange={v => setDefaults({ numberCards: v })}>
              Show “1/{n}” on the cards
            </Toggle>
          </>
        )}
        <button
          className="tp-link"
          disabled={busy}
          onClick={() => {
            if (window.confirm(`Start again from the examples? Your ${single ? 'posts' : 'thread'} here will be replaced.`)) {
              reset();
              setStatus({
                text: 'Started again from the examples.',
                tone: 'info',
              });
            }
          }}
        >
          Start again from the examples
        </button>
      </Section>
    </aside>
  );
}

/** The suggestions for a post: what was noticed, and the next step. */
function useAdvice(thread: Thread, post: Post, index: number, layout: CardLayout | null) {
  const fonts = useFonts();
  /* how big the headline sets in each size, for the size suggestion */
  const headlineSizes = useMemo(() => {
    if (!fonts) return undefined;
    const out: Partial<Record<CardSize, { size: number; overflow: boolean }>> = {};
    for (const s of ['landscape', 'square', 'portrait'] as const) {
      const L = layoutCard({ ...specOf(thread, post, index), size: s }, measure);
      out[s] = { size: L.headline?.font.size ?? 0, overflow: L.overflow };
    }
    return out;
  }, [fonts, thread, post, index]);
  return useMemo(() => adviseFor(thread, post, index, { layout, headlineSizes }), [thread, post, index, layout, headlineSizes]);
}

/* ---------- the whole tool ---------- */

/** Actions for the top bar. */
/** The post editor's one main action (download this post), shown at the top right of the bar like every editor's (the interface rule). */
const useMainAction = create<{ label: string; title: string; disabled: boolean; run: (() => void) | null }>(() => ({ label: 'Download PNG', title: '', disabled: false, run: null }));

export function ThreadActions() {
  const thread = useThread(s => s.thread);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 3200);
    return () => clearTimeout(t);
  }, [note]);
  const posts = thread.kind === 'posts';
  const main = useMainAction();
  /* designing for the calendar, Use this design is the one green action; downloading is for the day it goes out */
  const planEdit = useThread(s => !!s.planEdit);
  return (
    <div className="tp-actions-top">
      {note && <span className="tp-top-note">{note}</span>}
      {posts && main.run && (
        <button className={`btn ${planEdit ? 'soft' : 'primary'}`} onClick={main.run} disabled={main.disabled} title={main.title} data-testid="download">
          <IconDownload /> {main.label}
        </button>
      )}
      {!posts && (
        <button
          className="btn soft"
          onClick={async () => setNote((await copyText(threadText(thread))) ? `Copied all ${thread.posts.length} posts. Paste them into X one by one.` : "Your browser wouldn't copy. Select the text and copy it instead.")}
          title="Every post's text, separated by blank lines"
          data-testid="copy-all"
        >
          <IconText /> Copy all text
        </button>
      )}
      {!posts && (
      <button
        className="btn primary"
        disabled={saving}
        onClick={async () => {
          setSaving(true);
          try {
            const n = thread.posts.length;
            for (let i = 0; i < n; i++) {
              const p = thread.posts[i]!;
              setNote(`Saving image ${i + 1} of ${n}…`);
              download(await cardPng(thread, p, i), `${fileName(thread, p, i)}.png`);
              await new Promise(r => setTimeout(r, 350));
            }
            setNote(thread.posts.some(p => isMoving(p)) ? `Saved ${n} still images. For moving posts, download each MP4 from its post.` : posts ? `Saved ${n} images.` : `Saved ${n} images, numbered in thread order.`);
          } catch (e) {
            setNote(`Couldn't save the images: ${e instanceof Error ? e.message : String(e)}`);
          } finally {
            setSaving(false);
          }
        }}
        title="A PNG of every card"
        data-testid="download-all"
      >
        <IconDownload /> Download all
      </button>
      )}
    </div>
  );
}

export function ThreadTool() {
  const planEdit = useThread(s => !!s.planEdit);
  const thread = useThread(s => s.thread);
  const selectedId = useThread(s => s.selectedId);
  const category = useThread(s => s.category);
  const guideSeen = useThread(s => s.guideSeen);
  const index = Math.max(0, thread.posts.findIndex(p => p.id === selectedId));
  const post = thread.posts[index]!;
  const [layout, setLayout] = useState<CardLayout | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [video, setVideo] = useState<'mp4' | 'webm' | null | undefined>(undefined);
  const busy = status?.tone === 'busy';
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    void videoSupport(1600, 900).then(v => live && setVideo(v));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!status || status.tone === 'busy') return;
    const t = setTimeout(() => setStatus(null), status.tone === 'warn' ? 9000 : 5000);
    return () => clearTimeout(t);
  }, [status]);

  const onLayout = useCallback((L: CardLayout) => setLayout(L), []);
  const n = thread.posts.length;
  const name = fileName(thread, post, index);
  const moving = isMoving(post);

  /* a picture from a file, a drop or the clipboard: a screenshot unless the post asked for a photo */
  const takeFile = useCallback(
    async (f: File) => {
      const p = useThread.getState().thread.posts.find(x => x.id === post.id);
      if (!p) return;
      /* on a listing an SVG is the company's logo; any other picture is the trading screen */
      if (p.layout === 'listing' && (f.type === 'image/svg+xml' || /\.svg$/i.test(f.name))) {
        const r = await iconFromFile(f);
        if ('icon' in r) {
          useThread.getState().updatePost(p.id, { figureIcon: adoptUpload(p.figureIcon, r.icon as SvgIcon) });
          setStatus({ text: `The logo in dots is now ${f.name}.`, tone: 'ok' });
        } else setStatus({ text: r.error, tone: 'warn' });
        return;
      }
      /* a file dropped on the coin is its icon: an SVG, never a picture */
      if (hasFigure(p) && hasIcon(resolveFigure(p.figure))) {
        const r = await iconFromFile(f);
        if ('icon' in r) {
          useThread.getState().updatePost(p.id, { figureIcon: adoptUpload(p.figureIcon, r.icon as SvgIcon) });
          setStatus({ text: `The coin now shows ${f.name}.`, tone: 'ok' });
        } else
          setStatus({
            text: `${r.error} To use it as a screenshot instead, pick Screenshot under Picture first.`,
            tone: 'warn',
          });
        return;
      }
      try {
        const image = await addImage(f, text => setStatus({ text, tone: 'busy' }), CLIP_INTAKE);
        useThread.getState().updatePost(p.id, {
          /* a listing shows its screen from the top, on the side by the cross */
          image: p.layout === 'listing' ? { ...image, fx: 0, fy: 0 } : image,
          visual: p.visual === 'photo' && p.layout !== 'listing' ? 'photo' : 'screenshot',
          /* a clip moves: the card plays it and downloads as a video */
          ...(image.clip ? { animated: true } : {}),
        });
        const what = image.name.startsWith('Pasted') ? `the ${image.name.slice(7).toLowerCase()}` : image.name;
        setStatus({
          text: image.clip ? `Added ${what}. It loops on the card; choose the part under Picture.` : `Added ${what}. Drag it on the card to choose what shows.`,
          tone: 'ok',
        });
      } catch (e) {
        if (isCancel(e)) return setStatus({ text: 'Nothing was added.', tone: 'ok' });
        setStatus({
          text: e instanceof Error ? e.message : String(e),
          tone: 'warn',
        });
      }
    },
    [post.id],
  );

  /* paste a screenshot or a photo straight in (from this Mac, or copied on an iPhone), unless someone is pasting words into a field */
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (useThread.getState().mode === 'pro') return;
      const r = readPaste(e, { clips: true });
      if (!r) return;
      e.preventDefault();
      if ('file' in r) void takeFile(r.file);
      else setStatus({ text: r.note, tone: 'warn' });
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [takeFile]);

  const run = async (label: string, job: (signal: AbortSignal, progress: (d: number, t: number) => void) => Promise<Status>) => {
    const ac = new AbortController();
    setStatus({
      text: label,
      tone: 'busy',
      progress: 0,
      cancel: () => ac.abort(),
    });
    try {
      const done = await job(ac.signal, (d, t) =>
        setStatus({
          text: label,
          tone: 'busy',
          progress: d / t,
          cancel: () => ac.abort(),
        }),
      );
      setStatus(done);
    } catch (e) {
      if (ac.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) setStatus({ text: 'Cancelled.', tone: 'info' });
      else
        setStatus({
          text: `That didn't work: ${e instanceof Error ? e.message : String(e)}`,
          tone: 'warn',
        });
    }
  };

  const copyPostText = async () => {
    const ok = await copyText(postText(post.text, index, n, thread.kind === 'thread' && thread.numberText));
    setStatus(
      ok
        ? { text: 'Copied. Paste it into your post on X.', tone: 'ok' }
        : {
            text: "Your browser wouldn't copy. Select the text and copy it instead.",
            tone: 'warn',
          },
    );
  };

  const copyPostImage = async () => {
    /* straight from the click, so the browser lets us at the clipboard */
    const ok = await copyImage(cardPng(thread, post, index));
    setStatus(
      ok
        ? {
            text: moving ? 'Copied the still picture. Paste it into your post. For motion, download the MP4.' : 'Copied the image. Paste it into your post.',
            tone: 'ok',
          }
        : {
            text: "Your browser won't copy images. Use Download PNG, then attach the file.",
            tone: 'warn',
          },
    );
  };

  const savePng = () =>
    run('Making the PNG…', async () => {
      const blob = await cardPng(thread, post, index);
      download(blob, `${name}.png`);
      return {
        text: `Downloaded ${name}.png. Attach it to your post.`,
        tone: 'ok',
      };
    });

  const saveVideo = () =>
    run('Making the video…', async (signal, onProgress) => {
      const { blob, ext, note } = await cardVideo(thread, post, index, {
        signal,
        onProgress,
      });
      download(blob, `${name}.${ext}`);
      if (ext === 'webm')
        return {
          text: `Downloaded ${name}.webm (${mb(blob.size)}). X doesn't take WebM: use the GIF, or make the MP4 in Chrome, Edge or Safari.`,
          tone: 'warn',
        };
      return {
        text: `Downloaded ${name}.mp4 (${mb(blob.size)}).${soundOf(post) && !note ? " It carries the clip's sound." : ''} Attach it to your post.${note ? ` ${note}` : ''}`,
        tone: note ? 'warn' : 'ok',
      };
    });

  const saveGif = () =>
    run('Making the GIF…', async (signal, onProgress) => {
      const blob = await cardGif(thread, post, index, { signal, onProgress });
      download(blob, `${name}.gif`);
      if (blob.size > GIF_LIMIT)
        return {
          text: `Downloaded ${name}.gif, but it's ${mb(blob.size)}: over X's 15 MB limit for GIFs. Use the MP4, or a shorter loop.`,
          tone: 'warn',
        };
      return {
        text: `Downloaded ${name}.gif (${mb(blob.size)}). Attach it to your post.`,
        tone: 'ok',
      };
    });

  const pal = PALETTES[groundOfPost(thread, post)];
  const { setGuideSeen, setTour } = useThread.getState();
  const advice = useAdvice(thread, post, index, layout);
  /* a first visit starts in the gallery: pick a design, then the tour shows the controls */
  useEffect(() => {
    if (!guideSeen) {
      setGuideSeen(true);
      setTour(0);
      openGallery(category === 'thread' ? 'threads' : 'posts');
    }
  }, [guideSeen, setGuideSeen, setTour, category]);
  const [more, setMore] = useState(false);
  const [opening, setOpening] = useState(false);
  const inPro = usePro(s => s.docs.some(d => d.from?.postId === post.id));
  const upload = () => fileInput.current?.click();
  /* the card layout's second picture: the photo under the card */
  const backInput = useRef<HTMLInputElement>(null);
  const uploadBackdrop = () => backInput.current?.click();
  const takeBackdrop = async (f: File) => {
    try {
      const backdrop = await addImage(f, text => setStatus({ text, tone: 'busy' }), CLIP_INTAKE);
      useThread.getState().updatePost(post.id, { backdrop, ...(backdrop.clip ? { animated: true } : {}) });
      setStatus({ text: `Added ${backdrop.name.startsWith('Pasted') ? `the ${backdrop.name.slice(7).toLowerCase()}` : backdrop.name} under the card.`, tone: 'ok' });
    } catch (e) {
      if (isCancel(e)) return setStatus({ text: 'Nothing was added.', tone: 'ok' });
      setStatus({ text: e instanceof Error ? e.message : String(e), tone: 'warn' });
    }
  };

  const saveMain = () => (moving && video !== null ? saveVideo() : savePng());
  /* the main action sits at the top right (ThreadActions); with a thread, that is Download all, and this post's download is an ordinary button here */
  const mainLabel = `Download ${moving && video !== null ? (video === 'webm' ? 'WebM' : 'MP4') : 'PNG'}`;
  const dims = CARD_SIZES[sizeOfPost(thread, post)];
  const mainTitle = moving ? 'A video of the card, looping once' : `${dims.width}×${dims.height} PNG`;
  const saveRef = useRef(saveMain);
  saveRef.current = saveMain;
  useEffect(() => {
    useMainAction.setState({ label: mainLabel, title: mainTitle, disabled: busy, run: () => saveRef.current() });
  }, [mainLabel, mainTitle, busy]);
  useEffect(() => () => useMainAction.setState({ run: null }), []);
  return (
    <div className={`tp${category === 'thread' ? '' : ' solo'}`} data-testid="thread-tool">
      {/* the post list is for building a thread; a single post opens from the gallery and goes back to it */}
      {category === 'thread' && <PostList thread={thread} selectedId={post.id} onNew={() => openGallery('posts', 'thread')} />}
      <main className="tp-stage" style={{ ['--tp-ground' as string]: pal.ground }}>
        <Stage thread={thread} post={post} index={index} layout={layout} onLayout={onLayout} onFile={f => void takeFile(f)} onNote={text => setStatus({ text, tone: 'warn' })}>
          <TipsBadge post={post} list={advice} onUpload={upload} />
        </Stage>
        <div className="tp-bar">
          <div className="tp-bar-actions" role="toolbar" aria-label="Copy or download this post">
            {/* another look is for posts: headers and profile pictures have one layout each */}
            {SIZE_ORDER.includes(sizeOfPost(thread, post)) && (
              <>
                <AnotherLook thread={thread} post={post} index={index} />
                <span className="tp-sep" />
              </>
            )}
            {category === 'thread' && (
              <button className="btn soft" onClick={saveMain} disabled={busy} data-testid="download" title={mainTitle}>
                <IconDownload /> {mainLabel}
              </button>
            )}
            <button className="btn soft" onClick={copyPostImage} disabled={busy} data-testid="copy-image" title="Copy the card as a picture">
              <IconImage /> Copy image
            </button>
            <button className="btn soft" onClick={copyPostText} disabled={busy} data-testid="copy-text" title="Copy this post's text">
              <IconText /> Copy text
            </button>
            <button className={`btn soft${more ? ' on' : ''}`} onClick={() => setMore(!more)} aria-expanded={more} data-testid="more-downloads">
              More
            </button>
            <span className="tp-sep" />
            {/* a calendar post's design saves to the calendar, its cards finished in Pro too */}
            {planEdit ? null : <AddToCalendarButton disabled={busy} />}
            {(
            <button
              className="btn soft pro-open"
              disabled={busy || opening}
              onClick={async () => {
                setOpening(true);
                try {
                  await openInPro(thread, post, index);
                } finally {
                  setOpening(false);
                }
              }}
              title={inPro ? 'Carry on with this design in Pro' : 'Every part of this design as a layer you can move, resize and stack, with your own words, pictures and dots'}
              data-testid="open-pro"
            >
              {opening ? 'Opening…' : inPro ? 'Carry on in Pro' : 'Open in Pro'}
            </button>
            )}
          </div>
          {more && (
          <div className="tp-bar-actions tp-more" role="toolbar" aria-label="Other downloads">
            <button className="btn soft" onClick={savePng} disabled={busy} data-testid="download-png" title={`${CARD_SIZES[sizeOfPost(thread, post)].width}×${CARD_SIZES[sizeOfPost(thread, post)].height} PNG`}>
              <IconDownload /> PNG
            </button>
            <button
              className="btn soft"
              onClick={saveVideo}
              disabled={busy || !moving || video === null}
              data-testid="download-mp4"
              title={!moving ? 'Turn on Animated (under Picture) to make a video' : video === null ? "This browser can't make videos" : 'A video of the card, looping once'}
            >
              <IconDownload /> {video === 'webm' ? 'WebM' : 'MP4'}
            </button>
            <button className="btn soft" onClick={saveGif} disabled={busy || !moving} data-testid="download-gif" title={moving ? 'A looping GIF at half size, to stay under X’s 15 MB' : 'Turn on Animated (under Picture) to make a GIF'}>
              <IconDownload /> GIF
            </button>
            {category === 'posts' && !planEdit && (
              <>
                <span className="tp-sep" />
                <button
                  className="btn soft danger"
                  disabled={thread.posts.length < 2}
                  title={thread.posts.length < 2 ? 'Your only post: make another before deleting this one' : 'Delete this post'}
                  onClick={() => {
                    if (!window.confirm("Delete this post? This can't be undone.")) return;
                    useThread.getState().removePost(post.id);
                    openGallery('recent');
                  }}
                  data-testid="delete-post"
                >
                  <IconTrash /> Delete
                </button>
              </>
            )}
          </div>
          )}
          <div className={`tp-status ${status?.tone ?? ''}`} role="status" aria-live="polite" data-testid="status">
            {status?.tone === 'busy' && (
              <span className="tp-progress">
                <span
                  style={{
                    width: `${Math.round((status.progress ?? 0) * 100)}%`,
                  }}
                />
              </span>
            )}
            <span className="tp-status-text">{status ? `${status.text}${status.tone === 'busy' && status.progress ? ` ${Math.round(status.progress * 100)}%` : ''}` : moving ? 'Moving cards download as MP4 (best on X) or GIF.' : 'Copy the text and the image, then paste both into a post.'}</span>
            {status?.cancel && (
              <button className="btn small soft" onClick={status.cancel} data-testid="cancel">
                Cancel
              </button>
            )}
          </div>
        </div>
      </main>
      <Inspector thread={thread} post={post} index={index} layout={layout} setStatus={setStatus} busy={busy} onUpload={upload} onUploadBackdrop={uploadBackdrop} />
      <input
        ref={backInput}
        type="file"
        accept={ACCEPT_CLIPS}
        hidden
        data-testid="backdrop-file"
        onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void takeBackdrop(f);
        }}
      />
      {guideSeen && <Tour />}
      <ClipPartDialog />
      <input
        ref={fileInput}
        type="file"
        accept={ACCEPT_CLIPS}
        hidden
        data-testid="file"
        onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void takeFile(f);
        }}
      />
    </div>
  );
}
