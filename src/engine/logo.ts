/* A logo from an SVG file, read the way the file paints it, so it can be
   drawn in one color on a face (the coin's).

   Each shape keeps its own outline and fill rule, and shapes are painted in
   the file's order, so overlapping shapes never cancel each other out.
   Colors decide what the logo is:
   - a solid square or circle at the bottom that everything else sits on is
     the logo's background or badge: it is dropped (the coin is the badge);
   - shapes in that background's color, painted over the logo, are cut-outs:
     they are painted in the face's color;
   - with no background, white shapes over the logo are its cut-outs;
   - everything else is the logo, in the highlight color.
   The result is scaled to the logo itself, not to its background.

   The reader is plain code (no browser DOM), so tests can run it. */
import { cmdsBounds, cmdsToPath, mapCmds, parsePath, parseTransform, type Affine, type Cmd } from './decal';

export interface LogoShapes {
  /** path data, normalised to a 1×1 box centred on 0, in paint order */
  paths: string[];
  /** painted in the face's color: the logo's cut-outs */
  cut: boolean[];
  /** filled by the even-odd rule */
  evenodd: boolean[];
  /** what was taken away: the square or circle the logo sat on */
  dropped: 'square' | 'circle' | null;
  /** every shape in the file, in paint order, with what it became: so a person can hide one or bring one back (see relogo) */
  parts: LogoPart[];
}

/** One shape of a logo file. */
export interface LogoPart {
  /** its outline, in a 1×1 box centred on the whole file */
  d: string;
  /** its color in the file */
  color: string;
  alpha: number;
  evenodd: boolean;
  /** what it is on the coin: the logo, a hole in it, or not drawn */
  role: 'logo' | 'hole' | 'off';
  /** a person's choice, which wins over the rules */
  user?: 'show' | 'hide';
  /** the symbol punched out of a one-shape badge: the index of that badge (a hole in it while it shows) */
  holeOf?: number;
}

/* ---------- a small XML reader ---------- */

export interface XEl {
  tag: string;
  attrs: Record<string, string>;
  children: XEl[];
  text: string;
}

const BASIC: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decode(v: string, ents: Record<string, string>): string {
  return v.replace(/&(#x[0-9a-f]+|#\d+|[\w.-]+);/gi, (m, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return BASIC[e] ?? ents[e] ?? m;
  });
}

/** Parse XML into elements (namespace prefixes dropped from tag names). Null when there is no root. */
export function parseXml(src: string): XEl | null {
  const ents: Record<string, string> = {};
  for (const [, k, v] of src.matchAll(/<!ENTITY\s+([\w.-]+)\s+"([^"]*)"\s*>/g)) ents[k!] = v!;
  const root: XEl = { tag: '#root', attrs: {}, children: [], text: '' };
  const stack: XEl[] = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^[>]|\[[\s\S]*?\])*>|<\/\s*([^\s>]+)\s*>|<([^\s/>!?]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/gi;
  for (const m of src.matchAll(re)) {
    const top = stack[stack.length - 1]!;
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2] !== undefined) {
      const name = m[2].replace(/^.*:/, '').toLowerCase();
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i]!.tag === name) {
          stack.length = i;
          break;
        }
      }
    } else if (m[3] !== undefined) {
      const el: XEl = { tag: m[3].replace(/^.*:/, '').toLowerCase(), attrs: {}, children: [], text: '' };
      for (const a of (m[4] ?? '').matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) el.attrs[a[1]!] = decode(a[2] ?? a[3] ?? '', ents);
      top.children.push(el);
      if (!m[5]) stack.push(el);
    } else if (m[6] !== undefined) top.text += decode(m[6], ents);
  }
  return root.children.find(c => c.tag === 'svg') ?? root.children[0] ?? null;
}

/* ---------- styles: the style attribute, <style> rules, presentation attributes ---------- */

interface Rule {
  tag: string | null;
  id: string | null;
  classes: string[];
  spec: number;
  order: number;
  decls: Record<string, string>;
}

function decls(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of text.split(';')) {
    const i = part.indexOf(':');
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase();
    const v = part
      .slice(i + 1)
      .replace(/!important/i, '')
      .trim();
    if (k && v) out[k] = v;
  }
  return out;
}

