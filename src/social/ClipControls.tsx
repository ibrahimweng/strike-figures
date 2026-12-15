/* The controls for a clip on a post: the trim bar (which part loops), a
   button to hear it, and the switch that keeps its sound in the video.
   Also the window that asks which minute to keep when a clip runs longer. */

import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { Toggle } from '../ui/controls';
import { clock, filmstrip, fitTrim, MAX_CLIP, type Clip, type ClipProbe } from './clips';
import { attachPlayer, holdAt, keepLooping, listen, playerOf } from './clipPlayer';
import { clipFile, restill, type PostImage } from './images';

/* ---------- the trim bar ---------- */

type Grab = 'start' | 'end' | 'both';

/** A strip of the clip's frames with the part that loops marked out: drag either end, or the part itself. Times are seconds from 0 to `length`. */
export function ClipBar({
  strip,
  length,
  start,
  end,
  onScrub,
  onChange,
  head,
  testid,
}: {
  strip: string | null;
  length: number;
  start: number;
  end: number;
  /** a handle is being dragged: the moment to show (null when let go) */
  onScrub?: (t: number | null) => void;
  /** the part changed; `done` once the drag is over */
  onChange: (start: number, end: number, done: boolean) => void;
  /** where playback is, 0–length, read every frame (null hides the line) */
  head?: () => number | null;
  testid?: string;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const grab = useRef<{ kind: Grab; x0: number; s0: number; e0: number } | null>(null);
  const L = Math.max(1e-3, length);
  const pct = (t: number) => `${(100 * Math.min(L, Math.max(0, t))) / L}%`;

  useEffect(() => {
    if (!head) return;
    let raf = 0;
    const tick = () => {
      const t = head();
      const el = line.current;
      if (el) {
        el.style.display = t === null ? 'none' : '';
        if (t !== null) el.style.left = pct(t);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  });

  const timeAt = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    return ((clientX - r.left) / Math.max(1, r.width)) * L;
  };
  const down = (kind: Grab) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    grab.current = { kind, x0: timeAt(e.clientX), s0: start, e0: end };
    onScrub?.(kind === 'end' ? end : start);
  };
  const move = (e: React.PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    const d = timeAt(e.clientX) - g.x0;
    const next = g.kind === 'start' ? fitTrim(g.s0 + d, g.e0, L, 'start') : g.kind === 'end' ? fitTrim(g.s0, g.e0 + d, L, 'end') : fitTrim(g.s0 + d, g.e0 + d, L, 'both');
    onChange(next.start, next.end, false);
    onScrub?.(g.kind === 'end' ? next.end : next.start);
  };
  const up = () => {
    if (!grab.current) return;
    grab.current = null;
    onScrub?.(null);
    onChange(start, end, true);
  };
  const key = (which: 'start' | 'end') => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 1 : 0.1;
    const d = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : 0;
    if (!d) return;
    e.preventDefault();
    const next = which === 'start' ? fitTrim(start + d, end, L, 'start') : fitTrim(start, end + d, L, 'end');
    onChange(next.start, next.end, true);
  };

  return (
    <div className="clip-bar" ref={bar} data-testid={testid} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="clip-strip" style={strip ? { backgroundImage: `url(${strip})` } : undefined} />
      <div className="clip-dim" style={{ left: 0, width: pct(start) }} />
      <div className="clip-dim" style={{ left: pct(end), right: 0 }} />
      <div className="clip-part" style={{ left: pct(start), width: `${(100 * (end - start)) / L}%` }} onPointerDown={down('both')} title="Drag to move the part that loops" data-testid={testid && `${testid}-part`} />
      <div
        className="clip-handle"
        style={{ left: pct(start) }}
        onPointerDown={down('start')}
        onKeyDown={key('start')}
        role="slider"
        tabIndex={0}
        aria-label="Start of the loop"
        aria-valuemin={0}
        aria-valuemax={Math.round(L * 10) / 10}
        aria-valuenow={Math.round(start * 10) / 10}
        aria-valuetext={clock(start)}
        data-testid={testid && `${testid}-start`}
      />
      <div
        className="clip-handle end"
        style={{ left: pct(end) }}
        onPointerDown={down('end')}
        onKeyDown={key('end')}
        role="slider"
        tabIndex={0}
        aria-label="End of the loop"
        aria-valuemin={0}
        aria-valuemax={Math.round(L * 10) / 10}
        aria-valuenow={Math.round(end * 10) / 10}
        aria-valuetext={clock(end)}
        data-testid={testid && `${testid}-end`}
      />
      <div className="clip-head" ref={line} style={{ display: 'none' }} />
    </div>
  );
}

