/* Pro's panels: what you can add, the layer stack, and the settings of what
   is chosen (or of the design, when nothing is). */
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { DEFAULT_CHART } from '../social/chart';
import { resolveFigure } from '../social/figure';
import { imageTone } from '../pattern/sources';
import { ACCEPT, addImage, type PostImage } from '../social/images';
import { CARD_SIZES, type CardSize, leadingFor, PALETTES, type PostGround } from '../social/layout';
import { Picker } from '../social/Picker';
import { ChartEditor } from '../social/ThreadTool';
import { useThread } from '../social/store';
import type { FigureRef } from '../social/types';
import { ColorField, NumberField, Section, Seg, SliderRow, Toggle } from '../ui/controls';
import { HELP } from '../ui/help';
import { IconCopy, IconEye, IconLock, IconPlus, IconTrash, IconUpload } from '../ui/icons';
import { textHeight, textWidth } from './draw';
import { align, copies, distribute, type DotsLayer, type DotsSource, type FigureLayer, type ImageLayer, type Layer, moveTo, newId, type ProDoc, restack, type ShapeLayer, SWATCHES, type TextLayer } from './model';
import { startAgain } from './open';
import { patchLayer, updateLayers, usePro } from './store';

/* ---------- adding ---------- */

const base = (name: string, doc: ProDoc, w: number, h: number) => ({ id: newId(), name, x: Math.round((doc.w - w) / 2), y: Math.round((doc.h - h) / 2), w, h, rot: 0, opacity: 1, hidden: false, locked: false });

/** Put a new layer on top and choose it. */
export function addLayer(l: Layer) {
  const st = usePro.getState();
  st.change(d => ({ ...d, layers: [...d.layers, l] }));
  st.select([l.id]);
}

/* Pro's one line of news: a photo being opened, or why something couldn't be added */
export const useProNote = create<{ text: string | null; busy: boolean }>(() => ({ text: null, busy: false }));
export const sayPro = (text: string | null, busy = false) => useProNote.setState({ text, busy });

