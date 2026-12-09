/* Drawing a Pro design: each layer in its own box, turned and faded as it
   says, bottom to top. Pictures, logos and drawings load once and are kept;
   until one has loaded, the canvas draws without it and is told when to
   draw again. Exports wait for everything. */
import { canvasPng, svgImage } from '../anim/encode';
import { type ToneMap } from '../pattern/field';
import { drawDots } from '../pattern/draw';
import { patternDots } from '../pattern/halftone';
import { canvasTone, figureTone, imageTone } from '../pattern/sources';
import { DEFAULT_PATTERN, type PatternSpec } from '../pattern/spec';
import { drawChart } from '../social/chartDraw';
import { resolveFigure, withIcon } from '../social/figure';
import { coverRect, imageOf } from '../social/images';
import { CAP, GRID, LOCKUP_RATIO, PALETTES } from '../social/layout';
import { logoImage } from '../social/logos';
import { cssFont, ensureFonts, measure, stillImage } from '../social/render';
import { type Line, parseHighlight, wrap } from '../social/text';
import type { DotsLayer, FigureLayer, Layer, ProDoc, ShapeLayer, TextLayer } from './model';

const DESC = 0.2;

/* ---------- loading what layers draw ---------- */

type Img = CanvasImageSource;
interface Entry {
  img: Img | null;
  tone: ToneMap | null;
  done: Promise<void>;
}
const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();
const MAX_ENTRIES = 240;

