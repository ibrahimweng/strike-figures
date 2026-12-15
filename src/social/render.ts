/* Drawing cards on a canvas, from the one layout (layout.ts), for the
   preview and for every export: PNG, MP4 and GIF. */
import pixelFont from '../../skill/assets/fonts/geist-pixel/GeistPixel-Square.woff2?url';
import { FPS } from '../anim/motion';
import { SQUARE_HALF, squareDotAt } from '../engine/square';
import { drawDots } from '../pattern/draw';
import type { ToneMap } from '../pattern/field';
import { patternDots } from '../pattern/halftone';
import { DEFAULT_PATTERN, inkOf, patternMoves } from '../pattern/spec';
import { figureTone, figureToneBox, toneFor } from '../pattern/sources';
import { countUp, drawChart, growth } from './chartDraw';
import { canvasPng, encodeGif, encodeVideo, type FrameSource, svgImage } from '../anim/encode';
import type { Scene } from '../model/types';
import { cardScene, contentBox, drawnBox, facesOf, figureInLines, figureSvg, hasFigure, hasIcon, iconOnlySvg, postFigure, loopFrames, loopSeconds as motionSeconds, postScene, resolveFigure, withoutLabels } from './figure';
import { ClipReader, clipTimeAt, encodeWithSound, MISSING_CLIP, type Clip } from './clips';
import { clipFile, coverRect, imageOf } from './images';
import { CARD_SIZES, CAP, posterScale, type CardLayout, type CardSpec, fitFigure, type FontSpec, GRID, layoutCard, type Measure, PALETTES, type Rect, type TextBlock, type PostGround } from './layout';
import type { ChartKind } from './chart';
import { CORNERS, type Corner, innerCorner } from './listing';
import { dotMask, type DotMask, drawLogoDots } from './listingDraw';
import { logoImage, wordmarkImage } from './logos';
import { designedPlace, placeIssues } from './place';
import { type FigurePlace, groundOfPost, isSingle, type Post, riskOfPost, sizeOfPost, type Thread } from './types';

const FAMILY = {
  sans: '"Geist Variable", ui-sans-serif, system-ui, sans-serif',
  mono: '"Geist Mono Variable", ui-monospace, "SF Mono", Menlo, monospace',
  pixel: '"Geist Pixel Square", "Geist Variable", ui-sans-serif, sans-serif',
};

export const cssFont = (f: FontSpec) => `${f.weight} ${f.size}px ${FAMILY[f.family]}`;

let fontsReady: Promise<void> | null = null;

