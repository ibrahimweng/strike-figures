/* Meeting notes from a file or the clipboard, as blocks for meeting.ts:
   Word (what Google Docs downloads), PDF, a web page (Google Docs copied,
   or a zipped web page), text and Markdown. All read here in the browser;
   nothing is sent anywhere. */
import { type Block, blocksFromText } from './meeting';

export const MEETING_ACCEPT =
  '.docx,.pdf,.txt,.md,.markdown,.html,.htm,.zip,.vtt,.srt,.sbv,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf,text/plain,text/markdown,text/html';

/** A file that can't be read as notes, with what to do instead. */
export class NotesError extends Error {}

const MAX_BYTES = 30 * 1024 * 1024;

/** The blocks of a dropped or chosen file. */
export async function blocksFromFile(file: File): Promise<Block[]> {
  if (file.size > MAX_BYTES) throw new NotesError(`${file.name} is too big to be meeting notes. Use the notes document itself (Word, PDF or text).`);
  const name = file.name.toLowerCase();
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (head[0] === 0x50 && head[1] === 0x4b) return blocksFromZip(file);
  if (head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) return blocksFromPdf(file);
  if (/\.(doc|pages|odt|rtf|key|ppt|pptx|xls|xlsx)$/.test(name) || (head[0] === 0xd0 && head[1] === 0xcf))
    throw new NotesError(`${file.name} can't be read here. Save it as Word (.docx), PDF or text, or copy the notes and paste them.`);
  if (/^(image|video|audio)\//.test(file.type)) throw new NotesError(`${file.name} isn't a document. Drop the meeting notes: Word (.docx), PDF or text.`);
  const text = await file.text();
  if (/\.html?$/.test(name) || /^\s*<(!doctype html|html|head|body|meta|div|p|h\d|ul)\b/i.test(text)) return blocksFromHtml(text);
  return blocksFromText(text);
}

/** What was pasted: Google Docs and Gmail put the notes in as a web page, which keeps headings, lists and bold. */
export function blocksFromClipboard(data: DataTransfer | null): Block[] {
  if (!data) return [];
  const html = data.getData('text/html');
  if (html.trim()) {
    const b = blocksFromHtml(html);
    if (b.length) return b;
  }
  return blocksFromText(data.getData('text/plain'));
}

/* ---------- Word ---------- */

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

async function blocksFromZip(file: File): Promise<Block[]> {
  const { unzipSync, strFromU8 } = await import('fflate');
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: f => f.name === 'word/document.xml' || f.name === 'word/styles.xml' || /\.html?$/i.test(f.name) });
  } catch {
    throw new NotesError(`${file.name} looks damaged. Download the notes again, or copy them and paste them.`);
  }
  const docXml = files['word/document.xml'];
  if (docXml) return blocksFromDocx(strFromU8(docXml), files['word/styles.xml'] ? strFromU8(files['word/styles.xml']) : null);
  /* Google Docs' "Web page (.html, zipped)" */
  const page = Object.keys(files).find(n => /\.html?$/i.test(n));
  if (page) return blocksFromHtml(strFromU8(files[page]!));
  throw new NotesError(`${file.name} isn't a Word document. In the Google Doc, choose File → Download → Microsoft Word (.docx).`);
}

const attr = (el: Element | null | undefined, name: string) => (el ? (el.getAttributeNS(W, name) ?? el.getAttribute(`w:${name}`)) : null);
const kid = (el: Element | null | undefined, name: string): Element | null => {
  if (!el) return null;
  for (const c of Array.from(el.children)) if (c.localName === name && c.namespaceURI === W) return c;
  return null;
};
const isOn = (el: Element | null) => !!el && !['0', 'false', 'none'].includes((attr(el, 'val') ?? '').toLowerCase());

interface Seg {
  text: string;
  bold: boolean;
}

