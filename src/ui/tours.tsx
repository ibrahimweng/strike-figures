/* How it works: a short step-by-step tour on every page, in the same place (the top bar), skippable at every step.
   It starts by itself the first time a page is opened; How it works brings it back. Each step points at the part it
   explains; a step whose part isn't on the page is passed over. (The post editor's steps live in social/Simple.tsx.) */
import { useEffect, useLayoutEffect, useState } from 'react';
import { create } from 'zustand';
import { useThread } from '../social/store';
import { IconHelp } from './icons';

export interface TourStep {
  /** a CSS selector for the part it points at */
  target: string;
  title: string;
  text: string;
}

export type TourPage = 'skill' | 'gallery' | 'patterns' | 'figures' | 'pro' | 'calendar';

export const TOURS: Record<TourPage, TourStep[]> = {
  skill: [
    { target: '.sk-hero', title: 'The skill', text: 'One link gives your AI Strike’s rules, colors, type and logos, so everything it makes is on brand.' },
    { target: '.sk-tools', title: 'Your AI tool', text: 'Pick the AI you use (Claude, ChatGPT, Gemini, Cursor…) to get its file and the steps to add it.' },
    { target: '.sk-cards', title: 'The brand', text: 'Each card opens one part of the rules: logo, color, type, layout, illustration and motion, words.' },
    { target: '[data-testid="how-it-works"]', title: 'Any time', text: 'How it works brings this tour back, on every page.' },
  ],
  gallery: [
    { target: '.gl-menu', title: 'What to make', text: 'Recent, Posts, Threads and profiles, Patterns and Figures. Point at one to see its parts.' },
    { target: '.gl-filter .gl-chips', title: 'Choose what shows', text: 'The chips narrow the page to one kind, each with how many there are. All shows everything.' },
    { target: '.gl-filter-right', title: 'How it shows', text: 'On the right: the size to see the designs at (or X and LinkedIn), search, or the page’s button.' },
    { target: '.gl-tile, .gl-row', title: 'Start from a design', text: 'Pick one: it opens in the editor with sample words, ready to change. The brand’s rules are built in.' },
    { target: '[data-testid="how-it-works"]', title: 'Any time', text: 'How it works brings this tour back, on every page.' },
  ],
  patterns: [
    { target: '.tp.pt .tp-posts', title: 'Start from a look', text: 'Waves, discs, rings and shapes, a figure from the library, or your own picture turned into dots.' },
    { target: '.tp.pt .tp-stage', title: 'The pattern', text: 'As it will look on the post. Patterns go behind words alone, never behind a picture.' },
    { target: '[data-testid="pattern-side"]', title: 'Shape it', text: 'Its shape, dots, place, color and motion. The ? beside each section says what it does.' },
    { target: '.tp.pt .tp-bar', title: 'Download it', text: 'As a PNG, an SVG, a video or a GIF.' },
    { target: '.tp-actions-top .btn.primary', title: 'Use it on a post', text: 'Puts the pattern behind your post’s words.' },
  ],
  figures: [
    { target: '[data-testid="left"]', title: 'Pick a figure', text: 'From the library, by kind or by searching, or one of yours under My figures.' },
    { target: '.stage', title: 'Turn it', text: 'Drag to turn the view; click a shape or a label to change it.' },
    { target: '[data-testid="inspector"]', title: 'Change it', text: 'Its view, motion, ground and colors. The ? beside each section says what it does.' },
    { target: '[data-testid="export"]', title: 'Export it', text: 'As an SVG or a PNG, or as a video, a GIF, an animated SVG or a Lottie file.' },
  ],
  calendar: [
    { target: '.cal-main', title: 'The team’s calendar', text: 'Every post for X and LinkedIn, by day, shared with everyone on the team. Each post’s mark says how far along it is: the key folds at the bottom left.' },
    { target: '.cal-grid, .cal-week, .cal-list', title: 'Add and move', text: 'Click a day to start a post on it. Drag posts between days, or back to Ideas. Hold the pointer over a day to see everything on it. Week shows each post’s design; List shows everything coming up.' },
    { target: '[data-testid="cal-bring"]', title: 'Bring ideas in', text: 'Drop Gemini’s notes from Google Meet (Word, PDF or text) here, or anywhere on the calendar. Each point becomes a post idea, on the day the meeting named; tick the ones to add. Paste a list adds many at once. Ideas, under it, have no day yet: drag one onto a day.' },
    { target: '[data-testid="cal-new"]', title: 'A post, step by step', text: 'New post (or a click on a day) opens the steps on the right: the kind of post, what it’s about, when, where, the design, its text, then get it out. Next confirms each step; a finished one folds to one line you can click to change.' },
    { target: '[data-testid="bell"]', title: 'Reminders', text: 'What’s coming up, and what each post still needs; late ones in red. Whoever posts it is reminded before it goes out: in the tool with a sound, by email, or on their computer or phone. Change, at the bottom, says when.' },
    { target: '[data-testid="cal-settings"]', title: 'Set once for the team', text: 'Your X and LinkedIn accounts, the kinds of post you make, where and when you usually post, the time zone and the first day of the week. New posts start from these.' },
  ],
  pro: [
    { target: '[data-testid="pro-stage"]', title: 'Every part is a layer', text: 'Click a part to choose it. Drag to move it, pull a handle to resize it, the round handle to turn it. It snaps to the edges, the middle and the other layers.' },
    { target: '[data-testid="pro-layers"]', title: 'The stack', text: 'Top first. Drag a row to put it in front or behind; the eye hides a layer, the lock keeps it still and lets clicks through.' },
    { target: '.pro-add', title: 'Add your own', text: 'Words, a picture from your computer, an illustration, a shape, a chart, or Strike dots made from words, the mark or a picture.' },
    { target: '[data-testid="pro-props"]', title: 'Change what is chosen', text: 'The settings of the layer you chose, or of the whole design when none is. The ? beside each section says what it does.' },
    { target: '[data-testid="pro-download"]', title: 'Download it', text: 'A PNG at the card’s full size, or Copy image to paste it straight into a post.' },
  ],
};

