import { beforeEach, describe, expect, it } from 'vitest';
import { blankDoc, textLayersOf } from '../src/pro/fromPost';
import { align, bounds, copies, distribute, hits, type Layer, layerAt, layersIn, moveTo, restack, type ShapeLayer } from '../src/pro/model';
import { resizeBox, snapAngle, snapMove, snapResize, targetsOf } from '../src/pro/snap';
import { usePro } from '../src/pro/store';
import type { TextBlock } from '../src/social/layout';

const box = (id: string, x: number, y: number, w: number, h: number, more: Partial<ShapeLayer> = {}): ShapeLayer => ({
  id,
  name: id,
  kind: 'shape',
  x,
  y,
  w,
  h,
  rot: 0,
  opacity: 1,
  hidden: false,
  locked: false,
  shape: 'rect',
  fill: '#10B981',
  gradient: null,
  stroke: null,
  strokeWidth: 0,
  radius: 0,
  grid: null,
  ...more,
});
const ids = (ls: Layer[]) => ls.map(l => l.id).join('');

describe('pro: the layer stack', () => {
  const abc = [box('a', 0, 0, 10, 10), box('b', 0, 0, 10, 10), box('c', 0, 0, 10, 10)];

  it('moves layers up, down, to the top and to the bottom', () => {
    expect(ids(restack(abc, ['a'], 'up'))).toBe('bac');
    expect(ids(restack(abc, ['c'], 'down'))).toBe('acb');
    expect(ids(restack(abc, ['a'], 'top'))).toBe('bca');
    expect(ids(restack(abc, ['c'], 'bottom'))).toBe('cab');
    /* already on top: stays */
    expect(ids(restack(abc, ['c'], 'up'))).toBe('abc');
    /* two together keep their order */
    expect(ids(restack(abc, ['a', 'b'], 'top'))).toBe('cab');
    /* to the back stops above a locked background */
    const withBg = [box('g', 0, 0, 10, 10, { locked: true }), ...abc];
    expect(ids(restack(withBg, ['c'], 'bottom'))).toBe('gcab');
  });

  it('drops a layer at a place in the stack', () => {
    expect(ids(moveTo(abc, 'a', 2))).toBe('bca');
    expect(ids(moveTo(abc, 'c', 0))).toBe('cab');
    expect(ids(moveTo(abc, 'x', 0))).toBe('abc');
  });

  it('finds the top layer under a point, skipping hidden and locked ones', () => {
    const ls = [box('bg', 0, 0, 100, 100, { locked: true }), box('a', 10, 10, 40, 40), box('b', 30, 30, 40, 40), box('h', 0, 0, 100, 100, { hidden: true })];
    expect(layerAt(ls, 35, 35)?.id).toBe('b');
    expect(layerAt(ls, 15, 15)?.id).toBe('a');
    expect(layerAt(ls, 90, 90)).toBeNull();
  });

  it('knows a turned layer by its turned shape', () => {
    const l = box('t', 0, 40, 100, 20, { rot: 90 });
    /* turned upright about its middle (50, 50): now 20 wide, 100 tall */
    expect(hits(l, 50, 5)).toBe(true);
    expect(hits(l, 5, 50)).toBe(false);
    const b = bounds(l);
    expect(Math.round(b.w)).toBe(20);
    expect(Math.round(b.h)).toBe(100);
  });

  it('chooses the layers a drag box covers', () => {
    const ls = [box('a', 10, 10, 20, 20), box('b', 60, 60, 20, 20), box('l', 0, 0, 5, 5, { locked: true })];
    expect(layersIn(ls, { x: 0, y: 0, w: 50, h: 50 }).map(l => l.id)).toEqual(['a']);
  });

  it('lines layers up and spaces them evenly', () => {
    const ls = [box('a', 0, 0, 10, 10), box('b', 50, 20, 10, 30), box('c', 20, 70, 10, 10)];
    const left = align(ls, ['a', 'b', 'c'], 'left', { w: 200, h: 200 });
    expect(left.map(l => l.x)).toEqual([0, 0, 0]);
    const one = align(ls, ['b'], 'hcenter', { w: 200, h: 200 });
    expect(one[1]!.x).toBe(95);
    const even = distribute(ls, ['a', 'b', 'c'], 'x');
    /* a at 0..10, c at 20..30, b at 50..60: gaps of 15 */
    expect(even.find(l => l.id === 'c')!.x).toBe(25);
  });

  it('copies with new ids, unlocked, nudged', () => {
    const [c] = copies([box('a', 0, 0, 10, 10, { locked: true })]);
    expect(c!.id).not.toBe('a');
    expect(c!.name).toBe('a copy');
    expect([c!.x, c!.y, c!.locked]).toEqual([24, 24, false]);
  });
});

