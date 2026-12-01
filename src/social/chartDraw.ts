/* Drawing a chart into its panel on a card (card pixels). `t` is the moment
   in the loop when the post moves: the marks grow in over the first quarter,
   hold, and fall away at the very end so the loop starts clean. Still cards
   draw t = null: everything in place. */
import { type ChartSpec, formatValue, highlightOf } from './chart';
import { dotsIn, drawDiagram, isDiagram, type DiagramInk } from './diagrams';
import type { Palette, Rect } from './layout';

const SANS = '"Geist Variable", ui-sans-serif, system-ui, sans-serif';
const PIXEL = '"Geist Pixel Circle", "Geist Variable", ui-sans-serif, sans-serif';
const TAU = Math.PI * 2;

/** How far in the marks are at moment t: grow (0–25%), hold, fall away (92–100%). */
export function growth(t: number | null): number {
  if (t === null) return 1;
  const ease = (x: number) => 1 - (1 - x) ** 3;
  if (t < 0.25) return ease(t / 0.25);
  if (t < 0.92) return 1;
  return 1 - ease((t - 0.92) / 0.08);
}

/** The colours a chart draws in, for its panel. */
export interface ChartInk {
  text: string;
  muted: string;
  mark: string;
  hl: string;
  /** the highlight colour for words (deep on light grounds) */
  hlText: string;
  axis: string;
  panel: string;
  /* the illustration line tiers: subject, support, background; and the ground, which every face is */
  line1: string;
  line2: string;
  line3: string;
  ground: string;
}

/** The colors a diagram draws in on this ground. */
export function diagramInk(pal: Palette, greenPanel: boolean, mark: CanvasImageSource | null = null): DiagramInk {
  /* line art: faces are the ground (card = ground), lines in grays, one green */
  if (greenPanel || pal.gradient) return { text: '#FFFFFF', muted: 'rgba(255,255,255,0.82)', line: 'rgba(255,255,255,0.4)', hl: '#0C0C0C', onHl: '#FFFFFF', card: '#10B981', ground: '#10B981', mark };
  if (pal.text === '#0C0C0C') return { text: '#0C0C0C', muted: '#4A4D52', line: '#B8BBC2', hl: '#047857', onHl: '#FFFFFF', card: pal.ground, ground: pal.ground, mark };
  return { text: '#F9F9F9', muted: '#B3B3B3', line: pal.ground === '#04211A' ? '#2D5A4B' : '#45484F', hl: '#10B981', onHl: '#0C0C0C', card: pal.ground, ground: pal.ground, mark };
}

export function chartInk(pal: Palette, greenPanel: boolean): ChartInk {
  if (greenPanel || pal.gradient)
    return { text: '#FFFFFF', muted: 'rgba(255,255,255,0.78)', mark: 'rgba(255,255,255,0.34)', hl: '#FFFFFF', hlText: '#FFFFFF', axis: 'rgba(255,255,255,0.4)', panel: '#10B981', line1: '#FFFFFF', line2: 'rgba(255,255,255,0.62)', line3: 'rgba(255,255,255,0.3)', ground: '#10B981' };
  if (pal.text === '#0C0C0C') return { text: '#0C0C0C', muted: '#6B6F76', mark: '#C9CBD0', hl: '#10B981', hlText: '#047857', axis: 'rgba(12,12,12,0.22)', panel: pal.panel, line1: '#2E3036', line2: '#9BA0A8', line3: '#D3D5D9', ground: pal.ground };
  return { text: '#F9F9F9', muted: '#8A8F98', mark: '#3B3E44', hl: '#10B981', hlText: '#10B981', axis: 'rgba(255,255,255,0.2)', panel: pal.panel, line1: '#D0D6E0', line2: '#62666D', line3: '#3E3E44', ground: pal.ground };
}

