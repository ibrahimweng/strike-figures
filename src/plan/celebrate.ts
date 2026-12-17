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

/** Dots that only release: from one point outward, as something lands there. */
export function burst(x: number, y: number, reach = 64) {
  if (typeof document === 'undefined' || calm() || !('animate' in Element.prototype)) return;
  const layer = document.createElement('div');
  layer.className = 'cheer';
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.testid = 'cheer';
  document.body.appendChild(layer);
  const n = 16;
  const anims: Animation[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (i % 2 ? 0.2 : 0);
    const r = reach * (0.7 + (i % 3) * 0.2);
    const size = i % 3 === 0 ? 7 : i % 3 === 1 ? 5 : 4;
    const dot = document.createElement('span');
    dot.className = 'cheer-dot';
    dot.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px;background:${GREENS[i % GREENS.length]}`;
    layer.appendChild(dot);
    anims.push(
      dot.animate(
        [
          { transform: `translate(${Math.cos(a) * 6}px, ${Math.sin(a) * 6}px) scale(0.9)`, opacity: 1 },
          { transform: `translate(${Math.cos(a) * r}px, ${Math.sin(a) * r}px) scale(0.4)`, opacity: 0 },
        ],
        { duration: 420, delay: (i % 4) * 14, easing: RELEASE, fill: 'forwards' },
      ),
    );
  }
  void Promise.all(anims.map(an => an.finished.catch(() => undefined))).then(() => layer.remove());
}

/* the calendar's places a post can land in: a month day, a week day, a row of the list */
const CELLS = '[data-testid^="cal-day-"], [data-testid^="cal-wday-"], .cal-row';

const inView = (r: DOMRect) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
const frame = () => new Promise<void>(go => requestAnimationFrame(() => go()));

/** A post goes back onto the calendar: a copy of `card` shrinks along a curve into its place (what `find` gives:
    its chip, else its day), the day presses in, the days around it are pushed out a few pixels and settle,
    and green dots release from where it landed. Resolves as it lands. With less motion asked for, nothing moves. */
export async function landCard(card: HTMLElement | null, find: () => Element | null): Promise<void> {
  if (!card || typeof document === 'undefined' || calm() || !('animate' in Element.prototype)) return;
  const a = card.getBoundingClientRect();
  if (!a.width || !a.height) return;
  const layer = document.createElement('div');
  layer.className = 'cheer';
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.testid = 'land';
  const ghost = card.cloneNode(true) as HTMLElement;
  ghost.removeAttribute('data-testid');
  ghost.querySelectorAll('[data-testid]').forEach(el => el.removeAttribute('data-testid'));
  ghost.classList.add('land-ghost');
  ghost.style.cssText = `position:fixed;left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px;max-height:none;margin:0;transform-origin:0 0;`;
  layer.appendChild(ghost);
  document.body.appendChild(layer);
  ghost.scrollTop = card.scrollTop;
  card.style.visibility = 'hidden';
  /* the calendar may have moved to the post's day: let it draw first */
  await frame();
  await frame();
  let to = find();
  let cell = (to?.closest(CELLS) ?? to) as HTMLElement | null;
  if (cell && !inView(cell.getBoundingClientRect())) cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  to = find();
  cell = (to?.closest(CELLS) ?? to) as HTMLElement | null;
  const b = to?.getBoundingClientRect();
  const c = cell?.getBoundingClientRect();
  if (!to || !cell || !b || !c || !inView(b)) {
    /* nowhere to land in sight: it settles where it is, and the dots release there */
    await ghost
      .animate([{ transform: 'scale(1)', opacity: 1 }, { transform: `translate(${a.width * 0.04}px, ${a.height * 0.04}px) scale(0.92)`, opacity: 0 }], {
        duration: 240,
        easing: 'cubic-bezier(0.2, 0, 0, 1)',
        fill: 'forwards',
      })
      .finished.catch(() => undefined);
    layer.remove();
    burst(a.left + a.width / 2, a.top + Math.min(a.height / 2, 200));
    return;
  }
  /* along a curve that rises above both ends, ending the size of the day it lands in */
  const k = Math.max(0.04, Math.min(c.width / a.width, c.height / a.height) * 0.9);
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  /* a wide target (a row of the list) is landed on at its start, where its picture and name are */
  const bx = b.left + Math.min(b.width / 2, 200);
  const by = b.top + b.height / 2;
  const mx = (ax + bx) / 2;
  const my = Math.min(ay, by) - Math.max(60, Math.min(200, Math.hypot(bx - ax, by - ay) * 0.25));
  const steps = 16;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = (1 - u) ** 2 * ax + 2 * (1 - u) * u * mx + u * u * bx;
    const y = (1 - u) ** 2 * ay + 2 * (1 - u) * u * my + u * u * by;
    const s = 1 + (k - 1) * u;
    frames.push({ transform: `translate(${x - a.left - (a.width * s) / 2}px, ${y - a.top - (a.height * s) / 2}px) scale(${s})`, opacity: u <= 0.8 ? 1 : 1 - (u - 0.8) / 0.2 });
  }
  /* gathering speed as it goes, so it arrives with weight */
  await ghost.animate(frames, { duration: 600, easing: GATHER, fill: 'forwards' }).finished.catch(() => undefined);
  layer.remove();
  /* the landing: the post and its day press in, the days around are pushed out and settle, and the dots release */
  const press = (el: Element, depth: number) =>
    (el as HTMLElement).animate(
      [
        { transform: 'scale(1)', easing: 'cubic-bezier(0.2, 0, 0, 1)' },
        { transform: `scale(${depth})`, offset: 0.25, easing: RELEASE },
        { transform: 'scale(1)' },
      ],
      { duration: 460 },
    );
  /* pressed in by a few pixels whatever its size, so a wide row isn't squeezed */
  const depth = (r: DOMRect, most: number) => 1 - Math.min(most, 12 / Math.max(r.width, r.height, 1));
  if (to !== cell) press(to, depth(b, 0.08));
  press(cell, depth(c, 0.03));
  cell.animate(
    [
      { boxShadow: 'inset 0 0 0 0 rgba(16, 185, 129, 0)', backgroundColor: 'rgba(16, 185, 129, 0)' },
      { boxShadow: 'inset 0 0 0 2px rgba(16, 185, 129, 0.9)', backgroundColor: 'rgba(16, 185, 129, 0.16)', offset: 0.2, easing: RELEASE },
      { boxShadow: 'inset 0 0 0 0 rgba(16, 185, 129, 0)', backgroundColor: 'rgba(16, 185, 129, 0)' },
    ],
    { duration: 1200 },
  );
  const size = Math.max(c.width, c.height);
  const reach = size * 2.2;
  const cx = c.left + c.width / 2;
  const cy = c.top + c.height / 2;
  document.querySelectorAll<HTMLElement>(CELLS).forEach(n => {
    if (n === cell || n.contains(cell) || cell!.contains(n)) return;
    const r = n.getBoundingClientRect();
    const dx = r.left + r.width / 2 - cx;
    const dy = r.top + r.height / 2 - cy;
    const d = Math.hypot(dx, dy);
    if (!d || d > reach || !inView(r)) return;
    const m = 7 * (1 - d / reach) ** 1.2;
    n.animate(
      [
        { transform: 'translate(0, 0)', easing: RELEASE },
        { transform: `translate(${(dx / d) * m}px, ${(dy / d) * m}px)`, offset: 0.22, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
        { transform: 'translate(0, 0)' },
      ],
      { duration: 560, delay: (d / reach) * 60 },
    );
  });
  burst(bx, by, Math.max(48, Math.min(90, size * 0.6)));
}
