/* The wait between two screens: the whole window, with the logo's own motion
   (its plates arriving, then the idle loop if it takes longer) and one line
   saying what's happening. The clips are the team's logo motion files
   (public/motion, made small for this), screen-blended so their black is the
   page's. With reduced motion, the mark stands still.

   withLoader(line, work) runs the work under it: it shows after a moment (a
   quick change never flashes it), or at once with `now` when the screen under
   it changes straight away, and once shown it stays long enough for the
   plates to land. If it takes much longer (a slow connection), it says so and
   lets people get back to work while it finishes. */
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';

export const useLoading = create<{ line: string | null; shown: boolean }>(() => ({ line: null, shown: false }));

/* a quick change doesn't flash it; once shown, it stays until the plates have landed */
const DELAY = 200;
const MIN = 750;
/* longer than this, and it offers a way back to work */
export const SLOW = 10_000;

let depth = 0;
let shownAt = 0;
let showTimer: ReturnType<typeof setTimeout> | null = null;
/* put aside with Keep working: it stays away until this wait is over */
let dismissed = false;

function show() {
  if (showTimer) clearTimeout(showTimer);
  showTimer = null;
  if (useLoading.getState().shown || dismissed) return;
  shownAt = performance.now();
  useLoading.setState({ shown: true });
}

/** Runs `work` with the loading screen over the window (after a moment, or at once with `now`). */
export async function withLoader<T>(line: string, work: () => Promise<T>, { now = false }: { now?: boolean } = {}): Promise<T> {
  depth++;
  useLoading.setState({ line });
  if (now) show();
  else if (!showTimer && !useLoading.getState().shown) showTimer = setTimeout(show, DELAY);
  try {
    return await work();
  } finally {
    depth--;
    if (depth === 0) {
      if (showTimer) clearTimeout(showTimer);
      showTimer = null;
      if (useLoading.getState().shown) {
        const left = MIN - (performance.now() - shownAt);
        if (left > 0) await new Promise(r => setTimeout(r, left));
      }
      /* another wait may have started meanwhile */
      if (depth === 0) {
        dismissed = false;
        useLoading.setState({ shown: false, line: null });
      }
    }
  }
}

const base = `${import.meta.env.BASE_URL}motion/`;

/** The mark in motion: its plates arrive, then the idle loop while `playing` lasts. */
function LogoMotion({ playing, className }: { playing: boolean; className?: string }) {
  const arrive = useRef<HTMLVideoElement>(null);
  const idle = useRef<HTMLVideoElement>(null);
  const [looping, setLooping] = useState(false);
  const still = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    const a = arrive.current;
    const l = idle.current;
    if (!a || !l) return;
    if (!playing) {
      a.pause();
      l.pause();
      return;
    }
    setLooping(false);
    l.currentTime = 0;
    a.currentTime = 0;
    void a.play().catch(() => setLooping(true));
  }, [playing]);
  return (
    <div className={`logo-motion${className ? ` ${className}` : ''}`} aria-hidden>
      {still ? (
        <img src={`${base}strike-logo-still-320.jpg`} alt="" />
      ) : (
        <>
          <video
            ref={arrive}
            src={`${base}strike-logo-arrive-320.mp4`}
            poster={`${base}strike-logo-still-320.jpg`}
            preload="auto"
            muted
            playsInline
            className={looping ? 'gone' : undefined}
            onEnded={() => {
              /* still waiting once the plates have landed: the idle loop, from the same resting mark */
              setLooping(true);
              void idle.current?.play().catch(() => undefined);
            }}
          />
          <video ref={idle} src={`${base}strike-logo-loop-320.mp4`} preload="auto" muted playsInline loop className={looping ? undefined : 'gone'} />
        </>
      )}
    </div>
  );
}

/** The loading screen itself: always there (so its clips are ready), seen only while something loads. */
export function Loader() {
  const shown = useLoading(s => s.shown);
  const line = useLoading(s => s.line);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!shown) return;
    const t = setTimeout(() => setSlow(true), SLOW);
    return () => clearTimeout(t);
  }, [shown]);
  /* the line stays while it fades out */
  const last = useRef(line);
  if (line) last.current = line;
  return (
    <div className={`loader${shown ? ' on' : ''}`} role="status" aria-live="polite" aria-busy={shown} aria-hidden={!shown} data-testid="loader">
      <LogoMotion playing={shown} className="loader-mark" />
      <p className="loader-line">{shown ? line : last.current}</p>
      {shown && slow && (
        <div className="loader-slow" data-testid="loader-slow">
          <p>This is taking longer than usual. It carries on while you work.</p>
          <button
            className="btn soft small"
            onClick={() => {
              dismissed = true;
              useLoading.setState({ shown: false });
            }}
            data-testid="loader-dismiss"
          >
            Keep working
          </button>
        </div>
      )}
    </div>
  );
}

/** The same wait inside a page (a page opening for the first time): the mark and its line, in place. */
export function LogoWait({ line }: { line: string }) {
  return (
    <div className="logo-wait" role="status" aria-busy="true" data-testid="logo-wait">
      <LogoMotion playing className="logo-wait-mark" />
      <p className="loader-line">{line}</p>
    </div>
  );
}
