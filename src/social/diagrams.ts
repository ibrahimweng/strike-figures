/* Diagrams in the poster language: 1 px lines, small nodes, Geist Mono
   capitals for the small labels, tag chips, and one accent for the path
   that matters (everything else stays faint). Each is drawn from the same
   rows a chart takes, so typing or pasting rows redraws it:

   - network: a hub branching out to each row, its children fanning around it;
   - burst: rays fanning up from one point, each row a labelled dot on a ray;
   - layers: stacked isometric planes, a row each, with chips;
   - table: a card of mono rows, the one that matters marked;
   - flow: the rows feed into Strike, which gives one result;
   - timeline: lanes across the 168 hours of a week, each row an event.

   `k` is how far the drawing has grown in (0..1). */
import { type ChartSpec, formatValue, highlightOf } from './chart';
import type { Rect } from './layout';

const SANS = '"Geist Variable", ui-sans-serif, system-ui, sans-serif';
const MONO = '"Geist Mono Variable", ui-monospace, "SF Mono", Menlo, monospace';
const TAU = Math.PI * 2;

/** The colors a diagram draws in. */
export interface DiagramInk {
  text: string;
  muted: string;
  /** faint lines and nodes */
  line: string;
  /** the accent: the path that matters */
  hl: string;
  /** text on the accent */
  onHl: string;
  /** a card's face: the ground, so line art stays line art */
  card: string;
  ground: string;
  /** the Strike mark from the logo files (never drawn by hand); null while it loads */
  mark: CanvasImageSource | null;
}

/** Dots filling the current clip: the one green focus, or tone. Skips the rects in `keep` (labels stay on a clear ground). */
export function dotsIn(ctx: CanvasRenderingContext2D, box: Rect, step: number, rad: number, keep: Rect[] = []) {
  ctx.beginPath();
  for (let y = box.y + step / 2; y <= box.y + box.h; y += step)
    for (let x = box.x + step / 2; x <= box.x + box.w; x += step) {
      if (keep.some(r => x > r.x - rad && x < r.x + r.w + rad && y > r.y - rad && y < r.y + r.h + rad)) continue;
      ctx.moveTo(x + rad, y);
      ctx.arc(x, y, rad, 0, TAU);
    }
  ctx.fill();
}

