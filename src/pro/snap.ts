/* Snapping on the Pro canvas: a moved or resized box lines up with the
   card's edges, middle and margins, and with the edges and middles of the
   other layers, when it comes within a few pixels of one. */
import { posterScale } from '../social/layout';
import { bounds, type Layer } from './model';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A line something snapped to, to draw while dragging. */
export interface Guide {
  axis: 'x' | 'y';
  v: number;
}

export interface Targets {
  xs: number[];
  ys: number[];
}

/** The card's margins: the posters' own side margin. */
export const marginOf = (w: number, h: number) => posterScale(w, h).side;

/** Everything a box can line up with: the card's edges, middle and margins, and the other layers' edges and middles. */
export function targetsOf(card: { w: number; h: number }, others: Layer[]): Targets {
  const m = marginOf(card.w, card.h);
  const xs = [0, m, card.w / 2, card.w - m, card.w];
  const ys = [0, m, card.h / 2, card.h - m, card.h];
  for (const l of others) {
    if (l.hidden) continue;
    const b = bounds(l);
    /* the background covers the card: its edges are the card's */
    if (b.w >= card.w - 1 && b.h >= card.h - 1) continue;
    xs.push(b.x, b.x + b.w / 2, b.x + b.w);
    ys.push(b.y, b.y + b.h / 2, b.y + b.h);
  }
  return { xs, ys };
}

/** The nearest target to any of `points` within `thr`: how far to shift, and where the line is. */
function nearest(points: number[], targets: number[], thr: number): { d: number; v: number } | null {
  let best: { d: number; v: number } | null = null;
  for (const p of points)
    for (const t of targets) {
      const d = t - p;
      if (Math.abs(d) <= thr && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, v: t };
    }
  return best;
}

/** A box moved by (dx, dy), snapped by its edges or middle. */
export function snapMove(box: Box, dx: number, dy: number, t: Targets, thr: number): { dx: number; dy: number; guides: Guide[] } {
  const x = box.x + dx;
  const y = box.y + dy;
  const sx = nearest([x, x + box.w / 2, x + box.w], t.xs, thr);
  const sy = nearest([y, y + box.h / 2, y + box.h], t.ys, thr);
  const guides: Guide[] = [];
  if (sx) guides.push({ axis: 'x', v: sx.v });
  if (sy) guides.push({ axis: 'y', v: sy.v });
  return { dx: dx + (sx?.d ?? 0), dy: dy + (sy?.d ?? 0), guides };
}

/** One edge being dragged (a resize), snapped on its own. */
export function snapEdge(v: number, targets: number[], thr: number): { v: number; guide: number | null } {
  const s = nearest([v], targets, thr);
  return s ? { v: v + s.d, guide: s.v } : { v, guide: null };
}

export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/**
 * A box resized by dragging one of its handles by (dx, dy) in the box's own (unturned) frame.
 * `keep`: keep its proportions (a corner handle). The edge opposite the handle stays put; the box never goes below `min` px.
 */
export function resizeBox(box: Box, h: Handle, dx: number, dy: number, keep: boolean, min = 4): Box {
  let { x, y, w, h: ht } = box;
  const right = x + w;
  const bottom = y + ht;
  if (h.includes('e')) w = Math.max(min, w + dx);
  if (h.includes('w')) w = Math.max(min, w - dx);
  if (h.includes('s')) ht = Math.max(min, ht + dy);
  if (h.includes('n')) ht = Math.max(min, ht - dy);
  if (keep && box.w > 0 && box.h > 0) {
    const ratio = box.w / box.h;
    if (h === 'n' || h === 's') w = ht * ratio;
    else if (h === 'e' || h === 'w') ht = w / ratio;
    else if (w / ratio > ht) ht = w / ratio;
    else w = ht * ratio;
  }
  if (h.includes('w')) x = right - w;
  else if (!h.includes('e')) x = box.x + (box.w - w) / 2;
  if (h.includes('n')) y = bottom - ht;
  else if (!h.includes('s')) y = box.y + (box.h - ht) / 2;
  return { x, y, w, h: ht };
}

/** A resize of an upright box, with its moving edges snapped to the targets. */
export function snapResize(box: Box, h: Handle, dx: number, dy: number, keep: boolean, t: Targets, thr: number): { box: Box; guides: Guide[] } {
  const guides: Guide[] = [];
  let ddx = dx;
  let ddy = dy;
  if (h.includes('e')) {
    const s = snapEdge(box.x + box.w + dx, t.xs, thr);
    ddx = s.v - box.x - box.w;
    if (s.guide !== null) guides.push({ axis: 'x', v: s.guide });
  } else if (h.includes('w')) {
    const s = snapEdge(box.x + dx, t.xs, thr);
    ddx = s.v - box.x;
    if (s.guide !== null) guides.push({ axis: 'x', v: s.guide });
  }
  if (h.includes('s')) {
    const s = snapEdge(box.y + box.h + dy, t.ys, thr);
    ddy = s.v - box.y - box.h;
    if (s.guide !== null) guides.push({ axis: 'y', v: s.guide });
  } else if (h.includes('n')) {
    const s = snapEdge(box.y + dy, t.ys, thr);
    ddy = s.v - box.y;
    if (s.guide !== null) guides.push({ axis: 'y', v: s.guide });
  }
  /* keeping proportions, only the snapped side's guide still holds */
  const out = resizeBox(box, h, ddx, ddy, keep);
  return { box: out, guides: keep ? guides.slice(0, 1) : guides };
}

/** An angle snapped to 15° steps when asked, else to the nearest right angle within 3°. */
export function snapAngle(deg: number, steps: boolean): number {
  const a = ((deg % 360) + 360) % 360;
  if (steps) return (Math.round(a / 15) * 15) % 360;
  const r = Math.round(a / 90) * 90;
  return Math.abs(a - r) <= 3 ? r % 360 : Math.round(a * 10) / 10;
}
