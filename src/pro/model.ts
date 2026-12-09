/* Pro: a design as a stack of layers on a free canvas. Everything is in card
   pixels (a 4:5 card is 1200×1500), each layer a box that can be moved,
   scaled, turned, hidden and locked. A layer keeps what it is (words stay
   words, a chart keeps its numbers) so it can still be edited. */
import type { ChartSpec } from '../social/chart';
import type { PostImage } from '../social/images';
import type { CardSize, FontSpec, PostGround } from '../social/layout';
import type { FigureIcon, FigureRef } from '../social/types';

/** A box inside a layer's box, as shares of its width and height (a drawing larger than what shows of it). */
export interface Rect01 {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface LayerBase {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** degrees, clockwise */
  rot: number;
  opacity: number;
  hidden: boolean;
  locked: boolean;
}

export interface TextLayer extends LayerBase {
  kind: 'text';
  /** *stars* round words show them in the highlight colour; \n breaks a line */
  text: string;
  font: FontSpec;
  color: string;
  hl: string;
  align: 'left' | 'center' | 'right';
  /** line height, as a multiple of the size */
  leading: number;
}

export interface ImageLayer extends LayerBase {
  kind: 'image';
  /** the picture, how far it is zoomed and the point kept in view; null: an empty slot waiting for one */
  image: PostImage | null;
  radius: number;
  /** a hairline round it, or none */
  border: string | null;
}

/** A part of the design kept as a picture: the background, or something drawn that has no editable form. */
export interface RasterLayer extends LayerBase {
  kind: 'raster';
  imageId: string;
}

export interface LogoLayer extends LayerBase {
  kind: 'logo';
  variant: 'lockup' | 'mark';
  color: 'green' | 'black' | 'white';
}

export interface ChartLayer extends LayerBase {
  kind: 'chart';
  chart: ChartSpec;
  /** the ground its colours are for */
  ground: PostGround;
  /** drawn on Strike Green (a green panel) */
  green: boolean;
  /** no panel of its own: no padding, labels may run past the box */
  bare: boolean;
}

export interface FigureLayer extends LayerBase {
  kind: 'figure';
  ref: FigureRef;
  icon: FigureIcon | null;
  ground: PostGround;
  faces: 'panel' | 'ground';
  /** where the whole artboard sits in the box (the box shows part of it) */
  inner: Rect01;
}

export interface ShapeLayer extends LayerBase {
  kind: 'shape';
  shape: 'rect' | 'ellipse' | 'line';
  fill: string | null;
  /** top to bottom; wins over fill */
  gradient: string[] | null;
  stroke: string | null;
  strokeWidth: number;
  radius: number;
  /** the poster grid drawn faintly inside, in this colour */
  grid: string | null;
}

/** What a dots layer is made from. */
export type DotsSource =
  | { kind: 'image'; image: PostImage }
  | { kind: 'figure'; ref: FigureRef; icon: FigureIcon | null }
  | { kind: 'words'; text: string; weight: number }
  | { kind: 'mark' };

/** A picture, drawing, word or the Strike mark redrawn in Strike dots. */
export interface DotsLayer extends LayerBase {
  kind: 'dots';
  source: DotsSource;
  /** round or square: always the person's choice */
  shape: 'round' | 'square';
  /** px between dots */
  spacing: number;
  /** the largest dot, as a share of the spacing */
  dot: number;
  contrast: number;
  density: number;
  invert: boolean;
  color: string;
}

export type Layer = TextLayer | ImageLayer | RasterLayer | LogoLayer | ChartLayer | FigureLayer | ShapeLayer | DotsLayer;
export type LayerKind = Layer['kind'];

export interface ProDoc {
  id: string;
  name: string;
  size: CardSize;
  w: number;
  h: number;
  ground: PostGround;
  /** the canvas colour, under every layer */
  background: string;
  /** bottom to top */
  layers: Layer[];
  /** the gallery post it was opened from */
  from: { postId: string } | null;
  created: number;
  updated: number;
}

export const KIND_NAME: Record<LayerKind, string> = {
  text: 'Words',
  image: 'Picture',
  raster: 'Frozen picture',
  logo: 'Logo',
  chart: 'Chart',
  figure: 'Illustration',
  shape: 'Shape',
  dots: 'Dots',
};

let n = 0;
export const newId = (prefix = 'l') => `${prefix}${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** The brand's colours, offered first wherever a colour is picked. */
export const SWATCHES: { value: string; name: string }[] = [
  { value: '#F9F9F9', name: 'White' },
  { value: '#0C0C0C', name: 'Black' },
  { value: '#10B981', name: 'Strike Green' },
  { value: '#60E9A1', name: 'Mint' },
  { value: '#017857', name: 'Deep green' },
  { value: '#8A8F98', name: 'Gray' },
  { value: '#141416', name: 'Panel' },
  { value: '#D0D6E0', name: 'Light gray' },
];

/** The four corners of a layer's box after turning, in card px. */
export function corners(l: Pick<LayerBase, 'x' | 'y' | 'w' | 'h' | 'rot'>): { x: number; y: number }[] {
  const cx = l.x + l.w / 2;
  const cy = l.y + l.h / 2;
  const a = (l.rot * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [
    [-l.w / 2, -l.h / 2],
    [l.w / 2, -l.h / 2],
    [l.w / 2, l.h / 2],
    [-l.w / 2, l.h / 2],
  ].map(([dx, dy]) => ({ x: cx + dx! * c - dy! * s, y: cy + dx! * s + dy! * c }));
}

/** The upright box round a layer, turned or not. */
export function bounds(l: Pick<LayerBase, 'x' | 'y' | 'w' | 'h' | 'rot'>): { x: number; y: number; w: number; h: number } {
  if (!l.rot) return { x: l.x, y: l.y, w: l.w, h: l.h };
  const pts = corners(l);
  const xs = pts.map(p => p.x);
  const ys = pts.map(p => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** The upright box round several layers. */
export function boundsOf(list: Pick<LayerBase, 'x' | 'y' | 'w' | 'h' | 'rot'>[]): { x: number; y: number; w: number; h: number } | null {
  if (!list.length) return null;
  const bs = list.map(bounds);
  const x = Math.min(...bs.map(b => b.x));
  const y = Math.min(...bs.map(b => b.y));
  return { x, y, w: Math.max(...bs.map(b => b.x + b.w)) - x, h: Math.max(...bs.map(b => b.y + b.h)) - y };
}

/** Whether a card point falls on a layer, turned or not. */
export function hits(l: Pick<LayerBase, 'x' | 'y' | 'w' | 'h' | 'rot'>, px: number, py: number, pad = 0): boolean {
  const cx = l.x + l.w / 2;
  const cy = l.y + l.h / 2;
  const a = (-l.rot * Math.PI) / 180;
  const dx = px - cx;
  const dy = py - cy;
  const lx = dx * Math.cos(a) - dy * Math.sin(a);
  const ly = dx * Math.sin(a) + dy * Math.cos(a);
  return Math.abs(lx) <= l.w / 2 + pad && Math.abs(ly) <= l.h / 2 + pad;
}

/** The topmost layer under a point that can be picked (shown and not locked). */
export function layerAt(layers: Layer[], px: number, py: number, pad = 0): Layer | null {
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i]!;
    if (l.hidden || l.locked) continue;
    if (hits(l, px, py, pad)) return l;
  }
  return null;
}

/** Layers whose upright box meets a rectangle (a marquee). */
export function layersIn(layers: Layer[], r: { x: number; y: number; w: number; h: number }): Layer[] {
  return layers.filter(l => {
    if (l.hidden || l.locked) return false;
    const b = bounds(l);
    return b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y;
  });
}

/** Move the layers with these ids one step up (+1) or down (−1) the stack, or to the top or bottom. */
export function restack(layers: Layer[], ids: string[], to: 'up' | 'down' | 'top' | 'bottom'): Layer[] {
  const pick = new Set(ids);
  if (to === 'top') return [...layers.filter(l => !pick.has(l.id)), ...layers.filter(l => pick.has(l.id))];
  if (to === 'bottom') {
    /* above the locked layers at the very bottom (the background): under them it couldn't be seen */
    const rest = layers.filter(l => !pick.has(l.id));
    let floor = 0;
    while (floor < rest.length && rest[floor]!.locked) floor++;
    return [...rest.slice(0, floor), ...layers.filter(l => pick.has(l.id)), ...rest.slice(floor)];
  }
  const out = [...layers];
  if (to === 'up') {
    for (let i = out.length - 2; i >= 0; i--)
      if (pick.has(out[i]!.id) && !pick.has(out[i + 1]!.id)) [out[i], out[i + 1]] = [out[i + 1]!, out[i]!];
  } else {
    for (let i = 1; i < out.length; i++)
      if (pick.has(out[i]!.id) && !pick.has(out[i - 1]!.id)) [out[i], out[i - 1]] = [out[i - 1]!, out[i]!];
  }
  return out;
}

/** Move one layer to a place in the stack (0 is the bottom), as the layer list drags it. */
export function moveTo(layers: Layer[], id: string, index: number): Layer[] {
  const from = layers.findIndex(l => l.id === id);
  if (from < 0) return layers;
  const out = [...layers];
  const [l] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, index)), 0, l!);
  return out;
}

/** Line up layers on one edge or centre: of the selection's box, or of the card when one layer is chosen. */
export function align(layers: Layer[], ids: string[], how: 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom', card: { w: number; h: number }): Layer[] {
  const chosen = layers.filter(l => ids.includes(l.id) && !l.locked);
  const box = chosen.length > 1 ? boundsOf(chosen)! : { x: 0, y: 0, w: card.w, h: card.h };
  return layers.map(l => {
    if (!chosen.includes(l)) return l;
    const b = bounds(l);
    let dx = 0;
    let dy = 0;
    if (how === 'left') dx = box.x - b.x;
    if (how === 'hcenter') dx = box.x + box.w / 2 - (b.x + b.w / 2);
    if (how === 'right') dx = box.x + box.w - (b.x + b.w);
    if (how === 'top') dy = box.y - b.y;
    if (how === 'vcenter') dy = box.y + box.h / 2 - (b.y + b.h / 2);
    if (how === 'bottom') dy = box.y + box.h - (b.y + b.h);
    return { ...l, x: l.x + dx, y: l.y + dy };
  });
}

/** Even gaps between three or more layers, across or down. */
export function distribute(layers: Layer[], ids: string[], axis: 'x' | 'y'): Layer[] {
  const chosen = layers.filter(l => ids.includes(l.id) && !l.locked);
  if (chosen.length < 3) return layers;
  const sorted = [...chosen].sort((a, b) => (axis === 'x' ? bounds(a).x - bounds(b).x : bounds(a).y - bounds(b).y));
  const bs = sorted.map(bounds);
  const start = axis === 'x' ? bs[0]!.x : bs[0]!.y;
  const end = axis === 'x' ? bs[bs.length - 1]!.x + bs[bs.length - 1]!.w : bs[bs.length - 1]!.y + bs[bs.length - 1]!.h;
  const total = bs.reduce((s, b) => s + (axis === 'x' ? b.w : b.h), 0);
  const gap = (end - start - total) / (sorted.length - 1);
  const moved = new Map<string, number>();
  let at = start;
  sorted.forEach((l, i) => {
    const b = bs[i]!;
    moved.set(l.id, at - (axis === 'x' ? b.x : b.y));
    at += (axis === 'x' ? b.w : b.h) + gap;
  });
  return layers.map(l => (moved.has(l.id) ? (axis === 'x' ? { ...l, x: l.x + moved.get(l.id)! } : { ...l, y: l.y + moved.get(l.id)! }) : l));
}

/** A copy of layers with new ids, nudged so they don't sit exactly on the originals. */
export function copies(list: Layer[], offset = 24): Layer[] {
  return list.map(l => ({ ...structuredClone(l), id: newId(), name: l.name.endsWith(' copy') ? l.name : `${l.name} copy`, x: l.x + offset, y: l.y + offset, locked: false }));
}
