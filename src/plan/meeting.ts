/* Planning posts from a meeting's notes, by rules alone (no AI in the tool).
   Gemini in Meet writes its notes the same way every time: a title with the
   date, then Summary, Details and Suggested next steps. So the parts are
   found by their headings, and each point is read for a date, a network and
   the kind of design it suits. People tick which ones go on the calendar.
   Nothing here needs a browser: meetingRead.ts turns files into blocks. */
import type { Network } from '../../server/plan';
import { addDays, type Day, isDay, parseDay, parseTime, weekdayOf } from './dates';

/** A line of the document, the way it was laid out. */
export interface Block {
  kind: 'heading' | 'item' | 'para';
  text: string;
  /** a bold title at its start ("Launch timing"), when the file says so */
  lead?: string;
  /** list depth, 0 at the top */
  depth?: number;
}

/** The gallery shelves a post idea can suggest. */
export type PostShelf = 'data' | 'images' | 'words' | 'listings';
export const SHELF_NAME: Record<PostShelf, string> = { data: 'Data', images: 'Images', words: 'Words only', listings: 'Listings' };

export type IdeaFrom = 'decision' | 'point' | 'summary' | 'step';

export interface MeetingIdea {
  key: string;
  title: string;
  /** the meeting's own words for it, kept in the post's notes */
  said: string;
  from: IdeaFrom;
  /** who took it on, for a next step */
  owner: string | null;
  /** the day it names (from the meeting's date), or null */
  day: Day | null;
  time: string | null;
  /** the date as written, when one was found */
  dateText: string | null;
  /** it names a day that has already gone */
  past: boolean;
  networks: Network[];
  shelf: PostShelf | null;
  /** ticked to start with */
  pick: boolean;
  /** why it was or wasn't ticked, in a few words each */
  why: string[];
}

export interface Meeting {
  title: string;
  /** the day the meeting was held */
  date: Day;
  /** the date was not in the notes: it's the file's date or today */
  dateGuessed: boolean;
  /** notes; or a transcript (talk, with no headings to go by); or nothing to use */
  kind: 'notes' | 'transcript' | 'empty';
  ideas: MeetingIdea[];
}

type Section = 'top' | 'summary' | 'details' | 'decisions' | 'steps' | 'transcript' | 'skip' | 'other';

const SECTIONS: [RegExp, Section][] = [
  [/^(summary|overview|recap|tl;?dr|meeting summary)$/, 'summary'],
  [/^(details|key (points|topics|takeaways|highlights|updates)|discussion( points)?|topics( discussed)?|highlights|takeaways|updates|notes)$/, 'details'],
  [/^(decisions?( made)?|key decisions|agreed|agreements|what we decided)$/, 'decisions'],
  [/^(suggested next steps|next steps|action items|actions|to-?dos?|follow[- ]?ups?|tasks|owners)$/, 'steps'],
  [/^((.+ [-–—] )?transcript|meeting transcript|📖 transcript)$/, 'transcript'],
  [/^(attendees|invited|participants|attachments|meeting records|agenda|people)$/, 'skip'],
];

/** Which part of the notes a heading starts, or null when it isn't one of Gemini's (or a common) heading. */
export function sectionOf(text: string): Section | null {
  const t = text
    .toLowerCase()
    .replace(/^[^a-z0-9]+/, '')
    .replace(/[\s:.]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  for (const [re, s] of SECTIONS) if (re.test(t)) return s;
  return null;
}

/** Lines Gemini adds that are about the notes, not the meeting. */
const NOISE = [
  /^you should review gemini/i,
  /^please provide feedback/i,
  /^get tips and learn how gemini/i,
  /^this (editable )?transcript was computer generated/i,
  /^gemini (can|may) make mistakes/i,
  /^(meeting records|attachments|invited|transcript recording)\b/i,
  /^📝\s*notes$/i,
  /^notes by gemini$/i,
];
const isNoise = (s: string) => NOISE.some(re => re.test(s.trim()));

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Gemini's "(00:12:34)" marks where in the recording a point was made: not for posts. */
const noStamps = (s: string) => squash(s.replace(/\s*\(\s*\d{1,2}:\d{2}(?::\d{2})?\s*\)/g, '').replace(/^\d{1,2}:\d{2}(?::\d{2})?\s+/, ''));

/* ---------- plain text into blocks ---------- */

const BULLET = /^(\s*)(?:[-*•●○◦▪■□☐☑✓✔➢➤]|\[[ xX]?\]|\d{1,2}[.)])\s+(?:\[[ xX]?\]\s+)?(.*)$/;

