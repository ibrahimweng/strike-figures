/* Pro: a design as layers on a free canvas. Layers on the left, the card in
   the middle, the settings of what is chosen on the right. */
import { useEffect, useState } from 'react';
import { copyImage, download } from '../anim/encode';
import { CARD_SIZES, type CardSize, type PostGround } from '../social/layout';
import { useThread } from '../social/store';
import { IconDownload, IconImage, IconRedo, IconUndo } from '../ui/icons';
import { docPng } from './draw';
import { blankDoc } from './fromPost';
import { openInPro } from './open';
import { copies, type Layer, type ProDoc } from './model';
import { readPaste } from '../social/dropPaste';
import { AddBar, addLayer, addPicture, backToPost, duplicateLayers, LayerList, newText, nudge, PropsPanel, removeLayers, sayPro, stackLayers } from './ProPanels';
import { ProStage } from './ProStage';
import { useDoc, usePro } from './store';

const fileName = (doc: ProDoc) =>
  (doc.name || 'strike-design')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'strike-design';

/* copy and paste between designs, within this visit */
let clip: Layer[] = [];
/* what ⌘C puts on the computer's clipboard, so a paste knows the layers are newer than any photo copied before */
const CLIP_MARK = 'Strike Pro layers';
let pasteLater = 0;

function pasteLayers() {
  const st = usePro.getState();
  const d = st.docs.find(x => x.id === st.current);
  if (!d || !clip.length) return;
  const made = copies(clip, d.layers.some(l => clip.some(c => c.id === l.id)) ? 24 : 0);
  st.change(x => ({ ...x, layers: [...x.layers, ...made] }));
  st.select(made.map(l => l.id));
}

export function ProActions() {
  const doc = useDoc();
  const canUndo = usePro(s => s.past.length > 0);
  const canRedo = usePro(s => s.future.length > 0);
  /* a calendar post's card: Use this design (in the bar below) is the green action */
  const forPlan = usePro(s => !!s.kept);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 3200);
    return () => clearTimeout(t);
  }, [note]);
  if (!doc) return null;
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
    } catch {
      setNote("That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="tp-actions-top">
      {note && <span className="tp-top-note">{note}</span>}
      <button className="btn icon" onClick={() => usePro.getState().undo()} disabled={!canUndo} title="Undo (⌘Z)" aria-label="Undo" data-testid="pro-undo">
        <IconUndo />
      </button>
      <button className="btn icon" onClick={() => usePro.getState().redo()} disabled={!canRedo} title="Redo (⇧⌘Z)" aria-label="Redo" data-testid="pro-redo">
        <IconRedo />
      </button>
      {/* designing for a calendar post, the Post tab and the bar below go back to it */}
      {doc.from && !forPlan && (
        <button className="btn soft" onClick={() => backToPost(doc.from!.postId) || setNote('That post was deleted. This design stays here.')} title="The quick editor, for this post as it was" data-testid="pro-back-post">
          Back to the quick editor
        </button>
      )}
      <button className="btn soft" disabled={busy} onClick={() => run(async () => setNote((await copyImage(docPng(doc))) ? 'Copied. Paste it into your post.' : "Your browser wouldn't copy. Download it instead."))} data-testid="pro-copy">
        <IconImage /> Copy image
      </button>
      <button
        className={`btn ${forPlan ? 'soft' : 'primary'}`}
        disabled={busy}
        onClick={() =>
          run(async () => {
            download(await docPng(doc), `${fileName(doc)}.png`);
            setNote(`Saved ${doc.w}×${doc.h} PNG.`);
          })
        }
        title={`${doc.w}×${doc.h} PNG`}
        data-testid="pro-download"
      >
        <IconDownload /> Download PNG
      </button>
    </div>
  );
}

const ZOOMS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.5, 2];

