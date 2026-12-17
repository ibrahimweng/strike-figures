import { describe, expect, it } from 'vitest';
import { bitsOf, clipLength, fitOf, liStats, shortLink, warningsOf, xCount, xDate, xStats } from '../src/plan/live';
import type { PlanItem } from '../src/plan/api';
import { captionOn, captionSet, isFinished, textToPost } from '../src/plan/words';

describe('the live preview of a finished post', () => {
  it('makes up the same numbers for the same post, each reply of a thread seen less', () => {
    const a = xStats('post-1', 3);
    expect(xStats('post-1', 3)).toEqual(a);
    expect(xStats('post-2', 3)).not.toEqual(a);
    expect(a).toHaveLength(3);
    expect(a[1]!.views).toBeLessThan(a[0]!.views);
    expect(a[2]!.views).toBeLessThan(a[1]!.views);
    for (const s of a) {
      expect(s.likes).toBeLessThan(s.views);
      expect(s.reposts).toBeLessThanOrEqual(s.likes);
      expect(s.replies).toBeLessThanOrEqual(s.likes);
    }
    const li = liStats('post-1');
    expect(li).toEqual(liStats('post-1'));
    expect(li.reactions).toBeGreaterThanOrEqual(40);
    expect(li.comments).toBeLessThan(li.reactions);
  });

  it('writes counts as X does', () => {
    expect(xCount(0)).toBe('');
    expect(xCount(916)).toBe('916');
    expect(xCount(1000)).toBe('1K');
    expect(xCount(1249)).toBe('1.2K');
    expect(xCount(12_480)).toBe('12K');
    expect(xCount(1_460_000)).toBe('1.4M');
  });

  it('colours links, @names, #tags and $tickers on X; links and #tags on LinkedIn', () => {
    const text = 'Live now: https://www.strikelabs.app/markets/dell-options. Ask @strikelabs #options $DELL, or email a@b.co';
    const x = bitsOf(text, 'x');
    expect(x.filter(b => b.link).map(b => b.text)).toEqual(['strikelabs.app/markets…', '@strikelabs', '#options', '$DELL']);
    /* the words around them are kept, the full stop after the link included */
    expect(x.map(b => b.text).join('')).toBe('Live now: strikelabs.app/markets…. Ask @strikelabs #options $DELL, or email a@b.co');
    const li = bitsOf(text, 'linkedin');
    expect(li.filter(b => b.link).map(b => b.text)).toEqual(['https://www.strikelabs.app/markets/dell-options', '#options']);
    expect(li.map(b => b.text).join('')).toBe(text);
    /* a price isn't a ticker, a #1 isn't a tag */
    expect(bitsOf('Up $5 today, #1 again', 'x').some(b => b.link)).toBe(false);
  });

  it('shortens links as X shows them', () => {
    expect(shortLink('https://strike.app/a')).toBe('strike.app/a');
    expect(shortLink('https://www.strikelabs.app/markets/dell-options')).toBe('strikelabs.app/markets…');
  });

  it('fits pictures as each feed does, and says when one is cut', () => {
    expect(fitOf(1200, 1500, 'x')).toEqual({ ratio: 0.8, cut: false });
    expect(fitOf(1080, 1920, 'x').cut).toBe(true);
    expect(fitOf(1080, 1920, 'x').ratio).toBeCloseTo(0.75);
    expect(fitOf(1500, 500, 'x')).toEqual({ ratio: 2, cut: true });
    expect(fitOf(1600, 900, 'linkedin')).toEqual({ ratio: 1600 / 900, cut: false });
    expect(fitOf(1080, 1920, 'linkedin').ratio).toBeCloseTo(0.8);
  });

  it('warns before it goes out: too long for X, a picture the feed cuts', () => {
    expect(warningsOf('x', ['a'.repeat(280)], [{ w: 1600, h: 900 }])).toEqual([]);
    expect(warningsOf('x', ['a'.repeat(300)], [])[0]).toMatch(/300 characters: X takes 280/);
    expect(warningsOf('x', ['ok', 'b'.repeat(290)], [])[0]).toMatch(/^Post 2 of the thread/);
    expect(warningsOf('x', [''], [{ w: 1080, h: 1920 }])[0]).toMatch(/X crops this picture/);
    expect(warningsOf('linkedin', ['c'.repeat(3001)], [])[0]).toMatch(/3,000/);
  });

  it('dates and times as X does', () => {
    expect(xDate('2026-12-17')).toBe('Dec 17');
    expect(xDate(null)).toBe('now');
    expect(clipLength(6)).toBe('0:06');
    expect(clipLength(64.4)).toBe('1:04');
  });

  it('shows the words that go out on each network', () => {
    const base = { textX: 'On X', textLi: 'On LinkedIn', meta: { kind: 'single', caption: { x: 'text', linkedin: 'none' } } } as unknown as PlanItem;
    expect(textToPost(base, 'x')).toBe('On X');
    expect(textToPost(base, 'linkedin')).toBe('');
    expect(captionSet(base, 'linkedin')).toBe(true);
    const thread = { ...base, meta: { kind: 'thread', posts: 3, caption: {} } } as unknown as PlanItem;
    expect(captionOn(thread, 'x')).toBe('thread');
    const words = { ...base, meta: { kind: 'text' } } as unknown as PlanItem;
    expect(captionOn(words, 'linkedin')).toBe('text');
  });

  it('knows a finished post: a day, its design (or words only), and its text settled everywhere', () => {
    const done = {
      day: '2026-12-17',
      hasDesign: true,
      networks: ['x', 'linkedin'],
      textX: 'On X',
      textLi: '',
      meta: { kind: 'listing', textOk: true, caption: { x: 'text', linkedin: 'none' } },
    } as unknown as PlanItem;
    expect(isFinished(done)).toBe(true);
    expect(isFinished({ ...done, day: null })).toBe(false);
    expect(isFinished({ ...done, hasDesign: false })).toBe(false);
    expect(isFinished({ ...done, meta: { ...done.meta, textOk: false } })).toBe(false);
    /* a caption chosen but left empty isn't settled */
    expect(isFinished({ ...done, textX: '  ' })).toBe(false);
    /* LinkedIn's way not chosen yet */
    expect(isFinished({ ...done, meta: { ...done.meta, caption: { x: 'text' } } })).toBe(false);
    /* words only needs no design, only its words */
    const words = { ...done, hasDesign: false, textLi: 'On LinkedIn', meta: { kind: 'text', textOk: true } } as unknown as PlanItem;
    expect(isFinished(words)).toBe(true);
    expect(isFinished({ ...words, textLi: '' })).toBe(false);
  });
});