/** A picture from a file, a drop or the clipboard, as a new layer: centered, or where it was dropped (card px). */
export async function addPicture(f: File, at?: { x: number; y: number }): Promise<void> {
  try {
    const image = await addImage(f, text => sayPro(text, true));
    const st = usePro.getState();
    const doc = st.docs.find(d => d.id === st.current);
    if (!doc) return sayPro(null);
    const { w, h } = fitIn(doc, image.w / image.h);
    const l: ImageLayer = { ...base(image.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Picture', doc, w, h), kind: 'image', image, radius: 0, border: null };
    addLayer(at ? { ...l, x: Math.round(at.x - w / 2), y: Math.round(at.y - h / 2) } : l);
    sayPro(null);
  } catch (err) {
    sayPro(err instanceof Error ? err.message : "That picture couldn't be added.");
  }
}

function ProNote() {
  const { text, busy } = useProNote();
  useEffect(() => {
    if (!text || busy) return;
    const t = setTimeout(() => sayPro(null), 9000);
    return () => clearTimeout(t);
  }, [text, busy]);
  return text ? (
    <span className={`pro-note${busy ? '' : ' warn'}`} role="status" data-testid="pro-note">
      {text}
    </span>
  ) : null;
}

export function newText(doc: ProDoc, text = 'Your words'): TextLayer {
  const pal = PALETTES[doc.ground];
  const size = Math.round(Math.min(doc.w, doc.h) * 0.06);
  const t: TextLayer = { ...base('Words', doc, 10, 10), kind: 'text', text, font: { family: 'sans', weight: 500, size, tracking: -0.02 }, color: pal.text, hl: pal.hl, align: 'left', leading: leadingFor(size) };
  const w = Math.ceil(textWidth(t) + 2);
  const h = textHeight({ ...t, w });
  return { ...t, w, h, x: Math.round((doc.w - w) / 2), y: Math.round((doc.h - h) / 2) };
}

function newShape(doc: ProDoc, kind: 'rect' | 'panel' | 'ellipse' | 'line'): ShapeLayer {
  const m = Math.min(doc.w, doc.h);
  const pal = PALETTES[doc.ground];
  if (kind === 'line') return { ...base('Line', doc, Math.round(m * 0.4), 2), kind: 'shape', shape: 'line', fill: null, gradient: null, stroke: pal.text, strokeWidth: 2, radius: 0, grid: null };
  if (kind === 'ellipse') return { ...base('Circle', doc, Math.round(m * 0.3), Math.round(m * 0.3)), kind: 'shape', shape: 'ellipse', fill: '#10B981', gradient: null, stroke: null, strokeWidth: 0, radius: 0, grid: null };
  if (kind === 'panel') return { ...base('Panel', doc, Math.round(m * 0.6), Math.round(m * 0.45)), kind: 'shape', shape: 'rect', fill: pal.panel, gradient: null, stroke: null, strokeWidth: 0, radius: 0, grid: pal.grid };
  return { ...base('Box', doc, Math.round(m * 0.4), Math.round(m * 0.25)), kind: 'shape', shape: 'rect', fill: '#10B981', gradient: null, stroke: null, strokeWidth: 0, radius: 16, grid: null };
}

/** A box of the given shape that fits in a share of the card. */
function fitIn(doc: ProDoc, aspect: number, share = 0.6) {
  const w0 = doc.w * share;
  const h0 = doc.h * share;
  return aspect >= w0 / h0 ? { w: Math.round(w0), h: Math.round(w0 / aspect) } : { w: Math.round(h0 * aspect), h: Math.round(h0) };
}

function newFigure(doc: ProDoc, ref: FigureRef): FigureLayer | null {
  const sc = resolveFigure(ref);
  if (!sc) return null;
  const { w, h } = fitIn(doc, sc.artboard.width / sc.artboard.height);
  return { ...base('Illustration', doc, w, h), kind: 'figure', ref, icon: null, ground: doc.ground, faces: 'ground', inner: { x: 0, y: 0, w: 1, h: 1 } };
}

export function newDots(doc: ProDoc, source: DotsSource, shape: 'round' | 'square', at?: Layer): DotsLayer {
  const aspect = source.kind === 'image' ? source.image.w / source.image.h : source.kind === 'words' ? Math.max(1, source.text.length * 0.55) : 1;
  const box = at ? { x: at.x, y: at.y, w: at.w, h: at.h } : { ...fitIn(doc, aspect, 0.6) };
  const pal = PALETTES[doc.ground];
  const name = source.kind === 'words' ? `Dots: ${source.text.slice(0, 18)}` : source.kind === 'mark' ? 'Dots: Strike mark' : source.kind === 'image' ? 'Dots: picture' : 'Dots: illustration';
  return {
    ...base(name, doc, box.w, box.h),
    ...(at ? { x: at.x, y: at.y, rot: at.rot } : {}),
    kind: 'dots',
    source,
    shape,
    spacing: Math.max(6, Math.round(Math.min(doc.w, doc.h) / 110)),
    dot: 1,
    contrast: 0.3,
    density: 0,
    invert: false,
    color: pal.gradient ? '#FFFFFF' : pal.text === '#0C0C0C' ? '#16171A' : '#10B981',
  };
}

function Menu({ label, icon, children, testid }: { label: string; icon?: ReactNode; children: (close: () => void) => ReactNode; testid: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="pro-menu">
      <button className={`btn soft small${open ? ' on' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open} data-testid={testid}>
        {icon} {label}
      </button>
      {open && (
        <>
          <div className="pro-menu-back" onClick={() => setOpen(false)} />
          <div className="pro-menu-list" role="menu">
            {children(() => setOpen(false))}
          </div>
        </>
      )}
    </div>
  );
}

/** Round or square: asked every time dots are made. */
export function DotsDialog({ doc, from, onClose }: { doc: ProDoc; from: Layer | null; onClose: () => void }) {
  const [shape, setShape] = useState<'round' | 'square' | null>(null);
  const [words, setWords] = useState('STRIKE');
  const [picking, setPicking] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const make = async (source: DotsSource) => {
    if (!shape) return;
    const l = newDots(doc, source, shape, from ?? undefined);
    /* a mostly dark picture would be nearly all dots: its light parts make them instead */
    if (source.kind === 'image') {
      const t = await imageTone(source.image.id).catch(() => null);
      if (t && t.data.length) {
        let sum = 0;
        for (const v of t.data) sum += v;
        if (sum / t.data.length > 0.55) l.invert = true;
      }
    }
    addLayer(l);
    /* the original stays, hidden under the dots, to go back to */
    if (from) patchLayer(from.id, { hidden: true }, { history: false });
    onClose();
  };
  const fromSource: DotsSource | null = from?.kind === 'image' && from.image ? { kind: 'image', image: from.image } : from?.kind === 'figure' ? { kind: 'figure', ref: from.ref, icon: from.icon } : null;
  return (
    <div className="pro-dialog-back" onClick={onClose}>
      <div className="pro-dialog card" role="dialog" aria-label="Make dots" onClick={e => e.stopPropagation()} data-testid="dots-dialog">
        <h3>Make it in Strike dots</h3>
        <p className="pro-faint">First: round dots or square dots?</p>
        <div className="pro-dotpick">
          {(['round', 'square'] as const).map(s => (
            <button key={s} className={`pro-dotchoice${shape === s ? ' on' : ''}`} onClick={() => setShape(s)} data-testid={`dots-${s}`}>
              <svg viewBox="0 0 60 36" aria-hidden="true">
                {[0, 1, 2, 3, 4].map(i => [0, 1, 2].map(j => (s === 'round' ? <circle key={`${i}${j}`} cx={8 + i * 11} cy={7 + j * 11} r={2 + ((i + j) % 3)} /> : <rect key={`${i}${j}`} x={8 + i * 11 - 2 - ((i + j) % 3)} y={7 + j * 11 - 2 - ((i + j) % 3)} width={4 + 2 * ((i + j) % 3)} height={4 + 2 * ((i + j) % 3)} rx={1} />)))}
              </svg>
              <span>{s === 'round' ? 'Round dots' : 'Square dots'}</span>
            </button>
          ))}
        </div>
        {shape && fromSource && (
          <button className="btn primary" onClick={() => make(fromSource)} data-testid="dots-make">
            Make the {from?.kind === 'image' ? 'picture' : 'illustration'} in dots
          </button>
        )}
        {shape && !fromSource && (
          <div className="pro-dotsrc">
            <p className="pro-faint">Then: what should the dots draw?</p>
            <div className="pro-dotwords">
              <input className="text" value={words} onChange={e => setWords(e.target.value)} aria-label="Words to draw in dots" data-testid="dots-words" />
              <button className="btn soft small" onClick={() => words.trim() && make({ kind: 'words', text: words.trim(), weight: 600 })} data-testid="dots-from-words">
                These words
              </button>
            </div>
            <div className="pro-dotbtns">
              <button className="btn soft small" onClick={() => make({ kind: 'mark' })} data-testid="dots-from-mark">
                The Strike mark
              </button>
              <button className="btn soft small" onClick={() => file.current?.click()} data-testid="dots-from-picture">
                <IconUpload /> A picture or logo
              </button>
              <button className="btn soft small" onClick={() => setPicking(true)} data-testid="dots-from-figure">
                An illustration
              </button>
            </div>
            <input
              ref={file}
              type="file"
              accept={`${ACCEPT},image/svg+xml`}
              hidden
              onChange={async e => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  make({ kind: 'image', image: await addImage(f, text => sayPro(text, true)) });
                  sayPro(null);
                } catch (err) {
                  sayPro(err instanceof Error ? err.message : "That picture couldn't be used.");
                }
              }}
            />
          </div>
        )}
        <button className="tp-link pro-dialog-close" onClick={onClose}>
          Cancel
        </button>
        {picking && <Picker current={{ kind: 'library', id: '' }} onPick={ref => make({ kind: 'figure', ref, icon: null })} onClose={() => setPicking(false)} />}
      </div>
    </div>
  );
}

export function AddBar({ doc }: { doc: ProDoc }) {
  const file = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState(false);
  const [dots, setDots] = useState(false);
  return (
    <div className="pro-add" role="toolbar" aria-label="Add to the design">
      <button className="btn soft small" onClick={() => addLayer(newText(doc))} data-testid="pro-add-text" title="Add words (T)">
        <IconPlus /> Words
      </button>
      <button className="btn soft small" onClick={() => file.current?.click()} data-testid="pro-add-image" title="Add a picture from your computer">
        <IconUpload /> Picture
      </button>
      <button className="btn soft small" onClick={() => setPicking(true)} data-testid="pro-add-figure" title="Add an illustration from the library">
        <IconPlus /> Illustration
      </button>
      <Menu label="Shape" icon={<IconPlus />} testid="pro-add-shape">
        {close => (
          <>
            {(
              [
                ['rect', 'Box'],
                ['panel', 'Panel with the grid'],
                ['ellipse', 'Circle'],
                ['line', 'Line'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                role="menuitem"
                onClick={() => {
                  addLayer(newShape(doc, k));
                  close();
                }}
                data-testid={`pro-shape-${k}`}
              >
                {label}
              </button>
            ))}
          </>
        )}
      </Menu>
      <button
        className="btn soft small"
        onClick={() => {
          const m = Math.min(doc.w, doc.h);
          addLayer({ ...base('Chart', doc, Math.round(m * 0.7), Math.round(m * 0.5)), kind: 'chart', chart: structuredClone(DEFAULT_CHART), ground: doc.ground, green: false, bare: false });
        }}
        data-testid="pro-add-chart"
        title="Add a chart from your numbers"
      >
        <IconPlus /> Chart
      </button>
      <button className="btn soft small" onClick={() => setDots(true)} data-testid="pro-add-dots" title="Words, the mark, a picture or an illustration, in Strike dots">
        <IconPlus /> Dots
      </button>
      <input
        ref={file}
        type="file"
        accept={ACCEPT}
        hidden
        data-testid="pro-image-file"
        onChange={async e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) await addPicture(f);
        }}
      />
      <ProNote />
      {picking && (
        <Picker
          current={{ kind: 'library', id: '' }}
          onPick={ref => {
            const l = newFigure(doc, ref);
            if (l) addLayer(l);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
      {dots && <DotsDialog doc={doc} from={null} onClose={() => setDots(false)} />}
    </div>
  );
}

/* ---------- the layer stack ---------- */

const GLYPH: Record<Layer['kind'], string> = { text: 'T', image: '▣', raster: '▤', logo: 'S', chart: '▥', figure: '◇', shape: '□', dots: '⁘' };

export function LayerList({ doc }: { doc: ProDoc }) {
  const selected = usePro(s => s.selected);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const dragId = useRef<string | null>(null);
  const top = [...doc.layers].reverse();
  const pick = (e: React.MouseEvent, id: string) => {
    const st = usePro.getState();
    if (e.shiftKey || e.metaKey || e.ctrlKey) st.select(st.selected.includes(id) ? st.selected.filter(x => x !== id) : [...st.selected, id]);
    else st.select([id]);
  };
  return (
    <div className="pro-layers" data-testid="pro-layers">
      <div className="pro-layers-head">
        <span>Layers</span>
        <span className="pro-faint">top first</span>
      </div>
      {!top.length && <p className="pro-faint pro-pad">Nothing yet. Add words, a picture or a shape above.</p>}
      <ul onDragLeave={() => setOver(null)}>
        {top.map((l, i) => {
          /* i counts from the top; the stack counts from the bottom */
          const at = doc.layers.length - 1 - i;
          return (
            <li
              key={l.id}
              className={`pro-layer${selected.includes(l.id) ? ' on' : ''}${l.hidden ? ' off' : ''}${over === i ? ' drop' : ''}`}
              draggable={renaming !== l.id}
              onDragStart={e => {
                dragId.current = l.id;
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={e => {
                if (!dragId.current) return;
                e.preventDefault();
                setOver(i);
              }}
              onDrop={e => {
                e.preventDefault();
                const id = dragId.current;
                dragId.current = null;
                setOver(null);
                if (id && id !== l.id) usePro.getState().change(d => ({ ...d, layers: moveTo(d.layers, id, at) }));
              }}
              onDragEnd={() => {
                dragId.current = null;
                setOver(null);
              }}
              onClick={e => pick(e, l.id)}
              data-testid={`pro-layer-${i}`}
            >
              <span className="pro-glyph" aria-hidden="true">
                {GLYPH[l.kind]}
              </span>
              {renaming === l.id ? (
                <input
                  className="text pro-rename"
                  autoFocus
                  defaultValue={l.name}
                  onClick={e => e.stopPropagation()}
                  onBlur={e => {
                    const v = e.target.value.trim();
                    if (v && v !== l.name) patchLayer(l.id, { name: v });
                    setRenaming(null);
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    if (e.key === 'Escape') setRenaming(null);
                  }}
                  aria-label="Layer name"
                />
              ) : (
                <span className="pro-lname" onDoubleClick={() => setRenaming(l.id)} title="Double-click to rename">
                  {l.name}
                </span>
              )}
              <button
                className={`pro-lbtn${l.hidden ? ' on' : ''}`}
                onClick={e => {
                  e.stopPropagation();
                  patchLayer(l.id, { hidden: !l.hidden });
                }}
                title={l.hidden ? 'Show' : 'Hide'}
                aria-label={l.hidden ? `Show ${l.name}` : `Hide ${l.name}`}
                data-testid={`pro-eye-${i}`}
              >
                <IconEye off={l.hidden} />
              </button>
              <button
                className={`pro-lbtn${l.locked ? ' on' : ''}`}
                onClick={e => {
                  e.stopPropagation();
                  patchLayer(l.id, { locked: !l.locked });
                }}
                title={l.locked ? 'Unlock' : 'Lock: it stays put and clicks go through it'}
                aria-label={l.locked ? `Unlock ${l.name}` : `Lock ${l.name}`}
                data-testid={`pro-lock-${i}`}
              >
                <IconLock open={!l.locked} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------- settings ---------- */

function Swatches({ value, onPick }: { value: string | null; onPick: (c: string) => void }) {
  return (
    <div className="pro-swatches" role="radiogroup" aria-label="Brand colours">
      {SWATCHES.map(s => (
        <button key={s.value} className={`pro-sw${value?.toUpperCase() === s.value ? ' on' : ''}`} style={{ background: s.value }} onClick={() => onPick(s.value)} title={s.name} aria-label={s.name} role="radio" aria-checked={value?.toUpperCase() === s.value} />
      ))}
    </div>
  );
}

function Colour({ label, value, onChange, none }: { label: string; value: string | null; onChange: (v: string | null) => void; none?: boolean }) {
  const hex = value && /^#[0-9a-f]{6}$/i.test(value) ? value : null;
  return (
    <div className="pro-colour">
      <div className="row">
        <span className="label">{label}</span>
        <ColorField value={hex ?? (value ? '#808080' : null)} inherited="#000000" onChange={v => onChange(v)} />
        {none && (
          <button className={`btn small soft${value === null ? ' on' : ''}`} onClick={() => onChange(null)} title="No colour">
            None
          </button>
        )}
      </div>
      <Swatches value={value} onPick={c => onChange(c)} />
    </div>
  );
}

const STACK: { to: 'up' | 'down' | 'top' | 'bottom'; label: string; title: string }[] = [
  { to: 'top', label: 'To front', title: 'On top of everything (⇧⌘])' },
  { to: 'up', label: 'Forward', title: 'One step up (⌘])' },
  { to: 'down', label: 'Back', title: 'One step down (⌘[)' },
  { to: 'bottom', label: 'To back', title: 'Under everything (⇧⌘[)' },
];

export function stackLayers(ids: string[], to: 'up' | 'down' | 'top' | 'bottom') {
  usePro.getState().change(d => ({ ...d, layers: restack(d.layers, ids, to) }));
}

export function duplicateLayers(ids: string[]) {
  const st = usePro.getState();
  const doc = st.docs.find(d => d.id === st.current);
  if (!doc) return;
  const list = doc.layers.filter(l => ids.includes(l.id));
  if (!list.length) return;
  const made = copies(list);
  st.change(d => ({ ...d, layers: [...d.layers, ...made] }));
  st.select(made.map(l => l.id));
}

export function removeLayers(ids: string[]) {
  const st = usePro.getState();
  st.change(d => ({ ...d, layers: d.layers.filter(l => !ids.includes(l.id) || l.locked) }));
  st.select([]);
}

/** A words layer changed: it grows or shrinks to its lines. */
function setText(l: TextLayer, patch: Partial<TextLayer>, key: string) {
  const next = { ...l, ...patch };
  patchLayer<TextLayer>(l.id, { ...patch, h: textHeight(next) }, { key: `${l.id}:${key}` });
}

function Common({ l }: { l: Layer }) {
  const key = (k: string) => ({ key: `${l.id}:${k}` });
  return (
    <Section title="Place and size" help={HELP['pro:Place and size']}>
      <div className="pro-grid2">
        <NumberField label="X" value={Math.round(l.x)} places={0} onChange={v => patchLayer(l.id, { x: v }, key('x'))} />
        <NumberField label="Y" value={Math.round(l.y)} places={0} onChange={v => patchLayer(l.id, { y: v }, key('y'))} />
        <NumberField
          label="W"
          value={Math.round(l.w)}
          places={0}
          min={1}
          onChange={v => (l.kind === 'text' ? setText(l, { w: Math.max(8, v) }, 'w') : patchLayer(l.id, { w: Math.max(1, v) }, key('w')))}
        />
        <NumberField label="H" value={Math.round(l.h)} places={0} min={1} onChange={v => l.kind !== 'text' && patchLayer(l.id, { h: Math.max(1, v) }, key('h'))} title={l.kind === 'text' ? 'Words are as tall as their lines' : undefined} />
        <NumberField label="Turn" value={Math.round(l.rot * 10) / 10} places={1} unit="°" onChange={v => patchLayer(l.id, { rot: ((v % 360) + 360) % 360 }, key('rot'))} />
      </div>
      <SliderRow label="Opacity" value={Math.round(l.opacity * 100)} min={0} max={100} unit="%" onChange={v => patchLayer(l.id, { opacity: v / 100 }, key('opacity'))} />
      <div className="pro-btnrow">
        {STACK.map(s => (
          <button key={s.to} className="btn soft small" onClick={() => stackLayers([l.id], s.to)} title={s.title} data-testid={`pro-stack-${s.to}`}>
            {s.label}
          </button>
        ))}
      </div>
      <div className="pro-btnrow">
        <button className="btn soft small" onClick={() => duplicateLayers([l.id])} title="Duplicate (⌘D)" data-testid="pro-dup">
          <IconCopy /> Duplicate
        </button>
        <button className="btn soft small" onClick={() => patchLayer(l.id, { locked: !l.locked })} data-testid="pro-lock">
          <IconLock /> {l.locked ? 'Unlock' : 'Lock'}
        </button>
        <button className="btn soft small danger" onClick={() => removeLayers([l.id])} disabled={l.locked} title="Delete (⌫)" data-testid="pro-delete">
          <IconTrash /> Delete
        </button>
      </div>
    </Section>
  );
}

const GROUNDS: { value: PostGround; label: string }[] = [
  { value: 'dark', label: 'Dark' },
  { value: 'night', label: 'Night' },
  { value: 'light', label: 'Light' },
  { value: 'mint', label: 'Mint' },
  { value: 'green', label: 'Green' },
];

function TextProps({ l }: { l: TextLayer }) {
  return (
    <Section title="Words" help={HELP['pro:Words']}>
      <textarea className="tp-area" rows={3} value={l.text} onChange={e => setText(l, { text: e.target.value }, 'text')} data-testid="pro-text" aria-label="The words" />
      <div className="row">
        <span className="label">Font</span>
        <Seg
          value={l.font.family}
          options={[
            { value: 'sans', label: 'Geist' },
            { value: 'mono', label: 'Mono' },
            { value: 'pixel', label: 'Pixel' },
          ]}
          onChange={v => setText(l, { font: { ...l.font, family: v } }, 'family')}
        />
      </div>
      <div className="row">
        <span className="label">Weight</span>
        <Seg
          value={String(l.font.weight) as '400' | '500' | '600'}
          options={[
            { value: '400', label: 'Regular' },
            { value: '500', label: 'Medium' },
            { value: '600', label: 'Bold' },
          ]}
          onChange={v => setText(l, { font: { ...l.font, weight: Number(v) } }, 'weight')}
        />
      </div>
      <div className="pro-grid2">
        <NumberField label="Size" value={l.font.size} places={1} min={4} onChange={v => setText(l, { font: { ...l.font, size: Math.max(4, v) } }, 'size')} />
        <NumberField label="Lines" value={l.leading} places={2} step={0.05} min={0.6} max={3} onChange={v => setText(l, { leading: v }, 'leading')} title="Line height, times the size" />
        <NumberField label="Track" value={l.font.tracking} places={3} step={0.005} min={-0.2} max={0.5} onChange={v => setText(l, { font: { ...l.font, tracking: v } }, 'tracking')} title="Letter spacing, in em" />
      </div>
      <div className="row">
        <span className="label">Align</span>
        <Seg
          value={l.align}
          options={[
            { value: 'left', label: 'Left' },
            { value: 'center', label: 'Centre' },
            { value: 'right', label: 'Right' },
          ]}
          onChange={v => setText(l, { align: v }, 'align')}
        />
      </div>
      <Colour label="Colour" value={l.color} onChange={v => v && setText(l, { color: v }, 'color')} />
      <Colour label="Highlight" value={l.hl} onChange={v => v && setText(l, { hl: v }, 'hl')} />
      <button className="btn soft small" onClick={() => setText(l, { w: Math.ceil(textWidth(l) + 2) }, 'fit')} title="As wide as its longest line">
        Fit the box to the words
      </button>
    </Section>
  );
}

function ImageProps({ l, doc }: { l: ImageLayer; doc: ProDoc }) {
  const file = useRef<HTMLInputElement>(null);
  const [dots, setDots] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const im = l.image;
  const set = (patch: Partial<PostImage>, k: string) => im && patchLayer<ImageLayer>(l.id, { image: { ...im, ...patch } }, { key: `${l.id}:${k}` });
  return (
    <Section title="Picture" help={HELP['pro:Picture']}>
      {im ? (
        <>
          <div className="pro-faint">{im.name}</div>
          <SliderRow label="Zoom" value={im.zoom} min={1} max={4} step={0.05} places={2} unit="×" onChange={v => set({ zoom: v }, 'zoom')} />
          <SliderRow label="Across" value={Math.round(im.fx * 100)} min={0} max={100} unit="%" onChange={v => set({ fx: v / 100 }, 'fx')} title="Which part stays in view, left to right" />
          <SliderRow label="Down" value={Math.round(im.fy * 100)} min={0} max={100} unit="%" onChange={v => set({ fy: v / 100 }, 'fy')} title="Which part stays in view, top to bottom" />
        </>
      ) : (
        <p className="pro-faint">An empty slot: add a picture and it fills it. Until then it shows here but not in the download.</p>
      )}
      <SliderRow label="Corners" value={l.radius} min={0} max={Math.round(Math.min(l.w, l.h) / 2)} unit="px" onChange={v => patchLayer<ImageLayer>(l.id, { radius: v }, { key: `${l.id}:radius` })} />
      <Toggle on={!!l.border} onChange={v => patchLayer<ImageLayer>(l.id, { border: v ? 'rgba(255, 255, 255, 0.14)' : null })}>
        Hairline round it
      </Toggle>
      <div className="pro-btnrow">
        <button className={`btn small ${im ? 'soft' : 'primary'}`} onClick={() => file.current?.click()} data-testid="pro-image-replace">
          <IconUpload /> {im ? 'Replace' : 'Add a picture'}
        </button>
        {im && (
          <button className="btn soft small" onClick={() => setDots(true)} data-testid="pro-to-dots">
            Make it in dots
          </button>
        )}
      </div>
      {note && <p className="pro-note warn">{note}</p>}
      <input
        ref={file}
        type="file"
        accept={ACCEPT}
        hidden
        data-testid="pro-image-replace-file"
        onChange={async e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            patchLayer<ImageLayer>(l.id, { image: await addImage(f, text => setNote(text)) });
            setNote(null);
          } catch (err) {
            setNote(err instanceof Error ? err.message : "That picture couldn't be added.");
          }
        }}
      />
      {dots && <DotsDialog doc={doc} from={l} onClose={() => setDots(false)} />}
    </Section>
  );
}

function FigureProps({ l, doc }: { l: FigureLayer; doc: ProDoc }) {
  const [picking, setPicking] = useState(false);
  const [dots, setDots] = useState(false);
  return (
    <Section title="Illustration" help={HELP['pro:Illustration']}>
      <div className="row">
        <span className="label">For</span>
        <Seg value={l.ground} options={GROUNDS} onChange={v => patchLayer<FigureLayer>(l.id, { ground: v })} />
      </div>
      <div className="pro-btnrow">
        <button className="btn soft small" onClick={() => setPicking(true)} data-testid="pro-change-figure">
          Change the illustration
        </button>
        <button className="btn soft small" onClick={() => setDots(true)} data-testid="pro-to-dots">
          Make it in dots
        </button>
      </div>
      {picking && (
        <Picker
          current={l.ref}
          onPick={ref => {
            patchLayer<FigureLayer>(l.id, { ref, icon: null });
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
      {dots && <DotsDialog doc={doc} from={l} onClose={() => setDots(false)} />}
    </Section>
  );
}

function ShapeProps({ l }: { l: ShapeLayer }) {
  const set = (patch: Partial<ShapeLayer>, k: string) => patchLayer<ShapeLayer>(l.id, patch, { key: `${l.id}:${k}` });
  return (
    <Section title="Shape" help={HELP['pro:Shape']}>
      {l.shape !== 'line' && <Colour label="Fill" value={l.gradient ? null : l.fill} onChange={v => set({ fill: v, gradient: null }, 'fill')} none />}
      <Colour label={l.shape === 'line' ? 'Colour' : 'Outline'} value={l.stroke} onChange={v => set({ stroke: v }, 'stroke')} none={l.shape !== 'line'} />
      <SliderRow label={l.shape === 'line' ? 'Weight' : 'Outline'} value={l.strokeWidth} min={0} max={40} unit="px" onChange={v => set({ strokeWidth: v }, 'sw')} />
      {l.shape === 'rect' && <SliderRow label="Corners" value={l.radius} min={0} max={Math.round(Math.min(l.w, l.h) / 2)} unit="px" onChange={v => set({ radius: v }, 'radius')} />}
      {l.shape !== 'line' && (
        <>
          <Toggle on={!!l.gradient} onChange={v => set({ gradient: v ? ['#60E9A1', '#10B981', '#017857'] : null }, 'gradient')}>
            Strike Green gradient
          </Toggle>
          <Toggle on={!!l.grid} onChange={v => set({ grid: v ? 'rgba(255, 255, 255, 0.045)' : null }, 'grid')}>
            The poster grid inside
          </Toggle>
        </>
      )}
    </Section>
  );
}

function DotsProps({ l }: { l: DotsLayer }) {
  const set = (patch: Partial<DotsLayer>, k: string) => patchLayer<DotsLayer>(l.id, patch, { key: `${l.id}:${k}` });
  return (
    <Section title="Dots" help={HELP['pro:Dots']}>
      {l.source.kind === 'words' && (
        <div className="row">
          <span className="label">Words</span>
          <input className="text" value={l.source.text} onChange={e => set({ source: { ...(l.source as Extract<DotsSource, { kind: 'words' }>), text: e.target.value } }, 'words')} data-testid="pro-dots-words" />
        </div>
      )}
      <div className="row">
        <span className="label">Dots</span>
        <Seg
          value={l.shape}
          options={[
            { value: 'round', label: 'Round' },
            { value: 'square', label: 'Square' },
          ]}
          onChange={v => set({ shape: v }, 'shape')}
        />
      </div>
      <SliderRow label="Spacing" value={l.spacing} min={4} max={80} unit="px" onChange={v => set({ spacing: v }, 'spacing')} />
      <SliderRow label="Dot size" value={l.dot} min={0.2} max={1.4} step={0.05} places={2} onChange={v => set({ dot: v }, 'dot')} />
      <SliderRow label="Contrast" value={l.contrast} min={-0.5} max={1} step={0.05} places={2} onChange={v => set({ contrast: v }, 'contrast')} />
      <SliderRow label="Fill" value={l.density} min={-1} max={1} step={0.05} places={2} onChange={v => set({ density: v }, 'density')} title="Smaller or larger dots throughout" />
      <Toggle on={l.invert} onChange={v => set({ invert: v }, 'invert')}>
        Light parts make the dots
      </Toggle>
      <Colour label="Colour" value={l.color} onChange={v => v && set({ color: v }, 'color')} />
    </Section>
  );
}

function KindProps({ l, doc }: { l: Layer; doc: ProDoc }) {
  switch (l.kind) {
    case 'text':
      return <TextProps l={l} />;
    case 'image':
      return <ImageProps l={l} doc={doc} />;
    case 'figure':
      return <FigureProps l={l} doc={doc} />;
    case 'shape':
      return <ShapeProps l={l} />;
    case 'dots':
      return <DotsProps l={l} />;
    case 'logo':
      return (
        <Section title="Logo" help={HELP['pro:Logo']}>
          <div className="row">
            <span className="label">Logo</span>
            <Seg
              value={l.variant}
              options={[
                { value: 'lockup', label: 'Lockup' },
                { value: 'mark', label: 'Mark' },
              ]}
              onChange={v => patchLayer(l.id, { variant: v, h: v === 'mark' ? l.h : l.h, w: v === 'mark' ? l.h : Math.round(l.h * (547.19 / 126.18)) })}
            />
          </div>
          <div className="row">
            <span className="label">Colour</span>
            <Seg
              value={l.color}
              options={[
                { value: 'green', label: 'Green' },
                { value: 'white', label: 'White' },
                { value: 'black', label: 'Black' },
              ]}
              onChange={v => patchLayer(l.id, { color: v })}
            />
          </div>
        </Section>
      );
    case 'chart':
      return (
        <Section title="Chart" help={HELP['pro:Chart']}>
          <ChartEditor chart={l.chart} onChange={c => patchLayer(l.id, { chart: c }, { key: `${l.id}:chart` })} panel={!l.bare} />
          <div className="row">
            <span className="label">For</span>
            <Seg value={l.ground} options={GROUNDS} onChange={v => patchLayer(l.id, { ground: v })} />
          </div>
          <Toggle on={l.green} onChange={v => patchLayer(l.id, { green: v })}>
            Drawn for a green panel
          </Toggle>
          <Toggle on={!l.bare} onChange={v => patchLayer(l.id, { bare: !v })}>
            Room round it (in a panel)
          </Toggle>
        </Section>
      );
    case 'raster':
      return (
        <Section title="Kept as a picture" help={HELP['pro:Kept as a picture']}>
          <p className="pro-faint">To change what is in it, hide it and build that part again from layers.</p>
        </Section>
      );
  }
}

function DocProps({ doc }: { doc: ProDoc }) {
  const change = usePro(s => s.change);
  return (
    <>
      <Section title="Design" help={HELP['pro:Design']}>
        <div className="row">
          <span className="label">Size</span>
          <select
            className="select"
            value={doc.size}
            onChange={e => {
              const size = e.target.value as CardSize;
              change(d => ({ ...d, size, w: CARD_SIZES[size].width, h: CARD_SIZES[size].height }));
            }}
            data-testid="pro-size"
          >
            {(Object.keys(CARD_SIZES) as CardSize[]).map(s => (
              <option key={s} value={s}>
                {CARD_SIZES[s].label} · {CARD_SIZES[s].width}×{CARD_SIZES[s].height}
              </option>
            ))}
          </select>
        </div>
        <Colour label="Background" value={doc.background} onChange={v => v && change(d => ({ ...d, background: v }), { key: 'bg' })} />
        <div className="pro-btnrow">
          {doc.from && (
            <button
              className="btn soft small"
              onClick={() => {
                if (window.confirm('Make the design again from its post? Your Pro changes go, but ⌘Z brings them back.')) void startAgain(doc);
              }}
              title="Lay the post out again as layers, as it is now in the quick editor"
              data-testid="pro-start-again"
            >
              Start again from the post
            </button>
          )}
          <button
            className="btn soft small danger"
            onClick={() => {
              if (window.confirm("Delete this Pro design? This can't be undone.")) usePro.getState().remove(doc.id);
            }}
            data-testid="pro-delete-doc"
          >
            <IconTrash /> Delete design
          </button>
        </div>
      </Section>
      <Section title="How Pro works" help={HELP['pro:How Pro works']} defaultOpen>
        <ul className="pro-help">
          <li>Click a layer on the card to choose it; shift-click to choose more, or drag across empty space.</li>
          <li>Drag to move. Pull a handle to resize; corners keep the shape (shift doesn't). Pull the round handle to turn.</li>
          <li>Moves snap to the edges, the middle, the margins and the other layers. Hold alt not to snap.</li>
          <li>⌘Z undo · ⌘D duplicate · ⌘C / ⌘V copy and paste · ⌘] / ⌘[ forward and back · arrows nudge (shift: 10 px) · ⌫ delete.</li>
          <li>Lock the layers you're done with: clicks go through them.</li>
        </ul>
      </Section>
    </>
  );
}

function ManyProps({ doc, ids }: { doc: ProDoc; ids: string[] }) {
  const change = usePro(s => s.change);
  const n = ids.length;
  const ALIGN: { how: Parameters<typeof align>[2]; label: string }[] = [
    { how: 'left', label: 'Left' },
    { how: 'hcenter', label: 'Centre' },
    { how: 'right', label: 'Right' },
    { how: 'top', label: 'Top' },
    { how: 'vcenter', label: 'Middle' },
    { how: 'bottom', label: 'Bottom' },
  ];
  return (
    <Section title={`${n} layers`} help={HELP['pro:Several layers']}>
      <div className="pro-label">Line up</div>
      <div className="pro-btnrow wrap">
        {ALIGN.map(a => (
          <button key={a.how} className="btn soft small" onClick={() => change(d => ({ ...d, layers: align(d.layers, ids, a.how, d) }))} data-testid={`pro-align-${a.how}`}>
            {a.label}
          </button>
        ))}
      </div>
      {n > 2 && (
        <>
          <div className="pro-label">Even spacing</div>
          <div className="pro-btnrow">
            <button className="btn soft small" onClick={() => change(d => ({ ...d, layers: distribute(d.layers, ids, 'x') }))} data-testid="pro-dist-x">
              Across
            </button>
            <button className="btn soft small" onClick={() => change(d => ({ ...d, layers: distribute(d.layers, ids, 'y') }))} data-testid="pro-dist-y">
              Down
            </button>
          </div>
        </>
      )}
      <div className="pro-btnrow">
        {STACK.map(s => (
          <button key={s.to} className="btn soft small" onClick={() => stackLayers(ids, s.to)} title={s.title}>
            {s.label}
          </button>
        ))}
      </div>
      <div className="pro-btnrow">
        <button className="btn soft small" onClick={() => duplicateLayers(ids)}>
          <IconCopy /> Duplicate
        </button>
        <button className="btn soft small danger" onClick={() => removeLayers(ids)}>
          <IconTrash /> Delete
        </button>
      </div>
      <p className="pro-faint">{doc.layers.filter(l => ids.includes(l.id) && l.locked).length ? 'Locked layers stay where they are.' : ''}</p>
    </Section>
  );
}

export function PropsPanel({ doc }: { doc: ProDoc }) {
  const selected = usePro(s => s.selected);
  const chosen = doc.layers.filter(l => selected.includes(l.id));
  return (
    <aside className="pro-props card" data-testid="pro-props">
      {chosen.length === 0 && <DocProps doc={doc} />}
      {chosen.length === 1 && (
        <>
          <KindProps l={chosen[0]!} doc={doc} />
          <Common l={chosen[0]!} />
        </>
      )}
      {chosen.length > 1 && <ManyProps doc={doc} ids={chosen.map(l => l.id)} />}
    </aside>
  );
}

/** Move the chosen layers by a few px (the arrow keys). */
export function nudge(ids: string[], dx: number, dy: number) {
  updateLayers(ids, l => (l.locked ? l : { ...l, x: l.x + dx, y: l.y + dy }), { key: `nudge:${ids.join(',')}` });
}

/** Open the post a design was made from, in the post editor. */
export function backToPost(postId: string): boolean {
  const st = useThread.getState();
  const inPosts = (st.category === 'posts' ? st.thread : st.lists.posts).posts.some(p => p.id === postId);
  const inThread = (st.category === 'thread' ? st.thread : st.lists.thread).posts.some(p => p.id === postId);
  if (!inPosts && !inThread) return false;
  st.setCategory(inPosts ? 'posts' : 'thread');
  st.select(postId);
  st.setMode('thread');
  return true;
}
