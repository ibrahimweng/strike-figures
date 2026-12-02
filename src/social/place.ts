/* Moving and scaling a drawing on a card: what it can line up with, and how it snaps.

   Everything here is in card pixels and works on the box the drawing
   actually draws (render.ts figureBox); placeForBox turns a box back into
   the place a post keeps per size. */
import { CAP, type CardLayout, GRID, posterScale, type Rect, type TextBlock } from './layout';

export type SnapKind = 'margin' | 'grid' | 'center' | 'words' | 'edge' | 'bleed';
export interface SnapLine {
  v: number;
  kind: SnapKind;
}

/** How far a drawing runs off the right or bottom edge at the bleed stop: a quarter of it, like scene-setting drawings. */
export const BLEED = 0.25;
/** Scales a moved drawing may take, against the layout's own. */
export const MIN_K = 0.3;
export const MAX_K = 3;

/** The card's margins: sides, top and bottom. */
export function marginsOf(L: CardLayout) {
  const s = posterScale(L.width, L.height);
  return { left: s.side, right: L.width - s.side, top: s.top, bottom: L.height - s.side };
}

/** The ink of a block of words: each line's box. */
function lineBoxes(b: TextBlock | null): Rect[] {
  if (!b) return [];
  return b.lines.map(l => {
    const w = l.line.width;
    const x = b.align === 'right' ? b.x - w : b.align === 'center' ? b.x - w / 2 : b.x;
    return { x, y: l.baseline - CAP * b.font.size, w, h: CAP * b.font.size };
  });
}

/** The words on the card (headline, the line under it, eyebrow, number), as boxes. */
export function wordBoxes(L: CardLayout): Rect[] {
  return [L.eyebrow, L.headline, L.sub, L.number].flatMap(lineBoxes);
}

/** The lines a drawing snaps to, across (x) and down (y): margins, the 50 px grid, the middle, the words, the edges, and the bleed stops for a box `w` wide and `h` tall. */
export function snapLines(L: CardLayout, size: { w: number; h: number }): { x: SnapLine[]; y: SnapLine[] } {
  const W = L.width;
  const H = L.height;
  const m = marginsOf(L);
  const x: SnapLine[] = [
    { v: m.left, kind: 'margin' },
    { v: m.right, kind: 'margin' },
    { v: W / 2, kind: 'center' },
    { v: 0, kind: 'edge' },
    { v: W, kind: 'edge' },
    { v: W + BLEED * size.w, kind: 'bleed' },
  ];
  const y: SnapLine[] = [
    { v: m.top, kind: 'margin' },
    { v: m.bottom, kind: 'margin' },
    { v: H / 2, kind: 'center' },
    { v: 0, kind: 'edge' },
    { v: H, kind: 'edge' },
    { v: H + BLEED * size.h, kind: 'bleed' },
  ];
  for (let g = GRID; g < W; g += GRID) x.push({ v: g, kind: 'grid' });
  for (let g = GRID; g < H; g += GRID) y.push({ v: g, kind: 'grid' });
  /* the words: the text column's edges, the headline's top and its last baseline, and the last baseline of the line under it */
  const words = [L.headline, L.sub].flatMap(lineBoxes);
  if (words.length) {
    x.push({ v: Math.min(...words.map(r => r.x)), kind: 'words' });
    x.push({ v: Math.max(...words.map(r => r.x + r.w)), kind: 'words' });
  }
  const head = lineBoxes(L.headline);
  if (head.length) {
    y.push({ v: head[0]!.y, kind: 'words' });
    y.push({ v: head[head.length - 1]!.y + head[head.length - 1]!.h, kind: 'words' });
  }
  const sub = lineBoxes(L.sub);
  if (sub.length) y.push({ v: sub[sub.length - 1]!.y + sub[sub.length - 1]!.h, kind: 'words' });
  return { x, y };
}

/** Snap a start, a middle or an end (offsets 0, size/2, size from `at`) to the nearest line within `thr`: how far to shift, and the line. */
function nearest(at: number, size: number, lines: SnapLine[], thr: number): { d: number; line: SnapLine } | null {
  let best: { d: number; line: SnapLine } | null = null;
  for (const a of [0, size / 2, size]) {
    for (const line of lines) {
      const d = line.v - (at + a);
      if (Math.abs(d) <= thr && (!best || better({ d, line }, best))) best = { d, line };
    }
  }
  return best;
}

/** Within reach, the line that says more wins: the words, then the middle, the margins, the bleed stop and the edges; the grid only when nothing else is near. Among equals, the nearer. */
const rank = (k: SnapKind) => ['words', 'center', 'margin', 'bleed', 'edge', 'grid'].indexOf(k);
const better = (a: { d: number; line: SnapLine }, b: { d: number; line: SnapLine }) => rank(a.line.kind) < rank(b.line.kind) || (rank(a.line.kind) === rank(b.line.kind) && Math.abs(a.d) < Math.abs(b.d));

export interface Guides {
  x: SnapLine | null;
  y: SnapLine | null;
}

