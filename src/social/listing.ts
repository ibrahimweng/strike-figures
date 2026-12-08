/* The listing: a new market announced on a card split into four panels by a
   gray cross. Where the cross sits decides what goes where, so one design
   covers every arrangement:
   - the wider column holds the words (in its taller panel) and the
     company's logo in dots (the other panel);
   - the narrower column holds the trading screen (top) and Strike's logo
     (bottom).
   Moving the cross past the middle swaps the columns or the rows; at the
   middle, the words keep the corner chosen for them. */
import type { Rect } from './layout';

/** A corner of the card: top or bottom, then left or right. */
export type Corner = 'tl' | 'tr' | 'bl' | 'br';
export const CORNERS: Corner[] = ['tl', 'tr', 'bl', 'br'];

/** Where the bars meet, as fractions of the card's width and height. */
export interface Cross {
  x: number;
  y: number;
}

/** How far the bars may move: every panel keeps at least this share of the side. */
export const CROSS_MIN = 0.22;
export const CROSS_MAX = 1 - CROSS_MIN;
export const clampCross = (c: Cross): Cross => ({ x: Math.min(CROSS_MAX, Math.max(CROSS_MIN, c.x)), y: Math.min(CROSS_MAX, Math.max(CROSS_MIN, c.y)) });

/** Within this of the middle the panels count as the same size, and the words keep the corner chosen for them. */
export const TIE = 0.02;

/** The wider column's share of the width when the cross is placed for the words. */
export const wideShare = (W: number, H: number) => (W > H * 1.2 ? 0.62 : 0.72);

export interface Arrangement {
  words: Corner;
  dots: Corner;
  shot: Corner;
  mark: Corner;
}

/** What goes in each panel, from where the cross is. */
export function arrange(c: Cross, prefer: Corner): Arrangement {
  /* the cross right of the middle makes the left column the wider one */
  const left = Math.abs(c.x - 0.5) < TIE ? prefer[1] === 'l' : c.x > 0.5;
  /* the cross below the middle makes the top panels the taller ones */
  const top = Math.abs(c.y - 0.5) < TIE ? prefer[0] === 't' : c.y > 0.5;
  const wide = left ? 'l' : 'r';
  const narrow = left ? 'r' : 'l';
  return { words: `${top ? 't' : 'b'}${wide}` as Corner, dots: `${top ? 'b' : 't'}${wide}` as Corner, shot: `t${narrow}` as Corner, mark: `b${narrow}` as Corner };
}

/** The bars' thickness and the panels' corner radius, px. */
export const barOf = (W: number, H: number) => Math.round(Math.sqrt(W * H) * 0.015);
export const radiusOf = (bar: number) => Math.round(bar * 1.3);

/** The four panels around the cross (px): each runs to the card's edges, the bar between them. */
export function cellsOf(W: number, H: number, c: Cross, bar: number): Record<Corner, Rect> {
  const cx = Math.round(c.x * W);
  const cy = Math.round(c.y * H);
  const h = bar / 2;
  const x0 = Math.round(cx - h);
  const x1 = Math.round(cx + h);
  const y0 = Math.round(cy - h);
  const y1 = Math.round(cy + h);
  return {
    tl: { x: 0, y: 0, w: x0, h: y0 },
    tr: { x: x1, y: 0, w: W - x1, h: y0 },
    bl: { x: 0, y: y1, w: x0, h: H - y1 },
    br: { x: x1, y: y1, w: W - x1, h: H - y1 },
  };
}

/** The corner of a panel that touches the cross: the one that is rounded. */
export const innerCorner = (k: Corner): Corner => `${k[0] === 't' ? 'b' : 't'}${k[1] === 'l' ? 'r' : 'l'}` as Corner;

/** The words' corner as a person reads it. */
export const CORNER_NAMES: Record<Corner, string> = { tl: 'Top left', tr: 'Top right', bl: 'Bottom left', br: 'Bottom right' };

/** The cross that gives the words their corner: the wider column on their side, the rows level (their corner wins the tie), or taller for them when `rows` says so. */
export function crossFor(corner: Corner, W: number, H: number, rows = 0.5): Cross {
  const fw = wideShare(W, H);
  return { x: corner[1] === 'l' ? fw : 1 - fw, y: corner[0] === 't' ? rows : 1 - rows };
}

/** Where a dragged bar settles: on the cross the layout chose, the middle, the thirds or the quarters, when it comes within `thr` px. */
export function snapCross(v: number, side: number, thr: number, auto: number): { v: number; at: number | null } {
  const marks = [auto, 0.5, 1 / 3, 2 / 3, 0.25, 0.75];
  let best: number | null = null;
  for (const m of marks) if (Math.abs(v - m) * side <= thr && (best === null || Math.abs(v - m) < Math.abs(v - best))) best = m;
  return best === null ? { v, at: null } : { v: best, at: best };
}
