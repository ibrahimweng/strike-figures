/* Posts to start from: the brand book's posters (tagline posters 4.9,
   campaign posters 4.10, the photo cover 1.5), set up as posts. Each fills
   a post's look and words; the words are examples to replace. */
import { presetSpec } from '../pattern/spec';
import { type ChartKind, DEFAULT_CHART, exampleChart } from './chart';
import type { CardSize, PostLayout } from './layout';
import type { Post } from './types';
import { TAGLINE } from './voice';

/** where a template shows in the gallery: posts by what they show, then the formats for profiles and articles */
export type Shelf = 'data' | 'images' | 'words' | 'listings' | 'banner' | 'avatar';

export interface Template {
  id: string;
  /** the poster system from the reference reel, a poster from the brand book, or a profile or article format */
  group: 'poster' | 'book' | 'format';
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
  { value: 'listing', label: 'Listing', title: 'A new market: four panels split by a gray cross (drag it to rearrange them), or plain' },
];

const chart = (p: Partial<typeof DEFAULT_CHART>) => ({ ...DEFAULT_CHART, ...p });
const diagram = (kind: ChartKind, extra: Partial<typeof DEFAULT_CHART> = {}) => chart({ kind, ...exampleChart(kind), ...extra });

export const TEMPLATES: Template[] = [
  {
    id: 'poster-wheel',
    group: 'poster',
    ref: '',
    label: 'Wheel',
    note: 'Numbers by ticker, the one that matters in green.',
    post: { layout: 'poster', ground: 'dark', visual: 'chart', chart: diagram('wheel'), headline: 'Options on every market, every hour.', sub: 'Implied volatility by ticker, Oct 2026.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-network',
    group: 'poster',
    ref: '',
    label: 'Network',
    note: 'Everything branching from one place.',
    post: { layout: 'poster', ground: 'dark', visual: 'chart', chart: diagram('network'), headline: 'Every market, one account.', sub: 'Stocks, indices, crypto and compute from one margin account.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-burst',
    group: 'poster',
    ref: '',
    label: 'Burst',
    note: 'Moments fanning out from one point.',
    post: { layout: 'poster', ground: 'dark', visual: 'chart', chart: diagram('burst'), headline: 'Markets move when others are closed.', sub: 'Earnings after the close, policy on a weekend, Asia overnight.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-dots',
    group: 'poster',
    ref: '',
    label: 'Drawing',
    note: 'Any illustration, whole, set back behind the words.',
    post: { layout: 'poster', ground: 'dark', visual: 'panel', figure: { kind: 'library', id: 'rising-blocks' }, figureStyle: 'lines', headline: 'Options on every market, every hour.', sub: 'Stocks, indices, crypto and compute, on one exchange.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'token-quiet',
    group: 'poster',
    ref: '',
    label: 'Coin, headline on top',
    note: 'The headline under the logo, the coin below it.',
    post: { layout: 'quiet', ground: 'dark', visual: 'panel', figure: { kind: 'library', id: 'coin' }, figureStyle: 'lines', figureIcon: { kind: 'text', text: 'XYZ' }, headline: 'XYZ options are live.', sub: '', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'new-token',
    group: 'poster',
    ref: '',
    label: 'Coin',
    note: 'A coin with the token on its face: type the ticker or add its logo.',
    post: { layout: 'poster', ground: 'dark', visual: 'panel', figure: { kind: 'library', id: 'coin' }, figureStyle: 'lines', figureIcon: { kind: 'text', text: 'XYZ' }, headline: 'Options on XYZ, every hour.', sub: 'Calls and puts on XYZ, settled in USDC.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'new-token-dots',
    group: 'poster',
    ref: '',
    label: 'Coin, centered',
    note: 'The same coin, the headline centered under it.',
    post: { layout: 'poster', side: 'right', ground: 'dark', visual: 'panel', figure: { kind: 'library', id: 'coin' }, figureStyle: 'lines', figureIcon: { kind: 'text', text: 'XYZ' }, headline: 'XYZ options are live.', sub: 'Calls and puts, settled in USDC, open every hour.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'token-product',
    group: 'poster',
    ref: '',
    label: 'Coin, listing',
    note: 'A row of facts across the top, the headline, the coin below.',
    post: { layout: 'product', ground: 'dark', visual: 'panel', figure: { kind: 'library', id: 'coin' }, figureStyle: 'lines', figureIcon: { kind: 'text', text: 'XYZ' }, headline: 'Trade XYZ options, every hour.', sub: 'Calls and puts, settled in USDC.', eyebrow: '', details: 'New listing\nXYZ\nCalls and puts\nUSDC', pattern: null },
  },
  {
    id: 'token-strike',
    group: 'poster',
    ref: '',
    label: 'Coin, Strike mark',
    note: 'The coin with the Strike mark on its face.',
    post: { layout: 'poster', ground: 'dark', visual: 'panel', figure: { kind: 'library', id: 'coin' }, figureStyle: 'lines', figureIcon: { kind: 'strike' }, headline: 'Every market, one account.', sub: 'Collateral in USDC, margin across every position.', eyebrow: '', details: '', pattern: null },
  },
  /* listings: a new market on four panels split by a gray cross; where the cross sits decides what goes where (see listing.ts) */
  {
    id: 'listing',
    group: 'poster',
    ref: '',
    label: 'Listing',
    note: 'The words beside the trading screen, the logo in dots under them. Drag the cross to rearrange.',
    post: { layout: 'listing', ground: 'dark', visual: 'screenshot', panels: true, corner: 'tl', figureIcon: { kind: 'text', text: 'XYZ' }, headline: 'XYZ options are live.', sub: '', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'listing-foot',
    group: 'poster',
    ref: '',
    label: 'Listing, words at the foot',
    note: 'The logo in dots on top, the words under it.',
    post: { layout: 'listing', ground: 'dark', visual: 'screenshot', panels: true, corner: 'bl', figureIcon: { kind: 'text', text: 'XYZ' }, headline: 'Trade XYZ options, every hour.', sub: '', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'listing-right',
    group: 'poster',
    ref: '',
    label: 'Listing, screen first',
    note: 'The trading screen at the left, the words beside it.',
    post: { layout: 'listing', ground: 'dark', visual: 'screenshot', panels: true, corner: 'tr', figureIcon: { kind: 'text', text: 'XYZ' }, headline: 'XYZ now on Strike', sub: '', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'listing-plain',
    group: 'poster',
    ref: '',
    label: 'Listing, plain',
    note: 'No panels: the logo and words at the top, the company’s logo in dots running off the corner.',
    post: { layout: 'listing', ground: 'dark', visual: 'screenshot', panels: false, corner: 'tl', figureIcon: { kind: 'text', text: 'XYZ' }, headline: 'Calls and puts on XYZ, every hour.', sub: '', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-words',
    group: 'poster',
    ref: '',
    label: 'Words, details',
    note: 'The words alone, large; details top right; a quiet pattern behind.',
    post: { layout: 'poster', ground: 'dark', visual: 'none', headline: 'Markets close. Strike doesn’t.', sub: 'Options on stocks, crypto and compute, open every hour.', eyebrow: '', details: 'About 80 underlyings\nOpen 168 hours a week', pattern: presetSpec('soft-wave') },
  },
  {
    id: 'quiet',
    group: 'poster',
    ref: '',
    label: 'Words, pattern',
    note: 'A short line over a quiet dot pattern.',
    post: { layout: 'quiet', ground: 'dark', visual: 'none', headline: 'From signup to trade in minutes', sub: '', eyebrow: '', details: '', pattern: presetSpec('rings') },
  },
  {
    id: 'quiet-statement',
    group: 'poster',
    ref: '',
    label: 'Statement',
    note: 'One sentence, set large, and room to breathe.',
    post: { layout: 'quiet', side: 'right', ground: 'dark', visual: 'none', headline: 'Strike finds the trade among a thousand charts', sub: '', eyebrow: '', details: '', pattern: presetSpec('discs') },
  },
  {
    id: 'quiet-burst',
    group: 'poster',
    ref: '',
    label: 'Burst, headline on top',
    note: 'A short line above, the moments fanning out below.',
    post: { layout: 'quiet', ground: 'dark', visual: 'chart', chart: diagram('burst'), headline: 'From signup to trade in minutes', sub: '', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'product-flow',
    group: 'poster',
    ref: '',
    label: 'Flow',
    note: 'What goes in, and what Strike gives back.',
    post: { layout: 'product', ground: 'dark', visual: 'chart', chart: diagram('flow'), headline: 'Every market into one margin account.', sub: 'Collateral in USDC, margin across every position.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'product-table',
    group: 'poster',
    ref: '',
    label: 'Table',
    note: 'A few rows from the product, in mono.',
    post: { layout: 'product', ground: 'dark', visual: 'chart', chart: diagram('table'), headline: 'Every chain, one screen.', sub: 'Every expiry and strike, with margin worked out as you trade.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-layers',
    group: 'poster',
    ref: '',
    label: 'Layers',
    note: 'How the parts stack up.',
    post: { layout: 'poster', ground: 'dark', visual: 'chart', chart: diagram('layers'), headline: 'Collateral, margin and settlement in one place.', sub: 'Collateral in USDC, margin across positions, cash settlement.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-week',
    group: 'poster',
    ref: '',
    label: 'Week',
    note: 'Events across the 168 hours of a week.',
    post: { layout: 'poster', ground: 'dark', visual: 'chart', chart: diagram('timeline'), headline: 'Open all 168 hours of the week.', sub: 'Listed options trade about 32.5 hours a week. Strike is open for all 168.', eyebrow: '', details: '', pattern: null },
  },
  {
    id: 'poster-screenshot',
    group: 'poster',
    ref: '',
    label: 'Screenshot',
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
    note: 'Light ground, a green panel, one number in Geist Pixel Square.',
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
  /* ---- profile headers, article headers and profile pictures ---- */
  {
    id: 'x-header-drawing',
    group: 'format',
    ref: '',
    label: 'Drawing',
    note: 'The tagline, a drawing set back at the right.',
    post: { size: 'x-banner', layout: 'poster', ground: 'dark', visual: 'panel', figure: { kind: 'library', id: 'rising-blocks' }, figureStyle: 'lines', headline: 'Options on every market, every hour.', sub: '', eyebrow: '', details: '', pattern: null, risk: false },
  },
  {
    id: 'x-header-pattern',
    group: 'format',
    ref: '',
    label: 'Pattern',
    note: 'The tagline over a quiet dot pattern.',
    post: { size: 'x-banner', layout: 'poster', ground: 'dark', visual: 'none', headline: 'Options on every market, every hour.', sub: '', eyebrow: '', details: '', pattern: presetSpec('soft-wave'), risk: false },
  },
  {
    id: 'x-header-coin',
    group: 'format',
    ref: '',
    label: 'New token',
    note: 'A new listing, with the coin at the right.',
    post: { size: 'x-banner', layout: 'poster', ground: 'dark', visual: 'panel', figure: { kind: 'library', id: 'coin' }, figureStyle: 'lines', figureIcon: { kind: 'text', text: 'XYZ' }, headline: 'XYZ options are live.', sub: '', eyebrow: '', details: '', pattern: null, risk: false },
  },
  {
    id: 'x-header-data',
    group: 'format',
    ref: '',
    label: 'Data',
    note: 'The tagline, a ray burst at the right: shapes only, no labels.',
    post: { size: 'x-banner', layout: 'poster', ground: 'dark', visual: 'chart', chart: diagram('burst'), headline: 'Options on every market, every hour.', sub: '', eyebrow: '', details: '', pattern: null, risk: false },
  },
  {
    id: 'x-article-drawing',
    group: 'format',
    ref: '',
    label: 'Drawing',
    note: 'The article title, a drawing set back at the right.',
    post: { size: 'x-article', layout: 'poster', ground: 'dark', visual: 'panel', figure: { kind: 'library', id: 'globe' }, figureStyle: 'lines', headline: 'How options trade around the clock', sub: 'Why listed markets close, and what changes when they don’t.', eyebrow: '', details: '', pattern: null, risk: false },
  },
  {
    id: 'x-article-data',
    group: 'format',
    ref: '',
    label: 'Data',
    note: 'The article title with the moments that matter.',
    post: { size: 'x-article', layout: 'poster', ground: 'dark', visual: 'chart', chart: diagram('burst'), headline: 'Markets move when others are closed', sub: '', eyebrow: '', details: '', pattern: null, risk: false },
  },
  {
    id: 'x-article-words',
    group: 'format',
    ref: '',
    label: 'Words, pattern',
    note: 'The article title over a quiet dot pattern.',
    post: { size: 'x-article', layout: 'poster', ground: 'dark', visual: 'none', headline: 'Every market, one account', sub: 'A guide to unified margin on Strike.', eyebrow: '', details: '', pattern: presetSpec('discs'), risk: false },
  },
  {
    id: 'avatar-black',
    group: 'format',
    ref: '',
    label: 'Black',
    note: 'The 3D green mark on black.',
    post: { size: 'avatar', layout: 'poster', ground: 'dark', visual: 'none', headline: 'Strike', sub: '', eyebrow: '', details: '', pattern: null, risk: false },
  },
  {
    id: 'avatar-green',
    group: 'format',
    ref: '',
    label: 'Green',
    note: 'The flat white mark on the green gradient.',
    post: { size: 'avatar', layout: 'poster', ground: 'green', visual: 'none', headline: 'Strike', sub: '', eyebrow: '', details: '', pattern: null, risk: false },
  },
  {
    id: 'avatar-white',
    group: 'format',
    ref: '',
    label: 'White',
    note: 'The 3D black mark on white.',
    post: { size: 'avatar', layout: 'poster', ground: 'light', visual: 'none', headline: 'Strike', sub: '', eyebrow: '', details: '', pattern: null, risk: false },
  },
];

/** Ready-made threads: a few posts that tell one story, numbered. */
export const THREAD_STARTERS: { id: string; label: string; note: string; posts: { from: string; headline: string; sub: string }[] }[] = [
  {
    id: 'launch',
    label: 'Launch',
    note: 'Say what Strike is, then how to start.',
    posts: [
      { from: 'poster-words', headline: 'Markets close. Strike doesn’t.', sub: 'Options on stocks, crypto and compute, open every hour.' },
      { from: 'poster-network', headline: 'Every market, one account.', sub: 'Stocks, indices, crypto and compute from one margin account.' },
      { from: 'poster-week', headline: 'Open all 168 hours of the week.', sub: 'Listed options trade about 32.5 hours a week. Strike is open for all 168.' },
      { from: 'quiet', headline: 'From signup to trade in minutes', sub: '' },
    ],
  },
  {
    id: 'token',
    label: 'New token',
    note: 'A new listing: the coin, its hours, the call to trade.',
    posts: [
      { from: 'new-token', headline: 'Options on XYZ, every hour.', sub: 'Calls and puts on XYZ, settled in USDC.' },
      { from: 'poster-burst', headline: 'XYZ moves when others are closed.', sub: 'Trade it at any hour of the week.' },
      { from: 'quiet-statement', headline: 'Trade XYZ options today.', sub: '' },
    ],
  },
  {
    id: 'hours',
    label: 'Market hours',
    note: 'Show that the markets are open around the clock.',
    posts: [
      { from: 'poster-week', headline: 'Open all 168 hours of the week.', sub: 'Listed options trade about 32.5 hours a week.' },
      { from: 'poster-wheel', headline: 'Volatility doesn’t wait for the open.', sub: 'Implied volatility by ticker, Oct 2026.' },
      { from: 'quiet', headline: 'Trade when it happens', sub: '' },
    ],
  },
];

/** Which shelf of the gallery a template sits on: posts (and article headers) by what they show; profile headers and pictures apart. */
export function shelfOf(t: Template): Shelf {
  const p = t.post;
  if (p.size === 'avatar') return 'avatar';
  if (p.size === 'x-banner' || p.size === 'li-banner') return 'banner';
  /* a new listing, announced with the coin or on the four panels: one shelf, the coins first */
  if (p.layout === 'listing') return 'listings';
  if (p.figure?.kind === 'library' && p.figure.id === 'coin') return 'listings';
  if (p.visual === 'chart') return 'data';
  if (p.visual === 'none') return 'words';
  return 'images';
}

/** The sizes a template comes in: posts at 16:9, 1:1 and 4:5; article headers at X's and LinkedIn's; profile headers likewise. */
export function sizesOf(t: Template): CardSize[] {
  const s = t.post.size;
  if (!s) return ['landscape', 'square', 'portrait'];
  if (s === 'x-article' || s === 'li-article') return ['x-article', 'li-article'];
  if (s === 'x-banner' || s === 'li-banner') return ['x-banner', 'li-banner'];
  return [s];
}