/** The box moved by (dx, dy), its left, middle or right and its top, middle or bottom snapped to the nearest lines within `thr`. */
export function snapMove(L: CardLayout, box: Rect, dx: number, dy: number, thr: number): { box: Rect; guides: Guides } {
  const lines = snapLines(L, box);
  const x0 = box.x + dx;
  const y0 = box.y + dy;
  const sx = nearest(x0, box.w, lines.x, thr);
  const sy = nearest(y0, box.h, lines.y, thr);
  return { box: { ...box, x: x0 + (sx?.d ?? 0), y: y0 + (sy?.d ?? 0) }, guides: { x: sx?.line ?? null, y: sy?.line ?? null } };
}

export type Corner = 'nw' | 'ne' | 'sw' | 'se';

/** The box scaled by dragging one corner by (dx, dy), the opposite corner held still and the shape kept; the moving corner snaps to the nearest line within `thr`. Widths stay within [minW, maxW]. */
export function snapScale(L: CardLayout, box: Rect, corner: Corner, dx: number, dy: number, thr: number, minW: number, maxW: number): { box: Rect; guides: Guides } {
  const sx = corner === 'ne' || corner === 'se' ? 1 : -1;
  const sy = corner === 'sw' || corner === 'se' ? 1 : -1;
  const ax = sx > 0 ? box.x : box.x + box.w;
  const ay = sy > 0 ? box.y : box.y + box.h;
  const aspect = box.h / Math.max(1e-6, box.w);
  /* how far along its diagonal the corner was pulled */
  const diag = Math.hypot(box.w, box.h);
  const ux = (sx * box.w) / diag;
  const uy = (sy * box.h) / diag;
  const cx = ax + sx * box.w + dx;
  const cy = ay + sy * box.h + dy;
  let w = (((cx - ax) * ux + (cy - ay) * uy) / diag) * box.w;
  w = Math.min(maxW, Math.max(minW, w));
  /* the moving corner snaps: across or down, whichever is nearer a line */
  const lines = snapLines(L, { w, h: w * aspect });
  const near = (v: number, ls: SnapLine[]) => ls.reduce<{ d: number; line: SnapLine } | null>((b, line) => (Math.abs(line.v - v) <= thr && (!b || better({ d: line.v - v, line }, b)) ? { d: line.v - v, line } : b), null);
  const hx = near(ax + sx * w, lines.x);
  const hy = near(ay + sy * w * aspect, lines.y);
  const guides: Guides = { x: null, y: null };
  if (hx && (!hy || better(hx, hy) || (!better(hy, hx) && Math.abs(hx.d) <= Math.abs(hy.d)))) {
    const w2 = Math.abs(hx.line.v - ax);
    if (w2 >= minW && w2 <= maxW) {
      w = w2;
      guides.x = hx.line;
    }
  } else if (hy) {
    const w2 = Math.abs(hy.line.v - ay) / aspect;
    if (w2 >= minW && w2 <= maxW) {
      w = w2;
      guides.y = hy.line;
    }
  }
  const h = w * aspect;
  return { box: { x: sx > 0 ? ax : ax - w, y: sy > 0 ? ay : ay - h, w, h }, guides };
}

/** The box set at one of nine spots inside the margins: ix, iy 0 (left, top), 1 (middle) or 2 (right, bottom). */
export function spotBox(L: CardLayout, box: Rect, ix: 0 | 1 | 2, iy: 0 | 1 | 2): Rect {
  const m = marginsOf(L);
  const x = ix === 0 ? m.left : ix === 1 ? L.width / 2 - box.w / 2 : m.right - box.w;
  const y = iy === 0 ? m.top : iy === 1 ? L.height / 2 - box.h / 2 : m.bottom - box.h;
  return { ...box, x, y };
}

/** The box scaled by f about its middle. */
export const scaleBox = (box: Rect, f: number): Rect => ({ x: box.x + (box.w * (1 - f)) / 2, y: box.y + (box.h * (1 - f)) / 2, w: box.w * f, h: box.h * f });

/** Which of nine spots a box sits at (within 2 px), if any. */
export function spotOf(L: CardLayout, box: Rect): [0 | 1 | 2, 0 | 1 | 2] | null {
  for (const iy of [0, 1, 2] as const)
    for (const ix of [0, 1, 2] as const) {
      const s = spotBox(L, box, ix, iy);
      if (Math.abs(s.x - box.x) < 2 && Math.abs(s.y - box.y) < 2) return [ix, iy];
    }
  return null;
}

const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** What a moved drawing gets in the way of: the words, the logo (with its clear space), or the card's top or left edge (drawings stay whole there). */
export function placeIssues(L: CardLayout, box: Rect): { words: boolean; logo: boolean; cut: 'top' | 'left' | null } {
  const g = L.logo;
  const logo = { x: g.x - g.clear, y: g.y - g.clear, w: g.w + 2 * g.clear, h: g.h + 2 * g.clear };
  const cut = box.y < -0.5 ? 'top' : box.x < -0.5 ? 'left' : null;
  return { words: wordBoxes(L).some(r => hits(r, box)), logo: hits(logo, box), cut };
}
