import { describe, expect, it } from 'vitest';
import { layoutCard, type Measure } from '../src/social/layout';
import { marginsOf, placeIssues, scaleBox, snapMove, snapScale, spotBox, spotOf } from '../src/social/place';
import { newPost } from '../src/social/store';
import { TEMPLATES } from '../src/social/templates';
import type { Post, Thread } from '../src/social/types';

const fake: Measure = (text, font) => [...text].length * font.size * (0.5 + font.tracking);

/* a poster with a drawing beside the words, like the bars on "Options on XYZ, every hour." */
async function poster(size: 'landscape' | 'portrait' = 'landscape', place?: Post['figurePlace']) {
  const { specOf } = await import('../src/social/render');
  const t = TEMPLATES.find(x => x.post.layout === 'poster' && x.post.visual === 'panel' && x.post.figure?.kind === 'library' && x.post.figure.id !== 'coin')!;
  const post = newPost({ ...JSON.parse(JSON.stringify(t.post)), size, figurePlace: place });
  const thread: Thread = { kind: 'posts', ground: 'dark', size, numberText: false, numberCards: false, posts: [post] };
  return { post, L: layoutCard(specOf(thread, post, 0), fake) };
}

describe('moving a drawing on a card', () => {
  it('draws it where the layout puts it, until it is moved; then where it was put, at its scale, clipped to the card', async () => {
    const { figureBox, figureClipOf, figureRect, placeForBox } = await import('../src/social/render');
    const { post, L } = await poster();
    expect(L.size).toBe('landscape');
    const box = figureBox(L, post)!;
    expect(box.w).toBeGreaterThan(0);
    /* the place for where it is now is the layout's own: scale 1 */
    const here = placeForBox(L, post, box)!;
    expect(here.k).toBeCloseTo(1, 6);
    /* moved: the center of what it draws lands where asked, twice as big, and the clip is the whole card */
    const moved = { ...post, figurePlace: { landscape: { cx: 0.5, cy: 0.5, k: 2 } } };
    const r0 = figureRect(L, post)!;
    const r1 = figureRect(L, moved)!;
    expect(r1.w / r0.w).toBeCloseTo(2, 6);
    const b1 = figureBox(L, moved)!;
    expect(figureClipOf(L, moved)).toEqual({ x: 0, y: 0, w: L.width, h: L.height });
    /* a box turned into a place and back draws in the same box */
    const target = { x: 300, y: 200, w: box.w * 1.4, h: box.h * 1.4 };
    const p = placeForBox(L, post, target)!;
    const back = figureBox(L, { ...post, figurePlace: { landscape: p } })!;
    for (const k of ['x', 'y', 'w', 'h'] as const) expect(back[k]).toBeCloseTo(target[k], 4);
    expect(b1.w).toBeGreaterThan(box.w);
  });

  it('keeps a place per size: another size still uses the layout', async () => {
    const { figureBox } = await import('../src/social/render');
    const place = { landscape: { cx: 0.2, cy: 0.3, k: 0.8 } };
    const tall = await poster('portrait', place);
    const plain = await poster('portrait');
    expect(figureBox(tall.L, tall.post)).toEqual(figureBox(plain.L, plain.post));
  });

  it('snaps a move to the middle, the margins and the words, and says what it lined up with', async () => {
    const { L } = await poster();
    const m = marginsOf(L);
    const box = { x: 100, y: 120, w: 300, h: 200 };
    /* its middle near the card's middle */
    const toMiddle = snapMove(L, box, L.width / 2 - 250 + 5, 0, 8);
    expect(toMiddle.box.x + toMiddle.box.w / 2).toBeCloseTo(L.width / 2, 6);
    expect(toMiddle.guides.x?.kind).toBe('center');
    /* its right edge near the right margin */
    const toRight = snapMove(L, box, m.right - 400 - 4, 0, 8);
    expect(toRight.box.x + toRight.box.w).toBeCloseTo(m.right, 6);
    /* far from every line: it goes where it was dragged */
    const free = snapMove(L, box, 13, 0, 0.5);
    expect(free.box.x).toBe(113);
    expect(free.guides.x).toBeNull();
    /* its top on the headline's top */
    const head = L.headline!;
    const top = head.lines[0]!.baseline - 0.71 * head.font.size;
    const toWords = snapMove(L, box, 0, top - 120 + 3, 8);
    expect(toWords.box.y).toBeCloseTo(top, 6);
    expect(toWords.guides.y?.kind).toBe('words');
  });

  it('scales from the opposite corner, keeping its shape, and snaps the corner it pulls', async () => {
    const { L } = await poster();
    const m = marginsOf(L);
    const box = { x: 900, y: 200, w: 300, h: 150 };
    const r = snapScale(L, box, 'se', 60, 30, 0.5, 50, 2000);
    expect(r.box.x).toBe(900);
    expect(r.box.y).toBe(200);
    expect(r.box.w).toBeCloseTo(360, 6);
    expect(r.box.h / r.box.w).toBeCloseTo(0.5, 6);
    /* pulled near the right margin, the corner lands on it */
    const s = snapScale(L, box, 'se', m.right - 1200 - 5, (m.right - 1200 - 5) / 2, 8, 50, 2000);
    expect(s.box.x + s.box.w).toBeCloseTo(m.right, 6);
    /* a top-left corner keeps the bottom right still */
    const nw = snapScale(L, box, 'nw', -30, -15, 0.5, 50, 2000);
    expect(nw.box.x + nw.box.w).toBeCloseTo(1200, 6);
    expect(nw.box.y + nw.box.h).toBeCloseTo(350, 6);
    /* never past the size limits */
    expect(snapScale(L, box, 'se', -1000, -1000, 0.5, 120, 2000).box.w).toBe(120);
  });

  it('puts it at nine spots inside the margins, and knows which one it is at', async () => {
    const { L } = await poster();
    const m = marginsOf(L);
    const box = { x: 10, y: 10, w: 200, h: 100 };
    const br = spotBox(L, box, 2, 2);
    expect(br.x + br.w).toBeCloseTo(m.right, 6);
    expect(br.y + br.h).toBeCloseTo(m.bottom, 6);
    expect(spotOf(L, br)).toEqual([2, 2]);
    expect(spotOf(L, spotBox(L, box, 1, 1))).toEqual([1, 1]);
    expect(spotOf(L, box)).toBeNull();
    const big = scaleBox(br, 1.5);
    expect(big.x + big.w / 2).toBeCloseTo(br.x + br.w / 2, 6);
  });

  it('notices a moved drawing over the words or the logo, or cut at the top, and offers to put it back', async () => {
    const { adviseFor } = await import('../src/social/advice');
    const { L } = await poster();
    const head = L.headline!;
    const over = { x: head.x, y: head.lines[0]!.baseline - 40, w: 200, h: 120 };
    expect(placeIssues(L, over).words).toBe(true);
    expect(placeIssues(L, { x: L.logo.x, y: L.logo.y, w: 50, h: 50 }).logo).toBe(true);
    expect(placeIssues(L, { x: 600, y: -40, w: 100, h: 100 }).cut).toBe('top');
    expect(placeIssues(L, { x: 1300, y: 300, w: 200, h: 200 })).toEqual({ words: false, logo: false, cut: null });
    /* the tip, on a post moved onto its headline */
    const { placeForBox } = await import('../src/social/render');
    const { post } = await poster();
    const p = placeForBox(L, post, over)!;
    const moved = { ...post, figurePlace: { landscape: p, portrait: { cx: 0.5, cy: 0.5, k: 1 } } };
    const thread: Thread = { kind: 'posts', ground: 'dark', size: 'landscape', numberText: false, numberCards: false, posts: [moved] };
    const tip = adviseFor(thread, moved, 0, { layout: L }).find(a => a.id === 'place:covers:landscape');
    expect(tip?.text).toMatch(/covers the words/);
    /* putting it back forgets this size's place only */
    expect(tip?.apply?.patch.figurePlace).toEqual({ portrait: { cx: 0.5, cy: 0.5, k: 1 } });
    /* not moved: nothing to say */
    expect(adviseFor(thread, post, 0, { layout: L }).some(a => a.id.startsWith('place:'))).toBe(false);
  });
});

