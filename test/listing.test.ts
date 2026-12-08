import { describe, expect, it } from 'vitest';
import { CARD_SIZES, type CardSize, type CardSpec, layoutCard, type Measure, occupied, type Rect } from '../src/social/layout';
import { arrange, barOf, cellsOf, clampCross, type Corner, CORNERS, CROSS_MAX, CROSS_MIN, crossFor, snapCross } from '../src/social/listing';
import { dotsPlace, type DotMask } from '../src/social/listingDraw';
import { newPost } from '../src/social/store';
import { shelfOf, sizesOf, TEMPLATES } from '../src/social/templates';
import type { Thread } from '../src/social/types';

/* a monospaced fake: every character is half an em, plus the tracking */
const fake: Measure = (text, font) => [...text].length * font.size * (0.5 + font.tracking);
const SIZES: CardSize[] = ['landscape', 'square', 'portrait'];
const spec = (p: Partial<CardSpec> = {}): CardSpec => ({
  size: 'square',
  ground: 'dark',
  side: 'left',
  visual: 'screenshot',
  aspect: null,
  logo: 'auto',
  eyebrow: '',
  headline: 'XYZ options are live.',
  sub: '',
  number: null,
  risk: false,
  layout: 'listing',
  pixel: false,
  details: '',
  panels: true,
  corner: 'tl',
  cross: null,
  ...p,
});
const within = (r: Rect, c: Rect) => r.x >= c.x - 0.5 && r.y >= c.y - 0.5 && r.x + r.w <= c.x + c.w + 0.5 && r.y + r.h <= c.y + c.h + 0.5;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

describe('the listing’s cross', () => {
  it('arranges the panels the way the three references do', () => {
    /* words top left, the screen top right, the logo in dots under the words, Strike bottom right */
    expect(arrange({ x: 0.75, y: 0.5 }, 'tl')).toEqual({ words: 'tl', shot: 'tr', dots: 'bl', mark: 'br' });
    /* the same cross, the words at the foot: the logo in dots moves above them */
    expect(arrange({ x: 0.75, y: 0.5 }, 'bl')).toEqual({ words: 'bl', shot: 'tr', dots: 'tl', mark: 'br' });
    /* the cross left and low: the screen top left, the words top right, Strike under the screen */
    expect(arrange({ x: 0.39, y: 0.66 }, 'tl')).toEqual({ words: 'tr', shot: 'tl', dots: 'br', mark: 'bl' });
  });

  it('gives the words the larger panel, and their own corner while the panels are level', () => {
    expect(arrange({ x: 0.7, y: 0.3 }, 'tl').words).toBe('bl');
    expect(arrange({ x: 0.7, y: 0.7 }, 'bl').words).toBe('tl');
    expect(arrange({ x: 0.3, y: 0.7 }, 'tl').words).toBe('tr');
    for (const c of CORNERS) expect(arrange({ x: 0.5, y: 0.5 }, c).words).toBe(c);
    for (const c of CORNERS) expect(arrange(crossFor(c, 1200, 1200), c).words, c).toBe(c);
  });

  it('keeps every panel a usable size, and snaps to the marks it passes', () => {
    expect(clampCross({ x: 0, y: 1 })).toEqual({ x: CROSS_MIN, y: CROSS_MAX });
    expect(snapCross(0.505, 1200, 10, 0.72)).toEqual({ v: 0.5, at: 0.5 });
    expect(snapCross(0.715, 1200, 10, 0.72)).toEqual({ v: 0.72, at: 0.72 });
    expect(snapCross(0.6, 1200, 10, 0.72).at).toBeNull();
  });

  it('splits the card into four panels with only the bar between them', () => {
    for (const size of SIZES) {
      const { width: W, height: H } = CARD_SIZES[size];
      const bar = barOf(W, H);
      const cells = cellsOf(W, H, { x: 0.62, y: 0.41 }, bar);
      const area = CORNERS.reduce((a, k) => a + cells[k].w * cells[k].h, 0);
      expect(cells.tr.x - (cells.tl.x + cells.tl.w)).toBe(bar);
      expect(cells.bl.y - (cells.tl.y + cells.tl.h)).toBe(bar);
      expect(area + bar * (W + H) - bar * bar).toBeCloseTo(W * H, -1);
      for (const a of CORNERS) for (const b of CORNERS) if (a !== b) expect(overlaps(cells[a], cells[b])).toBe(false);
    }
  });
});

