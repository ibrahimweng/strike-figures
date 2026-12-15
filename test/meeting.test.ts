import { describe, expect, it } from 'vitest';
import { blocksFromText, findDate, findTime, readMeeting, sectionOf, spreadDays, titleFor, type Block } from '../src/plan/meeting';

/* Notes by Gemini, the way they come out when copied from the Google Doc as plain text */
const GEMINI = `📝 Notes
Dec 10, 2025
Weekly marketing sync
Invited Ibrahim Weng Chioma Obi Ade Bello
Attachments Weekly marketing sync
Meeting records Transcript Recording

Summary
Ibrahim Weng, Chioma Obi and Ade Bello planned the options launch and the next listings. The team agreed to announce options on every market on December 18.

Details
Options launch timing: Ibrahim Weng confirmed that options on every market will go live on December 18, and the team agreed to announce it on X and LinkedIn that morning at 9am (00:02:15).
Listing pipeline: Chioma Obi reported that DELL, AMZN and NVDA options are ready to list next week (00:08:40).
November numbers: Ade Bello shared that trading volume grew 42% in November to $18M, a new record (00:14:02).
Hiring a designer: The team discussed the budget for hiring a second designer (00:20:11).
Community AMA: Chioma Obi proposed an AMA on X Spaces on Thursday to answer questions about the launch (00:25:30).
Database migration: Ade Bello noted the database migration is done, with no impact on traders (00:31:00).

Suggested next steps
[Ibrahim Weng] Launch thread: Draft the X thread for the options launch.
Chioma Obi will prepare the listing graphics for DELL, AMZN and NVDA.

You should review Gemini's notes to make sure they're accurate. Get tips and learn how Gemini takes notes
Please provide feedback about using Gemini to take notes in a short survey.`;

const TODAY = '2025-12-11';

describe('reading Gemini notes', () => {
  const m = readMeeting(blocksFromText(GEMINI), { today: TODAY, name: 'Weekly marketing sync.docx' });
  const by = (t: string) => m.ideas.find(i => i.title.startsWith(t))!;

  it('finds the title and the meeting day', () => {
    expect(m.title).toBe('Weekly marketing sync');
    expect(m.date).toBe('2025-12-10');
    expect(m.dateGuessed).toBe(false);
    expect(m.kind).toBe('notes');
  });

  it('makes one idea per point and next step, and leaves the summary out when there are points', () => {
    expect(m.ideas.map(i => i.title)).toEqual([
      'Options launch timing',
      'Listing pipeline',
      'November numbers',
      'Hiring a designer',
      'Community AMA',
      'Database migration',
      'Launch thread',
      'Prepare the listing graphics for DELL, AMZN and NVDA',
    ]);
    expect(m.ideas.slice(0, 6).every(i => i.from === 'point')).toBe(true);
  });

  it('reads the day, time and networks the meeting named', () => {
    const launch = by('Options launch');
    expect(launch.day).toBe('2025-12-18');
    expect(launch.time).toBe('09:00');
    expect(launch.networks).toEqual(['x', 'linkedin']);
    expect(launch.said).not.toContain('00:02:15');
    expect(by('Listing pipeline').day).toBe('2025-12-15');
    const ama = by('Community AMA');
    expect(ama.day).toBe('2025-12-11');
    expect(ama.networks).toEqual(['x']);
  });

  it('suggests a design shelf from what a point is about', () => {
    expect(by('Listing pipeline').shelf).toBe('listings');
    expect(by('November numbers').shelf).toBe('data');
    expect(by('Community AMA').shelf).toBe('images');
  });

  it('ticks news and leaves internal points and to-dos unticked', () => {
    expect(by('Options launch').pick).toBe(true);
    expect(by('Listing pipeline').pick).toBe(true);
    expect(by('November numbers').pick).toBe(true);
    expect(by('Community AMA').pick).toBe(true);
    expect(by('Hiring a designer').pick).toBe(false);
    expect(by('Hiring a designer').why).toContain('sounds internal');
    expect(by('Database migration').pick).toBe(false);
    const step = by('Launch thread');
    expect(step.pick).toBe(false);
    expect(step.from).toBe('step');
    expect(step.owner).toBe('Ibrahim Weng');
    expect(by('Prepare the listing').owner).toBe('Chioma Obi');
  });

  it('drops a day that has already passed, and says so', () => {
    const later = readMeeting(blocksFromText(GEMINI), { today: '2026-01-05' });
    const launch = later.ideas.find(i => i.title.startsWith('Options launch'))!;
    expect(launch.day).toBeNull();
    expect(launch.past).toBe(true);
    expect(launch.dateText).toBe('December 18');
  });
});