/** Text the way it is pasted or saved (Markdown, or Gemini's notes copied as plain text): one block per line. */
export function blocksFromText(raw: string): Block[] {
  const out: Block[] = [];
  for (const line0 of raw.replace(/\r\n?/g, '\n').split('\n')) {
    const line = line0.replace(/\t/g, '    ').replace(/\s+$/, '');
    if (!line.trim()) continue;
    let m: RegExpExecArray | null;
    if ((m = /^\s*#{1,6}\s+(.+)$/.exec(line))) {
      out.push({ kind: 'heading', text: unmark(m[1]!) });
      continue;
    }
    if ((m = BULLET.exec(line))) {
      const depth = Math.min(4, Math.floor(m[1]!.length / 2));
      out.push({ ...leadOf(m[2]!), kind: 'item', depth });
      continue;
    }
    const plain = unmark(line.trim());
    /* a known heading on its own line ("Summary", "Suggested next steps:") */
    if (sectionOf(plain) && plain.length < 40) {
      out.push({ kind: 'heading', text: plain.replace(/:$/, '') });
      continue;
    }
    out.push({ ...leadOf(line.trim()), kind: 'para' });
  }
  return out;
}

const unmark = (s: string) => squash(s.replace(/\*\*|__/g, '').replace(/(^|\s)[*_](\S[^*_]*\S|\S)[*_](?=\s|$|[.,:;!?])/g, '$1$2'));

/** "**Launch timing**: the team…" or "Launch timing: the team…" into its title and the rest. */
function leadOf(s: string): { text: string; lead?: string } {
  const m = /^\*\*(.+?)\*\*\s*[:.\-–—]?\s*(.*)$/.exec(s.trim());
  if (m) return m[2] ? { lead: unmark(m[1]!), text: unmark(m[2]) } : { text: unmark(m[1]!) };
  return { text: unmark(s) };
}

/** A title written in front of a colon ("Listing pipeline: Chioma reported…"), when the file didn't mark it bold. */
function colonLead(text: string): { lead: string; rest: string } | null {
  const m = /^([^:.!?]{3,70}):\s+(.{8,})$/.exec(text);
  if (!m) return null;
  const words = m[1]!.trim().split(/\s+/);
  if (words.length > 9 || /^\d/.test(m[1]!) || /\d:\d/.test(m[0]!.slice(0, m[1]!.length + 2))) return null;
  return { lead: m[1]!.trim(), rest: m[2]!.trim() };
}

/* ---------- dates in running text ---------- */

const MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WDAY = '(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)';
const ORD = '(?:st|nd|rd|th)?';

interface Found {
  day: Day;
  text: string;
  at: number;
}

/** The first day a piece of the meeting's text names, read from the meeting's own date ("Tuesday" is the one after it). */
export function findDate(text: string, ref: Day): Found | null {
  const hits: Found[] = [];
  const scan = (re: RegExp, read: (m: RegExpExecArray) => Day | null) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const day = read(m);
      if (day) hits.push({ day, text: m[0].trim(), at: m.index });
    }
  };
  scan(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g, m => parseDay(`${m[1]}-${m[2]}-${m[3]}`, ref));
  scan(new RegExp(`\\b(?:${WDAY},?\\s+)?(${MON})\\.?\\s+(\\d{1,2})${ORD}\\b(?:,?\\s+(\\d{4}))?`, 'gi'), m => parseDay(`${m[1]} ${m[2]}${m[3] ? ` ${m[3]}` : ''}`, ref));
  scan(new RegExp(`\\b(?:${WDAY},?\\s+)?(?:the\\s+)?(\\d{1,2})${ORD}\\s+(?:of\\s+)?(${MON})\\b\\.?(?:,?\\s+(\\d{4}))?`, 'gi'), m => parseDay(`${m[1]} ${m[2]}${m[3] ? ` ${m[3]}` : ''}`, ref));
  scan(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})\b/g, m => parseDay(`${m[1]}/${m[2]}/${m[3]}`, ref));
  scan(new RegExp(`\\b(?:(?:next|this|on|by|for|until|from|coming)\\s+)?(${WDAY})\\b`, 'gi'), m => parseDay(m[1]!, ref));
  scan(/\b(today|tonight|tomorrow)\b/gi, m => (m[1]!.toLowerCase() === 'tomorrow' ? addDays(ref, 1) : ref));
  scan(/\bnext week\b/gi, () => addDays(ref, 7 - ((weekdayOf(ref) + 6) % 7)));
  scan(/\b(?:by |at )?(?:the )?end of (?:the |this )?week\b/gi, () => addDays(ref, (5 - weekdayOf(ref) + 7) % 7));
  scan(/\b(?:by |at )?(?:the )?end of (?:the |this )?month\b/gi, () => lastOfMonth(ref));
  scan(/\bin (\d{1,2}|a|one|two|three|four|five|six) (days?|weeks?)\b/gi, m => {
    const n = NUM[m[1]!.toLowerCase()] ?? Number(m[1]);
    return Number.isFinite(n) && n > 0 ? addDays(ref, /^week/i.test(m[2]!) ? n * 7 : n) : null;
  });
  scan(/\bon the (\d{1,2})(?:st|nd|rd|th)\b/gi, m => {
    const d = Number(m[1]);
    const here = `${ref.slice(0, 8)}${String(d).padStart(2, '0')}`;
    if (isDay(here) && here >= ref) return here;
    const next = addDays(lastOfMonth(ref), 1);
    const there = `${next.slice(0, 8)}${String(d).padStart(2, '0')}`;
    return isDay(there) ? there : null;
  });
  if (!hits.length) return null;
  /* the earliest mention in the text; of two at the same place, the longer reading ("Tuesday, 16 December" over "Tuesday") */
  hits.sort((a, b) => a.at - b.at || b.text.length - a.text.length);
  return hits[0]!;
}