const KEY = 'strike-figures:tours';
type Steps = Partial<Record<TourPage, number>>;
const load = (): Steps => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Steps;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
};
/** each page's step: absent, never seen (it starts by itself); a number, showing that step; -1, done or skipped */
export const useTours = create<{ steps: Steps; go: (page: TourPage, step: number) => void }>(set => ({
  steps: load(),
  go: (page, step) => set(st => ({ steps: { ...st.steps, [page]: step } })),
}));
useTours.subscribe(st => {
  try {
    localStorage.setItem(KEY, JSON.stringify(st.steps));
  } catch {
    /* a convenience only */
  }
});

/** One step of a tour, by the part it explains: Skip the tour on every step, Next or Done. Doing the step (clicking the part) moves it on; a part that isn't on the page is passed over. */
export function TourView({ steps, step, onStep }: { steps: TourStep[]; step: number; onStep: (n: number) => void }) {
  const [pos, setPos] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const cur = step >= 0 && step < steps.length ? steps[step] : null;
  useLayoutEffect(() => {
    if (!cur) return;
    let raf = 0;
    const since = performance.now();
    const find = () => {
      const el = document.querySelector(cur.target) as HTMLElement | null;
      if (el && el.getClientRects().length) {
        const r = el.getBoundingClientRect();
        setPos(p => (p && p.x === r.x && p.y === r.y && p.w === r.width && p.h === r.height ? p : { x: r.x, y: r.y, w: r.width, h: r.height }));
      } else {
        setPos(null);
        if (performance.now() - since > 700) {
          onStep(step + 1 < steps.length ? step + 1 : -1);
          return;
        }
      }
      raf = requestAnimationFrame(find);
    };
    find();
    const onClick = (e: MouseEvent) => {
      const el = document.querySelector(cur.target);
      if (el && e.target instanceof Node && el.contains(e.target)) setTimeout(() => onStep(step + 1 < steps.length ? step + 1 : -1), 150);
    };
    window.addEventListener('click', onClick, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('click', onClick, true);
    };
  }, [cur, step, steps.length, onStep]);
  if (!cur || !pos) return null;
  const below = pos.y + pos.h + 170 < window.innerHeight;
  const left = Math.min(window.innerWidth - 300, Math.max(12, pos.x + pos.w / 2 - 140));
  return (
    <>
      <span className="tp-tour-ring" style={{ left: pos.x - 6, top: pos.y - 6, width: pos.w + 12, height: pos.h + 12 }} />
      <div className="tp-tour" style={below ? { left, top: pos.y + pos.h + 14 } : { left, top: Math.max(12, pos.y - 14), transform: pos.y - 14 > 160 ? 'translateY(-100%)' : undefined }} role="dialog" aria-label="How it works" data-testid="tour">
        <span className="tp-tour-step">
          {step + 1} of {steps.length} · {cur.title}
        </span>
        <p>{cur.text}</p>
        <div className="tp-tour-foot">
          <button className="tp-link" onClick={() => onStep(-1)} data-testid="tour-skip">
            Skip the tour
          </button>
          <button className="btn small primary" onClick={() => onStep(step + 1 < steps.length ? step + 1 : -1)} data-testid="tour-next">
            {step + 1 < steps.length ? 'Next' : 'Done'}
          </button>
        </div>
      </div>
    </>
  );
}

/** A page's tour: it starts by itself on the page's first visit. */
export function PageTour({ page }: { page: TourPage }) {
  const step = useTours(s => s.steps[page]);
  const go = useTours(s => s.go);
  useEffect(() => {
    if (step === undefined) {
      /* after the page has drawn, so the first step finds its part */
      const t = setTimeout(() => go(page, 0), 600);
      return () => clearTimeout(t);
    }
  }, [page, step, go]);
  return <TourView steps={TOURS[page]} step={step ?? -1} onStep={n => go(page, n)} />;
}

/** How it works: in the top bar of every page, in the same place; it starts the page's tour again. */
export function HowItWorks({ page }: { page: TourPage | 'post' }) {
  return (
    <button
      className="btn soft how-it-works"
      onClick={() => (page === 'post' ? useThread.getState().setTour(0) : useTours.getState().go(page, 0))}
      title="A short tour of this page"
      data-testid="how-it-works"
    >
      <IconHelp /> How it works
    </button>
  );
}