function cssRules(css: string): Rule[] {
  const out: Rule[] = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, sel, body] of clean.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const d = decls(body!);
    for (const raw of sel!.split(',')) {
      const s = raw.trim();
      /* simple selectors only: tag, .class, #id and their compounds */
      if (!s || !/^[\w-]*(?:[.#][\w-]+)*$/.test(s)) continue;
      const tag = /^[\w-]+/.exec(s)?.[0]?.toLowerCase() ?? null;
      const id = /#([\w-]+)/.exec(s)?.[1] ?? null;
      const classes = [...s.matchAll(/\.([\w-]+)/g)].map(c => c[1]!);
      out.push({ tag, id, classes, spec: (id ? 100 : 0) + classes.length * 10 + (tag ? 1 : 0), order: out.length, decls: d });
    }
  }
  return out;
}

/* ---------- colors ---------- */

type RGB = [number, number, number];

const NAMED: Record<string, RGB> = {
  black: [0, 0, 0],
  white: [255, 255, 255],
  red: [255, 0, 0],
  green: [0, 128, 0],
  lime: [0, 255, 0],
  blue: [0, 0, 255],
  yellow: [255, 255, 0],
  orange: [255, 165, 0],
  purple: [128, 0, 128],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  silver: [192, 192, 192],
  navy: [0, 0, 128],
  teal: [0, 128, 128],
  maroon: [128, 0, 0],
};

/** A color and its alpha, or null for no paint. */
function parseColor(v: string): { rgb: RGB; a: number } | null {
  const s = v.trim().toLowerCase();
  if (!s || s === 'none' || s === 'transparent') return null;
  const hex = /^#([0-9a-f]{3,8})$/.exec(s)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map(c => c + c).join('') : hex;
    const n = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return { rgb: [n(0), n(2), n(4)], a: full.length === 8 ? n(6) / 255 : 1 };
  }
  const fn = /^rgba?\(([^)]*)\)$/.exec(s)?.[1];
  if (fn) {
    const p = fn.split(/[\s,/]+/).filter(Boolean);
    const ch = (x: string | undefined) => (x?.endsWith('%') ? (parseFloat(x) * 255) / 100 : Number(x ?? 0));
    const a = p[3] === undefined ? 1 : p[3].endsWith('%') ? parseFloat(p[3]) / 100 : Number(p[3]);
    return { rgb: [ch(p[0]), ch(p[1]), ch(p[2])], a };
  }
  const named = NAMED[s];
  return named ? { rgb: named, a: 1 } : { rgb: [128, 128, 128], a: 1 };
}

const near = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 40;
const isWhite = (c: RGB) => c[0] >= 235 && c[1] >= 235 && c[2] >= 235;

/* ---------- shapes ---------- */

interface Shape {
  cmds: Cmd[];
  rgb: RGB;
  evenodd: boolean;
  /** how opaque it is painted */
  alpha: number;
  /** a person's choice, which wins over the rules */
  user?: 'show' | 'hide';
  /** the symbol punched out of a one-shape badge: the index of that badge (a hole in it while it shows) */
  holeOf?: number;
}

const IDENT: Affine = [1, 0, 0, 1, 0, 0];
const mul = (m: Affine, n: Affine): Affine => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

const SKIP = new Set(['defs', 'clippath', 'mask', 'symbol', 'pattern', 'marker', 'title', 'desc', 'metadata', 'style', 'lineargradient', 'radialgradient', 'filter', 'script', 'foreignobject']);
const GROUPS = new Set(['svg', 'g', 'a', 'switch']);

/** Why a file gave no logo, said so the person can fix it. */
export class LogoError extends Error {}