/** Be told when something a layer draws has loaded, to draw again. */
export function onLoaded(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

function entry(key: string, make: () => Promise<Partial<Pick<Entry, 'img' | 'tone'>> | null>, misses?: Promise<void>[]): Entry {
  let e = cache.get(key);
  if (!e) {
    const fresh: Entry = { img: null, tone: null, done: Promise.resolve() };
    fresh.done = make()
      .then(r => {
        fresh.img = r?.img ?? null;
        fresh.tone = r?.tone ?? null;
      })
      .catch(() => undefined)
      .finally(() => listeners.forEach(f => f()));
    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    cache.set(key, fresh);
    e = fresh;
    misses?.push(fresh.done);
  } else if (!e.img && !e.tone) misses?.push(e.done);
  return e;
}

const image = (key: string, make: () => Promise<Img | null>, misses?: Promise<void>[]) => entry(key, async () => ({ img: await make() }), misses).img;
const tone = (key: string, make: () => Promise<ToneMap | null>, misses?: Promise<void>[]) => entry(key, async () => ({ tone: await make() }), misses).tone;

/** A size rounded up to a power of two, so a layer being resized doesn't load a new picture every frame. */
const bucket = (v: number) => Math.min(4096, Math.max(64, 2 ** Math.ceil(Math.log2(Math.max(1, v)))));

/* ---------- words ---------- */

function setFont(ctx: CanvasRenderingContext2D, l: TextLayer) {
  ctx.font = cssFont(l.font);
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(l.font.tracking * l.font.size).toFixed(2)}px`;
}

/** A words layer's lines, wrapped to its width. */
export function textLines(l: Pick<TextLayer, 'text' | 'font' | 'w'>): Line[] {
  return wrap(parseHighlight(l.text), Math.max(1, l.w), s => measure(s, l.font));
}

/** How tall a words layer is: its lines, from the top of the capitals to the bottom of the descenders. */
export function textHeight(l: Pick<TextLayer, 'text' | 'font' | 'w' | 'leading'>): number {
  const n = Math.max(1, textLines(l).length);
  return Math.max(1, (n - 1) * l.leading * l.font.size + (CAP + DESC) * l.font.size);
}

/** The widest line a words layer would set with no limit: its natural width. */
export function textWidth(l: Pick<TextLayer, 'text' | 'font'>): number {
  return wrap(parseHighlight(l.text), 1e9, s => measure(s, l.font)).reduce((m, x) => Math.max(m, x.width), 0);
}

function drawText(ctx: CanvasRenderingContext2D, l: TextLayer) {
  const lines = textLines(l);
  setFont(ctx, l);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const size = l.font.size;
  const track = l.font.tracking * size;
  lines.forEach((line, i) => {
    const baseline = CAP * size + i * l.leading * size;
    const x0 = l.align === 'right' ? l.w - line.width - track : l.align === 'center' ? l.w / 2 - line.width / 2 - track / 2 : 0;
    for (const seg of line.segments) {
      if (!seg.text.trim()) continue;
      ctx.fillStyle = seg.hl ? l.hl : l.color;
      ctx.fillText(seg.text, x0 + seg.x, baseline);
    }
  });
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

/* ---------- shapes ---------- */

function roundRect(ctx: CanvasRenderingContext2D, w: number, h: number, radius: number) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.arcTo(w, 0, w, h, r);
  ctx.arcTo(w, h, 0, h, r);
  ctx.arcTo(0, h, 0, 0, r);
  ctx.arcTo(0, 0, w, 0, r);
  ctx.closePath();
}

function drawShape(ctx: CanvasRenderingContext2D, l: ShapeLayer) {
  const { w, h } = l;
  if (l.shape === 'line') {
    ctx.strokeStyle = l.stroke ?? l.fill ?? '#F9F9F9';
    ctx.lineWidth = Math.max(0.5, l.strokeWidth || h);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    return;
  }
  const path = () => {
    if (l.shape === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    } else roundRect(ctx, w, h, l.radius);
  };
  if (l.gradient && l.gradient.length > 1) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    l.gradient.forEach((c, i) => g.addColorStop(i / (l.gradient!.length - 1), c));
    ctx.fillStyle = g;
    path();
    ctx.fill();
  } else if (l.fill) {
    ctx.fillStyle = l.fill;
    path();
    ctx.fill();
  }
  if (l.grid) {
    ctx.save();
    path();
    ctx.clip();
    ctx.strokeStyle = l.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= w + 0.1; x += GRID) {
      const cx = Math.min(Math.max(x, 0.5), w - 0.5);
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, h);
    }
    for (let y = 0; y <= h + 0.1; y += GRID) {
      const cy = Math.min(Math.max(y, 0.5), h - 0.5);
      ctx.moveTo(0, cy);
      ctx.lineTo(w, cy);
    }
    ctx.stroke();
    ctx.restore();
  }
  if (l.stroke && l.strokeWidth > 0) {
    ctx.strokeStyle = l.stroke;
    ctx.lineWidth = l.strokeWidth;
    path();
    ctx.stroke();
  }
}

/* ---------- drawings ---------- */

const refKey = (l: Pick<FigureLayer, 'ref' | 'icon'>) =>
  `${l.ref.kind === 'library' ? `lib:${l.ref.id}` : `mine:${l.ref.id}:${JSON.stringify(resolveFigure(l.ref) ?? '').length}`}|${l.icon ? JSON.stringify(l.icon).length + JSON.stringify(l.icon).slice(0, 60) : ''}`;

function drawFigureLayer(ctx: CanvasRenderingContext2D, l: FigureLayer, px: number, misses?: Promise<void>[]) {
  const iw = l.inner.w * l.w;
  const ih = l.inner.h * l.h;
  if (iw <= 0 || ih <= 0) return;
  const side = bucket(Math.max(iw, ih) * px);
  const W = Math.max(1, Math.round((side * iw) / Math.max(iw, ih)));
  const H = Math.max(1, Math.round((side * ih) / Math.max(iw, ih)));
  const img = image(
    `fig:${refKey(l)}:${l.ground}:${l.faces}:${W}x${H}`,
    async () => {
      const base = resolveFigure(l.ref);
      return base ? stillImage(withIcon(base, l.icon), l.ground, W, H, l.faces) : null;
    },
    misses,
  );
  if (!img) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, l.w, l.h);
  ctx.clip();
  ctx.drawImage(img, l.inner.x * l.w, l.inner.y * l.h, iw, ih);
  ctx.restore();
}

/* ---------- dots ---------- */

const dotsCache = new Map<string, ReturnType<typeof patternDots>>();

/** The tone a dots layer is made from. */
function sourceTone(l: DotsLayer, misses?: Promise<void>[]): ToneMap | null {
  const s = l.source;
  if (s.kind === 'image') return tone(`tone:img:${s.image.id}`, () => imageTone(s.image.id), misses);
  if (s.kind === 'figure') return tone(`tone:fig:${refKey(s)}`, () => figureTone(s.ref, s.icon), misses);
  if (s.kind === 'words')
    return tone(
      `tone:words:${s.weight}:${s.text}`,
      async () => {
        await ensureFonts();
        const font = { family: 'sans' as const, weight: s.weight, size: 220, tracking: -0.02 };
        const lines = wrap(parseHighlight(s.text), 1e9, t => measure(t, font));
        const w = Math.max(1, Math.ceil(Math.max(...lines.map(x => x.width)) + 20));
        const h = Math.ceil((lines.length - 1) * 1.0 * font.size + (CAP + DESC) * font.size + 20);
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d')!;
        ctx.font = cssFont(font);
        if ('letterSpacing' in ctx) ctx.letterSpacing = `${font.tracking * font.size}px`;
        ctx.fillStyle = '#000000';
        lines.forEach((line, i) => ctx.fillText(line.text, 10, 10 + CAP * font.size + i * font.size));
        return canvasTone(c);
      },
      misses,
    );
  return tone(
    'tone:mark',
    async () => {
      const img = await logoImage('black', 'mark', 420, 420);
      const c = document.createElement('canvas');
      c.width = 420;
      c.height = 420;
      c.getContext('2d')!.drawImage(img, 0, 0, 420, 420);
      return canvasTone(c);
    },
    misses,
  );
}

export function dotsSpec(l: Pick<DotsLayer, 'source' | 'shape' | 'spacing' | 'dot' | 'contrast' | 'density' | 'invert'>): PatternSpec {
  return {
    ...DEFAULT_PATTERN,
    kind: l.source.kind === 'figure' ? 'figure' : 'image',
    screen: 'grid',
    spacing: Math.max(4, l.spacing),
    angle: 0,
    dot: l.dot,
    floor: 0,
    shape: l.shape === 'round' ? 'circle' : 'square',
    contrast: l.contrast,
    density: l.density,
    invert: l.invert,
    motion: { drift: 0, glitch: 0, seconds: 8 },
  };
}

function drawDotsLayer(ctx: CanvasRenderingContext2D, l: DotsLayer, misses?: Promise<void>[]) {
  const map = sourceTone(l, misses);
  if (!map) return;
  const spec = dotsSpec(l);
  const W = Math.max(1, Math.round(l.w));
  const H = Math.max(1, Math.round(l.h));
  const key = `${JSON.stringify(l.source).slice(0, 200)}|${W}x${H}|${l.shape}|${l.spacing}|${l.dot}|${l.contrast}|${l.density}|${l.invert}|${map.w}x${map.h}`;
  let dots = dotsCache.get(key);
  if (!dots) {
    /* the source keeps its shape, centred in the box */
    const k = Math.min(W / map.w, H / map.h);
    const pw = map.w * k;
    const ph = map.h * k;
    dots = patternDots(spec, W, H, 0, { map, place: { x: (W - pw) / 2, y: (H - ph) / 2, w: pw, h: ph }, within: { x: 0, y: 0, w: W, h: H } });
    if (dotsCache.size > 40) dotsCache.delete(dotsCache.keys().next().value!);
    dotsCache.set(key, dots);
  }
  ctx.save();
  ctx.scale(l.w / W, l.h / H);
  drawDots(ctx, dots, spec, { color: l.color, opacity: 1 });
  ctx.restore();
}

/* ---------- one layer, and the whole design ---------- */

/** An empty picture slot, as the editor shows it: an export leaves it out. */
function emptySlot(ctx: CanvasRenderingContext2D, w: number, h: number, radius: number) {
  ctx.save();
  roundRect(ctx, w, h, radius);
  ctx.fillStyle = 'rgba(128, 128, 128, 0.12)';
  ctx.fill();
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(160, 160, 160, 0.5)';
  ctx.translate(12, 12);
  roundRect(ctx, w - 24, h - 24, Math.max(0, radius - 12));
  ctx.stroke();
  ctx.translate(-12, -12);
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(160, 160, 160, 0.8)';
  ctx.font = `500 ${Math.round(Math.max(14, Math.min(30, w / 14)))}px 'Geist Variable', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (w > 120) ctx.fillText('Add a picture', w / 2, h / 2);
  ctx.restore();
}