describe('the listing layout', () => {
  const headlines = ['XYZ now on Strike', 'Trade XYZ options, every hour.', 'Calls and puts on XYZ, settled in USDC, open every hour of the week.'];
  const crosses = [null, { x: 0.5, y: 0.5 }, { x: 0.3, y: 0.7 }, { x: 0.78, y: 0.22 }, { x: 0.45, y: 0.62 }];

  it('keeps each thing in its own panel, at every size, corner and place of the cross', () => {
    for (const size of SIZES)
      for (const corner of CORNERS)
        for (const cross of crosses)
          for (const headline of headlines)
            for (const extra of [{}, { risk: true, number: '2/4', sub: 'Calls and puts, settled in USDC.', eyebrow: 'New listing' }]) {
              const L = layoutCard(spec({ size, corner, cross, headline, ...extra }), fake);
              const P = L.listing!;
              const where = `${size}/${corner}/${JSON.stringify(cross)}/${headline}/${Object.keys(extra).length}`;
              expect(P.panels && P.cells && P.at, where).toBeTruthy();
              const cells = P.cells!;
              const at = P.at!;
              /* the words, the number and the risk line in the words' panel */
              const words = occupied({ ...L, panel: null, frame: null });
              expect(words.length, where).toBeGreaterThan(0);
              /* only a long headline with every extra, in a panel half the card wide, is too much: it is flagged, not placed outside */
              if (L.overflow) {
                expect(headline.length > 60 && 'sub' in extra, `${where} fits`).toBe(true);
                continue;
              }
              for (const w of words) expect(within(w, cells[at.words]), `${where} words in their panel`).toBe(true);
              /* Strike's logo, with its clear space, in its own panel; STRIKE under the mark */
              const g = L.logo;
              expect(g.kind).toBe('mark');
              expect(within({ x: g.x - g.clear, y: g.y - g.clear, w: g.w + 2 * g.clear, h: g.h + 2 * g.clear }, cells[at.mark]), `${where} logo clear`).toBe(true);
              if (L.wordmark) {
                expect(within(L.wordmark, cells[at.mark]), `${where} wordmark`).toBe(true);
                expect(L.wordmark.y, `${where} wordmark under the mark`).toBeGreaterThanOrEqual(g.y + g.h + g.clear - 1);
              }
              /* the screen fills its panel; the logo in dots is cut by its own */
              expect(L.frame, where).toEqual(cells[at.shot]);
              expect(P.dots.clip, where).toEqual(cells[at.dots]);
              expect(new Set([at.words, at.mark, at.shot, at.dots]).size, where).toBe(4);
            }
  });

  it('places the cross so the words sit in the corner chosen, at a good size, at every size', () => {
    for (const t of TEMPLATES.filter(t => t.post.layout === 'listing' && t.post.panels !== false))
      for (const size of SIZES) {
        const L = layoutCard(spec({ size, corner: t.post.corner, headline: t.post.headline! }), fake);
        expect(L.listing!.at!.words, `${t.id} ${size}`).toBe(t.post.corner);
        expect(L.overflow, `${t.id} ${size}`).toBe(false);
        expect(L.listing!.cross, `${t.id} ${size}`).toEqual(L.listing!.auto);
      }
  });

  it('follows the cross once it is moved, and keeps it on the card', () => {
    const L = layoutCard(spec({ cross: { x: 0.39, y: 0.66 } }), fake);
    expect(L.listing!.cross).toEqual({ x: 0.39, y: 0.66 });
    expect(L.listing!.at!.words).toBe('tr');
    /* the screen at the left is shown from its right edge, by the cross */
    expect(L.listing!.mirror).toBe(true);
    expect(layoutCard(spec({ cross: { x: 0.05, y: 0.99 } }), fake).listing!.cross).toEqual({ x: CROSS_MIN, y: CROSS_MAX });
  });

  it('lays out the plain listing: the lockup top left, the words under it, the logo in dots below them, off the corner', () => {
    for (const size of SIZES)
      for (const headline of headlines) {
        const L = layoutCard(spec({ size, panels: false, headline }), fake);
        const { width: W, height: H } = CARD_SIZES[size];
        const where = `${size}: ${headline}`;
        expect(L.listing!.panels).toBe(false);
        expect(L.listing!.cells).toBeNull();
        expect(L.logo.kind).toBe('lockup');
        expect(L.logo.x < W * 0.1 && L.logo.y < H * 0.1, where).toBe(true);
        const words = occupied({ ...L, panel: null, frame: null });
        for (const w of words) expect(w.y, `${where} under the logo`).toBeGreaterThanOrEqual(L.logo.y + L.logo.h + L.logo.clear - 1);
        const box = L.listing!.dots.box;
        for (const w of words) expect(w.y + w.h, `${where} dots below the words`).toBeLessThanOrEqual(box.y + 1);
        expect(box.x + box.w, `${where} runs off the right`).toBeGreaterThan(W);
        expect(L.frame).toBeNull();
      }
  });

  it('keeps a cross for each size', async () => {
    const { specOf } = await import('../src/social/render');
    const post = newPost({ layout: 'listing', visual: 'screenshot', cross: { square: { x: 0.3, y: 0.7 } } });
    const thread = (size: CardSize): Thread => ({ kind: 'posts', ground: 'dark', size, numberText: false, numberCards: false, posts: [post] });
    expect(specOf(thread('square'), post, 0).cross).toEqual({ x: 0.3, y: 0.7 });
    expect(specOf(thread('landscape'), post, 0).cross).toBeNull();
    expect(specOf(thread('square'), post, 0).panels).toBe(true);
  });
});