/** Read an SVG file into a one-color logo (see the top of this file). Throws a LogoError saying why when there is nothing to draw. */
export function importLogo(text: string): LogoShapes {
  const root = parseXml(text);
  if (!root || root.tag !== 'svg') throw new LogoError('It is not an SVG file.');
  const byId = new Map<string, XEl>();
  const parent = new Map<XEl, XEl>();
  let css = '';
  const index = (el: XEl) => {
    if (el.attrs.id) byId.set(el.attrs.id, el);
    if (el.tag === 'style') css += `${el.text}\n`;
    for (const c of el.children) {
      parent.set(c, el);
      index(c);
    }
  };
  index(root);
  const rules = cssRules(css);
  const vb = (root.attrs.viewBox ?? '').trim().split(/[\s,]+/).map(Number);
  const vw = vb.length === 4 && vb[2]! > 0 ? vb[2]! : parseFloat(root.attrs.width ?? '') || 100;
  const vh = vb.length === 4 && vb[3]! > 0 ? vb[3]! : parseFloat(root.attrs.height ?? '') || 100;

  const own = (el: XEl, prop: string): string | undefined => {
    const inline = el.attrs.style ? decls(el.attrs.style)[prop] : undefined;
    if (inline !== undefined) return inline;
    let best: Rule | null = null;
    const cls = (el.attrs.class ?? '').split(/\s+/).filter(Boolean);
    for (const r of rules) {
      if (r.decls[prop] === undefined) continue;
      if (r.tag && r.tag !== el.tag) continue;
      if (r.id && r.id !== el.attrs.id) continue;
      if (!r.classes.every(c => cls.includes(c))) continue;
      if (!best || r.spec > best.spec || (r.spec === best.spec && r.order > best.order)) best = r;
    }
    return best ? best.decls[prop] : el.attrs[prop];
  };

  /** A gradient's color: the average of its stops (following its href). */
  const gradient = (id: string, depth = 0): { rgb: RGB; a: number } | null => {
    const g = byId.get(id);
    if (!g || depth > 4) return null;
    const stops = g.children.filter(c => c.tag === 'stop');
    if (!stops.length) {
      const href = g.attrs.href ?? g.attrs['xlink:href'];
      return href?.startsWith('#') ? gradient(href.slice(1), depth + 1) : null;
    }
    const cs = stops.map(s => {
      const c = parseColor(own(s, 'stop-color') ?? 'black');
      const o = Number(own(s, 'stop-opacity') ?? 1);
      return c ? { rgb: c.rgb, a: c.a * o } : null;
    });
    const ok = cs.filter((c): c is { rgb: RGB; a: number } => !!c);
    if (!ok.length) return null;
    const avg = (k: 0 | 1 | 2) => ok.reduce((s, c) => s + c.rgb[k], 0) / ok.length;
    return { rgb: [avg(0), avg(1), avg(2)], a: Math.max(...ok.map(c => c.a)) };
  };

  const num = (v: string | undefined, of: number) => {
    if (!v) return 0;
    const n = parseFloat(v);
    return Number.isFinite(n) ? (v.trim().endsWith('%') ? (n / 100) * of : n) : 0;
  };

  const shapes: Shape[] = [];
  let lines = 0;
  let pictures = 0;
  let words = 0;

  interface Ctx {
    fill: string;
    rule: string;
    fillOpacity: number;
    color: string;
    hidden: boolean;
    alpha: number;
    m: Affine;
  }

  const pathOf = (el: XEl): string => {
    const a = el.attrs;
    switch (el.tag) {
      case 'path':
        return a.d ?? '';
      case 'rect': {
        const x = num(a.x, vw);
        const y = num(a.y, vh);
        const w = num(a.width, vw);
        const h = num(a.height, vh);
        if (w <= 0 || h <= 0) return '';
        let rx = a.rx !== undefined ? num(a.rx, vw) : a.ry !== undefined ? num(a.ry, vh) : 0;
        let ry = a.ry !== undefined ? num(a.ry, vh) : rx;
        rx = Math.min(rx, w / 2);
        ry = Math.min(ry, h / 2);
        if (!rx || !ry) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
        return `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`;
      }
      case 'circle':
      case 'ellipse': {
        const cx = num(a.cx, vw);
        const cy = num(a.cy, vh);
        const rx = el.tag === 'circle' ? num(a.r, Math.hypot(vw, vh) / Math.SQRT2) : num(a.rx, vw);
        const ry = el.tag === 'circle' ? rx : num(a.ry, vh);
        if (rx <= 0 || ry <= 0) return '';
        return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
      }
      case 'polygon':
      case 'polyline': {
        const p = (a.points ?? '').trim().split(/[\s,]+/).map(Number);
        if (p.length < 6) return '';
        let d = `M${p[0]} ${p[1]}`;
        for (let i = 2; i + 1 < p.length; i += 2) d += `L${p[i]} ${p[i + 1]}`;
        return `${d}Z`;
      }
      default:
        return '';
    }
  };

  const walk = (el: XEl, ctx: Ctx, depth: number) => {
    if (depth > 40) return;
    const tag = el.tag;
    if (SKIP.has(tag)) return;
    if (tag === 'image') {
      pictures++;
      return;
    }
    if (tag === 'text') {
      words++;
      return;
    }
    if (own(el, 'display') === 'none') return;
    const pick = (prop: string, inherited: string) => {
      const v = own(el, prop);
      return v === undefined || v === 'inherit' ? inherited : v;
    };
    const vis = own(el, 'visibility');
    const next: Ctx = {
      fill: pick('fill', ctx.fill),
      rule: pick('fill-rule', ctx.rule),
      fillOpacity: Number(pick('fill-opacity', String(ctx.fillOpacity))) || 0,
      color: pick('color', ctx.color),
      hidden: vis === 'hidden' || vis === 'collapse' ? true : vis === 'visible' ? false : ctx.hidden,
      alpha: ctx.alpha * (Number(own(el, 'opacity') ?? 1) || 0),
      m: mul(ctx.m, parseTransform(el.attrs.transform ?? null)),
    };
    if (tag === 'use') {
      const href = el.attrs.href ?? el.attrs['xlink:href'] ?? '';
      const target = href.startsWith('#') ? byId.get(href.slice(1)) : undefined;
      if (!target || depth > 8) return;
      const moved = { ...next, m: mul(next.m, [1, 0, 0, 1, num(el.attrs.x, vw), num(el.attrs.y, vh)]) };
      if (target.tag === 'symbol') for (const c of target.children) walk(c, moved, depth + 1);
      else walk(target, moved, depth + 1);
      return;
    }
    if (GROUPS.has(tag)) {
      const inner = tag === 'svg' && depth > 0 ? { ...next, m: mul(next.m, [1, 0, 0, 1, num(el.attrs.x, vw), num(el.attrs.y, vh)]) } : next;
      for (const c of el.children) walk(c, inner, depth + 1);
      return;
    }
    if (tag === 'line') {
      lines++;
      return;
    }
    const d = pathOf(el);
    if (!d) return;
    const fill = next.fill.trim();
    let paint: { rgb: RGB; a: number } | null;
    if (/^url\(/i.test(fill)) paint = gradient(/#([^)'"\s]+)/.exec(fill)?.[1] ?? '') ?? { rgb: [128, 128, 128], a: 1 };
    else if (fill.toLowerCase() === 'currentcolor') paint = parseColor(next.color);
    else paint = parseColor(fill);
    const stroke = own(el, 'stroke');
    if (!paint || next.hidden) {
      if (stroke && stroke !== 'none') lines++;
      return;
    }
    const alpha = paint.a * next.fillOpacity * next.alpha;
    if (alpha < 0.04) return;
    const cmds = mapCmds(parsePath(d), next.m);
    if (cmds.length < 2) return;
    shapes.push({ cmds, rgb: paint.rgb, evenodd: next.rule.trim() === 'evenodd', alpha });
  };
  const top: Ctx = { fill: 'black', rule: 'nonzero', fillOpacity: 1, color: 'black', hidden: false, alpha: 1, m: IDENT };
  /* the root svg's own presentation attributes and styles count; its viewBox origin doesn't matter (the result is re-centred) */
  walk(root, top, 0);

  if (!shapes.length) {
    if (pictures) throw new LogoError('It holds a picture, not shapes. Export the logo itself as SVG (shapes, not an embedded image).');
    if (lines) throw new LogoError('Its logo is drawn with lines (strokes). In Figma or Illustrator, use “Outline stroke”, then export the SVG again.');
    if (words) throw new LogoError('Its logo is live text. In Figma or Illustrator, outline the text (“Create outlines”), then export the SVG again.');
    throw new LogoError('It has no shapes to draw. Use an SVG made of paths or shapes.');
  }
  /* one filled shape and the rest drawn with lines: the lines are the logo, and they can't be read */
  if (lines && shapes.length === 1) throw new LogoError('Part of its logo is drawn with lines (strokes). In Figma or Illustrator, use “Outline stroke”, then export the SVG again.');
  return finish(splitBadges(shapes));
}

/* ---------- which shapes are the logo ---------- */

const GRID = 64;

/** Points along a shape's outlines, as closed loops. */
function loops(cmds: Cmd[]): { x: number; y: number }[][] {
  const out: { x: number; y: number }[][] = [];
  let cur: { x: number; y: number }[] = [];
  let at = { x: 0, y: 0 };
  for (const c of cmds) {
    if (c.k === 'M') {
      if (cur.length > 2) out.push(cur);
      cur = [c.p];
      at = c.p;
    } else if (c.k === 'L') {
      cur.push(c.p);
      at = c.p;
    } else if (c.k === 'C') {
      for (let i = 1; i <= 12; i++) {
        const t = i / 12;
        const u = 1 - t;
        cur.push({
          x: u * u * u * at.x + 3 * u * u * t * c.c1.x + 3 * u * t * t * c.c2.x + t * t * t * c.p.x,
          y: u * u * u * at.y + 3 * u * u * t * c.c1.y + 3 * u * t * t * c.c2.y + t * t * t * c.p.y,
        });
      }
      at = c.p;
    } else if (cur.length) at = cur[0]!;
  }
  if (cur.length > 2) out.push(cur);
  return out;
}

/** A shape's bounds along its outlines (control points can lie well outside a curve). */
function bounds(cmds: Cmd[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const l of loops(cmds))
    for (const p of l) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : cmdsBounds(cmds);
}

/** Which cells of the grid over `B` a shape covers (by its fill rule). */
function coverage(s: Shape, B: { minX: number; minY: number; size: number }): Uint8Array {
  const cov = new Uint8Array(GRID * GRID);
  const ls = loops(s.cmds);
  const b = bounds(s.cmds);
  const cell = B.size / GRID;
  const i0 = Math.max(0, Math.floor((b.minX - B.minX) / cell));
  const i1 = Math.min(GRID - 1, Math.ceil((b.maxX - B.minX) / cell));
  const j0 = Math.max(0, Math.floor((b.minY - B.minY) / cell));
  const j1 = Math.min(GRID - 1, Math.ceil((b.maxY - B.minY) / cell));
  for (let j = j0; j <= j1; j++) {
    const y = B.minY + (j + 0.5) * cell;
    for (let i = i0; i <= i1; i++) {
      const x = B.minX + (i + 0.5) * cell;
      let wn = 0;
      let cross = 0;
      for (const l of ls) {
        for (let k = 0; k < l.length; k++) {
          const p = l[k]!;
          const q = l[(k + 1) % l.length]!;
          if (p.y <= y !== q.y <= y) {
            const xi = p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x);
            if (xi > x) {
              cross++;
              wn += q.y > p.y ? 1 : -1;
            }
          }
        }
      }
      if (s.evenodd ? cross % 2 === 1 : wn !== 0) cov[j * GRID + i] = 1;
    }
  }
  return cov;
}

const count = (c: Uint8Array) => c.reduce((s, v) => s + v, 0);

/** One closed outline, turned to run counter-clockwise (positive area), so outlines joined in one path add up under the nonzero rule. */
function turnedUp(cmds: Cmd[]): Cmd[] {
  const pts = loops(cmds)[0] ?? [];
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    area += p.x * q.y - q.x * p.y;
  }
  if (area >= 0) return cmds;
  /* walk it backwards */
  const nodes: { p: { x: number; y: number }; seg: Cmd | null }[] = [];
  for (const c of cmds) {
    if (c.k === 'M') nodes.push({ p: c.p, seg: null });
    else if (c.k === 'L' || c.k === 'C') nodes.push({ p: c.p, seg: c });
  }
  if (nodes.length < 2) return cmds;
  const first = nodes[0]!.p;
  const last = nodes[nodes.length - 1]!.p;
  if (Math.hypot(first.x - last.x, first.y - last.y) > 1e-9) nodes.push({ p: first, seg: { k: 'L', p: first } });
  const out: Cmd[] = [{ k: 'M', p: nodes[nodes.length - 1]!.p }];
  for (let i = nodes.length - 1; i > 0; i--) {
    const seg = nodes[i]!.seg!;
    const to = nodes[i - 1]!.p;
    out.push(seg.k === 'C' ? { k: 'C', c1: seg.c2, c2: seg.c1, p: to } : { k: 'L', p: to });
  }
  out.push({ k: 'Z' });
  return out;
}