describe('other layouts', () => {
  it("reads Gemini's older title line with its date", () => {
    const m = readMeeting(blocksFromText('Launch review - 2025/12/10 10:00 GMT-05:00 - Notes by Gemini\nSummary\nWe looked at the launch.\nDetails\n- Launch: Options go live on Friday.'), { today: TODAY });
    expect(m.title).toBe('Launch review');
    expect(m.date).toBe('2025-12-10');
    expect(m.ideas[0]!.day).toBe('2025-12-12');
  });

  it('reads Markdown notes with headings, bullets and bold titles', () => {
    const md = '# Product sync\n\n## Key points\n- **New listing**: TSLA options list on 2025-12-19\n  - priced hourly, settled in USDC\n- **Office move**: we move desks in January\n\n## Action items\n- [ ] Ade will write the blog post';
    const m = readMeeting(blocksFromText(md), { today: TODAY });
    expect(m.title).toBe('Product sync');
    expect(m.ideas.map(i => i.title)).toEqual(['New listing', 'Office move', 'Write the blog post']);
    expect(m.ideas[0]!.day).toBe('2025-12-19');
    expect(m.ideas[0]!.said).toContain('settled in USDC');
    expect(m.ideas[0]!.shelf).toBe('listings');
    expect(m.ideas[1]!.pick).toBe(false);
    expect(m.ideas[2]!.owner).toBe('Ade');
  });

  it('uses the summary when the notes have nothing else', () => {
    const m = readMeeting(blocksFromText('Summary\nThe team agreed to launch the referral campaign on Monday. Chioma will share the year in numbers on LinkedIn. Lunch was good.'), { today: TODAY });
    expect(m.ideas.map(i => i.title)).toEqual(['Launch the referral campaign on Monday', 'Chioma will share the year in numbers on LinkedIn']);
    expect(m.ideas[1]!.networks).toEqual(['linkedin']);
  });

  it('reads topics under the summary as their own ideas', () => {
    const blocks: Block[] = [
      { kind: 'heading', text: 'Summary' },
      { kind: 'heading', text: 'Options launch' },
      { kind: 'para', text: 'Options on every market go live on 18 December.' },
      { kind: 'heading', text: 'Year in numbers' },
      { kind: 'para', text: 'Volume grew 300% this year.' },
    ];
    const m = readMeeting(blocks, { today: TODAY });
    expect(m.ideas.map(i => [i.title, i.from])).toEqual([
      ['Options launch', 'summary'],
      ['Year in numbers', 'summary'],
    ]);
  });

  it('says a transcript is a transcript', () => {
    const t = 'WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nIbrahim Weng: Hi all\n\n00:00:05.000 --> 00:00:09.000\nChioma Obi: Let us start with the launch';
    expect(readMeeting(blocksFromText(t), { today: TODAY }).kind).toBe('transcript');
  });

  it('takes loose notes with no headings line by line, the first line as the title', () => {
    const m = readMeeting(blocksFromText('Growth call\nLaunch the referral campaign next week\nYear in numbers post on LinkedIn'), { today: TODAY });
    expect(m.title).toBe('Growth call');
    expect(m.ideas.map(i => i.title)).toEqual(['Launch the referral campaign next week', 'Year in numbers post on LinkedIn']);
  });

  it('falls back to the file for a title and to the given day', () => {
    const m = readMeeting(blocksFromText('Details\n- Launch on Friday'), { today: TODAY, name: 'growth-call.txt', fileDay: '2025-12-08' });
    expect(m.title).toBe('growth call');
    expect(m.date).toBe('2025-12-08');
    expect(m.dateGuessed).toBe(true);
    expect(m.ideas[0]!.day).toBe('2025-12-12');
  });
});

