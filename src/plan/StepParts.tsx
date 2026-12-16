/* The larger choices in a post's steps: the kind of post, where it goes,
   and the text that goes out with it. Each is a card that fills when it's
   chosen, so a choice reads as made; moving on is always Next's job. */
import { useEffect, useRef, useState } from 'react';
import { FigureIcon } from '../ui/FigureIcon';
import type { Network } from './api';
import { NET_LABEL } from './PlanBits';
import type { PostKind } from './setup';

/* ---------- the kinds' pictures: figures from the library, drawn small ---------- */

/** Which library figure stands for each kind of post. */
const KIND_FIGURE: Record<string, string> = {
  single: 'phone',
  thread: 'stacked-frames',
  listing: 'coin',
  analytics: 'vol-smile',
  update: 'rising-blocks',
  meme: 'bubbles',
  article: 'tiles',
  text: 'terminal',
};
/** A kind the team named themselves. */
const OWN_FIGURE = 'blocks';
/** The meeting-notes drop area: the expiry calendar, notes landing on days. */
export const NOTES_FIGURE = 'expiry';

export const kindFigure = (kind: string) => KIND_FIGURE[kind] ?? OWN_FIGURE;
/** Every figure the steps and the drop area use, to draw ahead of time. */
export const STEP_FIGURES = [...Object.values(KIND_FIGURE), OWN_FIGURE, NOTES_FIGURE];

/** What a kind's design starts from, in a few words. */
const KIND_LINE: Record<string, string> = {
  single: 'One card',
  thread: 'A few posts in a row',
  listing: 'Starts on Listings',
  analytics: 'Starts on Data',
  update: 'Starts on Images',
  meme: 'Starts on Images',
  article: 'Starts on Words',
  text: 'Words only, no card',
};

const Check = () => (
  <svg className="pick-check" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="8" cy="8" r="8" />
    <path d="M4.6 8.2l2.2 2.2 4.6-4.8" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** The kinds as cards: one is chosen at a time. */
export function KindCards({ kinds, value, onChange }: { kinds: PostKind[]; value: string | undefined; onChange: (k: PostKind) => void }) {
  return (
    <div className="pick-cards" role="radiogroup" aria-label="What kind of post">
      {kinds.map(k => {
        const on = value === k.id;
        return (
          <button key={k.id} type="button" role="radio" aria-checked={on} className={`pick-card${on ? ' on' : ''}`} onClick={() => onChange(k)} data-testid={`cal-kind-${k.id}`}>
            <FigureIcon id={kindFigure(k.id)} size={44} />
            <span className="pick-card-name">{k.name}</span>
            <span className="pick-card-line">{KIND_LINE[k.id] ?? 'Your own kind'}</span>
            {on && <Check />}
          </button>
        );
      })}
    </div>
  );
}

/** The team's kinds, set once: any number can be on. */
export function KindToggles({ kinds, chosen, onToggle }: { kinds: PostKind[]; chosen: string[]; onToggle: (id: string) => void }) {
  return (
    <div className="pick-cards three" role="group" aria-label="The kinds of post the team makes">
      {kinds.map(k => {
        const on = chosen.includes(k.id);
        return (
          <button key={k.id} type="button" aria-pressed={on} className={`pick-card small${on ? ' on' : ''}`} onClick={() => onToggle(k.id)} data-testid={`setup-kind-${k.id}`}>
            <FigureIcon id={kindFigure(k.id)} size={34} />
            <span className="pick-card-name">{k.name}</span>
            {on && <Check />}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- X and LinkedIn ---------- */

export function NetLogo({ n, size = 24 }: { n: Network; size?: number }) {
  return n === 'x' ? (
    <svg className="net-logo" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  ) : (
    <svg className="net-logo" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  );
}

/** X and LinkedIn as two cards, each with the team's account: at least one stays on. */
export function NetCards({ value, onChange, handle, testid = 'cal-net' }: { value: Network[]; onChange: (v: Network[]) => void; handle: (n: Network) => string; testid?: string }) {
  return (
    <div className="pick-cards two" role="group" aria-label="Where it goes">
      {(['x', 'linkedin'] as Network[]).map(n => {
        const on = value.includes(n);
        const only = on && value.length === 1;
        return (
          <button
            key={n}
            type="button"
            aria-pressed={on}
            className={`pick-card net${on ? ' on' : ''}`}
            onClick={() => !only && onChange(on ? value.filter(x => x !== n) : (['x', 'linkedin'] as Network[]).filter(x => x === n || value.includes(x)))}
            title={only ? 'A post goes out on at least one' : undefined}
            data-testid={`${testid}-${n}`}
          >
            <NetLogo n={n} size={26} />
            <span className="pick-card-name">{NET_LABEL[n]}</span>
            <span className="pick-card-line">{handle(n) || (n === 'x' ? 'Your X account' : 'Your LinkedIn page')}</span>
            {on && <Check />}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- the text that goes out ---------- */

export type Caption = 'none' | 'text';

/** Image only, or with a caption: two cards side by side. */
export function CaptionChoice({ n, value, onChange }: { n: Network; value: Caption | undefined; onChange: (c: Caption) => void }) {
  return (
    <div className="pick-cards two slim" role="radiogroup" aria-label={`Text on ${NET_LABEL[n]}`}>
      {(
        [
          ['none', 'Image only', 'No text with it'],
          ['text', 'With a caption', 'Words above the image'],
        ] as const
      ).map(([c, name, line]) => {
        const on = value === c;
        return (
          <button key={c} type="button" role="radio" aria-checked={on} className={`pick-card${on ? ' on' : ''}`} onClick={() => onChange(c)} data-testid={`cal-caption-${n}-${c}`}>
            <span className="pick-card-name">{name}</span>
            <span className="pick-card-line">{line}</span>
            {on && <Check />}
          </button>
        );
      })}
    </div>
  );
}

const EMOJI = ['🚀', '📈', '📉', '📊', '🔥', '⚡', '✅', '👀', '💡', '🎯', '🟢', '🔴', '⬆️', '⬇️', '🧵', '👇', '🙌', '💥', '⏰', '🗓️', '🎉', '💸', '🤝', '📣'];

/** A small set of emoji, put in where the caret is. */
export function EmojiButton({ target, onPick }: { target: () => HTMLTextAreaElement | null; onPick: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false));
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc, true);
    };
  }, [open]);
  const put = (e: string) => {
    const el = target();
    if (!el) return;
    const at = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? at;
    const next = el.value.slice(0, at) + e + el.value.slice(end);
    onPick(next);
    setOpen(false);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(at + e.length, at + e.length);
    });
  };
  return (
    <div className="emoji" ref={box}>
      <button type="button" className="btn icon small soft emoji-btn" aria-label="Add an emoji" aria-expanded={open} onClick={() => setOpen(o => !o)} data-testid="cal-emoji">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3">
          <circle cx="8" cy="8" r="6.4" />
          <path d="M5.3 9.4c.7 1 1.6 1.5 2.7 1.5s2-.5 2.7-1.5" strokeLinecap="round" />
          <circle cx="6" cy="6.6" r=".5" fill="currentColor" />
          <circle cx="10" cy="6.6" r=".5" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="emoji-grid" role="listbox" aria-label="Emoji">
          {EMOJI.map(e => (
            <button key={e} type="button" role="option" aria-selected={false} onClick={() => put(e)}>
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