const NUM: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

function lastOfMonth(d: Day): Day {
  const [y, m] = d.split('-').map(Number) as [number, number];
  const first = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return addDays(first, -1);
}

/** A time of day named near the date ("at 3pm", "9:30 am", "at 15:00"). */
export function findTime(text: string): string | null {
  const m = /\b(?:at|by|@)\s*(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2})\b/i.exec(text) ?? /\b(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm))\b/i.exec(text) ?? /\b(noon|midday)\b/i.exec(text);
  return m ? parseTime(m[1]!) : null;
}

/* ---------- what a point is about ---------- */

const LAUNCH = /\b(launch(es|ed|ing)?|go(es)? live|going live|went live|(is|are) live|release[sd]?|releasing|ship(s|ped|ping)?|announce(s|d|ment|ments)?|announcing|introduc(e|es|ed|ing)|unveil(s|ed|ing)?|roll(s|ed|ing)? out)\b/i;
const LISTING = /\b(listings?|list(s|ed|ing)? (on|new|the)|new (markets?|pairs?|tickers?)|now (live )?on strike)\b/i;
const PARTNER = /\b(partner(s|ed|ship|ships)?|integrat(e|es|ed|ion|ions)|collab(oration)?s?|sponsor(s|ship)?)\b/i;
const EVENT = /\b(events?|meetups?|conferences?|summit|ama|spaces|webinars?|hackathons?|competitions?|giveaways?|campaigns?|podcasts?|livestream|panel)\b/i;
const NUMBERS = /(\d[\d,.]*\s?(%|k\b|m\b|bn\b|x\b|million|billion|thousand))|(\d[\d,.]*\s?(k|m)?\s+(new\s+)?(users|traders|sign-?ups|accounts)\b)|([$€£]\s?\d)|\b(volume|record|all[- ]time high|open interest|grew|growth|stats|metrics|tvl|revenue|milestone)\b/i;
const SOCIAL = /\b(post(s|ed|ing)?|tweet(s|ed)?|thread|linked\s?in|twitter|social|audience|followers?|community|newsletter|blog|article|content)\b/i;
const INTERNAL =
  /\b(hir(e|es|ed|ing)|recruit(ing|er)?|interview(s|ing)? (candidates?|for)|salar(y|ies)|payroll|budget(s|ing)?|invoices?|contracts?|legal|lawyers?|compliance|bugs?|refactor(ing)?|infra(structure)?|database|servers?|internal(ly)?|1:1s?|one-on-ones?|performance reviews?|fundrais(e|ing)|investor updates?|cap table|board meeting|okrs?|sprints?|stand-?ups?|retros?|tickets?|jira|passwords?|laptops?|office move|vacation|holiday leave|sick)\b/i;
