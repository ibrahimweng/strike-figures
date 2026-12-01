/* Decals: a mark laid flat on a top face, like the Strike logo on FIG 0.1. Marks are SVG path data in a 1×1 box centred on 0;
   every curve is turned into cubic Béziers, which an orthographic camera
   maps exactly, so the mark stays crisp at any angle. */
import type { P2 } from './math';

export type Cmd = { k: 'M'; p: P2 } | { k: 'L'; p: P2 } | { k: 'C'; c1: P2; c2: P2; p: P2 } | { k: 'Z' };

/** Arc to cubics (SVG implementation notes, F.6). */
function arcToCubics(p0: P2, rx: number, ry: number, phiDeg: number, large: boolean, sweep: boolean, p: P2): Cmd[] {
  if (rx === 0 || ry === 0) return [{ k: 'L', p }];
  const phi = (phiDeg * Math.PI) / 180;
  const cp = Math.cos(phi);
  const sp = Math.sin(phi);
  const dx = (p0.x - p.x) / 2;
  const dy = (p0.y - p.y) / 2;
  const x1 = cp * dx + sp * dy;
  const y1 = -sp * dx + cp * dy;
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lam > 1) {
    rx *= Math.sqrt(lam);
    ry *= Math.sqrt(lam);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  let co = Math.sqrt(Math.max(0, num / den));
  if (large === sweep) co = -co;
  const cx1 = (co * rx * y1) / ry;
  const cy1 = (-co * ry * x1) / rx;
  const cx = cp * cx1 - sp * cy1 + (p0.x + p.x) / 2;
  const cy = sp * cx1 + cp * cy1 + (p0.y + p.y) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2)));
  const step = dt / n;
  const k = (4 / 3) * Math.tan(step / 4);
  const out: Cmd[] = [];
  const at = (t: number) => ({
    x: cx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp,
    y: cy + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp,
  });
  const d = (t: number) => ({
    x: -rx * Math.sin(t) * cp - ry * Math.cos(t) * sp,
    y: -rx * Math.sin(t) * sp + ry * Math.cos(t) * cp,
  });
  for (let i = 0; i < n; i++) {
    const a = t1 + i * step;
    const b = a + step;
    const pa = at(a);
    const pb = i === n - 1 ? p : at(b);
    const da = d(a);
    const db = d(b);
    out.push({ k: 'C', c1: { x: pa.x + k * da.x, y: pa.y + k * da.y }, c2: { x: pb.x - k * db.x, y: pb.y - k * db.y }, p: pb });
  }
  return out;
}

/** Parse SVG path data into absolute moves, lines, cubics and closes. */
export function parsePath(d: string): Cmd[] {
  const out: Cmd[] = [];
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  let i = 0;
  let cur: P2 = { x: 0, y: 0 };
  let start: P2 = { x: 0, y: 0 };
  let lastC2: P2 | null = null;
  let lastQ: P2 | null = null;
  let cmd = '';
  const n = () => Number(tokens[i++]);
  const isNum = () => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]!);
  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i]!)) cmd = tokens[i++]!;
    else if (!cmd) {
      i++;
      continue;
    }
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const ox = rel ? cur.x : 0;
    const oy = rel ? cur.y : 0;
    if (C === 'Z') {
      out.push({ k: 'Z' });
      cur = start;
      lastC2 = lastQ = null;
      continue;
    }
    if (!isNum()) {
      i++;
      continue;
    }
    switch (C) {
      case 'M': {
        cur = { x: ox + n(), y: oy + n() };
        start = cur;
        out.push({ k: 'M', p: cur });
        cmd = rel ? 'l' : 'L';
        lastC2 = lastQ = null;
        break;
      }
      case 'L':
        cur = { x: ox + n(), y: oy + n() };
        out.push({ k: 'L', p: cur });
        lastC2 = lastQ = null;
        break;
      case 'H':
        cur = { x: ox + n(), y: cur.y };
        out.push({ k: 'L', p: cur });
        lastC2 = lastQ = null;
        break;
      case 'V':
        cur = { x: cur.x, y: oy + n() };
        out.push({ k: 'L', p: cur });
        lastC2 = lastQ = null;
        break;
      case 'C': {
        const c1 = { x: ox + n(), y: oy + n() };
        const c2 = { x: ox + n(), y: oy + n() };
        const p = { x: ox + n(), y: oy + n() };
        out.push({ k: 'C', c1, c2, p });
        cur = p;
        lastC2 = c2;
        lastQ = null;
        break;
      }
      case 'S': {
        const c1 = lastC2 ? { x: 2 * cur.x - lastC2.x, y: 2 * cur.y - lastC2.y } : cur;
        const c2 = { x: ox + n(), y: oy + n() };
        const p = { x: ox + n(), y: oy + n() };
        out.push({ k: 'C', c1, c2, p });
        cur = p;
        lastC2 = c2;
        lastQ = null;
        break;
      }
      case 'Q':
      case 'T': {
        const q: P2 = C === 'Q' ? { x: ox + n(), y: oy + n() } : lastQ ? { x: 2 * cur.x - lastQ.x, y: 2 * cur.y - lastQ.y } : cur;
        const p = { x: ox + n(), y: oy + n() };
        out.push({
          k: 'C',
          c1: { x: cur.x + (2 / 3) * (q.x - cur.x), y: cur.y + (2 / 3) * (q.y - cur.y) },
          c2: { x: p.x + (2 / 3) * (q.x - p.x), y: p.y + (2 / 3) * (q.y - p.y) },
          p,
        });
        cur = p;
        lastQ = q;
        lastC2 = null;
        break;
      }
      case 'A': {
        const rx = n();
        const ry = n();
        const rot = n();
        const large = n() !== 0;
        const sweep = n() !== 0;
        const p = { x: ox + n(), y: oy + n() };
        out.push(...arcToCubics(cur, rx, ry, rot, large, sweep, p));
        cur = p;
        lastC2 = lastQ = null;
        break;
      }
      default:
        i++;
    }
  }
  return out;
}

