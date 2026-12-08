import { describe, expect, it } from 'vitest';
import { adviseFor } from '../src/social/advice';
import { CHART_KINDS, chartIssues, DEFAULT_CHART, exampleChart, fillChart, formatValue, highlightOf, parseRows, parseValue } from '../src/social/chart';
import { layoutCard, type Measure } from '../src/social/layout';
import { fillList, newPost } from '../src/social/store';
import { TEMPLATES } from '../src/social/templates';
import type { Thread } from '../src/social/types';

const fake: Measure = (text, font) => text.length * font.size * (font.family === 'pixel' ? 0.62 : 0.5);

describe('charts', () => {
  it('reads numbers typed any way', () => {
    expect(parseValue('1,234.5')).toBe(1234.5);
    expect(parseValue('$4.2M')).toBe(4_200_000);
    expect(parseValue('81%')).toBe(81);
    expect(parseValue('−3')).toBe(-3);
    expect(parseValue('IV 106.2%')).toBe(106.2);
    expect(parseValue('none')).toBeNull();
  });

  it('reads rows pasted from a sheet', () => {
    expect(parseRows('AMD, 106.2\nDELL\t551.9\n\nMSFT 32%\nnot a row')).toEqual([
      { label: 'AMD', value: 106.2 },
      { label: 'DELL', value: 551.9 },
      { label: 'MSFT', value: 32 },
    ]);
  });

  it('writes values with what goes round them', () => {
    expect(formatValue({ prefix: 'IV ', suffix: '%', decimals: null }, 106.2)).toBe('IV 106.2%');
    expect(formatValue({ prefix: '$', suffix: 'M', decimals: 1 }, 4)).toBe('$4.0M');
    expect(formatValue({ prefix: '', suffix: '', decimals: null }, -1200)).toBe('−1,200');
  });

  it('greens the one that matters', () => {
    const bars = fillChart({ kind: 'bars', rows: [{ label: 'a', value: 1 }, { label: 'b', value: 9 }, { label: 'c', value: 3 }] });
    expect(highlightOf(bars)).toBe(1);
    expect(highlightOf({ ...bars, kind: 'line' })).toBe(2);
    expect(highlightOf({ ...bars, highlight: 0 })).toBe(0);
    expect(highlightOf({ ...bars, highlight: -1 })).toBe(-1);
  });

  it('checks the data by the brand rules', () => {
    const ring = fillChart({ kind: 'ring', rows: [{ label: 'Closed', value: 81 }, { label: 'Open', value: 15 }], total: 100, source: 'x' });
    expect(chartIssues(ring).join(' ')).toMatch(/add up to 96/);
    const dup = fillChart({ kind: 'bars', rows: [{ label: 'AMD', value: 1 }, { label: 'amd', value: 2 }], source: 'x' });
    expect(chartIssues(dup).join(' ')).toMatch(/AMD appears twice/);
    expect(chartIssues(fillChart({ kind: 'bars', rows: [{ label: 'a', value: 1 }, { label: 'b', value: 2 }] })).join(' ')).toMatch(/source/);
    for (const k of CHART_KINDS.map(x => x.value)) {
      const c = fillChart({ ...DEFAULT_CHART, ...exampleChart(k), kind: k });
      expect(chartIssues(c), k).toEqual([]);
    }
  });
});

describe('templates', () => {
  it('every template makes a post that lays out without overflowing, and breaks no brand rule', () => {
    for (const t of TEMPLATES) {
      const post = newPost(JSON.parse(JSON.stringify(t.post)));
      const thread: Thread = { kind: 'posts', ground: 'dark', size: 'landscape', numberText: false, numberCards: false, posts: [post] };
      const filled = fillList(thread, 'posts')!;
      const p = filled.posts[0]!;
      expect(p.layout, t.id).toBe(t.post.layout);
      const L = layoutCard({ size: p.size ?? 'landscape', ground: p.ground ?? 'dark', side: p.side, visual: p.visual, aspect: 1.6, logo: p.logo, eyebrow: p.eyebrow, headline: p.headline, sub: p.sub, number: null, risk: true, layout: p.layout, pixel: p.chart.pixel, details: p.details }, fake);
      expect(L.overflow, t.id).toBe(false);
      const fixes = adviseFor(filled, p, 0, { layout: null }).filter(a => a.level === 'fix' && a.action !== 'upload');
      expect(fixes.map(f => f.text), t.id).toEqual([]);
    }
  });
});

