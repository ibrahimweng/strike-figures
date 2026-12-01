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
  it('suggests the ticker the post names, and the coin for token posts', async () => {
    const { suggestFigures } = await import('../src/social/advice');
    expect(suggestFigures('New listing: options on SOL tokens', 3)[0]!.id).toBe('coin');
    const tpl = TEMPLATES.find(x => x.id === 'new-token')!;
    const p = newPost({ ...JSON.parse(JSON.stringify(tpl.post)), headline: 'Options on SOL, every hour.' });
    const t: Thread = { kind: 'posts', ground: 'dark', size: 'portrait', numberText: false, numberCards: false, posts: [p] };
    const tip = adviseFor(t, p, 0, { layout: null }).find(a => a.id === 'coin:SOL');
    expect(tip?.apply?.patch.figureIcon).toEqual({ kind: 'text', text: 'SOL' });
    expect(tip?.apply?.patch.sub).toBe('Calls and puts on SOL, settled in USDC.');
  });
});