/** Word's paragraphs, with their headings (by style), list depth (by numbering) and a bold title at the start. */
export function blocksFromDocx(documentXml: string, stylesXml: string | null): Block[] {
  const doc = new DOMParser().parseFromString(documentXml, 'application/xml');
  const names = new Map<string, string>();
  const boldStyles = new Set<string>();
  if (stylesXml) {
    const st = new DOMParser().parseFromString(stylesXml, 'application/xml');
    for (const s of Array.from(st.getElementsByTagNameNS(W, 'style'))) {
      const id = attr(s, 'styleId');
      if (!id) continue;
      names.set(id, (attr(kid(s, 'name'), 'val') ?? id).toLowerCase());
      if (isOn(kid(kid(s, 'rPr'), 'b'))) boldStyles.add(id);
    }
  }
  const out: Block[] = [];
  for (const p of Array.from(doc.getElementsByTagNameNS(W, 'p'))) {
    const pPr = kid(p, 'pPr');
    const styleId = attr(kid(pPr, 'pStyle'), 'val') ?? '';
    const style = names.get(styleId) ?? styleId.toLowerCase();
    const numPr = kid(pPr, 'numPr');
    const heading = /^(heading ?[1-6]|title|subtitle)$/.test(style) || !!kid(pPr, 'outlineLvl');
    const list = !!numPr || /list/.test(style);
    const depth = numPr ? Number(attr(kid(numPr, 'ilvl'), 'val') ?? 0) || 0 : 0;
    const styleBold = boldStyles.has(styleId);
    const segs: Seg[] = [];
    for (const r of Array.from(p.getElementsByTagNameNS(W, 'r'))) {
      /* a run inside a nested paragraph (a text box) belongs to that one */
      if (closestP(r) !== p) continue;
      const rPr = kid(r, 'rPr');
      const b = kid(rPr, 'b');
      const bold = b ? isOn(b) : styleBold;
      let text = '';
      for (const c of Array.from(r.children)) {
        if (c.namespaceURI !== W) continue;
        if (c.localName === 't') text += c.textContent ?? '';
        else if (c.localName === 'tab') text += ' ';
        else if (c.localName === 'br' || c.localName === 'cr') text += '\n';
        else if (c.localName === 'noBreakHyphen') text += '-';
      }
      if (text) segs.push({ text, bold });
    }
    pushSegs(out, segs, heading ? 'heading' : list ? 'item' : 'para', depth);
  }
  return out;
}

function closestP(el: Element): Element | null {
  let e: Element | null = el.parentElement;
  while (e && !(e.localName === 'p' && e.namespaceURI === W)) e = e.parentElement;
  return e;
}

/** A paragraph's pieces into blocks: a line break starts a new one; a short paragraph all in bold is a heading; bold at the start is its title. */
function pushSegs(out: Block[], segs: Seg[], kind: Block['kind'], depth: number) {
  /* split at line breaks */
  const lines: Seg[][] = [[]];
  for (const s of segs) {
    const parts = s.text.split('\n');
    parts.forEach((t, i) => {
      if (i > 0) lines.push([]);
      if (t) lines[lines.length - 1]!.push({ text: t, bold: s.bold });
    });
  }
  lines.forEach((line, i) => {
    const text = line.map(s => s.text).join('').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const k: Block['kind'] = i === 0 ? kind : 'para';
    if (k === 'heading') return void out.push({ kind: 'heading', text });
    const allBold = line.every(s => s.bold || !s.text.trim());
    if (allBold) {
      if (k === 'para' && text.length <= 60 && !/[.!?]$/.test(text)) return void out.push({ kind: 'heading', text: text.replace(/:$/, '') });
      return void out.push({ kind: k, text, depth });
    }
    let lead = '';
    let j = 0;
    while (j < line.length && (line[j]!.bold || !line[j]!.text.trim())) lead += line[j++]!.text;
    lead = lead.replace(/\s+/g, ' ').trim();
    if (lead && lead.length <= 100) {
      const rest = line
        .slice(j)
        .map(s => s.text)
        .join('')
        .replace(/\s+/g, ' ')
        .replace(/^\s*[:.\-–—]\s*/, '')
        .trim();
      return void out.push({ kind: k, text: rest, lead: lead.replace(/[:.\-–—]\s*$/, '').trim(), depth });
    }
    out.push({ kind: k, text, depth });
  });
}

