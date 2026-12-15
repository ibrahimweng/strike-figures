import { describe, expect, it } from 'vitest';
import { addDays, addMonths, monthGrid, parseDay, parseTime, todayIn, weekOf, whenLabel } from '../src/plan/dates';
import { parsePasted } from '../src/plan/paste';

const today = '2026-12-15'; // a Tuesday

describe('calendar days', () => {
  it('reads today in the team time zone', () => {
    const at = new Date('2026-12-15T23:30:00Z');
    expect(todayIn('Europe/London', at)).toBe('2026-12-15');
    expect(todayIn('Africa/Lagos', at)).toBe('2026-12-16');
    expect(todayIn('America/Los_Angeles', at)).toBe('2026-12-15');
  });

  it('adds days and months across year ends and short months', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2026-12-15', -12)).toBe('2025-12-15');
  });

  it('lays out whole weeks for a month', () => {
    const g = monthGrid(today, 1);
    expect(g[0]).toBe('2026-11-30');
    expect(g.at(-1)).toBe('2027-01-03');
    expect(g.length % 7).toBe(0);
    expect(monthGrid(today, 0)[0]).toBe('2026-11-29');
    expect(weekOf(today, 1)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
  });

  it('names days the way people say them', () => {
    expect(whenLabel(today, today)).toBe('Today');
    expect(whenLabel('2026-12-16', today)).toBe('Tomorrow');
    expect(whenLabel('2026-12-18', today)).toBe('Fri 18 Dec');
    expect(whenLabel('2027-01-04', today)).toBe('Mon 4 Jan 2027');
  });

  it('reads typed and pasted days', () => {
    expect(parseDay('2026-12-17', today)).toBe('2026-12-17');
    expect(parseDay('17/12/2026', today)).toBe('2026-12-17');
    expect(parseDay('17/12', today)).toBe('2026-12-17');
    expect(parseDay('12/17', today)).toBe('2026-12-17');
    expect(parseDay('17 Dec', today)).toBe('2026-12-17');
    expect(parseDay('Dec 17th', today)).toBe('2026-12-17');
    expect(parseDay('Thursday, 17 December 2026', today)).toBe('2026-12-17');
    expect(parseDay('5 Jan', today)).toBe('2027-01-05');
    expect(parseDay('tomorrow', today)).toBe('2026-12-16');
    expect(parseDay('Friday', today)).toBe('2026-12-18');
    expect(parseDay('Tuesday', today)).toBe('2026-12-22');
    expect(parseDay('31/02', today)).toBeNull();
    expect(parseDay('Launch post', today)).toBeNull();
    expect(parseDay('BTC', today)).toBeNull();
  });

  it('reads typed times', () => {
    expect(parseTime('9')).toBe('09:00');
    expect(parseTime('9am')).toBe('09:00');
    expect(parseTime('9:30')).toBe('09:30');
    expect(parseTime('2pm')).toBe('14:00');
    expect(parseTime('2.30 pm')).toBe('14:30');
    expect(parseTime('12am')).toBe('00:00');
    expect(parseTime('noon')).toBe('12:00');
    expect(parseTime('25:00')).toBeNull();
    expect(parseTime('2026')).toBeNull();
    expect(parseTime('soon')).toBeNull();
  });
});

describe('pasting many ideas', () => {
  it('takes a plain list, one idea per line', () => {
    const got = parsePasted('- BTC weekly volume\n• ETH options launch\n\n3. Year in review', today);
    expect(got.map(i => i.title)).toEqual(['BTC weekly volume', 'ETH options launch', 'Year in review']);
    expect(got.every(i => i.day === null)).toBe(true);
  });

  it('reads a day at the start of a line', () => {
    const got = parsePasted('17 Dec: Options on every market\nFri 9am - Weekly recap\nNo date here', today);
    expect(got[0]).toMatchObject({ title: 'Options on every market', day: '2026-12-17', time: null });
    expect(got[1]).toMatchObject({ title: 'Weekly recap', day: '2026-12-18', time: '09:00' });
    expect(got[2]).toMatchObject({ title: 'No date here', day: null });
  });

  it('reads spreadsheet rows with a header', () => {
    const sheet = 'Date\tTime\tNetwork\tTitle\tCopy\n17/12/2026\t09:30\tLinkedIn\tLaunch\tStrike now lists options.\n18/12/2026\t\tBoth\tRecap\tThe week in numbers.';
    const got = parsePasted(sheet, today);
    expect(got).toHaveLength(2);
    expect(got[0]).toEqual({ title: 'Launch', day: '2026-12-17', time: '09:30', networks: ['linkedin'], text: 'Strike now lists options.' });
    expect(got[1]).toMatchObject({ title: 'Recap', day: '2026-12-18', time: null, networks: ['x', 'linkedin'] });
  });

  it('reads CSV with quotes', () => {
    const got = parsePasted('title,date,text\n"Launch, finally",17 Dec,"He said ""go"""', today);
    expect(got[0]).toMatchObject({ title: 'Launch, finally', day: '2026-12-17', text: 'He said "go"' });
  });

  it('reads rows without a header by what each cell looks like', () => {
    const got = parsePasted('17/12\tX\tLaunch\tStrike now lists options on every market.', today);
    expect(got[0]).toMatchObject({ day: '2026-12-17', networks: ['x'], title: 'Launch', text: 'Strike now lists options on every market.' });
  });

  it('gives a title from the text when only text is there', () => {
    const got = parsePasted('date\ttext\n17/12\tStrike now lists options on every market we cover today', today);
    expect(got[0]!.title).toBe('Strike now lists options on every market we…');
  });
});
