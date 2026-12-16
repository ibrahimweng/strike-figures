/* One flow while a calendar post is designed. From the moment its design is
   picked until Use this design (or ✕), every page that changes the design
   works on that post: the post editor, Patterns, Figures and Pro. A bar under
   the top bar on each says which post it is, and the top bar's tabs become
   those pages, so nothing else is in reach until you finish or stop.
   The rules for moving between pages live in designs.ts (onMove). */
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { useGallery } from '../gallery/Gallery';
import { useStore } from '../model/store';
import { usePattern } from '../pattern/store';
import { openInPro } from '../pro/open';
import { hasFigure } from '../social/figure';
import { SIZE_ORDER } from '../social/layout';
import { type Mode, useThread } from '../social/store';
import { type FigureRef, type Post, sizeOfPost } from '../social/types';
import { Seg } from '../ui/controls';
import { shortDay, showTime } from './dates';
import { backToCalendar, backToPost, chooseAnother, stopFlow } from './designs';
import { usePlan } from './store';

export interface Flow {
  id: string;
  title: string;
  day: string | null;
  /** pick: choosing its design in the gallery; design: changing it */
  stage: 'pick' | 'design';
}

/** The calendar post being designed, or null. */
export function useFlow(): Flow | null {
  const edit = useThread(s => s.planEdit);
  const pick = useGallery(s => (s.target === 'plan' ? s.planFor : null));
  if (edit) return { id: edit.itemId, title: edit.title, day: edit.day, stage: 'design' };
  if (pick) return { ...pick, stage: 'pick' };
  return null;
}

/* A pattern goes behind words alone, so a figure on the card takes its place, and a pattern takes a picture's.
   What was replaced stays with the post: the bar says so, with the way back. */
interface Swap {
  postId: string;
  /** the figure took the pattern's place, or the pattern took the picture's */
  took: 'pattern' | 'picture';
  undo: Partial<Post>;
}

/* the card Figures was opened for, so Use on the post goes back to it; and the last swap */
const useFlowState = create<{ figureFor: string | null; swap: Swap | null }>(() => ({ figureFor: null, swap: null }));

/** Says what Use on the post just replaced on the card (null: nothing). */
export function noteSwap(swap: Swap | null) {
  useFlowState.setState({ swap });
}

/** Next to Use on the post: what it will replace on the card, before it does. */
export function SwapHint({ postId, what }: { postId: string | null; what: 'figure' | 'pattern' }) {
  const post = useThread(s => s.thread.posts.find(p => p.id === postId) ?? null);
  if (!post) return null;
  const replaces = what === 'figure' ? !!post.pattern && post.visual === 'none' : post.visual !== 'none';
  if (!replaces) return null;
  return (
    <span className="flow-hint" title="A pattern goes behind words alone. What it replaces stays with the post, and the bar has a button to bring it back." data-testid="swap-hint">
      {what === 'figure' ? 'In place of the card’s pattern' : 'In place of the card’s picture'}
    </span>
  );
}

/* the note is about the editor: it goes once you leave it */
useThread.subscribe((st, prev) => {
  if (prev.mode === 'thread' && st.mode !== 'thread' && useFlowState.getState().swap) useFlowState.setState({ swap: null });
});

function current() {
  const st = useThread.getState();
  const index = Math.max(0, st.thread.posts.findIndex(p => p.id === st.selectedId));
  return { st, post: st.thread.posts[index]!, index };
}

/* ---------- the design pages, opened on the post ---------- */

/** Patterns, on the card's pattern (or the last one made). */
export function patternsForPost() {
  const { st, post } = current();
  const size = sizeOfPost(st.thread, post);
  usePattern.getState().openFor(post.id, post.pattern ?? null, 'dark', size === 'x-banner' ? 'header' : SIZE_ORDER.includes(size) ? (size as 'landscape' | 'square' | 'portrait') : 'landscape');
  st.setMode('patterns');
}