function font(ctx: CanvasRenderingContext2D, weight: number, size: number, family = SANS, tracking = size >= 80 ? -0.03 : size >= 45 ? -0.02 : size >= 25 ? -0.01 : 0) {
  ctx.font = `${weight} ${size}px ${family}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(tracking * size).toFixed(2)}px`;
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, align: CanvasTextAlign = 'left', base: CanvasTextBaseline = 'alphabetic') {
  ctx.textAlign = align;
  ctx.textBaseline = base;
  ctx.fillText(s, x, y);
}

/** A ticker over its value: Medium over Regular. */
function tag(ctx: CanvasRenderingContext2D, ink: ChartInk, label: string, value: string, x: number, y: number, align: CanvasTextAlign, size: number, on: boolean) {
  font(ctx, 500, size);
  ctx.fillStyle = on ? ink.hlText : ink.text;
  text(ctx, label, x, y, align);
  font(ctx, 400, Math.round(size * 0.92));
  ctx.fillStyle = on ? ink.hlText : ink.muted;
  text(ctx, value, x, y + size * 1.15, align);
}

/** An annular sector with the same gap on every side and rounded corners. */
function sector(ctx: CanvasRenderingContext2D, cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, gap: number, k: number) {
  /* half the gap, as an angle at each radius, so the gap is as wide at the hub as at the rim */
  const g1 = gap / 2 / r1;
  const g0 = gap / 2 / Math.max(r0, 1);
  const b0 = a0 + g1;
  const b1 = a1 - g1;
  const c0 = a0 + g0;
  const c1 = a1 - g0;
  if (b1 - b0 <= 0.01 || c1 - c0 <= 0.005) return;
  const kk = Math.min(k, (r1 - r0) / 3, (r1 * (b1 - b0)) / 3);
  const at = (r: number, a: number) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as const;
  ctx.beginPath();
  /* outer arc, the corners rounded with arcTo */
  const [p0x, p0y] = at(r1, b0);
  const [q0x, q0y] = at(r0, c0);
  const [p1x, p1y] = at(r1, b1);
  const [q1x, q1y] = at(r0, c1);
  const kt = kk / r1;
  ctx.moveTo(...at(r1 - kk, b0 + 0));
  ctx.arcTo(p0x, p0y, ...at(r1, b0 + kt), kk);
  ctx.arc(cx, cy, r1, b0 + kt, b1 - kt);
  ctx.arcTo(p1x, p1y, ...at(r1 - kk, b1), kk);
  const ki = Math.min(kk, (r0 * (c1 - c0)) / 3);
  ctx.lineTo(...at(r0 + ki, c1));
  ctx.arcTo(q1x, q1y, ...at(r0, c1 - ki / r0), ki);
  ctx.arc(cx, cy, r0, c1 - ki / r0, c0 + ki / r0, true);
  ctx.arcTo(q0x, q0y, ...at(r0 + ki, c0), ki);
  ctx.closePath();
}

/** The big number's parts, so it can count up: "$4.2M" → "$", 4.2, "M". */
export function splitNumber(s: string): { pre: string; num: number; post: string; places: number } | null {
  const m = /^(\D*?)(-?\d[\d,]*\.?\d*)(.*)$/.exec(s.trim());
  if (!m) return null;
  const raw = m[2]!.replace(/,/g, '');
  return { pre: m[1]!, num: Number(raw), post: m[3]!, places: (raw.split('.')[1] ?? '').length };
}

/** The number partway through counting up to `big`. */
export function countUp(big: string, k: number): string {
  if (k >= 1) return big;
  const p = splitNumber(big);
  if (!p || !Number.isFinite(p.num)) return big;
  const v = p.num * k;
  return `${p.pre}${v.toLocaleString('en-US', { minimumFractionDigits: p.places, maximumFractionDigits: p.places })}${p.post}`;
}