/** A path's separate outlines (each starting at a move). */
function subpaths(cmds: Cmd[]): Cmd[][] {
  const out: Cmd[][] = [];
  for (const c of cmds) {
    if (c.k === 'M' || !out.length) out.push([]);
    out[out.length - 1]!.push(c);
  }
  return out.filter(p => p.length > 1);
}

/** The grid all coverage is measured on: over every shape. */
function gridOf(all: Shape[]) {
  const B0 = bounds(all.flatMap(s => s.cmds));
  const B = { minX: B0.minX, minY: B0.minY, size: Math.max(B0.maxX - B0.minX, B0.maxY - B0.minY) || 1 };
  return { B, cell: B.size / GRID };
}

/** Whether shape `k` is a solid square or circle under everything from `first` on (`live` shapes only): a background or badge. */
function container(k: number, first: number, shapes: Shape[], covs: Uint8Array[], cell: number, live: (i: number) => boolean = () => true): 'square' | 'circle' | null {
  const b = bounds(shapes[k]!.cmds);
  const rest = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const restCov = new Uint8Array(GRID * GRID);
  for (let i = first; i < shapes.length; i++) {
    if (!live(i)) continue;
    const o = bounds(shapes[i]!.cmds);
    rest.minX = Math.min(rest.minX, o.minX);
    rest.minY = Math.min(rest.minY, o.minY);
    rest.maxX = Math.max(rest.maxX, o.maxX);
    rest.maxY = Math.max(rest.maxY, o.maxY);
    if (i !== k) covs[i]!.forEach((v, q) => v && (restCov[q] = 1));
  }
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  if (w < 0.9 * (rest.maxX - rest.minX) || h < 0.9 * (rest.maxY - rest.minY)) return null;
  const solidity = count(covs[k]!) / Math.max(1, Math.round(w / cell) * Math.round(h / cell));
  const restN = count(restCov);
  let inside = 0;
  restCov.forEach((v, q) => v && covs[k]![q] && inside++);
  if (solidity < 0.7 || restN === 0 || inside / restN < 0.85) return null;
  return solidity < 0.88 ? 'circle' : 'square';
}