/** Figures, on the card's figure: the library's one to change, or your own. */
export function figuresForPost() {
  const { st, post } = current();
  const fs = useStore.getState();
  const ref = post.figure;
  if (ref.kind === 'library') fs.openLibrary(ref.id);
  else if (fs.scenes.some(s => s.id === ref.id)) fs.setActive(ref.id);
  else fs.importScene(ref.snapshot);
  useFlowState.setState({ figureFor: post.id });
  st.setMode('figures');
}

/** Pro, on the card: its Pro design, or a new one made from it. */
export async function proForPost() {
  const { st, post, index } = current();
  await openInPro(st.thread, post, index);
}

/** The figure open in Figures, on the card it was opened for. */
export function figureOnPost() {
  const st = useThread.getState();
  const id = useFlowState.getState().figureFor;
  const post = st.thread.posts.find(p => p.id === id) ?? current().post;
  const fs = useStore.getState();
  const sc = fs.scene();
  /* a library figure left as it is stays a library figure; anything changed goes as your own, with a copy for the team */
  const ref: FigureRef = fs.preview && fs.previewId ? { kind: 'library', id: fs.previewId } : { kind: 'mine', id: sc.id, name: sc.name, snapshot: JSON.parse(JSON.stringify(sc)) };
  const hadPattern = !!post.pattern && post.visual === 'none';
  st.updatePost(post.id, { figure: ref, ...(hasFigure(post) ? {} : { visual: 'panel' as const }) });
  useFlowState.setState({ figureFor: null, swap: hadPattern ? { postId: post.id, took: 'pattern', undo: { visual: 'none' } } : null });
  st.select(post.id);
  st.setMode('thread');
}

/* ---------- the top bar's tabs while designing ---------- */

const TABS: { value: Mode; label: string; title: string }[] = [
  { value: 'thread', label: 'Post', title: 'The post editor: words, picture, layout' },
  { value: 'patterns', label: 'Patterns', title: 'A dot pattern behind the card' },
  { value: 'figures', label: 'Figures', title: 'Change the card’s figure' },
  { value: 'pro', label: 'Pro', title: 'Every part as a layer: move, rotate, stack, add your own' },
];

/** In place of Skill, Gallery and Calendar: the pages that change this post. */
export function FlowTabs() {
  const mode = useThread(s => s.mode);
  const [opening, setOpening] = useState(false);
  const go = async (m: Mode) => {
    if (m === mode || opening) return;
    if (m === 'thread') return useThread.getState().setMode('thread');
    if (m === 'patterns') return patternsForPost();
    if (m === 'figures') return figuresForPost();
    setOpening(true);
    try {
      await proForPost();
    } finally {
      setOpening(false);
    }
  };
  return (
    <div className="tp-mode flow-tabs" data-testid="flow-tabs">
      <Seg<Mode> value={TABS.some(t => t.value === mode) ? mode : 'thread'} options={TABS} onChange={m => void go(m)} />
    </div>
  );
}

/* ---------- the bar ---------- */

const PAGE: Partial<Record<Mode, string>> = { thread: 'the post editor', patterns: 'Patterns', figures: 'Figures', pro: 'Pro', gallery: 'the gallery' };

