/* Charts on a card: a few numbers someone types in, drawn the brand's way.
   Number first; grays with one series in green; tickers in Medium over
   their values in Regular; hairline axes; a source line.

   Kinds: a big number, bars, a histogram, a line, an area, rings (one ring
   per row, concentric), a wheel (segmented radial: petals sized by value)
   and rays (labelled points joined to one hub).

   Diagrams, in the poster language (diagrams.ts): a network, a ray burst,
   isometric layers, a table card, a flow and a week timeline. */

export type ChartKind = 'number' | 'bars' | 'histogram' | 'line' | 'area' | 'ring' | 'wheel' | 'rays' | 'network' | 'burst' | 'layers' | 'table' | 'flow' | 'timeline';

export interface ChartRow {
  label: string;
  value: number;
  /** a second word or two: a chip on a diagram, a column in a table */
  note?: string;
}

export interface ChartSpec {
  kind: ChartKind;
  rows: ChartRow[];
  /** the row drawn in green; null: the largest (bars, wheel, rays), the last (line, area), the first (ring) */
  highlight: number | null;
  /** around each value: "IV " and "%" make "IV 106.2%" */
  prefix: string;
  suffix: string;
  /** decimal places; null: as typed */
  decimals: number | null;
  /** the big number, as written ("81%", "$4.2M"), and what it counts */
  big: string;
  caption: string;
  /** the big number in Geist Pixel Circle */
  pixel: boolean;
  /** data marks in dots instead of solid */
  dots: boolean;
  /** "Source: Strike, Oct 2026" */
  source: string;
  /** rings: the whole each value is a share of (100 for percentages) */
  total: number;
  /** the panel behind the chart: the card's own, or the green gradient */
  panel: 'ground' | 'green';
  /** the table card's heading in mono capitals, inside the card: "Option chain" */
  stat: string;
}

export const CHART_KINDS: { value: ChartKind; label: string; title: string }[] = [
  { value: 'number', label: 'Number', title: 'One big number, and what it counts' },
  { value: 'bars', label: 'Bars', title: 'Values side by side' },
  { value: 'histogram', label: 'Histogram', title: 'How values spread across ranges' },
  { value: 'line', label: 'Line', title: 'A value over time' },
  { value: 'area', label: 'Area', title: 'A value over time, filled' },
  { value: 'ring', label: 'Rings', title: 'Shares of a whole, as concentric rings' },
  { value: 'wheel', label: 'Wheel', title: 'Segments around a center, sized by value' },
  { value: 'rays', label: 'Rays', title: 'Labeled points joined to one hub' },
  { value: 'network', label: 'Network', title: 'A hub branching out to each row, lit along the one that matters' },
  { value: 'burst', label: 'Burst', title: 'Rays fanning out from one point, each row a labeled dot' },
  { value: 'layers', label: 'Layers', title: 'Stacked isometric planes, one per row, with chips' },
  { value: 'table', label: 'Table', title: 'A card of rows in mono, the one that matters marked' },
  { value: 'flow', label: 'Flow', title: 'The rows feed into Strike, which gives one result' },
  { value: 'timeline', label: 'Week', title: 'Lanes across the 168 hours of a week, each row an event' },
];

/** Which kinds use the note column, and what it is called there. */
export const NOTE_NAME: Partial<Record<ChartKind, string>> = { network: 'Note', burst: 'Note', layers: 'Chip', table: 'Middle', flow: 'Note', timeline: 'Chip' };
/** What the value means in each diagram, for the editor. */
export const VALUE_NAME: Partial<Record<ChartKind, string>> = { network: 'Size', burst: 'Order', layers: 'Value', flow: 'Value', timeline: 'Hour (0–168)' };
/** Diagrams that use the stat line. */
/* only the table card has a heading (inside the card); no diagram puts a label over itself */
export const USES_STAT: ChartKind[] = ['table'];
/** Diagrams that use the caption (the result of a flow). */
export const USES_CAPTION: ChartKind[] = ['number', 'flow'];

const IV_ROWS: ChartRow[] = [
  { label: 'DELL', value: 551.9 },
  { label: 'AMZN', value: 30 },
  { label: 'MSFT', value: 32 },
  { label: 'LITE', value: 138 },
  { label: 'AAPL', value: 20.5 },
  { label: 'AMD', value: 106.2 },
];

const HOURS: ChartRow[] = ['00', '03', '06', '09', '12', '15', '18', '21'].map((label, i) => ({ label, value: [42, 31, 28, 55, 71, 88, 64, 49][i]! }));