describe('the parts', () => {
  it("knows Gemini's headings and common ones", () => {
    expect(sectionOf('Suggested next steps')).toBe('steps');
    expect(sectionOf('Action items:')).toBe('steps');
    expect(sectionOf('📋 Details')).toBe('details');
    expect(sectionOf('Decisions')).toBe('decisions');
    expect(sectionOf('Transcript')).toBe('transcript');
    expect(sectionOf('Launch timing')).toBeNull();
  });

  it('finds days written many ways, from the meeting day', () => {
    const ref = '2025-12-10'; // a Wednesday
    const day = (s: string) => findDate(s, ref)?.day ?? null;
    expect(day('go live on Tuesday, 16 December')).toBe('2025-12-16');
    expect(day('ship it on the 20th')).toBe('2025-12-20');
    expect(day('ship it on the 5th')).toBe('2026-01-05');
    expect(day('by the end of the week')).toBe('2025-12-12');
    expect(day('end of the month')).toBe('2025-12-31');
    expect(day('in two weeks')).toBe('2025-12-24');
    expect(day('tomorrow morning')).toBe('2025-12-11');
    expect(day('2026-01-07 is the date')).toBe('2026-01-07');
    expect(day('Jan 7th, 2026')).toBe('2026-01-07');
    expect(day('we may launch soon')).toBeNull();
    expect(day('volume grew 42% to $18M')).toBeNull();
  });

  it('finds a time of day', () => {
    expect(findTime('that morning at 9am')).toBe('09:00');
    expect(findTime('at 15:30 UTC')).toBe('15:30');
    expect(findTime('around 2.30 pm')).toBe('14:30');
    expect(findTime('no time here')).toBeNull();
  });

  it('makes short titles', () => {
    expect(titleFor('Ibrahim Weng confirmed that options will go live on Friday. More later.')).toBe('Options will go live on Friday');
    expect(titleFor('anything', 'Launch timing:')).toBe('Launch timing');
    expect(titleFor('a'.repeat(20) + ' ' + 'b'.repeat(100)).length).toBeLessThanOrEqual(90);
  });

  it('spreads posts over weekdays, the emptiest first, in order', () => {
    const busy = (d: string) => (d === '2025-12-15' ? 2 : 0);
    expect(spreadDays(3, '2025-12-12', 1, busy)).toEqual(['2025-12-12', '2025-12-16', '2025-12-17']);
    expect(spreadDays(0, '2025-12-12', 1, busy)).toEqual([]);
    const lots = spreadDays(12, '2025-12-15', 1, () => 0);
    expect(new Set(lots).size).toBe(5);
    expect(lots.every(d => !['2025-12-20', '2025-12-21'].includes(d))).toBe(true);
  });
});

describe('telling notes apart', () => {
  it('knows meeting notes from a list of ideas', async () => {
    const { looksLikeMeeting } = await import('../src/plan/meeting');
    expect(looksLikeMeeting(blocksFromText(GEMINI))).toBe(true);
    expect(looksLikeMeeting(blocksFromText('17 Dec: Options on every market\nWeekly recap\nYear in numbers'))).toBe(false);
  });

  it("stops at the transcript tab", () => {
    const m = readMeeting(blocksFromText(`${GEMINI}\n📖 Transcript\n00:00:00\nIbrahim Weng: Hi all, let us start with the launch.\nChioma Obi: Sure.`), { today: TODAY });
    expect(m.ideas).toHaveLength(8);
  });
});
