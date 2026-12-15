import { describe, expect, it } from 'vitest';
import { blocksFromLines } from '../src/plan/meetingRead';

/* lines as pdf.js gives them for Gemini's notes saved as PDF (A4, 11pt body) */
const L = (text: string, y: number, o: { size?: number; x?: number; end?: number; page?: number } = {}) => ({
  text,
  y,
  size: o.size ?? 11,
  x: o.x ?? 40,
  end: o.end ?? (o.x ?? 40) + text.length * 5.2,
  page: o.page ?? 1,
});

describe('reading a PDF by its lines', () => {
  const lines = [
    L('📝 Notes', 800),
    L('Dec 14, 2026', 786),
    L('Strike weekly: launches and content', 760, { size: 24 }),
    L('Summary', 720, { size: 15 }),
    L('Ibrahim Weng, Chioma Obi and Ade Bello planned the options launch, the next listings and the', 700, { end: 555 }),
    L('year-end numbers.', 686),
    L('Details', 660, { size: 15 }),
    L('•', 640, { x: 58 }),
    L('Options launch timing: Ibrahim Weng confirmed that options on every market go live on', 640, { x: 76, end: 555 }),
    L('Thursday (00:02:15).', 626, { x: 76 }),
    L('•', 612, { x: 58 }),
    L('November numbers: volume grew 42% in November (00:14:02).', 612, { x: 76 }),
    L('2', 30),
  ];
  // pdf.js puts the bullet and its words on one line when they share a baseline; the reader joins them before this step
  const joined = lines.reduce<typeof lines>((acc, l) => {
    const last = acc[acc.length - 1];
    if (last && last.text === '•' && last.y === l.y) acc[acc.length - 1] = { ...l, text: `• ${l.text}`, x: last.x };
    else acc.push(l);
    return acc;
  }, []);
  const blocks = blocksFromLines(joined);

  it('keeps short lines apart instead of running them into the next', () => {
    expect(blocks[0]).toEqual({ kind: 'para', text: '📝 Notes' });
    expect(blocks[1]).toEqual({ kind: 'para', text: 'Dec 14, 2026' });
  });

  it('finds headings by size and joins wrapped lines', () => {
    expect(blocks[2]).toEqual({ kind: 'heading', text: 'Strike weekly: launches and content' });
    expect(blocks[3]).toEqual({ kind: 'heading', text: 'Summary' });
    expect(blocks[4]!.text).toBe('Ibrahim Weng, Chioma Obi and Ade Bello planned the options launch, the next listings and the year-end numbers.');
  });

  it('reads bullets, joins their wrapped lines, and drops page numbers', () => {
    const items = blocks.filter(b => b.kind === 'item');
    expect(items.map(b => b.text)).toEqual([
      'Options launch timing: Ibrahim Weng confirmed that options on every market go live on Thursday (00:02:15).',
      'November numbers: volume grew 42% in November (00:14:02).',
    ]);
    expect(blocks.some(b => b.text === '2')).toBe(false);
  });
});