/** A repeatable random number 0..1. */
function rand(a: number, b: number, c = 0) {
  let h = (a * 374761393 + b * 668265263 + c * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function mono(ctx: CanvasRenderingContext2D, size: number) {
  ctx.font = `500 ${size}px ${MONO}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(0.04 * size).toFixed(2)}px`;
}
function sans(ctx: CanvasRenderingContext2D, weight: number, size: number) {
  ctx.font = `${weight} ${size}px ${SANS}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = size >= 25 ? `${(-0.01 * size).toFixed(2)}px` : '0px';
}
function say(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, align: CanvasTextAlign = 'left', base: CanvasTextBaseline = 'alphabetic') {
  ctx.textAlign = align;
  ctx.textBaseline = base;
  ctx.fillText(s, x, y);
}
const up = (s: string) => s.toUpperCase();

/** A filled chip with mono capitals: like CRM-DB on the posters. */
function chip(ctx: CanvasRenderingContext2D, ink: DiagramInk, label: string, x: number, y: number, size: number, on: boolean, align: 'left' | 'center' = 'left') {
  mono(ctx, size);
  const w = ctx.measureText(up(label)).width + size * 0.9;
  const h = size * 1.6;
  const x0 = align === 'center' ? x - w / 2 : x;
  /* line art: a face in the ground color, a 1 px outline; the one that matters in green */
  ctx.fillStyle = ink.ground;
  ctx.strokeStyle = on ? ink.hl : ink.line;
  ctx.lineWidth = on ? 1.5 : 1;
  ctx.beginPath();
  ctx.rect(x0, y - h / 2, w, h);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = on ? ink.hl : ink.text;
  say(ctx, up(label), x0 + size * 0.45, y + 0.5, 'left', 'middle');
  return w;
}

function node(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, filled: boolean, ground: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = filled ? color : ground;
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** The counter at the top left: "24 / 80 REACHED", with a thin bar under it. */
function counter(ctx: CanvasRenderingContext2D, ink: DiagramInk, stat: string, x: number, y: number, size: number, k: number, share: number) {
  if (!stat.trim()) return 0;
  mono(ctx, size);
  ctx.fillStyle = ink.text;
  say(ctx, up(stat), x, y + size * 0.75);
  const w = Math.max(160, ctx.measureText(up(stat)).width);
  ctx.fillStyle = ink.line;
  ctx.fillRect(x, y + size * 1.35, w, 2);
  ctx.fillStyle = ink.hl;
  ctx.fillRect(x, y + size * 1.35, w * Math.max(0, Math.min(1, share)) * k, 2);
  return size * 2;
}

/* ---------- network ---------- */

function network(ctx: CanvasRenderingContext2D, c: ChartSpec, A: Rect, ink: DiagramInk, k: number, label: number, m: number) {
  const n = c.rows.length;
  if (!n) return;
  const hl = highlightOf(c);
  const top = counter(ctx, ink, c.stat, A.x + m, A.y, label * 0.8, k, 1);
  const cs = label * 0.74;
  /* large and a little right of centre, like the reference: it may run off the right edge */
  const R = Math.min(A.w * (m ? 0.47 : 0.45), (A.h - top) / 2);
  const cx = A.x + A.w * (m ? 0.54 : 0.5);
  const cy = A.y + top + (A.h - top) / 2;
  const max = Math.max(1e-9, ...c.rows.map(r => r.value));
  const branches = c.rows.map((row, i) => {
    const a = -Math.PI / 2 + (TAU * (i + 0.5)) / n + (rand(i, 2) - 0.5) * 0.25;
    const d = R * (0.36 + 0.12 * rand(i, 3));
    const kids = Math.max(4, Math.min(16, Math.round(4 + 12 * Math.sqrt(Math.max(0, row.value) / max))));
    return { row, i, a, x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, kids };
  });
  /* children, fanned round each branch; some carry a few grandchildren further out; some are unconfirmed (dashed rings) */
  for (const b of branches) {
    const on = b.i === hl;
    const spread = Math.min(1.5, (TAU / n) * 0.95);
    for (let j = 0; j < b.kids; j++) {
      const t = b.kids === 1 ? 0.5 : j / (b.kids - 1);
      const a = b.a - spread / 2 + spread * t + (rand(b.i, j, 5) - 0.5) * 0.08;
      const d = R * (0.66 + 0.16 * rand(b.i, j, 7));
      const g = Math.max(0, Math.min(1, k * 1.6 - 0.4 - (b.i / n) * 0.3));
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      const lit = on && j % 3 === 0;
      ctx.strokeStyle = lit ? ink.hl : ink.line;
      ctx.lineWidth = lit ? 1.6 : 1;
      ctx.setLineDash(lit ? [] : [3, 4]);
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x + (x - b.x) * g, b.y + (y - b.y) * g);
      ctx.stroke();
      ctx.setLineDash([]);
      if (g < 0.95) continue;
      const dashed = !lit && rand(b.i, j, 9) > 0.72;
      if (dashed) {
        ctx.strokeStyle = ink.line;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.arc(x, y, 8, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      } else node(ctx, x, y, lit ? 9 : 4.5, lit ? ink.hl : ink.muted, lit, ink.ground);
      /* grandchildren */
      const gk = Math.floor(rand(b.i, j, 11) * 4);
      for (let q = 0; q < gk; q++) {
        const aa = a + (q - (gk - 1) / 2) * 0.07;
        const dd = d + R * (0.14 + 0.1 * rand(b.i, j, 13 + q));
        const gx = cx + Math.cos(aa) * dd;
        const gy = cy + Math.sin(aa) * dd;
        ctx.strokeStyle = ink.line;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(gx, gy);
        ctx.stroke();
        ctx.fillStyle = lit ? ink.hl : ink.muted;
        ctx.globalAlpha = lit ? 0.9 : 0.6;
        ctx.beginPath();
        ctx.arc(gx, gy, 2.4, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
  /* the branches and their labels */
  for (const b of branches) {
    const on = b.i === hl;
    const g = Math.max(0, Math.min(1, k * 1.5 - (b.i / n) * 0.3));
    ctx.strokeStyle = on ? ink.hl : ink.muted;
    ctx.lineWidth = on ? 3 : 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + (b.x - cx) * g, cy + (b.y - cy) * g);
    ctx.stroke();
    if (g < 0.95) continue;
    node(ctx, b.x, b.y, on ? 15 : 10, on ? ink.hl : ink.muted, on, ink.ground);
    const text = `${b.row.label}${b.row.note ? ` ${b.row.note}` : ''}`;
    const cw = measureChip(ctx, text, cs);
    const right = Math.cos(b.a) >= 0;
    let lx = right ? b.x + 22 : b.x - 22 - cw;
    /* keep the chip on the card, inside the margins */
    lx = Math.max(A.x + m, Math.min(A.x + A.w - m - cw, lx));
    const ly = b.y + (Math.sin(b.a) < -0.3 ? -20 : 26);
    chip(ctx, ink, text, lx, ly, cs, on);
  }
  /* the hub */
  node(ctx, cx, cy, 30, ink.hl, false, ink.ground);
  node(ctx, cx, cy, 12, ink.hl, true, ink.ground);
}

function measureChip(ctx: CanvasRenderingContext2D, label: string, size: number) {
  mono(ctx, size);
  return ctx.measureText(up(label)).width + size * 0.9;
}

/* ---------- burst ---------- */

function burst(ctx: CanvasRenderingContext2D, c: ChartSpec, A: Rect, ink: DiagramInk, k: number, label: number, m: number) {
  const hl = highlightOf(c);
  const n = c.rows.length;
  const ox = A.x + A.w / 2;
  const oy = A.y + A.h - 26;
  /* the fan reaches the top corners of the area, so it fills it, like the reference */
  const R = Math.min(Math.hypot(A.w / 2, A.h) * 0.98, A.h * 1.6);
  const rays = 72;
  for (let i = 0; i <= rays; i++) {
    const a = Math.PI + (Math.PI * i) / rays;
    const len = R * (0.45 + 0.55 * rand(i, 11)) * k;
    ctx.strokeStyle = ink.line;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 5]);
    ctx.beginPath();
    ctx.moveTo(ox + Math.cos(a) * 34, oy + Math.sin(a) * 34);
    ctx.lineTo(ox + Math.cos(a) * len, oy + Math.sin(a) * len);
    ctx.stroke();
    ctx.setLineDash([]);
    if (k < 0.6) continue;
    /* events along the rays: small dots, a few in the accent */
    const dots = 1 + Math.floor(rand(i, 12) * 3);
    for (let j = 0; j < dots; j++) {
      const d = len * (0.25 + 0.7 * rand(i, j, 13));
      const accent = rand(i, j, 14) > 0.8;
      ctx.fillStyle = accent ? ink.hl : ink.muted;
      ctx.globalAlpha = accent ? 0.9 : 0.7;
      ctx.beginPath();
      ctx.arc(ox + Math.cos(a) * d, oy + Math.sin(a) * d, accent ? 3.5 : 2.4, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  /* the rows: labelled dots, in order of value along the fan, evenly spaced, alternating near and far so no two labels meet */
  const order = c.rows.map((r, i) => ({ v: r.value, i })).sort((p, q) => p.v - q.v || p.i - q.i);
  const rank = new Map(order.map((o, j) => [o.i, j]));
  c.rows.forEach((row, i) => {
    const on = i === hl;
    const j = rank.get(i) ?? i;
    const s = n === 1 ? 0.5 : j / (n - 1);
    const a = Math.PI + Math.PI * (0.1 + 0.8 * s);
    const reach = Math.min(R, A.h - label * 1.6);
    const d = reach * (j % 2 === 0 ? 0.52 : 0.8) * (0.96 + 0.08 * rand(i, 21)) * k;
    const x = ox + Math.cos(a) * d;
    const y = oy + Math.sin(a) * d;
    ctx.strokeStyle = on ? ink.hl : ink.muted;
    ctx.lineWidth = on ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(ox + Math.cos(a) * 34, oy + Math.sin(a) * 34);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (k < 0.95) return;
    node(ctx, x, y, on ? 10 : 6.5, on ? ink.hl : ink.text, true, ink.ground);
    const ls = label * 0.74;
    mono(ctx, ls);
    const t1 = up(row.label);
    const t2 = row.note || c.prefix || c.suffix ? up(row.note || formatValue(c, row.value)) : '';
    const tw = Math.max(ctx.measureText(t1).width, t2 ? ctx.measureText(t2).width : 0);
    /* the label beside its dot, on the outer side; on the other side when there's no room; never over the dot */
    const lo = A.x + m;
    const hi = A.x + A.w - m;
    let right = x >= ox;
    if (right && x + 16 + tw > hi) right = false;
    if (!right && x - 16 - tw < lo) right = true;
    let tx = right ? x + 16 : x - 16;
    if (right && tx + tw > hi) tx = Math.max(x + 16, hi - tw);
    /* a label turned in toward the hub would sit on its own ray, which comes up from below: stack it above the dot instead */
    const inward = right !== x >= ox;
    const y1 = inward && t2 ? y - ls - 11 : y - 5;
    const y2 = inward ? y - 5 : y + ls + 3;
    ctx.fillStyle = on ? ink.hl : ink.text;
    say(ctx, t1, tx, inward && !t2 ? y - 8 : y1, right ? 'left' : 'right');
    if (t2) {
      ctx.fillStyle = ink.muted;
      say(ctx, t2, tx, y2, right ? 'left' : 'right');
    }
  });
  /* the origin: rings round a dot */
  for (const r of [11, 24]) {
    ctx.strokeStyle = r === 11 ? ink.text : ink.muted;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, TAU);
    ctx.stroke();
  }
  ctx.fillStyle = ink.text;
  ctx.beginPath();
  ctx.arc(ox, oy, 4.5, 0, TAU);
  ctx.fill();
}

/* ---------- isometric layers ---------- */

function layers(ctx: CanvasRenderingContext2D, c: ChartSpec, A0: Rect, ink: DiagramInk, k: number, label: number, m: number) {
  const A = { x: A0.x + m, y: A0.y, w: A0.w - 2 * m, h: A0.h };
  const rows = c.rows.slice(0, 5);
  const n = rows.length;
  if (!n) return;
  const hl = highlightOf(c);
  const sideW = label * 6.5;
  const w = Math.min(A.w - sideW - 20, (A.h / (1 + 0.62 * n)) * 2.2);
  const h = w / 2;
  const cx = A.x + sideW + (A.w - sideW) / 2;
  const gap = Math.min(h * 0.75, (A.h - h) / Math.max(1, n - 1));
  const y0 = A.y + (A.h - (h + gap * (n - 1))) / 2 + h / 2;
  /* the dashed uprights through every plane */
  ctx.strokeStyle = ink.line;
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 5]);
  for (const dx of [-w / 2, 0, w / 2]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx, y0 + (dx === 0 ? h / 2 : 0));
    ctx.lineTo(cx + dx, y0 + gap * (n - 1) + (dx === 0 ? h / 2 : 0));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const at = (i: number) => {
    const g = Math.max(0, Math.min(1, k * 1.5 - (i / n) * 0.4));
    return { g, y: y0 + gap * i + (1 - g) * 40 };
  };
  const plane = (y: number) => {
    ctx.beginPath();
    ctx.moveTo(cx, y - h / 2);
    ctx.lineTo(cx + w / 2, y);
    ctx.lineTo(cx, y + h / 2);
    ctx.lineTo(cx - w / 2, y);
    ctx.closePath();
  };
  /* the planes, bottom first: each face is the ground, so a plane in front hides the one behind (line art, no fills) */
  for (let i = n - 1; i >= 0; i--) {
    const on = i === hl;
    const { g, y } = at(i);
    ctx.globalAlpha = g;
    plane(y);
    ctx.fillStyle = ink.ground;
    ctx.fill();
    if (on) {
      /* the one that matters: green dots on its face */
      ctx.save();
      plane(y);
      ctx.clip();
      ctx.fillStyle = ink.hl;
      ctx.globalAlpha = g * 0.55;
      dotsIn(ctx, { x: cx - w / 2, y: y - h / 2, w, h }, Math.max(9, w / 40), Math.max(1.4, w / 260));
      ctx.restore();
      ctx.globalAlpha = g;
    }
    /* its grid, faint */
    ctx.strokeStyle = on ? ink.hl : ink.line;
    ctx.lineWidth = 1;
    ctx.globalAlpha = g * (on ? 0.4 : 1);
    for (let s = 1; s < 4; s++) {
      const t = s / 4;
      ctx.beginPath();
      ctx.moveTo(cx - (w / 2) * (1 - t), y - (h / 2) * t);
      ctx.lineTo(cx + (w / 2) * t, y + (h / 2) * (1 - t));
      ctx.moveTo(cx + (w / 2) * (1 - t), y - (h / 2) * t);
      ctx.lineTo(cx - (w / 2) * t, y + (h / 2) * (1 - t));
      ctx.stroke();
    }
    ctx.globalAlpha = g;
    plane(y);
    ctx.strokeStyle = on ? ink.hl : ink.muted;
    ctx.lineWidth = on ? 1.75 : 1.2;
    ctx.stroke();
  }
  /* then the words, over every plane */
  rows.forEach((row, i) => {
    const on = i === hl;
    const { g, y } = at(i);
    ctx.globalAlpha = g;
    sans(ctx, 500, label * 0.85);
    ctx.fillStyle = on ? ink.hl : ink.text;
    say(ctx, row.label, A.x, y + label * 0.3);
    ctx.strokeStyle = ink.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(A.x + sideW - 24, y);
    ctx.lineTo(cx - w / 2 - 6, y);
    ctx.stroke();
    if (row.note) chip(ctx, ink, row.note, cx + w * 0.08, y - h * 0.05, label * 0.72, on, 'center');
    ctx.globalAlpha = 1;
  });
}

/* ---------- table card ---------- */

function table(ctx: CanvasRenderingContext2D, c: ChartSpec, A: Rect, ink: DiagramInk, k: number, label: number) {
  const rows = c.rows.slice(0, 9);
  const hl = highlightOf(c);
  /* rows as large as fill most of the area, within reason */
  const size = Math.round(Math.max(label * 0.72, Math.min(label * 1.15, (A.h * 0.9) / ((rows.length + 1.6) * 2.3))));
  const rowH = Math.round(size * 2.3);
  const head = rowH * 1.1;
  const w = Math.min(A.w, Math.max(720, size * 34));
  const h = Math.min(A.h, head + rowH * rows.length + size * 1.2);
  const x = A.x;
  const y = A.y + (A.h - h) / 2;
  ctx.fillStyle = ink.card;
  ctx.strokeStyle = ink.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect?.(x, y, w, h, 10);
  if (!ctx.roundRect) ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.stroke();
  const pad = size * 1.2;
  mono(ctx, size);
  ctx.fillStyle = ink.muted;
  say(ctx, up(c.stat || 'Rows'), x + pad, y + head * 0.62);
  say(ctx, `${rows.length} OF ${c.rows.length}`, x + w - pad, y + head * 0.62, 'right');
  ctx.fillStyle = ink.line;
  ctx.fillRect(x, y + head, w, 1);
  rows.forEach((row, i) => {
    const on = i === hl;
    const g = Math.max(0, Math.min(1, k * 1.6 - (i / rows.length) * 0.6));
    if (g <= 0) return;
    ctx.globalAlpha = g;
    const by = y + head + rowH * i + rowH * 0.62;
    if (on) {
      ctx.fillStyle = ink.hl;
      ctx.beginPath();
      ctx.arc(x + pad * 0.55, by - size * 0.3, 4, 0, TAU);
      ctx.fill();
    }
    mono(ctx, size);
    ctx.fillStyle = on ? ink.hl : ink.text;
    say(ctx, up(row.label), x + pad, by);
    ctx.fillStyle = on ? ink.text : ink.muted;
    if (row.note) say(ctx, up(row.note), x + w * 0.46, by);
    say(ctx, formatValue(c, row.value), x + w - pad, by, 'right');
    ctx.globalAlpha = 1;
  });
}

/* ---------- flow ---------- */

function flow(ctx: CanvasRenderingContext2D, c: ChartSpec, A0: Rect, ink: DiagramInk, k: number, label: number) {
  const rows = c.rows.slice(0, 6);
  const n = rows.length;
  if (!n) return;
  const hl = highlightOf(c);
  /* a supporting drawing, not the headline: it keeps to about three quarters of its space, centered */
  const A: Rect = { x: A0.x, y: A0.y + A0.h * 0.11, w: A0.w * 0.92, h: A0.h * 0.78 };
  const size = Math.round(Math.max(label * 0.7, Math.min(label * 0.95, A.h / n / 3.8)));
  const boxW = Math.min(A.w * 0.36, size * 12);
  const boxH = Math.min(size * 2.9, (A.h - 20) / n - 18);
  const step = (A.h - boxH) / Math.max(1, n - 1);
  const hub = { x: A.x + A.w * 0.6, y: A.y + A.h / 2 };
  const hubS = Math.min(96, A.h * 0.18, A.w * 0.12);
  /* the logo's clear space: no line comes closer than this */
  const clear = Math.round(hubS * 0.37);
  const busX = A.x + boxW + (hub.x - hubS / 2 - A.x - boxW) * 0.5;
  rows.forEach((row, i) => {
    const on = i === hl;
    const y = n === 1 ? A.y + (A.h - boxH) / 2 : A.y + step * i;
    const g = Math.max(0, Math.min(1, k * 1.5 - (i / n) * 0.4));
    ctx.globalAlpha = Math.min(1, g * 1.5);
    ctx.strokeStyle = on ? ink.hl : ink.muted;
    ctx.fillStyle = ink.card;
    ctx.lineWidth = on ? 2 : 1.2;
    ctx.beginPath();
    ctx.rect(A.x, y, boxW, boxH);
    ctx.fill();
    ctx.stroke();
    sans(ctx, 500, size);
    ctx.fillStyle = on ? ink.hl : ink.text;
    say(ctx, row.label, A.x + size * 0.8, y + boxH / 2 - (row.note ? size * 0.25 : -size * 0.35));
    if (row.note) {
      mono(ctx, Math.round(size * 0.78));
      ctx.fillStyle = ink.muted;
      say(ctx, up(row.note), A.x + size * 0.8, y + boxH / 2 + size * 0.95);
    }
    /* the elbow to the bus, dashed; the one that matters solid */
    const my = y + boxH / 2;
    ctx.strokeStyle = on ? ink.hl : ink.line;
    ctx.lineWidth = on ? 2 : 1.2;
    ctx.setLineDash(on ? [] : [4, 5]);
    ctx.beginPath();
    ctx.moveTo(A.x + boxW, my);
    ctx.lineTo(A.x + boxW + (busX - A.x - boxW) * g, my);
    if (g > 0.99) {
      ctx.lineTo(busX, hub.y);
      ctx.lineTo(hub.x - hubS / 2 - clear, hub.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    node(ctx, A.x + boxW, my, 4, on ? ink.hl : ink.muted, true, ink.ground);
    ctx.globalAlpha = 1;
  });
  /* Strike: the mark from the logo files, as it is (never redrawn), with its clear space kept */
  if (ink.mark) ctx.drawImage(ink.mark, hub.x - hubS / 2, hub.y - hubS / 2, hubS, hubS);
  /* the result */
  const result = (c.caption || '').trim();
  if (result && k > 0.9) {
    const rx = hub.x + hubS / 2 + clear;
    const end = A.x + A.w;
    ctx.strokeStyle = ink.hl;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rx, hub.y);
    ctx.lineTo(rx + (end - rx) * 0.22, hub.y);
    ctx.stroke();
    sans(ctx, 500, size);
    ctx.fillStyle = ink.text;
    const words = result.split(/\s+/);
    const lines: string[] = [];
    let cur = '';
    for (const wd of words) {
      const t = cur ? `${cur} ${wd}` : wd;
      if (ctx.measureText(t).width > (end - rx) * 0.74 && cur) {
        lines.push(cur);
        cur = wd;
      } else cur = t;
    }
    if (cur) lines.push(cur);
    lines.forEach((l, i) => say(ctx, l, rx + (end - rx) * 0.26, hub.y + size * 0.35 + (i - (lines.length - 1) / 2) * size * 1.25));
  }
}

/* ---------- timeline ---------- */

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

function timeline(ctx: CanvasRenderingContext2D, c: ChartSpec, A0: Rect, ink: DiagramInk, k: number, label: number, m: number) {
  const A = { x: A0.x + m, y: A0.y, w: A0.w - 2 * m, h: A0.h };
  const rows = c.rows.slice(0, 6);
  const n = rows.length;
  if (!n) return;
  const hl = highlightOf(c);
  const size = Math.round(label * 0.6);
  const labW = size * 9;
  const x0 = A.x + labW;
  const x1 = A.x + A.w;
  const axisH = size * 2.4;
  const laneH = (A.h - axisH) / n;
  const span = 168;
  const X = (v: number) => x0 + ((Math.max(0, Math.min(span, v)) / span) * (x1 - x0));
  /* the days along the foot */
  mono(ctx, size);
  for (let d = 0; d <= 7; d++) {
    const x = x0 + ((x1 - x0) * d) / 7;
    ctx.fillStyle = ink.line;
    ctx.fillRect(x, A.y, 1, A.h - axisH * 0.6);
    if (d < 7) {
      ctx.fillStyle = ink.muted;
      say(ctx, DAYS[d]!, x + (x1 - x0) / 14, A.y + A.h - size * 0.2, 'center');
    }
  }
  rows.forEach((row, i) => {
    const on = i === hl;
    const y = A.y + laneH * i + laneH / 2;
    mono(ctx, size);
    ctx.fillStyle = on ? ink.hl : ink.text;
    say(ctx, up(row.label), A.x, y + size * 0.35);
    /* the lane, and its quiet traffic */
    ctx.fillStyle = ink.line;
    ctx.fillRect(x0, y, (x1 - x0) * k, 1);
    for (let j = 0; j < 26; j++) {
      const v = rand(i, j, 31) * span;
      if (X(v) > x0 + (x1 - x0) * k) continue;
      ctx.fillStyle = ink.muted;
      ctx.globalAlpha = 0.5 + 0.4 * rand(i, j, 32);
      ctx.beginPath();
      ctx.arc(X(v), y, 2 + 2 * rand(i, j, 33), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    /* the event */
    const ex = X(row.value);
    if (ex > x0 + (x1 - x0) * k) return;
    node(ctx, ex, y, on ? 9 : 6, on ? ink.hl : ink.text, true, ink.ground);
    if (row.note) chip(ctx, ink, row.note, Math.min(ex + 14, x1 - measureChip(ctx, row.note, size)), y - size * 1.5, size, on);
    if (on) {
      ctx.strokeStyle = ink.hl;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(ex, A.y);
      ctx.lineTo(ex, A.y + A.h - axisH);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  });
}

export const DIAGRAM_KINDS = ['network', 'burst', 'layers', 'table', 'flow', 'timeline'] as const;
export type DiagramKind = (typeof DIAGRAM_KINDS)[number];
export const isDiagram = (kind: string): kind is DiagramKind => (DIAGRAM_KINDS as readonly string[]).includes(kind);

/** Draw a diagram into area A. */
export function drawDiagram(ctx: CanvasRenderingContext2D, c: ChartSpec, A: Rect, ink: DiagramInk, k: number, label: number, m = 0) {
  ctx.save();
  ctx.lineCap = 'round';
  switch (c.kind) {
    case 'network':
      network(ctx, c, A, ink, k, label, m);
      break;
    case 'burst':
      burst(ctx, c, A, ink, k, label, m);
      break;
    case 'layers':
      layers(ctx, c, A, ink, k, label, m);
      break;
    case 'table':
      table(ctx, c, A, ink, k, label);
      break;
    case 'flow':
      flow(ctx, c, A, ink, k, label);
      break;
    case 'timeline':
      timeline(ctx, c, A, ink, k, label, m);
      break;
  }
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.restore();
}