/** A badge drawn as one shape with the symbol punched out of it is split in two: the badge's outline, and the symbol (its holes). */
function splitBadges(input: Shape[]): Shape[] {
  const all = [...input];
  const { B, cell } = gridOf(all);
  let cov = all.map(s => coverage(s, B));
  let first = 0;
  while (first < all.length) {
    if (all.length - first > 1 && container(first, first, all, cov, cell)) {
      first++;
      continue;
    }
    const s = all[first]!;
    const parts = subpaths(s.cmds);
    if (s.holeOf !== undefined || parts.length < 2) break;
    const boxes = parts.map(p => bounds(p));
    const area = (b: ReturnType<typeof bounds>) => (b.maxX - b.minX) * (b.maxY - b.minY);
    const o = boxes.reduce((m, b, i) => (area(b) > area(boxes[m]!) ? i : m), 0);
    const ob = boxes[o]!;
    if (!boxes.every(b => b.minX >= ob.minX - 1e-6 && b.maxX <= ob.maxX + 1e-6 && b.minY >= ob.minY - 1e-6 && b.maxY <= ob.maxY + 1e-6)) break;
    const outer: Shape = { cmds: parts[o]!, rgb: s.rgb, evenodd: s.evenodd, alpha: s.alpha };
    const inner: Shape = { cmds: parts.filter((_, i) => i !== o).flat(), rgb: s.rgb, evenodd: s.evenodd, alpha: s.alpha, holeOf: first };
    /* only a round or square badge (not a letter), with a symbol inside it (not one round hole: that is a ring) */
    const ow = ob.maxX - ob.minX;
    const oh = ob.maxY - ob.minY;
    const outerCov = coverage(outer, B);
    const fill = count(outerCov) / Math.max(1, Math.round(ow / cell) * Math.round(oh / cell));
    const aspect = ow / (oh || 1);
    const round = fill >= 0.72 && fill <= 0.84 && aspect > 0.9 && aspect < 1.11;
    const square = fill >= 0.92 && aspect > 0.8 && aspect < 1.25;
    const holes = count(outerCov) - count(coverage(s, B));
    const ib = bounds(inner.cmds);
    const innerFill = count(coverage({ ...inner, evenodd: false }, B)) / Math.max(1, Math.round((ib.maxX - ib.minX) / cell) * Math.round((ib.maxY - ib.minY) / cell));
    const ring = parts.length === 2 && innerFill >= 0.72;
    if (!(round || square) || ring || holes < 0.08 * count(outerCov) || holes > 0.6 * count(outerCov)) break;
    const trial = [...all.slice(0, first), outer, inner, ...all.slice(first + 1)];
    const trialCov = [...cov.slice(0, first), outerCov, coverage(inner, B), ...cov.slice(first + 1)];
    if (!container(first, first, trial, trialCov, cell)) break;
    /* shapes after it move up one */
    for (const t of trial) if (t.holeOf !== undefined && t !== inner && t.holeOf > first) t.holeOf++;
    all.splice(0, all.length, ...trial);
    cov = trialCov;
    first++;
  }
  return all;
}