/** Draw one layer in card px on ctx, `px` device pixels per card pixel. Anything not loaded yet is skipped and its loading added to `misses`. With forExport, empty slots are left out. */
export function drawLayer(ctx: CanvasRenderingContext2D, l: Layer, px = 1, misses?: Promise<void>[], forExport = false) {
  if (l.hidden || l.opacity <= 0 || l.w <= 0 || l.h <= 0) return;
  ctx.save();
  ctx.translate(l.x + l.w / 2, l.y + l.h / 2);
  if (l.rot) ctx.rotate((l.rot * Math.PI) / 180);
  ctx.translate(-l.w / 2, -l.h / 2);
  ctx.globalAlpha *= Math.max(0, Math.min(1, l.opacity));
  switch (l.kind) {
    case 'text':
      drawText(ctx, l);
      break;
    case 'shape':
      drawShape(ctx, l);
      break;
    case 'raster': {
      const img = image(`img:${l.imageId}`, () => imageOf(l.imageId), misses);
      if (img) ctx.drawImage(img, 0, 0, l.w, l.h);
      break;
    }
    case 'image': {
      const im = l.image;
      if (!im) {
        if (!forExport) emptySlot(ctx, l.w, l.h, l.radius);
        break;
      }
      const img = image(`img:${im.id}`, () => imageOf(im.id), misses);
      ctx.save();
      roundRect(ctx, l.w, l.h, l.radius);
      ctx.clip();
      if (img) {
        const r = coverRect({ x: 0, y: 0, w: l.w, h: l.h }, im);
        ctx.drawImage(img, r.x, r.y, r.w, r.h);
      } else {
        ctx.fillStyle = 'rgba(128, 128, 128, 0.18)';
        ctx.fillRect(0, 0, l.w, l.h);
      }
      ctx.restore();
      if (l.border) {
        roundRect(ctx, l.w, l.h, l.radius);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = l.border;
        ctx.stroke();
      }
      break;
    }
    case 'logo': {
      const W = l.variant === 'lockup' ? 2048 : 1024;
      const H = l.variant === 'lockup' ? Math.round(2048 / LOCKUP_RATIO) : 1024;
      const img = image(`logo:${l.color}:${l.variant}`, () => logoImage(l.color, l.variant, W, H), misses);
      if (img) ctx.drawImage(img, 0, 0, l.w, l.h);
      break;
    }
    case 'chart': {
      const mark = l.chart.kind === 'flow' ? image(`logo:${PALETTES[l.ground].logo}:mark`, () => logoImage(PALETTES[l.ground].logo, 'mark', 1024, 1024), misses) : null;
      drawChart(ctx, l.chart, { x: 0, y: 0, w: l.w, h: l.h }, PALETTES[l.ground], null, l.green, { bare: l.bare, mark });
      break;
    }
    case 'figure':
      drawFigureLayer(ctx, l, px, misses);
      break;
    case 'dots':
      drawDotsLayer(ctx, l, misses);
      break;
  }
  ctx.restore();
}