describe('the logo in dots', () => {
  /* a map whose shape is twice as wide as it is tall */
  const mask = (letters = false): DotMask => ({ size: 100, sat: new Float64Array(101 * 101), box: { x0: 10, y0: 30, x1: 90, y1: 70 }, letters });
  const plan = (right: boolean, bottom: boolean) => ({ box: { x: 100, y: 100, w: 400, h: 400 }, right, bottom, clip: { x: 50, y: 50, w: 600, h: 500 }, step: 20, panel: true });

  it('keeps the logo to the corner at the cross, as large as its box allows', () => {
    const p = dotsPlace(mask(), plan(true, false));
    expect(p.w).toBeCloseTo(400);
    expect(p.h).toBeCloseTo(200);
    expect(p.x + p.w).toBeCloseTo(500);
    expect(p.y).toBeCloseTo(100);
    const q = dotsPlace(mask(), plan(false, true));
    expect(q.x).toBeCloseTo(100);
    expect(q.y + q.h).toBeCloseTo(500);
  });

  it('sets a ticker’s letters level in the middle of their panel', () => {
    const p = dotsPlace(mask(true), plan(true, false));
    expect(p.y + p.h / 2).toBeCloseTo(50 + 500 / 2);
    expect(p.x + p.w).toBeCloseTo(500);
  });
});

describe('the listing templates', () => {
  it('sit on their own shelf, at 16:9, 1:1 and 4:5, on black, with the placeholder ticker', () => {
    const list = TEMPLATES.filter(t => t.post.layout === 'listing');
    expect(list.length).toBe(4);
    for (const t of list) {
      expect(shelfOf(t), t.id).toBe('listings');
      expect(sizesOf(t), t.id).toEqual(['landscape', 'square', 'portrait']);
      expect(t.post.ground, t.id).toBe('dark');
      expect(t.post.figureIcon, t.id).toEqual({ kind: 'text', text: 'XYZ' });
      /* examples to replace: no numbers made up */
      expect(/\d/.test(t.post.headline!), t.id).toBe(false);
      expect(t.post.risk ?? null, t.id).toBeNull();
    }
    const corners = list.filter(t => t.post.panels).map(t => t.post.corner as Corner);
    expect(new Set(corners).size).toBe(corners.length);
  });
});