/* ---------- web pages (pasted from Google Docs or Gmail) ---------- */

const BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'UL', 'OL', 'TABLE', 'TBODY', 'THEAD', 'TR', 'TD', 'TH', 'BLOCKQUOTE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'PRE', 'DL', 'DT', 'DD', 'HR', 'BODY', 'CENTER']);

function boldHere(el: Element): boolean | null {
  const w = (el as HTMLElement).style?.fontWeight;
  if (w) return w === 'bold' || w === 'bolder' || Number(w) >= 600;
  if (el.tagName === 'B' || el.tagName === 'STRONG') return true;
  return null;
}

/** A web page's paragraphs, headings and list items, with bold titles; Google Docs marks bold with font-weight on spans. */
export function blocksFromHtml(html: string): Block[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const e of Array.from(doc.querySelectorAll('script,style,head,title,meta,link,noscript'))) e.remove();
  const out: Block[] = [];
  const inline = (root: Element, bold: boolean, segs: Seg[]) => {
    for (const n of Array.from(root.childNodes)) {
      if (n.nodeType === 3) segs.push({ text: (n.textContent ?? '').replace(/\s+/g, ' '), bold });
      else if (n.nodeType === 1) {
        const el = n as Element;
        if (el.tagName === 'BR') segs.push({ text: '\n', bold });
        else if (el.tagName === 'UL' || el.tagName === 'OL') continue;
        else if (BLOCKS.has(el.tagName)) continue;
        else inline(el, boldHere(el) ?? bold, segs);
      }
    }
  };
  const walk = (el: Element, bold: boolean, depth: number) => {
    const b = boldHere(el) ?? bold;
    const t = el.tagName;
    if (/^H[1-6]$/.test(t)) {
      const segs: Seg[] = [];
      inline(el, b, segs);
      pushSegs(out, segs, 'heading', 0);
      return;
    }
    if (t === 'LI') {
      const segs: Seg[] = [];
      inline(el, b, segs);
      pushSegs(out, segs, 'item', depth);
      for (const c of Array.from(el.children)) if (c.tagName === 'UL' || c.tagName === 'OL') walk(c, b, depth + 1);
      return;
    }
    if (t === 'UL' || t === 'OL') {
      for (const c of Array.from(el.children)) walk(c, b, c.tagName === 'LI' ? depth : depth);
      return;
    }
    const hasBlocks = Array.from(el.children).some(c => BLOCKS.has(c.tagName));
    if (!hasBlocks) {
      const segs: Seg[] = [];
      inline(el, b, segs);
      pushSegs(out, segs, 'para', 0);
      return;
    }
    /* text loose between blocks counts as its own paragraph */
    let loose: Seg[] = [];
    const flush = () => {
      if (loose.length) pushSegs(out, loose, 'para', 0);
      loose = [];
    };
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) loose.push({ text: (n.textContent ?? '').replace(/\s+/g, ' '), bold: b });
      else if (n.nodeType === 1) {
        const c = n as Element;
        if (BLOCKS.has(c.tagName)) {
          flush();
          walk(c, b, c.tagName === 'UL' || c.tagName === 'OL' ? 0 : depth);
        } else if (c.tagName === 'BR') loose.push({ text: '\n', bold: b });
        else inline(c, boldHere(c) ?? b, loose);
      }
    }
    flush();
  };
  walk(doc.body, false, 0);
  return out;
}

/* ---------- PDF ---------- */

interface Line {
  text: string;
  size: number;
  x: number;
  y: number;
  /** where the line ends on the right, when known */
  end?: number;
  page: number;
}

const PDF_BULLET = /^([•●○◦▪■□☐☑–*-])\s*/;