export function FlowBar() {
  const flow = useFlow();
  const mode = useThread(s => s.mode);
  const item = usePlan(s => (flow ? s.items[flow.id] : undefined));
  const saving = usePlan(s => s.saving);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const ask = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!asking) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setAsking(false);
    const down = (e: PointerEvent) => !ask.current?.contains(e.target as Node) && setAsking(false);
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', down);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerdown', down);
    };
  }, [asking]);
  if (!flow) return null;
  const title = (item?.title ?? flow.title).trim() || 'Untitled';
  const day = item?.day ?? flow.day;
  const design = flow.stage === 'design';
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await f();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flow-bar" role="region" aria-label="Designing for a calendar post" data-testid="flow-bar">
      <span className="flow-dot" aria-hidden />
      <span className="flow-text">
        Designing for <b>“{title}”</b>
        <span className="flow-when">
          {day ? ` · ${shortDay(day)}` : ' · no day yet'}
          {item?.time ? `, ${showTime(item.time)}` : ''}
        </span>
      </span>
      <span className="flow-where" data-testid="flow-where">
        {design ? `You’re in ${PAGE[mode] ?? 'the post editor'}` : 'Pick its design: it opens in the editor'}
      </span>
      {design && <span className="flow-note">{saving > 0 ? 'Saving…' : 'Saved for the team'}</span>}
      <span className="flow-gap" />
      {design && mode === 'thread' && <SwapNote />}
      {design && mode === 'thread' && (
        <button className="btn small soft" disabled={busy} onClick={() => void run(chooseAnother)} title="Back to the gallery to start from another design" data-testid="plan-another">
          Choose another
        </button>
      )}
      {(!design || mode !== 'thread') && (
        <button className="btn small soft" disabled={busy} onClick={() => void run(backToPost)} data-testid="flow-back">
          {design || item?.hasDesign ? 'Back to the post' : 'Back to its steps'}
        </button>
      )}
      {design && (
        <button
          className={`btn small ${mode === 'thread' || mode === 'pro' ? 'primary' : 'soft'}`}
          disabled={busy}
          onClick={() => void run(() => backToCalendar(true))}
          title="This is the design: back to the post’s steps on the calendar"
          data-testid="plan-use"
        >
          Use this design
        </button>
      )}
      <span className="flow-stop-wrap">
        <button className="btn icon small flow-stop" onClick={() => setAsking(!asking)} aria-label="Stop designing for this post" aria-expanded={asking} title="Stop designing for this post" data-testid="flow-stop">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
        {asking && (
          <div className="flow-ask" ref={ask} role="alertdialog" aria-label="Stop designing for this post?" data-testid="flow-ask">
            <b>Stop designing for “{title}”?</b>
            <span>{design ? 'Your work so far stays on the post, and it stays on the calendar.' : 'The post stays on the calendar as it is.'}</span>
            <div className="flow-ask-btns">
              <button className="btn small soft" autoFocus onClick={() => setAsking(false)} data-testid="flow-keep">
                Keep going
              </button>
              <button
                className="btn small soft danger"
                onClick={() => {
                  setAsking(false);
                  void run(stopFlow);
                }}
                data-testid="flow-stop-yes"
              >
                Stop
              </button>
            </div>
          </div>
        )}
      </span>
    </div>
  );
}

/** After Use on the post replaced something on the card: what, and a button to bring it back. */
function SwapNote() {
  const swap = useFlowState(s => s.swap);
  const post = useThread(s => (swap ? (s.thread.posts.find(p => p.id === swap.postId) ?? null) : null));
  /* still as the swap left it (changed by hand since: nothing to bring back) */
  if (!swap || !post || (swap.took === 'pattern' ? post.visual === 'none' || !post.pattern : post.visual !== 'none')) return null;
  return (
    <span className="flow-swap" role="status" data-testid="swap-note">
      <span className="flow-swap-text">{swap.took === 'pattern' ? 'The figure took the pattern’s place.' : 'The pattern took the picture’s place.'}</span>
      <button
        className="btn small soft"
        onClick={() => {
          useThread.getState().updatePost(swap.postId, swap.undo);
          noteSwap(null);
        }}
        data-testid="swap-undo"
      >
        {swap.took === 'pattern' ? 'Bring the pattern back' : 'Bring the picture back'}
      </button>
    </span>
  );
}

/** Figures' main action while designing: the figure on the card. */
export function FigureToPost() {
  const flow = useFlow();
  const figureFor = useFlowState(s => s.figureFor);
  if (flow?.stage !== 'design') return null;
  return (
    <>
      <SwapHint postId={figureFor} what="figure" />
      <button className="btn primary" onClick={figureOnPost} title="Put this figure on the card you’re designing" data-testid="figure-use">
      Use on the post
      </button>
    </>
  );
}
