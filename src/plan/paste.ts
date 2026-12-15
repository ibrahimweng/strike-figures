/* Many ideas at once: a list pasted from notes (one idea per line), or rows
   copied from a spreadsheet (date, time, network, title, text in any order,
   with or without a header row). Nothing here needs a browser. */
import type { Network } from '../../server/plan';
import { type Day, parseDay, parseTime } from './dates';

export interface PastedIdea {
  title: string;
  day: Day | null;
  time: string | null;
  networks: Network[];
  /** the post's text, when the sheet has a column for it */
  text: string;
}

const NET: Record<string, Network[]> = {
  x: ['x'],
  twitter: ['x'],
  tw: ['x'],
  linkedin: ['linkedin'],
  li: ['linkedin'],
  'linked in': ['linkedin'],
  both: ['x', 'linkedin'],
  'x + linkedin': ['x', 'linkedin'],
  'x and linkedin': ['x', 'linkedin'],
  'x, linkedin': ['x', 'linkedin'],
  'x/linkedin': ['x', 'linkedin'],
};
const networksOf = (s: string): Network[] | null => NET[s.trim().toLowerCase()] ?? null;

type Col = 'day' | 'time' | 'network' | 'title' | 'text' | 'skip';
const HEADER: [RegExp, Col][] = [
  [/^(date|day|when|publish( date)?|post date|scheduled?( for)?)$/, 'day'],
  [/^(time|hour|at)$/, 'time'],
  [/^(network|channel|platform|where|social)s?$/, 'network'],
  [/^(title|idea|topic|subject|name|headline|post)$/, 'title'],
  [/^(text|copy|caption|body|content|post text|tweet|description|notes?)$/, 'text'],
];
const headerCol = (cell: string): Col | null => {
  const c = cell.trim().toLowerCase();
  for (const [re, col] of HEADER) if (re.test(c)) return col;
  return null;
};

/** Splits a CSV line, honouring quotes. */
function csvCells(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map(c => c.trim());
}

const clean = (s: string) => s.replace(/^\s*([-*•·]|\d+[.)])\s+/, '').trim();

/** Each row, one idea: its cells read by the header when there is one, else by what each cell looks like. */
export function parsePasted(raw: string, today: Day): PastedIdea[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim());
  if (!lines.length) return [];
  const tabs = lines.filter(l => l.includes('\t')).length;
  const commas = lines.filter(l => csvCells(l).length > 1).length;
  const sep: 'tab' | 'csv' | 'line' = tabs >= Math.ceil(lines.length / 2) ? 'tab' : commas === lines.length && lines.length > 1 && headerCol(csvCells(lines[0]!)[0] ?? '') ? 'csv' : 'line';
  if (sep === 'line') return lines.map(l => lineIdea(clean(l), today)).filter(i => i.title);

  const rows = lines.map(l => (sep === 'tab' ? l.split('\t').map(c => c.trim()) : csvCells(l)));
  const head = rows[0]!.map(headerCol);
  const hasHeader = head.filter(Boolean).length >= Math.min(2, rows[0]!.length) && head.some(c => c === 'title' || c === 'text' || c === 'day');
  const body = hasHeader ? rows.slice(1) : rows;
  return body.map(cells => (hasHeader ? byHeader(cells, head, today) : byLook(cells, today))).filter(i => i.title || i.text);
}

function byHeader(cells: string[], head: (Col | null)[], today: Day): PastedIdea {
  const idea: PastedIdea = { title: '', day: null, time: null, networks: ['x'], text: '' };
  cells.forEach((c, i) => {
    const col = head[i];
    if (!c || !col) return;
    if (col === 'day') {
      /* "17 Dec 09:30" in one cell */
      const m = /^(.*?)[ T](\d{1,2}[:.]\d{2}\s*(?:am|pm)?)$/i.exec(c);
      idea.day = parseDay(m ? m[1]! : c, today) ?? idea.day;
      if (m) idea.time = parseTime(m[2]!) ?? idea.time;
    } else if (col === 'time') idea.time = parseTime(c) ?? idea.time;
    else if (col === 'network') idea.networks = networksOf(c) ?? idea.networks;
    else if (col === 'title') idea.title = c;
    else if (col === 'text') idea.text = c;
  });
  if (!idea.title) idea.title = firstWords(idea.text);
  return idea;
}

function byLook(cells: string[], today: Day): PastedIdea {
  const idea: PastedIdea = { title: '', day: null, time: null, networks: ['x'], text: '' };
  const words: string[] = [];
  for (const c of cells) {
    if (!c) continue;
    if (!idea.day && parseDay(c, today)) idea.day = parseDay(c, today);
    else if (!idea.time && parseTime(c)) idea.time = parseTime(c);
    else if (networksOf(c)) idea.networks = networksOf(c)!;
    else words.push(c);
  }
  words.sort((a, b) => a.length - b.length);
  /* the shorter text is the title, the longer one the post's text */
  if (words.length >= 2) {
    idea.title = words[0]!;
    idea.text = words[words.length - 1]!;
  } else idea.title = words[0] ?? '';
  return idea;
}

/** "17 Dec: Launch post", "2026-12-17 - Launch post", "Fri 9am: …", or just the idea. */
function lineIdea(line: string, today: Day): PastedIdea {
  const idea: PastedIdea = { title: line, day: null, time: null, networks: ['x'], text: '' };
  const m = /^(.{3,24}?)\s*(?::|\s[-–—]\s|\t)\s*(.+)$/.exec(line);
  if (m) {
    const lead = m[1]!.trim();
    const t = /^(.*?)\s+(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)$/i.exec(lead);
    const day = parseDay(t ? t[1]! : lead, today);
    if (day) {
      idea.day = day;
      idea.time = t ? parseTime(t[2]!) : null;
      idea.title = m[2]!.trim();
    }
  }
  return idea;
}

const firstWords = (s: string) => {
  const w = s.split(/\s+/).slice(0, 8).join(' ');
  return w.length < s.length ? `${w}…` : w;
};