describe('pattern and layout suggestions', () => {
  const thread = (p: ReturnType<typeof newPost>): Thread => ({ kind: 'posts', ground: 'dark', size: 'square', numberText: false, numberCards: false, posts: [p] });
  it('offers a quiet pattern for a card that is mostly empty, and warns when a pattern is loud', () => {
    const bare = newPost({ visual: 'none', headline: 'Markets never close.' });
    const tip = adviseFor(thread(bare), bare, 0, { layout: null }).find(a => a.id === 'pattern:empty');
    expect(tip?.apply?.patch.pattern).toBeTruthy();
    const loud = newPost({ visual: 'none', headline: 'Markets never close.', pattern: { ...tip!.apply!.patch.pattern!, color: '#10B981', opacity: 1 } });
    const warn = adviseFor(thread(loud), loud, 0, { layout: null }).find(a => a.id === 'pattern:loud');
    expect(warn?.apply?.patch.pattern?.color).toBeNull();
  });
  it('says when the big-number layout has no number', () => {
    const p = newPost({ layout: 'hero', headline: 'Markets never close.' });
    expect(adviseFor(thread(p), p, 0, { layout: null }).some(a => a.id === 'hero:number')).toBe(true);
    const ok = newPost({ layout: 'hero', headline: 'Closed *81%* of the week.' });
    expect(adviseFor(thread(ok), ok, 0, { layout: null }).some(a => a.id === 'hero:number')).toBe(false);
  });
});

describe('diagrams', () => {
  it('keeps notes when filling a saved chart, and checks week hours', () => {
    const c = fillChart({ kind: 'timeline', rows: [{ label: 'Asia', value: 20, note: 'Open' }, { label: 'US', value: 200 }] });
    expect(c.rows[0]!.note).toBe('Open');
    expect(c.rows[1]!.note).toBeUndefined();
    expect(chartIssues(c).join(' ')).toMatch(/0 \(Monday 00:00 ET\) to 168/);
    const many = fillChart({ kind: 'layers', rows: Array.from({ length: 7 }, (_, i) => ({ label: `L${i}`, value: i })) });
    expect(chartIssues(many).join(' ')).toMatch(/first 5 rows/);
  });
});

describe('another look', () => {
  it('offers many looks that suit the picture, each different, with no repeats', async () => {
    const { looksFor } = await import('../src/social/Simple');
    for (const visual of ['none', 'chart', 'panel', 'photo'] as const) {
      const looks = looksFor(newPost({ visual }));
      expect(looks.length, visual).toBeGreaterThan(3);
      const keys = looks.map(l => `${l.layout}|${l.side}|${l.pattern ? l.pattern.kind : '-'}`);
      expect(new Set(keys).size, visual).toBe(keys.length);
      /* always black, always the poster system */
      expect(looks.every(l => l.ground === 'dark' && ['poster', 'quiet', 'product'].includes(l.layout!))).toBe(true);
    }
  });
});