/** Example data for each kind, so a new chart shows something sensible. */
export function exampleChart(kind: ChartKind): Partial<ChartSpec> {
  switch (kind) {
    case 'number':
      return { big: '81%', caption: 'of the week, listed options are closed', rows: [] };
    case 'bars':
      return { rows: HOURS, prefix: '', suffix: '', source: 'Volume by hour, ET. Source: Strike' };
    case 'histogram':
      return {
        rows: ['0–10', '10–20', '20–30', '30–40', '40–50', '50–60', '60+'].map((label, i) => ({ label, value: [4, 11, 19, 24, 15, 8, 3][i]! })),
        prefix: '',
        suffix: '',
        source: 'Implied volatility, % of underlyings',
      };
    case 'line':
    case 'area':
      return { rows: ['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug'].map((label, i) => ({ label, value: [12, 18, 16, 27, 33, 41][i]! })), prefix: '$', suffix: 'M', source: 'Monthly volume' };
    case 'ring':
      return { rows: [{ label: 'Closed', value: 81 }, { label: 'Open', value: 19 }], prefix: '', suffix: '%', total: 100, source: 'Share of the week' };
    case 'wheel':
    case 'rays':
      return { rows: IV_ROWS, prefix: 'IV ', suffix: '%', source: '' };
    case 'network':
      return {
        rows: [
          { label: 'Stocks', value: 32 },
          { label: 'Indices', value: 8 },
          { label: 'ETFs', value: 14 },
          { label: 'Crypto', value: 12 },
          { label: 'Compute', value: 6 },
          { label: 'Pre-IPO', value: 4 },
        ],
        prefix: '',
        suffix: '',
        stat: '',
        source: '',
      };
    case 'burst':
      return {
        rows: [
          { label: 'Asia open', value: 1, note: 'Sun 20:00 ET' },
          { label: 'Europe open', value: 2, note: 'Mon 03:00 ET' },
          { label: 'US open', value: 3, note: 'Mon 09:30 ET' },
          { label: 'Earnings', value: 4, note: 'Thu 16:05 ET' },
          { label: 'Weekend', value: 5, note: 'Sat 00:00 ET' },
        ],
        prefix: '',
        suffix: '',
        highlight: 4,
        source: '',
      };
    case 'layers':
      return {
        rows: [
          { label: 'Collateral', value: 1, note: 'USDC' },
          { label: 'Margin', value: 2, note: 'One account' },
          { label: 'Settlement', value: 3, note: 'Cash, in USDC' },
        ],
        prefix: '',
        suffix: '',
        highlight: 1,
        source: '',
      };
    case 'table':
      return {
        rows: [
          { label: 'AAPL', value: 4.12, note: 'Call 230' },
          { label: 'NVDA', value: 6.8, note: 'Put 180' },
          { label: 'BTC', value: 3.4, note: 'Call 120K' },
          { label: 'SPY', value: 2.15, note: 'Put 640' },
          { label: 'ETH', value: 1.95, note: 'Call 5K' },
        ],
        prefix: '$',
        suffix: '',
        decimals: 2,
        stat: 'Option chain',
        highlight: 1,
        source: '',
      };
    case 'flow':
      return {
        rows: [
          { label: 'Stocks', value: 1, note: 'AAPL NVDA TSLA' },
          { label: 'Crypto', value: 2, note: 'BTC ETH SOL' },
          { label: 'Indices', value: 3, note: 'SPX NDX' },
          { label: 'Compute', value: 4, note: 'H100 B200' },
        ],
        prefix: '',
        suffix: '',
        caption: 'One margin account',
        highlight: -1,
        source: '',
      };
    case 'timeline':
      return {
        rows: [
          { label: 'Asia', value: 20, note: 'Open' },
          { label: 'Europe', value: 51, note: 'Open' },
          { label: 'US', value: 81.5, note: 'Earnings' },
          { label: 'Weekend', value: 124, note: 'Strike open' },
        ],
        prefix: '',
        suffix: '',
        highlight: 3,
        source: '',
      };
  }
}

export const DEFAULT_CHART: ChartSpec = {
  kind: 'bars',
  rows: HOURS,
  highlight: null,
  prefix: '',
  suffix: '',
  decimals: null,
  big: '81%',
  caption: 'of the week',
  pixel: false,
  dots: false,
  source: '',
  total: 100,
  panel: 'ground',
  stat: '',
};

export function fillChart(raw: Partial<ChartSpec> | null | undefined): ChartSpec {
  const c = { ...DEFAULT_CHART, ...(raw ?? {}) };
  c.rows = Array.isArray(c.rows) ? c.rows.filter(r => r && typeof r.label === 'string').map(r => ({ label: r.label, value: Number.isFinite(r.value) ? r.value : 0, ...(typeof r.note === 'string' && r.note ? { note: r.note } : {}) })) : [];
  return c;
}

