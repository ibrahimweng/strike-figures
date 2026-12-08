/* A listing's company logo, redrawn as a grid of gray dots (squares with soft
   corners): the shape read once into a coverage map, then one dot per grid
   cell, full where the logo covers its cell and smaller along the edges. */
import { svgImage } from '../anim/encode';
import { logoFile } from '../engine/logo';
import { SQUARE_HALF, squareDotAt } from '../engine/square';
import type { ListingPlan } from './layout';
import type { FigureIcon } from './types';

export interface DotMask {
  /** the map's side, px */
  size: number;
  /** summed coverage (0–1 per px), (size + 1)² with a zero row and column first */
  sat: Float64Array;
  /** where the logo's shape is on the map */
  box: { x0: number; y0: number; x1: number; y1: number };
  /** a ticker in letters: a long, low shape, set larger so it runs off like a logo does */
  letters: boolean;
}

const RES = 720;
const masks = new Map<string, Promise<DotMask | null>>();

/** The logo's coverage map (cached): a logo file's shapes, or a ticker set in Geist. The Strike mark is never redrawn, so it has none. */
export function dotMask(icon: FigureIcon | null): Promise<DotMask | null> {
  if (!icon || icon.kind === 'strike' || (icon.kind === 'svg' && !icon.paths.length)) return Promise.resolve(null);
  const key = icon.kind === 'svg' ? JSON.stringify([icon.paths, icon.cut ?? null, icon.evenodd ?? null]) : `text|${tickerOf(icon.text)}`;
  let p = masks.get(key);
  if (!p) {
    if (masks.size > 24) masks.delete(masks.keys().next().value!);
    p = build(icon).catch(() => null);
    masks.set(key, p);
  }
  return p;
}

const tickerOf = (t: string) => t.replace(/\s+/g, ' ').trim().slice(0, 6) || 'XYZ';

async function build(icon: Exclude<FigureIcon, { kind: 'strike' }>): Promise<DotMask | null> {
  const c = document.createElement('canvas');
  c.width = c.height = RES;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, RES, RES);
  if (icon.kind === 'svg') {
    /* the logo file as the coin uses it: its shapes black, the cut-outs white */
    const img = await svgImage(logoFile(icon, 'logo'), RES, RES);
    ctx.drawImage(img, 0, 0, RES, RES);
  } else {
    const text = tickerOf(icon.text);
    const font = (px: number) => `600 ${px}px "Geist Variable", ui-sans-serif, system-ui, sans-serif`;
    ctx.font = font(200);
    const w = ctx.measureText(text).width || 1;
    const px = Math.min(RES * 0.5, (200 * RES * 0.92) / w);
    ctx.font = font(px);
    ctx.fillStyle = '#000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, RES / 2, RES / 2);
  }
  const data = ctx.getImageData(0, 0, RES, RES).data;
  const N = RES + 1;
  const sat = new Float64Array(N * N);
  let x0 = RES;
  let y0 = RES;
  let x1 = 0;
  let y1 = 0;
  for (let y = 0; y < RES; y++) {
    let row = 0;
    for (let x = 0; x < RES; x++) {
      const i = (y * RES + x) * 4;
      const cov = 1 - (data[i]! + data[i + 1]! + data[i + 2]!) / 765;
      row += cov;
      sat[(y + 1) * N + x + 1] = sat[y * N + x + 1]! + row;
      if (cov > 0.3) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 <= x0 || y1 <= y0) return null;
  return { size: RES, sat, box: { x0, y0, x1: x1 + 1, y1: y1 + 1 }, letters: icon.kind === 'text' };
}

/** How much of the map's rectangle the logo covers, 0–1. */
function coverage(m: DotMask, ax: number, ay: number, bx: number, by: number): number {
  const N = m.size + 1;
  const x0 = Math.max(0, Math.min(m.size, Math.floor(ax)));
  const y0 = Math.max(0, Math.min(m.size, Math.floor(ay)));
  const x1 = Math.max(0, Math.min(m.size, Math.ceil(bx)));
  const y1 = Math.max(0, Math.min(m.size, Math.ceil(by)));
  const area = (x1 - x0) * (y1 - y0);
  if (area <= 0) return 0;
  const s = m.sat;
  return (s[y1 * N + x1]! - s[y0 * N + x1]! - s[y1 * N + x0]! + s[y0 * N + x0]!) / area;
}

/** Where the logo's shape lands on the card: as large as its box allows, kept to the box's edges the plan names. */
export function dotsPlace(m: DotMask, d: ListingPlan['dots']) {
  const b = m.box;
  const cw = b.x1 - b.x0;
  const ch = b.y1 - b.y0;
  if (m.letters && d.panel) {
    /* a ticker in letters: across its panel from the cross, a little past the far edge, level in the middle */
    const k = Math.min((d.box.w * 1.12) / cw, (d.clip.h * 0.8) / ch);
    const w = cw * k;
    const h = ch * k;
    return { x: d.right ? d.box.x + d.box.w - w : d.box.x, y: d.clip.y + (d.clip.h - h) / 2, w, h, k };
  }
  const k = m.letters ? Math.min((d.box.w * 1.2) / cw, (d.box.h * 0.62) / ch) : Math.min(d.box.w / cw, d.box.h / ch);
  const w = cw * k;
  const h = ch * k;
  return { x: d.right ? d.box.x + d.box.w - w : d.box.x, y: d.bottom ? d.box.y + d.box.h - h : d.box.y, w, h, k };
}

/** The logo in dots on the card, clipped by the caller. The grid starts at the corner the logo keeps to, so its edge lines up with the panel's. */
export function drawLogoDots(ctx: CanvasRenderingContext2D, m: DotMask, d: ListingPlan['dots'], color: string) {
  const p = dotsPlace(m, d);
  const step = d.step;
  const ax = d.right ? p.x + p.w : p.x;
  const ay = d.bottom ? p.y + p.h : p.y;
  const left = Math.max(d.clip.x, p.x);
  const right = Math.min(d.clip.x + d.clip.w, p.x + p.w);
  const top = Math.max(d.clip.y, p.y);
  const bottom = Math.min(d.clip.y + d.clip.h, p.y + p.h);
  if (right <= left || bottom <= top) return;
  /* a square dot weighs what a round dot of 0.36 of the step would */
  const hMax = step * 0.36 * SQUARE_HALF;
  const toMap = (v: number, o: number, b0: number) => b0 + (v - o) / p.k;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = Math.floor((left - ax) / step); (i + 0.5) * step + ax < right + step / 2; i++) {
    const cx = ax + (i + 0.5) * step;
    if (cx < left - step / 2) continue;
    for (let j = Math.floor((top - ay) / step); (j + 0.5) * step + ay < bottom + step / 2; j++) {
      const cy = ay + (j + 0.5) * step;
      if (cy < top - step / 2) continue;
      const cov = coverage(m, toMap(cx - step / 2, p.x, m.box.x0), toMap(cy - step / 2, p.y, m.box.y0), toMap(cx + step / 2, p.x, m.box.x0), toMap(cy + step / 2, p.y, m.box.y0));
      /* a dot matrix: whole dots where the logo fills the cell, a smaller one where it only clips it */
      if (cov < 0.3) continue;
      squareDotAt(ctx, cx, cy, cov >= 0.5 ? hMax : hMax * 0.72);
    }
  }
  ctx.fill();
}