describe('pro: snapping and resizing', () => {
  const card = { w: 1200, h: 1500 };

  it('snaps a move to the middle of the card, with a guide', () => {
    const t = targetsOf(card, []);
    const r = snapMove({ x: 0, y: 0, w: 200, h: 100 }, 497, 0, t, 6);
    expect(r.dx).toBe(500);
    expect(r.guides.some(g => g.axis === 'x' && g.v === 600)).toBe(true);
  });

  it("snaps to other layers' edges", () => {
    const t = targetsOf(card, [box('o', 300, 300, 100, 100)]);
    const r = snapMove({ x: 0, y: 700, w: 100, h: 100 }, 198, 0, t, 6);
    expect(r.dx).toBe(200);
  });

  it('resizes from a corner keeping the shape, the far corner staying put', () => {
    const b = resizeBox({ x: 100, y: 100, w: 200, h: 100 }, 'se', 100, 0, true);
    expect(b).toEqual({ x: 100, y: 100, w: 300, h: 150 });
    const nw = resizeBox({ x: 100, y: 100, w: 200, h: 100 }, 'nw', -100, 0, true);
    expect(nw).toEqual({ x: 0, y: 50, w: 300, h: 150 });
    const free = resizeBox({ x: 0, y: 0, w: 100, h: 100 }, 'e', 50, 80, false);
    expect(free).toEqual({ x: 0, y: 0, w: 150, h: 100 });
    /* never below the least size */
    expect(resizeBox({ x: 0, y: 0, w: 100, h: 100 }, 'w', 500, 0, false).w).toBe(4);
  });

  it('snaps a resized edge', () => {
    const t = targetsOf(card, []);
    const r = snapResize({ x: 100, y: 100, w: 400, h: 100 }, 'e', 97, 0, false, t, 6);
    expect(r.box.x + r.box.w).toBe(600);
  });

  it('turns in 15° steps, or settles on a right angle', () => {
    expect(snapAngle(52, true)).toBe(45);
    expect(snapAngle(88, false)).toBe(90);
    expect(snapAngle(-2, false)).toBe(0);
    expect(snapAngle(37.44, false)).toBe(37.4);
  });
});

describe('pro: designs and undo', () => {
  beforeEach(() => {
    const st = usePro.getState();
    for (const d of st.docs) st.remove(d.id);
  });

  it('adds a design, changes it, and undoes and redoes the change', () => {
    const st = usePro.getState();
    const d = blankDoc('square', 'dark');
    st.add(d);
    expect(usePro.getState().current).toBe(d.id);
    st.change(x => ({ ...x, layers: [box('a', 0, 0, 10, 10)] }));
    expect(usePro.getState().docs[0]!.layers).toHaveLength(1);
    st.undo();
    expect(usePro.getState().docs[0]!.layers).toHaveLength(0);
    st.redo();
    expect(usePro.getState().docs[0]!.layers).toHaveLength(1);
  });

  it('counts typing in one field as one step, and a drag as one step', () => {
    const st = usePro.getState();
    st.add(blankDoc('square', 'dark'));
    st.change(x => ({ ...x, layers: [box('a', 0, 0, 10, 10)] }));
    for (const v of [1, 2, 3]) st.change(x => ({ ...x, name: `n${v}` }), { key: 'name' });
    expect(usePro.getState().past).toHaveLength(2);
    st.checkpoint();
    for (const v of [5, 10, 15]) st.change(x => ({ ...x, layers: x.layers.map(l => ({ ...l, x: v })) }), { history: false });
    expect(usePro.getState().docs[0]!.layers[0]!.x).toBe(15);
    st.undo();
    expect(usePro.getState().docs[0]!.layers[0]!.x).toBe(0);
  });

  it('lets go of chosen layers that are gone', () => {
    const st = usePro.getState();
    st.add(blankDoc('square', 'dark'));
    st.change(x => ({ ...x, layers: [box('a', 0, 0, 10, 10), box('b', 0, 0, 10, 10)] }));
    st.select(['a', 'b']);
    st.change(x => ({ ...x, layers: x.layers.filter(l => l.id !== 'a') }));
    expect(usePro.getState().selected).toEqual(['b']);
  });
});

describe('pro: words from a post', () => {
  const line = (text: string, width: number, para: number) => ({ text, width, para, segments: [{ text, hl: false, x: 0 }] });
  const block = (baselines: number[]): TextBlock => ({
    font: { family: 'sans', weight: 500, size: 100, tracking: -0.02 },
    color: '#F9F9F9',
    hlColor: '#10B981',
    x: 60,
    lines: baselines.map((b, i) => ({ baseline: b, line: line(`line ${i}`, 300 + i * 10, i) })),
  });

  it('keeps evenly spaced lines as one layer, set where the block was', () => {
    const [t, ...rest] = textLayersOf(block([200, 290, 380]), 'Headline');
    expect(rest).toHaveLength(0);
    expect(t!.text).toBe('line 0\nline 1\nline 2');
    expect(t!.leading).toBeCloseTo(0.9);
    expect(t!.x).toBe(60);
    expect(t!.y).toBeCloseTo(200 - 71);
  });

  it('splits a headline that breaks round a big number', () => {
    const ls = textLayersOf(block([200, 290, 900]), 'Headline');
    expect(ls.map(l => l.name)).toEqual(['Headline', 'Headline 2']);
    expect(ls[1]!.text).toBe('line 2');
  });
});
