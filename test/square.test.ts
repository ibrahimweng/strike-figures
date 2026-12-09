import { describe, expect, it } from 'vitest';
import { DOT_CORNER, SQUARE_HALF, squareDot, squareDotSvg } from '../src/engine/square';

/* a path recorder that flattens the curves, so the outline can be measured */
function outline(c = { x: 0, y: 0 }, a = { x: SQUARE_HALF, y: 0 }, b = { x: 0, y: SQUARE_HALF }) {
  const pts: [number, number][] = [];
  let at: [number, number] = [0, 0];
  squareDot(
    {
      moveTo: (x: number, y: number) => void pts.push((at = [x, y])),
      lineTo: (x: number, y: number) => void pts.push((at = [x, y])),
      bezierCurveTo: (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => {
        const [x0, y0] = at;
        for (let i = 1; i <= 32; i++) {
          const t = i / 32;
          const u = 1 - t;
          pts.push([u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x, u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y]);
        }
        at = [x, y];
      },
    },
    c,
    a,
    b,
  );
  /* it ends where it began, so a fill closes it with nothing added */
  const closed = Math.hypot(pts[0]![0] - at[0], pts[0]![1] - at[1]) < 1e-9;
  return { pts, closed };
}
const area = (pts: [number, number][]) => Math.abs(pts.reduce((s, [x, y], i) => s + x * pts[(i + 1) % pts.length]![1] - pts[(i + 1) % pts.length]![0] * y, 0)) / 2;

describe('square dots', () => {
  it('weigh what the round dot they replace did', () => {
    const { pts, closed } = outline();
    expect(closed).toBe(true);
    expect(area(pts)).toBeCloseTo(Math.PI, 2);
  });

  it('are squares with soft corners: straight sides, the corner 30% of the side', () => {
    const h = 10;
    const { pts } = outline({ x: 0, y: 0 }, { x: h, y: 0 }, { x: 0, y: h });
    const xs = pts.map(p => p[0]);
    const ys = pts.map(p => p[1]);
    expect(Math.min(...xs)).toBeCloseTo(-h);
    expect(Math.max(...ys)).toBeCloseTo(h);
    /* the corner is cut: no point near the square's own corner */
    const r = 2 * h * DOT_CORNER;
    const nearest = Math.min(...pts.map(([x, y]) => Math.hypot(x - h, y - h)));
    expect(nearest).toBeCloseTo(r * (Math.SQRT2 - 1), 0);
  });

  it('draw the same outline in SVG, slanted with a face', () => {
    const d = squareDotSvg({ x: 5, y: 5 }, { x: 2, y: 1 }, { x: 0, y: 2 }, v => v.toFixed(2));
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect(d.match(/C/g)!.length).toBe(4);
    expect(d.match(/L/g)!.length).toBe(4);
  });
});
