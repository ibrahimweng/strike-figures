/* A library figure drawn small for the tool's own screens: its outline (the edges between faces faint),
   flat, in 1 px lines, with its green part kept as one flat green shape.
   The shading, guides, dot fields and labels are left out so it
   reads at 40–80 px. The brand's rule: these figures are the only
   illustrations in the tool, and a small one is the same figure, simpler. */
import { clipCurves, occluders } from '../engine/svg';
import { curvesToPath, num } from '../engine/curves';
import { insideDepth, type P2 } from '../engine/math';
import { renderScene } from '../engine/render';
import { useEffect, useState } from 'react';
import { libraryScene } from '../library';

export interface FigureIconPath {
  d: string;
  /** main: the figure's front lines; dim: the lines behind; green: its green part */
  tone: 'main' | 'dim' | 'green';
  /** a flat filled shape (the green part, a logo) rather than a line */
  fill?: boolean;
  /** the green face: a soft green with a 1 px green edge, not a solid block */
  soft?: boolean;
}

export interface FigureIconDrawing {
  viewBox: string;
  /** the view's side in artboard units: a 1 px line is side ÷ the size drawn */
  side: number;
  paths: FigureIconPath[];
}

const GREENS = ['#10b981', '#34d399'];
const cache = new Map<string, FigureIconDrawing | null>();

const isGreen = (c: string) => GREENS.includes(c.trim().toLowerCase());

/* a light line is the figure's front; darker ones sit behind it */
function bright(c: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return true;
  const n = parseInt(m[1]!, 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 140;
}

/* the smallest shape around a set of points */
function hull(pts: P2[]): P2[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo: P2[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: P2[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]!;
    while (up.length >= 2 && cross(up[up.length - 2]!, up[up.length - 1]!, q) <= 0) up.pop();
    up.push(q);
  }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}

const polyPath = (poly: P2[]) => (poly.length < 3 ? '' : `M${poly.map(q => `${num(q.x, 2)} ${num(q.y, 2)}`).join('L')}Z`);
const area = (poly: P2[]) => Math.abs(poly.reduce((s, q, i) => { const r = poly[(i + 1) % poly.length]!; return s + q.x * r.y - r.x * q.y; }, 0)) / 2;

/** Draws a library figure outline-only. Null when there's no such figure. */
export function figureIcon(id: string): FigureIconDrawing | null {
  if (cache.has(id)) return cache.get(id)!;
  const sc = libraryScene(id);
  const model = sc && renderScene(sc);
  if (!model) {
    cache.set(id, null);
    return null;
  }
  const lines: FigureIconPath[] = [];
  const greens: { d: string; size: number; fill: boolean; soft?: boolean }[] = [];
  let box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const grow = (b: typeof box) => (box = { minX: Math.min(box.minX, b.minX), minY: Math.min(box.minY, b.minY), maxX: Math.max(box.maxX, b.maxX), maxY: Math.max(box.maxY, b.maxY) });
  model.layers.forEach((layer, i) => {
    const hide = occluders(model.layers, i);
    let drew = false;
    for (const s of layer.strokes) {
      /* the outline, and the edges between faces drawn faint, so a box still reads as a box */
      if (s.kind !== 'outline' && s.kind !== 'crease') continue;
      const d = curvesToPath(hide.length ? clipCurves(s.curves, hide) : s.curves, 2);
      if (!d) continue;
      lines.push({ d, tone: isGreen(s.style.color) ? 'green' : s.kind === 'outline' && bright(s.style.color) ? 'main' : 'dim' });
      drew = true;
    }
    /* green dots on a face become one flat green shape over the dots you can see */
    const seen = layer.dots.filter(g => isGreen(g.color)).flatMap(g => (hide.length ? g.dots.filter(t => !hide.some(poly => insideDepth(t.c, poly) > 0.05)) : g.dots));
    if (seen.length >= 3) {
      const h = hull(seen.map(t => t.c));
      const d = polyPath(h);
      if (d) greens.push({ d, size: area(h), fill: true, soft: true });
    }
    const dc = layer.decal;
    if (dc && isGreen(dc.color)) {
      if (dc.mode === 'fill' && dc.parts?.length) greens.push({ d: dc.parts.filter(p => !p.cut).map(p => p.d).join(''), size: (layer.bbox.maxX - layer.bbox.minX) * (layer.bbox.maxY - layer.bbox.minY), fill: true });
      else if (dc.d) greens.push({ d: dc.d, size: 0, fill: dc.mode === 'fill' });
    }
    if (drew) grow(layer.bbox);
  });
  if (!lines.length || !Number.isFinite(box.minX)) {
    cache.set(id, null);
    return null;
  }
  /* one green part: the largest, so a surface of green specks doesn't turn into confetti */
  const green = greens.sort((a, b) => b.size - a.size)[0];
  const paths: FigureIconPath[] = [...lines.filter(l => l.tone === 'dim'), ...(green ? [{ d: green.d, tone: 'green' as const, fill: green.fill, soft: green.soft }] : []), ...lines.filter(l => l.tone !== 'dim')];
  /* square, around the figure, with a little room for the line */
  const w = box.maxX - box.minX;
  const h = box.maxY - box.minY;
  const side = Math.max(w, h) * 1.08;
  const out: FigureIconDrawing = { viewBox: `${num(box.minX + w / 2 - side / 2, 1)} ${num(box.minY + h / 2 - side / 2, 1)} ${num(side, 1)} ${num(side, 1)}`, side, paths };
  cache.set(id, out);
  return out;
}

/* ---------- drawn in the background, one at a time, so a page never stalls ---------- */

const waiting: (() => void)[] = [];
let busy = false;
function pump() {
  if (busy) return;
  const job = waiting.shift();
  if (!job) return;
  busy = true;
  setTimeout(() => {
    try {
      job();
    } finally {
      busy = false;
      pump();
    }
  }, 0);
}

/** Starts drawing these figures before they're needed. */
export function warmFigureIcons(ids: string[]) {
  for (const id of ids) if (!cache.has(id)) waiting.push(() => void figureIcon(id));
  pump();
}

/** A figure's small drawing, once it's ready (null until then). */
export function useFigureIcon(id: string): FigureIconDrawing | null {
  const [f, setF] = useState(() => cache.get(id) ?? null);
  useEffect(() => {
    if (cache.has(id)) {
      setF(cache.get(id) ?? null);
      return;
    }
    let live = true;
    waiting.unshift(() => {
      const out = figureIcon(id);
      if (live) setF(out);
    });
    pump();
    return () => {
      live = false;
    };
  }, [id]);
  return f;
}