describe('black posters', () => {
  it('keeps the poster system on black whatever ground is chosen; the brand book layouts keep theirs', async () => {
    const { groundOfPost } = await import('../src/social/types');
    const t: Thread = { kind: 'posts', ground: 'light', size: 'portrait', numberText: false, numberCards: false, posts: [] };
    for (const layout of ['poster', 'quiet', 'product'] as const) for (const ground of ['light', 'green', 'night', 'mint', null] as const) expect(groundOfPost(t, newPost({ layout, ground })), `${layout}/${ground}`).toBe('dark');
    expect(groundOfPost(t, newPost({ layout: 'hero', ground: 'green' }))).toBe('green');
    expect(groundOfPost(t, newPost({ layout: 'standard' }))).toBe('light');
    for (const tpl of TEMPLATES.filter(x => x.group === 'poster')) expect(tpl.post.ground ?? 'dark', tpl.id).toBe('dark');
  });
  it('brings old night and mint posts back as black', () => {
    const t = fillList({ kind: 'posts', ground: 'night', posts: [newPost({ layout: 'standard', ground: 'mint' })] } as Partial<Thread>, 'posts')!;
    expect(t.ground).toBe('dark');
    expect(t.posts[0]!.ground).toBeNull();
  });
});

describe('coin', () => {
  it('puts the post’s icon on the coin, and leaves other figures alone', async () => {
    const { withIcon, hasIcon, resolveFigure } = await import('../src/social/figure');
    const coin = resolveFigure({ kind: 'library', id: 'coin' })!;
    expect(hasIcon(coin)).toBe(true);
    const face = (sc: typeof coin) => sc.objects.find(o => /\(icon\)$/.test(o.name))!.decal!;
    expect(face(coin).text).toBe('XYZ');
    const sol = withIcon(coin, { kind: 'text', text: 'sol ' });
    expect(face(sol).kind).toBe('text');
    expect(face(sol).text).toBe('sol');
    expect(withIcon(coin, { kind: 'text', text: 'sol ' })).toBe(sol);
    expect(face(withIcon(coin, { kind: 'text', text: 'DOGECOIN' })).text).toBe('DOGECO');
    expect(face(withIcon(coin, { kind: 'strike' })).kind).toBe('strike');
    const logo = withIcon(coin, { kind: 'svg', paths: ['M-0.5 -0.5H0.5V0.5H-0.5Z'], source: 'x.svg' });
    expect(face(logo).paths).toHaveLength(1);
    expect(face(coin).text).toBe('XYZ');
    const other = resolveFigure({ kind: 'library', id: 'vault' })!;
    expect(hasIcon(other)).toBe(false);
    expect(withIcon(other, { kind: 'strike' })).toBe(other);
  });

  it('centers cards on the coin, its stack behind it down to the left, and paints an uploaded logo shape by shape', async () => {
    const { resolveFigure, contentBox, withIcon } = await import('../src/social/figure');
    const { renderScene } = await import('../src/engine/render');
    const coin = resolveFigure({ kind: 'library', id: 'coin' })!;
    const model = renderScene(coin);
    const of = (re: RegExp) => model.layers.filter(l => re.test(coin.objects.find(o => o.id === l.objectId)!.name));
    const face = of(/\(icon\)$/);
    const fx = (Math.min(...face.map(l => l.bbox.minX)) + Math.max(...face.map(l => l.bbox.maxX))) / 2;
    const b = contentBox(coin);
    /* the framing box is even on both sides of the coin (over its rocking loop), so the coin is the picture's center */
    expect(Math.abs((b.minX + b.maxX) / 2 - fx)).toBeLessThan(0.01 * (b.maxX - b.minX));
    /* the coin faces up and to the right; the same coins stack behind it, face to face, down to the left */
    const stack = of(/^Stack/);
    const mid = (ls: typeof face) => ({ x: (Math.min(...ls.map(l => l.bbox.minX)) + Math.max(...ls.map(l => l.bbox.maxX))) / 2, y: (Math.min(...ls.map(l => l.bbox.minY)) + Math.max(...ls.map(l => l.bbox.maxY))) / 2 });
    expect(stack.length).toBeGreaterThan(0);
    expect(mid(stack).x).toBeLessThan(mid(face).x);
    expect(mid(stack).y).toBeGreaterThan(mid(face).y);
    const sizes = coin.objects.filter(o => /^Stack|\(icon\)$/.test(o.name)).map(o => (o.shape as { radius: number }).radius);
    expect(new Set(sizes).size).toBe(1);
    /* a logo's shapes are drawn one by one, cut-outs in the face's color */
    const logo = withIcon(coin, { kind: 'svg', source: 'x.svg', paths: ['M-0.5 -0.5H0.5V0.5H-0.5Z', 'M-0.2 -0.2H0.2V0.2H-0.2Z'], cut: [false, true], evenodd: [false, false] });
    const dc = renderScene(logo).layers.map(l => l.decal).find(Boolean)!;
    expect(dc.parts?.map(p => p.cut)).toEqual([false, true]);
    expect(dc.cutColor).not.toBe(dc.color);
  });
  it('suggests the ticker the post names, and the coin for token posts', async () => {
    const { suggestFigures } = await import('../src/social/advice');
    expect(suggestFigures('New listing: options on SOL tokens', 3)[0]!.id).toBe('coin');
    const tpl = TEMPLATES.find(x => x.id === 'new-token')!;
    const p = newPost({ ...JSON.parse(JSON.stringify(tpl.post)), headline: 'Options on SOL, every hour.' });
    const t: Thread = { kind: 'posts', ground: 'dark', size: 'portrait', numberText: false, numberCards: false, posts: [p] };
    const tip = adviseFor(t, p, 0, { layout: null }).find(a => a.id === 'coin:SOL');
    /* SOL is on the logo shelf: the tip puts its logo on the coin */
    expect(tip?.apply?.patch.figureIcon).toMatchObject({ kind: 'svg', ticker: 'SOL', source: 'Solana' });
    expect(tip?.apply?.patch.sub).toBe('Calls and puts on SOL, settled in USDC.');
    /* a ticker the shelf hasn't got: its letters */
    const q = newPost({ ...JSON.parse(JSON.stringify(tpl.post)), headline: 'Options on QQZ, every hour.' });
    const tip2 = adviseFor({ ...t, posts: [q] }, q, 0, { layout: null }).find(a => a.id === 'coin:QQZ');
    expect(tip2?.apply?.patch.figureIcon).toEqual({ kind: 'text', text: 'QQZ' });
  });
});

