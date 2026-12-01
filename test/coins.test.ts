import { beforeEach, describe, expect, it } from 'vitest';
import { cleanTicker, findLogos, forgetLogo, iconForTicker, isMine, logoFor, rememberLogo, SHARED, type SvgIcon } from '../src/coins/shelf';
import { cmdsBounds, parsePath } from '../src/engine/decal';
import { importLogo, LogoError } from '../src/engine/logo';

/* a localStorage for the tests (the shelf keeps your own logos there) */
const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
});
beforeEach(() => store.clear());

describe('the logo shelf', () => {
  it('holds a clean logo for every file, named by its ticker, that fills the coin’s face', () => {
    expect(SHARED.size).toBeGreaterThan(80);
    for (const [ticker, f] of SHARED) {
      expect(ticker, ticker).toBe(cleanTicker(ticker));
      expect(f.name.length, ticker).toBeGreaterThan(0);
      const logo = importLogo(f.svg);
      expect(logo.paths.length, ticker).toBeGreaterThan(0);
      const b = cmdsBounds(logo.paths.flatMap((d, i) => (logo.cut[i] ? [] : parsePath(d))));
      /* scaled to the logo itself: its longer side spans the box */
      expect(Math.max(b.maxX - b.minX, b.maxY - b.minY), ticker).toBeGreaterThan(0.95);
    }
    /* XYZ is the templates' placeholder, never a real logo */
    expect(SHARED.has('XYZ')).toBe(false);
  });

  it('puts the logo on the coin for a ticker it has, else the letters', () => {
    expect(iconForTicker('nvda')).toMatchObject({ kind: 'svg', ticker: 'NVDA', source: 'NVIDIA' });
    expect(iconForTicker('eth')).toMatchObject({ kind: 'svg', ticker: 'ETH' });
    expect(iconForTicker('qqz')).toEqual({ kind: 'text', text: 'QQZ' });
    expect(iconForTicker('')).toEqual({ kind: 'text', text: '' });
  });

  it('finds logos by ticker or name, the exact ticker first', () => {
    expect(findLogos('ETH')[0]!.ticker).toBe('ETH');
    expect(findLogos('ETH').map(l => l.ticker)).toContain('ETC');
    expect(findLogos('nvidia')[0]!.ticker).toBe('NVDA');
    expect(findLogos('bitc').map(l => l.ticker)).toEqual(['BTC', 'BCH']);
    expect(findLogos('')).toEqual([]);
    expect(findLogos('zzzzzz')).toEqual([]);
  });

  it('keeps your own logo for its ticker, over the shared one, until you forget it', () => {
    const mine: SvgIcon = { kind: 'svg', source: 'my-nvda.svg', ticker: 'NVDA', paths: ['M-0.5 -0.5H0.5V0.5H-0.5Z'] };
    expect(rememberLogo(mine)).toBe(true);
    expect(isMine('nvda')).toBe(true);
    expect(logoFor('NVDA')?.source).toBe('my-nvda.svg');
    expect(findLogos('NVDA')[0]).toMatchObject({ ticker: 'NVDA', mine: true, name: 'NVIDIA' });
    forgetLogo('NVDA');
    expect(logoFor('NVDA')?.source).toBe('NVIDIA');
    /* one the shared shelf hasn't got */
    rememberLogo({ ...mine, ticker: 'ACME', source: 'acme.svg' });
    expect(findLogos('acm')[0]).toMatchObject({ ticker: 'ACME', mine: true });
    expect(iconForTicker('ACME')).toMatchObject({ kind: 'svg', source: 'acme.svg' });
  });

  it('never keeps a logo without a ticker', () => {
    expect(rememberLogo({ kind: 'svg', source: 'x.svg', paths: ['M0 0H1V1Z'] })).toBe(false);
    /* nor for the templates' placeholder */
    expect(rememberLogo({ kind: 'svg', source: 'x.svg', ticker: 'xyz', paths: ['M0 0H1V1Z'] })).toBe(false);
    expect(iconForTicker('XYZ')).toEqual({ kind: 'text', text: 'XYZ' });
  });

  it('reads every shelf file without a LogoError', () => {
    for (const [ticker, f] of SHARED) expect(() => importLogo(f.svg), ticker).not.toThrow(LogoError);
  });
});