async function blocksFromPdf(file: File): Promise<Block[]> {
  const pdfjs = await import('pdfjs-dist');
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let pdf: Awaited<typeof task.promise>;
  try {
    pdf = await task.promise;
  } catch {
    void task.destroy();
    throw new NotesError(`${file.name} can't be opened. Download the notes again as Word (.docx), or copy them and paste them.`);
  }
  const lines: Line[] = [];
  try {
    for (let n = 1; n <= Math.min(pdf.numPages, 60); n++) {
      const page = await pdf.getPage(n);
      const tc = await page.getTextContent();
      let cur: Line | null = null;
      for (const it of tc.items) {
        if (!('str' in it)) continue;
        const x = it.transform[4] as number;
        const y = it.transform[5] as number;
        const size = Math.abs((it.transform[3] as number) || it.height || 0);
        if (cur && Math.abs(cur.y - y) > Math.max(2, size * 0.5)) {
          lines.push(cur);
          cur = null;
        }
        if (!cur) cur = { text: '', size: 0, x, y, end: x, page: n };
        cur.text += it.str;
        if (it.str.trim()) {
          cur.size = Math.max(cur.size, size);
          cur.end = Math.max(cur.end ?? x, x + (it.width || 0));
        }
        if (it.hasEOL) {
          lines.push(cur);
          cur = null;
        }
      }
      if (cur) lines.push(cur);
    }
  } finally {
    void task.destroy();
  }
  return blocksFromLines(lines);
}

/** Lines of a PDF into blocks: bigger type is a heading, a bullet starts an item, and a line that carries on from the one above joins it. */
export function blocksFromLines(all: Line[]): Block[] {
  const lines = all.map(l => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter(l => l.text && !/^\d{1,3}$/.test(l.text) && !/^page \d+( of \d+)?$/i.test(l.text));
  if (!lines.length) return [];
  /* the body's size: the size most of the text is set in */
  const bySize = new Map<number, number>();
  for (const l of lines) bySize.set(Math.round(l.size), (bySize.get(Math.round(l.size)) ?? 0) + l.text.length);
  const body = [...bySize.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  const left = Math.min(...lines.map(l => l.x));
  /* the right edge text wraps at: a line that stops well short of it ends its paragraph */
  const ends = lines.filter(l => l.end !== undefined && Math.round(l.size) === body).map(l => l.end!).sort((a, b) => a - b);
  const right = ends.length ? ends[Math.floor((ends.length - 1) * 0.9)]! : Infinity;
  const out: Block[] = [];
  let prev: Line | null = null;
  /* a bullet on a line of its own: the words come on the next line */
  let bulletNext = false;
  for (const l of lines) {
    const last = out[out.length - 1];
    const big = l.size >= body * 1.18 && l.text.length <= 80;
    const bullet = PDF_BULLET.exec(l.text);
    const gap = prev && prev.page === l.page ? prev.y - l.y : Infinity;
    const close = gap > 0 && gap < Math.max(l.size, body) * 1.7;
    const ended = !!prev && /[.!?)]$/.test(prev.text);
    const full = !prev || prev.end === undefined || prev.end >= right - body * 9;
    const startsTopic = /^[A-Z][^:.!?]{2,70}:\s/.test(l.text);
    const carries = !!last && last.kind !== 'heading' && !big && !bullet && !bulletNext && close && full && !(ended && (startsTopic || gap > Math.max(l.size, body) * 1.35));
    if (big) out.push({ kind: 'heading', text: l.text });
    else if (bullet) {
      const text = l.text.slice(bullet[0].length).trim();
      if (text) out.push({ kind: 'item', text, depth: l.x > left + 30 ? 1 : 0 });
      bulletNext = !text;
    } else if (bulletNext) {
      out.push({ kind: 'item', text: l.text, depth: l.x > left + 45 ? 1 : 0 });
      bulletNext = false;
    } else if (carries) last.text += ` ${l.text}`;
    else out.push({ kind: 'para', text: l.text });
    prev = l;
  }
  return out;
}
