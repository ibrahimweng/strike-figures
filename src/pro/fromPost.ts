/* Turning a gallery post into a Pro design that looks the same, split into
   layers: the background (kept as a picture), the panel, the chart, the
   picture, the drawing, each block of words and the logo. Each keeps its
   own kind, so the words stay words and the chart keeps its numbers. */
import { canvasPng } from '../anim/encode';
import { facesOf, figureInLines, hasFigure } from '../social/figure';
import { addImage } from '../social/images';
import { CAP, CARD_SIZES, type CardLayout, leadingFor, PALETTES, type Rect, type TextBlock } from '../social/layout';
import { cardAssets, chartRect, drawBase, drawFigure, drawFigureDots, ensureFonts, figureClipOf, figureRect, ghostAllowed, layoutOf } from '../social/render';
import { groundOfPost, type Post, sizeOfPost, type Thread } from '../social/types';
import { type Layer, newId, type ProDoc, type TextLayer } from './model';

/** The overlap of two boxes, or null. */
export function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0.5 && h > 0.5 ? { x, y, w, h } : null;
}

const base = (name: string, r: Rect) => ({ id: newId(), name, x: r.x, y: r.y, w: r.w, h: r.h, rot: 0, opacity: 1, hidden: false, locked: false });

/** A literal * in the words, kept as one. */
const esc = (s: string) => s.replace(/\*/g, '\\*');

/** A block of words as laid out on the card, as a words layer that sets the same lines in the same place. */
/** A block of words as layers: one, or one per run of evenly spaced lines (a headline can break round a big number). */
export function textLayersOf(b: TextBlock, name: string): TextLayer[] {
  const runs: TextBlock['lines'][] = [];
  let gap: number | null = null;
  for (const [i, line] of b.lines.entries()) {
    const run = runs[runs.length - 1];
    const g = i > 0 ? line.baseline - b.lines[i - 1]!.baseline : null;
    if (!run || (g !== null && gap !== null && Math.abs(g - gap) > 2)) {
      runs.push([line]);
      gap = null;
    } else {
      run.push(line);
      if (gap === null && g !== null) gap = g;
    }
  }
  return runs.flatMap((lines, i) => {
    const t = textLayerOf({ ...b, lines }, runs.length > 1 && i > 0 ? `${name} ${i + 1}` : name);
    return t ? [t] : [];
  });
}

export function textLayerOf(b: TextBlock, name: string): TextLayer | null {
  if (!b.lines.length) return null;
  const size = b.font.size;
  const lh = b.lines.length > 1 ? b.lines[1]!.baseline - b.lines[0]!.baseline : leadingFor(size) * size;
  const widest = Math.max(...b.lines.map(l => l.line.width));
  /* a little room, so the same lines fit again however the widths round */
  const w = Math.ceil(widest + 2);
  const align = b.align ?? 'left';
  /* the layer sets its lines against its own edges: put those where the block's were */
  const x = align === 'right' ? b.x - w : align === 'center' ? b.x - w / 2 : b.x;
  const top = b.lines[0]!.baseline - CAP * size;
  const text = b.lines.map(l => l.line.segments.map(s => (s.hl && s.text.trim() ? `*${esc(s.text)}*` : esc(s.text))).join('')).join('\n');
  const h = (b.lines.length - 1) * lh + (CAP + 0.2) * size;
  return {
    ...base(name, { x, y: top, w, h }),
    kind: 'text',
    text,
    font: { ...b.font },
    color: b.color,
    hl: b.hlColor,
    align,
    leading: lh / size,
  };
}

async function rasterOf(draw: (ctx: CanvasRenderingContext2D) => void, W: number, H: number, crop: Rect, px: number, name: string): Promise<string> {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(crop.w * px));
  c.height = Math.max(1, Math.round(crop.h * px));
  const ctx = c.getContext('2d')!;
  ctx.setTransform(px, 0, 0, px, -crop.x * px, -crop.y * px);
  draw(ctx);
  void W;
  void H;
  const blob = await canvasPng(c);
  const im = await addImage(new File([blob], `${name}.png`, { type: 'image/png' }));
  return im.id;
}

const blank = (L: CardLayout): CardLayout => ({ ...L, eyebrow: null, headline: null, sub: null, big: null, details: null, number: null, risk: null });