/** Fit a big number to a box: the largest size at which it fits. */
function fitSize(ctx: CanvasRenderingContext2D, s: string, family: string, weight: number, maxW: number, maxH: number): number {
  let size = Math.floor(maxH);
  for (; size > 40; size -= 4) {
    font(ctx, weight, size, family);
    if (ctx.measureText(s).width <= maxW) break;
  }
  return size;
}

export interface ChartOptions {
  /** set back behind words: drawn faint, bars as hairlines, no values */
  ghost?: boolean;
  /** rays meet here (the logo sits on it) instead of at the foot of the area */
  hub?: { x: number; y: number } | null;
  /** no panel: no padding, and labels may run past the area */
  bare?: boolean;
  /** rays stop this far short of the hub, clear of the logo on it */
  hubGap?: number;
  /** the area runs off the card: keep text this far in from its sides */
  margin?: number;
  /** the Strike mark from the logo files, for diagrams that show Strike */
  mark?: CanvasImageSource | null;
  /** no words or numbers at all: the shapes only (headers, where they'd be too small to read) */
  noText?: boolean;
}

/** Draw `c` into panel `P`. */
export function drawChart(ctx: CanvasRenderingContext2D, c: ChartSpec, P: Rect, pal: Palette, t: number | null, greenPanel = false, opts: ChartOptions = {}) {
  if (opts.noText) {
    /* the same drawing with every word and number left out, and no empty tags */
    const fill = ctx.fillText;
    ctx.fillText = () => {};
    try {
      drawChart(ctx, { ...c, source: '' }, P, pal, t, greenPanel, { ...opts, noText: false, bareTags: true } as ChartOptions);
    } finally {
      ctx.fillText = fill;
    }
    return;
  }
  if (opts.ghost) {
    /* drawn whole on a layer of its own, then laid down faint */
    const m = ctx.getTransform();
    const layer = document.createElement('canvas');
    layer.width = ctx.canvas.width;
    layer.height = ctx.canvas.height;
    const lc = layer.getContext('2d')!;
    lc.setTransform(m);
    drawChart(lc, c, P, pal, t, greenPanel, { ...opts, ghost: false, thin: true } as ChartOptions);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 0.5;
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
    return;
  }
  const thin = !!(opts as { thin?: boolean }).thin;
  const ink = chartInk(pal, greenPanel);
  const k = growth(t);
  const pad = opts.bare ? 0 : Math.round(Math.max(36, Math.min(P.w, P.h) * 0.075));
  const hasSource = !!c.source.trim() && c.kind !== 'number';
  const srcSize = 24;
  const inner: Rect = { x: P.x + pad, y: P.y + pad, w: P.w - 2 * pad, h: P.h - 2 * pad - (hasSource ? srcSize * 1.9 : 0) };
  ctx.save();
  if (!opts.bare) {
    ctx.beginPath();
    ctx.rect(P.x, P.y, P.w, P.h);
    ctx.clip();
  }
  const hl = highlightOf(c);
  const label = Math.round(Math.max(24, Math.min(32, P.w / 26)));

  if (isDiagram(c.kind)) {
    drawDiagram(ctx, c, inner, { ...diagramInk(pal, greenPanel, opts.mark ?? null), noTags: !!(opts as { bareTags?: boolean }).bareTags }, k, label, opts.margin ?? 0);
    if (hasSource) {
      font(ctx, 400, srcSize, SANS, 0);
      ctx.fillStyle = ink.muted;
      text(ctx, c.source.trim(), P.x + pad, P.y + P.h - pad + 4, 'left');
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.restore();
    return;
  }

  switch (c.kind) {
    case 'number': {
      const fam = c.pixel ? PIXEL : SANS;
      const weight = c.pixel ? 400 : 500;
      const capH = c.caption.trim() ? label * 1.4 + 24 : 0;
      const size = fitSize(ctx, c.big || '0', fam, weight, inner.w, Math.min(inner.h - capH, inner.w * 0.6) / 0.78);
      font(ctx, weight, size, fam);
      ctx.fillStyle = c.highlight === 0 ? ink.hlText : ink.text;
      ctx.globalAlpha = t === null ? 1 : Math.min(1, k * 1.5);
      const base = inner.y + inner.h - capH;
      text(ctx, countUp(c.big, k), inner.x - size * 0.04, base);
      if (c.caption.trim()) {
        font(ctx, 400, Math.round(label * 1.25));
        ctx.fillStyle = ink.muted;
        text(ctx, c.caption, inner.x, base + label * 1.25 + 18);
      }
      break;
    }

    case 'bars':
    case 'histogram': {
      const n = c.rows.length;
      if (!n) break;
      const max = Math.max(1e-9, ...c.rows.map(r => r.value));
      const top = label * 2.6;
      const bottom = label * 1.8;
      const plot: Rect = { x: inner.x, y: inner.y + top, w: inner.w, h: inner.h - top - bottom };
      const hist = c.kind === 'histogram';
      const slot = plot.w / n;
      const gap = thin ? slot - Math.max(3, slot * 0.1) : hist ? 3 : slot * 0.32;
      const bw = slot - gap;
      /* the baseline */
      ctx.fillStyle = ink.axis;
      ctx.fillRect(plot.x, plot.y + plot.h, plot.w, 1.5);
      c.rows.forEach((r, i) => {
        const grow = Math.max(0, Math.min(1, k * 1.4 - (i / n) * 0.4));
        const h = Math.max(0, (Math.max(0, r.value) / max) * plot.h * grow);
        const bar: Rect = { x: plot.x + i * slot + gap / 2, y: plot.y + plot.h - h, w: bw, h };
        /* line art: each bar an outline on the ground; the one that matters in green, its face dotted */
        if (h > 0.5) {
          const on = i === hl;
          if (on || c.dots) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(bar.x, bar.y, bar.w, bar.h);
            ctx.clip();
            ctx.fillStyle = on ? ink.hl : ink.line2;
            const st = Math.max(7, Math.min(14, bw / 4));
            dotsIn(ctx, bar, st, st * 0.24);
            ctx.restore();
          }
          ctx.strokeStyle = on ? ink.hl : ink.line2;
          ctx.lineWidth = on ? 2 : thin ? 1 : 1.25;
          ctx.strokeRect(bar.x + 0.5, bar.y + 0.5, Math.max(0, bar.w - 1), Math.max(0, bar.h - 1));
        }
        /* labels: every one when they fit, else every other */
        const every = n > 10 ? 2 : 1;
        if (i % every === 0 || i === hl) {
          font(ctx, 400, Math.round(label * 0.85));
          ctx.fillStyle = i === hl ? ink.hlText : ink.muted;
          text(ctx, r.label, bar.x + bw / 2, plot.y + plot.h + label * 1.25, 'center');
        }
        if (i === hl && grow > 0.6 && !thin) {
          font(ctx, 500, label);
          ctx.fillStyle = ink.text;
          text(ctx, formatValue(c, r.value), Math.min(plot.x + plot.w - 4, Math.max(plot.x + 4, bar.x + bw / 2)), bar.y - 16, bar.x + bw / 2 < plot.x + 60 ? 'left' : bar.x + bw / 2 > plot.x + plot.w - 60 ? 'right' : 'center');
        }
      });
      break;
    }

    case 'line':
    case 'area': {
      const n = c.rows.length;
      if (n < 2) break;
      const vals = c.rows.map(r => r.value);
      const lo = Math.min(0, ...vals);
      const hi = Math.max(...vals);
      const span = Math.max(1e-9, hi - lo);
      const top = label * 2.8;
      const bottom = label * 1.8;
      const plot: Rect = { x: inner.x, y: inner.y + top, w: inner.w - label * 0.5, h: inner.h - top - bottom };
      const px = (i: number) => plot.x + (plot.w * i) / (n - 1);
      const py = (v: number) => plot.y + plot.h - ((v - lo) / span) * plot.h;
      ctx.fillStyle = ink.axis;
      ctx.fillRect(plot.x, plot.y + plot.h, plot.w, 1.5);
      /* draw left to right as it grows */
      ctx.save();
      ctx.beginPath();
      ctx.rect(plot.x - 20, plot.y - top, (plot.w + 40) * k, plot.h + top + 4);
      ctx.clip();
      if (c.kind === 'area') {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(px(0), plot.y + plot.h);
        vals.forEach((v, i) => ctx.lineTo(px(i), py(v)));
        ctx.lineTo(px(n - 1), plot.y + plot.h);
        ctx.closePath();
        ctx.clip();
        /* a dot-matrix area: tone in gray dots, never a solid fill */
        ctx.fillStyle = c.dots ? ink.hl : ink.line2;
        ctx.globalAlpha = c.dots ? 0.6 : 1;
        dotsIn(ctx, { x: plot.x, y: plot.y, w: plot.w, h: plot.h }, 12, 1.9);
        ctx.restore();
      }
      ctx.strokeStyle = ink.hl;
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      vals.forEach((v, i) => (i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v))));
      ctx.stroke();
      /* nodes: open circles on the ground; the one that matters filled */
      vals.forEach((v, i) => {
        ctx.beginPath();
        ctx.arc(px(i), py(v), i === hl ? 8 : 5, 0, TAU);
        ctx.fillStyle = i === hl ? ink.hl : ink.ground;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.stroke();
      });
      ctx.restore();
      c.rows.forEach((r, i) => {
        font(ctx, 400, Math.round(label * 0.85));
        ctx.fillStyle = i === hl ? ink.hlText : ink.muted;
        text(ctx, r.label, px(i), plot.y + plot.h + label * 1.25, i === 0 ? 'left' : i === n - 1 ? 'right' : 'center');
      });
      if (hl >= 0 && k > 0.95) {
        font(ctx, 500, label);
        ctx.fillStyle = ink.text;
        const x = px(hl);
        text(ctx, formatValue(c, vals[hl]!), x, py(vals[hl]!) - 22, x > plot.x + plot.w - 80 ? 'right' : x < plot.x + 80 ? 'left' : 'center');
      }
      break;
    }

    case 'ring': {
      const n = Math.min(5, c.rows.length);
      if (!n) break;
      const R = Math.min(inner.h, inner.w * 0.58) / 2;
      const cx = inner.x + R;
      const cy = inner.y + inner.h / 2;
      const stroke = Math.max(10, Math.min(30, (R * 0.42) / n));
      const gap = stroke * 0.7;
      const total = c.total > 0 ? c.total : c.rows.reduce((a, r) => a + r.value, 0) || 1;
      for (let i = 0; i < n; i++) {
        const r = R - stroke / 2 - i * (stroke + gap);
        if (r <= stroke) break;
        const on = i === hl;
        /* line art: a 1 px track, the share as a band outlined on the ground, the one that matters dotted in green */
        ctx.strokeStyle = ink.line3;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.stroke();
        const share = Math.max(0, Math.min(1, c.rows[i]!.value / total)) * k;
        if (share > 0.004) {
          const a0 = -Math.PI / 2;
          const a1 = a0 + TAU * Math.min(share, 0.9995);
          sector(ctx, cx, cy, r - stroke / 2, r + stroke / 2, a0, a1, 0, Math.min(6, stroke / 3));
          ctx.fillStyle = ink.ground;
          ctx.fill();
          if (on) {
            ctx.save();
            ctx.clip();
            ctx.fillStyle = ink.hl;
            dotsIn(ctx, { x: cx - r - stroke, y: cy - r - stroke, w: 2 * (r + stroke), h: 2 * (r + stroke) }, Math.max(6, stroke / 2.6), Math.max(1.2, stroke / 11));
            ctx.restore();
            sector(ctx, cx, cy, r - stroke / 2, r + stroke / 2, a0, a1, 0, Math.min(6, stroke / 3));
          }
          ctx.strokeStyle = on ? ink.hl : ink.line2;
          ctx.lineWidth = on ? 1.75 : 1.25;
          ctx.stroke();
        }
      }
      /* the share that matters in the middle, the rows to the right */
      if (hl >= 0) {
        const s = formatValue(c, c.rows[hl]!.value);
        const size = Math.min(R * 0.5, fitSize(ctx, s, SANS, 500, R * 1.1, R * 0.6));
        font(ctx, 500, size);
        ctx.fillStyle = ink.text;
        ctx.globalAlpha = t === null ? 1 : Math.min(1, k * 1.5);
        text(ctx, s, cx, cy + size * 0.36, 'center');
        ctx.globalAlpha = 1;
      }
      const lx = cx + R + Math.max(40, inner.w * 0.06);
      c.rows.slice(0, n).forEach((r, i) => {
        tag(ctx, ink, r.label, formatValue(c, r.value), lx, cy - ((n - 1) * label * 2.8) / 2 + i * label * 2.8, 'left', label, i === hl);
      });
      break;
    }

    case 'wheel': {
      const n = c.rows.length;
      if (!n) break;
      /* as large as the area allows, centred in it */
      const R = (Math.min(inner.w, inner.h) / 2) * 0.96;
      const cx = inner.x + inner.w / 2;
      const cy = inner.y + inner.h / 2;
      const r0 = R * 0.2;
      const max = Math.max(1e-9, ...c.rows.map(r => r.value));
      const gap = Math.max(8, R * 0.02);
      const step = TAU / n;
      const corner = Math.max(8, R * 0.035);
      /* each label fits inside its segment: on a small wheel the type steps down to fit, never spilling over the edges */
      const outer = (v: number) => r0 + (R - r0) * (0.46 + 0.54 * Math.sqrt(Math.max(0, v) / max));
      let fit = 1;
      for (const row of c.rows) {
        const r1 = outer(row.value);
        const rm = (r0 + r1) / 2;
        const chord = 2 * rm * Math.sin(Math.min(Math.PI / 2, step / 2)) - gap;
        font(ctx, 500, label);
        const w1 = ctx.measureText(row.label).width;
        font(ctx, 400, Math.round(label * 0.9));
        const w2 = ctx.measureText(formatValue(c, row.value)).width;
        fit = Math.min(fit, (0.84 * chord) / Math.max(1, w1, w2), (r1 - r0 - gap) / (2.5 * label));
      }
      const lab = Math.round(label * Math.max(0.5, Math.min(1, fit)));
      c.rows.forEach((row, i) => {
        const on = i === hl;
        const grow = Math.max(0, Math.min(1, k * 1.3 - (i / n) * 0.3));
        /* every segment holds its label: the radius runs from a floor up to the edge, area-true above it */
        const share = Math.sqrt(Math.max(0, row.value) / max);
        const r1 = r0 + (R - r0) * (0.46 + 0.54 * share) * (0.35 + 0.65 * grow);
        const a0 = -Math.PI / 2 + i * step;
        const a1 = a0 + step;
        if (grow <= 0) return;
        /* the ticker over its value, in the middle of the segment */
        const am = (a0 + a1) / 2;
        const rl = (r0 + r1) / 2 + lab * 0.2;
        const x = cx + Math.cos(am) * rl;
        const y = cy + Math.sin(am) * rl - lab * 0.45;
        const v = formatValue(c, row.value);
        font(ctx, 500, lab);
        const tw1 = ctx.measureText(row.label).width;
        font(ctx, 400, Math.round(lab * 0.9));
        const tw = Math.max(tw1, ctx.measureText(v).width) + lab * 0.6;
        const keep: Rect = { x: x - tw / 2, y: y - lab * 1.05, w: tw, h: lab * 2.55 };
        /* line art: each segment an outline on the ground; the one that matters in green lines, its face dotted, clear behind its label */
        sector(ctx, cx, cy, r0, r1, a0, a1, gap, corner);
        ctx.fillStyle = ink.ground;
        ctx.fill();
        if (on || c.dots) {
          ctx.save();
          ctx.clip();
          ctx.fillStyle = on ? ink.hl : ink.line3;
          const sp = Math.max(9, R * 0.024);
          dotsIn(ctx, { x: cx - r1, y: cy - r1, w: 2 * r1, h: 2 * r1 }, sp, sp * 0.2, grow > 0.7 ? [keep] : []);
          ctx.restore();
          sector(ctx, cx, cy, r0, r1, a0, a1, gap, corner);
        }
        ctx.strokeStyle = on ? ink.hl : ink.line2;
        ctx.lineWidth = on ? 2 : 1.25;
        ctx.stroke();
        if (grow < 0.7) return;
        font(ctx, 500, lab);
        ctx.fillStyle = on ? ink.hlText : ink.text;
        text(ctx, row.label, x, y, 'center');
        font(ctx, 400, Math.round(lab * 0.9));
        ctx.fillStyle = on ? ink.hlText : ink.muted;
        text(ctx, v, x, y + lab * 1.12, 'center');
      });
      break;
    }

    case 'rays': {
      const n = c.rows.length;
      if (!n) break;
      const hub = opts.hub ?? { x: inner.x + inner.w / 2, y: inner.y + inner.h - 10 };
      /* an elliptical fan: as wide as the area, as tall as it allows, so the labels spread out */
      const Rx = inner.w * 0.46;
      const Ry = Math.max(label * 4, (opts.hub ? hub.y - inner.y : inner.h) - label * 2.8);
      const max = Math.max(1e-9, ...c.rows.map(r => r.value));
      c.rows.forEach((row, i) => {
        const a = Math.PI + (Math.PI * (i + 0.5)) / n;
        const dn = 0.45 + 0.55 * Math.sqrt(Math.max(0, row.value) / max);
        const p = { x: hub.x + Math.cos(a) * dn * Rx, y: hub.y + Math.sin(a) * dn * Ry };
        const grow = Math.max(0, Math.min(1, k * 1.3 - (i / n) * 0.3));
        const q = { x: hub.x + (p.x - hub.x) * grow, y: hub.y + (p.y - hub.y) * grow };
        const on = i === hl;
        ctx.strokeStyle = on ? ink.hl : ink.text;
        ctx.globalAlpha = on ? 1 : 0.75;
        ctx.lineWidth = on ? 2.5 : 1.5;
        const len = Math.hypot(q.x - hub.x, q.y - hub.y);
        const g = opts.hubGap ?? 0;
        if (len > g) {
          ctx.beginPath();
          ctx.moveTo(hub.x + ((q.x - hub.x) * g) / len, hub.y + ((q.y - hub.y) * g) / len);
          ctx.lineTo(q.x, q.y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = on ? ink.hl : ink.text;
        ctx.beginPath();
        ctx.arc(q.x, q.y, on ? 9 : 6, 0, TAU);
        ctx.fill();
        if (grow > 0.95) {
          const right = p.x >= hub.x;
          tag(ctx, ink, row.label, formatValue(c, row.value), p.x + (right ? -4 : 4), p.y - label * 1.9, right ? 'right' : 'left', label, on);
        }
      });
      if (!opts.hub) {
        ctx.fillStyle = ink.text;
        ctx.beginPath();
        ctx.arc(hub.x, hub.y, 7, 0, TAU);
        ctx.fill();
      }
      break;
    }
  }

  if (hasSource) {
    font(ctx, 400, srcSize, SANS, 0);
    ctx.fillStyle = ink.muted;
    text(ctx, c.source.trim(), P.x + pad, P.y + P.h - pad + 4, 'left');
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.restore();
}