type Role = LogoPart['role'];

/** What each shape is on the coin (see the top of this file); a person's show or hide wins. */
function classify(all: Shape[]): { roles: Role[]; dropped: LogoShapes['dropped'] } {
  const { B, cell } = gridOf(all);
  const cov = all.map(s => coverage(s, B));
  const roles: Role[] = all.map(() => 'off');
  const live = (i: number) => all[i]!.user !== 'hide';
  let first = 0;
  while (first < all.length && !live(first)) first++;
  /* the color of the surface the logo sits on: the last background or badge taken away */
  let paper: RGB | null = null;
  let dropped: LogoShapes['dropped'] = null;
  for (;;) {
    const left = all.slice(first).filter((_, i) => live(first + i)).length;
    if (left < 2 || all[first]!.user === 'show') break;
    const kind = container(first, first, all, cov, cell, live);
    if (!kind) break;
    paper = all[first]!.rgb;
    dropped = kind;
    first++;
    while (first < all.length && !live(first)) first++;
  }
  const rest = all.map((s, i) => ({ s, i })).filter(x => x.i >= first && live(x.i));
  const allWhite = rest.every(x => isWhite(x.s.rgb));
  const ink = new Uint8Array(GRID * GRID);
  /* which shape is on top in each cell, for shapes painted on a background a person brought back */
  const owner = new Int32Array(GRID * GRID).fill(-1);
  const paint = (c: Uint8Array, i: number) => c.forEach((v, k) => v && ((ink[k] = 1), (owner[k] = i)));
  const cutOut = (c: Uint8Array, i: number) => {
    c.forEach((v, k) => v && ((ink[k] = 0), (owner[k] = -1)));
    roles[i] = 'hole';
  };
  for (const { s, i } of rest) {
    const c = cov[i]!;
    const n = count(c);
    let over = 0;
    let onShown = 0;
    let under = -1;
    c.forEach((v, k) => {
      if (!v || !ink[k]) return;
      over++;
      const o = owner[k]!;
      if (o >= 0 && all[o]!.user === 'show') {
        onShown++;
        under = o;
      }
    });
    if (s.holeOf !== undefined) {
      /* the symbol punched out of a badge: a hole in it while the badge shows, else the logo */
      if (roles[s.holeOf] === 'logo' && n > 0 && over / n >= 0.5) cutOut(c, i);
      else {
        paint(c, i);
        roles[i] = 'logo';
      }
      continue;
    }
    /* on a background a person brought back, what is painted in another color shows as a hole in it */
    if (n > 0 && onShown / n >= 0.5 && under >= 0 && !near(all[under]!.rgb, s.rgb)) {
      cutOut(c, i);
      continue;
    }
    const isPaper = paper ? near(paper, s.rgb) : isWhite(s.rgb) && !allWhite;
    if (!isPaper) {
      paint(c, i);
      roles[i] = 'logo';
      continue;
    }
    /* paper-colored shapes over the logo cut it (see-through ones only shade it, so it stays whole); on the paper they don't show at all, unless a person brought one back */
    if (n > 0 && over / n >= 0.5 && s.alpha >= 0.9) cutOut(c, i);
    else if (s.user === 'show') {
      paint(c, i);
      roles[i] = 'logo';
    }
  }
  /* a person brought back a background that was taken away: it is drawn as part of the logo */
  for (let i = 0; i < first; i++) if (all[i]!.user === 'show') roles[i] = 'logo';
  return { roles, dropped: all.slice(0, first).some(s => s.user !== 'hide') ? dropped : null };
}