/** A post as a Pro design with the same look, its parts as layers. */
export async function docFromPost(thread: Thread, post: Post, index: number, px = 2): Promise<ProDoc> {
  await ensureFonts();
  const L = layoutOf(thread, post, index);
  const ground = groundOfPost(thread, post);
  const size = sizeOfPost(thread, post);
  const { width: W, height: H } = CARD_SIZES[size];
  const pal = L.palette;
  const assets = await cardAssets(L, post, px);
  const listing = !!L.listing;

  /* what comes out as its own layer */
  const panel = !listing && L.panel ? L.panel : null;
  const greenPanel = L.visual === 'chart' && post.chart.panel === 'green';
  const area = chartRect(L, post);
  const freeChart = !listing && L.visual === 'chart' && !panel && !!area && ghostAllowed(L, post) && !L.hub && !L.chartGhost && !L.quietData;
  const chartOut = !listing && L.visual === 'chart' && (!!panel || freeChart);
  /* the screenshot comes out even when there is none yet: an empty slot to drop one in */
  const shot = !listing && L.frame && !L.photo ? L.frame : null;
  const card = shot && L.card ? L.card : null;
  const dotted = hasFigure(post) && post.figureStyle === 'dots';
  const lines = figureInLines(post);
  const figR = hasFigure(post) ? figureRect(L, post) : null;
  const figClip = hasFigure(post) ? figureClipOf(L, post) : null;
  const figBox = figR && figClip ? intersect(figR, figClip) : null;

  const layers: Layer[] = [];

  /* 1. the background: everything that stays where the design put it */
  const bg = { ...blank(L), panel: panel ? null : L.panel, frame: shot ? null : L.frame, bareCard: !!card, visual: chartOut ? ('none' as const) : L.visual };
  const bgAssets = { ...assets, logo: null, figTone: null, figIcon: null };
  const bgId = await rasterOf(ctx => drawBase(ctx, bg, post, bgAssets), W, H, { x: 0, y: 0, w: W, h: H }, px, 'background');
  layers.push({ ...base('Background', { x: 0, y: 0, w: W, h: H }), kind: 'raster', imageId: bgId, locked: true });

  /* 2. the panel the picture sits on */
  if (panel)
    layers.push({
      ...base('Panel', panel),
      kind: 'shape',
      shape: 'rect',
      fill: greenPanel ? null : pal.panel,
      gradient: greenPanel ? ['#60E9A1', '#10B981', '#017857'] : null,
      stroke: null,
      strokeWidth: 0,
      radius: 0,
      grid: greenPanel ? 'rgba(255, 255, 255, 0.11)' : pal.grid,
    });

  /* 3. the chart, with its numbers */
  if (chartOut) {
    const r = panel ?? area!;
    layers.push({ ...base('Chart', r), kind: 'chart', chart: structuredClone(post.chart), ground: L.card ? L.ground : ground, green: greenPanel, bare: !panel });
  }

  /* 4. a drawing in dots stays a picture: the dots are its look */
  if (dotted && figBox && (assets.figTone || assets.figIcon)) {
    const id = await rasterOf(
      ctx => {
        if (assets.figTone) drawFigureDots(ctx, L, post, assets.figTone, null);
        if (assets.figIcon && figR) drawFigure(ctx, L, assets.figIcon, figR, figClip);
      },
      W,
      H,
      figBox,
      px,
      'drawing-dots',
    );
    layers.push({ ...base('Drawing in dots', figBox), kind: 'raster', imageId: id });
  }

  /* 5. the screenshot, in its frame */
  if (shot) {
    const bleeds = shot.x <= 0 && shot.x + shot.w >= L.width;
    layers.push({
      ...base('Screenshot', shot),
      kind: 'image',
      image: post.image ? { ...post.image } : null,
      radius: bleeds ? 0 : 16,
      border: bleeds ? null : pal.text === '#0C0C0C' ? 'rgba(12, 12, 12, 0.12)' : 'rgba(255, 255, 255, 0.14)',
    });
  }

  /* 6. the white card the words sit on */
  if (card) layers.push({ ...base('Card', card), kind: 'shape', shape: 'rect', fill: '#FFFFFF', gradient: null, stroke: null, strokeWidth: 0, radius: 0, grid: null });

  /* 7. the drawing in lines */
  if (lines && figR && figBox)
    layers.push({
      ...base('Illustration', figBox),
      kind: 'figure',
      ref: structuredClone(post.figure),
      icon: post.figureIcon ? structuredClone(post.figureIcon) : null,
      ground,
      faces: facesOf(post),
      inner: { x: (figR.x - figBox.x) / figBox.w, y: (figR.y - figBox.y) / figBox.h, w: figR.w / figBox.w, h: figR.h / figBox.h },
      opacity: L.figureOpacity,
    });

  /* 8. the words */
  const words: [TextBlock | null, string][] = [
    [L.eyebrow, 'Label'],
    [L.headline, 'Headline'],
    [L.big, 'Big number'],
    [L.sub, 'Line under'],
    [L.details, 'Details'],
    [L.number, 'Post number'],
    [L.risk, 'Risk line'],
  ];
  for (const [b, name] of words) if (b) layers.push(...textLayersOf(b, name));

  /* 9. the logo */
  layers.push({ ...base('Strike logo', L.logo), kind: 'logo', variant: L.logo.kind, color: pal.logo });

  const now = Date.now();
  return {
    id: newId('d'),
    name: (post.headline.replace(/\*/g, '').trim() || 'Untitled').slice(0, 60),
    size,
    w: W,
    h: H,
    ground,
    background: L.photo ? '#0C0C0C' : PALETTES[ground].ground,
    layers,
    from: { postId: post.id },
    created: now,
    updated: now,
  };
}

/** An empty design of a card size, on a ground. */
export function blankDoc(size: ProDoc['size'], ground: ProDoc['ground']): ProDoc {
  const { width, height } = CARD_SIZES[size];
  const now = Date.now();
  return { id: newId('d'), name: 'Untitled', size, w: width, h: height, ground, background: PALETTES[ground].ground, layers: [], from: null, created: now, updated: now };
}