/** A clip file's filmstrip, made once per file. */
const strips = new Map<string, Promise<string | null>>();
function useStrip(key: string | null, load: () => Promise<Blob | null>, n = 12, height = 40): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    const id = `${key}|${n}|${height}`;
    let p = strips.get(id);
    if (!p) {
      p = load().then(b => (b ? filmstrip(b, n, height * 2).then(s => s.url) : null)).catch(() => null);
      strips.set(id, p);
    }
    void p.then(u => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [key, n, height]);
  return url;
}

/* ---------- a clip on a post ---------- */

/** Trim, hear and keep (or leave out) the sound of a clip on a post's picture. */
export function ClipControls({ image, onChange, what = 'clip' }: { image: PostImage; onChange: (next: PostImage) => void; what?: string }) {
  const clip = image.clip!;
  const player = useMemo(() => playerOf(clip), [clip.file]);
  const [part, setPart] = useState({ start: clip.start, end: clip.end });
  const [hearing, setHearing] = useState(false);
  const [have, setHave] = useState<boolean | null>(null);
  const latest = useRef(image);
  latest.current = image;
  useEffect(() => setPart({ start: clip.start, end: clip.end }), [clip.start, clip.end]);
  useEffect(() => {
    let live = true;
    void player.ready.then(ok => live && setHave(ok));
    return () => {
      live = false;
    };
  }, [player]);
  const strip = useStrip(have ? clip.file : null, () => clipFile(clip));

  /* listening: the bar plays the clip with sound, and stops when it's put away */
  useEffect(() => {
    if (!hearing) return;
    const stop = attachPlayer(player);
    let raf = 0;
    const tick = () => {
      keepLooping(player, part);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      player.video.muted = true;
      stop();
    };
  }, [hearing, player, part]);

  const commit = (start: number, end: number) => {
    const im = latest.current;
    if (!im.clip || (im.clip.start === start && im.clip.end === end)) return;
    const next: PostImage = { ...im, clip: { ...im.clip, start, end } };
    onChange(next);
    /* the still shows where the loop now starts */
    if (im.clip.start !== start)
      void restill(next).then(fresh => {
        const now = latest.current;
        if (now.clip?.file === fresh.clip?.file && now.clip?.start === start) onChange({ ...now, id: fresh.id, w: fresh.w, h: fresh.h });
      });
  };

  const span = part.end - part.start;
  const isGif = clip.from === 'gif';
  if (have === false)
    return (
      <div className="clip-box" data-testid="clip-controls">
        <div className="tp-hint">This {what} was added on another computer, so it isn't in this browser: the card shows its first frame. Add it again here to change it or download the video.</div>
      </div>
    );
  return (
    <div className="clip-box" data-testid="clip-controls">
      <div className="clip-top">
        <span className="clip-tag">{isGif ? 'Moving GIF' : 'Clip'}</span>
        <span className="clip-times" data-testid="clip-times">
          {clock(part.start)} – {clock(part.end)} · loops every {Math.round(span * 10) / 10} s
        </span>
      </div>
      <ClipBar
        strip={strip}
        length={clip.length}
        start={part.start}
        end={part.end}
        testid="clip-bar"
        head={() => (player.video.readyState >= 2 ? player.video.currentTime : null)}
        onScrub={t => holdAt(player, t)}
        onChange={(start, end, done) => {
          setPart({ start, end });
          if (done) commit(start, end);
        }}
      />
      <div className="clip-row">
        {clip.sound && (
          <button
            className={`btn small${hearing ? ' on' : ''}`}
            onClick={() => {
              const on = !hearing;
              setHearing(on);
              listen(player, part, on);
            }}
            data-testid="clip-listen"
          >
            {hearing ? 'Stop' : 'Play with sound'}
          </button>
        )}
        <span className="tp-faint">{clock(clip.length, false)} kept · drag the ends</span>
      </div>
      {clip.sound ? (
        <Toggle on={!clip.muted} onChange={v => onChange({ ...latest.current, clip: { ...latest.current.clip!, muted: !v } })}>
          Sound in the video
        </Toggle>
      ) : (
        <div className="tp-hint">{isGif ? 'GIFs have no sound.' : 'This clip has no sound.'}</div>
      )}
      <div className="tp-hint">
        The card loops the part between the handles. MP4 downloads {clip.sound && !clip.muted ? 'carry its sound; X and LinkedIn play it muted until someone taps' : 'are silent'}. To use another part of a longer video, add it again.
      </div>
    </div>
  );
}

