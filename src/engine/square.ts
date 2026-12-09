/* Strike's dots are squares with soft corners (or round, where a person picks
   round). One outline for every square dot, on a canvas and in SVG: a square
   over s, t in −1..1, carried onto the card by a centre and two half-sides,
   so the same dot can lie flat, turn with a grid or tilt with a face. */
import type { P2 } from './math';

/** The corner's radius as a share of the square's side. */
export const DOT_CORNER = 0.3;

/** Half the side of a soft square with the area of a round dot of radius 1, so a square dot weighs what a round one did. */
export const SQUARE_HALF = Math.sqrt(Math.PI / (4 - 4 * (4 - Math.PI) * DOT_CORNER * DOT_CORNER));

/* the outline over −1..1: a start, then per side a straight run and a quarter-round corner (cubic, k = 0.5523) */
const R = 2 * DOT_CORNER;
const K = 0.5523 * R;
const START: [number, number] = [-1 + R, -1];
const SIDES: [number, number, number, number, number, number, number, number][] = [
  /* line to, then the corner's two handles and its end */
  [1 - R, -1, 1 - R + K, -1, 1, -1 + R - K, 1, -1 + R],
  [1, 1 - R, 1, 1 - R + K, 1 - R + K, 1, 1 - R, 1],
  [-1 + R, 1, -1 + R - K, 1, -1, 1 - R + K, -1, 1 - R],
  [-1, -1 + R, -1, -1 + R - K, -1 + R - K, -1, -1 + R, -1],
];

type PathLike = Pick<CanvasRenderingContext2D, 'moveTo' | 'lineTo' | 'bezierCurveTo'>;

/**
 * Add a soft square to the current path: centre c, half-sides a (across) and b (down).
 * The outline ends where it starts, and every dot is filled (a fill closes each outline), so there is
 * no closePath: in Chrome it makes a path of thousands of dots take hundreds of times longer to build.
 */
export function squareDot(ctx: PathLike, c: P2, a: P2, b: P2) {
  const X = (s: number, t: number) => c.x + s * a.x + t * b.x;
  const Y = (s: number, t: number) => c.y + s * a.y + t * b.y;
  ctx.moveTo(X(START[0], START[1]), Y(START[0], START[1]));
  for (const [lx, ly, h1s, h1t, h2s, h2t, es, et] of SIDES) {
    ctx.lineTo(X(lx, ly), Y(lx, ly));
    ctx.bezierCurveTo(X(h1s, h1t), Y(h1s, h1t), X(h2s, h2t), Y(h2s, h2t), X(es, et), Y(es, et));
  }
}

/** A level soft square: centre (x, y), half its side h. */
export const squareDotAt = (ctx: PathLike, x: number, y: number, h: number) => squareDot(ctx, { x, y }, { x: h, y: 0 }, { x: 0, y: h });

/** The same outline as SVG path data. */
export function squareDotSvg(c: P2, a: P2, b: P2, num: (v: number) => string): string {
  const p = (s: number, t: number) => `${num(c.x + s * a.x + t * b.x)} ${num(c.y + s * a.y + t * b.y)}`;
  let d = `M${p(START[0], START[1])}`;
  for (const [lx, ly, h1s, h1t, h2s, h2t, es, et] of SIDES) d += `L${p(lx, ly)}C${p(h1s, h1t)} ${p(h2s, h2t)} ${p(es, et)}`;
  return `${d}Z`;
}
