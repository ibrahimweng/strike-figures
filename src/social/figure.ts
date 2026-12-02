/* The illustration on a card: found from its reference, redrawn for the
   card's ground, and rendered as SVG frames. */
import { frameCount, frameSvg, motionOf, playingKind, sceneAt } from '../anim/motion';
import { renderScene } from '../engine/render';
import { LIBRARY, libraryScene } from '../library';
import { figureGround, PALETTES, type PostGround } from './layout';
import { onGround } from '../model/ground';
import { useStore } from '../model/store';
import type { Scene } from '../model/types';
import { type FigureIcon, type FigureRef, type Post, POSTER_SYSTEM } from './types';

/* Cards are seen small on X (a 1600 px card shows about 500 px wide), so lines are drawn heavier than in the editor. */
const LINE_BOOST = 1.7;

/* ---------- a changeable icon on an illustration's face (the coin) ---------- */

/** The objects whose face icon a post may change: named "… (icon)" and carrying a decal. */
const holdsIcon = (o: Scene['objects'][number]) => /\(icon\)$/.test(o.name) && !!o.decal;
export const hasIcon = (sc: Scene | null) => !!sc && sc.objects.some(holdsIcon);

/** Sizes on the coin's face: a ticker smaller the longer it is; a logo and the mark fill the face inside the rim. */
const TEXT_SIZE = [26, 26, 26, 21, 17, 14, 12];
const LOGO_SIZE = 66;
const MARK_SIZE = 58;

const iconCache = new WeakMap<Scene, Map<string, Scene>>();

/** The figure with the post's icon on its face; the same Scene for the same icon, so drawings are cached. */
export function withIcon(sc: Scene, icon: FigureIcon | null): Scene {
  if (!icon || !hasIcon(sc)) return sc;
  const key = JSON.stringify(icon);
  let m = iconCache.get(sc);
  if (!m) iconCache.set(sc, (m = new Map()));
  let out = m.get(key);
  if (!out) {
    out = JSON.parse(JSON.stringify(sc)) as Scene;
    for (const o of out.objects) {
      if (!holdsIcon(o)) continue;
      const d = o.decal!;
      if (icon.kind === 'text') {
        const text = icon.text.replace(/\s+/g, ' ').trim().slice(0, 6) || 'XYZ';
        Object.assign(d, { kind: 'text', text, source: text, paths: [], size: TEXT_SIZE[text.length] ?? 12, mode: 'fill' });
      } else if (icon.kind === 'svg' && icon.paths.length) Object.assign(d, { kind: 'svg', paths: icon.paths, cut: icon.cut, evenodd: icon.evenodd, source: icon.source, size: LOGO_SIZE, mode: 'fill' });
      else if (icon.kind === 'strike') Object.assign(d, { kind: 'strike', paths: [], source: 'Strike logo', size: MARK_SIZE, mode: 'fill' });
    }
    if (m.size > 12) m.delete(m.keys().next().value!);
    m.set(key, out);
  }
  return out;
}

/** Only the icon on a figure's face, as SVG on a clear ground: laid over the figure when it is drawn in dots, so the token stays crisp. */
export function iconOnlySvg(sc: Scene, ground: PostGround): string | null {
  if (!hasIcon(sc)) return null;
  const out = JSON.parse(JSON.stringify(cardScene(sc, ground, { animated: false, duration: null }, 'panel'))) as Scene;
  const clear = 'rgba(0,0,0,0)';
  out.labels = [];
  out.lines = [];
  for (const o of out.objects) {
    o.style = { ...o.style, outline: clear, crease: clear, fill: 'none' };
    o.faces = { top: { fill: null, dots: null }, bottom: { fill: null, dots: null }, sides: {} };
    o.shadow = { ...o.shadow, enabled: false };
    o.guides = false;
    if (!holdsIcon(o)) o.decal = null;
  }
  return figureSvg(out, 0, 'ic');
}

/** A post's illustration, with its icon. */
export function postFigure(post: Post): Scene | null {
  const sc = resolveFigure(post.figure);
  return sc ? withIcon(sc, post.figureIcon) : null;
}

export function resolveFigure(ref: FigureRef): Scene | null {
  if (ref.kind === 'library') return libraryScene(ref.id);
  return useStore.getState().scenes.find(s => s.id === ref.id) ?? ref.snapshot ?? null;
}

export function figureName(ref: FigureRef): string {
  if (ref.kind === 'library') {
    const it = LIBRARY.find(x => x.id === ref.id);
    return it ? `${it.code} ${it.title}` : ref.id;
  }
  return useStore.getState().scenes.find(s => s.id === ref.id)?.name ?? ref.name;
}

const HEX = /^#[0-9a-f]{6}$/i;

/** The figure as it sits on a card: redrawn for the ground, faces filled in the panel's color (so the panel's grid stays behind them) or, drawn from a corner, the ground's own, lines heavier, and moving or still. */
export function cardScene(sc: Scene, ground: PostGround, motion: { animated: boolean; duration: number | null }, faces: 'panel' | 'ground' = 'panel'): Scene {
  const pal = PALETTES[ground];
  const fg = figureGround(ground);
  /* the figure's own ground color, swapped for the card's panel or ground */
  const from = PALETTES[fg].ground.toUpperCase();
  const fill = faces === 'ground' && !pal.gradient ? pal.ground : pal.panel;
  const json = JSON.stringify(onGround(sc, fg), (_k, v) => (typeof v === 'string' && HEX.test(v) && v.toUpperCase() === from ? fill : v));
  const out = JSON.parse(json) as Scene;
  /* a figure drawn large from a corner sits back: its labels would compete with the headline */
  if (faces === 'ground') out.labels = [];
  out.theme.lineWidth *= LINE_BOOST;
  for (const o of out.objects) if (o.style.lineWidth != null) o.style.lineWidth *= LINE_BOOST;
  const m = motionOf(sc);
  out.motion = motion.animated
    ? { kind: m.kind === 'none' ? 'designed' : m.kind, duration: motion.duration ?? m.duration }
    : { kind: 'none', duration: m.duration };
  return out;
}