export function cmdsToPath(cmds: Cmd[], f: (p: P2) => P2, places = 3): string {
  const r = (v: number) => {
    const k = 10 ** places;
    const x = Math.round(v * k) / k;
    return (Object.is(x, -0) ? 0 : x).toString();
  };
  const pt = (p: P2) => {
    const q = f(p);
    return `${r(q.x)} ${r(q.y)}`;
  };
  let out = '';
  for (const c of cmds) {
    if (c.k === 'M') out += `M${pt(c.p)}`;
    else if (c.k === 'L') out += `L${pt(c.p)}`;
    else if (c.k === 'C') out += `C${pt(c.c1)} ${pt(c.c2)} ${pt(c.p)}`;
    else out += 'Z';
  }
  return out;
}

export function cmdsBounds(cmds: Cmd[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const see = (p: P2) => {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  };
  for (const c of cmds) {
    if (c.k === 'M' || c.k === 'L') see(c.p);
    else if (c.k === 'C') {
      see(c.c1);
      see(c.c2);
      see(c.p);
    }
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Strike's logo, the flat version for surfaces: a solid chevron over two
 * chevron bands with rounded valleys. Drawn from the brand file's own
 * geometry (a 1222-unit square), returned in a 1×1 box centred on 0.
 */
/** The Strike mark's shapes, copied as they are from the official flat logo file (skill/assets/logo/strike-mark-flat-white.svg: its two paths and its polygon, as a path). Never redrawn: a test checks they still match the file. */
export const STRIKE_MARK_SHAPES: string[] = [
  "M206.37,198.96c-.11.1-.25.19-.38.27-.19.13-.38.25-.59.36-.99.53-2.12.82-3.25.82-1.03,0-2.06-.23-3.03-.71-.02-.02-.04-.02-.06-.04-.21-.1-.4-.21-.59-.32-.04-.02-.08-.06-.11-.08-.08-.06-.17-.11-.25-.17-.08-.06-.15-.11-.23-.17l-77.44-61.15-77.45,61.15c-.06.06-.13.1-.19.13-.1.08-.19.15-.29.21-.04.02-.08.06-.11.08-.19.11-.38.23-.59.32-.97.5-2.02.74-3.09.74-1.01,0-2.04-.23-3-.69-.08-.04-.17-.08-.25-.13-.21-.11-.4-.23-.59-.36-.13-.08-.25-.17-.38-.27l-23.55-18.32-10.94,8.59v21.49l38.71,30.12,81.73-64.51,81.71,64.51,38.71-30.12v-21.49l-10.94-8.59-23.55,18.32Z",
  "M229.92,133.32l-5.59,4.37-17.96,13.95c-.08.06-.15.11-.23.17-1.16.84-2.6,1.28-3.99,1.28-.57,0-1.15-.08-1.7-.21-.46-.11-.9-.29-1.34-.5-.27-.13-.52-.27-.76-.42-.02-.04-.06-.06-.08-.06l-.4-.29-77.44-61.15-77.45,61.15-.4.29s-.06.04-.08.06c-.23.15-.5.29-.76.42-.02.02-.04.02-.06.02-.42.19-.84.36-1.28.48-.55.13-1.13.21-1.7.21-1.01,0-2.04-.23-3-.69-.34-.17-.67-.36-.97-.59-.08-.06-.17-.11-.25-.17l-17.96-13.95-5.59-4.37-5.36,4.22-5.57,4.37v21.51l16.51,12.85,15.33,11.91,6.87,5.34,6.89-5.44,69.42-54.8,5.42-4.28,5.4,4.26,69.42,54.82,6.89,5.44,6.87-5.34,15.33-11.91,16.51-12.85v-21.51l-5.57-4.37-5.36-4.22Z",
  "M235.26 90.22L120.44 0L5.59 90.22L0 94.61L0 103.32L0 116.1L10.92 124.6L16.51 128.95L22.1 133.3L31.84 140.88L38.71 146.22L45.6 140.78L115.04 85.97L120.44 81.71L125.82 85.97L195.26 140.78L202.15 146.22L209.02 140.88L218.75 133.3L224.35 128.95L229.94 124.6L240.86 116.1L240.86 103.32L240.86 94.61L235.26 90.22Z"
];

/** The Strike mark as decal paths: the logo file's shapes, centered and scaled to a unit box. */
export function strikeLogoPaths(): string[] {
  const parsed = STRIKE_MARK_SHAPES.map(d => parsePath(d));
  const b = cmdsBounds(parsed.flat());
  const size = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return parsed.map(cmds => cmdsToPath(cmds, q => ({ x: (q.x - cx) / size, y: (q.y - cy) / size }), 5));
}

type Affine = [number, number, number, number, number, number];
const IDENT: Affine = [1, 0, 0, 1, 0, 0];
const compose = (m: Affine, n: Affine): Affine => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

/** An SVG transform attribute as one affine matrix. */
export function parseTransform(t: string | null): Affine {
  let m: Affine = IDENT;
  if (!t) return m;
  for (const [, fn, args] of t.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = (args ?? '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
    let n: Affine = IDENT;
    if (fn === 'translate') n = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0];
    else if (fn === 'scale') n = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0];
    else if (fn === 'matrix' && a.length === 6) n = a as Affine;
    else if (fn === 'rotate') {
      const r = ((a[0] ?? 0) * Math.PI) / 180;
      const [c, s] = [Math.cos(r), Math.sin(r)];
      const [cx, cy] = [a[1] ?? 0, a[2] ?? 0];
      n = compose(compose([1, 0, 0, 1, cx, cy], [c, s, -s, c, 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    }
    m = compose(m, n);
  }
  return m;
}

const applyAffine = (m: Affine, p: P2): P2 => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });

function mapCmds(cmds: Cmd[], m: Affine): Cmd[] {
  return cmds.map(c =>
    c.k === 'Z' ? c : c.k === 'C' ? { k: 'C', c1: applyAffine(m, c.c1), c2: applyAffine(m, c.c2), p: applyAffine(m, c.p) } : { ...c, p: applyAffine(m, c.p) },
  );
}

/**
 * Read an SVG file's shapes into path data normalised to a 1×1 box centred on 0.
 * Paths, rects, circles, ellipses, lines, polylines and polygons are read, with their transforms and their groups'.
 */
export function importSvg(text: string): string[] {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const ds: string[] = [];
  const mats: Affine[] = [];
  const attr = (el: Element, a: string) => Number(el.getAttribute(a) ?? 0);
  doc.querySelectorAll('path, rect, circle, ellipse, line, polyline, polygon').forEach(el => {
    if (el.closest('defs, clipPath, mask')) return;
    let m: Affine = IDENT;
    for (let e: Element | null = el; e && e.tagName.toLowerCase() !== 'svg'; e = e.parentElement) m = compose(parseTransform(e.getAttribute('transform')), m);
    const before = ds.length;
    const tag = el.tagName.toLowerCase();
    if (tag === 'path') ds.push(el.getAttribute('d') ?? '');
    else if (tag === 'rect') {
      const [x, y, w, h] = [attr(el, 'x'), attr(el, 'y'), attr(el, 'width'), attr(el, 'height')];
      ds.push(`M${x} ${y}H${x + w}V${y + h}H${x}Z`);
    } else if (tag === 'circle' || tag === 'ellipse') {
      const cx = attr(el, 'cx');
      const cy = attr(el, 'cy');
      const rx = tag === 'circle' ? attr(el, 'r') : attr(el, 'rx');
      const ry = tag === 'circle' ? attr(el, 'r') : attr(el, 'ry');
      ds.push(`M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`);
    } else if (tag === 'line') {
      ds.push(`M${attr(el, 'x1')} ${attr(el, 'y1')}L${attr(el, 'x2')} ${attr(el, 'y2')}`);
    } else {
      const pts = (el.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number);
      if (pts.length < 4) return;
      let d = `M${pts[0]} ${pts[1]}`;
      for (let i = 2; i + 1 < pts.length; i += 2) d += `L${pts[i]} ${pts[i + 1]}`;
      ds.push(tag === 'polygon' ? `${d}Z` : d);
    }
    if (ds.length > before) mats.push(m);
  });
  const parsed = ds.map((d, i) => mapCmds(parsePath(d), mats[i] ?? IDENT)).filter(c => c.length);
  const all = parsed.flat();
  if (!all.length) return [];
  const b = cmdsBounds(all);
  const size = Math.max(b.maxX - b.minX, b.maxY - b.minY) || 1;
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return parsed.map(cmds => cmdsToPath(cmds, p => ({ x: (p.x - cx) / size, y: (p.y - cy) / size }), 5));
}