/** The shapes drawn on the coin: joined where they can be, scaled to the logo itself. */
function compose(all: Shape[], roles: Role[]): Pick<LogoShapes, 'paths' | 'cut' | 'evenodd'> {
  const keep = all.map((s, i) => ({ s, role: roles[i]! })).filter(k => k.role !== 'off');
  const inkShapes = keep.filter(k => k.role === 'logo');
  if (!inkShapes.length) throw new LogoError('Its logo is the same color as the background behind it, so nothing shows. Export the logo without its background, or in a color that stands out.');
  const b = bounds(inkShapes.flatMap(k => k.s.cmds));
  const size = Math.max(b.maxX - b.minX, b.maxY - b.minY) || 1;
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const norm = (p: { x: number; y: number }) => ({ x: (p.x - cx) / size, y: (p.y - cy) / size });
  /* shapes of one kind next to each other are drawn as one outline, so no hairline shows where they meet: single outlines are all
     turned the same way first, so they join even where they overlap; shapes with holes join only shapes well clear of them */
  const groups: { cmds: Cmd[]; cut: boolean; evenodd: boolean; simple: boolean; box: ReturnType<typeof bounds> }[] = [];
  const apart = (a: ReturnType<typeof bounds>, c: ReturnType<typeof bounds>) => a.maxX < c.minX || c.maxX < a.minX || a.maxY < c.minY || c.maxY < a.minY;
  for (const k of keep) {
    const cut = k.role === 'hole';
    const simple = subpaths(k.s.cmds).length === 1;
    const cmds = simple ? turnedUp(k.s.cmds) : k.s.cmds;
    const box = bounds(cmds);
    const g = groups[groups.length - 1];
    const join = g && g.cut === cut && ((g.simple && simple) || (g.evenodd === k.s.evenodd && apart(g.box, box)));
    if (join) {
      g.cmds = [...g.cmds, ...cmds];
      g.simple = g.simple && simple;
      g.box = { minX: Math.min(g.box.minX, box.minX), minY: Math.min(g.box.minY, box.minY), maxX: Math.max(g.box.maxX, box.maxX), maxY: Math.max(g.box.maxY, box.maxY) };
    } else groups.push({ cmds, cut, evenodd: simple ? false : k.s.evenodd, simple, box });
  }
  return {
    paths: groups.map(g => cmdsToPath(g.cmds, norm, 5)),
    cut: groups.map(g => g.cut),
    evenodd: groups.map(g => g.evenodd),
  };
}