describe('line style', () => {
  it('draws every poster drawing clear of the logo, never cut at the top or left, with no labels; only scene-setting ones run off the right edge', async () => {
    const { specOf } = await import('../src/social/render');
    const { postScene } = await import('../src/social/figure');
    const hits = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const drawings = TEMPLATES.filter(t => t.group === 'poster' && t.post.visual === 'panel');
    expect(drawings.length).toBeGreaterThan(1);
    for (const t of drawings)
      for (const size of ['portrait', 'square', 'landscape'] as const) {
        const post = newPost({ ...(JSON.parse(JSON.stringify(t.post)) as object), size });
        const thread: Thread = { kind: 'posts', ground: 'dark', size, numberText: false, numberCards: false, posts: [post] };
        const L = layoutCard(specOf(thread, post, 0), fake);
        const A = L.figureArea!;
        const where = `${t.id} ${size}`;
        expect(A.x >= 0 && A.y >= 0 && A.y + A.h <= L.height, `${where} top, left and bottom inside`).toBe(true);
        const featured = t.post.figure?.kind === 'library' && t.post.figure.id === 'coin';
        expect(A.x + A.w <= L.width, `${where} ${featured ? 'whole' : 'runs off the right'}`).toBe(featured);
        expect(L.figureClip, `${where} not clipped`).toEqual({ x: 0, y: 0, w: L.width, h: L.height });
        const g = L.logo;
        expect(hits(A, { x: g.x - g.clear, y: g.y - g.clear, w: g.w + 2 * g.clear, h: g.h + 2 * g.clear }), `${where} logo`).toBe(false);
        expect(postScene(post, 'dark', false)!.labels, `${where} labels`).toHaveLength(0);
      }
  });

  it('keeps every template in lines: no drawing in dots, no pattern behind a picture', () => {
    for (const t of TEMPLATES.filter(t => t.group === 'poster')) {
      expect(t.post.figureStyle ?? 'lines', t.id).toBe('lines');
      if (t.post.visual !== 'none') expect(t.post.pattern ?? null, t.id).toBeNull();
    }
  });
});

