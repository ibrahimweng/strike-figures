/* Posts to start from: the brand book's posters (tagline posters 4.9,
   campaign posters 4.10, the photo cover 1.5), set up as posts. Each fills
   a post's look and words; the words are examples to replace. */
import { presetSpec } from '../pattern/spec';
import { type ChartKind, DEFAULT_CHART, exampleChart } from './chart';
import type { PostLayout } from './layout';
import type { Post } from './types';
import { TAGLINE } from './voice';

export interface Template {
  id: string;
  /** the poster system from the reference reel, or a poster from the brand book */
  group: 'poster' | 'book';
  /** where it comes from in the brand book */
  ref: string;
  label: string;
  /** what it suits */
  note: string;
  post: Partial<Post>;
}

export const LAYOUT_OPTIONS: { value: PostLayout; label: string; title: string }[] = [
  { value: 'poster', label: 'Data poster', title: 'The logo and details at the top, your chart or picture in the middle, the headline at the foot' },
  { value: 'quiet', label: 'Quiet', title: 'The logo and a short headline centered at the top, open space below' },
  { value: 'product', label: 'Product', title: 'A row of details across the top, the headline, then the product drawn below' },
  { value: 'standard', label: 'Standard', title: 'Words and picture side by side or stacked, logo at the foot' },
  { value: 'tagline', label: 'Tagline', title: 'The picture fills the top; the logo above the words at the foot (brand book 4.9)' },
  { value: 'hero', label: 'Big number', title: 'One huge number, with the words before and after it (brand book 4.10)' },
  { value: 'split', label: 'Split', title: 'The headline in two parts, rays or a picture between (brand book 4.10)' },
  { value: 'card', label: 'Card', title: 'The words on a white card over a screenshot or photo (brand book 4.10)' },
  { value: 'cover', label: 'Cover', title: 'The logo large in the middle, the words small at the foot (brand book 1.5)' },
];

const chart = (p: Partial<typeof DEFAULT_CHART>) => ({ ...DEFAULT_CHART, ...p });
const diagram = (kind: ChartKind, extra: Partial<typeof DEFAULT_CHART> = {}) => chart({ kind, ...exampleChart(kind), ...extra });