/** A post's figure, ready for its card, or null if it can't be found or the post has no illustration. */
export function postScene(post: Post, ground: PostGround, animated = post.animated): Scene | null {
  if (!hasFigure(post) || post.figureStyle === 'dots') return null;
  const sc = postFigure(post);
  return sc ? cardScene(sc, ground, { animated, duration: post.duration }, facesOf(post)) : null;
}

/** Whether a post's illustration is drawn in lines (not dots). */
export const figureInLines = (post: Post) => hasFigure(post) && post.figureStyle !== 'dots';

/** Whether a post's picture is an illustration. */
export const hasFigure = (post: Post) => post.visual === 'panel' || post.visual === 'corner';
/** Corner figures and every drawing in the poster system sit straight on the ground (faces in the ground color, line art, no labels to compete with the headline); panel figures on the panel. */
export const facesOf = (post: Post): 'panel' | 'ground' => (post.visual === 'corner' || POSTER_SYSTEM.includes(post.layout) ? 'ground' : 'panel');

/** One frame of the figure as SVG (t in [0, 1); 0 is the still picture). */
export const figureSvg = (sc: Scene, t: number, idPrefix: string) => frameSvg(sc, t, { clipHidden: true, background: false, idPrefix });

export const loopSeconds = (sc: Scene) => motionOf(sc).duration;
export const loopFrames = (sc: Scene, fps: number) => frameCount(sc, fps);

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const boxes = new WeakMap<Scene, Box>();

/** Where the drawing actually is on a figure's artboard, over its whole loop when it moves its shapes, so the framing holds still while it plays and doesn't jump when motion is switched on. */
const bare = new WeakMap<Scene, Scene>();
/** The scene without its labels, kept so its measured box is too: a drawing on the ground of a poster shows none. */
export function withoutLabels(sc: Scene): Scene {
  let o = bare.get(sc);
  if (!o) {
    o = { ...sc, labels: [] };
    bare.set(sc, o);
  }
  return o;
}

const drawn = new WeakMap<Scene, Box>();
/** What a figure actually draws on its artboard (contentBox may be widened to center on its focus). */
export function drawnBox(src: Scene): Box {
  contentBox(src);
  return drawn.get(src)!;
}

export function contentBox(src: Scene): Box {
  const hit = boxes.get(src);
  if (hit) return hit;
  const m = motionOf(src);
  const sc: Scene = { ...src, motion: { kind: m.kind === 'none' ? 'designed' : m.kind, duration: m.duration } };
  const kind = playingKind(sc);
  const ts = kind === 'turn' || kind === 'designed' ? [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6] : [0];
  let b: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const add = (x0: number, y0: number, x1: number, y1: number) => {
    if (![x0, y0, x1, y1].every(Number.isFinite)) return;
    b = { minX: Math.min(b.minX, x0), minY: Math.min(b.minY, y0), maxX: Math.max(b.maxX, x1), maxY: Math.max(b.maxY, y1) };
  };
  /* the object carrying the token (the coin) is the focus: the box is widened to be even on both sides of it, so cards center on it */
  let fx0 = Infinity;
  let fx1 = -Infinity;
  for (const t of ts) {
    const at = sceneAt(sc, t);
    const focus = new Set(at.objects.filter(holdsIcon).map(o => o.id));
    const model = renderScene(at);
    for (const l of model.layers) {
      add(l.bbox.minX, l.bbox.minY, l.bbox.maxX, l.bbox.maxY);
      if (focus.has(l.objectId)) {
        fx0 = Math.min(fx0, l.bbox.minX);
        fx1 = Math.max(fx1, l.bbox.maxX);
      }
    }
    /* construction lines and labels, where the renderer reports them, count too */
    const loose = model as unknown as { linesUnder?: { pts?: { x: number; y: number }[] }[]; linesOver?: { pts?: { x: number; y: number }[] }[]; labels?: { ink?: Box }[]; groundLabels?: { ink?: Box }[] };
    for (const l of [...(loose.linesUnder ?? []), ...(loose.linesOver ?? [])]) for (const q of l.pts ?? []) add(q.x, q.y, q.x, q.y);
    for (const l of [...(loose.labels ?? []), ...(loose.groundLabels ?? [])]) if (l.ink) add(l.ink.minX, l.ink.minY, l.ink.maxX, l.ink.maxY);
  }
  if (!Number.isFinite(b.minX) || b.maxX - b.minX < 1 || b.maxY - b.minY < 1) b = { minX: 0, minY: 0, maxX: src.artboard.width, maxY: src.artboard.height };
  drawn.set(src, b);
  if (Number.isFinite(fx0) && b.maxX - b.minX >= 1) {
    const fx = (fx0 + fx1) / 2;
    const half = Math.max(fx - b.minX, b.maxX - fx);
    b = { ...b, minX: fx - half, maxX: fx + half };
  }
  boxes.set(src, b);
  return b;
}
