/* The logo shelf for coins: type a ticker, get its logo.

   Two places hold logos:
   - the shared shelf, src/coins/logos/: one SVG file per ticker, named by
     it (NVDA.svg), its <title> the name people search by. Adding a file
     there adds the logo for everyone.
   - your own shelf, in this browser: a logo you upload or fix is kept for
     its ticker, and wins over the shared one.
   Every logo goes through the same reader (engine/logo.ts), so a file
   with a background or a badge comes out clean. */
import { importLogo, type LogoShapes } from '../engine/logo';
import type { FigureIcon } from '../social/types';

export type SvgIcon = Extract<FigureIcon, { kind: 'svg' }>;

export interface ShelfLogo {
  ticker: string;
  name: string;
  /** on your own shelf (uploaded or fixed in this browser) */
  mine: boolean;
}

const FILES = import.meta.glob('./logos/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const titleOf = (svg: string) =>
  (/<title>([^<]*)<\/title>/.exec(svg)?.[1] ?? '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .trim();

/** A ticker as typed: capitals, letters and digits (and a dot or dash inside), at most 6. */
export const cleanTicker = (t: string) =>
  t
    .toUpperCase()
    .replace(/[^A-Z0-9.-]/g, '')
    .slice(0, 6);

/** The shared shelf: ticker → { name, file }. */
export const SHARED: Map<string, { name: string; svg: string }> = new Map(
  Object.entries(FILES)
    .map(([path, svg]) => {
      const ticker = cleanTicker(path.replace(/^.*\//, '').replace(/\.svg$/i, ''));
      return [ticker, { name: titleOf(svg) || ticker, svg }] as const;
    })
    .sort(([a], [b]) => a.localeCompare(b)),
);

/* ---------- your own shelf ---------- */

const KEY = 'strike-figures:coin-logos';
type Mine = Record<string, SvgIcon>;

function readMine(): Mine {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Mine) : {};
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function writeMine(m: Mine): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
    return true;
  } catch {
    return false;
  }
}

/** Keep a logo for its ticker in this browser (an upload, or a fix to a shared one). */
export function rememberLogo(icon: SvgIcon): boolean {
  const t = icon.ticker && cleanTicker(icon.ticker);
  /* XYZ is the templates' placeholder: a logo kept for it would land on every template's coin */
  if (!t || t === 'XYZ') return false;
  const m = readMine();
  m[t] = icon;
  return writeMine(m);
}

/** Forget your own logo for a ticker (the shared one, if any, shows again). */
export function forgetLogo(ticker: string) {
  const m = readMine();
  delete m[cleanTicker(ticker)];
  writeMine(m);
}

export const isMine = (ticker: string) => !!readMine()[cleanTicker(ticker)];

/* ---------- finding logos ---------- */

const shared = new Map<string, SvgIcon | null>();

/** The shared shelf's logo for a ticker, read once. */
function sharedIcon(t: string): SvgIcon | null {
  if (shared.has(t)) return shared.get(t)!;
  const f = SHARED.get(t);
  let icon: SvgIcon | null = null;
  if (f) {
    try {
      const logo: LogoShapes = importLogo(f.svg);
      icon = { kind: 'svg', source: f.name, ticker: t, ...logo };
    } catch {
      icon = null;
    }
  }
  shared.set(t, icon);
  return icon;
}

/** The logo for a ticker: yours first, then the shared shelf's. */
export function logoFor(ticker: string): SvgIcon | null {
  const t = cleanTicker(ticker);
  if (!t) return null;
  return readMine()[t] ?? sharedIcon(t);
}

/** What a typed ticker puts on the coin: its logo when the shelf has one, else the letters. */
export function iconForTicker(typed: string): FigureIcon {
  const t = cleanTicker(typed);
  return logoFor(t) ?? { kind: 'text', text: t };
}

/** Logos matching what was typed (ticker or name), best first: the exact ticker, then tickers starting with it, then names containing it. */
export function findLogos(query: string, n = 6): ShelfLogo[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const mine = readMine();
  const all = new Map<string, ShelfLogo>();
  for (const [ticker, f] of SHARED) all.set(ticker, { ticker, name: f.name, mine: false });
  for (const [ticker, icon] of Object.entries(mine)) all.set(ticker, { ticker, name: all.get(ticker)?.name ?? icon.source.replace(/\.svg$/i, ''), mine: true });
  const score = (l: ShelfLogo) => {
    const t = l.ticker.toLowerCase();
    const name = l.name.toLowerCase();
    if (t === q) return 0;
    if (name === q) return 1;
    if (t.startsWith(q)) return 2;
    if (name.startsWith(q)) return 3;
    if (name.split(/[\s().-]+/).some(w => w.startsWith(q))) return 4;
    if (q.length >= 3 && name.includes(q)) return 5;
    return -1;
  };
  return [...all.values()]
    .map(l => ({ l, s: score(l) }))
    .filter(x => x.s >= 0)
    .sort((a, b) => a.s - b.s || a.l.name.length - b.l.name.length || a.l.ticker.localeCompare(b.l.ticker))
    .slice(0, n)
    .map(x => x.l);
}