/** Geist, loaded before anything is measured or drawn. */
export function ensureFonts(): Promise<void> {
  fontsReady ??= (async () => {
    /* Geist Pixel Square, for big numbers on posters, comes with the skill */
    try {
      if (![...document.fonts].some(f => f.family.replace(/"/g, '') === 'Geist Pixel Square')) document.fonts.add(await new FontFace('Geist Pixel Square', `url(${pixelFont})`).load());
    } catch {
      /* falls back to Geist */
    }
    await Promise.all(['400 64px "Geist Variable"', '500 64px "Geist Variable"', '400 64px "Geist Mono Variable"', '500 64px "Geist Mono Variable"'].map(f => document.fonts.load(f)));
    /* widths measured before Geist arrived were the fallback font's */
    widths.clear();
  })().then(
    () => undefined,
    () => undefined,
  );
  return fontsReady;
}

function setFont(ctx: CanvasRenderingContext2D, f: FontSpec) {
  ctx.font = cssFont(f);
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(f.tracking * f.size).toFixed(2)}px`;
}

let measurer: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();

/** Text widths from a canvas, shared by the preview and the exports. */
export const measure: Measure = (text, font) => {
  const key = `${font.family}|${font.weight}|${font.size}|${font.tracking}|${text}`;
  let w = widths.get(key);
  if (w === undefined) {
    measurer ??= document.createElement('canvas').getContext('2d')!;
    setFont(measurer, font);
    w = measurer.measureText(text).width;
    if (widths.size > 20000) widths.clear();
    widths.set(key, w);
  }
  return w;
};

/** What a post's card says and how it looks. */
export function specOf(thread: Thread, post: Post, index: number): CardSpec {
  const n = thread.posts.length;
  const im = post.image;
  return {
    size: sizeOfPost(thread, post),
    ground: groundOfPost(thread, post),
    side: post.side,
    visual: post.visual,
    aspect: post.visual === 'screenshot' && im ? im.w / im.h : null,
    logo: post.logo,
    eyebrow: post.eyebrow,
    headline: post.headline,
    sub: post.sub,
    number: !isSingle(thread) && thread.numberCards && n > 1 ? `${index + 1}/${n}` : null,
    risk: riskOfPost(thread, post, index),
    layout: post.layout,
    pixel: post.chart.pixel,
    details: post.details,
    featured: hasFigure(post) && hasIcon(postFigure(post)),
    /* diagrams that spread out run off the card's edges on a poster */
    bleed: post.visual === 'chart' && ['network', 'burst', 'layers', 'timeline'].includes(post.chart.kind),
    cross: post.cross?.[sizeOfPost(thread, post)] ?? null,
    corner: post.corner ?? 'tl',
    panels: post.panels ?? true,
  };
}

export const layoutOf = (thread: Thread, post: Post, index: number) => layoutCard(specOf(thread, post, index), measure);

/* ---------- drawing ---------- */

function drawBlock(ctx: CanvasRenderingContext2D, b: TextBlock | null) {
  if (!b) return;
  setFont(ctx, b.font);
  ctx.textBaseline = 'alphabetic';
  for (const { baseline, line } of b.lines) {
    /* right and centred lines start where their width puts them; canvas adds letter spacing after the last character too, so take that back */
    const x0 = b.align === 'right' ? b.x - line.width - b.font.tracking * b.font.size : b.align === 'center' ? b.x - line.width / 2 - (b.font.tracking * b.font.size) / 2 : b.x;
    ctx.textAlign = 'left';
    for (const seg of line.segments) {
      if (!seg.text.trim()) continue;
      ctx.fillStyle = seg.hl ? b.hlColor : b.color;
      ctx.fillText(seg.text, x0 + seg.x, baseline);
    }
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

function roundRect(ctx: CanvasRenderingContext2D, r: Rect, radius: number) {
  const k = Math.min(radius, r.w / 2, r.h / 2);
  ctx.beginPath();
  ctx.moveTo(r.x + k, r.y);
  ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, k);
  ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, k);
  ctx.arcTo(r.x, r.y + r.h, r.x, r.y, k);
  ctx.arcTo(r.x, r.y, r.x + r.w, r.y, k);
  ctx.closePath();
}

/** The pictures a card needs, loaded: the logo, an uploaded screenshot or photo, and the still figure. */
export interface CardAssets {
  logo: HTMLImageElement | null;
  /** the photo or screenshot: a picture, or a clip's frame while it moves */
  picture: CanvasImageSource | null;
  /** the illustration as tone, when it is drawn in dots */
  figTone: ToneMap | null;
  /** its icon alone, crisp over the dots */
  figIcon: HTMLImageElement | null;
  /** the pattern's picture, read as tone */
  tone: ToneMap | null;
  /** the Strike mark, from the logo files, for a diagram that shows Strike (the flow's hub): never redrawn */
  mark: HTMLImageElement | null;
  /** the card layout's photo underneath (a clip's frame while it moves) */
  backdrop: CanvasImageSource | null;
  /** STRIKE under the mark (a listing) */
  wordmark?: HTMLImageElement | null;
  /** a listing's company logo, read for its dots */
  dots?: DotMask | null;
}

/** Load what a card draws, at `px` device pixels per card pixel. */
export async function cardAssets(L: CardLayout, post: Post, px: number): Promise<CardAssets> {
  const [logo, picture, tone] = await Promise.all([
    logoImage(L.palette.logo, L.logo.kind, L.logo.w * px, L.logo.h * px).catch(() => null),
    (L.visual === 'screenshot' || L.visual === 'photo' || !!L.listing?.panels) && post.image ? imageOf(post.image.id) : Promise.resolve(null),
    post.pattern ? toneFor(post.pattern).catch(() => null) : Promise.resolve(null),
  ]);
  const dotted = hasFigure(post) && post.figureStyle === 'dots';
  const figTone = dotted ? await figureTone(post.figure, post.figureIcon).catch(() => null) : null;
  let figIcon: HTMLImageElement | null = null;
  const sc = dotted ? postFigure(post) : null;
  const r = sc ? figureRect(L, post) : null;
  const svg = sc && r ? iconOnlySvg(sc, L.ground) : null;
  if (svg && r) figIcon = await svgImage(svg, Math.max(1, Math.round(r.w * px)), Math.max(1, Math.round(r.h * px))).catch(() => null);
  const mark = L.visual === 'chart' && post.chart.kind === 'flow' ? await logoImage(L.palette.logo, 'mark', 128 * px, 128 * px).catch(() => null) : null;
  const backdrop = L.backdrop && post.backdrop ? await imageOf(post.backdrop.id) : null;
  const wordmark = L.wordmark ? await wordmarkImage(L.palette.logo, L.wordmark.w * px, L.wordmark.h * px).catch(() => null) : null;
  const dots = L.listing ? await dotMask(post.figureIcon) : null;
  return { logo, picture, tone, figTone, figIcon, mark, backdrop, wordmark, dots };
}

/** What a pattern keeps clear of: the words, the number, the risk line and the logo with its clear space. */
export function clearRects(L: CardLayout): Rect[] {
  const out: Rect[] = [];
  for (const b of [L.eyebrow, L.headline, L.sub, L.number, L.risk]) {
    if (!b) continue;
    for (const l of b.lines) {
      const w = l.line.width;
      const x = b.align === 'right' ? b.x - w : b.x;
      out.push({ x, y: l.baseline - CAP * b.font.size, w, h: 0.95 * b.font.size });
    }
  }
  const g = L.logo;
  out.push({ x: g.x - g.clear, y: g.y - g.clear, w: g.w + 2 * g.clear, h: g.h + 2 * g.clear });
  return out;
}

/** The pattern behind a card at moment t. */
export function drawPostPattern(ctx: CanvasRenderingContext2D, L: CardLayout, post: Post, tone: ToneMap | null, t: number) {
  const p = post.pattern;
  /* a pattern goes behind words alone: with a picture it is noise */
  if (!p || post.visual !== 'none') return;
  const ink = inkOf(p, L.photo ? 'green' : L.ground);
  const dots = patternDots(p, L.width, L.height, t, { map: tone, clear: post.patternClear ? { rects: clearRects(L), amount: 0.94, pad: 2 * GRID } : null });
  drawDots(ctx, dots, p, ink);
}

/** Whether the card itself moves (a moving pattern, a chart growing in), apart from its figure. */
export const baseMoves = (post: Post) => post.animated && ((hasFigure(post) && post.figureStyle === 'dots') || post.visual === 'chart' || post.layout === 'hero' || (post.layout === 'quiet' && (post.visual === 'none' || post.visual === 'photo')) || (!!post.pattern && patternMoves(post.pattern)) || clipsOf(post).length > 0);

/** Everything on the card but the figure, in card pixels (scale the context first for other sizes). `t`: the moment in a moving card's loop; null for the still card. */
export function drawBase(ctx: CanvasRenderingContext2D, L: CardLayout, post: Post, assets: CardAssets, t: number | null = null) {
  if (L.listing) return drawListing(ctx, L, post, assets);
  const pal = L.palette;
  /* the ground: flat, or the poster gradient (the card layout's words have their own palette, on a white card) */
  const gp = L.photo ? pal : PALETTES[L.ground];
  if (gp.gradient) {
    const g = ctx.createLinearGradient(0, 0, 0, L.height);
    gp.gradient.forEach((c, i) => g.addColorStop(i / (gp.gradient!.length - 1), c));
    ctx.fillStyle = g;
  } else ctx.fillStyle = gp.ground;
  ctx.fillRect(0, 0, L.width, L.height);

  /* a photo fills the card, toned so the words read: darker overall, darker still behind the words and the logo */
  if (L.photo) {
    const im = post.image;
    if (assets.picture && im) {
      const r = coverRect({ x: 0, y: 0, w: L.width, h: L.height }, im);
      ctx.save();
      if ('filter' in ctx) ctx.filter = 'saturate(0.85)';
      ctx.drawImage(assets.picture, r.x, r.y, r.w, r.h);
      ctx.restore();
    } else drawMissing(ctx, { x: 0, y: 0, w: L.width, h: L.height }, pal, 'Add a photo', L.logo.y > L.height * 0.3 && L.logo.y < L.height * 0.7 ? L.height * 0.22 : undefined);
    ctx.fillStyle = 'rgba(12, 12, 12, 0.22)';
    ctx.fillRect(0, 0, L.width, L.height);
    const top = ctx.createLinearGradient(0, 0, 0, L.height * 0.62);
    top.addColorStop(0, 'rgba(12, 12, 12, 0.72)');
    top.addColorStop(1, 'rgba(12, 12, 12, 0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, L.width, L.height * 0.62);
    const foot = ctx.createLinearGradient(0, L.height * 0.7, 0, L.height);
    foot.addColorStop(0, 'rgba(12, 12, 12, 0)');
    foot.addColorStop(1, 'rgba(12, 12, 12, 0.6)');
    ctx.fillStyle = foot;
    ctx.fillRect(0, L.height * 0.7, L.width, L.height * 0.3);
  }

  /* a dot pattern behind everything else */
  drawPostPattern(ctx, L, post, assets.tone, t ?? 0);

  /* the illustration's panel, with the grid drawn faintly inside */
  const p = L.panel;
  const greenPanel = L.visual === 'chart' && post.chart.panel === 'green';
  if (p) {
    if (greenPanel) {
      const g = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
      ['#60E9A1', '#10B981', '#017857'].forEach((c, i) => g.addColorStop(i / 2, c));
      ctx.fillStyle = g;
    } else ctx.fillStyle = pal.panel;
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(p.x, p.y, p.w, p.h);
    ctx.clip();
    ctx.strokeStyle = greenPanel ? 'rgba(255, 255, 255, 0.11)' : pal.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = p.x; x <= p.x + p.w + 0.1; x += GRID) {
      const cx = Math.min(Math.max(x, p.x + 0.5), p.x + p.w - 0.5);
      ctx.moveTo(cx, p.y);
      ctx.lineTo(cx, p.y + p.h);
    }
    for (let y = p.y; y <= p.y + p.h + 0.1; y += GRID) {
      const cy = Math.min(Math.max(y, p.y + 0.5), p.y + p.h - 0.5);
      ctx.moveTo(p.x, cy);
      ctx.lineTo(p.x + p.w, cy);
    }
    ctx.stroke();
    ctx.restore();
    if (L.visual === 'chart') drawChart(ctx, post.chart, p, L.card ? PALETTES[L.ground] : pal, t, greenPanel, { mark: assets.mark });
  }
  /* a chart with no panel: behind the hero's number, or the split layout's rays */
  const area = chartRect(L, post);
  if (L.visual === 'chart' && area && ghostAllowed(L, post)) {
    /* on a header the chart keeps to its own part, clear of the words beside it, until it is moved */
    const header = !!L.quietData;
    const keep = header && !placeOf(L, post);
    if (keep) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(area.x - GRID / 2, 0, L.width, L.height);
      ctx.clip();
    }
    drawChart(ctx, post.chart, area, gp, t, false, { noText: header, mark: assets.mark, ghost: L.chartGhost, hub: L.hub, bare: true, hubGap: L.logo.h / 2 + L.logo.clear, margin: area.x <= 0 || area.x + area.w >= L.width ? posterScale(L.width, L.height).side : 0 });
    if (keep) ctx.restore();
  }

  /* an illustration in dots */
  if (assets.figTone) drawFigureDots(ctx, L, post, assets.figTone, t);
  if (assets.figIcon) {
    const r = figureRect(L, post);
    if (r) drawFigure(ctx, L, assets.figIcon, r, figureClipOf(L, post));
  }

  /* the card layout's photo underneath, toned down, with a quiet halftone screen down the strip beside the card */
  if (L.backdrop) {
    const b = L.backdrop;
    const im = post.backdrop;
    if (assets.backdrop && im) {
      const r = coverRect(b, im);
      ctx.save();
      ctx.beginPath();
      ctx.rect(b.x, b.y, b.w, b.h);
      ctx.clip();
      if ('filter' in ctx) ctx.filter = 'saturate(0.8)';
      ctx.drawImage(assets.backdrop, r.x, r.y, r.w, r.h);
      ctx.restore();
      ctx.fillStyle = 'rgba(12, 12, 12, 0.16)';
      ctx.fillRect(b.x, b.y, b.w, b.h);
    } else if (L.card) {
      /* where it goes, until one is added: the part that shows below the card */
      const below = L.card.y + L.card.h;
      drawMissing(ctx, b, gp, L.height - below > 120 ? 'Add a photo' : '', L.height - below > 120 ? (below + L.height) / 2 : undefined, { x: 0, w: L.card.x + L.card.w });
    }
  }
  if (L.screen) drawScreen(ctx, L.screen, L.height);

  /* a screenshot, at true colors, in a frame that hugs it */
  if (L.frame) {
    const f = L.frame;
    /* edge to edge: no corners, no hairline */
    const bleeds = f.x <= 0 && f.x + f.w >= L.width;
    const radius = bleeds ? 0 : 16;
    const im = post.image;
    ctx.save();
    roundRect(ctx, f, radius);
    ctx.clip();
    if (assets.picture && im) {
      ctx.fillStyle = pal.panel;
      ctx.fillRect(f.x, f.y, f.w, f.h);
      const r = coverRect(f, im);
      ctx.drawImage(assets.picture, r.x, r.y, r.w, r.h);
    } else drawMissing(ctx, f, L.card ? gp : pal, 'Add a screenshot', undefined, L.card ? { x: L.card.x + L.card.w, w: f.x + f.w - (L.card.x + L.card.w) } : undefined);
    ctx.restore();
    if (!bleeds) {
    roundRect(ctx, { x: f.x + 0.75, y: f.y + 0.75, w: f.w - 1.5, h: f.h - 1.5 }, radius);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = pal.text === '#0C0C0C' ? 'rgba(12, 12, 12, 0.12)' : 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();
    }
  }

  /* the white card the words sit on */
  if (L.card && !L.bareCard) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(L.card.x, L.card.y, L.card.w, L.card.h);
  }

  drawBlock(ctx, L.eyebrow);
  drawBlock(ctx, L.headline);
  /* the hero's number counts up when the card moves */
  if (L.big && t !== null && post.layout === 'hero') {
    const k = growth(t);
    drawBlock(ctx, { ...L.big, lines: L.big.lines.map(l => ({ ...l, line: { ...l.line, segments: [{ text: countUp(l.line.text, k), hl: false, x: 0 }] } })) });
  } else drawBlock(ctx, L.big);
  drawBlock(ctx, L.sub);

  if (assets.logo) ctx.drawImage(assets.logo, L.logo.x, L.logo.y, L.logo.w, L.logo.h);
  if (L.band) {
    ctx.fillStyle = L.palette.panel;
    roundRect(ctx, L.band, 8);
    ctx.fill();
  }
  drawBlock(ctx, L.details);
  drawBlock(ctx, L.number);
  drawBlock(ctx, L.risk);
}

/** The gray of a listing's bars (the background line gray), and of its company logo in dots, quieter still. */
export const LISTING_BAR = '#3E3E44';
export const LISTING_DOTS = '#2B2B30';

/** A listing's panel: its edges run straight to the card's, only the corner at the cross is rounded. */
function panelPath(ctx: CanvasRenderingContext2D, r: Rect, round: Corner, radius: number) {
  const k = Math.min(radius, r.w / 2, r.h / 2);
  const [x0, y0, x1, y1] = [r.x, r.y, r.x + r.w, r.y + r.h];
  const at = (c: Corner) => (round === c ? k : 0);
  ctx.beginPath();
  ctx.moveTo(x0 + at('tl'), y0);
  ctx.lineTo(x1 - at('tr'), y0);
  if (at('tr')) ctx.arcTo(x1, y0, x1, y0 + k, k);
  ctx.lineTo(x1, y1 - at('br'));
  if (at('br')) ctx.arcTo(x1, y1, x1 - k, y1, k);
  ctx.lineTo(x0 + at('bl'), y1);
  if (at('bl')) ctx.arcTo(x0, y1, x0, y1 - k, k);
  ctx.lineTo(x0, y0 + at('tl'));
  if (at('tl')) ctx.arcTo(x0, y0, x0 + k, y0, k);
  ctx.closePath();
}

/** A listing: the bars and panels, the trading screen kept to the cross, the company's logo in dots, the words and Strike's logo. */
function drawListing(ctx: CanvasRenderingContext2D, L: CardLayout, post: Post, a: CardAssets) {
  const P = L.listing!;
  const pal = L.palette;
  ctx.fillStyle = P.panels ? LISTING_BAR : pal.ground;
  ctx.fillRect(0, 0, L.width, L.height);
  const cells = P.cells;
  const inPanel = (k: Corner, draw: () => void) => {
    ctx.save();
    if (cells) {
      panelPath(ctx, cells[k], innerCorner(k), P.radius);
      ctx.clip();
    }
    draw();
    ctx.restore();
  };
  if (cells)
    for (const k of CORNERS) {
      panelPath(ctx, cells[k], innerCorner(k), P.radius);
      ctx.fillStyle = pal.ground;
      ctx.fill();
    }

  /* the company's logo in dots, cut by its panel or by the card's edges */
  if (a.dots) {
    const m = a.dots;
    if (P.at) inPanel(P.at.dots, () => drawLogoDots(ctx, m, P.dots, LISTING_DOTS));
    else drawLogoDots(ctx, m, P.dots, LISTING_DOTS);
  }

  /* the trading screen fills its panel, shown from the side at the cross */
  if (P.at && L.frame) {
    const f = L.frame;
    const im = post.image;
    inPanel(P.at.shot, () => {
      if (a.picture && im) {
        const r = coverRect(f, { ...im, fx: P.mirror ? 1 - im.fx : im.fx });
        ctx.drawImage(a.picture, r.x, r.y, r.w, r.h);
      } else drawMissing(ctx, f, pal, f.w > 320 ? 'Add a screenshot' : 'Add one');
    });
  }

  drawBlock(ctx, L.eyebrow);
  drawBlock(ctx, L.headline);
  drawBlock(ctx, L.sub);
  if (a.logo) ctx.drawImage(a.logo, L.logo.x, L.logo.y, L.logo.w, L.logo.h);
  if (a.wordmark && L.wordmark) ctx.drawImage(a.wordmark, L.wordmark.x, L.wordmark.y, L.wordmark.w, L.wordmark.h);
  drawBlock(ctx, L.number);
  drawBlock(ctx, L.risk);
}

/** A quiet halftone screen: light square dots on a square grid, largest at the top, fading out two thirds of the way down. */
function drawScreen(ctx: CanvasRenderingContext2D, r: Rect, H: number) {
  const step = Math.max(18, Math.round(H / 58));
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  ctx.fillStyle = '#FFFFFF';
  for (let y = r.y + step / 2; y < r.y + r.h; y += step) {
    const k = 1 - (y - r.y) / (r.h * 0.72);
    if (k <= 0) break;
    ctx.globalAlpha = 0.07 + 0.16 * k;
    const half = step * (0.16 + 0.2 * k) * SQUARE_HALF;
    ctx.beginPath();
    for (let x = r.x + step / 2; x < r.x + r.w; x += step) squareDotAt(ctx, x, y, half);
    ctx.fill();
  }
  ctx.restore();
}

/** Where a picture will go, until one is added. */
function drawMissing(ctx: CanvasRenderingContext2D, r: Rect, pal: CardLayout['palette'], label: string, labelY?: number, visible?: { x: number; w: number }) {
  ctx.fillStyle = pal.panel;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.save();
  ctx.setLineDash([10, 8]);
  ctx.strokeStyle = pal.grid === 'rgba(255, 255, 255, 0)' ? 'rgba(255, 255, 255, 0.25)' : pal.muted;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 2;
  ctx.strokeRect(r.x + 12, r.y + 12, r.w - 24, r.h - 24);
  ctx.restore();
  setFont(ctx, { family: 'sans', weight: 500, size: 30, tracking: -0.01 });
  ctx.fillStyle = pal.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, visible && visible.w > 200 ? visible.x + visible.w / 2 : r.x + r.w / 2, labelY ?? r.y + r.h / 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

/** The illustration redrawn as halftone dots, in the place the line drawing would take: dark parts as large dots. */
export function drawFigureDots(ctx: CanvasRenderingContext2D, L: CardLayout, post: Post, tone: ToneMap, t: number | null) {
  const src = postFigure(post);
  const r = src ? figureRect(L, post) : null;
  const clip = figureClipOf(L, post);
  if (!src || !r || !clip) return;
  const b = figureToneBox(src);
  const kx = r.w / src.artboard.width;
  const ky = r.h / src.artboard.height;
  const place = { x: r.x + b.x * kx, y: r.y + b.y * ky, w: b.w * kx, h: b.h * ky };
  const spacing = Math.max(8, Math.round(Math.min(L.width, L.height) / 105));
  const spec = { ...DEFAULT_PATTERN, kind: 'figure' as const, screen: 'grid' as const, spacing, dot: 1.05, contrast: 0.35, density: 0.1, motion: { drift: 0, glitch: post.animated && t !== null ? 0.35 : 0, seconds: loopOfPost(post, L.ground) } };
  const light = L.palette.text === '#0C0C0C';
  const ink = { color: L.palette.gradient ? '#FFFFFF' : light ? '#16171A' : '#D0D6E0', opacity: L.figureOpacity };
  const dots = patternDots(spec, L.width, L.height, t ?? 0, { map: tone, place, within: clip });
  drawDots(ctx, dots, spec, ink);
}

/** The figure as the layout places it: its scene, its whole-artboard rect on the card, and the box it is framed by. */
function laidOut(L: CardLayout, post: Post): { src: Scene; r: Rect } | null {
  if (!L.figureArea || !hasFigure(post)) return null;
  const raw = resolveFigure(post.figure);
  /* on the ground (corner figures, posters) the labels are dropped, so they don't count toward its size */
  const src = raw && facesOf(post) === 'ground' ? withoutLabels(raw) : raw;
  /* a corner figure may grow larger: it is meant to run off the card */
  return src ? { src, r: fitFigure(L.figureArea, contentBox(src), src.artboard, L.figureMax ?? (L.visual === 'corner' ? 6 : undefined)) } : null;
}

/** Where the post's picture was moved to at this card's size, if it was. */
export const placeOf = (L: CardLayout, post: Post): FigurePlace | null => (L.size && post.figurePlace?.[L.size]) || null;

/** Where the picture goes: where it was moved to, else where its design puts it (the coin designs draw it large), else null (the layout's own fit). */
export const effectivePlace = (L: CardLayout, post: Post): FigurePlace | null => placeOf(L, post) ?? designedPlace(post, L.size);

/** Behind a big number only a quiet chart may sit, as hairlines with no words: the number is the main thing. */
export const GHOST_KINDS: ChartKind[] = ['bars', 'histogram', 'line', 'area'];
export const ghostAllowed = (L: CardLayout, post: Post) => !L.chartGhost || GHOST_KINDS.includes(post.chart.kind);

/** A chart on a poster that may move: not the rays drawn round the logo (the split layout), which belong where they are, nor the hairlines behind a big number, which nothing may cover. */
const movableChart = (L: CardLayout) => L.visual === 'chart' && !!L.chartArea && !L.hub && !L.chartGhost;

/** Where a poster's chart is drawn: its area, moved and scaled by its place. */
export function chartRect(L: CardLayout, post: Post): Rect | null {
  const a = L.chartArea;
  if (!a) return null;
  const place = movableChart(L) ? placeOf(L, post) : null;
  if (!place) return a;
  const w = a.w * place.k;
  const h = a.h * place.k;
  return { x: place.cx * L.width - w / 2, y: place.cy * L.height - h / 2, w, h };
}

/** Where a post's figure is drawn on its card (its whole artboard; the clip trims it): where the layout puts it, its design's place, or where it was moved to. */
export function figureRect(L: CardLayout, post: Post): Rect | null {
  const lo = laidOut(L, post);
  if (!lo) return null;
  const place = effectivePlace(L, post);
  if (!place) return lo.r;
  const b = contentBox(lo.src);
  const s = (lo.r.w / lo.src.artboard.width) * place.k;
  return { x: place.cx * L.width - ((b.minX + b.maxX) / 2) * s, y: place.cy * L.height - ((b.minY + b.maxY) / 2) * s, w: lo.src.artboard.width * s, h: lo.src.artboard.height * s };
}

/** What the drawing draws, on the card (card px): the box to move, scale and line up. */
export function figureBox(L: CardLayout, post: Post): Rect | null {
  const lo = laidOut(L, post);
  const r = figureRect(L, post);
  if (!lo || !r) return null;
  const b = drawnBox(lo.src);
  const s = r.w / lo.src.artboard.width;
  return { x: r.x + b.minX * s, y: r.y + b.minY * s, w: (b.maxX - b.minX) * s, h: (b.maxY - b.minY) * s };
}

/** The picture that can be moved and scaled on this card, and its box: a drawing, or a poster's chart. */
export function pictureBox(L: CardLayout, post: Post): Rect | null {
  if (laidOut(L, post)) return figureBox(L, post);
  return movableChart(L) ? chartRect(L, post) : null;
}

/** The place that draws the picture in `box` (card px, the shape of pictureBox): what a move or a scale saves. */
export function placeForBox(L: CardLayout, post: Post, box: Rect): FigurePlace | null {
  const lo = laidOut(L, post);
  if (!lo) {
    const a = L.chartArea;
    if (!a || !movableChart(L)) return null;
    return { cx: (box.x + box.w / 2) / L.width, cy: (box.y + box.h / 2) / L.height, k: box.w / Math.max(1e-6, a.w) };
  }
  const d = drawnBox(lo.src);
  const c = contentBox(lo.src);
  const s = box.w / Math.max(1e-6, d.maxX - d.minX);
  const x = box.x - d.minX * s;
  const y = box.y - d.minY * s;
  const s0 = lo.r.w / lo.src.artboard.width;
  return { cx: (x + ((c.minX + c.maxX) / 2) * s) / L.width, cy: (y + ((c.minY + c.maxY) / 2) * s) / L.height, k: s / s0 };
}

/** What the drawing is clipped to: the layout's own area, or the whole card once it has a place of its own. */
export function figureClipOf(L: CardLayout, post: Post): Rect | null {
  if (!L.figureClip) return null;
  return effectivePlace(L, post) ? { x: 0, y: 0, w: L.width, h: L.height } : L.figureClip;
}

/** A drawing moved over the words never hides them: they are painted again on top of it. */
export function wordsOverFigure(ctx: CanvasRenderingContext2D, L: CardLayout, post: Post) {
  if (!effectivePlace(L, post)) return;
  const box = figureBox(L, post);
  if (!box || !placeIssues(L, box).words) return;
  for (const b of [L.eyebrow, L.headline, L.sub, L.number]) drawBlock(ctx, b);
}

/** Draw a figure image, clipped to its place and set back as far as the layout asks. */
export function drawFigure(ctx: CanvasRenderingContext2D, L: CardLayout, img: CanvasImageSource, r: Rect, clip: Rect | null = L.figureClip) {
  const c = clip;
  if (!c) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(c.x, c.y, c.w, c.h);
  ctx.clip();
  ctx.globalAlpha = L.figureOpacity;
  ctx.drawImage(img, r.x, r.y, r.w, r.h);
  ctx.restore();
}

/** The figure at moment t, rasterized at the size it will be drawn. */
export async function figureImage(sc: Scene, t: number, w: number, h: number, idPrefix = 'tc'): Promise<HTMLImageElement> {
  return svgImage(figureSvg(sc, t, idPrefix), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

/* The still picture of a figure on a ground, as SVG and as images at the sizes asked for, kept for a while: typing in a post redraws its card often, and its figure needn't be redrawn each time. */
const ids = new WeakMap<Scene, number>();
let nextId = 1;
const sceneId = (sc: Scene) => {
  let id = ids.get(sc);
  if (!id) ids.set(sc, (id = nextId++));
  return id;
};
const stills = new Map<string, string>();
const images = new Map<string, Promise<HTMLImageElement>>();
const remember = <T,>(m: Map<string, T>, key: string, make: () => T, max: number): T => {
  let v = m.get(key);
  if (v === undefined) {
    v = make();
    if (m.size >= max) m.delete(m.keys().next().value!);
  } else m.delete(key);
  m.set(key, v);
  return v;
};

/** The still SVG of a figure as it sits on a card of this ground. */
export const stillSvg = (src: Scene, ground: PostGround, faces: 'panel' | 'ground' = 'panel') =>
  remember(stills, `${sceneId(src)}|${ground}|${faces}`, () => figureSvg(cardScene(src, ground, { animated: false, duration: null }, faces), 0, 'ts'), 24);

/** The still figure as an image w×h px. */
export function stillImage(src: Scene, ground: PostGround, w: number, h: number, faces: 'panel' | 'ground' = 'panel'): Promise<HTMLImageElement> {
  const W = Math.max(1, Math.round(w));
  const H = Math.max(1, Math.round(h));
  const key = `${sceneId(src)}|${ground}|${faces}|${W}x${H}`;
  const p = remember(images, key, () => svgImage(stillSvg(src, ground, faces), W, H), 48);
  p.catch(() => images.delete(key));
  return p;
}

/** Draw a whole still card onto ctx (already scaled to card pixels), `px` device pixels per card pixel. */
export async function paintCard(ctx: CanvasRenderingContext2D, L: CardLayout, post: Post, ground: PostGround, px: number, opts: { figure?: boolean; isLive?: () => boolean } = {}) {
  const assets = await cardAssets(L, post, px);
  const src = figureInLines(post) ? postFigure(post) : null;
  const r = src ? figureRect(L, post) : null;
  const fig = opts.figure !== false && src && r ? await stillImage(src, ground, r.w * px, r.h * px, facesOf(post)).catch(() => null) : null;
  if (opts.isLive && !opts.isLive()) return;
  drawBase(ctx, L, post, assets);
  if (fig && r) {
    drawFigure(ctx, L, fig, r, figureClipOf(L, post));
    wordsOverFigure(ctx, L, post);
  }
}

/** A whole card on a new canvas: the still picture (frame 0). */
export async function renderCard(thread: Thread, post: Post, index: number, scale = 1): Promise<{ canvas: HTMLCanvasElement; layout: CardLayout }> {
  await ensureFonts();
  const L = layoutOf(thread, post, index);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(L.width * scale);
  canvas.height = Math.round(L.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  await paintCard(ctx, L, post, groundOfPost(thread, post), scale);
  return { canvas, layout: L };
}

export async function cardPng(thread: Thread, post: Post, index: number): Promise<Blob> {
  const { canvas } = await renderCard(thread, post, index, 1);
  return canvasPng(canvas);
}

/** The clips a card shows, and where: on its picture (a photo, a screenshot, a listing's screen) and under a card layout's screenshot. */
export function clipsOf(post: Post): { slot: 'picture' | 'backdrop'; clip: Clip }[] {
  const out: { slot: 'picture' | 'backdrop'; clip: Clip }[] = [];
  const pic = post.image?.clip;
  if (pic && (post.visual === 'photo' || post.visual === 'screenshot' || (post.layout === 'listing' && (post.panels ?? true)))) out.push({ slot: 'picture', clip: pic });
  const back = post.backdrop?.clip;
  if (back && post.layout === 'card' && post.visual === 'screenshot') out.push({ slot: 'backdrop', clip: back });
  return out;
}

/** The clip whose sound goes into the post's video: the picture's, else the one underneath; none when muted or silent. */
export function soundOf(post: Post): Clip | null {
  return clipsOf(post).find(c => c.clip.sound && !c.clip.muted)?.clip ?? null;
}

/** Whether a post moves at all when it's set to Animated. */
export const canMove = (post: Post) => hasFigure(post) || post.visual === 'chart' || post.layout === 'hero' || post.layout === 'quiet' || (!!post.pattern && patternMoves(post.pattern)) || clipsOf(post).length > 0;
/** Whether a post downloads as video. */
export const isMoving = (post: Post) => post.animated && canMove(post);

/** Seconds in one loop of a moving card: a clip's part when it has one, the figure's loop, else the post's, the pattern's or six. */
export function loopOfPost(post: Post, ground: PostGround): number {
  const clip = post.animated ? clipsOf(post)[0]?.clip : undefined;
  if (clip) return Math.max(0.1, clip.end - clip.start);
  const sc = post.animated && hasFigure(post) ? postScene(post, ground, true) : null;
  if (sc) return motionSeconds(sc);
  return post.duration ?? (post.pattern && patternMoves(post.pattern) ? post.pattern.motion.seconds : 6);
}

/** The card, moving: the figure redrawn each frame, and the rest too when it moves (a pattern, a chart growing in). */
export async function cardFrames(thread: Thread, post: Post, index: number, scale: number, fps: number): Promise<FrameSource> {
  await ensureFonts();
  const L = layoutOf(thread, post, index);
  const W = Math.round(L.width * scale);
  const H = Math.round(L.height * scale);
  const ground = groundOfPost(thread, post);
  const assets = await cardAssets(L, post, scale);
  const sc = postScene(post, ground, true);
  const r = figureRect(L, post);
  const moving = baseMoves(post);
  const clips = post.animated ? clipsOf(post) : [];
  const frames = clips.length ? Math.max(1, Math.round(loopOfPost(post, ground) * fps)) : sc ? loopFrames(sc, fps) : moving ? Math.max(1, Math.round(loopOfPost(post, ground) * fps)) : 1;
  /* each clip read frame by frame from its file, exactly on the beat */
  const readers: { slot: 'picture' | 'backdrop'; clip: Clip; reader: ClipReader }[] = [];
  try {
    for (const c of clips) {
      const blob = await clipFile(c.clip);
      if (!blob) throw new Error(MISSING_CLIP);
      readers.push({ ...c, reader: await ClipReader.open(blob) });
    }
  } catch (e) {
    readers.forEach(r => r.reader.close());
    throw e;
  }
  const still = { picture: assets.picture, backdrop: assets.backdrop };
  let base: HTMLCanvasElement | null = null;
  if (!moving) {
    base = document.createElement('canvas');
    base.width = W;
    base.height = H;
    const bctx = base.getContext('2d')!;
    bctx.scale(scale, scale);
    drawBase(bctx, L, post, assets);
  }
  return {
    width: W,
    height: H,
    fps,
    frames,
    close: () => readers.forEach(r => r.reader.close()),
    draw: async (i, ctx) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (const r of readers) assets[r.slot] = (await r.reader.at(clipTimeAt(r.clip, i, fps))) ?? still[r.slot];
      if (base) ctx.drawImage(base, 0, 0);
      else {
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        drawBase(ctx, L, post, assets, i / frames);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      if (!sc || !r) return;
      const img = await figureImage(sc, i / frames, r.w * scale, r.h * scale, 'tx');
      ctx.scale(scale, scale);
      drawFigure(ctx, L, img, r, figureClipOf(L, post));
      wordsOverFigure(ctx, L, post);
    },
  };
}

/* X takes GIFs up to 15 MB; half size keeps most loops well under. 25 fps is a whole number of GIF ticks (4 cs). */
export const GIF_SCALE = 0.5;
export const GIF_FPS = 25;
export const GIF_LIMIT = 15 * 1024 * 1024;

/** A moving card as MP4 (WebM where MP4 can't be made), with its clip's sound unless muted. */
export async function cardVideo(thread: Thread, post: Post, index: number, opts: { onProgress?: (done: number, total: number) => void; signal?: AbortSignal }) {
  const src = await cardFrames(thread, post, index, 1, FPS);
  try {
    const sound = soundOf(post);
    const blob = sound ? await clipFile(sound) : null;
    if (sound && blob) return await encodeWithSound(src, { blob, start: sound.start, end: sound.end }, { ...opts, bitrate: 8_000_000 });
    return await encodeVideo(src, { ...opts, bitrate: 8_000_000 });
  } finally {
    src.close?.();
  }
}

export async function cardGif(thread: Thread, post: Post, index: number, opts: { onProgress?: (done: number, total: number) => void; signal?: AbortSignal }) {
  const src = await cardFrames(thread, post, index, GIF_SCALE, GIF_FPS);
  try {
    return await encodeGif(src, opts);
  } finally {
    src.close?.();
  }
}

export const cardPixels = (thread: Thread, post: Post) => CARD_SIZES[sizeOfPost(thread, post)];