/** Draw a whole design: its colour, then every layer bottom to top. */
export function drawDoc(ctx: CanvasRenderingContext2D, doc: ProDoc, px = 1, misses?: Promise<void>[], forExport = false) {
  ctx.fillStyle = doc.background;
  ctx.fillRect(0, 0, doc.w, doc.h);
  for (const l of doc.layers) drawLayer(ctx, l, px, misses, forExport);
}

/** A design drawn whole, once everything in it has loaded. */
export async function renderDoc(doc: ProDoc, scale = 1): Promise<HTMLCanvasElement> {
  await ensureFonts();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(doc.w * scale);
  canvas.height = Math.round(doc.h * scale);
  const ctx = canvas.getContext('2d')!;
  for (let round = 0; round < 4; round++) {
    const misses: Promise<void>[] = [];
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, doc.w, doc.h);
    drawDoc(ctx, doc, scale, misses, true);
    if (!misses.length) break;
    await Promise.all(misses);
  }
  return canvas;
}

/** A design as a PNG, at its card size times `scale`. */
export async function docPng(doc: ProDoc, scale = 1): Promise<Blob> {
  return canvasPng(await renderDoc(doc, scale));
}

/** Load an SVG string as a picture (for layers made from SVG). */
export const svgPicture = (svg: string, w: number, h: number) => svgImage(svg, w, h);
