/* The Pro canvas: the design drawn at the zoom asked for, and over it the
   frames you work with. Click a layer to choose it (shift adds), drag to
   move, pull a handle to resize, the round handle to turn, or drag on empty
   space to choose everything in a box. Moves snap to the card's edges,
   middle and margins and to the other layers, and the lines they snap to
   show while you drag. */
import { useEffect, useRef, useState } from 'react';
import { ensureFonts } from '../social/render';
import { drawDoc, onLoaded, textHeight } from './draw';
import { bounds, boundsOf, type Layer, layerAt, layersIn, type ProDoc, type TextLayer } from './model';
import { type Guide, type Handle, resizeBox, snapAngle, snapMove, snapResize, targetsOf } from './snap';
import { usePro } from './store';
import { mayHoldPicture, readDrop, resolveDrop } from '../social/dropPaste';
import { addPicture, sayPro } from './ProPanels';

/** Which layers keep their shape when a corner is pulled (shift does the other). */
const KEEPS: Record<Layer['kind'], boolean> = { text: true, image: true, raster: true, logo: true, chart: false, figure: true, shape: false, dots: true };

type Drag =
  | { kind: 'move'; x: number; y: number; orig: Map<string, Layer>; box: { x: number; y: number; w: number; h: number }; moved: boolean }
  | { kind: 'resize'; x: number; y: number; orig: Layer; handle: Handle; moved: boolean }
  | { kind: 'rotate'; orig: Layer; a0: number; moved: boolean }
  | { kind: 'marquee'; x: number; y: number; add: string[] };

const rad = (d: number) => (d * Math.PI) / 180;

/** A box resized in a turned layer's own frame, put back on the card so the opposite side stays where it was. */
function placeResized(o: Layer, nb: { x: number; y: number; w: number; h: number }) {
  const ocx = o.x + o.w / 2;
  const ocy = o.y + o.h / 2;
  const dx = nb.x + nb.w / 2 - ocx;
  const dy = nb.y + nb.h / 2 - ocy;
  const a = rad(o.rot);
  const cx = ocx + dx * Math.cos(a) - dy * Math.sin(a);
  const cy = ocy + dx * Math.sin(a) + dy * Math.cos(a);
  return { x: cx - nb.w / 2, y: cy - nb.h / 2, w: nb.w, h: nb.h };
}

