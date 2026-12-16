/* A small celebration, in the house motion: round green dots appear around
   the thing that just got done, gather into it (ease-in, 400 ms), meet,
   and release outward as they fade (ease-out, 320 ms). One move, then
   rest; nothing bounces or flashes, and nothing moves for people who ask
   their system for less motion. */

const GATHER = 'cubic-bezier(0.55, 0, 0.85, 0)';
const RELEASE = 'cubic-bezier(0.15, 1, 0.6, 1)';
const GREENS = ['#10b981', '#34d399', '#10b981', '#6ee7b7'];

const calm = () => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/** Dots gather into `at` and release; the element itself gets a brief green ring as they meet. */
export function celebrate(at: Element | null | undefined) {
  if (!at || typeof document === 'undefined' || calm() || !('animate' in Element.prototype)) return;
  const r = at.getBoundingClientRect();
  if (!r.width && !r.height) return;
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const layer = document.createElement('div');
  layer.className = 'cheer';
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.testid = 'cheer';
  document.body.appendChild(layer);
  const n = 18;
  const reach = Math.max(54, Math.min(96, Math.max(r.width, r.height) * 0.75));
  const total = 120 + 400 + 320;
  const meet = (120 + 400) / total;
  const anims: Animation[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (i % 2 ? 0.17 : 0);
    const r0 = reach * (i % 3 === 0 ? 1 : i % 3 === 1 ? 0.82 : 0.68);
    const r1 = r0 * 1.7;
    const size = i % 3 === 0 ? 7 : i % 3 === 1 ? 5 : 4;
    const dot = document.createElement('span');
    dot.className = 'cheer-dot';
    dot.style.cssText = `left:${cx}px;top:${cy}px;width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px;background:${GREENS[i % GREENS.length]}`;
    layer.appendChild(dot);
    const x0 = Math.cos(a) * r0;
    const y0 = Math.sin(a) * r0;
    anims.push(
      dot.animate(
        [
          { transform: `translate(${x0}px, ${y0}px) scale(0.6)`, opacity: 0, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
          { transform: `translate(${x0}px, ${y0}px) scale(1)`, opacity: 1, offset: 120 / total, easing: GATHER },
          { transform: `translate(${x0 * 0.06}px, ${y0 * 0.06}px) scale(0.7)`, opacity: 1, offset: meet, easing: RELEASE },
          { transform: `translate(${Math.cos(a) * r1}px, ${Math.sin(a) * r1}px) scale(0.4)`, opacity: 0 },
        ],
        { duration: total, fill: 'forwards' },
      ),
    );
  }
  const ring = (at as HTMLElement).animate?.(
    [
      { boxShadow: '0 0 0 0 rgba(16, 185, 129, 0)' },
      { boxShadow: '0 0 0 2px rgba(16, 185, 129, 0.9)', offset: 0.4, easing: RELEASE },
      { boxShadow: '0 0 0 0 rgba(16, 185, 129, 0)' },
    ],
    { duration: 900, delay: 360 },
  );
  void Promise.all([...anims, ...(ring ? [ring] : [])].map(an => an.finished.catch(() => undefined))).then(() => layer.remove());
}

/** Points along a curve from a to b that rises above both, eased out like the interface. */
function arc(ax: number, ay: number, bx: number, by: number, lift: number, steps: number) {
  const mx = (ax + bx) / 2;
  const my = Math.min(ay, by) - lift;
  const pts: [number, number][] = [];
  for (let k = 0; k <= steps; k++) {
    const u = k / steps;
    const t = 1 - (1 - u) ** 3;
    pts.push([(1 - t) ** 2 * ax + 2 * (1 - t) * t * mx + t * t * bx, (1 - t) ** 2 * ay + 2 * (1 - t) * t * my + t * t * by]);
  }
  return pts;
}

/** Something went onto the calendar: dots gather on `from`, fly across to `to` (its day), and release there as the day glows.
    With `to` out of sight, they gather and release on `from`. */
export function flyTo(from: Element | null | undefined, to: Element | null | undefined) {
  if (!from || typeof document === 'undefined' || calm() || !('animate' in Element.prototype)) return;
  const a = from.getBoundingClientRect();
  const b = to?.getBoundingClientRect();
  const seen = !!b && b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < window.innerHeight && b.right > 0 && b.left < window.innerWidth;
  if (!seen) return celebrate(from);
  const ax = a.left + Math.min(a.width / 2, 160);
  const ay = a.top + Math.min(a.height / 2, 120);
  const bx = b.left + b.width / 2;
  const by = b.top + b.height / 2;
  const layer = document.createElement('div');
  layer.className = 'cheer';
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.testid = 'cheer';
  document.body.appendChild(layer);
  const APPEAR = 120;
  const GATHERING = 400;
  const TRAVEL = 620;
  const RELEASING = 360;
  const total = APPEAR + GATHERING + TRAVEL + RELEASING;
  const n = 24;
  const anims: Animation[] = [];
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + (i % 2 ? 0.2 : 0);
    const r0 = 34 + (i % 3) * 12;
    const size = i % 3 === 0 ? 7 : i % 3 === 1 ? 5 : 4;
    const out = Math.max(40, Math.min(80, Math.max(b.width, b.height) * 0.6)) * (0.8 + (i % 4) * 0.15);
    const path = arc(ax, ay, bx + Math.cos(ang) * 4, by + Math.sin(ang) * 4, 90 + (i % 5) * 14, 8);
    const at = (x: number, y: number, s: number) => `translate(${x}px, ${y}px) scale(${s})`;
    const dot = document.createElement('span');
    dot.className = 'cheer-dot';
    dot.style.cssText = `left:0;top:0;width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px;background:${GREENS[i % GREENS.length]}`;
    layer.appendChild(dot);
    const t0 = (APPEAR + GATHERING) / total;
    const t1 = (APPEAR + GATHERING + TRAVEL) / total;
    anims.push(
      dot.animate(
        [
          { transform: at(ax + Math.cos(ang) * r0, ay + Math.sin(ang) * r0, 0.6), opacity: 0, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
          { transform: at(ax + Math.cos(ang) * r0, ay + Math.sin(ang) * r0, 1), opacity: 1, offset: APPEAR / total, easing: GATHER },
          ...path.map(([x, y], k) => ({ transform: at(x, y, k === 0 ? 0.8 : 0.8 + (k / path.length) * 0.2), opacity: 1, offset: t0 + (k / (path.length - 1)) * (t1 - t0) })),
          { transform: at(bx + Math.cos(ang) * out, by + Math.sin(ang) * out, 0.4), opacity: 0, easing: RELEASE },
        ].map((f, k, all) => (k === all.length - 2 ? { ...f, easing: RELEASE } : f)),
        { duration: total, delay: i * 10, fill: 'forwards' },
      ),
    );
  }
  const glow = (to as HTMLElement).animate?.(
    [
      { boxShadow: '0 0 0 0 rgba(16, 185, 129, 0)', backgroundColor: 'rgba(16, 185, 129, 0)' },
      { boxShadow: 'inset 0 0 0 2px rgba(16, 185, 129, 0.9)', backgroundColor: 'rgba(16, 185, 129, 0.16)', offset: 0.3, easing: RELEASE },
      { boxShadow: 'inset 0 0 0 0 rgba(16, 185, 129, 0)', backgroundColor: 'rgba(16, 185, 129, 0)' },
    ],
    { duration: 1300, delay: APPEAR + GATHERING + TRAVEL - 80 },
  );
  void Promise.all([...anims, ...(glow ? [glow] : [])].map(an => an.finished.catch(() => undefined))).then(() => layer.remove());
}