/** A number typed any way: "1,234.5", "$4.2M", "81%", "−3". */
export function parseValue(text: string): number | null {
  const t = text.trim().replace(/[−–]/g, '-').replace(/,/g, '');
  const m = /(-?\d*\.?\d+)\s*([kmb])?/i.exec(t);
  if (!m) return null;
  let v = Number(m[1]);
  const unit = m[2]?.toLowerCase();
  if (unit === 'k') v *= 1e3;
  else if (unit === 'm') v *= 1e6;
  else if (unit === 'b') v *= 1e9;
  return Number.isFinite(v) ? v : null;
}

/** Rows from pasted text: one per line, "label, value" or "label<tab>value" or "label value". */
export function parseRows(text: string): ChartRow[] {
  const out: ChartRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    const l = line.trim();
    if (!l) continue;
    const m = /^(.*?)[\t,;:]\s*([^\t,;:]+)$/.exec(l) ?? /^(.*\S)\s+(\S+)$/.exec(l);
    if (!m) continue;
    const v = parseValue(m[2]!);
    if (v === null) continue;
    out.push({ label: m[1]!.trim().replace(/^["']|["']$/g, ''), value: v });
  }
  return out;
}

/** A value as the chart shows it. */
export function formatValue(c: Pick<ChartSpec, 'prefix' | 'suffix' | 'decimals'>, v: number): string {
  const places = c.decimals ?? (Number.isInteger(v) ? 0 : Math.min(2, (String(v).split('.')[1] ?? '').length));
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places });
  return `${v < 0 ? '−' : ''}${c.prefix}${s}${c.suffix}`;
}

/** Which row is drawn in green. */
export function highlightOf(c: ChartSpec): number {
  const n = c.rows.length;
  if (!n) return -1;
  if (c.highlight !== null) return c.highlight >= 0 && c.highlight < n ? c.highlight : -1;
  if (c.kind === 'line' || c.kind === 'area') return n - 1;
  if (c.kind === 'ring') return 0;
  let best = 0;
  c.rows.forEach((r, i) => r.value > c.rows[best]!.value && (best = i));
  return best;
}

/** What's off about a chart's data, in plain words: the brand's data rules. */
export function chartIssues(c: ChartSpec): string[] {
  const out: string[] = [];
  const rows = c.rows;
  if (c.kind === 'number') {
    if (!c.big.trim()) out.push('The big number is empty.');
    else if (!/\d/.test(c.big)) out.push('The big number has no digits.');
    return out;
  }
  if (rows.length < 2) out.push('Add at least two rows.');
  const labels = rows.map(r => r.label.trim().toUpperCase()).filter(Boolean);
  const dup = labels.find((l, i) => labels.indexOf(l) !== i);
  if (dup) out.push(`${dup} appears twice: each one appears once per chart.`);
  if (rows.some(r => !r.label.trim())) out.push('Every row needs a label.');
  if (c.kind === 'ring') {
    const sum = rows.reduce((a, r) => a + r.value, 0);
    if (c.total > 0 && Math.abs(sum - c.total) > c.total * 0.005 && rows.length > 1 && sum <= c.total * 1.5) out.push(`The shares add up to ${formatValue(c, sum)}, not ${formatValue(c, c.total)}.`);
    if (rows.length > 5) out.push('More than five rings get hard to read.');
  }
  if ((c.kind === 'bars' || c.kind === 'histogram') && rows.length > 14) out.push('More than 14 bars get hard to read on a post: group them.');
  if ((c.kind === 'wheel' || c.kind === 'rays') && rows.length > 8) out.push('More than eight segments crowd the wheel.');
  if ((c.kind === 'wheel' || c.kind === 'rays' || c.kind === 'ring' || c.kind === 'bars') && rows.some(r => r.value < 0)) out.push('Negative values can’t be drawn here: use a line.');
  const max = { network: 8, burst: 8, layers: 5, table: 9, flow: 6, timeline: 6 }[c.kind as string];
  if (max && rows.length > max) out.push(`Only the first ${max} rows fit this diagram.`);
  if (c.kind === 'timeline' && rows.some(r => r.value < 0 || r.value > 168)) out.push('Week hours run from 0 (Monday 00:00 ET) to 168.');
  const diagram = ['network', 'burst', 'layers', 'table', 'flow', 'timeline', 'wheel', 'rays'].includes(c.kind);
  if (rows.length && !c.source.trim() && !diagram) out.push('Add a source line: where the numbers come from, and when.');
  return out;
}
