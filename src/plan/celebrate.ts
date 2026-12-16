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