/* ---------- which minute of a long clip ---------- */

interface Ask {
  file: File;
  name: string;
  probe: ClipProbe;
  resolve: (part: { start: number; end: number } | null) => void;
}

const useAsk = create<{ ask: Ask | null }>(() => ({ ask: null }));

/** Ask which minute of a long clip to keep (times in seconds of the file); null when cancelled. */
export function askPart(a: { file: File; name: string; probe: ClipProbe }): Promise<{ start: number; end: number } | null> {
  return new Promise(resolve => {
    useAsk.getState().ask?.resolve(null);
    useAsk.setState({ ask: { ...a, resolve } });
  });
}

/** The window for a clip over a minute long: a preview, the strip of the whole clip with a minute marked, and Use this part. */
export function ClipPartDialog() {
  const ask = useAsk(s => s.ask);
  if (!ask) return null;
  return <PartPicker key={`${ask.name}|${ask.probe.length}`} ask={ask} />;
}

function PartPicker({ ask }: { ask: Ask }) {
  const { probe, name } = ask;
  const [part, setPart] = useState(() => fitTrim(0, MAX_CLIP, probe.length, 'both'));
  const [playing, setPlaying] = useState(false);
  const [plays, setPlays] = useState(true);
  const video = useRef<HTMLVideoElement>(null);
  const url = useMemo(() => URL.createObjectURL(ask.file), [ask.file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const strip = useStrip(`part:${name}:${ask.file.size}:${ask.file.lastModified}`, async () => ask.file, 14, 44);

  const finish = (r: { start: number; end: number } | null) => {
    useAsk.setState({ ask: null });
    ask.resolve(r);
  };

  /* playing loops the chosen part */
  useEffect(() => {
    const v = video.current;
    if (!v || !playing) return;
    let raf = 0;
    const tick = () => {
      if (v.currentTime < part.start - 0.2 || v.currentTime >= part.end) v.currentTime = part.start;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, part]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && finish(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const seek = (t: number | null) => {
    const v = video.current;
    if (!v || t === null) return;
    if (playing) {
      v.pause();
      setPlaying(false);
    }
    v.currentTime = t;
  };

  return (
    <div className="cal-modal-back" onMouseDown={e => e.target === e.currentTarget && finish(null)}>
      <div className="cal-modal clip-modal" role="dialog" aria-label="Choose the part of the clip" data-testid="clip-part-dialog">
        <h3>Choose up to a minute</h3>
        <p className="cal-help">
          {name} runs {clock(probe.length, false)}. A post loops a minute at most: drag the marked part, or its ends, to the bit you want.
        </p>
        {plays ? (
          <video
            ref={video}
            className="clip-preview"
            src={url}
            playsInline
            preload="auto"
            onLoadedData={e => {
              e.currentTarget.currentTime = part.start;
            }}
            onError={() => setPlays(false)}
          />
        ) : (
          <div className="tp-hint">This browser can't play the clip here; the strip below shows its frames.</div>
        )}
        <ClipBar
          strip={strip}
          length={probe.length}
          start={part.start}
          end={part.end}
          testid="part-bar"
          head={() => (video.current && video.current.readyState >= 2 ? video.current.currentTime : null)}
          onScrub={seek}
          onChange={(start, end) => setPart({ start, end })}
        />
        <div className="clip-row">
          {plays && (
            <button
              className={`btn small${playing ? ' on' : ''}`}
              onClick={() => {
                const v = video.current;
                if (!v) return;
                if (playing) {
                  v.pause();
                  setPlaying(false);
                } else {
                  v.currentTime = part.start;
                  void v.play().then(() => setPlaying(true), () => setPlaying(false));
                }
              }}
              data-testid="part-play"
            >
              {playing ? 'Pause' : 'Play this part'}
            </button>
          )}
          <span className="clip-times" data-testid="part-times">
            {clock(part.start)} – {clock(part.end)} · {Math.round((part.end - part.start) * 10) / 10} s
          </span>
        </div>
        <div className="cal-modal-actions">
          <button className="btn" onClick={() => finish(null)}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => finish({ start: probe.first + part.start, end: probe.first + part.end })} data-testid="part-use">
            Use this part
          </button>
        </div>
      </div>
    </div>
  );
}

/** For type checks elsewhere: a post image with a clip on it. */
export const hasClip = (im: PostImage | null | undefined): im is PostImage & { clip: Clip } => !!im?.clip;