const hex = (c: RGB) => `#${c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

function finish(all: Shape[], keepBox?: { cx: number; cy: number; size: number }): LogoShapes {
  const { roles, dropped } = classify(all);
  const out = compose(all, roles);
  const b = bounds(all.flatMap(s => s.cmds));
  const box = keepBox ?? { cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, size: Math.max(b.maxX - b.minX, b.maxY - b.minY) || 1 };
  const norm = (p: { x: number; y: number }) => ({ x: (p.x - box.cx) / box.size, y: (p.y - box.cy) / box.size });
  const parts = all.map(
    (s, i): LogoPart => ({
      d: keepBox ? cmdsToPath(s.cmds, p => p, 5) : cmdsToPath(s.cmds, norm, 5),
      color: hex(s.rgb),
      alpha: Math.round(s.alpha * 1000) / 1000,
      evenodd: s.evenodd,
      role: roles[i]!,
      ...(s.user ? { user: s.user } : {}),
      ...(s.holeOf !== undefined ? { holeOf: s.holeOf } : {}),
    }),
  );
  return { ...out, dropped, parts };
}

/** The logo again from its parts, after a person hid one or brought one back. Throws a LogoError when nothing would be left. */
export function relogo(parts: LogoPart[]): LogoShapes {
  const shapes = parts.map(
    (p): Shape => ({
      cmds: parsePath(p.d),
      rgb: (parseColor(p.color)?.rgb ?? [128, 128, 128]) as RGB,
      evenodd: p.evenodd,
      alpha: p.alpha,
      ...(p.user ? { user: p.user } : {}),
      ...(p.holeOf !== undefined ? { holeOf: p.holeOf } : {}),
    }),
  );
  return finish(shapes, { cx: 0, cy: 0, size: 1 });
}

/** Hide a part that shows, or bring back one that doesn't; null when that would leave no logo. */
export function togglePart(parts: LogoPart[], i: number): LogoShapes | null {
  const p = parts[i];
  if (!p) return null;
  const next = parts.map((q, k) => (k === i ? { ...q, user: q.role === 'off' ? ('show' as const) : ('hide' as const) } : q));
  try {
    return relogo(next);
  } catch {
    return null;
  }
}

/** Back to what the rules made of the file. */
export function resetParts(parts: LogoPart[]): LogoShapes {
  return relogo(parts.map(({ user: _user, ...q }) => q));
}

/** The logo as a one-color SVG file (holes in white), to put on the shared logo shelf: it reads back the same. */
export function logoFile(logo: { paths: string[]; cut?: boolean[]; evenodd?: boolean[] }, title: string): string {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const body = logo.paths
    .map((d, i) => {
      const big = cmdsToPath(parsePath(d), p => ({ x: p.x * 100, y: p.y * 100 }), 2);
      return `<path fill="${logo.cut?.[i] ? '#fff' : '#000'}"${logo.evenodd?.[i] ? ' fill-rule="evenodd"' : ''} d="${big}"/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-55 -55 110 110"><title>${esc(title)}</title>${body}</svg>\n`;
}