describe('nothing small under the logo', () => {
  it('never puts a label, details or a short line directly under the logo in the poster system', async () => {
    const { specOf } = await import('../src/social/render');
    for (const layout of ['poster', 'quiet', 'product'] as const)
      for (const visual of ['none', 'chart', 'panel', 'screenshot'] as const)
        for (const side of ['left', 'right'] as const)
          for (const size of ['portrait', 'square', 'landscape'] as const) {
            const post = newPost({ layout, visual, side, size, eyebrow: 'Trading hours', details: 'About 80 underlyings\nOpen 168 hours a week', headline: 'Options on every market, every hour.' });
            const thread: Thread = { kind: 'posts', ground: 'dark', size, numberText: false, numberCards: false, posts: [post] };
            const L = layoutCard(specOf(thread, post, 0), fake);
            const g = L.logo;
            const below = { x0: g.x - g.clear, x1: g.x + g.w + g.clear, y0: g.y + g.h, y1: g.y + g.h + 3 * g.h };
            for (const [name, b] of [['label', L.eyebrow], ['details', L.details], ['sub', L.sub]] as const) {
              for (const l of b?.lines ?? []) {
                const w = l.line.width;
                const x = b!.align === 'right' ? b!.x - w : b!.align === 'center' ? b!.x - w / 2 : b!.x;
                const top = l.baseline - 0.75 * b!.font.size;
                const under = x < below.x1 && x + w > below.x0 && top < below.y1 && top + b!.font.size > below.y0;
                expect(under, `${layout}/${visual}/${side}/${size}: ${name} under the logo`).toBe(false);
              }
            }
          }
  });
});

describe('the logo is the file', () => {
  it('draws the Strike mark on a coin from the official flat logo file, shape for shape', async () => {
    const { readFileSync } = await import('node:fs');
    const { STRIKE_MARK_SHAPES } = await import('../src/engine/decal');
    const svg = readFileSync(new URL('../skill/assets/logo/strike-mark-flat-white.svg', import.meta.url), 'utf8');
    const paths = [...svg.matchAll(/<path[^>]* d="([^"]+)"/g)].map(m => m[1]);
    const pts = /<polygon[^>]* points="([^"]+)"/.exec(svg)![1]!.trim().split(/\s+/);
    let poly = `M${pts[0]} ${pts[1]}`;
    for (let i = 2; i + 1 < pts.length; i += 2) poly += `L${pts[i]} ${pts[i + 1]}`;
    expect(STRIKE_MARK_SHAPES).toEqual([...paths, `${poly}Z`]);
  });
});