export const TEMPLATES: Template[] = [
  {
    id: 'poster-wheel',
    group: 'poster',
    ref: '',
    label: 'Data poster, wheel',
    note: 'Numbers by ticker, the one that matters in green.',
    post: { layout: 'poster', ground: 'dark', visual: 'chart', chart: diagram('wheel'), headline: 'Options on every market, every hour.', sub: 'Implied volatility by ticker, Oct 2026.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-network',
    group: 'poster',
    ref: '',
    label: 'Data poster, network',
    note: 'Everything branching from one place.',
    post: { layout: 'poster', ground: 'dark', visual: 'chart', chart: diagram('network'), headline: 'Every market, one account.', sub: 'Stocks, indices, crypto and compute from one margin account.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-burst',
    group: 'poster',
    ref: '',
    label: 'Data poster, burst',
    note: 'Moments fanning out from one point.',
    post: { layout: 'poster', ground: 'dark', visual: 'chart', chart: diagram('burst'), headline: 'Markets move when others are closed.', sub: 'Earnings after the close, policy on a weekend, Asia overnight.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-dots',
    group: 'poster',
    ref: '',
    label: 'Data poster, drawing',
    note: 'Any illustration, whole, set back behind the words.',
    post: { layout: 'poster', ground: 'dark', visual: 'panel', figure: { kind: 'library', id: 'rising-blocks' }, figureStyle: 'lines', headline: 'Options on every market, every hour.', sub: 'Stocks, indices, crypto and compute, on one exchange.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'new-token',
    group: 'poster',
    ref: '',
    label: 'New token',
    note: 'A coin with the token on its face: type the ticker or add its logo.',
    post: { layout: 'poster', ground: 'dark', visual: 'panel', figure: { kind: 'library', id: 'coin' }, figureStyle: 'lines', figureIcon: { kind: 'text', text: 'XYZ' }, headline: 'Options on XYZ, every hour.', sub: 'Calls and puts on XYZ, settled in USDC.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'new-token-dots',
    group: 'poster',
    ref: '',
    label: 'New token, centered',
    note: 'The same coin, the headline centered under it.',
    post: { layout: 'poster', side: 'right', ground: 'dark', visual: 'panel', figure: { kind: 'library', id: 'coin' }, figureStyle: 'lines', figureIcon: { kind: 'text', text: 'XYZ' }, headline: 'XYZ options are live.', sub: 'Calls and puts, settled in USDC, open every hour.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-words',
    group: 'poster',
    ref: '',
    label: 'Words, with details',
    note: 'The words alone, large; details top right; a quiet pattern behind.',
    post: { layout: 'poster', ground: 'dark', visual: 'none', headline: 'Markets close. Strike doesn’t.', sub: 'Options on stocks, crypto and compute, open every hour.', eyebrow: '', details: 'About 80 underlyings\nOpen 168 hours a week', pattern: presetSpec('soft-wave') },
  },
  {
    id: 'quiet',
    group: 'poster',
    ref: '',
    label: 'Quiet',
    note: 'A short line over a quiet dot pattern.',
    post: { layout: 'quiet', ground: 'dark', visual: 'none', headline: 'From signup to trade in minutes', sub: '', eyebrow: '', details: '', pattern: presetSpec('rings') },
  },
  {
    id: 'quiet-statement',
    group: 'poster',
    ref: '',
    label: 'Quiet, statement',
    note: 'One sentence, set large, and room to breathe.',
    post: { layout: 'quiet', side: 'right', ground: 'dark', visual: 'none', headline: 'Strike finds the trade among a thousand charts', sub: '', eyebrow: '', details: '', pattern: presetSpec('discs') },
  },
  {
    id: 'quiet-burst',
    group: 'poster',
    ref: '',
    label: 'Quiet, burst',
    note: 'A short line above, the moments fanning out below.',
    post: { layout: 'quiet', ground: 'dark', visual: 'chart', chart: diagram('burst'), headline: 'From signup to trade in minutes', sub: '', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'product-flow',
    group: 'poster',
    ref: '',
    label: 'Product, flow',
    note: 'What goes in, and what Strike gives back.',
    post: { layout: 'product', ground: 'dark', visual: 'chart', chart: diagram('flow'), headline: 'Every market into one margin account.', sub: 'Collateral in USDC, margin across every position.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'product-table',
    group: 'poster',
    ref: '',
    label: 'Product, table',
    note: 'A few rows from the product, in mono.',
    post: { layout: 'product', ground: 'dark', visual: 'chart', chart: diagram('table'), headline: 'Every chain, one screen.', sub: 'Every expiry and strike, with margin worked out as you trade.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-layers',
    group: 'poster',
    ref: '',
    label: 'Data poster, layers',
    note: 'How the parts stack up.',
    post: { layout: 'poster', ground: 'dark', visual: 'chart', chart: diagram('layers'), headline: 'Collateral, margin and settlement in one place.', sub: 'Collateral in USDC, margin across positions, cash settlement.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-week',
    group: 'poster',
    ref: '',
    label: 'Data poster, week',
    note: 'Events across the 168 hours of a week.',
    post: { layout: 'poster', ground: 'dark', visual: 'chart', chart: diagram('timeline'), headline: 'Open all 168 hours of the week.', sub: 'Listed options trade about 32.5 hours a week. Strike is open for all 168.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-screenshot',
    group: 'poster',
    ref: '',
    label: 'Data poster, screenshot',
    note: 'Your analytics, framed as they are.',
    post: { layout: 'poster', ground: 'dark', visual: 'screenshot', headline: 'Volume, every hour of the week.', sub: 'Source: Strike. Times in ET.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'campaign-number',
    group: 'book',
    ref: '4.10',
    label: 'Big number',
    note: 'One fact, its number huge, hairline bars behind it.',
    post: {
      layout: 'hero',
      ground: 'green',
      visual: 'chart',
      chart: chart({ kind: 'bars', rows: ['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'].map((label, i) => ({ label, value: 30 + ((i * 37) % 50) })), highlight: -1, source: '', pixel: false }),
      headline: 'Listed options are closed *81%* of the week.',
      sub: '',
      eyebrow: '',
      details: '',
      pattern: null,
    },
  },
  {
    id: 'tagline-number',
    group: 'book',
    ref: '4.9',
    label: 'Tagline, pixel number',
    note: 'Light ground, a green panel, one number in Geist Pixel Circle.',
    post: { layout: 'standard', ground: 'light', side: 'right', visual: 'chart', chart: chart({ kind: 'number', big: '24%', caption: '', pixel: true, panel: 'green' }), headline: TAGLINE, sub: '', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'campaign-card',
    group: 'book',
    ref: '4.10',
    label: 'Card',
    note: 'A product line on a white card over your screenshot.',
    post: { layout: 'card', ground: 'dark', visual: 'screenshot', headline: 'The terminal,', sub: 'rebuilt for options.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'campaign-rays',
    group: 'book',
    ref: '4.10',
    label: 'Split, rays',
    note: 'The tagline split in two, rays from the mark to each ticker.',
    post: { layout: 'split', ground: 'green', visual: 'chart', chart: chart({ kind: 'rays', ...exampleChart('rays') }), headline: 'Options on every market, every hour.', sub: '', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'cover-photo',
    group: 'book',
    ref: '1.5',
    label: 'Cover, photo',
    note: 'A photo, the logo large, the tagline small at the foot.',
    post: { layout: 'cover', visual: 'photo', headline: TAGLINE, sub: '', eyebrow: '', details: '', pattern: null },
  },
];