describe('designed places and charts', () => {
  const make = async (id: string, size: 'landscape' | 'square' | 'portrait', patch: Partial<Post> = {}) => {
    const { specOf } = await import('../src/social/render');
    const t = TEMPLATES.find(x => x.id === id)!;
    const post = newPost({ ...JSON.parse(JSON.stringify(t.post)), size, ...patch });
    const thread: Thread = { kind: 'posts', ground: 'dark', size, numberText: false, numberCards: false, posts: [post] };
    return { post, L: layoutCard(specOf(thread, post, 0), fake) };
  };

  it('draws each coin design’s coin at its designed place until it is moved, and comes back to it', async () => {
    const { effectivePlace, figureRect, placeOf } = await import('../src/social/render');
    const { DESIGNED_PLACES } = await import('../src/social/place');
    const { post, L } = await make('token-quiet', 'landscape');
    expect(placeOf(L, post)).toBeNull();
    expect(effectivePlace(L, post)).toEqual(DESIGNED_PLACES['coin|quiet|']!.landscape);
    const r = figureRect(L, post)!;
    /* the brand owner's 183% */
    const plain = await make('token-quiet', 'landscape', { figure: { kind: 'library', id: 'vault' } });
    expect(effectivePlace(plain.L, plain.post)).toBeNull();
    const moved = { ...post, figurePlace: { landscape: { cx: 0.3, cy: 0.5, k: 1 } } };
    expect(effectivePlace(L, moved)).toEqual({ cx: 0.3, cy: 0.5, k: 1 });
    expect(figureRect(L, moved)!.w).toBeLessThan(r.w);
    /* every coin design has a place at every post size */
    for (const key of ['coin|quiet|', 'coin|poster|', 'coin|poster|right', 'coin|product|']) for (const s of ['landscape', 'square', 'portrait'] as const) expect(DESIGNED_PLACES[key]?.[s], `${key} ${s}`).toBeTruthy();
  });

  it('shows the brand owner’s coin poster first among the coin designs', async () => {
    const { shelfOf } = await import('../src/social/templates');
    expect(TEMPLATES.filter(t => shelfOf(t) === 'coins')[0]!.id).toBe('token-quiet');
  });

  it('moves and scales a poster’s chart, but not the rays round the logo nor anything behind a big number', async () => {
    const { chartRect, pictureBox, placeForBox, ghostAllowed } = await import('../src/social/render');
    const wheel = await make('poster-wheel', 'landscape');
    const box = pictureBox(wheel.L, wheel.post)!;
    expect(box).toEqual(wheel.L.chartArea);
    const target = { x: box.x + 40, y: box.y + 20, w: box.w * 1.2, h: box.h * 1.2 };
    const p = placeForBox(wheel.L, wheel.post, target)!;
    const moved = chartRect(wheel.L, { ...wheel.post, figurePlace: { landscape: p } })!;
    for (const k of ['x', 'y', 'w', 'h'] as const) expect(moved[k]).toBeCloseTo(target[k], 6);
    const rays = await make('campaign-rays', 'landscape');
    expect(pictureBox(rays.L, rays.post)).toBeNull();
    const big = await make('campaign-number', 'landscape');
    expect(big.L.chartGhost).toBe(true);
    expect(pictureBox(big.L, big.post)).toBeNull();
    /* the brand book's hairline bars may sit behind the number; a chart with labels may not */
    expect(ghostAllowed(big.L, big.post)).toBe(true);
    expect(ghostAllowed(big.L, { ...big.post, chart: { ...big.post.chart, kind: 'rays' } })).toBe(false);
  });
});
