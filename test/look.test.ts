import { describe, expect, it } from 'vitest';
import { cleanChanges } from '../server/plan';
import { cleanLook, figureFor, lookFor, lookName, lookNote, postOfLook, subFor } from '../src/plan/look';
import { readMeeting, blocksFromText } from '../src/plan/meeting';

describe('the look an idea from a meeting is suggested with', () => {
  it('puts a listing on the coin, with the ticker the notes name', () => {
    const look = lookFor({ title: 'Listing pipeline', said: 'Listing pipeline. Chioma Obi reported that DELL, AMZN and NVDA options are ready to list on December 21.', shelf: 'listings' });
    expect(look.template).toBe('new-token');
    expect(look.ticker).toBe('DELL');
    expect(lookName(look)).toBe('Coin with DELL');
    /* the line under is what was said, without the title or who said it */
    expect(look.sub).toBe('DELL, AMZN and NVDA options are ready to list on December 21.');
  });

  it('uses the Strike mark when a listing names no ticker', () => {
    expect(lookFor({ title: 'New markets coming', said: 'New markets are coming soon.', shelf: 'listings' }).template).toBe('token-strike');
  });

  it('sets a number in the title large, and says a chart shows sample numbers', () => {
    const big = lookFor({ title: 'Volume grew 42% in November', said: 'Volume grew 42% in November.', shelf: 'data' });
    expect(big.template).toBe('campaign-number');
    expect(postOfLook(big, 'Volume grew 42% in November').headline).toBe('Volume grew *42%* in November');
    const chart = lookFor({ title: 'November numbers', said: 'Trading volume grew 42%.', shelf: 'data' });
    expect(chart.template).toBe('poster-wheel');
    expect(lookNote(chart)).toMatch(/sample numbers/);
  });

  it('picks a library figure by what the point is about, rising blocks when nothing matches', () => {
    expect(figureFor('An AMA on X Spaces on Friday')).toBe('bubbles');
    expect(figureFor('The partnership with Kraken')).toBe('network');
    expect(figureFor('The mobile app ships next week')).toBe('phone');
    expect(figureFor('Open around the clock, weekends too')).toBe('always-open');
    expect(figureFor('Hiring a designer')).toBe('rising-blocks');
    const look = lookFor({ title: 'Community AMA', said: 'An AMA on X Spaces on Friday to answer questions.', shelf: 'images' });
    expect(look).toMatchObject({ template: 'poster-dots', figure: 'bubbles' });
    expect(lookName(look)).toBe('Drawing: Share bubbles');
  });

  it('keeps the line under short, and leaves it out when it only repeats the title', () => {
    expect(subFor('Launch thread', 'Launch thread.')).toBe('');
    const long = subFor('Recap', `Recap. ${'The weekly recap covers every market that moved, '.repeat(4)}and more.`);
    expect(long.length).toBeLessThanOrEqual(110);
    expect(long.endsWith('…')).toBe(true);
  });

  it('makes the post: the title as the headline, the figure and the coin’s ticker, words to go out with it', () => {
    const post = postOfLook({ template: 'poster-dots', figure: 'bubbles', sub: 'On X Spaces.' }, 'Community AMA');
    expect(post.headline).toBe('Community AMA');
    expect(post.sub).toBe('On X Spaces.');
    expect(post.figure).toEqual({ kind: 'library', id: 'bubbles' });
    expect(post.text).toBe('Community AMA On X Spaces.');
    const coin = postOfLook({ template: 'new-token', ticker: 'ZZZQ' }, 'ZZZQ options are live');
    expect(coin.figureIcon).toEqual({ kind: 'text', text: 'ZZZQ' });
  });

  it('reads a look back only when its design and figure exist', () => {
    expect(cleanLook({ template: 'poster-dots', figure: 'bubbles', ticker: 'DELL', sub: 'x' })).toEqual({ template: 'poster-dots', figure: 'bubbles', ticker: 'DELL', sub: 'x' });
    expect(cleanLook({ template: 'gone' })).toBeNull();
    expect(cleanLook({ template: 'poster-dots', figure: 'not-a-figure', ticker: 'lower' })).toEqual({ template: 'poster-dots' });
    expect(cleanLook(null)).toBeNull();
  });

  it('is kept on the calendar entry by the server, names only', () => {
    const { changes, error } = cleanChanges({ meta: { look: { template: 'new-token', ticker: 'DELL', sub: 'Line\nunder', extra: 1 } } });
    expect(error).toBeUndefined();
    expect(changes.meta?.look).toEqual({ template: 'new-token', ticker: 'DELL', sub: 'Line under' });
    expect(cleanChanges({ meta: { look: { template: '<script>' } } }).changes.meta?.look).toBeUndefined();
  });

  it('gives every idea in real notes a look the gallery has', () => {
    const text = 'Strike weekly\nDecember 14, 2026\nDetails\n- Options launch: Ibrahim confirmed options go live on Thursday.\n- Listing: DELL options list on December 21.\n- AMA: an AMA on X Spaces on Friday.\n- Numbers: volume grew 42% in November.\n';
    const m = readMeeting(blocksFromText(text), { today: '2026-12-16' });
    expect(m.ideas.length).toBeGreaterThan(2);
    for (const i of m.ideas) expect(cleanLook(lookFor(i))).not.toBeNull();
  });
});