describe('headers and profile pictures', () => {
  const hits = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const linesOf = (b: { x: number; align?: string; font: { size: number }; lines: { baseline: number; line: { width: number } }[] } | null) =>
    (b?.lines ?? []).map(l => ({ x: b!.align === 'right' ? b!.x - l.line.width : b!.x, y: l.baseline - 0.8 * b!.font.size, w: l.line.width, h: b!.font.size }));

  it('keeps a header’s words clear of the profile picture, the logo and the picture, and inside the card', async () => {
    const { specOf } = await import('../src/social/render');
    const { CARD_SIZES } = await import('../src/social/layout');
    const { sizesOf } = await import('../src/social/templates');
    const cases = TEMPLATES.filter(t => t.post.size && t.post.size !== 'avatar').flatMap(t => sizesOf(t).map(size => ({ t, size })));
    expect(cases.length).toBeGreaterThan(4);
    for (const { t, size } of cases)
      for (const headline of ['Options on every market, every hour.', 'A much longer headline that has to wrap over two lines on the header']) {
        const post = newPost({ ...(JSON.parse(JSON.stringify(t.post)) as object), headline, size });
        const thread: Thread = { kind: 'posts', ground: 'dark', size: 'portrait', numberText: false, numberCards: false, posts: [post] };
        const L = layoutCard(specOf(thread, post, 0), fake);
        const { width: W, height: H } = CARD_SIZES[post.size!];
        const words = [...linesOf(L.headline), ...linesOf(L.sub)];
        expect(words.length, t.id).toBeGreaterThan(0);
        const covered = post.size === 'x-banner' ? { x: 0, y: H * 0.62, w: W * 0.3, h: H } : post.size === 'li-banner' ? { x: 0, y: H * 0.3, w: W * 0.33, h: H } : null;
        const g = L.logo;
        for (const w of words) {
          expect(w.x >= 0 && w.x + w.w <= W && w.y >= 0 && w.y + w.h <= H, `${t.id} inside`).toBe(true);
          if (covered) expect(hits(w, covered), `${t.id} clear of the profile picture`).toBe(false);
          expect(hits(w, { x: g.x - g.clear, y: g.y - g.clear, w: g.w + 2 * g.clear, h: g.h + 2 * g.clear }), `${t.id} logo`).toBe(false);
          if (L.figureArea) expect(hits(w, L.figureArea), `${t.id} drawing`).toBe(false);
          if (L.chartArea) expect(hits(w, L.chartArea), `${t.id} chart`).toBe(false);
        }
        expect(L.risk, `${t.id} no risk line`).toBeNull();
      }
  });

  it('puts only the mark on a profile picture, centered, inside the circle it is cropped to', async () => {
    const { specOf } = await import('../src/social/render');
    for (const t of TEMPLATES.filter(t => t.post.size === 'avatar')) {
      const post = newPost(JSON.parse(JSON.stringify(t.post)) as object);
      const thread: Thread = { kind: 'posts', ground: 'dark', size: 'portrait', numberText: false, numberCards: false, posts: [post] };
      const L = layoutCard(specOf(thread, post, 0), fake);
      expect(L.logo.kind).toBe('mark');
      expect(L.headline).toBeNull();
      const r = L.width / 2;
      const corner = Math.hypot(L.logo.x + L.logo.w - r, L.logo.y - r);
      expect(corner, t.id).toBeLessThan(r * 0.95);
      expect(Math.abs(L.logo.x + L.logo.w / 2 - r)).toBeLessThan(1);
    }
    const { groundOfPost } = await import('../src/social/types');
    const green = newPost(JSON.parse(JSON.stringify(TEMPLATES.find(t => t.id === 'avatar-green')!.post)) as object);
    expect(groundOfPost({ kind: 'posts', ground: 'dark', size: 'portrait', numberText: false, numberCards: false, posts: [green] }, green)).toBe('green');
  });

  it('shows each look once per size: look-alikes in a shelf hidden, every shelf filled, the ready-made threads from real templates', async () => {
    const { THREAD_STARTERS, shelfOf, sizesOf } = await import('../src/social/templates');
    const { distinctAt } = await import('../src/gallery/Gallery');
    const ids = (shelf: Parameters<typeof distinctAt>[0], size: Parameters<typeof distinctAt>[1]) => distinctAt(shelf, size, fake).map(t => t.id);
    for (const t of TEMPLATES) expect(sizesOf(t).length, t.id).toBeGreaterThan(0);
    for (const s of ['data', 'images', 'words', 'listings', 'banner', 'avatar'] as const) expect(TEMPLATES.some(t => shelfOf(t) === s), s).toBe(true);
    /* the charts that share the data poster's arrangement show once: the wheel */
    for (const size of ['portrait', 'square', 'landscape'] as const) {
      const data = ids('data', size);
      expect(data, size).toContain('poster-wheel');
      for (const twin of ['poster-network', 'poster-burst', 'poster-layers', 'poster-week']) expect(data, `${size}: ${twin}`).not.toContain(twin);
    }
    /* the coin with its words centered is its own look on a tall card, the same as the coin on a wide one */
    expect(ids('listings', 'portrait')).toContain('new-token-dots');
    expect(ids('listings', 'landscape')).not.toContain('new-token-dots');
    /* the coin with the Strike mark is the coin with another icon */
    expect(ids('listings', 'portrait')).not.toContain('token-strike');
    /* coins and the four panels announce a new listing together: one shelf, the coins first */
    for (const size of ['portrait', 'square', 'landscape'] as const) {
      const list = ids('listings', size);
      expect(list.slice(0, 2), size).toEqual(['token-quiet', 'new-token']);
      expect(list, size).toEqual(expect.arrayContaining(['listing', 'listing-foot', 'listing-right', 'listing-plain']));
      const coins = list.filter(id => id.startsWith('token') || id.startsWith('new-token'));
      expect(list.slice(0, coins.length), size).toEqual(coins);
    }
    /* a coin is its own kind of picture, not a drawing: the new-token header stays */
    expect(ids('banner', 'x-banner')).toEqual(expect.arrayContaining(['x-header-pattern', 'x-header-drawing', 'x-header-data', 'x-header-coin']));
    /* article headers live with the posts, at X's and LinkedIn's sizes */
    for (const size of ['x-article', 'li-article'] as const) expect(ids('data', size).length + ids('images', size).length + ids('words', size).length, size).toBeGreaterThan(2);
    for (const s of THREAD_STARTERS) {
      expect(s.posts.length, s.id).toBeGreaterThan(1);
      for (const p of s.posts) expect(TEMPLATES.some(t => t.id === p.from), `${s.id}: ${p.from}`).toBe(true);
    }
    const all = TEMPLATES.map(t => t.id);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('the card over two pictures', () => {
  it('puts a photo under the card and a quiet dot screen beside it, at every size', async () => {
    const { specOf } = await import('../src/social/render');
    const t = TEMPLATES.find(x => x.id === 'campaign-card')!;
    for (const size of ['portrait', 'square', 'landscape'] as const) {
      const post = newPost({ ...(JSON.parse(JSON.stringify(t.post)) as object), size });
      const thread: Thread = { kind: 'posts', ground: 'dark', size, numberText: false, numberCards: false, posts: [post] };
      const L = layoutCard(specOf(thread, post, 0), fake);
      const card = L.card!;
      const b = L.backdrop!;
      const s = L.screen!;
      expect(b, size).toBeTruthy();
      expect(b.x, size).toBe(0);
      expect(b.y + b.h, size).toBe(L.height);
      expect(b.x + b.w, size).toBe(card.x + card.w);
      expect(s.x + s.w, `${size} screen stops at the card`).toBe(card.x);
      expect(L.frame!.x + L.frame!.w, `${size} screenshot to the right edge`).toBe(L.width);
    }
  });

  it('shows samples only in the gallery: no template carries a picture into the editor', async () => {
    for (const t of TEMPLATES) {
      expect(t.post.image ?? null, t.id).toBeNull();
      expect(t.post.backdrop ?? null, t.id).toBeNull();
    }
    const { sampleImage } = await import('../src/social/images');
    expect(sampleImage('terminal').id).toBe('sample:terminal');
  });
});

describe('headers stay quiet', () => {
  it('gives a profile header its title only, and an article header its line under the title', async () => {
    const { specOf } = await import('../src/social/render');
    for (const size of ['x-banner', 'li-banner', 'x-article', 'li-article'] as const) {
      const post = newPost({ size, layout: 'poster', visual: 'none', headline: 'Options on every market, every hour.', sub: 'A line under it.' });
      const thread: Thread = { kind: 'posts', ground: 'dark', size: 'portrait', numberText: false, numberCards: false, posts: [post] };
      const L = layoutCard(specOf(thread, post, 0), fake);
      expect(!!L.sub, size).toBe(size === 'x-article' || size === 'li-article');
      expect(L.quietData, `${size}: charts without words`).toBe(true);
    }
    for (const t of TEMPLATES.filter(t => t.post.size === 'x-banner')) expect(t.post.sub ?? '', t.id).toBe('');
  });
});