const IMAGES = /\b(photos?|pictures?|screenshots?|videos?|clips?|demos?|events?|meetups?|conferences?|summit|booth|office|ama|spaces|podcasts?|interviews?|livestream|webinars?|panel|team photos?)\b/i;
const WORDS = /["“”]|\b(quotes?|tips?|reminders?|thoughts?|lessons?|principles?|mission|why we|how to)\b/i;
const MARKETISH = /\b(options?|markets?|perps?|futures|calls?|puts?|list(ed|ing)?|trading|trade)\b/i;
const NOT_TICKERS = new Set(['AMA', 'API', 'APIS', 'CEO', 'CTO', 'COO', 'CFO', 'CMO', 'USD', 'USDC', 'USDT', 'EU', 'UK', 'US', 'USA', 'UI', 'UX', 'PR', 'QA', 'ETA', 'KPI', 'KPIS', 'OKR', 'OKRS', 'AI', 'FAQ', 'PDF', 'URL', 'TBD', 'OK', 'ID', 'IT', 'HR', 'TV', 'GMT', 'UTC', 'EST', 'PST', 'WAT', 'CET', 'ET', 'PT', 'AM', 'PM', 'SEO', 'SDK', 'MVP', 'ROI', 'Q1', 'Q2', 'Q3', 'Q4', 'H1', 'H2', 'TVL', 'APY', 'APR', 'NFT', 'DAO', 'DEX', 'CEX', 'KYC', 'AML']);
/** Words in capitals that read as a ticker (DELL, ETH), not as a word like AMA or USDC. */
export const tickers = (s: string) => (s.match(/\b[A-Z]{2,5}\b/g) ?? []).filter(t => !NOT_TICKERS.has(t));

const LI = /\blinked\s?in\b/i;
const XNET = /\b(twitter|tweets?|tweeted|x (post|thread|account|spaces?|followers)|on x\b|to x\b|(the|our) x\b|x\/twitter)/i;

/** The gallery shelf a point suits: a market going live, numbers, something to show, or words. */
export function shelfFor(s: string): PostShelf | null {
  if (LISTING.test(s) || (tickers(s).length && MARKETISH.test(s))) return 'listings';
  if (NUMBERS.test(s)) return 'data';
  if (IMAGES.test(s)) return 'images';
  if (WORDS.test(s)) return 'words';
  return null;
}

/** Where it goes: as the meeting said, or X and LinkedIn for company news, else X. */
export function networksFor(s: string): Network[] {
  const li = LI.test(s);
  const x = XNET.test(s);
  if (li && x) return ['x', 'linkedin'];
  if (li) return ['linkedin'];
  if (x) return ['x'];
  return LAUNCH.test(s) || LISTING.test(s) || PARTNER.test(s) || EVENT.test(s) ? ['x', 'linkedin'] : ['x'];
}

/* ---------- titles ---------- */

const SAID = /^(?:[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){0,2}|the team|everyone|we)\s+(?:also\s+)?(?:said|noted|confirmed|explained|reported|mentioned|suggested|proposed|shared|stated|agreed|decided|announced|highlighted|emphasi[sz]ed|stressed|pointed out|asked|raised|presented|discussed|updated( the team)?( on)?|clarified|informed( the team)?|indicated|outlined|walked through|recommended|requested|questioned|observed|added|believes?|thinks?|felt|expressed)\s+(?:that\s+|on\s+|to\s+)?/i;

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** A line without who said it: "Ibrahim noted that the app ships Friday" reads "The app ships Friday". */
export const withoutSaid = (s: string) => cap(s.replace(SAID, ''));

/** A short title: the bold title the notes gave it, or its first sentence without "Ibrahim said that". */
export function titleFor(text: string, lead?: string): string {
  if (lead) return clip(cap(lead.replace(/[:.]$/, '')), 90);
  const first = (text.match(/^.+?[.!?](?=\s|$)/) ?? [text])[0]!;
  const bare = first.replace(SAID, '');
  return clip(cap(bare.replace(/[.]$/, '')), 90);
}

function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  const cut = s.slice(0, n - 1);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > n * 0.6 ? cut.slice(0, sp) : cut).replace(/[,;:.\s]+$/, '')}…`;
}

/** "[Ibrahim Weng] Launch thread: Draft the thread" or "Ibrahim Weng will draft the thread" into who and what. */
function ownerOf(text: string): { owner: string | null; rest: string } {
  let m = /^\[([^\]]{2,80})\]\s*(.+)$/.exec(text);
  if (m) return { owner: m[1]!.trim(), rest: m[2]!.trim() };
  m = /^([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){0,2}(?:(?:,| and)\s+[A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){0,2})*)\s+will\s+(.+)$/.exec(text);
  if (m) return { owner: m[1]!.trim(), rest: cap(m[2]!.trim()) };
  m = /^([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){0,2}):\s+(.+)$/.exec(text);
  if (m && m[1]!.split(/\s+/).length <= 3 && /^[A-Z]/.test(m[2]!)) return { owner: m[1]!.trim(), rest: m[2]!.trim() };
  return { owner: null, rest: text };
}

/* ---------- reading the notes ---------- */

interface Raw {
  from: IdeaFrom;
  text: string;
  lead?: string;
}

const DATE_LINE = new RegExp(`^(?:${WDAY},?\\s+)?(?:${MON}\\.?\\s+\\d{1,2}${ORD},?\\s+\\d{4}|\\d{1,2}${ORD}\\s+${MON}\\.?,?\\s+\\d{4}|\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2})$`, 'i');
const GEMINI_TITLE = /^(.*?)\s+[-–—]\s+(?:(\d{4})\/(\d{1,2})\/(\d{1,2}).*?\s[-–—]\s*)?notes by gemini$/i;
const TRANSCRIPT_LINE = /(^\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\b)|-->|^WEBVTT/;
const SPEAKER_LINE = /^[A-Z][\w .'’-]{1,40}:\s+\S/;

/** Reads blocks from a meeting's notes into post ideas. `name` is the file's name; `fileDay` its date. */
export function readMeeting(blocks: Block[], opts: { today: Day; name?: string; fileDay?: Day | null }): Meeting {
  const clean = blocks.map(b => ({ ...b, text: noStamps(b.text), lead: b.lead ? squash(b.lead) : undefined })).filter(b => (b.text || b.lead) && !isNoise(`${b.lead ? `${b.lead} ` : ''}${b.text}`));

  /* the title and the day, from the lines before the first part of the notes ("Notes" at the very top is Gemini's label, not a part) */
  const body = clean.filter((b, i) => !(i < 2 && /^\W*notes$/i.test(b.text) && !b.lead));
  let title = '';
  let date: Day | null = null;
  const firstSection = body.findIndex(b => sectionOf(b.lead ?? b.text) && (b.kind === 'heading' || (b.text.length < 40 && !b.lead)));
  const head = body.slice(0, firstSection < 0 ? Math.min(6, body.length) : firstSection);
  const used = new Set<Block>();
  for (const b of head) {
    const line = b.lead ? `${b.lead} ${b.text}` : b.text;
    const g = GEMINI_TITLE.exec(line);
    if (g) {
      title ||= squash(g[1]!);
      if (g[2]) date ||= parseDay(`${g[2]}-${g[3]}-${g[4]}`, opts.today);
      used.add(b);
      continue;
    }
    if (DATE_LINE.test(line)) {
      date ||= findDate(line, opts.today)?.day ?? null;
      used.add(b);
      continue;
    }
    if (!title && b.kind !== 'item' && line.length <= 120) {
      title = squash(line);
      used.add(b);
    }
  }
  if (!date) {
    for (const b of head) {
      const f = findDate(b.text, opts.today);
      if (f && /\d{4}/.test(f.text)) {
        date = f.day;
        break;
      }
    }
  }
  const dateGuessed = !date;
  const meetingDay = date ?? opts.fileDay ?? opts.today;
  title ||= (opts.name ?? '').replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim() || 'The meeting';

  /* the parts */
  const raws: Raw[] = [];
  const summary: Block[] = [];
  let section: Section = 'top';
  let known = false;
  /* a heading the notes made up ("Options launch") names the lines under it */
  let topic: string | undefined;
  for (const b0 of firstSection < 0 ? body.filter(b => !used.has(b)) : body.slice(firstSection)) {
    const s = sectionOf(b0.lead ?? b0.text);
    const asHeading = b0.kind === 'heading' || (s && !b0.lead && b0.text.length < 40);
    if (asHeading) {
      if (s) {
        section = s;
        topic = undefined;
        if (s !== 'skip' && s !== 'transcript') known = true;
      } else if (section !== 'transcript' && section !== 'skip') {
        if (section === 'top') section = 'other';
        topic = b0.text;
      }
      continue;
    }
    if (section === 'transcript' || section === 'skip') continue;
    /* the transcript tab starts with a bare time ("00:00:00") */
    if (/^\d{1,2}:\d{2}:\d{2}$/.test(b0.text) && !b0.lead) {
      section = 'transcript';
      continue;
    }
    const b = topic && !b0.lead && !(b0.depth ?? 0) ? { ...b0, lead: topic } : b0;
    if (topic && !b0.lead) topic = undefined;
    if (section === 'summary') {
      summary.push(b);
      continue;
    }
    const from: IdeaFrom = section === 'decisions' ? 'decision' : section === 'steps' ? 'step' : 'point';
    /* a line under a point says more about that point */
    if ((b.depth ?? 0) > 0 && raws.length) {
      raws[raws.length - 1]!.text += ` ${b.lead ? `${b.lead}: ` : ''}${b.text}`;
      continue;
    }
    raws.push({ from, text: b.text, lead: b.lead });
  }

  /* nothing laid out as notes: a transcript, or loose notes with no headings */
  if (!known && !summary.length) {
    const lines = body.map(b => b.text);
    const talk = lines.filter(l => TRANSCRIPT_LINE.test(l) || SPEAKER_LINE.test(l)).length;
    if (lines.length >= 4 && talk / lines.length > 0.4) return { title, date: meetingDay, dateGuessed, kind: 'transcript', ideas: [] };
  }

  /* the summary gives ideas only when the notes have no points of their own, or when it is set out as topics */
  const topics = summary.filter(b => b.lead || b.kind === 'item');
  if (topics.length >= 2) for (const b of topics) raws.push({ from: 'summary', text: b.text, lead: b.lead });
  else if (!raws.some(r => r.from !== 'step'))
    for (const b of summary)
      for (const sentence of b.text.split(/(?<=[.!?])\s+(?=[A-Z])/)) if (sentence.trim().length > 20) raws.push({ from: 'summary', text: sentence.trim() });

  /* each into an idea */
  const ideas: MeetingIdea[] = [];
  const seen = new Set<string>();
  raws.forEach((r, i) => {
    let text = r.text;
    let lead = r.lead;
    if (!lead) {
      const c = colonLead(text);
      if (c && r.from !== 'step') {
        lead = c.lead;
        text = c.rest;
      }
    }
    let owner: string | null = null;
    if (r.from === 'step') {
      const o = ownerOf(lead ? `${lead}: ${text}` : text);
      owner = o.owner;
      const c = colonLead(o.rest);
      lead = c?.lead;
      text = c ? c.rest : o.rest;
    }
    const all = `${lead ? `${lead}. ` : ''}${text}`;
    const t = titleFor(text, lead);
    const k = t.toLowerCase();
    if (!t || seen.has(k)) return;
    seen.add(k);

    const found = findDate(all, meetingDay);
    const past = !!found && found.day < opts.today;
    const day = found && !past ? found.day : null;
    const why: string[] = [];
    const internal = INTERNAL.test(all) && !LAUNCH.test(all) && !LISTING.test(all);
    if (LISTING.test(all) || (tickers(all).length && MARKETISH.test(all))) why.push('a listing');
    else if (LAUNCH.test(all)) why.push('a launch');
    if (PARTNER.test(all)) why.push('a partner');
    if (EVENT.test(all)) why.push('an event');
    if (NUMBERS.test(all)) why.push('numbers');
    const news = why.length > 0 || SOCIAL.test(all);
    if (day) why.unshift('a date');
    if (internal) why.push('sounds internal');
    if (r.from === 'step') why.push('a to-do');
    const pick = r.from !== 'step' && !internal && (news || !!day || r.from === 'decision');
    if (!pick && !internal && r.from !== 'step') why.push('no news in it');

    ideas.push({
      key: `m${i}`,
      title: t,
      said: squash(all),
      from: r.from,
      owner,
      day,
      time: day ? findTime(all) : null,
      dateText: found?.text ?? null,
      past,
      networks: networksFor(all),
      shelf: shelfFor(all),
      pick,
      why,
    });
  });

  return { title, date: meetingDay, dateGuessed, kind: ideas.length ? 'notes' : 'empty', ideas };
}

/** Whether pasted or dropped text is a meeting's notes (two of the parts, or Gemini's name on it), rather than a list of ideas. */
export function looksLikeMeeting(blocks: Block[]): boolean {
  const parts = new Set<Section>();
  for (const b of blocks.slice(0, 400)) {
    if (/notes by gemini|gemini.*take notes/i.test(b.text)) return true;
    const s = sectionOf(b.lead ?? b.text);
    if (s && s !== 'skip' && s !== 'transcript' && (b.kind === 'heading' || (!b.lead && b.text.length < 40))) parts.add(s);
  }
  return parts.size >= 2;
}

/* ---------- giving the rest a day ---------- */

/**
 * Days for `count` posts that have none: weekdays from `from` for `weeks` weeks, the emptiest first
 * (`busy` says how many posts a day already has), returned in order.
 */
export function spreadDays(count: number, from: Day, weeks: number, busy: (d: Day) => number): Day[] {
  if (count <= 0 || weeks <= 0) return [];
  const days: Day[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(from, i);
    const wd = weekdayOf(d);
    if (wd !== 0 && wd !== 6) days.push(d);
  }
  if (!days.length) return [];
  const load = new Map(days.map(d => [d, busy(d)]));
  const out: Day[] = [];
  for (let n = 0; n < count; n++) {
    let best = days[0]!;
    for (const d of days) if (load.get(d)! < load.get(best)!) best = d;
    load.set(best, load.get(best)! + 1);
    out.push(best);
  }
  return out.sort();
}

/** What goes in the post's notes, so the team can see where it came from. */
export function notesFor(idea: MeetingIdea, meeting: Pick<Meeting, 'title'>, when: string): string {
  const lines = [`From “${meeting.title}” (${when}):`, idea.said];
  if (idea.owner) lines.push(`Taken on by ${idea.owner}.`);
  if (idea.past && idea.dateText) lines.push(`The meeting named ${idea.dateText}, which has passed.`);
  return lines.join('\n');
}