function Empty() {
  const docs = usePro(s => s.docs);
  const [size, setSize] = useState<CardSize>('portrait');
  const [ground, setGround] = useState<PostGround>('dark');
  return (
    <div className="pro-empty" data-testid="pro-empty">
      <div className="card pro-empty-card">
        <h2>Pro</h2>
        <p>Every part of a design as its own layer: move it, resize it, turn it, stack it, and add your own words, pictures, shapes, charts and dots.</p>
        <p className="pro-faint">To start from a post, open it from the gallery and click Open in Pro under the card. Or start from an empty card:</p>
        <div className="row">
          <select className="select" value={size} onChange={e => setSize(e.target.value as CardSize)} aria-label="Size">
            {(Object.keys(CARD_SIZES) as CardSize[]).map(s => (
              <option key={s} value={s}>
                {CARD_SIZES[s].label} · {CARD_SIZES[s].width}×{CARD_SIZES[s].height}
              </option>
            ))}
          </select>
          <select className="select" value={ground} onChange={e => setGround(e.target.value as PostGround)} aria-label="Background">
            {(['dark', 'night', 'light', 'mint', 'green'] as PostGround[]).map(g => (
              <option key={g} value={g}>
                {g[0]!.toUpperCase() + g.slice(1)}
              </option>
            ))}
          </select>
          <button className="btn primary" onClick={() => usePro.getState().add(blankDoc(size, ground))} data-testid="pro-blank">
            Start an empty card
          </button>
        </div>
        {docs.length > 0 && (
          <>
            <p className="pro-faint">Or carry on with one of yours:</p>
            <ul className="pro-doclist">
              {docs.slice(0, 8).map(d => (
                <li key={d.id}>
                  <button className="tp-link" onClick={() => usePro.getState().open(d.id)}>
                    {d.name || 'Untitled'}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

export function ProTool() {
  const doc = useDoc();
  /* designing for a calendar post with no Pro design for its card yet (a reload): make it from the card */
  const forPlan = usePro(s => !!s.kept);
  useEffect(() => {
    if (doc || !forPlan) return;
    const st = useThread.getState();
    const i = Math.max(0, st.thread.posts.findIndex(p => p.id === st.selectedId));
    const post = st.thread.posts[i];
    if (st.planEdit && post) void openInPro(st.thread, post, i);
  }, [doc, forPlan]);
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const [fitK, setFitK] = useState(0.5);

  /* the keys of a design tool */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useThread.getState().mode !== 'pro') return;
      const el = e.target as HTMLElement;
      if (el.closest('input, select, textarea, [contenteditable], [role=dialog]')) return;
      const st = usePro.getState();
      const d = st.docs.find(x => x.id === st.current);
      if (!d) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      const sel = st.selected.filter(id => d.layers.some(l => l.id === id));
      if (mod && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      } else if (mod && k === 'y') {
        e.preventDefault();
        st.redo();
      } else if (mod && k === 'a') {
        e.preventDefault();
        st.select(d.layers.filter(l => !l.locked && !l.hidden).map(l => l.id));
      } else if (mod && k === 'd' && sel.length) {
        e.preventDefault();
        duplicateLayers(sel);
      } else if (mod && (k === 'c' || k === 'x') && sel.length) {
        e.preventDefault();
        clip = d.layers.filter(l => sel.includes(l.id));
        void navigator.clipboard?.writeText?.(CLIP_MARK).catch(() => undefined);
        if (k === 'x') removeLayers(sel);
      } else if (mod && k === 'v') {
        /* the paste itself arrives as a paste event (a photo, or these layers); if the browser sends none, the layers go in anyway */
        window.clearTimeout(pasteLater);
        if (clip.length) pasteLater = window.setTimeout(pasteLayers, 120);
      } else if (mod && (e.key === ']' || e.key === '[') && sel.length) {
        e.preventDefault();
        stackLayers(sel, e.key === ']' ? (e.shiftKey ? 'top' : 'up') : e.shiftKey ? 'bottom' : 'down');
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel.length) {
        e.preventDefault();
        removeLayers(sel);
      } else if (e.key === 'Escape') {
        st.select([]);
      } else if (e.key.startsWith('Arrow') && sel.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const m: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        const [dx, dy] = m[e.key] ?? [0, 0];
        nudge(sel, dx, dy);
      } else if (e.key === 'Enter' && sel.length === 1 && d.layers.find(l => l.id === sel[0])?.kind === 'text') {
        e.preventDefault();
        document.querySelector<HTMLTextAreaElement>('[data-testid=pro-text]')?.focus();
      } else if (!mod && k === 't') {
        e.preventDefault();
        addLayer(newText(d));
      } else if (!mod && (e.key === '+' || e.key === '=')) {
        setZoom(z => ZOOMS.find(x => x > (z === 'fit' ? fitK : z) + 0.001) ?? 2);
      } else if (!mod && e.key === '-') {
        setZoom(z => [...ZOOMS].reverse().find(x => x < (z === 'fit' ? fitK : z) - 0.001) ?? 0.1);
      } else if (!mod && e.key === '0') {
        setZoom('fit');
      }
    };
    /* a photo or screenshot pasted in (copied on this computer or an iPhone) becomes a picture layer; otherwise the copied layers */
    const onPaste = (e: ClipboardEvent) => {
      if (useThread.getState().mode !== 'pro') return;
      window.clearTimeout(pasteLater);
      const fromLayers = e.clipboardData?.getData('text/plain') === CLIP_MARK;
      const r = fromLayers ? null : readPaste(e);
      if (r) {
        e.preventDefault();
        if ('file' in r) void addPicture(r.file);
        else sayPro(r.note);
        return;
      }
      const el = e.target as HTMLElement | null;
      if (el?.closest?.('input, select, textarea, [contenteditable], [role=dialog]')) return;
      if (clip.length) {
        e.preventDefault();
        pasteLayers();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
    };
  }, [fitK]);

  if (!doc) return forPlan ? <div className="pro-empty" aria-busy="true" /> : <Empty />;
  const k = zoom === 'fit' ? fitK : zoom;
  return (
    <div className="pro" data-testid="pro">
      <aside className="pro-left card">
        <LayerList doc={doc} />
      </aside>
      <main className="pro-main">
        <AddBar doc={doc} />
        <ProStage doc={doc} zoom={zoom} onFit={setFitK} />
        <div className="pro-zoom" role="toolbar" aria-label="Zoom">
          <button className="btn icon small" onClick={() => setZoom([...ZOOMS].reverse().find(x => x < k - 0.001) ?? 0.1)} aria-label="Zoom out" title="Zoom out (−)">
            −
          </button>
          <button className={`btn soft small${zoom === 'fit' ? ' on' : ''}`} onClick={() => setZoom('fit')} title="Fit the card (0)" data-testid="pro-fit">
            {Math.round(k * 100)}%
          </button>
          <button className="btn icon small" onClick={() => setZoom(ZOOMS.find(x => x > k + 0.001) ?? 2)} aria-label="Zoom in" title="Zoom in (+)">
            +
          </button>
          <button className="btn soft small" onClick={() => setZoom(1)} title="Actual size">
            100%
          </button>
          <span className="pro-faint">
            {doc.w}×{doc.h}
          </span>
        </div>
      </main>
      <PropsPanel doc={doc} />
    </div>
  );
}

/** The design's name, in the top bar. */
export function ProTitle() {
  const doc = useDoc();
  if (!doc) return null;
  return (
    <input
      key={doc.id}
      className="title-field"
      defaultValue={doc.name}
      aria-label="Design name"
      onBlur={e => {
        const v = e.target.value.trim();
        if (v && v !== doc.name) usePro.getState().change(d => ({ ...d, name: v }));
      }}
      onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}