export function ProStage({ doc, zoom, onFit }: { doc: ProDoc; zoom: number | 'fit'; onFit: (k: number) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState({ w: 800, h: 600 });
  const [guides, setGuides] = useState<Guide[]>([]);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [over, setOver] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [fontsIn, setFontsIn] = useState(0);
  const drag = useRef<Drag | null>(null);
  const selected = usePro(s => s.selected);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => void ensureFonts().then(() => setFontsIn(n => n + 1)), []);

  const fit = Math.max(0.05, Math.min((avail.w - 64) / doc.w, (avail.h - 64) / doc.h));
  useEffect(() => onFit(fit), [fit, onFit]);
  const scale = zoom === 'fit' ? fit : zoom;
  const W = doc.w * scale;
  const H = doc.h * scale;

  /* draw: now, and again whenever a picture or drawing it waits for arrives */
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const pw = Math.max(1, Math.round(W * dpr));
    const ph = Math.max(1, Math.round(H * dpr));
    if (c.width !== pw) c.width = pw;
    if (c.height !== ph) c.height = ph;
    let raf = 0;
    const paint = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, c.width, c.height);
        ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
        drawDoc(ctx, doc, scale * dpr);
      });
    };
    paint();
    const off = onLoaded(paint);
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [doc, scale, W, H, fontsIn]);

  const toCard = (e: { clientX: number; clientY: number }) => {
    const r = overlay.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };

  const listen = (move: (e: PointerEvent) => void, up: (e: PointerEvent) => void) => {
    const m = (e: PointerEvent) => move(e);
    const u = (e: PointerEvent) => {
      window.removeEventListener('pointermove', m);
      window.removeEventListener('pointerup', u);
      window.removeEventListener('pointercancel', u);
      up(e);
    };
    window.addEventListener('pointermove', m);
    window.addEventListener('pointerup', u);
    window.addEventListener('pointercancel', u);
  };

  const thr = 6 / scale;

  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toCard(e);
    const st = usePro.getState();
    const cur = st.docs.find(x => x.id === st.current);
    if (!cur) return;
    if (d.kind === 'marquee') {
      const r = { x: Math.min(d.x, p.x), y: Math.min(d.y, p.y), w: Math.abs(p.x - d.x), h: Math.abs(p.y - d.y) };
      setMarquee(r);
      const inside = layersIn(cur.layers, r).map(l => l.id);
      st.select([...new Set([...d.add, ...inside])]);
      return;
    }
    if (d.kind === 'move') {
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      if (!d.moved) {
        if (Math.hypot(dx, dy) * scale < 2) return;
        d.moved = true;
        st.checkpoint();
      }
      const others = cur.layers.filter(l => !d.orig.has(l.id));
      const s = e.altKey ? { dx, dy, guides: [] } : snapMove(d.box, dx, dy, targetsOf(cur, others), thr);
      setGuides(s.guides);
      st.change(doc0 => ({ ...doc0, layers: doc0.layers.map(l => (d.orig.has(l.id) ? { ...l, x: d.orig.get(l.id)!.x + s.dx, y: d.orig.get(l.id)!.y + s.dy } : l)) }), { history: false });
      return;
    }
    if (d.kind === 'rotate') {
      const o = d.orig;
      const cx = o.x + o.w / 2;
      const cy = o.y + o.h / 2;
      const a = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI;
      if (!d.moved) {
        d.moved = true;
        st.checkpoint();
      }
      const rot = snapAngle(o.rot + a - d.a0, e.shiftKey);
      st.change(doc0 => ({ ...doc0, layers: doc0.layers.map(l => (l.id === o.id ? { ...l, rot } : l)) }), { history: false });
      return;
    }
    /* resize, in the layer's own frame */
    const o = d.orig;
    const wx = p.x - d.x;
    const wy = p.y - d.y;
    if (!d.moved) {
      if (Math.hypot(wx, wy) * scale < 1) return;
      d.moved = true;
      st.checkpoint();
    }
    const a = rad(-o.rot);
    const lx = wx * Math.cos(a) - wy * Math.sin(a);
    const ly = wx * Math.sin(a) + wy * Math.cos(a);
    const corner = d.handle.length === 2;
    const box = { x: o.x, y: o.y, w: o.w, h: o.h };
    let next: Layer;
    if (o.kind === 'text') {
      const nb = resizeBox(box, d.handle, lx, ly, corner, 8);
      const k = corner ? nb.w / o.w : 1;
      const font = corner ? { ...o.font, size: Math.max(4, Math.round(o.font.size * k * 10) / 10) } : o.font;
      const t: TextLayer = { ...o, font, w: nb.w };
      const h = textHeight(t);
      const placed = placeResized(o, { ...nb, h, y: d.handle.includes('n') ? nb.y + nb.h - h : nb.y });
      next = { ...t, ...placed };
      setGuides([]);
    } else {
      const keep = corner && (KEEPS[o.kind] !== e.shiftKey);
      if (!o.rot && !e.altKey) {
        const others = cur.layers.filter(l => l.id !== o.id);
        const r = snapResize(box, d.handle, lx, ly, keep, targetsOf(cur, others), thr);
        setGuides(r.guides);
        next = { ...o, ...r.box };
      } else {
        setGuides([]);
        next = { ...o, ...placeResized(o, resizeBox(box, d.handle, lx, ly, keep)) };
      }
    }
    st.change(doc0 => ({ ...doc0, layers: doc0.layers.map(l => (l.id === o.id ? next : l)) }), { history: false });
  };

  const onUp = () => {
    drag.current = null;
    setGuides([]);
    setMarquee(null);
  };

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const p = toCard(e);
    const st = usePro.getState();
    const hit = layerAt(doc.layers, p.x, p.y, 3 / scale);
    if (!hit) {
      if (!e.shiftKey) st.select([]);
      drag.current = { kind: 'marquee', x: p.x, y: p.y, add: e.shiftKey ? st.selected : [] };
    } else {
      let sel = st.selected;
      if (e.shiftKey) sel = sel.includes(hit.id) ? sel.filter(id => id !== hit.id) : [...sel, hit.id];
      else if (!sel.includes(hit.id)) sel = [hit.id];
      st.select(sel);
      const moving = doc.layers.filter(l => sel.includes(l.id) && !l.locked);
      if (!moving.length || (e.shiftKey && !sel.includes(hit.id))) return;
      drag.current = { kind: 'move', x: p.x, y: p.y, orig: new Map(moving.map(l => [l.id, l])), box: boundsOf(moving)!, moved: false };
    }
    listen(onMove, onUp);
  };

  const startHandle = (handle: Handle | 'rotate', l: Layer) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const p = toCard(e);
    if (handle === 'rotate') {
      const a0 = (Math.atan2(p.y - (l.y + l.h / 2), p.x - (l.x + l.w / 2)) * 180) / Math.PI;
      drag.current = { kind: 'rotate', orig: l, a0, moved: false };
    } else drag.current = { kind: 'resize', x: p.x, y: p.y, orig: l, handle, moved: false };
    listen(onMove, onUp);
  };

  const hoverMove = (e: React.PointerEvent) => {
    if (drag.current) return;
    const p = toCard(e);
    const hit = layerAt(doc.layers, p.x, p.y, 3 / scale);
    setHover(hit?.id ?? null);
  };

  const chosen = doc.layers.filter(l => selected.includes(l.id));
  const one = chosen.length === 1 ? chosen[0]! : null;
  const frame = (l: Layer) => ({ left: l.x * scale, top: l.y * scale, width: l.w * scale, height: l.h * scale, transform: l.rot ? `rotate(${l.rot}deg)` : undefined });
  const hovered = hover && !selected.includes(hover) ? doc.layers.find(l => l.id === hover) : null;
  const group = chosen.length > 1 ? boundsOf(chosen) : null;
  const handles: Handle[] = one?.kind === 'text' ? ['nw', 'ne', 'sw', 'se', 'e', 'w'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

  return (
    <div
      className={`pro-stage${over ? ' drop' : ''}`}
      ref={wrap}
      data-testid="pro-stage"
      onDragOver={e => {
        if (mayHoldPicture(e.dataTransfer)) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={e => {
        e.preventDefault();
        setOver(false);
        /* where it lands on the card, so the picture goes there */
        const r = overlay.current?.getBoundingClientRect();
        const at = r ? { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale } : undefined;
        const inside = at && at.x >= 0 && at.y >= 0 && at.x <= doc.w && at.y <= doc.h;
        void resolveDrop(readDrop(e.dataTransfer)).then(t => t && ('file' in t ? addPicture(t.file, inside ? at : undefined) : sayPro(t.note)));
      }}
    >
      <div className="pro-scroll" style={{ minWidth: W + 64, minHeight: H + 64 }}>
        <div className="pro-card" style={{ width: W, height: H }}>
          <canvas ref={canvas} style={{ width: W, height: H }} data-testid="pro-canvas" />
          <div
            ref={overlay}
            className="pro-overlay"
            onPointerDown={down}
            onPointerMove={hoverMove}
            onPointerLeave={() => setHover(null)}
            onDoubleClick={() => {
              if (one?.kind === 'text') document.querySelector<HTMLTextAreaElement>('[data-testid=pro-text]')?.focus();
            }}
            data-testid="pro-overlay"
          >
            {hovered && <div className="pro-hover" style={frame(hovered)} />}
            {chosen.map(l => (
              <div key={l.id} className={`pro-sel${l.locked ? ' locked' : ''}`} style={frame(l)} data-testid={`pro-sel-${l.id}`} />
            ))}
            {group && <div className="pro-group" style={{ left: group.x * scale, top: group.y * scale, width: group.w * scale, height: group.h * scale }} />}
            {one && !one.locked && (
              <div className="pro-handles" style={frame(one)}>
                {handles.map(h => (
                  <span key={h} className={`pro-h ${h}`} onPointerDown={startHandle(h, one)} data-testid={`pro-h-${h}`} />
                ))}
                <span className="pro-rot" onPointerDown={startHandle('rotate', one)} title="Drag to turn. Shift: in 15° steps." data-testid="pro-rotate" />
              </div>
            )}
            {marquee && <div className="pro-marquee" style={{ left: marquee.x * scale, top: marquee.y * scale, width: marquee.w * scale, height: marquee.h * scale }} />}
            {guides.length > 0 && (
              <svg className="pro-guides" width={W} height={H} aria-hidden="true">
                {guides.map((g, i) => (g.axis === 'x' ? <line key={i} x1={g.v * scale} x2={g.v * scale} y1={0} y2={H} /> : <line key={i} x1={0} x2={W} y1={g.v * scale} y2={g.v * scale} />))}
              </svg>
            )}
          </div>
        </div>
      </div>
      {one && <SizeTag l={one} scale={scale} />}
    </div>
  );
}

/** The chosen layer's size, under it while you work. */
function SizeTag({ l, scale }: { l: Layer; scale: number }) {
  const b = bounds(l);
  return (
    <div className="pro-sizetag" aria-hidden="true" data-scale={scale}>
      {Math.round(b.w)} × {Math.round(b.h)}
      {l.rot ? ` · ${Math.round(l.rot)}°` : ''}
    </div>
  );
}
